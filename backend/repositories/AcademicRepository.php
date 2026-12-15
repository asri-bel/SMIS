<?php
/**
 * SMIS - Academic data (years, classes, students, staff) + reference lists.
 * backend/repositories/AcademicRepository.php
 */

declare(strict_types=1);

require_once __DIR__ . '/../core/Ids.php';
require_once __DIR__ . '/../core/Response.php';

final class AcademicRepository
{
    private static function pdo(): PDO
    {
        return smis_db();
    }

    // ------------------------------------------------------------ reference

    public static function years(): array
    {
        $rows = self::pdo()->query(
            'SELECT id, label, startDate, endDate, isCurrent FROM Academic_Years ORDER BY startDate'
        )->fetchAll();
        return array_map(static fn($r) => [
            'id'        => (int) $r['id'],
            'label'     => $r['label'],
            'startDate' => $r['startDate'],
            'endDate'   => $r['endDate'],
            'isCurrent' => (bool) $r['isCurrent'],
        ], $rows);
    }

    public static function yearLabels(): array
    {
        return array_column(self::years(), 'label');
    }

    public static function departments(): array
    {
        return self::pdo()->query('SELECT id, name FROM Departments ORDER BY name')->fetchAll();
    }

    public static function expenseCategories(): array
    {
        return self::pdo()->query('SELECT id, name FROM Expense_Categories ORDER BY id')->fetchAll();
    }

    public static function stockLocations(): array
    {
        return self::pdo()->query('SELECT id, name, isQuarantine FROM Stock_Locations ORDER BY id')->fetchAll();
    }

    public static function documentTypes(): array
    {
        return self::pdo()->query('SELECT id, name FROM Document_Types ORDER BY id')->fetchAll();
    }

    /** Everything the UI needs to render <select> menus. */
    public static function referenceData(): array
    {
        return [
            'departments'       => self::departments(),
            'expenseCategories' => self::expenseCategories(),
            'stockLocations'    => self::stockLocations(),
            'documentTypes'     => self::documentTypes(),
            'academicYears'     => self::years(),
        ];
    }

    // -------------------------------------------------------------- classes

    public static function classes(): array
    {
        $sql = "SELECT c.id, c.name, c.level, c.capacity, c.room, c.scheduleSlot, c.isActive,
                       y.label AS academicYear, y.id AS academicYearId,
                       c.teacherId,
                       TRIM(CONCAT(COALESCE(sm.firstName,''), ' ', COALESCE(sm.lastName,''))) AS teacherName,
                       (SELECT COUNT(*) FROM Student_Class_History h
                         WHERE h.classId = c.id AND h.endDate IS NULL) AS enrolled
                FROM School_Classes c
                JOIN Academic_Years y ON y.id = c.academicYearId
                LEFT JOIN Staff_Members sm ON sm.id = c.teacherId
                ORDER BY c.level, c.name";
        $rows = self::pdo()->query($sql)->fetchAll();

        return array_map(static fn($r) => [
            'id'            => Ids::format(Ids::SCHOOL_CLASS, $r['id']),
            'name'          => $r['name'],
            'level'         => $r['level'],
            'teacher'       => $r['teacherName'] !== '' ? $r['teacherName'] : '—',
            'teacherId'     => Ids::format(Ids::TEACHER, $r['teacherId']),
            'academicYear'  => $r['academicYear'],
            'room'          => $r['room'],
            'capacity'      => (int) $r['capacity'],
            'scheduleSlot'  => $r['scheduleSlot'],
            'active'        => (bool) $r['isActive'],
            'enrolled'      => (int) $r['enrolled'],
        ], $rows);
    }

    public static function classEnrolment(): array
    {
        $rows = self::pdo()->query(
            'SELECT classId, academicYearId, name, level, capacity, isActive, enrolled FROM v_class_enrolment ORDER BY level, name'
        )->fetchAll();
        return array_map(static fn($r) => [
            'classId'   => Ids::format(Ids::SCHOOL_CLASS, $r['classId']),
            'name'      => $r['name'],
            'level'     => $r['level'],
            'capacity'  => (int) $r['capacity'],
            'enrolled'  => (int) $r['enrolled'],
            'available' => max(0, (int) $r['capacity'] - (int) $r['enrolled']),
            'isActive'  => (bool) $r['isActive'],
        ], $rows);
    }

    public static function createClass(array $d): int
    {
        $pdo = self::pdo();
        $yearId = in_int($d, 'academicYearId') ?: current_academic_year_id();
        $stmt = $pdo->prepare(
            'INSERT INTO School_Classes (academicYearId, level, name, capacity, room, scheduleSlot, teacherId, isActive)
             VALUES (?, ?, ?, ?, ?, ?, ?, 1)'
        );
        $stmt->execute([
            $yearId,
            in_str($d, 'level', 'Grade'),
            in_str($d, 'name', 'Class'),
            in_int($d, 'capacity', 30),
            in_str($d, 'room'),
            in_str($d, 'scheduleSlot'),
            Ids::parse($d['teacherId'] ?? null),
        ]);
        return (int) $pdo->lastInsertId();
    }

    public static function updateClass(int $id, array $d): void
    {
        $fields = [];
        $params = [];
        $map = [
            'level'        => 'level',
            'name'         => 'name',
            'capacity'     => 'capacity',
            'room'         => 'room',
            'scheduleSlot' => 'scheduleSlot',
        ];
        foreach ($map as $key => $col) {
            if (array_key_exists($key, $d)) {
                $fields[] = "`$col` = ?";
                $params[] = $key === 'capacity' ? (int) $d[$key] : trim((string) $d[$key]);
            }
        }
        if (array_key_exists('teacherId', $d)) {
            $fields[] = '`teacherId` = ?';
            $params[] = Ids::parse($d['teacherId']);
        }
        if (array_key_exists('active', $d)) {
            $fields[] = '`isActive` = ?';
            $params[] = (int) (bool) $d['active'];
        }
        if (!$fields) {
            return;
        }
        $params[] = $id;
        self::pdo()->prepare('UPDATE School_Classes SET ' . implode(', ', $fields) . ' WHERE id = ?')
            ->execute($params);
    }

    // --------------------------------------------------------------- staff

    public static function teachers(): array
    {
        $pdo = self::pdo();
        $rows = $pdo->query(
            "SELECT id, firstName, lastName, email, subject, isActive
             FROM Staff_Members WHERE staffRole = 'TEACHER' ORDER BY lastName, firstName"
        )->fetchAll();

        $byTeacher = [];
        $cls = $pdo->query('SELECT id, teacherId, scheduleSlot FROM School_Classes WHERE isActive = 1')->fetchAll();
        foreach ($cls as $c) {
            if ($c['teacherId']) {
                $byTeacher[(int) $c['teacherId']][] = $c;
            }
        }

        return array_map(static function ($r) use ($byTeacher) {
            $assigned = $byTeacher[(int) $r['id']] ?? [];
            return [
                'id'             => Ids::format(Ids::TEACHER, $r['id']),
                'name'           => trim($r['firstName'] . ' ' . $r['lastName']),
                'subject'        => $r['subject'],
                'email'          => $r['email'],
                'assignedClasses'=> array_values(array_filter(array_map(static fn($c) => Ids::format(Ids::SCHOOL_CLASS, $c['id']), $assigned))),
                'scheduleSlots'  => array_values(array_unique(array_filter(array_column($assigned, 'scheduleSlot')))),
                'active'         => (bool) $r['isActive'],
            ];
        }, $rows);
    }

    public static function adminStaff(): array
    {
        $sql = "SELECT sm.id, sm.firstName, sm.lastName, sm.email, sm.jobTitle, sm.staffRole, sm.isActive,
                       d.name AS department
                FROM Staff_Members sm
                LEFT JOIN Departments d ON d.id = sm.departmentId
                WHERE sm.staffRole IN ('ADMINISTRATIVE','INVENTORY_MANAGER','PRINCIPAL')
                ORDER BY sm.lastName";
        $rows = self::pdo()->query($sql)->fetchAll();
        return array_map(static fn($r) => [
            'id'        => Ids::format(Ids::STAFF, $r['id']),
            'name'      => trim($r['firstName'] . ' ' . $r['lastName']),
            'department'=> $r['department'],
            'roleTitle' => $r['jobTitle'] ?: $r['staffRole'],
            'email'     => $r['email'],
            'active'    => (bool) $r['isActive'],
        ], $rows);
    }

    /** Flat staff list for pickers. */
    public static function staff(): array
    {
        $rows = self::pdo()->query(
            'SELECT id, firstName, lastName, email, staffRole, subject FROM Staff_Members ORDER BY lastName'
        )->fetchAll();
        return array_map(static fn($r) => [
            'id'       => (int) $r['id'],
            'ref'      => Ids::format(Ids::STAFF, $r['id']),
            'name'     => trim($r['firstName'] . ' ' . $r['lastName']),
            'email'    => $r['email'],
            'staffRole'=> $r['staffRole'],
            'subject'  => $r['subject'],
        ], $rows);
    }

    public static function drivers(): array
    {
        $rows = self::pdo()->query(
            "SELECT sm.id, sm.firstName, sm.lastName, sm.userId
             FROM Staff_Members sm WHERE sm.staffRole = 'DRIVER' AND sm.isActive = 1 ORDER BY sm.lastName"
        )->fetchAll();
        return array_map(static fn($r) => [
            'id'   => (int) $r['id'],
            'ref'  => staff_user_ref((int) $r['id']),
            'name' => trim($r['firstName'] . ' ' . $r['lastName']),
        ], $rows);
    }

    // -------------------------------------------------- staff & assignments

    /** Create a teaching staff member (Staff_Members.staffRole = TEACHER). */
    public static function createTeacher(array $d): int
    {
        return self::insertStaff($d, 'TEACHER');
    }

    /** Update a teaching staff member. */
    public static function updateTeacher(int $id, array $d): void
    {
        self::updateStaffRow($id, $d, ['TEACHER']);
    }

    /** Create an administrative staff member. */
    public static function createStaff(array $d): int
    {
        return self::insertStaff($d, 'ADMINISTRATIVE');
    }

    /** Update an administrative staff member. */
    public static function updateStaff(int $id, array $d): void
    {
        self::updateStaffRow($id, $d, ['ADMINISTRATIVE', 'INVENTORY_MANAGER', 'PRINCIPAL']);
    }

    /**
     * Assign (or clear) a class teacher. The schema's uq_teacher_slot unique
     * key enforces "no two active classes share a teacher in the same slot" (E3).
     */
    public static function assignTeacher(int $classId, ?int $teacherId): void
    {
        try {
            self::pdo()->prepare('UPDATE School_Classes SET teacherId = ? WHERE id = ?')
                ->execute([$teacherId, $classId]);
        } catch (PDOException $e) {
            if ((int) ($e->errorInfo[1] ?? 0) === 1062) {
                Response::error('Schedule conflict: this teacher already has a class in that slot (E3).', Response::CONFLICT);
            }
            throw $e;
        }
    }

    private static function splitName(string $full): array
    {
        $parts = preg_split('/\s+/', trim($full), 2);
        return [$parts[0] ?? '', $parts[1] ?? ''];
    }

    private static function departmentIdByName(?string $name): ?int
    {
        if (!$name) {
            return null;
        }
        $stmt = self::pdo()->prepare('SELECT id FROM Departments WHERE name = ? LIMIT 1');
        $stmt->execute([trim($name)]);
        $row = $stmt->fetch();
        return $row ? (int) $row['id'] : null;
    }

    private static function insertStaff(array $d, string $role): int
    {
        $pdo = self::pdo();
        [$first, $last] = self::splitName(in_str($d, 'name', 'New Staff') ?? 'New Staff');
        try {
            $pdo->prepare(
                'INSERT INTO Staff_Members (departmentId, firstName, lastName, email, phone, staffRole, jobTitle, subject, isActive)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)'
            )->execute([
                self::departmentIdByName(in_str($d, 'department')),
                $first,
                $last,
                in_str($d, 'email'),
                in_str($d, 'phone'),
                $role,
                in_str($d, 'roleTitle'),
                in_str($d, 'subject'),
            ]);
        } catch (PDOException $e) {
            if ((int) ($e->errorInfo[1] ?? 0) === 1062) {
                Response::error('A staff member with that email already exists.', Response::CONFLICT);
            }
            throw $e;
        }
        return (int) $pdo->lastInsertId();
    }

    private static function updateStaffRow(int $id, array $d, array $allowedRoles): void
    {
        $stmt = self::pdo()->prepare('SELECT staffRole FROM Staff_Members WHERE id = ? LIMIT 1');
        $stmt->execute([$id]);
        $row = $stmt->fetch();
        if (!$row || !in_array($row['staffRole'], $allowedRoles, true)) {
            Response::error('Staff member not found.', Response::NOT_FOUND);
        }

        $fields = [];
        $params = [];
        if (in_str($d, 'name') !== null) {
            [$first, $last] = self::splitName((string) $d['name']);
            $fields[] = '`firstName` = ?';
            $params[] = $first;
            $fields[] = '`lastName` = ?';
            $params[] = $last;
        }
        if (array_key_exists('email', $d)) {
            $fields[] = '`email` = ?';
            $params[] = in_str($d, 'email');
        }
        if (array_key_exists('phone', $d)) {
            $fields[] = '`phone` = ?';
            $params[] = in_str($d, 'phone');
        }
        if (array_key_exists('subject', $d)) {
            $fields[] = '`subject` = ?';
            $params[] = in_str($d, 'subject');
        }
        if (array_key_exists('roleTitle', $d)) {
            $fields[] = '`jobTitle` = ?';
            $params[] = in_str($d, 'roleTitle');
        }
        if (array_key_exists('department', $d)) {
            $fields[] = '`departmentId` = ?';
            $params[] = self::departmentIdByName(in_str($d, 'department'));
        }
        if (array_key_exists('active', $d)) {
            $fields[] = '`isActive` = ?';
            $params[] = (int) in_bool($d, 'active');
        }
        if (!$fields) {
            return;
        }
        $params[] = $id;
        try {
            self::pdo()->prepare('UPDATE Staff_Members SET ' . implode(', ', $fields) . ' WHERE id = ?')->execute($params);
        } catch (PDOException $e) {
            if ((int) ($e->errorInfo[1] ?? 0) === 1062) {
                Response::error('A staff member with that email already exists.', Response::CONFLICT);
            }
            throw $e;
        }
    }

    // ------------------------------------------------------------ students

    public static function students(): array
    {
        $sql = "SELECT s.id AS sid, s.gender, s.dateOfBirth, s.address,
                       v.studentNumber, v.firstName, v.lastName, v.status,
                       v.classId, v.className, v.academicYear, v.usesTransport, v.stopName,
                       v.guardianName, v.guardianPhone
                FROM Students s
                LEFT JOIN v_student_directory v ON v.studentId = s.id
                ORDER BY v.lastName, v.firstName";
        $rows = self::pdo()->query($sql)->fetchAll();

        // Class history grouped by student id.
        $hist = [];
        foreach (self::pdo()->query(
            'SELECT studentId, fromClass, toClass, changeDate, reason, changedBy FROM v_student_class_history ORDER BY changeDate'
        )->fetchAll() as $h) {
            $hist[(int) $h['studentId']][] = [
                'fromClass' => $h['fromClass'] ?? 'None',
                'toClass'   => $h['toClass'],
                'date'      => $h['changeDate'],
                'reason'    => $h['reason'],
                'changedBy' => $h['changedBy'] ?? 'System',
            ];
        }

        return array_map(static fn($r) => [
            'id'            => Ids::format(Ids::STUDENT, $r['sid']),
            'studentNumber' => $r['studentNumber'],
            'firstName'     => $r['firstName'],
            'lastName'      => $r['lastName'],
            'gender'        => $r['gender'],
            'dob'           => $r['dateOfBirth'],
            'classId'       => Ids::format(Ids::SCHOOL_CLASS, $r['classId']),
            'className'     => $r['className'],
            'guardian'      => $r['guardianName'],
            'guardianPhone' => $r['guardianPhone'],
            'address'       => $r['address'],
            'academicYear'  => $r['academicYear'],
            'transport'     => (bool) $r['usesTransport'],
            'stop'          => $r['stopName'] ?? '',
            'status'        => enum_low($r['status']),
            'classHistory'  => $hist[(int) $r['sid']] ?? [],
        ], $rows);
    }

    public static function student(int $id): ?array
    {
        foreach (self::students() as $s) {
            if (Ids::parse($s['id']) === $id) {
                return $s;
            }
        }
        return null;
    }

    public static function createStudent(array $d): int
    {
        $pdo = self::pdo();

        $pdo->beginTransaction();
        try {
            // Generate a student number if none supplied.
            $number = in_str($d, 'studentNumber');
            if (!$number) {
                $n = (int) $pdo->query('SELECT COALESCE(MAX(id),0)+1 FROM Students')->fetchColumn();
                $number = 'STU' . str_pad((string) $n, 3, '0', STR_PAD_LEFT);
            }

            $stmt = $pdo->prepare(
                'INSERT INTO Students (studentNumber, firstName, lastName, gender, dateOfBirth, address, guardianName, guardianPhone, status)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
            );
            $stmt->execute([
                $number,
                in_str($d, 'firstName', 'Unknown'),
                in_str($d, 'lastName', 'Student'),
                in_str($d, 'gender'),
                in_str($d, 'dob'),
                in_str($d, 'address'),
                in_str($d, 'guardian'),
                in_str($d, 'guardianPhone', '—'),
                'ACTIVE',
            ]);
            $studentId = (int) $pdo->lastInsertId();

            // Optional initial class assignment.
            $classId = Ids::parse($d['classId'] ?? null);
            if ($classId) {
                $pdo->prepare(
                    'INSERT INTO Student_Class_History (studentId, classId, startDate, reason, changedById)
                     VALUES (?, ?, ?, ?, ?)'
                )->execute([
                    $studentId, $classId,
                    in_str($d, 'startDate', date('Y-m-d')), 'Initial enrolment',
                    Auth::id(),
                ]);
            }

            $pdo->commit();
            return $studentId;
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
    }

    public static function updateStudent(int $id, array $d): void
    {
        $map = [
            'firstName'     => 'firstName',
            'lastName'      => 'lastName',
            'gender'        => 'gender',
            'dob'           => 'dateOfBirth',
            'address'       => 'address',
            'guardian'      => 'guardianName',
            'guardianPhone' => 'guardianPhone',
            'studentNumber' => 'studentNumber',
        ];
        $fields = [];
        $params = [];
        foreach ($map as $key => $col) {
            if (array_key_exists($key, $d)) {
                $fields[] = "`$col` = ?";
                $params[] = in_str($d, $key);
            }
        }
        if (array_key_exists('status', $d)) {
            $fields[] = '`status` = ?';
            $params[] = enum_up($d['status']) === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE';
        }
        if (!$fields) {
            return;
        }
        $params[] = $id;
        self::pdo()->prepare('UPDATE Students SET ' . implode(', ', $fields) . ' WHERE id = ?')->execute($params);
    }

    /**
     * Move a student to a new class: closes the open assignment and opens a new one.
     */
    public static function assignClass(int $studentId, int $classId, string $reason = 'Class change'): void
    {
        $pdo = self::pdo();
        $pdo->beginTransaction();
        try {
            $pdo->prepare(
                'UPDATE Student_Class_History SET endDate = CURDATE()
                 WHERE studentId = ? AND endDate IS NULL'
            )->execute([$studentId]);

            $pdo->prepare(
                'INSERT INTO Student_Class_History (studentId, classId, startDate, reason, changedById)
                 VALUES (?, ?, CURDATE(), ?, ?)'
            )->execute([$studentId, $classId, $reason, Auth::id()]);

            $pdo->commit();
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
    }

    // ---------------------------------------------------- transport auth

    /** Whether a student uses transport (also used by the students screen). */
    public static function setTransport(array $d): void
    {
        $studentId = Ids::parse($d['studentId'] ?? null);
        if (!$studentId) {
            Response::error('studentId is required.', Response::UNPROCESSABLE);
        }
        $yearId  = current_academic_year_id();
        $uses    = in_bool($d, 'transport');
        $stopRef = $d['stopId'] ?? null;

        $pdo = self::pdo();
        if (!$uses) {
            $pdo->prepare('UPDATE Transport_Authorizations SET status = ? WHERE studentId = ? AND academicYearId = ?')
                ->execute(['CANCELLED', $studentId, $yearId]);
            return;
        }

        $routeId = Ids::parse($d['routeId'] ?? null);
        $stopId  = Ids::parse($stopRef);
        $stopName = in_str($d, 'stop');

        // One authorization per student per year.
        $stmt = $pdo->prepare('SELECT id FROM Transport_Authorizations WHERE studentId = ? AND academicYearId = ? LIMIT 1');
        $stmt->execute([$studentId, $yearId]);
        $existing = $stmt->fetch();

        if ($existing) {
            $pdo->prepare(
                'UPDATE Transport_Authorizations SET routeId = ?, stopId = ?, requestedStopName = ?, status = ? WHERE id = ?'
            )->execute([$routeId, $stopId, $stopName, 'ACTIVE', $existing['id']]);
        } else {
            $pdo->prepare(
                'INSERT INTO Transport_Authorizations (studentId, academicYearId, routeId, stopId, requestedStopName, status)
                 VALUES (?, ?, ?, ?, ?, ?)'
            )->execute([$studentId, $yearId, $routeId, $stopId, $stopName, 'ACTIVE']);
        }
    }
}
