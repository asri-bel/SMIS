<?php
/**
 * SMIS API - Classes, staff & reference data.
 * backend/api/classes_staff.php
 *
 *   GET  ?action=classes|enrolment|teachers|adminStaff|drivers|staff|reference
 *   POST ?action=createClass { level, name, capacity, room, scheduleSlot, teacherId }
 *   POST ?action=updateClass { id, ... }
 *   POST ?action=createTeacher | updateTeacher  { id?, name, subject, email, active? }
 *   POST ?action=createStaff   | updateStaff    { id?, name, department, roleTitle, email, active? }
 *   POST ?action=assignTeacher { classId, teacherId }
 */

declare(strict_types=1);

require_once __DIR__ . '/../core/bootstrap.php';
require_once __DIR__ . '/../repositories/AcademicRepository.php';

$action = $_GET['action'] ?? 'classes';
$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');

if ($method === 'GET') {
    Auth::requireLogin();
    switch ($action) {
        case 'classes':   Response::success(AcademicRepository::classes());
        case 'enrolment': Response::success(AcademicRepository::classEnrolment());
        case 'teachers':  Response::success(AcademicRepository::teachers());
        case 'adminStaff':Response::success(AcademicRepository::adminStaff());
        case 'drivers':   Response::success(AcademicRepository::drivers());
        case 'staff':     Response::success(AcademicRepository::staff());
        case 'reference': Response::success(AcademicRepository::referenceData());
        default:
            Response::error('Unknown classes_staff action: ' . $action, Response::NOT_FOUND);
    }
}

Response::requireMethod('POST');
Auth::requireRole(['PRINCIPAL', 'ADMIN', 'SYSADMIN']);
$body = Response::body();

switch ($action) {
    case 'createClass':
        require_fields($body, ['name']);
        $id = AcademicRepository::createClass($body);
        Response::success(['id' => Ids::format(Ids::SCHOOL_CLASS, $id)], Response::CREATED, 'Class created.');

    case 'updateClass':
        $id = Ids::parse($body['id'] ?? null);
        if (!$id) {
            Response::error('Class id is required.', Response::UNPROCESSABLE);
        }
        AcademicRepository::updateClass($id, $body);
        Response::success(null, Response::OK, 'Class updated.');

    case 'createTeacher':
        require_fields($body, ['name']);
        $id = AcademicRepository::createTeacher($body);
        Response::success(['id' => Ids::format(Ids::TEACHER, $id)], Response::CREATED, 'Teacher created.');

    case 'updateTeacher':
        $id = Ids::parse($body['id'] ?? null);
        if (!$id) {
            Response::error('Teacher id is required.', Response::UNPROCESSABLE);
        }
        AcademicRepository::updateTeacher($id, $body);
        Response::success(null, Response::OK, 'Teacher updated.');

    case 'createStaff':
        require_fields($body, ['name']);
        $id = AcademicRepository::createStaff($body);
        Response::success(['id' => Ids::format(Ids::STAFF, $id)], Response::CREATED, 'Staff member created.');

    case 'updateStaff':
        $id = Ids::parse($body['id'] ?? null);
        if (!$id) {
            Response::error('Staff id is required.', Response::UNPROCESSABLE);
        }
        AcademicRepository::updateStaff($id, $body);
        Response::success(null, Response::OK, 'Staff member updated.');

    case 'assignTeacher':
        $classId = Ids::parse($body['classId'] ?? null);
        if (!$classId) {
            Response::error('classId is required.', Response::UNPROCESSABLE);
        }
        AcademicRepository::assignTeacher($classId, Ids::parse($body['teacherId'] ?? null));
        Response::success(null, Response::OK, 'Teacher assigned.');

    default:
        Response::error('Unknown classes_staff action: ' . $action, Response::NOT_FOUND);
}
