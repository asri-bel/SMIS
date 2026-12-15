<?php
/**
 * SMIS - Database import helper.
 * database/import.php
 *
 * Usage (from a terminal):
 *     C:\xampp\php\php.exe database\import.php
 *
 * Imports, in order:
 *   1. ..\school_mis_schema_complete.sql   (database, tables, views, reference data)
 *   2. seed_demo.sql                       (demo accounts + sample records)
 *
 * It pipes each file into the XAMPP MySQL client so that multi-statement
 * scripts and SQL comments are handled exactly as MySQL expects.
 */

declare(strict_types=1);

$root     = dirname(__DIR__);
$schema   = $root . DIRECTORY_SEPARATOR . 'school_mis_schema_complete.sql';
$seed     = __DIR__ . DIRECTORY_SEPARATOR . 'seed_demo.sql';

$mysqlCandidates = [
    'C:\xampp\mysql\bin\mysql.exe',
    'C:\xampp\mysql\bin\mysql',
    'mysql',
];

$mysql = null;
foreach ($mysqlCandidates as $c) {
    if ($c === 'mysql' || is_file($c)) {
        $mysql = $c;
        break;
    }
}

$host = getenv('SMIS_DB_HOST') ?: '127.0.0.1';
$port = getenv('SMIS_DB_PORT') ?: '3306';
$user = getenv('SMIS_DB_USER') ?: 'root';
$pass = getenv('SMIS_DB_PASS') !== false ? getenv('SMIS_DB_PASS') : '';

function run_sql(string $mysql, string $host, string $port, string $user, string $pass, string $file): void
{
    if (!is_file($file)) {
        fwrite(STDERR, "File not found: {$file}\n");
        exit(1);
    }
    $cmd = [$mysql, '-h', $host, '-P', $port, '-u', $user];
    if ($pass !== '') {
        $cmd[] = '-p' . $pass;
    }

    $descriptors = [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']];
    $proc = proc_open($cmd, $descriptors, $pipes);
    if (!is_resource($proc)) {
        fwrite(STDERR, "Unable to launch mysql client ({$mysql}).\n");
        exit(1);
    }

    $sql = file_get_contents($file);
    fwrite($pipes[0], $sql);
    fclose($pipes[0]);

    $out = stream_get_contents($pipes[1]);
    $err = stream_get_contents($pipes[2]);
    fclose($pipes[1]);
    fclose($pipes[2]);
    $code = proc_close($proc);

    $name = basename($file);
    if ($code !== 0) {
        fwrite(STDERR, "[FAIL] {$name}\n{$err}\n");
        exit($code);
    }
    echo "[OK]   {$name}\n";
    if (trim($err) !== '') {
        echo "       " . str_replace("\n", "\n       ", trim($err)) . "\n";
    }
}

echo "SMIS database import\n";
echo "  mysql  : {$mysql}\n";
echo "  host   : {$host}:{$port}\n";
echo "  user   : {$user}\n\n";

run_sql($mysql, $host, $port, $user, $pass, $schema);
run_sql($mysql, $host, $port, $user, $pass, $seed);

echo "\nAll done. Sign in at http://localhost/smis/ with e.g.\n";
echo "  principal@school.demo / SmisDemo#2026\n";
