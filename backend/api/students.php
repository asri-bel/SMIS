<?php
/**
 * SMIS API - Students.
 * backend/api/students.php
 *
 *   GET  ?action=list
 *   GET  ?action=get&id=STU001
 *   POST ?action=create            { firstName, lastName, gender, dob, guardian, guardianPhone, address, classId }
 *   POST ?action=update            { id, ... }
 *   POST ?action=assignClass       { studentId, classId, reason }
 *   POST ?action=transport         { studentId, routeId, stopId, requestedStopName, academicYearId, status }
 */

declare(strict_types=1);

require_once __DIR__ . '/../core/bootstrap.php';
require_once __DIR__ . '/../repositories/AcademicRepository.php';

$action = $_GET['action'] ?? 'list';
$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');

if ($method === 'GET') {
    Auth::requireLogin();
    switch ($action) {
        case 'list':
            Response::success(AcademicRepository::students());
        case 'get':
            $id = Ids::parse($_GET['id'] ?? null);
            $student = $id ? AcademicRepository::student($id) : null;
            if (!$student) {
                Response::error('Student not found.', Response::NOT_FOUND);
            }
            Response::success($student);
        default:
            Response::error('Unknown students action: ' . $action, Response::NOT_FOUND);
    }
}

Response::requireMethod('POST');
$user = Auth::requireRole(['PRINCIPAL', 'ADMIN', 'SYSADMIN']);
$body = Response::body();

switch ($action) {
    case 'create':
        require_fields($body, ['firstName', 'lastName']);
        $id = AcademicRepository::createStudent($body);
        Response::success(['id' => Ids::format(Ids::STUDENT, $id)], Response::CREATED, 'Student enrolled.');

    case 'update':
        $id = Ids::parse($body['id'] ?? null);
        if (!$id) {
            Response::error('Student id is required.', Response::UNPROCESSABLE);
        }
        AcademicRepository::updateStudent($id, $body);
        Response::success(null, Response::OK, 'Student updated.');

    case 'assignClass':
        $studentId = Ids::parse($body['studentId'] ?? $body['id'] ?? null);
        $classId = Ids::parse($body['classId'] ?? null);
        if (!$studentId || !$classId) {
            Response::error('studentId and classId are required.', Response::UNPROCESSABLE);
        }
        AcademicRepository::assignClass($studentId, $classId, in_str($body, 'reason', 'Class change'));
        Response::success(null, Response::OK, 'Class assignment updated.');

    case 'transport':
        $studentId = Ids::parse($body['studentId'] ?? null);
        if (!$studentId) {
            Response::error('studentId is required.', Response::UNPROCESSABLE);
        }
        $body['studentId'] = $studentId;
        AcademicRepository::setTransport($body);
        Response::success(null, Response::OK, 'Transport authorization saved.');

    default:
        Response::error('Unknown students action: ' . $action, Response::NOT_FOUND);
}
