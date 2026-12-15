<?php
/**
 * SMIS API - Authentication.
 * backend/api/auth.php
 *
 *   GET  ?action=me       -> current user (401 when signed out)
 *   POST ?action=login    -> { email, password, remember }
 *   POST ?action=logout
 *   POST ?action=signup   -> { name, email, password, role }
 *   POST ?action=forgot   -> { email }   (returns a reset token for local demo)
 *   POST ?action=reset    -> { email, token, password }
 */

declare(strict_types=1);

require_once __DIR__ . '/../core/bootstrap.php';
require_once __DIR__ . '/../repositories/AuthRepository.php';

$action = $_GET['action'] ?? 'me';
$body   = Response::body();

switch ($action) {
    case 'me':
        Response::requireMethod('GET');
        $user = Auth::user();
        if (!$user) {
            Response::error('Not authenticated.', Response::UNAUTHORIZED);
        }
        Response::success($user, Response::OK, 'Authenticated.');

    case 'login':
        Response::requireMethod('POST');
        $email    = in_str($body, 'email', '');
        $password = (string) ($body['password'] ?? '');
        $remember = in_bool($body, 'remember');

        $result = Auth::login((string) $email, $password, $remember);
        if (!$result['ok']) {
            $code = $result['error'] ?? 'INVALID_CREDENTIALS';
            if ($code === 'ACCOUNT_LOCKED') {
                Audit::log(null, 'LOCKOUT', 'Auth', $email, 'Account locked after repeated failures');
                Response::error('Too many failed attempts. Please try again shortly.', 429, [
                    'code'        => $code,
                    'lockedUntil' => $result['lockedUntil'] ?? null,
                ]);
            }
            if ($code === 'ACCOUNT_INACTIVE') {
                Response::error('This account is disabled. Contact the administrator.', Response::FORBIDDEN, ['code' => $code]);
            }
            Audit::log(null, 'FAILED_LOGIN', 'Auth', (string) $email, 'Failed sign-in attempt');
            $msg = 'Invalid email or password.';
            if (isset($result['attemptsLeft'])) {
                $msg .= ' ' . (int) $result['attemptsLeft'] . ' attempt(s) left.';
            }
            Response::error($msg, Response::UNAUTHORIZED, ['code' => $code]);
        }

        Audit::log((int) $result['user']['id'], 'LOGIN', 'Session', (string) $result['user']['id'], 'User signed in');
        Response::success($result['user'], Response::OK, 'Signed in.');

    case 'logout':
        Response::requireMethod('POST', 'GET');
        $u = Auth::user();
        if ($u) {
            Audit::log((int) $u['id'], 'LOGOUT', 'Session', (string) $u['id'], 'User signed out');
        }
        Auth::logout();
        Response::success(null, Response::OK, 'Signed out.');

    case 'signup':
        Response::requireMethod('POST');
        require_fields($body, ['name', 'email', 'password']);
        $email = strtolower(trim((string) $body['email']));
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            Response::error('Enter a valid email address.', Response::UNPROCESSABLE);
        }
        if (AuthRepository::findByEmail($email)) {
            Response::error('An account with this email already exists.', Response::CONFLICT);
        }
        $role = in_str($body, 'role', 'admin');
        $userId = AuthRepository::createUser(
            in_str($body, 'name'),
            $email,
            (string) $body['password'],
            (string) $role,
            in_str($body, 'phone'),
            in_str($body, 'address'),
            in_str($body, 'department')
        );
        Audit::log($userId, 'SIGNUP', 'User', (string) $userId, 'Registered ' . strtolower((string) $role) . ' account (' . $email . ')');
        Audit::notifyRoles(['PRINCIPAL', 'SYSADMIN'], 'New user registered: ' . in_str($body, 'name') . ' (' . strtolower((string) $role) . ')', 'INFO', 'User', $userId);
        Response::success(['id' => $userId], Response::CREATED, 'Account created. You can now sign in.');

    case 'forgot':
        Response::requireMethod('POST');
        require_fields($body, ['email']);
        $user = AuthRepository::findByEmail((string) $body['email']);
        if (!$user) {
            // Do not reveal whether the email exists.
            Response::success(['token' => null], Response::OK, 'If the account exists, a reset token has been issued.');
        }
        $token = AuthRepository::createResetToken((int) $user['id']);
        Audit::log((int) $user['id'], 'PASSWORD_RESET_REQUEST', 'User', (string) $user['id'], 'Requested a password reset');
        Response::success(['token' => $token], Response::OK, 'Reset token issued (valid 60 minutes).');

    case 'reset':
        Response::requireMethod('POST');
        require_fields($body, ['token', 'password']);
        if (strlen((string) $body['password']) < 8) {
            Response::error('Password must be at least 8 characters.', Response::UNPROCESSABLE);
        }
        $ok = AuthRepository::consumeResetToken((string) $body['token'], (string) $body['password']);
        if (!$ok) {
            Response::error('This reset token is invalid or has expired.', Response::UNPROCESSABLE);
        }
        Response::success(null, Response::OK, 'Password updated. You can now sign in.');

    default:
        Response::error('Unknown auth action: ' . $action, Response::NOT_FOUND);
}
