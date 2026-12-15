<?php
/**
 * SMIS API - Dashboard widgets.
 * backend/api/dashboard.php
 *
 *   GET ?action=summary        -> headline counters
 *   GET ?action=alerts         -> transport / stock / procurement warnings
 */

declare(strict_types=1);

require_once __DIR__ . '/../core/bootstrap.php';
require_once __DIR__ . '/../repositories/ReportRepository.php';
require_once __DIR__ . '/../repositories/InventoryRepository.php';
require_once __DIR__ . '/../repositories/TransportRepository.php';
require_once __DIR__ . '/../repositories/ProcurementRepository.php';

Response::requireMethod('GET');
Auth::requireLogin();

$action = $_GET['action'] ?? 'summary';

switch ($action) {
    case 'summary':
        Response::success(ReportRepository::dashboardSummary());

    case 'alerts':
        $alerts = [];
        foreach (InventoryRepository::lowStockItems() as $item) {
            $alerts[] = [
                'type'    => $item['expiringSoon'] ? 'expiry' : 'stock',
                'level'   => 'warning',
                'message' => sprintf('%s — %d on hand (min %d)', $item['name'], $item['onHand'], $item['minimum']),
            ];
        }
        foreach (TransportRepository::alerts() as $a) {
            $alerts[] = $a;
        }
        foreach (ProcurementRepository::purchaseRequests() as $pr) {
            if ($pr['status'] === 'pending_approval') {
                $alerts[] = ['type' => 'procurement', 'level' => 'info', 'message' => 'Purchase request ' . $pr['id'] . ' awaiting approval'];
            }
        }
        Response::success($alerts);

    case 'budget':
        Response::success(ReportRepository::budget());

    default:
        Response::error('Unknown dashboard action: ' . $action, Response::NOT_FOUND);
}
