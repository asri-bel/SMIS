<?php
/**
 * SMIS API - Activities (school events).
 * backend/api/activities.php
 *
 *   GET  ?action=list
 *   POST ?action=create  { name, date, classes[], description, attachmentNote, vehicleId, resources[] }
 *   POST ?action=update  { id, ... }
 *   POST ?action=status  { id, status }   planned|cancelled|done
 */

declare(strict_types=1);

require_once __DIR__ . '/../core/bootstrap.php';
require_once __DIR__ . '/../repositories/ActivityRepository.php';

$action = $_GET['action'] ?? 'list';
$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');

if ($method === 'GET') {
    Auth::requireLogin();
    if ($action === 'list') {
        Response::success(ActivityRepository::activities());
    }
    Response::error('Unknown activities action: ' . $action, Response::NOT_FOUND);
}

Response::requireMethod('POST');
Auth::requireRole(['PRINCIPAL', 'ADMIN', 'INVENTORY', 'SYSADMIN']);
$body = Response::body();

switch ($action) {
    case 'create':
        require_fields($body, ['name', 'date']);
        $id = ActivityRepository::createActivity($body);
        Response::success(['id' => Ids::format(Ids::ACTIVITY, $id)], Response::CREATED, 'Activity created.');

    case 'update':
        $id = Ids::parse($body['id'] ?? null);
        if (!$id) {
            Response::error('Activity id is required.', Response::UNPROCESSABLE);
        }
        ActivityRepository::updateActivity($id, $body);
        Response::success(null, Response::OK, 'Activity updated.');

    case 'status':
        $id = Ids::parse($body['id'] ?? null);
        $status = in_str($body, 'status');
        if (!$id || !$status) {
            Response::error('Activity id and status are required.', Response::UNPROCESSABLE);
        }
        ActivityRepository::setActivityStatus($id, $status);
        Response::success(null, Response::OK, 'Activity status updated.');

    default:
        Response::error('Unknown activities action: ' . $action, Response::NOT_FOUND);
}
