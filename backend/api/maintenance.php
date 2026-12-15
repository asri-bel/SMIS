<?php
/**
 * SMIS API - Maintenance (vehicles + durable equipment).
 * backend/api/maintenance.php
 *
 *   GET  ?action=list
 *   POST ?action=create  { vehicleId|assetId, assetType, type, description, urgency, estimatedCost, mileage, immobilized }
 *   POST ?action=decide  { id, status, decisionComment, actualCost, completionDate, partUsed, workSummary, mileage }
 */

declare(strict_types=1);

require_once __DIR__ . '/../core/bootstrap.php';
require_once __DIR__ . '/../repositories/TransportRepository.php';

$action = $_GET['action'] ?? 'list';
$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');

if ($method === 'GET') {
    Auth::requireLogin();
    if ($action === 'list') {
        Response::success(TransportRepository::maintenanceRequests());
    }
    Response::error('Unknown maintenance action: ' . $action, Response::NOT_FOUND);
}

Response::requireMethod('POST');
$user = Auth::requireLogin();
$role = Auth::normaliseRole($user['role']);
$body = Response::body();

switch ($action) {
    case 'create':
        if (!in_array($role, ['DRIVER', 'INVENTORY', 'PRINCIPAL', 'ADMIN', 'SYSADMIN'], true)) {
            Response::error('Not permitted.', Response::FORBIDDEN);
        }
        $id = TransportRepository::createMaintenance($body);
        Response::success(['id' => $id], Response::CREATED, 'Maintenance request submitted.');

    case 'decide':
        if (!in_array($role, ['INVENTORY', 'PRINCIPAL', 'SYSADMIN'], true)) {
            Response::error('Only inventory or the principal can decide maintenance.', Response::FORBIDDEN);
        }
        $id = Ids::parse($body['id'] ?? null);
        if (!$id) {
            Response::error('Maintenance id is required.', Response::UNPROCESSABLE);
        }
        TransportRepository::decideMaintenance($id, $body);
        Response::success(null, Response::OK, 'Maintenance decision saved.');

    default:
        Response::error('Unknown maintenance action: ' . $action, Response::NOT_FOUND);
}
