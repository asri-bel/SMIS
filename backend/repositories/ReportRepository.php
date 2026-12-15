<?php
/**
 * SMIS - Reporting & metrics (dashboard widgets, budget, year comparison).
 * backend/repositories/ReportRepository.php
 *
 * All figures come straight from the SQL views so nothing is stored twice
 * (BR-20: each amount counted exactly once).
 */

declare(strict_types=1);

require_once __DIR__ . '/../core/Ids.php';

final class ReportRepository
{
    private static function pdo(): PDO
    {
        return smis_db();
    }

    // ------------------------------------------------------------ dashboard

    public static function dashboardSummary(): array
    {
        $pdo = self::pdo();

        $scalar = static function (string $sql) use ($pdo): int {
            return (int) $pdo->query($sql)->fetchColumn();
        };

        return [
            'students'        => $scalar("SELECT COUNT(*) FROM Students WHERE status = 'ACTIVE'"),
            'classes'         => $scalar('SELECT COUNT(*) FROM School_Classes WHERE isActive = 1'),
            'teachers'        => $scalar("SELECT COUNT(*) FROM Staff_Members WHERE staffRole = 'TEACHER' AND isActive = 1"),
            'staff'           => $scalar("SELECT COUNT(*) FROM Staff_Members WHERE isActive = 1"),
            'items'           => $scalar('SELECT COUNT(*) FROM Items WHERE isActive = 1'),
            'lowStock'        => $scalar('SELECT COUNT(*) FROM v_item_stock WHERE isActive = 1 AND isLowStock = 1'),
            'expiringSoon'    => $scalar('SELECT COUNT(*) FROM v_item_stock WHERE isActive = 1 AND isExpiringSoon = 1'),
            'pendingRequests' => $scalar("SELECT COUNT(*) FROM Purchase_Requests WHERE status = 'PENDING_APPROVAL'"),
            'openOrders'      => $scalar("SELECT COUNT(*) FROM Purchase_Orders WHERE status NOT IN ('DELIVERED','CANCELLED')"),
            'unpaidInvoices'  => $scalar("SELECT COUNT(*) FROM Invoices WHERE status NOT IN ('PAID','CANCELLED')"),
            'suppliers'       => $scalar('SELECT COUNT(*) FROM Suppliers WHERE isActive = 1'),
            'routes'          => $scalar('SELECT COUNT(*) FROM Transport_Routes'),
            'suspendedRoutes' => $scalar('SELECT COUNT(*) FROM Transport_Routes WHERE isSuspended = 1'),
            'vehicles'        => $scalar("SELECT COUNT(*) FROM Vehicles WHERE status <> 'RETIRED'"),
            'documentAlerts'  => $scalar("SELECT COUNT(*) FROM v_vehicle_document_status WHERE status <> 'valid'"),
            'maintenance'     => $scalar("SELECT COUNT(*) FROM Vehicle_Maintenances WHERE status = 'PENDING_AUTHORIZATION'"),
            'incidents'       => $scalar("SELECT COUNT(*) FROM Incidents WHERE status = 'PENDING_REVIEW'"),
            'activities'      => $scalar("SELECT COUNT(*) FROM Activities WHERE status = 'PLANNED'"),
        ];
    }

    /** Recent notifications for the signed-in user (bell menu). */
    public static function notificationsFor(?int $userId, int $limit = 50): array
    {
        if (!$userId) {
            return [];
        }
        $stmt = self::pdo()->prepare(
            'SELECT id, message, type, entityType, entityId, isRead, created_at
             FROM Notifications WHERE userId = ?
             ORDER BY created_at DESC LIMIT ' . (int) $limit
        );
        $stmt->execute([$userId]);
        return array_map(static fn($r) => [
            'id'         => (int) $r['id'],
            'message'    => $r['message'],
            'type'       => strtolower((string) $r['type']),
            'entityType' => $r['entityType'],
            'entityId'   => $r['entityId'] !== null ? (int) $r['entityId'] : null,
            'read'       => (bool) $r['isRead'],
            'timestamp'  => str_replace(' ', 'T', (string) $r['created_at']),
        ], $stmt->fetchAll());
    }

    // --------------------------------------------------------------- budget

    public static function budget(?int $academicYearId = null): array
    {
        $yearId = $academicYearId ?? current_academic_year_id();
        $stmt = self::pdo()->prepare(
            'SELECT category, allocatedAmount, spent, committed, available
             FROM v_budget_status WHERE academicYearId = ? ORDER BY category'
        );
        $stmt->execute([$yearId]);

        $total = 0.0;
        $spent = 0.0;
        $committed = 0.0;
        $categories = [];
        foreach ($stmt->fetchAll() as $r) {
            $total     += (float) $r['allocatedAmount'];
            $spent     += (float) $r['spent'];
            $committed += (float) $r['committed'];
            $categories[$r['category']] = [
                'allocated' => (float) $r['allocatedAmount'],
                'spent'     => (float) $r['spent'],
                'committed' => (float) $r['committed'],
                'available' => (float) $r['available'],
            ];
        }
        return [
            'academicYearId' => $yearId,
            'total'          => $total,
            'spent'          => $spent,
            'committed'      => $committed,
            'available'      => $total - $spent - $committed,
            'lastUpdated'    => date('Y-m-d'),
            'categories'     => $categories,
        ];
    }

    /** BR-14: warn when a request would push its category over budget. */
    public static function budgetWarning(int $academicYearId, int $expenseCategoryId, float $amount): ?string
    {
        $stmt = self::pdo()->prepare(
            'SELECT category, available FROM v_budget_status WHERE academicYearId = ? AND expenseCategoryId = ? LIMIT 1'
        );
        $stmt->execute([$academicYearId, $expenseCategoryId]);
        $row = $stmt->fetch();
        if (!$row) {
            return null;
        }
        if ($amount > (float) $row['available']) {
            return sprintf(
                'This request (%s) exceeds the remaining %s budget (%s).',
                number_format($amount, 2),
                $row['category'],
                number_format((float) $row['available'], 2)
            );
        }
        return null;
    }

    // ---------------------------------------------------------- year report

    /** Consumption / enrolment / expenditure per academic year. */
    public static function yearMetrics(): array
    {
        $rows = self::pdo()->query(
            'SELECT label, enrolment, consumptionUnits, expenditure FROM v_year_metrics ORDER BY label'
        )->fetchAll();
        $out = [];
        foreach ($rows as $r) {
            $out[$r['label']] = [
                'enrolment'        => (int) $r['enrolment'],
                'consumptionUnits' => (int) $r['consumptionUnits'],
                'expenditure'      => (float) $r['expenditure'],
            ];
        }
        return $out;
    }

    /** Consumption split by item for a year (top consumers first). */
    public static function consumptionByItem(?int $academicYearId = null, int $limit = 20): array
    {
        $pdo = self::pdo();
        if ($academicYearId) {
            $stmt = $pdo->prepare(
                "SELECT i.code, i.name, i.trackingType, SUM(m.quantity) AS issued
                 FROM Stock_Movements m
                 JOIN Items i ON i.id = m.itemId
                 JOIN Academic_Years y ON y.id = ?
                 WHERE m.movementType = 'ISSUE'
                   AND m.movementDate >= y.startDate AND m.movementDate < y.endDate + INTERVAL 1 DAY
                 GROUP BY i.id, i.code, i.name, i.trackingType
                 ORDER BY issued DESC LIMIT " . (int) $limit
            );
            $stmt->execute([$academicYearId]);
        } else {
            $stmt = $pdo->query(
                "SELECT i.code, i.name, i.trackingType, SUM(m.quantity) AS issued
                 FROM Stock_Movements m JOIN Items i ON i.id = m.itemId
                 WHERE m.movementType = 'ISSUE'
                 GROUP BY i.id, i.code, i.name, i.trackingType
                 ORDER BY issued DESC LIMIT " . (int) $limit
            );
        }
        return array_map(static fn($r) => [
            'code'     => $r['code'],
            'name'     => $r['name'],
            'type'     => enum_low($r['trackingType']),
            'issued'   => (int) $r['issued'],
        ], $stmt->fetchAll());
    }

    /** Expenditure per category for a year. */
    public static function expenditureByCategory(?int $academicYearId = null): array
    {
        $yearId = $academicYearId ?? current_academic_year_id();
        $stmt = self::pdo()->prepare(
            'SELECT category, allocatedAmount, spent, committed, available
             FROM v_budget_status WHERE academicYearId = ? ORDER BY spent DESC'
        );
        $stmt->execute([$yearId]);
        return array_map(static fn($r) => [
            'category'  => $r['category'],
            'allocated' => (float) $r['allocatedAmount'],
            'spent'     => (float) $r['spent'],
            'committed' => (float) $r['committed'],
            'available' => (float) $r['available'],
        ], $stmt->fetchAll());
    }

    // ----------------------------------------------------------- audit trail

    /** Recent audit-log entries, newest first. */
    public static function auditLog(int $limit = 200, ?string $entity = null): array
    {
        $limit = max(1, min($limit, 1000));
        $sql = 'SELECT a.id, a.userId, a.actorLabel, a.action, a.entity, a.entityId, a.details, a.ipAddress, a.created_at
                FROM Audit_Log a';
        $params = [];
        if ($entity) {
            $sql .= ' WHERE a.entity = ?';
            $params[] = $entity;
        }
        $sql .= ' ORDER BY a.created_at DESC, a.id DESC LIMIT ' . $limit;
        $stmt = self::pdo()->prepare($sql);
        $stmt->execute($params);
        return array_map(static fn($r) => [
            'id'        => (int) $r['id'],
            'userId'    => $r['userId'] !== null ? (int) $r['userId'] : null,
            'userRef'   => $r['userId'] !== null ? Ids::user((int) $r['userId']) : null,
            'user'      => $r['actorLabel'],
            'action'    => $r['action'],
            'entity'    => $r['entity'],
            'entityId'  => $r['entityId'],
            'details'   => $r['details'],
            'ip'        => $r['ipAddress'],
            'timestamp' => str_replace(' ', 'T', (string) $r['created_at']),
        ], $stmt->fetchAll());
    }
}
