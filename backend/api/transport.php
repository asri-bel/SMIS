<?php
/**
 * SMIS API - Transport (vehicles, routes, trips, incidents).
 * backend/api/transport.php
 *
 *   GET  ?action=vehicles|routes|trips|incidents|changes|alerts
 *   POST ?action=... (see switch below)
 */

declare(strict_types=1);

require_once __DIR__ . '/../core/bootstrap.php';
require_once __DIR__ . '/../repositories/TransportRepository.php';
require_once __DIR__ . '/../repositories/AcademicRepository.php';

$action = $_GET['action'] ?? 'routes';
$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');

if ($method === 'GET') {
    Auth::requireLogin();
    switch ($action) {
        case 'vehicles':  Response::success(TransportRepository::vehicles());
        case 'routes':    Response::success(TransportRepository::routes());
        case 'trips':     Response::success(TransportRepository::trips());
        case 'incidents': Response::success(TransportRepository::incidents());
        case 'changes':   Response::success(TransportRepository::routeChanges(Ids::parse($_GET['routeId'] ?? null)));
        case 'alerts':    Response::success(TransportRepository::alerts());
        case 'drivers':   Response::success(AcademicRepository::drivers());
        default:
            Response::error('Unknown transport action: ' . $action, Response::NOT_FOUND);
    }
}

Response::requireMethod('POST');
$user = Auth::requireLogin();
$role = Auth::normaliseRole($user['role']);
$body = Response::body();

$management = in_array($role, ['PRINCIPAL', 'ADMIN', 'SYSADMIN', 'INVENTORY'], true);
$driver     = $role === 'DRIVER';

switch ($action) {
    // -------------------------------------------------------------- vehicles
    case 'createVehicle':
        if (!$management) { Response::error('Not permitted.', Response::FORBIDDEN); }
        $id = TransportRepository::createVehicle($body);
        Response::success(['id' => $id], Response::CREATED, 'Vehicle created.');

    case 'updateVehicle':
        if (!$management) { Response::error('Not permitted.', Response::FORBIDDEN); }
        $id = Ids::parse($body['id'] ?? null);
        if (!$id) { Response::error('Vehicle id is required.', Response::UNPROCESSABLE); }
        TransportRepository::updateVehicle($id, $body);
        Response::success(null, Response::OK, 'Vehicle updated.');

    case 'addVehicleDocument':
        if (!$management) { Response::error('Not permitted.', Response::FORBIDDEN); }
        $vehicleId = Ids::parse($body['vehicleId'] ?? null);
        if (!$vehicleId) { Response::error('vehicleId is required.', Response::UNPROCESSABLE); }
        TransportRepository::addVehicleDocument($vehicleId, $body);
        Response::success(null, Response::CREATED, 'Vehicle document saved.');

    // ---------------------------------------------------------------- routes
    case 'createRoute':
        if (!$management) { Response::error('Not permitted.', Response::FORBIDDEN); }
        $id = TransportRepository::createRoute($body);
        Response::success(['id' => $id], Response::CREATED, 'Route created.');

    case 'updateRoute':
        if (!$management) { Response::error('Not permitted.', Response::FORBIDDEN); }
        $id = Ids::parse($body['id'] ?? null);
        if (!$id) { Response::error('Route id is required.', Response::UNPROCESSABLE); }
        TransportRepository::updateRoute($id, $body);
        Response::success(null, Response::OK, 'Route updated.');

    case 'setRouteStatus':
        if (!$management) { Response::error('Not permitted.', Response::FORBIDDEN); }
        $id = Ids::parse($body['id'] ?? null);
        $status = in_str($body, 'status');
        if (!$id || !$status) { Response::error('Route id and status are required.', Response::UNPROCESSABLE); }
        TransportRepository::setRouteStatus($id, $status);
        Response::success(null, Response::OK, 'Route status updated.');

    case 'suspendRoute':
        if (!$management) { Response::error('Not permitted.', Response::FORBIDDEN); }
        $id = Ids::parse($body['id'] ?? null);
        if (!$id) { Response::error('Route id is required.', Response::UNPROCESSABLE); }
        TransportRepository::suspendRoute($id, in_bool($body, 'suspend', true), in_str($body, 'reason'));
        Response::success(null, Response::OK, 'Route suspension updated.');

    case 'acknowledgeChange':
        if (!$driver && !$management) { Response::error('Not permitted.', Response::FORBIDDEN); }
        $changeId = Ids::parse($body['changeId'] ?? $body['id'] ?? null);
        if (!$changeId) { Response::error('changeId is required.', Response::UNPROCESSABLE); }
        TransportRepository::acknowledgeRouteChange($changeId);
        Response::success(null, Response::OK, 'Route change acknowledged.');

    // ----------------------------------------------------------------- trips
    case 'createTrip':
        if (!$driver && !$management) { Response::error('Not permitted.', Response::FORBIDDEN); }
        $id = TransportRepository::createTrip($body);
        Response::success(['id' => $id], Response::CREATED, 'Trip started.');

    case 'updateTrip':
        if (!$driver && !$management) { Response::error('Not permitted.', Response::FORBIDDEN); }
        $id = Ids::parse($body['id'] ?? null);
        if (!$id) { Response::error('Trip id is required.', Response::UNPROCESSABLE); }
        TransportRepository::updateTrip($id, $body);
        Response::success(null, Response::OK, 'Trip updated.');

    case 'updateTripStop':
        if (!$driver && !$management) { Response::error('Not permitted.', Response::FORBIDDEN); }
        $tripId = Ids::parse($body['tripId'] ?? null);
        $stopOrder = in_int($body, 'stopOrder');
        if (!$tripId || $stopOrder === null) {
            Response::error('tripId and stopOrder are required.', Response::UNPROCESSABLE);
        }
        TransportRepository::updateTripStop($tripId, $stopOrder, $body);
        Response::success(null, Response::OK, 'Trip stop updated.');

    // ------------------------------------------------------------- incidents
    case 'createIncident':
        if (!$driver && !$management) { Response::error('Not permitted.', Response::FORBIDDEN); }
        $id = TransportRepository::createIncident($body);
        Response::success(['id' => $id], Response::CREATED, 'Incident reported.');

    case 'reviewIncident':
        if (!$management) { Response::error('Not permitted.', Response::FORBIDDEN); }
        $id = Ids::parse($body['id'] ?? null);
        if (!$id) { Response::error('Incident id is required.', Response::UNPROCESSABLE); }
        TransportRepository::reviewIncident($id, $body);
        Response::success(null, Response::OK, 'Incident reviewed.');

    default:
        Response::error('Unknown transport action: ' . $action, Response::NOT_FOUND);
}
