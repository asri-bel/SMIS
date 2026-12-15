<?php
/**
 * SMIS API - Notifications (bell).
 * backend/api/notifications.php
 *
 *   GET  ?action=list          -> current user's notifications
 *   POST ?action=read          -> { id }   mark one read
 *   POST ?action=readAll       -> mark all read
 */

declare(strict_types=1);

require_once __DIR__ . '/../core/bootstrap.php';
require_once __DIR__ . '/../repositories/ReportRepository.php';

$user = Auth::requireLogin();
$userId = (int) $user['id'];
$action = $_GET['action'] ?? 'list';
$body = Response::body();

switch ($action) {
    case 'list':
        Response::requireMethod('GET');
        Response::success(ReportRepository::notificationsFor($userId));

    case 'read':
        Response::requireMethod('POST');
        $id = Ids::parse($body['id'] ?? null);
        if (!$id) {
            Response::error('A notification id is required.', Response::UNPROCESSABLE);
        }
        // Scope the update to the current user so ids cannot be tampered with.
        smis_db()->prepare('UPDATE Notifications SET isRead = 1 WHERE id = ? AND userId = ?')->execute([$id, $userId]);
        Response::success(null, Response::OK, 'Notification marked read.');

    case 'readAll':
        Response::requireMethod('POST');
        smis_db()->prepare('UPDATE Notifications SET isRead = 1 WHERE userId = ?')->execute([$userId]);
        Response::success(null, Response::OK, 'All notifications marked read.');

    default:
        Response::error('Unknown notifications action: ' . $action, Response::NOT_FOUND);
}
