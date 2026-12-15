<?php
/**
 * SMIS - Database connection (PDO)
 * backend/config/db.php
 *
 * Returns a single shared PDO instance to the school_mis database.
 * Configured for MySQL/MariaDB on XAMPP (127.0.0.1:3306).
 */

declare(strict_types=1);

// ---- Connection settings (override with environment variables if needed) ----
$DB_HOST = getenv('SMIS_DB_HOST') ?: '127.0.0.1';
$DB_PORT = getenv('SMIS_DB_PORT') ?: '3306';
$DB_NAME = getenv('SMIS_DB_NAME') ?: 'school_mis';
$DB_USER = getenv('SMIS_DB_USER') ?: 'root';
$DB_PASS = getenv('SMIS_DB_PASS') !== false ? getenv('SMIS_DB_PASS') : '';

/**
 * Get the shared PDO connection.
 */
function smis_db(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $host = $GLOBALS['DB_HOST'];
    $port = $GLOBALS['DB_PORT'];
    $name = $GLOBALS['DB_NAME'];
    $user = $GLOBALS['DB_USER'];
    $pass = $GLOBALS['DB_PASS'];

    $dsn = "mysql:host={$host};port={$port};dbname={$name};charset=utf8mb4";

    try {
        $pdo = new PDO($dsn, $user, $pass, [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES   => false,
            PDO::ATTR_STRINGIFY_FETCHES  => false,
        ]);
        $pdo->exec("SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci");
    } catch (PDOException $e) {
        // Never leak credentials; surface a clean JSON error.
        http_response_code(503);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode([
            'success' => false,
            'error'   => 'Database connection failed. Ensure MySQL is running and the "school_mis" database is imported.',
            'detail'  => $e->getMessage(),
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    return $pdo;
}
