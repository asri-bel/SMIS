<?php
/**
 * SMIS - Shared bootstrap for every API endpoint.
 * backend/core/bootstrap.php
 *
 * Include this first in backend/api/*.php. It wires up error handling,
 * the database, response helpers, auth and audit, and starts the session.
 */

declare(strict_types=1);

// Surface real errors to the JSON layer, never to HTML output.
error_reporting(E_ALL);
ini_set('display_errors', '0');
ini_set('log_errors', '1');

// Any uncaught throwable becomes a clean JSON 500 instead of an HTML dump.
set_exception_handler(static function (Throwable $e): void {
    if (!headers_sent()) {
        http_response_code(500);
        header('Content-Type: application/json; charset=utf-8');
    }
    $detail = $e->getMessage();
    echo json_encode([
        'success' => false,
        'message' => 'Server error.',
        'error'   => $detail,
    ], JSON_UNESCAPED_UNICODE);
    exit;
});

require_once __DIR__ . '/../config/db.php';
require_once __DIR__ . '/Response.php';
require_once __DIR__ . '/Ids.php';
require_once __DIR__ . '/Auth.php';
require_once __DIR__ . '/Audit.php';

// Start the session for every request.
Auth::boot();

// Same-origin app: allow credentials, block cross-site surprises.
if (!headers_sent()) {
    header('X-Content-Type-Options: nosniff');
}

// ------------------------------------------------------------------ helpers

/** Trimmed string from an associative array (or null). */
function in_str(array $src, string $key, ?string $default = null): ?string
{
    if (!array_key_exists($key, $src) || $src[$key] === null) {
        return $default;
    }
    $v = trim((string) $src[$key]);
    return $v === '' ? $default : $v;
}

/** Integer from an associative array (or default). */
function in_int(array $src, string $key, ?int $default = null): ?int
{
    if (!array_key_exists($key, $src) || $src[$key] === '' || $src[$key] === null) {
        return $default;
    }
    return (int) $src[$key];
}

/** Float from an associative array (or default). */
function in_float(array $src, string $key, ?float $default = null): ?float
{
    if (!array_key_exists($key, $src) || $src[$key] === '' || $src[$key] === null) {
        return $default;
    }
    return (float) $src[$key];
}

/** Boolean from an associative array. */
function in_bool(array $src, string $key, bool $default = false): bool
{
    if (!array_key_exists($key, $src)) {
        return $default;
    }
    $v = $src[$key];
    if (is_bool($v)) {
        return $v;
    }
    return in_array(strtolower((string) $v), ['1', 'true', 'yes', 'on'], true);
}

/**
 * Abort with a 422 when any required field is missing/blank.
 * @param string[] $fields
 */
function require_fields(array $src, array $fields): void
{
    $missing = [];
    foreach ($fields as $f) {
        if (!array_key_exists($f, $src) || trim((string) $src[$f]) === '') {
            $missing[] = $f;
        }
    }
    if ($missing) {
        Response::error('Missing required field(s): ' . implode(', ', $missing), Response::UNPROCESSABLE, ['missing' => $missing]);
    }
}

/** Normalise a status value to the DB UPPERCASE ENUM form. */
function enum_up(?string $value): string
{
    return strtoupper(str_replace(['-', ' '], '_', trim((string) $value)));
}

/** Normalise a status value to the frontend lower-case form. */
function enum_low(?string $value): string
{
    return strtolower(trim((string) $value));
}

/** Resolve a Staff_Members.id from a Users.id. */
function staff_id_for_user(?int $userId): ?int
{
    if (!$userId) {
        return null;
    }
    $stmt = smis_db()->prepare('SELECT id FROM Staff_Members WHERE userId = ? LIMIT 1');
    $stmt->execute([$userId]);
    $row = $stmt->fetch();
    return $row ? (int) $row['id'] : null;
}

/** Resolve the Users.id linked to a Staff_Members.id (fallback = staff id). */
function user_id_for_staff(?int $staffId): ?int
{
    if (!$staffId) {
        return null;
    }
    $stmt = smis_db()->prepare('SELECT COALESCE(userId, id) AS uid FROM Staff_Members WHERE id = ? LIMIT 1');
    $stmt->execute([$staffId]);
    $row = $stmt->fetch();
    return $row ? (int) $row['uid'] : $staffId;
}

/**
 * The "u"+id string the frontend uses for a staff member, or null.
 */
function staff_user_ref(?int $staffId): ?string
{
    $uid = user_id_for_staff($staffId);
    return $uid ? Ids::user($uid) : null;
}

/** Resolve a Staff_Members.id from a frontend id such as "u4" or a staff id. */
function staff_from_ref($ref): ?int
{
    $n = Ids::parse($ref);
    if (!$n) {
        return null;
    }
    // Prefer a staff row linked to that user id.
    $byUser = staff_id_for_user($n);
    if ($byUser) {
        return $byUser;
    }
    $stmt = smis_db()->prepare('SELECT id FROM Staff_Members WHERE id = ? LIMIT 1');
    $stmt->execute([$n]);
    $row = $stmt->fetch();
    return $row ? (int) $row['id'] : null;
}

/** The current academic year id (isCurrent = 1). */
function current_academic_year_id(): int
{
    static $id = null;
    if ($id !== null) {
        return $id;
    }
    $row = smis_db()->query('SELECT id FROM Academic_Years WHERE isCurrent = 1 LIMIT 1')->fetch();
    $id = $row ? (int) $row['id'] : 1;
    return $id;
}
