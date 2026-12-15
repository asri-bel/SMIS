<?php
/**
 * SMIS - Unified JSON response helpers + HTTP status codes.
 * backend/core/Response.php
 */

declare(strict_types=1);

final class Response
{
    // Common HTTP status codes
    public const OK                    = 200;
    public const CREATED               = 201;
    public const NO_CONTENT            = 204;
    public const BAD_REQUEST           = 400;
    public const UNAUTHORIZED          = 401;
    public const FORBIDDEN             = 403;
    public const NOT_FOUND             = 404;
    public const METHOD_NOT_ALLOWED    = 405;
    public const CONFLICT              = 409;
    public const UNPROCESSABLE         = 422;
    public const INTERNAL_SERVER_ERROR = 500;

    /**
     * Send a successful JSON payload and stop.
     *
     * @param mixed $data
     */
    public static function success($data = null, int $status = self::OK, string $message = ''): void
    {
        self::send([
            'success' => true,
            'message' => $message,
            'data'    => $data,
        ], $status);
    }

    /**
     * Send an error JSON payload and stop.
     *
     * @param mixed $data optional extra context (validation details, etc.)
     */
    public static function error(string $message, int $status = self::BAD_REQUEST, $data = null): void
    {
        self::send([
            'success' => false,
            'message' => $message,
            'data'    => $data,
        ], $status);
    }

    /**
     * Low-level emit.
     */
    public static function send(array $payload, int $status = self::OK): void
    {
        if (!headers_sent()) {
            http_response_code($status);
            header('Content-Type: application/json; charset=utf-8');
            header('Cache-Control: no-store, no-cache, must-revalidate');
        }
        echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    }

    /**
     * Read the JSON request body into an associative array.
     * Falls back to form-encoded POST when the body is not JSON.
     */
    public static function body(): array
    {
        static $cached = null;
        if ($cached !== null) {
            return $cached;
        }

        $raw = file_get_contents('php://input');
        $data = [];
        if ($raw !== false && $raw !== '') {
            $decoded = json_decode($raw, true);
            if (is_array($decoded)) {
                $data = $decoded;
            }
        }
        if (!$data && !empty($_POST)) {
            $data = $_POST;
        }
        $cached = $data;
        return $cached;
    }

    /**
     * Merge query-string + body parameters (body wins).
     */
    public static function input(): array
    {
        return array_merge($_GET, self::body());
    }

    /**
     * Enforce an allowed HTTP method (or list of methods).
     *
     * @param string|string[] $allowed
     */
    public static function requireMethod($allowed): void
    {
        $allowed = array_map('strtoupper', (array) $allowed);
        $method  = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
        if (!in_array($method, $allowed, true)) {
            self::error('Method not allowed. Allowed: ' . implode(', ', $allowed), self::METHOD_NOT_ALLOWED);
        }
    }
}
