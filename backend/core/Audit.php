<?php
/**
 * SMIS - Audit log writer + notification fan-out.
 * backend/core/Audit.php
 */

declare(strict_types=1);

require_once __DIR__ . '/../config/db.php';

final class Audit
{
    /**
     * Write one Audit_Log row.
     *
     * @param int|null $userId  Users.id (NULL = guest/system)
     */
    public static function log(
        ?int $userId,
        string $action,
        string $entity,
        $entityId = null,
        string $details = '',
        string $actorLabel = ''
    ): void {
        $pdo = smis_db();
        if ($actorLabel === '' && $userId) {
            $stmt = $pdo->prepare('SELECT fullName FROM Users WHERE id = ? LIMIT 1');
            $stmt->execute([$userId]);
            $row = $stmt->fetch();
            $actorLabel = $row ? (string) $row['fullName'] : ('User#' . $userId);
        }
        if ($actorLabel === '') {
            $actorLabel = 'System';
        }

        $ip = $_SERVER['REMOTE_ADDR'] ?? null;

        $pdo->prepare(
            'INSERT INTO Audit_Log (userId, actorLabel, action, entity, entityId, details, ipAddress)
             VALUES (?, ?, ?, ?, ?, ?, ?)'
        )->execute([
            $userId,
            $actorLabel,
            substr($action, 0, 50),
            substr($entity, 0, 50),
            $entityId === null ? null : (string) $entityId,
            $details,
            $ip,
        ]);
    }

    /**
     * Insert a Notifications row for one user.
     *
     * @param string $type INFO|SUCCESS|WARNING|DANGER
     */
    public static function notify(
        int $userId,
        string $message,
        string $type = 'INFO',
        ?string $entityType = null,
        ?int $entityId = null
    ): void {
        $type = strtoupper($type);
        if (!in_array($type, ['INFO', 'SUCCESS', 'WARNING', 'DANGER'], true)) {
            $type = 'INFO';
        }
        smis_db()->prepare(
            'INSERT INTO Notifications (userId, message, type, entityType, entityId)
             VALUES (?, ?, ?, ?, ?)'
        )->execute([$userId, substr($message, 0, 500), $type, $entityType, $entityId]);
    }

    /**
     * Notify every active user holding one of the given roles.
     *
     * @param string|string[] $roles
     */
    public static function notifyRoles(
        $roles,
        string $message,
        string $type = 'INFO',
        ?string $entityType = null,
        ?int $entityId = null,
        ?int $excludeUserId = null
    ): void {
        $roles = array_map(static fn($r) => strtoupper(trim((string) $r)), (array) $roles);
        $roles = array_values(array_filter($roles));
        if (!$roles) {
            return;
        }
        $placeholders = implode(',', array_fill(0, count($roles), '?'));
        $sql = "SELECT id FROM Users WHERE isActive = 1 AND role IN ($placeholders)";
        $params = $roles;
        if ($excludeUserId) {
            $sql .= ' AND id <> ?';
            $params[] = $excludeUserId;
        }
        $stmt = smis_db()->prepare($sql);
        $stmt->execute($params);
        foreach ($stmt->fetchAll() as $row) {
            self::notify((int) $row['id'], $message, $type, $entityType, $entityId);
        }
    }
}
