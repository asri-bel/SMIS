<?php
/**
 * SMIS - Authentication, sessions, remember-me and RBAC.
 * backend/core/Auth.php
 *
 * Session-based auth backed by the Users / User_Sessions tables.
 * Roles are stored UPPERCASE in the DB (PRINCIPAL, INVENTORY, ADMIN,
 * DRIVER, SUPPLIER, SYSADMIN) and normalised to uppercase for checks.
 */

declare(strict_types=1);

require_once __DIR__ . '/../config/db.php';
require_once __DIR__ . '/Response.php';

final class Auth
{
    // Brute-force policy (kept aligned with the frontend demo behaviour).
    public const MAX_ATTEMPTS  = 5;
    public const LOCK_SECONDS  = 30;
    public const SESSION_HOURS = 12;      // normal session lifetime
    public const REMEMBER_DAYS = 30;      // "keep me signed in" lifetime

    private const COOKIE_NAME = 'smis_remember';

    private static bool $booted = false;

    /** All valid roles. */
    public const ROLES = ['PRINCIPAL', 'INVENTORY', 'ADMIN', 'DRIVER', 'SUPPLIER', 'SYSADMIN'];

    /**
     * Configure + start the PHP session. Idempotent.
     */
    public static function boot(): void
    {
        if (self::$booted) {
            return;
        }
        self::$booted = true;

        if (session_status() === PHP_SESSION_NONE) {
            // Works on http://localhost/smis/ AND http://192.168.x.x/smis/
            // No domain is hard-coded, so cookies are sent to whatever host is used.
            session_set_cookie_params([
                'lifetime' => 0,
                'path'     => '/',
                'domain'   => '',
                'secure'   => false,   // LAN/hotspot is plain HTTP
                'httponly' => true,
                'samesite' => 'Lax',
            ]);
            session_name('SMISSESSID');
            session_start();
        }
    }

    // ---------------------------------------------------------------- hashing

    public static function hash(string $plain): string
    {
        return password_hash($plain, PASSWORD_DEFAULT);
    }

    public static function verify(string $plain, string $hash): bool
    {
        return password_verify($plain, $hash);
    }

    public static function normaliseRole(?string $role): string
    {
        return strtoupper(trim((string) $role));
    }

    // ------------------------------------------------------------------ login

    /**
     * Attempt a login. Returns the user row on success, throws nothing.
     * On failure returns ['error' => '...'] with a machine code.
     *
     * @return array{ok: bool, error?: string, lockedUntil?: string, attemptsLeft?: int, user?: array}
     */
    public static function login(string $email, string $password, bool $remember = false): array
    {
        self::boot();
        $pdo = smis_db();

        $email = strtolower(trim($email));
        if ($email === '' || $password === '') {
            return ['ok' => false, 'error' => 'EMAIL_PASSWORD_REQUIRED'];
        }

        $stmt = $pdo->prepare(
            'SELECT id, fullName, email, passwordHash, role, isActive,
                    failedLoginAttempts, lockedUntil
             FROM Users WHERE email = ? LIMIT 1'
        );
        $stmt->execute([$email]);
        $user = $stmt->fetch();

        if (!$user) {
            // Same generic response whether the email exists or not.
            return ['ok' => false, 'error' => 'INVALID_CREDENTIALS'];
        }

        // Locked?
        if (!empty($user['lockedUntil']) && strtotime((string) $user['lockedUntil']) > time()) {
            return [
                'ok'          => false,
                'error'       => 'ACCOUNT_LOCKED',
                'lockedUntil' => $user['lockedUntil'],
            ];
        }

        if (!(bool) $user['isActive']) {
            return ['ok' => false, 'error' => 'ACCOUNT_INACTIVE'];
        }

        if (!self::verify($password, (string) $user['passwordHash'])) {
            $attempts = (int) $user['failedLoginAttempts'] + 1;
            if ($attempts >= self::MAX_ATTEMPTS) {
                $lockedUntil = date('Y-m-d H:i:s', time() + self::LOCK_SECONDS);
                $pdo->prepare('UPDATE Users SET failedLoginAttempts = 0, lockedUntil = ? WHERE id = ?')
                    ->execute([$lockedUntil, $user['id']]);
                return ['ok' => false, 'error' => 'ACCOUNT_LOCKED', 'lockedUntil' => $lockedUntil];
            }
            $pdo->prepare('UPDATE Users SET failedLoginAttempts = ? WHERE id = ?')
                ->execute([$attempts, $user['id']]);
            return [
                'ok'           => false,
                'error'        => 'INVALID_CREDENTIALS',
                'attemptsLeft' => self::MAX_ATTEMPTS - $attempts,
            ];
        }

        // Success: clear counters, stamp last login.
        $pdo->prepare(
            'UPDATE Users SET failedLoginAttempts = 0, lockedUntil = NULL, lastLoginAt = NOW() WHERE id = ?'
        )->execute([$user['id']]);

        self::establish($user, $remember);

        return [
            'ok'   => true,
            'user' => self::publicUser($user),
        ];
    }

    /**
     * Create the PHP session + optional remember-me cookie / DB row.
     */
    private static function establish(array $user, bool $remember): void
    {
        self::boot();
        $pdo = smis_db();

        // Rotate the session id to prevent fixation.
        if (session_status() === PHP_SESSION_ACTIVE) {
            session_regenerate_id(true);
        }

        $_SESSION['userId']    = (int) $user['id'];
        $_SESSION['role']      = self::normaliseRole($user['role']);
        $_SESSION['fullName']  = $user['fullName'];
        $_SESSION['loginTime'] = time();

        // Persist a session row (also used for remember-me validation).
        $token  = bin2hex(random_bytes(32));
        $hash   = hash('sha256', $token);
        $days   = $remember ? self::REMEMBER_DAYS : (self::SESSION_HOURS / 24);
        $expiry = date('Y-m-d H:i:s', time() + (int) round($days * 86400));

        $pdo->prepare(
            'INSERT INTO User_Sessions (userId, tokenHash, rememberMe, expiresAt)
             VALUES (?, ?, ?, ?)'
        )->execute([$user['id'], $hash, $remember ? 1 : 0, $expiry]);

        $_SESSION['sessionToken'] = $token;

        if ($remember) {
            setcookie(self::COOKIE_NAME, $user['id'] . ':' . $token, [
                'expires'  => time() + self::REMEMBER_DAYS * 86400,
                'path'     => '/',
                'domain'   => '',
                'secure'   => false,
                'httponly' => true,
                'samesite' => 'Lax',
            ]);
        }
    }

    // ------------------------------------------------------------- current user

    /**
     * Return the logged-in user (restoring from remember-me cookie if needed).
     */
    public static function user(): ?array
    {
        self::boot();
        $pdo = smis_db();

        $userId = $_SESSION['userId'] ?? null;

        if (!$userId && !empty($_COOKIE[self::COOKIE_NAME])) {
            $userId = self::restoreFromCookie((string) $_COOKIE[self::COOKIE_NAME]);
        }

        if (!$userId) {
            return null;
        }

        $stmt = $pdo->prepare(
            'SELECT id, fullName, email, role, isActive FROM Users WHERE id = ? LIMIT 1'
        );
        $stmt->execute([$userId]);
        $user = $stmt->fetch();

        if (!$user || !(bool) $user['isActive']) {
            self::logout();
            return null;
        }

        // Re-hydrate session if restored via cookie.
        if (!isset($_SESSION['userId'])) {
            $_SESSION['userId'] = (int) $user['id'];
            $_SESSION['role']   = self::normaliseRole($user['role']);
        }

        return self::publicUser($user);
    }

    /**
     * Validate a remember-me cookie and re-open a session.
     */
    private static function restoreFromCookie(string $cookie): ?int
    {
        $parts = explode(':', $cookie, 2);
        if (count($parts) !== 2) {
            return null;
        }
        [$userId, $token] = $parts;
        $hash = hash('sha256', $token);

        $pdo  = smis_db();
        $stmt = $pdo->prepare(
            'SELECT id FROM User_Sessions
             WHERE userId = ? AND tokenHash = ? AND revokedAt IS NULL AND expiresAt > NOW()
             LIMIT 1'
        );
        $stmt->execute([(int) $userId, $hash]);
        $row = $stmt->fetch();

        if (!$row) {
            // Clear a stale / forged cookie.
            setcookie(self::COOKIE_NAME, '', ['expires' => time() - 3600, 'path' => '/']);
            return null;
        }

        $_SESSION['userId'] = (int) $userId;
        return (int) $userId;
    }

    public static function id(): ?int
    {
        $u = self::user();
        return $u ? (int) $u['id'] : null;
    }

    public static function check(): bool
    {
        return self::user() !== null;
    }

    /**
     * Resolve the Staff_Members.id linked to the current user.
     * Many operational tables FK to Staff_Members, not Users.
     */
    public static function staffId(): ?int
    {
        $userId = self::id();
        if (!$userId) {
            return null;
        }
        return self::staffIdForUser($userId);
    }

    /** Direct Staff_Members.id lookup for a known Users.id (no session access). */
    private static function staffIdForUser(int $userId): ?int
    {
        $stmt = smis_db()->prepare('SELECT id FROM Staff_Members WHERE userId = ? LIMIT 1');
        $stmt->execute([$userId]);
        $row = $stmt->fetch();
        return $row ? (int) $row['id'] : null;
    }

    // ------------------------------------------------------------- guard rails

    public static function requireLogin(): array
    {
        $u = self::user();
        if (!$u) {
            Response::error('Authentication required. Please sign in.', Response::UNAUTHORIZED);
        }
        return $u;
    }

    /**
     * @param string|string[] $roles
     */
    public static function requireRole($roles): array
    {
        $u = self::requireLogin();
        $roles = array_map([self::class, 'normaliseRole'], (array) $roles);
        if (!in_array(self::normaliseRole($u['role']), $roles, true)) {
            Response::error('You do not have permission to perform this action.', Response::FORBIDDEN);
        }
        return $u;
    }

    // ------------------------------------------------------------------ logout

    public static function logout(): void
    {
        self::boot();
        $pdo = smis_db();

        // Revoke the remember-me session row (if we can identify it).
        if (!empty($_SESSION['sessionToken'])) {
            $hash = hash('sha256', (string) $_SESSION['sessionToken']);
            $pdo->prepare('UPDATE User_Sessions SET revokedAt = NOW() WHERE tokenHash = ?')
                ->execute([$hash]);
        }
        if (!empty($_COOKIE[self::COOKIE_NAME])) {
            $parts = explode(':', (string) $_COOKIE[self::COOKIE_NAME], 2);
            if (count($parts) === 2) {
                $hash = hash('sha256', $parts[1]);
                $pdo->prepare('UPDATE User_Sessions SET revokedAt = NOW() WHERE tokenHash = ?')
                    ->execute([$hash]);
            }
        }

        $_SESSION = [];
        if (ini_get('session.use_cookies')) {
            $params = session_get_cookie_params();
            setcookie(session_name(), '', time() - 42000, $params['path'], $params['domain'], (bool) $params['secure'], (bool) $params['httponly']);
        }
        session_destroy();

        setcookie(self::COOKIE_NAME, '', ['expires' => time() - 3600, 'path' => '/']);
    }

    // ----------------------------------------------------------------- helpers

    /**
     * Shape a user row for the frontend (lowercase role for the UI).
     */
    public static function publicUser(array $user): array
    {
        return [
            'id'       => (int) $user['id'],
            'fullName' => $user['fullName'],
            'email'    => $user['email'],
            'role'     => strtolower(self::normaliseRole($user['role'])), // UI uses lowercase
            'roleDb'   => self::normaliseRole($user['role']),
            'staffId'  => self::staffIdForUser((int) $user['id']),
        ];
    }
}
