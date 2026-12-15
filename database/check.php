<?php
/**
 * SMIS - Database / environment sanity check.
 * database/check.php
 *
 * Usage:
 *     C:\xampp\php\php.exe database\check.php
 * or browse to http://localhost/smis/database/check.php
 */

declare(strict_types=1);

header('Content-Type: text/plain; charset=utf-8');

require_once __DIR__ . '/../backend/config/db.php';

echo "SMIS environment check\n";
echo "  PHP version : " . PHP_VERSION . "\n";
echo "  PDO MySQL   : " . (extension_loaded('pdo_mysql') ? 'loaded' : 'MISSING') . "\n\n";

try {
    $pdo = smis_db();
} catch (Throwable $e) {
    echo "DB connection FAILED: " . $e->getMessage() . "\n";
    exit(1);
}

echo "  Connected to: " . $pdo->query('SELECT DATABASE()')->fetchColumn() . "\n";
echo "  Server      : " . $pdo->getAttribute(PDO::ATTR_SERVER_VERSION) . "\n\n";

$tables = [
    'Users', 'Staff_Members', 'Academic_Years', 'School_Classes', 'Students',
    'Student_Class_History', 'Budgets', 'Suppliers', 'Items', 'Batches',
    'Vehicles', 'Vehicle_Documents', 'Transport_Routes', 'Route_Stops',
    'Route_Changes', 'Transport_Authorizations', 'Transport_Trips', 'Trip_Stops',
    'Incidents', 'Activities', 'Equipment_Assets', 'Vehicle_Maintenances',
    'Purchase_Requests', 'RFQs', 'Quotations', 'Purchase_Orders', 'Deliveries',
    'Invoices', 'Payments', 'Stock_Movements', 'Notifications', 'Audit_Log',
];

echo "Row counts\n";
foreach ($tables as $t) {
    try {
        $n = (int) $pdo->query("SELECT COUNT(*) FROM `{$t}`")->fetchColumn();
        printf("  %-28s %d\n", $t, $n);
    } catch (Throwable $e) {
        printf("  %-28s ERROR (%s)\n", $t, $e->getMessage());
    }
}

echo "\nViews\n";
foreach (['v_stock_balance', 'v_item_stock', 'v_budget_status', 'v_year_metrics', 'v_invoice_balances'] as $v) {
    try {
        $n = (int) $pdo->query("SELECT COUNT(*) FROM `{$v}`")->fetchColumn();
        printf("  %-28s %d rows\n", $v, $n);
    } catch (Throwable $e) {
        printf("  %-28s ERROR (%s)\n", $v, $e->getMessage());
    }
}

echo "\nDemo accounts\n";
$stmt = $pdo->query("SELECT id, email, role FROM Users ORDER BY id");
foreach ($stmt->fetchAll() as $u) {
    printf("  #%d  %-24s %s\n", $u['id'], $u['email'], $u['role']);
}

echo "\nCheck complete.\n";
