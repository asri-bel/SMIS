<?php
/**
 * SMIS - Transport module (vehicles, documents, routes, stops, changes,
 * authorizations, trips, trip stops, incidents) + maintenance requests.
 * backend/repositories/TransportRepository.php
 *
 * Implements BR-21 (route lifecycle), BR-22 (stop ordering / activeOrder),
 * BR-23 (route change acknowledgement), BR-24 (mileage), BR-25 (duplicate
 * maintenance warning) and BR-26 (incident escalation).
 */

declare(strict_types=1);

require_once __DIR__ . '/../core/Ids.php';

final class TransportRepository
{
    /** DB ENUM -> UI label for vehicle condition. */
    private const CONDITION_UI = ['GOOD' => 'Good', 'FAIR' => 'Fair', 'POOR' => 'Poor'];

    /** DB ENUM -> UI label for severity. */
    private const SEVERITY_UI = ['LOW' => 'Low', 'MEDIUM' => 'Medium', 'HIGH' => 'High'];

    /** DB ENUM -> UI label for incident types. */
    private const INCIDENT_UI = [
        'TRAFFIC'             => 'Traffic',
        'MECHANICAL_BREAKDOWN'=> 'Mechanical Breakdown',
        'ROAD_PROBLEM'        => 'Road problem',
        'PASSENGER_INCIDENT'  => 'Passenger incident',
        'OTHER'               => 'Other',
    ];

    /** DB ENUM -> UI label for maintenance types. */
    private const MAINT_UI = [
        'ROUTINE'      => 'Routine',
        'REPAIR'       => 'Repair',
        'REPLACEMENT'  => 'Replacement',
        'BREAKDOWN'    => 'Breakdown',
        'MAJOR_REPAIR' => 'Major repair',
    ];

    private static function pdo(): PDO
    {
        return smis_db();
    }

    /** Case-insensitive reverse lookup in a label map. */
    private static function mapBack(array $map, ?string $label, string $fallback): string
    {
        $needle = strtolower(trim((string) $label));
        foreach ($map as $enum => $ui) {
            if (strtolower($ui) === $needle || strtolower($enum) === $needle) {
                return $enum;
            }
        }
        return $fallback;
    }

    // ============================================================ vehicles

    public static function vehicles(): array
    {
        $pdo = self::pdo();
        $rows = $pdo->query(
            'SELECT id, registrationNumber, capacity, mileage, vehicleCondition, status
             FROM Vehicles ORDER BY registrationNumber'
        )->fetchAll();

        $docsByVehicle = [];
        foreach ($pdo->query(
            'SELECT id, vehicleId, documentType, expiryDate, status FROM v_vehicle_document_status ORDER BY expiryDate'
        )->fetchAll() as $d) {
            $docsByVehicle[(int) $d['vehicleId']][] = [
                'name'   => $d['documentType'],
                'expiry' => $d['expiryDate'],
                'status' => strtolower((string) $d['status']),
            ];
        }

        $maintByVehicle = self::maintenanceHistoryByVehicle();

        return array_map(static fn($r) => [
            'id'         => Ids::format(Ids::VEHICLE, $r['id']),
            'reg'        => $r['registrationNumber'],
            'capacity'   => (int) $r['capacity'],
            'mileage'    => (int) $r['mileage'],
            'condition'  => self::CONDITION_UI[$r['vehicleCondition']] ?? $r['vehicleCondition'],
            'status'     => enum_low($r['status']),
            'docs'       => $docsByVehicle[(int) $r['id']] ?? [],
            'maintenanceHistory' => $maintByVehicle[(int) $r['id']] ?? [],
        ], $rows);
    }

    private static function maintenanceHistoryByVehicle(): array
    {
        $rows = self::pdo()->query(
            "SELECT vehicleId, completionDate, requestDate, type, description, mileage, partUsed
             FROM Vehicle_Maintenances
             WHERE assetType = 'VEHICLE' AND status = 'COMPLETED' AND vehicleId IS NOT NULL
             ORDER BY COALESCE(completionDate, requestDate) DESC"
        )->fetchAll();
        $out = [];
        foreach ($rows as $r) {
            $out[(int) $r['vehicleId']][] = [
                'date'       => $r['completionDate'] ?: $r['requestDate'],
                'type'       => self::MAINT_UI[$r['type']] ?? $r['type'],
                'detail'     => $r['description'],
                'mileage'    => $r['mileage'] !== null ? (int) $r['mileage'] : null,
                'consumable' => $r['partUsed'] ?? '',
            ];
        }
        return $out;
    }

    public static function createVehicle(array $d): string
    {
        require_fields($d, ['reg', 'capacity']);
        $stmt = self::pdo()->prepare(
            'INSERT INTO Vehicles (registrationNumber, capacity, mileage, vehicleCondition, status)
             VALUES (?, ?, ?, ?, ?)'
        );
        $stmt->execute([
            in_str($d, 'reg'),
            (int) in_int($d, 'capacity', 0),
            (int) in_int($d, 'mileage', 0),
            self::mapBack(self::CONDITION_UI, in_str($d, 'condition', 'Good'), 'GOOD'),
            enum_up(in_str($d, 'status', 'active')),
        ]);
        $id = (int) self::pdo()->lastInsertId();
        Audit::log(Auth::id(), 'CREATE', 'Vehicle', (string) $id, 'Created vehicle ' . in_str($d, 'reg'));
        return Ids::format(Ids::VEHICLE, $id);
    }

    public static function updateVehicle(int $id, array $d): void
    {
        $fields = [];
        $params = [];
        if (array_key_exists('reg', $d))        { $fields[] = 'registrationNumber = ?'; $params[] = in_str($d, 'reg'); }
        if (array_key_exists('capacity', $d))   { $fields[] = 'capacity = ?';           $params[] = (int) in_int($d, 'capacity', 0); }
        if (array_key_exists('mileage', $d))    { $fields[] = 'mileage = ?';            $params[] = (int) in_int($d, 'mileage', 0); }
        if (array_key_exists('condition', $d))  { $fields[] = 'vehicleCondition = ?';   $params[] = self::mapBack(self::CONDITION_UI, in_str($d, 'condition'), 'GOOD'); }
        if (array_key_exists('status', $d))     { $fields[] = 'status = ?';             $params[] = enum_up(in_str($d, 'status')); }
        if (!$fields) {
            Response::error('Nothing to update.', Response::UNPROCESSABLE);
        }
        $params[] = $id;
        self::pdo()->prepare('UPDATE Vehicles SET ' . implode(', ', $fields) . ' WHERE id = ?')->execute($params);
        Audit::log(Auth::id(), 'UPDATE', 'Vehicle', (string) $id, 'Updated vehicle');
    }

    public static function addVehicleDocument(int $vehicleId, array $d): int
    {
        require_fields($d, ['typeId', 'issueDate', 'expiryDate']);
        $stmt = self::pdo()->prepare(
            'INSERT INTO Vehicle_Documents (vehicleId, typeId, issueDate, expiryDate, filePath)
             VALUES (?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE expiryDate = VALUES(expiryDate), filePath = VALUES(filePath)'
        );
        $stmt->execute([
            $vehicleId,
            (int) in_int($d, 'typeId', 0),
            in_str($d, 'issueDate'),
            in_str($d, 'expiryDate'),
            in_str($d, 'filePath'),
        ]);
        Audit::log(Auth::id(), 'CREATE', 'VehicleDocument', (string) $vehicleId, 'Recorded a vehicle document');
        return (int) self::pdo()->lastInsertId();
    }

    // ============================================================== routes

    public static function routes(): array
    {
        $pdo = self::pdo();
        $sql = "SELECT r.id, r.academicYearId, r.name, r.vehicleId, r.driverId, r.serviceDays,
                       r.status, r.isSuspended, r.suspendReason, r.approvalDate,
                       v.registrationNumber, dsm.userId AS driverUserId
                FROM Transport_Routes r
                JOIN Vehicles v ON v.id = r.vehicleId
                LEFT JOIN Staff_Members dsm ON dsm.id = r.driverId
                ORDER BY r.name";
        $rows = $pdo->query($sql)->fetchAll();

        $stopsByRoute = self::stopsByRoute();
        $changesByRoute = self::openChangesByRoute();

        return array_map(static function ($r) use ($stopsByRoute, $changesByRoute) {
            $routeId = (int) $r['id'];
            $open = $changesByRoute[$routeId] ?? null;
            return [
                'id'        => Ids::format(Ids::ROUTE, $routeId),
                'name'      => $r['name'],
                'driverId'  => staff_user_ref((int) $r['driverId']),
                'vehicleId' => Ids::format(Ids::VEHICLE, $r['vehicleId']),
                'vehicleReg'=> $r['registrationNumber'],
                'stops'     => $stopsByRoute[$routeId] ?? [],
                'status'    => enum_low($r['status']),
                'day'       => $r['serviceDays'],
                'suspended' => (bool) $r['isSuspended'],
                'suspendReason'  => $r['suspendReason'] ?? '',
                'modifiedAlert'  => $open !== null,
                'modificationSummary' => $open['description'] ?? '',
                'pendingChangeId'     => $open['id'] ?? null,
                'acknowledgedByDriver'=> $open === null,
                'approvalDate' => $r['approvalDate'],
            ];
        }, $rows);
    }

    private static function stopsByRoute(): array
    {
        $pdo = self::pdo();
        $studentsByStop = [];
        foreach ($pdo->query(
            "SELECT ta.stopId, ta.studentId FROM Transport_Authorizations ta
             WHERE ta.status = 'ACTIVE' AND ta.stopId IS NOT NULL"
        )->fetchAll() as $a) {
            $studentsByStop[(int) $a['stopId']][] = Ids::format(Ids::STUDENT, $a['studentId']);
        }

        $rows = $pdo->query(
            'SELECT id, routeId, stopName, scheduledTime
             FROM Route_Stops WHERE isActive = 1 ORDER BY routeId, stopOrder'
        )->fetchAll();
        $out = [];
        foreach ($rows as $r) {
            $out[(int) $r['routeId']][] = [
                'stopId' => (int) $r['id'],
                'name'   => $r['stopName'],
                'time'   => substr((string) $r['scheduledTime'], 0, 5),
                'students' => $studentsByStop[(int) $r['id']] ?? [],
            ];
        }
        return $out;
    }

    private static function openChangesByRoute(): array
    {
        $rows = self::pdo()->query(
            'SELECT id, routeId, description FROM Route_Changes WHERE acknowledgedAt IS NULL ORDER BY created_at DESC'
        )->fetchAll();
        $out = [];
        foreach ($rows as $r) {
            $out[(int) $r['routeId']] = $out[(int) $r['routeId']] ?? ['id' => (int) $r['id'], 'description' => $r['description']];
        }
        return $out;
    }

    public static function createRoute(array $d): string
    {
        require_fields($d, ['name', 'vehicleId', 'driverId']);
        $pdo = self::pdo();
        $pdo->beginTransaction();
        try {
            $stmt = $pdo->prepare(
                'INSERT INTO Transport_Routes (academicYearId, name, vehicleId, driverId, serviceDays, status, isSuspended)
                 VALUES (?, ?, ?, ?, ?, ?, ?)'
            );
            $stmt->execute([
                (int) (in_int($d, 'academicYearId') ?? current_academic_year_id()),
                in_str($d, 'name'),
                (int) Ids::parse($d['vehicleId'] ?? null),
                (int) staff_from_ref($d['driverId'] ?? null),
                in_str($d, 'day', 'Monday-Friday'),
                enum_up(in_str($d, 'status', 'pending_approval')),
                in_bool($d, 'suspended') ? 1 : 0,
            ]);
            $routeId = (int) $pdo->lastInsertId();
            self::insertStops($routeId, $d['stops'] ?? []);
            $pdo->commit();
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
        Audit::log(Auth::id(), 'CREATE', 'Route', (string) $routeId, 'Created route ' . in_str($d, 'name'));
        return Ids::format(Ids::ROUTE, $routeId);
    }

    private static function insertStops(int $routeId, array $stops): void
    {
        $stmt = self::pdo()->prepare(
            'INSERT INTO Route_Stops (routeId, stopOrder, stopName, scheduledTime, isActive) VALUES (?, ?, ?, ?, 1)'
        );
        $order = 0;
        foreach ($stops as $s) {
            $order++;
            $time = in_str($s, 'time', '07:00');
            if (strlen($time) === 5) {
                $time .= ':00';
            }
            $stmt->execute([$routeId, $order, in_str($s, 'name', 'Stop ' . $order), $time]);
        }
    }

    public static function updateRoute(int $id, array $d): void
    {
        $pdo = self::pdo();
        $pdo->beginTransaction();
        try {
            $fields = [];
            $params = [];
            if (array_key_exists('name', $d))      { $fields[] = 'name = ?';      $params[] = in_str($d, 'name'); }
            if (array_key_exists('vehicleId', $d)) { $fields[] = 'vehicleId = ?'; $params[] = (int) Ids::parse($d['vehicleId']); }
            if (array_key_exists('driverId', $d))  { $fields[] = 'driverId = ?';  $params[] = (int) staff_from_ref($d['driverId']); }
            if (array_key_exists('day', $d))       { $fields[] = 'serviceDays = ?'; $params[] = in_str($d, 'day', 'Monday-Friday'); }
            if ($fields) {
                $params[] = $id;
                $pdo->prepare('UPDATE Transport_Routes SET ' . implode(', ', $fields) . ' WHERE id = ?')->execute($params);
            }
            if (array_key_exists('stops', $d) && is_array($d['stops'])) {
                // Retire existing stops, then insert the new active set and log a change (BR-23).
                $pdo->prepare('UPDATE Route_Stops SET isActive = 0 WHERE routeId = ?')->execute([$id]);
                self::insertStops($id, $d['stops']);
                $pdo->prepare(
                    'INSERT INTO Route_Changes (routeId, changeDate, description, changedById) VALUES (?, ?, ?, ?)'
                )->execute([
                    $id,
                    in_str($d, 'changeDate', date('Y-m-d')),
                    in_str($d, 'modificationSummary', 'Route stops updated'),
                    staff_id_for_user(Auth::id()),
                ]);
            }
            $pdo->commit();
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
        Audit::log(Auth::id(), 'UPDATE', 'Route', (string) $id, 'Updated route');
    }

    public static function setRouteStatus(int $id, string $status, ?int $approverUserId = null): void
    {
        $status = enum_up($status);
        if (!in_array($status, ['PENDING_APPROVAL', 'APPROVED', 'REJECTED'], true)) {
            Response::error('Invalid route status.', Response::UNPROCESSABLE);
        }
        $pdo = self::pdo();
        if ($status === 'APPROVED') {
            $pdo->prepare('UPDATE Transport_Routes SET status = ?, approvedById = ?, approvalDate = CURDATE() WHERE id = ?')
                ->execute([$status, staff_id_for_user($approverUserId ?? Auth::id()), $id]);
        } else {
            $pdo->prepare('UPDATE Transport_Routes SET status = ? WHERE id = ?')->execute([$status, $id]);
        }
        Audit::log(Auth::id(), strtoupper($status), 'Route', (string) $id, 'Route status changed to ' . enum_low($status));
        Audit::notifyRoles(['DRIVER', 'ADMIN'], 'Route status changed to ' . enum_low($status), 'INFO', 'Route', $id);
    }

    public static function suspendRoute(int $id, bool $suspend, ?string $reason = null): void
    {
        self::pdo()->prepare('UPDATE Transport_Routes SET isSuspended = ?, suspendReason = ? WHERE id = ?')
            ->execute([$suspend ? 1 : 0, $suspend ? $reason : null, $id]);
        Audit::log(Auth::id(), $suspend ? 'SUSPEND' : 'RESUME', 'Route', (string) $id, $reason ?? '');
        Audit::notifyRoles(['DRIVER'], 'Route ' . ($suspend ? 'suspended' : 'resumed'), $suspend ? 'WARNING' : 'SUCCESS', 'Route', $id);
    }

    public static function acknowledgeRouteChange(int $changeId, ?int $acknowledgedByUserId = null): void
    {
        self::pdo()->prepare(
            'UPDATE Route_Changes SET acknowledgedById = ?, acknowledgedAt = NOW() WHERE id = ? AND acknowledgedAt IS NULL'
        )->execute([staff_id_for_user($acknowledgedByUserId ?? Auth::id()), $changeId]);
        Audit::log(Auth::id(), 'ACKNOWLEDGE', 'RouteChange', (string) $changeId, 'Driver acknowledged route change');
    }

    public static function routeChanges(?int $routeId = null): array
    {
        $sql = 'SELECT rc.id, rc.routeId, rc.changeDate, rc.description, rc.acknowledgedAt,
                       r.name AS routeName, u.fullName AS changedBy
                FROM Route_Changes rc
                JOIN Transport_Routes r ON r.id = rc.routeId
                LEFT JOIN Staff_Members cs ON cs.id = rc.changedById
                LEFT JOIN Users u ON u.id = cs.userId';
        $params = [];
        if ($routeId) {
            $sql .= ' WHERE rc.routeId = ?';
            $params[] = $routeId;
        }
        $sql .= ' ORDER BY rc.created_at DESC';
        $stmt = self::pdo()->prepare($sql);
        $stmt->execute($params);
        return array_map(static fn($r) => [
            'id'             => (int) $r['id'],
            'routeId'        => Ids::format(Ids::ROUTE, $r['routeId']),
            'routeName'      => $r['routeName'],
            'changeDate'     => $r['changeDate'],
            'description'    => $r['description'],
            'acknowledged'   => $r['acknowledgedAt'] !== null,
            'acknowledgedAt' => $r['acknowledgedAt'],
            'changedBy'      => $r['changedBy'],
        ], $stmt->fetchAll());
    }

    // =============================================================== trips

    public static function trips(): array
    {
        $pdo = self::pdo();
        $sql = "SELECT t.id, t.routeId, t.vehicleId, t.driverId, t.tripDate, t.departureTime, t.arrivalTime,
                       t.status, t.delayMinutes, t.delayReason, r.name AS routeName,
                       dsm.userId AS driverUserId, v.registrationNumber
                FROM Transport_Trips t
                JOIN Transport_Routes r ON r.id = t.routeId
                JOIN Vehicles v ON v.id = t.vehicleId
                LEFT JOIN Staff_Members dsm ON dsm.id = t.driverId
                ORDER BY t.tripDate DESC, t.id DESC";
        $rows = $pdo->query($sql)->fetchAll();

        $stopsByTrip = [];
        foreach ($pdo->query('SELECT * FROM Trip_Stops ORDER BY tripId, stopOrder')->fetchAll() as $s) {
            $stopsByTrip[(int) $s['tripId']][] = [
                'name'       => $s['stopName'],
                'scheduled'  => substr((string) $s['scheduledTime'], 0, 5),
                'actual'     => $s['actualTime'] ? substr((string) $s['actualTime'], 0, 5) : '',
                'status'     => enum_low($s['status']),
                'skipReason' => $s['skipReason'] ?? '',
            ];
        }

        return array_map(static fn($r) => [
            'id'        => Ids::format(Ids::TRIP, $r['id']),
            'routeId'   => Ids::format(Ids::ROUTE, $r['routeId']),
            'routeName' => $r['routeName'],
            'driverId'  => staff_user_ref((int) $r['driverId']),
            'vehicleReg'=> $r['registrationNumber'],
            'date'      => $r['tripDate'],
            'startTime' => $r['departureTime'] ? substr((string) $r['departureTime'], 11, 5) : '',
            'endTime'   => $r['arrivalTime'] ? substr((string) $r['arrivalTime'], 11, 5) : '',
            'status'    => enum_low($r['status']),
            'stops'     => $stopsByTrip[(int) $r['id']] ?? [],
            'delayMinutes' => (int) $r['delayMinutes'],
            'delayReason'  => $r['delayReason'] ?? '',
        ], $rows);
    }

    /** Start a trip: snapshot route stops into Trip_Stops (BR-22). */
    public static function createTrip(array $d): string
    {
        require_fields($d, ['routeId']);
        $pdo = self::pdo();
        $routeId = (int) Ids::parse($d['routeId']);

        $routeStmt = $pdo->prepare('SELECT vehicleId, driverId FROM Transport_Routes WHERE id = ?');
        $routeStmt->execute([$routeId]);
        $route = $routeStmt->fetch();
        if (!$route) {
            Response::error('Route not found.', Response::NOT_FOUND);
        }

        $pdo->beginTransaction();
        try {
            $status = enum_up(in_str($d, 'status', 'planned'));
            $stmt = $pdo->prepare(
                'INSERT INTO Transport_Trips (routeId, vehicleId, driverId, tripDate, departureTime, arrivalTime, status, delayMinutes, delayReason)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
            );
            $driverId = (int) (staff_from_ref($d['driverId'] ?? null) ?? (int) $route['driverId']);
            $vehicleId = (int) (Ids::parse($d['vehicleId'] ?? null) ?? (int) $route['vehicleId']);
            $date = in_str($d, 'date', date('Y-m-d'));
            $start = in_str($d, 'startTime');
            $end = in_str($d, 'endTime');
            $stmt->execute([
                $routeId,
                $vehicleId,
                $driverId,
                $date,
                $start ? $date . ' ' . (strlen($start) === 5 ? $start . ':00' : $start) : null,
                $end ? $date . ' ' . (strlen($end) === 5 ? $end . ':00' : $end) : null,
                $status,
                (int) in_int($d, 'delayMinutes', 0),
                in_str($d, 'delayReason'),
            ]);
            $tripId = (int) $pdo->lastInsertId();

            $stopStmt = $pdo->prepare(
                'INSERT INTO Trip_Stops (tripId, routeStopId, stopOrder, stopName, scheduledTime, actualTime, status, skipReason)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
            );
            $routeStops = $pdo->prepare(
                'SELECT id, stopName, scheduledTime FROM Route_Stops WHERE routeId = ? AND isActive = 1 ORDER BY stopOrder'
            );
            $routeStops->execute([$routeId]);
            $order = 0;
            foreach ($routeStops->fetchAll() as $s) {
                $order++;
                $stopStmt->execute([
                    $tripId, (int) $s['id'], $order, $s['stopName'], $s['scheduledTime'], null, 'PENDING', null,
                ]);
            }
            $pdo->commit();
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
        Audit::log(Auth::id(), 'CREATE', 'Trip', (string) $tripId, 'Started trip');
        return Ids::format(Ids::TRIP, $tripId);
    }

    public static function updateTrip(int $id, array $d): void
    {
        $pdo = self::pdo();
        $fields = [];
        $params = [];
        if (array_key_exists('status', $d)) {
            $status = enum_up($d['status']);
            if (!in_array($status, ['PLANNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'], true)) {
                Response::error('Invalid trip status.', Response::UNPROCESSABLE);
            }
            $fields[] = 'status = ?';
            $params[] = $status;
        }
        if (array_key_exists('delayMinutes', $d)) { $fields[] = 'delayMinutes = ?'; $params[] = (int) in_int($d, 'delayMinutes', 0); }
        if (array_key_exists('delayReason', $d))  { $fields[] = 'delayReason = ?';  $params[] = in_str($d, 'delayReason'); }
        if (!$fields) {
            Response::error('Nothing to update.', Response::UNPROCESSABLE);
        }
        $params[] = $id;
        $pdo->prepare('UPDATE Transport_Trips SET ' . implode(', ', $fields) . ' WHERE id = ?')->execute($params);
        Audit::log(Auth::id(), 'UPDATE', 'Trip', (string) $id, 'Updated trip');
    }

    /** Update a single trip stop (arrived / skipped + actual time). */
    public static function updateTripStop(int $tripId, int $stopOrder, array $d): void
    {
        $status = enum_up(in_str($d, 'status', 'arrived'));
        if (!in_array($status, ['PENDING', 'ARRIVED', 'SKIPPED'], true)) {
            Response::error('Invalid stop status.', Response::UNPROCESSABLE);
        }
        if ($status === 'SKIPPED' && !in_str($d, 'skipReason')) {
            Response::error('A skip reason is required when a stop is skipped.', Response::UNPROCESSABLE);
        }
        $actual = in_str($d, 'actual');
        self::pdo()->prepare(
            'UPDATE Trip_Stops SET status = ?, actualTime = ?, skipReason = ?
             WHERE tripId = ? AND stopOrder = ?'
        )->execute([
            $status,
            $actual ? (strlen($actual) === 5 ? $actual . ':00' : $actual) : null,
            $status === 'SKIPPED' ? in_str($d, 'skipReason') : null,
            $tripId,
            $stopOrder,
        ]);
        Audit::log(Auth::id(), 'UPDATE', 'TripStop', $tripId . ':' . $stopOrder, 'Updated trip stop');
    }

    // =========================================================== incidents

    public static function incidents(): array
    {
        $sql = "SELECT i.id, i.tripId, i.reportedById, i.type, i.severity, i.description, i.location,
                       i.routeModProposal, i.occurredAt, i.status, i.decisionComment, i.reviewedAt,
                       rsm.userId AS reporterUserId, t.routeId
                FROM Incidents i
                LEFT JOIN Transport_Trips t ON t.id = i.tripId
                LEFT JOIN Staff_Members rsm ON rsm.id = i.reportedById
                ORDER BY i.occurredAt DESC";
        $rows = self::pdo()->query($sql)->fetchAll();
        return array_map(static fn($r) => [
            'id'             => Ids::format(Ids::INCIDENT, $r['id']),
            'driverId'       => staff_user_ref((int) $r['reportedById']),
            'tripId'         => $r['tripId'] ? Ids::format(Ids::TRIP, $r['tripId']) : '',
            'routeId'        => $r['routeId'] ? Ids::format(Ids::ROUTE, $r['routeId']) : '',
            'type'           => self::INCIDENT_UI[$r['type']] ?? $r['type'],
            'description'    => $r['description'],
            'location'       => $r['location'] ?? '',
            'severity'       => self::SEVERITY_UI[$r['severity']] ?? $r['severity'],
            'routeModProposal' => $r['routeModProposal'] ?? '',
            'date'           => str_replace(' ', 'T', (string) $r['occurredAt']),
            'status'         => enum_low($r['status']),
            'decisionComment'=> $r['decisionComment'] ?? '',
            'reviewedAt'     => $r['reviewedAt'],
        ], $rows);
    }

    public static function createIncident(array $d, ?int $reporterUserId = null): string
    {
        require_fields($d, ['type', 'severity', 'description']);
        $reportedBy = staff_id_for_user($reporterUserId ?? Auth::id());
        if (!$reportedBy) {
            Response::error('Only staff accounts can report incidents.', Response::FORBIDDEN);
        }
        $tripId = Ids::parse($d['tripId'] ?? null);
        $occurred = in_str($d, 'date', date('Y-m-d H:i:s'));
        $occurred = str_replace('T', ' ', $occurred);
        $stmt = self::pdo()->prepare(
            'INSERT INTO Incidents (tripId, reportedById, type, severity, description, location, routeModProposal, occurredAt, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, "PENDING_REVIEW")'
        );
        $stmt->execute([
            $tripId,
            $reportedBy,
            self::mapBack(self::INCIDENT_UI, in_str($d, 'type'), 'OTHER'),
            self::mapBack(self::SEVERITY_UI, in_str($d, 'severity'), 'MEDIUM'),
            in_str($d, 'description'),
            in_str($d, 'location'),
            in_str($d, 'routeModProposal'),
            $occurred,
        ]);
        $id = (int) self::pdo()->lastInsertId();
        // BR-26: escalate high-severity incidents to management.
        $severity = self::mapBack(self::SEVERITY_UI, in_str($d, 'severity'), 'MEDIUM');
        Audit::notifyRoles(
            $severity === 'HIGH' ? ['PRINCIPAL', 'ADMIN'] : ['PRINCIPAL', 'ADMIN'],
            'New ' . enum_low($severity) . ' severity incident reported',
            $severity === 'HIGH' ? 'DANGER' : 'WARNING',
            'Incident',
            $id
        );
        Audit::log(Auth::id(), 'CREATE', 'Incident', (string) $id, 'Reported incident');
        return Ids::format(Ids::INCIDENT, $id);
    }

    public static function reviewIncident(int $id, array $d, ?int $reviewerUserId = null): void
    {
        $status = enum_up(in_str($d, 'status', 'resolved'));
        if (!in_array($status, ['PENDING_REVIEW', 'RESOLVED'], true)) {
            Response::error('Invalid incident status.', Response::UNPROCESSABLE);
        }
        self::pdo()->prepare(
            'UPDATE Incidents SET status = ?, decisionComment = ?, reviewedById = ?, reviewedAt = NOW() WHERE id = ?'
        )->execute([
            $status,
            in_str($d, 'decisionComment'),
            staff_id_for_user($reviewerUserId ?? Auth::id()),
            $id,
        ]);
        Audit::log(Auth::id(), 'REVIEW', 'Incident', (string) $id, $status === 'RESOLVED' ? 'Incident resolved' : 'Incident reopened');
    }

    // ========================================================== maintenance

    public static function maintenanceRequests(): array
    {
        $sql = "SELECT m.id, m.assetType, m.vehicleId, m.assetId, m.requestedById, m.type, m.description,
                       m.urgency, m.isImmobilized, m.status, m.requestDate, m.completionDate, m.mileage,
                       m.estimatedCost, m.actualCost, m.decisionComment, m.partUsed, m.workSummary,
                       v.registrationNumber, rsm.userId AS requesterUserId
                FROM Vehicle_Maintenances m
                LEFT JOIN Vehicles v ON v.id = m.vehicleId
                LEFT JOIN Staff_Members rsm ON rsm.id = m.requestedById
                ORDER BY m.requestDate DESC, m.id DESC";
        $rows = self::pdo()->query($sql)->fetchAll();
        return array_map(static fn($r) => [
            'id'          => Ids::format(Ids::MAINT, $r['id']),
            'vehicleId'   => $r['vehicleId'] ? Ids::format(Ids::VEHICLE, $r['vehicleId']) : '',
            'vehicleReg'  => $r['registrationNumber'] ?? '',
            'assetType'   => enum_low($r['assetType']),
            'assetId'     => $r['assetId'] ? Ids::format(Ids::ASSET, $r['assetId']) : '',
            'driverId'    => staff_user_ref((int) $r['requestedById']),
            'type'        => self::MAINT_UI[$r['type']] ?? $r['type'],
            'description' => $r['description'],
            'urgency'     => self::SEVERITY_UI[$r['urgency']] ?? $r['urgency'],
            'estimatedCost' => $r['estimatedCost'] !== null ? (float) $r['estimatedCost'] : null,
            'actualCost'  => $r['actualCost'] !== null ? (float) $r['actualCost'] : null,
            'mileage'     => $r['mileage'] !== null ? (int) $r['mileage'] : null,
            'status'      => enum_low($r['status']),
            'decisionComment' => $r['decisionComment'] ?? '',
            'date'        => $r['requestDate'],
            'completionDate' => $r['completionDate'],
            'immobilized' => (bool) $r['isImmobilized'],
            'partUsed'    => $r['partUsed'] ?? '',
            'workSummary' => $r['workSummary'] ?? '',
        ], $rows);
    }

    public static function createMaintenance(array $d, ?int $requesterUserId = null): string
    {
        require_fields($d, ['type', 'description']);
        $requestedBy = staff_id_for_user($requesterUserId ?? Auth::id());
        if (!$requestedBy) {
            Response::error('Only staff accounts can raise maintenance requests.', Response::FORBIDDEN);
        }
        $assetType = enum_up(in_str($d, 'assetType', 'vehicle'));
        $vehicleId = Ids::parse($d['vehicleId'] ?? null);
        $assetId = Ids::parse($d['assetId'] ?? null);
        if ($assetType === 'VEHICLE' && !$vehicleId) {
            Response::error('A vehicle is required for vehicle maintenance.', Response::UNPROCESSABLE);
        }
        if ($assetType === 'EQUIPMENT' && !$assetId) {
            Response::error('An equipment asset is required for equipment maintenance.', Response::UNPROCESSABLE);
        }
        $categoryId = (int) (in_int($d, 'expenseCategoryId') ?? self::categoryIdByName('Transport & Maintenance'));
        $stmt = self::pdo()->prepare(
            'INSERT INTO Vehicle_Maintenances
                (assetType, vehicleId, assetId, requestedById, expenseCategoryId, academicYearId, type, description,
                 urgency, isImmobilized, status, requestDate, mileage, estimatedCost)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, "PENDING_AUTHORIZATION", ?, ?, ?)'
        );
        $stmt->execute([
            $assetType,
            $assetType === 'VEHICLE' ? $vehicleId : null,
            $assetType === 'EQUIPMENT' ? $assetId : null,
            $requestedBy,
            $categoryId,
            (int) (in_int($d, 'academicYearId') ?? current_academic_year_id()),
            self::mapBack(self::MAINT_UI, in_str($d, 'type'), 'REPAIR'),
            in_str($d, 'description'),
            self::mapBack(self::SEVERITY_UI, in_str($d, 'urgency', 'Medium'), 'MEDIUM'),
            in_bool($d, 'immobilized') ? 1 : 0,
            in_str($d, 'date', date('Y-m-d')),
            in_int($d, 'mileage'),
            in_float($d, 'estimatedCost'),
        ]);
        $id = (int) self::pdo()->lastInsertId();

        // Immobilised vehicle goes to IN_MAINTENANCE for the duration (BR-24/25).
        if ($assetType === 'VEHICLE' && in_bool($d, 'immobilized')) {
            $vId = (int) $vehicleId;
            self::pdo()->prepare("UPDATE Vehicles SET status = 'IN_MAINTENANCE' WHERE id = ?")->execute([$vId]);
        }

        // BR-25: warn when the same vehicle already has an open maintenance request.
        if ($assetType === 'VEHICLE') {
            $dup = self::pdo()->prepare(
                "SELECT COUNT(*) FROM Vehicle_Maintenances
                 WHERE vehicleId = ? AND id <> ? AND status IN ('PENDING_AUTHORIZATION','AUTHORIZED')"
            );
            $dup->execute([$vehicleId, $id]);
            if ((int) $dup->fetchColumn() > 0) {
                Audit::notifyRoles(['INVENTORY', 'PRINCIPAL'], 'Duplicate maintenance request for the same vehicle', 'WARNING', 'VehicleMaintenance', $id);
            }
        }
        Audit::notifyRoles(['INVENTORY', 'PRINCIPAL'], 'New maintenance request awaiting authorization', 'INFO', 'VehicleMaintenance', $id);
        Audit::log(Auth::id(), 'CREATE', 'VehicleMaintenance', (string) $id, 'Raised maintenance request');
        return Ids::format(Ids::MAINT, $id);
    }

    public static function decideMaintenance(int $id, array $d, ?int $deciderUserId = null): void
    {
        $status = enum_up(in_str($d, 'status', 'authorized'));
        if (!in_array($status, ['AUTHORIZED', 'REJECTED', 'COMPLETED'], true)) {
            Response::error('Invalid maintenance decision.', Response::UNPROCESSABLE);
        }
        $pdo = self::pdo();
        $row = $pdo->prepare('SELECT vehicleId, assetType, status FROM Vehicle_Maintenances WHERE id = ?');
        $row->execute([$id]);
        $maint = $row->fetch();
        if (!$maint) {
            Response::error('Maintenance request not found.', Response::NOT_FOUND);
        }

        $pdo->beginTransaction();
        try {
            $fields = ['status = ?', 'decisionComment = ?', 'decidedById = ?', 'decidedAt = NOW()'];
            $params = [$status, in_str($d, 'decisionComment'), staff_id_for_user($deciderUserId ?? Auth::id())];
            if ($status === 'COMPLETED') {
                $fields[] = 'actualCost = ?';      $params[] = in_float($d, 'actualCost');
                $fields[] = 'completionDate = ?';  $params[] = in_str($d, 'completionDate', date('Y-m-d'));
                $fields[] = 'partUsed = ?';        $params[] = in_str($d, 'partUsed');
                $fields[] = 'workSummary = ?';     $params[] = in_str($d, 'workSummary');
            }
            $params[] = $id;
            $pdo->prepare('UPDATE Vehicle_Maintenances SET ' . implode(', ', $fields) . ' WHERE id = ?')->execute($params);

            // Restore the vehicle to service when work finishes.
            if ($status === 'COMPLETED' && $maint['assetType'] === 'VEHICLE' && $maint['vehicleId']) {
                $pdo->prepare("UPDATE Vehicles SET status = 'ACTIVE' WHERE id = ? AND status = 'IN_MAINTENANCE'")
                    ->execute([(int) $maint['vehicleId']]);

                // BR-24: roll mileage forward if the request carried a higher reading.
                $mileage = in_int($d, 'mileage');
                if ($mileage !== null) {
                    $pdo->prepare('UPDATE Vehicles SET mileage = GREATEST(mileage, ?) WHERE id = ?')
                        ->execute([$mileage, (int) $maint['vehicleId']]);
                }

                // Record the expense so budgets reflect the spend (counted once).
                $actual = in_float($d, 'actualCost');
                if ($actual !== null && $actual > 0) {
                    $existing = $pdo->prepare('SELECT id FROM Vehicle_Expenses WHERE maintenanceId = ?');
                    $existing->execute([$id]);
                    if (!$existing->fetch()) {
                        $meta = $pdo->prepare('SELECT expenseCategoryId, academicYearId, description FROM Vehicle_Maintenances WHERE id = ?');
                        $meta->execute([$id]);
                        $m = $meta->fetch();
                        $pdo->prepare(
                            'INSERT INTO Vehicle_Expenses (vehicleId, expenseCategoryId, academicYearId, maintenanceId, expenseDate, amount, description)
                             VALUES (?, ?, ?, ?, ?, ?, ?)'
                        )->execute([
                            (int) $maint['vehicleId'],
                            (int) $m['expenseCategoryId'],
                            (int) $m['academicYearId'],
                            $id,
                            in_str($d, 'completionDate', date('Y-m-d')),
                            $actual,
                            'Maintenance: ' . $m['description'],
                        ]);
                    }
                }
            }
            $pdo->commit();
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
        Audit::log(Auth::id(), strtoupper($status), 'VehicleMaintenance', (string) $id, 'Maintenance ' . enum_low($status));
    }

    private static function categoryIdByName(string $name): int
    {
        $stmt = self::pdo()->prepare('SELECT id FROM Expense_Categories WHERE name = ? LIMIT 1');
        $stmt->execute([$name]);
        $row = $stmt->fetch();
        return $row ? (int) $row['id'] : 5;
    }

    // ------------------------------------------------------------- widgets

    /** Dashboard widgets: vehicle / document / route warnings. */
    public static function alerts(): array
    {
        $alerts = [];
        foreach (self::pdo()->query(
            "SELECT registrationNumber, documentType, expiryDate, status
             FROM v_vehicle_document_status WHERE status <> 'valid' ORDER BY expiryDate"
        )->fetchAll() as $r) {
            $alerts[] = [
                'type'    => 'document',
                'level'   => $r['status'] === 'expired' ? 'danger' : 'warning',
                'message' => sprintf('%s %s %s on %s', $r['registrationNumber'], $r['documentType'], $r['status'], $r['expiryDate']),
            ];
        }
        foreach (self::pdo()->query(
            'SELECT name, suspendReason FROM Transport_Routes WHERE isSuspended = 1'
        )->fetchAll() as $r) {
            $alerts[] = ['type' => 'route', 'level' => 'warning', 'message' => 'Route suspended: ' . $r['name'] . ($r['suspendReason'] ? ' — ' . $r['suspendReason'] : '')];
        }
        return $alerts;
    }
}
