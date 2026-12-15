<?php
/**
 * SMIS - Activities module (school events, class links, resource
 * reservations). backend/repositories/ActivityRepository.php
 *
 * Resource reservations feed the "reserved" quantity used by v_item_stock,
 * so confirming a reservation lowers available stock (BR-11).
 */

declare(strict_types=1);

require_once __DIR__ . '/../core/Ids.php';

final class ActivityRepository
{
    private static function pdo(): PDO
    {
        return smis_db();
    }

    public static function activities(): array
    {
        $pdo = self::pdo();
        $sql = 'SELECT a.id, a.academicYearId, a.name, a.activityDate, a.description, a.attachmentNote,
                       a.vehicleId, a.isStartOfYear, a.status, a.createdById,
                       v.registrationNumber
                FROM Activities a
                LEFT JOIN Vehicles v ON v.id = a.vehicleId
                ORDER BY a.activityDate DESC, a.id DESC';
        $rows = $pdo->query($sql)->fetchAll();

        $classesByActivity = [];
        foreach ($pdo->query(
            'SELECT ac.activityId, ac.classId, c.name FROM Activity_Classes ac JOIN School_Classes c ON c.id = ac.classId'
        )->fetchAll() as $c) {
            $classesByActivity[(int) $c['activityId']][] = [
                'classId' => Ids::format(Ids::SCHOOL_CLASS, $c['classId']),
                'name'    => $c['name'],
            ];
        }

        $resourcesByActivity = [];
        foreach ($pdo->query(
            'SELECT r.activityId, r.itemId, r.quantity, r.reservedQuantity, r.releasedAt, i.name
             FROM Resource_Reservations r JOIN Items i ON i.id = r.itemId'
        )->fetchAll() as $r) {
            $resourcesByActivity[(int) $r['activityId']][] = [
                'itemId'    => Ids::format(Ids::ITEM, $r['itemId']),
                'name'      => $r['name'],
                'qty'       => (int) $r['quantity'],
                'reservedQty' => (int) $r['reservedQuantity'],
                'released'  => $r['releasedAt'] !== null,
            ];
        }

        return array_map(static fn($r) => [
            'id'             => Ids::format(Ids::ACTIVITY, $r['id']),
            'name'           => $r['name'],
            'date'           => $r['activityDate'],
            'classes'        => array_column($classesByActivity[(int) $r['id']] ?? [], 'classId'),
            'classNames'     => array_column($classesByActivity[(int) $r['id']] ?? [], 'name'),
            'description'    => $r['description'] ?? '',
            'attachmentNote' => $r['attachmentNote'] ?? '',
            'vehicleId'      => $r['vehicleId'] ? Ids::format(Ids::VEHICLE, $r['vehicleId']) : '',
            'vehicleReg'     => $r['registrationNumber'] ?? '',
            'isStartOfYear'  => (bool) $r['isStartOfYear'],
            'resources'      => $resourcesByActivity[(int) $r['id']] ?? [],
            'status'         => enum_low($r['status']),
            'reserved'       => !empty($resourcesByActivity[(int) $r['id']]),
        ], $rows);
    }

    public static function createActivity(array $d): int
    {
        require_fields($d, ['name', 'date']);
        $pdo = self::pdo();
        $pdo->beginTransaction();
        try {
            $stmt = $pdo->prepare(
                'INSERT INTO Activities (academicYearId, name, activityDate, description, attachmentNote, vehicleId, isStartOfYear, status, createdById)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
            );
            $stmt->execute([
                (int) (in_int($d, 'academicYearId') ?? current_academic_year_id()),
                in_str($d, 'name'),
                in_str($d, 'date'),
                in_str($d, 'description'),
                in_str($d, 'attachmentNote'),
                Ids::parse($d['vehicleId'] ?? null),
                in_bool($d, 'isStartOfYear') ? 1 : 0,
                enum_up(in_str($d, 'status', 'planned')),
                Auth::id(),
            ]);
            $activityId = (int) $pdo->lastInsertId();
            self::syncClasses($activityId, $d['classes'] ?? []);
            self::syncResources($activityId, $d['resources'] ?? []);
            $pdo->commit();
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
        Audit::log(Auth::id(), 'CREATE', 'Activity', (string) $activityId, 'Created activity ' . in_str($d, 'name'));
        return $activityId;
    }

    public static function updateActivity(int $id, array $d): void
    {
        $pdo = self::pdo();
        $pdo->beginTransaction();
        try {
            $fields = [];
            $params = [];
            if (array_key_exists('name', $d))           { $fields[] = 'name = ?';           $params[] = in_str($d, 'name'); }
            if (array_key_exists('date', $d))           { $fields[] = 'activityDate = ?';   $params[] = in_str($d, 'date'); }
            if (array_key_exists('description', $d))    { $fields[] = 'description = ?';    $params[] = in_str($d, 'description'); }
            if (array_key_exists('attachmentNote', $d)) { $fields[] = 'attachmentNote = ?'; $params[] = in_str($d, 'attachmentNote'); }
            if (array_key_exists('vehicleId', $d))      { $fields[] = 'vehicleId = ?';      $params[] = Ids::parse($d['vehicleId']); }
            if (array_key_exists('isStartOfYear', $d))  { $fields[] = 'isStartOfYear = ?';  $params[] = in_bool($d, 'isStartOfYear') ? 1 : 0; }
            if (array_key_exists('status', $d))         { $fields[] = 'status = ?';         $params[] = enum_up(in_str($d, 'status')); }
            if ($fields) {
                $params[] = $id;
                $pdo->prepare('UPDATE Activities SET ' . implode(', ', $fields) . ' WHERE id = ?')->execute($params);
            }
            if (array_key_exists('classes', $d)) {
                self::syncClasses($id, $d['classes']);
            }
            if (array_key_exists('resources', $d)) {
                self::syncResources($id, $d['resources']);
            }
            $pdo->commit();
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
        Audit::log(Auth::id(), 'UPDATE', 'Activity', (string) $id, 'Updated activity');
    }

    public static function setActivityStatus(int $id, string $status): void
    {
        $status = enum_up($status);
        if (!in_array($status, ['PLANNED', 'CANCELLED', 'DONE'], true)) {
            Response::error('Invalid activity status.', Response::UNPROCESSABLE);
        }
        $pdo = self::pdo();
        $pdo->prepare('UPDATE Activities SET status = ? WHERE id = ?')->execute([$status, $id]);
        // Cancelling an activity releases its reservations.
        if ($status !== 'PLANNED') {
            $pdo->prepare('UPDATE Resource_Reservations SET reservedQuantity = 0, releasedAt = NOW() WHERE activityId = ? AND releasedAt IS NULL')
                ->execute([$id]);
        }
        Audit::log(Auth::id(), strtoupper($status), 'Activity', (string) $id, 'Activity marked ' . enum_low($status));
    }

    private static function syncClasses(int $activityId, array $classes): void
    {
        $pdo = self::pdo();
        $pdo->prepare('DELETE FROM Activity_Classes WHERE activityId = ?')->execute([$activityId]);
        $stmt = $pdo->prepare('INSERT IGNORE INTO Activity_Classes (activityId, classId) VALUES (?, ?)');
        foreach ($classes as $c) {
            $classId = Ids::parse($c);
            if ($classId) {
                $stmt->execute([$activityId, $classId]);
            }
        }
    }

    private static function syncResources(int $activityId, array $resources): void
    {
        $pdo = self::pdo();
        $pdo->prepare('DELETE FROM Resource_Reservations WHERE activityId = ?')->execute([$activityId]);
        $stmt = $pdo->prepare(
            'INSERT INTO Resource_Reservations (activityId, itemId, quantity, reservedQuantity, releasedAt)
             VALUES (?, ?, ?, ?, NULL)'
        );
        foreach ($resources as $r) {
            $itemId = Ids::parse($r['itemId'] ?? null);
            $qty = (int) in_int($r, 'qty', 0);
            if (!$itemId || $qty <= 0) {
                continue;
            }
            $stmt->execute([$activityId, $itemId, $qty, $qty]);
        }
    }
}
