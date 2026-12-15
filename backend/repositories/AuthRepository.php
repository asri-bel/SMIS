<?php
/**
 * SMIS - Account / auth related persistence.
 * backend/repositories/AuthRepository.php
 */

declare(strict_types=1);

require_once __DIR__ . '/../core/Auth.php';

final class AuthRepository
{
    /** Role -> Staff_Members.staffRole mapping used when creating accounts. */
    private const STAFF_ROLE_MAP = [
        'PRINCIPAL' => 'PRINCIPAL',
        'INVENTORY' => 'INVENTORY_MANAGER',
        'ADMIN'     => 'ADMINISTRATIVE',
        'DRIVER'    => 'DRIVER',
    ];

    public static function findByEmail(string $email): ?array
    {
        $stmt = smis_db()->prepare('SELECT * FROM Users WHERE email = ? LIMIT 1');
        $stmt->execute([strtolower(trim($email))]);
        $row = $stmt->fetch();
        return $row ?: null;
    }

    public static function findById(int $id): ?array
    {
        $stmt = smis_db()->prepare('SELECT * FROM Users WHERE id = ? LIMIT 1');
        $stmt->execute([$id]);
        $row = $stmt->fetch();
        return $row ?: null;
    }

    /**
     * Create a user (and the matching Staff_Members / Suppliers row).
     * Returns the new Users.id.
     */
    public static function createUser(
        string $fullName,
        string $email,
        string $password,
        string $role,
        ?string $phone = null,
        ?string $address = null,
        ?string $departmentName = null
    ): int {
        $pdo  = smis_db();
        $role = Auth::normaliseRole($role);
        if (!in_array($role, Auth::ROLES, true) || $role === 'SYSADMIN') {
            $role = 'ADMIN';
        }
        $email = strtolower(trim($email));

        $pdo->beginTransaction();
        try {
            $stmt = $pdo->prepare(
                'INSERT INTO Users (fullName, email, passwordHash, role, isActive)
                 VALUES (?, ?, ?, ?, 1)'
            );
            $stmt->execute([$fullName, $email, Auth::hash($password), $role]);
            $userId = (int) $pdo->lastInsertId();

            // Split the display name into first / last.
            $parts = preg_split('/\s+/', trim($fullName)) ?: [$fullName];
            $first = $parts[0];
            $last  = count($parts) > 1 ? implode(' ', array_slice($parts, 1)) : $first;

            $deptId = null;
            if ($departmentName) {
                $d = $pdo->prepare('SELECT id FROM Departments WHERE name = ? LIMIT 1');
                $d->execute([$departmentName]);
                $r = $d->fetch();
                $deptId = $r ? (int) $r['id'] : null;
            }

            if ($role === 'SUPPLIER') {
                $pdo->prepare(
                    'INSERT INTO Suppliers (userId, name, contactName, email, phone, address, isActive)
                     VALUES (?, ?, ?, ?, ?, ?, 1)'
                )->execute([$userId, $fullName, $fullName, $email, $phone, $address]);
            } else {
                $staffRole = self::STAFF_ROLE_MAP[$role] ?? 'OTHER';
                $pdo->prepare(
                    'INSERT INTO Staff_Members (userId, departmentId, firstName, lastName, email, phone, staffRole, isActive)
                     VALUES (?, ?, ?, ?, ?, ?, ?, 1)'
                )->execute([$userId, $deptId, $first, $last, $email, $phone, $staffRole]);
            }

            $pdo->commit();
            return $userId;
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
    }

    // ------------------------------------------------------ password reset

    public static function createResetToken(int $userId): string
    {
        $token = bin2hex(random_bytes(32));
        $hash  = hash('sha256', $token);
        smis_db()->prepare(
            'INSERT INTO Password_Reset_Tokens (userId, tokenHash, expiresAt)
             VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 60 MINUTE))'
        )->execute([$userId, $hash]);
        return $token;
    }

    public static function consumeResetToken(string $token, string $newPassword): bool
    {
        $pdo  = smis_db();
        $hash = hash('sha256', $token);
        $stmt = $pdo->prepare(
            'SELECT id, userId FROM Password_Reset_Tokens
             WHERE tokenHash = ? AND usedAt IS NULL AND expiresAt > NOW() LIMIT 1'
        );
        $stmt->execute([$hash]);
        $row = $stmt->fetch();
        if (!$row) {
            return false;
        }

        $pdo->beginTransaction();
        try {
            $pdo->prepare('UPDATE Users SET passwordHash = ?, failedLoginAttempts = 0, lockedUntil = NULL WHERE id = ?')
                ->execute([Auth::hash($newPassword), $row['userId']]);
            $pdo->prepare('UPDATE Password_Reset_Tokens SET usedAt = NOW() WHERE id = ?')
                ->execute([$row['id']]);
            // Invalidate existing remember-me sessions.
            $pdo->prepare('UPDATE User_Sessions SET revokedAt = NOW() WHERE userId = ? AND revokedAt IS NULL')
                ->execute([$row['userId']]);
            $pdo->commit();
            return true;
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
    }
}
