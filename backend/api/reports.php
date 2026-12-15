<?php
/**
 * SMIS API - Reports & metrics.
 * backend/api/reports.php
 *
 *   GET ?action=summary|budget|yearMetrics|consumption|expenditure[&yearId=]
 */

declare(strict_types=1);

require_once __DIR__ . '/../core/bootstrap.php';
require_once __DIR__ . '/../repositories/ReportRepository.php';

Response::requireMethod('GET');
Auth::requireLogin();

$action = $_GET['action'] ?? 'summary';
$yearId = Ids::parse($_GET['yearId'] ?? null);

switch ($action) {
    case 'summary':     Response::success(ReportRepository::dashboardSummary());
    case 'budget':      Response::success(ReportRepository::budget($yearId));
    case 'yearMetrics': Response::success(ReportRepository::yearMetrics());
    case 'consumption': Response::success(ReportRepository::consumptionByItem($yearId, (int) ($_GET['limit'] ?? 20)));
    case 'expenditure': Response::success(ReportRepository::expenditureByCategory($yearId));
    case 'audit':       Response::success(ReportRepository::auditLog((int) ($_GET['limit'] ?? 200)));
    default:
        Response::error('Unknown reports action: ' . $action, Response::NOT_FOUND);
}
