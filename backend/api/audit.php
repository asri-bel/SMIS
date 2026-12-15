<?php
/**
 * SMIS API - Audit trail.
 * backend/api/audit.php
 *
 *   GET ?action=list[&entity=..&limit=..]  -> recent audit entries
 */

declare(strict_types=1);

require_once __DIR__ . '/../core/bootstrap.php';
require_once __DIR__ . '/../repositories/ReportRepository.php';

Response::requireMethod('GET');
Auth::requireRole(['PRINCIPAL', 'SYSADMIN', 'INVENTORY', 'ADMIN']);

$action = $_GET['action'] ?? 'list';

switch ($action) {
    case 'list':
        Response::success(ReportRepository::auditLog(
            (int) ($_GET['limit'] ?? 200),
            in_str($_GET, 'entity')
        ));

    default:
        Response::error('Unknown audit action: ' . $action, Response::NOT_FOUND);
}
