<?php
/**
 * SMIS API - Full application snapshot.
 * backend/api/bootstrap.php
 *
 * Returns every dataset the front-end needs, shaped exactly like the
 * DataStore object, so pages can render from live database data instead of
 * localStorage. Requires an authenticated session.
 */

declare(strict_types=1);

require_once __DIR__ . '/../core/bootstrap.php';
require_once __DIR__ . '/../repositories/AcademicRepository.php';
require_once __DIR__ . '/../repositories/InventoryRepository.php';
require_once __DIR__ . '/../repositories/ProcurementRepository.php';
require_once __DIR__ . '/../repositories/TransportRepository.php';
require_once __DIR__ . '/../repositories/ActivityRepository.php';
require_once __DIR__ . '/../repositories/ReportRepository.php';

Response::requireMethod('GET');
$user = Auth::requireLogin();

$pdo = smis_db();

// ---------------------------------------------------------------- users list
$users = array_map(static fn($r) => [
    'id'     => Ids::user($r['id']),
    'userId' => (int) $r['id'],
    'name'   => $r['fullName'],
    'email'  => $r['email'],
    'role'   => strtolower((string) $r['role']),
    'active' => (bool) $r['isActive'],
], $pdo->query('SELECT id, fullName, email, role, isActive FROM Users ORDER BY id')->fetchAll());

// ---------------------------------------------------------------- assembly
$snapshot = [
    'currentUser'        => $user,
    'users'              => $users,
    'students'           => AcademicRepository::students(),
    'classes'            => AcademicRepository::classes(),
    'teachers'           => AcademicRepository::teachers(),
    'adminStaff'         => AcademicRepository::adminStaff(),
    'staff'              => AcademicRepository::staff(),
    'drivers'            => AcademicRepository::drivers(),
    'activities'         => ActivityRepository::activities(),
    'items'              => InventoryRepository::items(),
    'stockMovements'     => InventoryRepository::movements(),
    'physicalInventories'=> InventoryRepository::physicalInventories(),
    'lowStockItems'      => InventoryRepository::lowStockItems(),
    'suppliers'          => ProcurementRepository::suppliers(),
    'purchaseRequests'   => ProcurementRepository::purchaseRequests(),
    'rfqs'               => ProcurementRepository::rfqs(),
    'quotations'         => ProcurementRepository::quotations(),
    'purchaseOrders'     => ProcurementRepository::purchaseOrders(),
    'deliveries'         => ProcurementRepository::deliveries(),
    'invoices'           => ProcurementRepository::invoices(),
    'payments'           => ProcurementRepository::payments(),
    'routes'             => TransportRepository::routes(),
    'vehicles'           => TransportRepository::vehicles(),
    'trips'              => TransportRepository::trips(),
    'incidents'          => TransportRepository::incidents(),
    'maintenanceRequests'=> TransportRepository::maintenanceRequests(),
    'notifications'      => ReportRepository::notificationsFor((int) $user['id']),
    'auditLog'           => ReportRepository::auditLog(200),
    'academicYears'      => AcademicRepository::yearLabels(),
    'yearMetrics'        => ReportRepository::yearMetrics(),
    'budget'             => ReportRepository::budget(),
    'dashboard'          => ReportRepository::dashboardSummary(),
    'transportAlerts'    => TransportRepository::alerts(),
    'reference'          => AcademicRepository::referenceData(),
];

Response::success($snapshot, Response::OK, 'Snapshot loaded.');
