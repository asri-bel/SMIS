<?php
/**
 * SMIS - Inventory: catalogue, stock movements, counts, requests.
 * backend/repositories/InventoryRepository.php
 *
 * Business rules honoured:
 *   BR-05  balance is always derived from Stock_Movements (v_stock_balance)
 *   BR-06  quantity + batch validity checked before issue
 *   BR-07  low-stock alert produced after each movement
 *   BR-08  movements blocked while a physical count is running
 *   BR-10  rejected / quarantine stock stays out of the sellable balance
 *   BR-11  ISSUE uses Issued_To_* ; RETURN uses Returned_By_* (XOR)
 */

declare(strict_types=1);

require_once __DIR__ . '/../core/Ids.php';

final class InventoryRepository
{
    private static function pdo(): PDO
    {
        return smis_db();
    }

    // ------------------------------------------------------------ catalogue

    public static function items(): array
    {
        $sql = "SELECT i.id, i.code, i.name, i.description, i.unit, i.trackingType,
                       i.countryOfOrigin, i.purchasePrice, i.minimumQuantity, i.isActive,
                       i.storageConditions, c.name AS category, d.name AS department,
                       s.name AS supplierName, s.id AS supplierId, l.name AS locationName,
                       st.onHand, st.available, st.isLowStock, st.isExpiringSoon, st.nearestExpiry
                FROM Items i
                JOIN Expense_Categories c ON c.id = i.categoryId
                LEFT JOIN Departments d ON d.id = i.departmentId
                LEFT JOIN Suppliers s ON s.id = i.preferredSupplierId
                LEFT JOIN Stock_Locations l ON l.id = i.defaultLocationId
                LEFT JOIN v_item_stock st ON st.itemId = i.id
                ORDER BY i.name";
        $rows = self::pdo()->query($sql)->fetchAll();

        // Nearest-expiry batch per item (perishables).
        $batch = [];
        foreach (self::pdo()->query(
            'SELECT bt.itemId, bt.batchNumber, bt.expiryDate
             FROM Batches bt
             JOIN (SELECT itemId, MIN(expiryDate) mx FROM Batches GROUP BY itemId) t
               ON t.itemId = bt.itemId AND t.mx = bt.expiryDate
             GROUP BY bt.itemId, bt.batchNumber, bt.expiryDate'
        )->fetchAll() as $b) {
            $batch[(int) $b['itemId']] = $b;
        }

        // First equipment asset per durable item.
        $asset = [];
        foreach (self::pdo()->query(
            'SELECT itemId, id, inventoryNumber, itemCondition, status FROM Equipment_Assets ORDER BY id'
        )->fetchAll() as $a) {
            if (!isset($asset[(int) $a['itemId']])) {
                $asset[(int) $a['itemId']] = $a;
            }
        }

        return array_map(static function ($r) use ($batch, $asset) {
            $id   = (int) $r['id'];
            $type = strtolower($r['trackingType']);
            $out = [
                'id'         => Ids::format(Ids::ITEM, $id),
                'code'       => $r['code'],
                'name'       => $r['name'],
                'description'=> $r['description'],
                'type'       => $type,
                'category'   => $r['category'],
                'unit'       => $r['unit'],
                'country'    => $r['countryOfOrigin'],
                'supplierId' => Ids::format(Ids::SUPPLIER, $r['supplierId']),
                'supplier'   => $r['supplierName'],
                'qty'        => (int) ($r['onHand'] ?? 0),
                'available'  => (int) ($r['available'] ?? 0),
                'minStock'   => (int) $r['minimumQuantity'],
                'price'      => (float) $r['purchasePrice'],
                'location'   => $r['locationName'],
                'department' => $r['department'],
                'storage'    => $r['storageConditions'],
                'lowStock'   => (bool) $r['isLowStock'],
                'expiringSoon' => (bool) $r['isExpiringSoon'],
                'active'     => (bool) $r['isActive'],
            ];
            if ($type === 'perishable' && isset($batch[$id])) {
                $out['batch']  = $batch[$id]['batchNumber'];
                $out['expiry'] = $batch[$id]['expiryDate'];
            }
            if ($type === 'durable') {
                $a = $asset[$id] ?? null;
                $out['inventoryNo']        = $a['inventoryNumber'] ?? null;
                $out['condition']          = $a ? ucfirst(strtolower($a['itemCondition'])) : null;
                $out['assetStatus']        = $a['status'] ?? null;
                $out['retired']            = ($a['status'] ?? '') === 'RETIRED';
                $out['maintenanceHistory'] = self::equipmentHistory($id);
            }
            return $out;
        }, $rows);
    }

    public static function item(int $id): ?array
    {
        foreach (self::items() as $it) {
            if (Ids::parse($it['id']) === $id) {
                return $it;
            }
        }
        return null;
    }

    private static function equipmentHistory(int $itemId): array
    {
        $sql = "SELECT vm.requestDate, vm.type, vm.workSummary, vm.partUsed, vm.actualCost, vm.estimatedCost
                FROM Vehicle_Maintenances vm
                JOIN Equipment_Assets a ON a.id = vm.assetId
                WHERE a.itemId = ? AND vm.status = 'COMPLETED'
                ORDER BY vm.requestDate DESC";
        $stmt = self::pdo()->prepare($sql);
        $stmt->execute([$itemId]);
        return array_map(static fn($r) => [
            'date'        => $r['requestDate'],
            'description' => $r['workSummary'] ?: $r['type'],
            'cost'        => (float) ($r['actualCost'] ?? $r['estimatedCost'] ?? 0),
        ], $stmt->fetchAll());
    }

    public static function createItem(array $d): int
    {
        $pdo = self::pdo();
        $type = enum_up($d['type'] ?? 'CONSUMABLE');
        if (!in_array($type, ['CONSUMABLE', 'PERISHABLE', 'DURABLE'], true)) {
            $type = 'CONSUMABLE';
        }

        $categoryId = Ids::parse($d['categoryId'] ?? null);
        if (!$categoryId) {
            // Fall back to a category by name, else the first one.
            $categoryId = self::categoryIdByName(in_str($d, 'category')) ?? 1;
        }

        $pdo->beginTransaction();
        try {
            $stmt = $pdo->prepare(
                'INSERT INTO Items (code, name, description, categoryId, unit, trackingType, countryOfOrigin,
                                    purchasePrice, minimumQuantity, preferredSupplierId, defaultLocationId, departmentId,
                                    storageConditions, isActive)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)'
            );
            $stmt->execute([
                in_str($d, 'code', 'NEW-' . time()),
                in_str($d, 'name', 'Unnamed item'),
                in_str($d, 'description'),
                $categoryId,
                in_str($d, 'unit', 'Unit'),
                $type,
                in_str($d, 'country'),
                in_float($d, 'price', 0.0),
                in_int($d, 'minStock', 0),
                Ids::parse($d['supplierId'] ?? null),
                Ids::parse($d['locationId'] ?? null) ?: 1,
                self::departmentIdByName(in_str($d, 'department')),
                in_str($d, 'storage'),
            ]);
            $itemId = (int) $pdo->lastInsertId();

            // Opening quantity -> INITIAL_ENTRY movement.
            $qty = in_int($d, 'qty', 0) ?? 0;
            if ($qty > 0) {
                $loc = Ids::parse($d['locationId'] ?? null) ?: 1;
                $batchId = null;
                if ($type === 'PERISHABLE' && in_str($d, 'expiry')) {
                    $batchId = self::createBatch($itemId, in_str($d, 'batch') ?: ('BATCH-' . date('Y') . '-' . $itemId), in_str($d, 'expiry'));
                }
                self::insertMovement([
                    'itemId'         => $itemId,
                    'batchId'        => $batchId,
                    'movementType'   => 'INITIAL_ENTRY',
                    'toLocationId'   => $loc,
                    'quantity'       => $qty,
                    'reason'         => 'Opening balance',
                    'recordedById'   => Auth::staffId() ?? 2,
                ]);
            }

            // Durable items get an equipment asset record.
            if ($type === 'DURABLE') {
                $pdo->prepare(
                    'INSERT INTO Equipment_Assets (itemId, inventoryNumber, locationId, departmentId, purchasePrice, itemCondition, status)
                     VALUES (?, ?, ?, ?, ?, ?, ?)'
                )->execute([
                    $itemId,
                    in_str($d, 'inventoryNo') ?: ('INV-' . date('Y') . '-' . $itemId),
                    Ids::parse($d['locationId'] ?? null) ?: 1,
                    self::departmentIdByName(in_str($d, 'department')),
                    in_float($d, 'price', 0.0),
                    'NEW',
                    'IN_SERVICE',
                ]);
            }

            $pdo->commit();
            return $itemId;
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
    }

    public static function updateItem(int $id, array $d): void
    {
        $fields = [];
        $params = [];
        $direct = [
            'code' => 'code', 'name' => 'name', 'description' => 'description',
            'unit' => 'unit', 'country' => 'countryOfOrigin', 'storage' => 'storageConditions',
        ];
        foreach ($direct as $key => $col) {
            if (array_key_exists($key, $d)) {
                $fields[] = "`$col` = ?";
                $params[] = in_str($d, $key);
            }
        }
        if (array_key_exists('price', $d)) {
            $fields[] = '`purchasePrice` = ?';
            $params[] = in_float($d, 'price', 0.0);
        }
        if (array_key_exists('minStock', $d)) {
            $fields[] = '`minimumQuantity` = ?';
            $params[] = in_int($d, 'minStock', 0);
        }
        if (array_key_exists('active', $d)) {
            $fields[] = '`isActive` = ?';
            $params[] = (int) in_bool($d, 'active');
        }
        if (array_key_exists('categoryId', $d)) {
            $fields[] = '`categoryId` = ?';
            $params[] = Ids::parse($d['categoryId']) ?: 1;
        }
        if (array_key_exists('category', $d)) {
            // The UI sends the category *name*; fall back to it (mirrors createItem).
            $fields[] = '`categoryId` = ?';
            $params[] = self::categoryIdByName(in_str($d, 'category')) ?? 1;
        }
        if (array_key_exists('department', $d)) {
            $fields[] = '`departmentId` = ?';
            $params[] = self::departmentIdByName(in_str($d, 'department'));
        }
        if (array_key_exists('supplierId', $d)) {
            $fields[] = '`preferredSupplierId` = ?';
            $params[] = Ids::parse($d['supplierId']);
        }
        if (!$fields) {
            return;
        }
        $params[] = $id;
        self::pdo()->prepare('UPDATE Items SET ' . implode(', ', $fields) . ' WHERE id = ?')->execute($params);
    }

    // ---------------------------------------------------------------- batch

    public static function createBatch(int $itemId, string $batchNumber, string $expiry): int
    {
        $pdo = self::pdo();
        $stmt = $pdo->prepare('SELECT id FROM Batches WHERE itemId = ? AND batchNumber = ? LIMIT 1');
        $stmt->execute([$itemId, $batchNumber]);
        $row = $stmt->fetch();
        if ($row) {
            $pdo->prepare('UPDATE Batches SET expiryDate = ? WHERE id = ?')->execute([$expiry, $row['id']]);
            return (int) $row['id'];
        }
        $pdo->prepare('INSERT INTO Batches (itemId, batchNumber, expiryDate) VALUES (?, ?, ?)')
            ->execute([$itemId, $batchNumber, $expiry]);
        return (int) $pdo->lastInsertId();
    }

    // ------------------------------------------------------------ movements

    public static function movements(int $limit = 300): array
    {
        $limit = max(1, min(1000, $limit));
        $sql = "SELECT m.id, m.itemId, m.batchId, m.movementType, m.fromLocationId, m.toLocationId,
                       m.quantity, m.movementDate, m.reason, m.returnCondition,
                       i.name AS itemName, i.code AS itemCode,
                       fl.name AS fromLocation, tl.name AS toLocation,
                       b.batchNumber,
                       rsm.firstName AS issuedFirst, rsm.lastName AS issuedLast, rsm.userId AS issuedUserId,
                       idpt.name AS issuedDept
                FROM Stock_Movements m
                JOIN Items i ON i.id = m.itemId
                LEFT JOIN Stock_Locations fl ON fl.id = m.fromLocationId
                LEFT JOIN Stock_Locations tl ON tl.id = m.toLocationId
                LEFT JOIN Batches b ON b.id = m.batchId
                LEFT JOIN Staff_Members rsm ON rsm.id = m.issuedToStaffId
                LEFT JOIN Departments idpt ON idpt.id = m.issuedToDeptId
                ORDER BY m.movementDate DESC, m.id DESC
                LIMIT " . $limit;
        $rows = self::pdo()->query($sql)->fetchAll();

        return array_map(static function ($r) {
            $recipient = $r['issuedFirst']
                ? trim($r['issuedFirst'] . ' ' . $r['issuedLast'])
                : ($r['issuedDept'] ?: ($r['toLocation'] ?: '—'));
            return [
                'id'           => Ids::format(Ids::MOVEMENT, $r['id']),
                'itemId'       => Ids::format(Ids::ITEM, $r['itemId']),
                'itemName'     => $r['itemName'],
                'itemCode'     => $r['itemCode'],
                'movementType' => $r['movementType'],
                'type'         => self::direction($r['movementType']),
                'qty'          => (int) $r['quantity'],
                'quantity'     => (int) $r['quantity'],
                'batch'        => $r['batchNumber'],
                'from'         => $r['fromLocation'],
                'to'           => $r['toLocation'],
                'recipient'    => $recipient,
                'reason'       => $r['reason'],
                'date'         => substr((string) $r['movementDate'], 0, 16),
                'user'         => $r['issuedUserId'] ? Ids::user((int) $r['issuedUserId']) : null,
            ];
        }, $rows);
    }

    private static function direction(string $movementType): string
    {
        switch ($movementType) {
            case 'ISSUE':      return 'out';
            case 'TRANSFER':   return 'transfer';
            case 'ADJUSTMENT': return 'adjustment';
            default:           return 'in';
        }
    }

    /**
     * Insert a movement row using the exact columns required by the CHECK constraints.
     */
    public static function insertMovement(array $m): int
    {
        $pdo = self::pdo();
        $cols = ['itemId', 'batchId', 'movementType', 'fromLocationId', 'toLocationId', 'quantity',
                 'reason', 'recordedById', 'deliveryItemId', 'stockRequestItemId', 'countLineId',
                 'issuedToStaffId', 'issuedToDeptId', 'returnedByStaffId', 'returnedByDeptId', 'returnCondition'];
        $vals = [];
        foreach ($cols as $c) {
            $vals[] = $m[$c] ?? null;
        }
        $pdo->prepare('INSERT INTO Stock_Movements (' . implode(', ', $cols) . ', movementDate) VALUES ('
            . implode(', ', array_fill(0, count($cols), '?')) . ', NOW())')
            ->execute($vals);
        return (int) $pdo->lastInsertId();
    }

    /**
     * High-level movement entry from the UI.
     * $d = { itemId, type|movementType, qty, reason, locationId, toLocationId,
     *        batchId, batchNumber, expiry, issuedToDeptId, issuedToStaffId,
     *        returnedByDeptId, returnedByStaffId, returnCondition }
     */
    public static function recordMovement(array $d): int
    {
        $pdo = self::pdo();
        $itemId = Ids::parse($d['itemId'] ?? null);
        if (!$itemId) {
            Response::error('itemId is required.', Response::UNPROCESSABLE);
        }
        $qty = in_int($d, 'qty') ?? in_int($d, 'quantity') ?? 0;
        if ($qty <= 0) {
            Response::error('Quantity must be greater than zero.', Response::UNPROCESSABLE);
        }
        $reason = in_str($d, 'reason', 'Stock movement');
        $type   = enum_up($d['movementType'] ?? $d['type'] ?? 'STOCK_IN');

        // BR-08: block movements while a physical count is running for the item's location.
        if (self::activeCountForItem($itemId)) {
            Response::error('A physical inventory count is in progress — stock movements are frozen (BR-08).', Response::CONFLICT);
        }

        $item = $pdo->prepare('SELECT trackingType, defaultLocationId FROM Items WHERE id = ? LIMIT 1');
        $item->execute([$itemId]);
        $itemRow = $item->fetch();
        if (!$itemRow) {
            Response::error('Item not found.', Response::NOT_FOUND);
        }

        $defaultLoc = (int) ($itemRow['defaultLocationId'] ?: 1);
        $staffId    = Auth::staffId() ?? 2;

        // Normalise simple UI types to DB movement types.
        if (in_array($type, ['IN', 'STOCK_IN', 'RECEIPT_IN'], true)) {
            $type = 'STOCK_IN';
        }
        if ($type === 'OUT') {
            $type = 'ISSUE';
        }

        $batchId = Ids::parse($d['batchId'] ?? null);
        if (!$batchId && in_str($d, 'batchNumber') && in_str($d, 'expiry')) {
            $batchId = self::createBatch($itemId, in_str($d, 'batchNumber'), in_str($d, 'expiry'));
        }

        $pdo->beginTransaction();
        try {
            $newId = 0;
            switch ($type) {
                case 'STOCK_IN':
                    $newId = self::insertMovement([
                        'itemId' => $itemId, 'batchId' => $batchId, 'movementType' => 'STOCK_IN',
                        'toLocationId' => Ids::parse($d['toLocationId'] ?? null) ?: $defaultLoc,
                        'quantity' => $qty, 'reason' => $reason, 'recordedById' => $staffId,
                    ]);
                    break;

                case 'ISSUE':
                    $issuedStaff = Ids::parse($d['issuedToStaffId'] ?? null);
                    $issuedDept  = Ids::parse($d['issuedToDeptId'] ?? null);
                    if (!$issuedStaff && !$issuedDept) {
                        $issuedDept = self::departmentIdByName(in_str($d, 'recipient')) ?: 1;
                    }
                    // BR-06: verify available quantity.
                    $avail = self::availableQty($itemId, Ids::parse($d['fromLocationId'] ?? null) ?: $defaultLoc);
                    if ($qty > $avail) {
                        throw new RuntimeException("Insufficient stock: available {$avail}, requested {$qty} (BR-06).");
                    }
                    $newId = self::insertMovement([
                        'itemId' => $itemId, 'batchId' => $batchId, 'movementType' => 'ISSUE',
                        'fromLocationId' => Ids::parse($d['fromLocationId'] ?? null) ?: $defaultLoc,
                        'quantity' => $qty, 'reason' => $reason, 'recordedById' => $staffId,
                        'issuedToStaffId' => $issuedStaff ?: null,
                        'issuedToDeptId'  => $issuedStaff ? null : $issuedDept,
                    ]);
                    break;

                case 'TRANSFER':
                    $from = Ids::parse($d['fromLocationId'] ?? null) ?: $defaultLoc;
                    $to   = Ids::parse($d['toLocationId'] ?? null);
                    if (!$to || $to === $from) {
                        throw new RuntimeException('Transfer needs a different destination location.');
                    }
                    $newId = self::insertMovement([
                        'itemId' => $itemId, 'batchId' => $batchId, 'movementType' => 'TRANSFER',
                        'fromLocationId' => $from, 'toLocationId' => $to,
                        'quantity' => $qty, 'reason' => $reason, 'recordedById' => $staffId,
                    ]);
                    break;

                case 'RETURN':
                    $retStaff = Ids::parse($d['returnedByStaffId'] ?? null);
                    $retDept  = Ids::parse($d['returnedByDeptId'] ?? null);
                    if (!$retStaff && !$retDept) {
                        $retDept = self::departmentIdByName(in_str($d, 'recipient')) ?: 1;
                    }
                    $cond = enum_up($d['returnCondition'] ?? 'USABLE');
                    $newId = self::insertMovement([
                        'itemId' => $itemId, 'batchId' => $batchId, 'movementType' => 'RETURN',
                        'toLocationId' => Ids::parse($d['toLocationId'] ?? null) ?: $defaultLoc,
                        'quantity' => $qty, 'reason' => $reason, 'recordedById' => $staffId,
                        'returnedByStaffId' => $retStaff ?: null,
                        'returnedByDeptId'  => $retStaff ? null : $retDept,
                        'returnCondition'   => in_array($cond, ['USABLE', 'DAMAGED'], true) ? $cond : 'USABLE',
                    ]);
                    break;

                default:
                    throw new RuntimeException("Unsupported movement type: {$type}");
            }

            // BR-07: low-stock alert.
            self::maybeLowStockAlert($itemId);

            $pdo->commit();
            return $newId;
        } catch (Throwable $e) {
            $pdo->rollBack();
            if ($e instanceof RuntimeException) {
                Response::error($e->getMessage(), Response::CONFLICT);
            }
            throw $e;
        }
    }

    private static function availableQty(int $itemId, int $locationId): int
    {
        $stmt = self::pdo()->prepare(
            'SELECT COALESCE(SUM(quantity),0) FROM v_stock_balance WHERE itemId = ? AND locationId = ?'
        );
        $stmt->execute([$itemId, $locationId]);
        return (int) $stmt->fetchColumn();
    }

    public static function maybeLowStockAlert(int $itemId): void
    {
        $stmt = self::pdo()->prepare('SELECT name, onHand, minimumQuantity, isLowStock FROM v_item_stock WHERE itemId = ? LIMIT 1');
        $stmt->execute([$itemId]);
        $row = $stmt->fetch();
        if ($row && (int) $row['isLowStock'] === 1) {
            Audit::notifyRoles(
                ['PRINCIPAL', 'INVENTORY'],
                sprintf('Low stock alert: %s (%d remaining, min %d)', $row['name'], (int) $row['onHand'], (int) $row['minimumQuantity']),
                'WARNING',
                'Item',
                $itemId
            );
        }
    }

    public static function lowStockItems(): array
    {
        $rows = self::pdo()->query(
            'SELECT itemId, code, name, onHand, available, minimumQuantity, isLowStock, isExpiringSoon, nearestExpiry, trackingType
             FROM v_item_stock WHERE isActive = 1 AND (isLowStock = 1 OR isExpiringSoon = 1) ORDER BY isLowStock DESC, name'
        )->fetchAll();
        return array_map(static fn($r) => [
            'itemId'      => Ids::format(Ids::ITEM, $r['itemId']),
            'code'        => $r['code'],
            'name'        => $r['name'],
            'onHand'      => (int) $r['onHand'],
            'minimum'     => (int) $r['minimumQuantity'],
            'lowStock'    => (bool) $r['isLowStock'],
            'expiringSoon'=> (bool) $r['isExpiringSoon'],
            'nearestExpiry' => $r['nearestExpiry'],
        ], $rows);
    }

    // ------------------------------------------------ physical inventories

    public static function activeCountForItem(int $itemId): bool
    {
        $stmt = self::pdo()->prepare(
            "SELECT COUNT(*) FROM Physical_Inventories pi
             JOIN Items i ON i.id = ?
             WHERE pi.status = 'IN_PROGRESS'
               AND (pi.locationId IS NULL OR pi.locationId = i.defaultLocationId)"
        );
        $stmt->execute([$itemId]);
        return (int) $stmt->fetchColumn() > 0;
    }

    public static function physicalInventories(): array
    {
        $rows = self::pdo()->query(
            "SELECT pi.id, pi.locationId, l.name AS locationName, pi.scope, pi.startDate, pi.closeDate, pi.status,
                    (SELECT COUNT(*) FROM Inventory_Count_Lines cl WHERE cl.inventoryId = pi.id) AS lineCount,
                    (SELECT COUNT(*) FROM Inventory_Count_Lines cl WHERE cl.inventoryId = pi.id AND cl.physicalQuantity IS NOT NULL) AS counted,
                    (SELECT COUNT(*) FROM Inventory_Count_Lines cl WHERE cl.inventoryId = pi.id AND cl.physicalQuantity IS NULL) AS pending
             FROM Physical_Inventories pi
             LEFT JOIN Stock_Locations l ON l.id = pi.locationId
             ORDER BY pi.startDate DESC, pi.id DESC"
        )->fetchAll();

        return array_map(static fn($r) => [
            'id'        => Ids::format('PCR', $r['id']),
            'location'  => $r['locationName'],
            'scope'     => $r['scope'],
            'startDate' => $r['startDate'],
            'closeDate' => $r['closeDate'],
            'status'    => enum_low($r['status']),
            'lines'     => (int) $r['lineCount'],
            'counted'   => (int) $r['counted'],
            'pending'   => (int) $r['pending'],
            'lines_data'=> self::countLines((int) $r['id']),
        ], $rows);
    }

    public static function countLines(int $inventoryId): array
    {
        $sql = "SELECT cl.id, cl.itemId, i.name AS itemName, i.code,
                       cl.locationId, l.name AS locationName,
                       cl.batchId, b.batchNumber, cl.recordedQuantity, cl.physicalQuantity,
                       cl.difference, cl.discrepancyType, cl.justification
                FROM Inventory_Count_Lines cl
                JOIN Items i ON i.id = cl.itemId
                JOIN Stock_Locations l ON l.id = cl.locationId
                LEFT JOIN Batches b ON b.id = cl.batchId
                WHERE cl.inventoryId = ?
                ORDER BY i.name";
        $stmt = self::pdo()->prepare($sql);
        $stmt->execute([$inventoryId]);
        return array_map(static fn($r) => [
            'id'          => Ids::format('CL', $r['id']),
            'itemId'      => Ids::format(Ids::ITEM, $r['itemId']),
            'itemName'    => $r['itemName'],
            'code'        => $r['code'],
            'locationId'  => (int) $r['locationId'],
            'location'    => $r['locationName'],
            'batch'       => $r['batchNumber'],
            'recorded'    => (int) $r['recordedQuantity'],
            'physical'    => $r['physicalQuantity'] === null ? null : (int) $r['physicalQuantity'],
            'difference'  => $r['difference'] === null ? null : (int) $r['difference'],
            'discrepancy' => $r['discrepancyType'],
            'justification' => $r['justification'],
        ], $stmt->fetchAll());
    }

    public static function startInventory(array $d): int
    {
        $pdo = self::pdo();
        $locationId = Ids::parse($d['locationId'] ?? null);
        $scope = in_str($d, 'scope', $locationId ? 'Selected location' : 'All Active Stock Items');
        $staffId = Auth::staffId() ?? 2;

        // Only one open count per (location) — unique key uq_running_count.
        $stmt = $pdo->prepare(
            "SELECT id FROM Physical_Inventories
             WHERE status = 'IN_PROGRESS' AND IFNULL(locationId,0) = IFNULL(?,0) LIMIT 1"
        );
        $stmt->execute([$locationId]);
        if ($stmt->fetch()) {
            Response::error('An inventory count is already in progress for that scope.', Response::CONFLICT);
        }

        $pdo->beginTransaction();
        try {
            $pdo->prepare(
                'INSERT INTO Physical_Inventories (locationId, scope, startDate, status, startedById)
                 VALUES (?, ?, CURDATE(), ?, ?)'
            )->execute([$locationId, $scope, 'IN_PROGRESS', $staffId]);
            $inventoryId = (int) $pdo->lastInsertId();

            // Snapshot current balances into count lines.
            $sql = 'SELECT b.itemId, b.locationId, b.batchId, SUM(b.quantity) AS qty
                    FROM v_stock_balance b
                    JOIN Items i ON i.id = b.itemId
                    WHERE i.isActive = 1 AND i.trackingType <> ?'
              . ($locationId ? ' AND b.locationId = ?' : '')
              . ' GROUP BY b.itemId, b.locationId, b.batchId HAVING SUM(b.quantity) <> 0';
            $params = ['DURABLE'];
            if ($locationId) {
                $params[] = $locationId;
            }
            $stmt = $pdo->prepare($sql);
            $stmt->execute($params);

            $ins = $pdo->prepare(
                'INSERT INTO Inventory_Count_Lines (inventoryId, itemId, locationId, batchId, recordedQuantity)
                 VALUES (?, ?, ?, ?, ?)'
            );
            foreach ($stmt->fetchAll() as $b) {
                $ins->execute([$inventoryId, $b['itemId'], $b['locationId'], $b['batchId'], (int) $b['qty']]);
            }

            Audit::log(Auth::id(), 'START_COUNT', 'PhysicalInventory', $inventoryId, 'Started physical inventory count');
            $pdo->commit();
            return $inventoryId;
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
    }

    public static function recordCountLine(int $inventoryId, array $d): void
    {
        $pdo = self::pdo();
        $lineId = Ids::parse($d['lineId'] ?? null);
        $physical = in_int($d, 'physical');
        if ($physical === null || $physical < 0) {
            Response::error('physical quantity is required and must be >= 0.', Response::UNPROCESSABLE);
        }
        $discrepancy = in_str($d, 'discrepancy');
        $just = in_str($d, 'justification');

        // BR-12: justification mandatory whenever physical != recorded.
        $stmt = $pdo->prepare('SELECT recordedQuantity FROM Inventory_Count_Lines WHERE id = ? AND inventoryId = ? LIMIT 1');
        $stmt->execute([$lineId, $inventoryId]);
        $line = $stmt->fetch();
        if (!$line) {
            Response::error('Count line not found.', Response::NOT_FOUND);
        }
        $diff = $physical - (int) $line['recordedQuantity'];
        if ($diff !== 0 && !$just) {
            Response::error('A justification is required when the physical count differs (BR-12).', Response::UNPROCESSABLE);
        }

        $pdo->prepare(
            'UPDATE Inventory_Count_Lines SET physicalQuantity = ?, discrepancyType = ?, justification = ? WHERE id = ?'
        )->execute([$physical, $discrepancy ? enum_up($discrepancy) : null, $just, $lineId]);
    }

    public static function closeInventory(int $inventoryId): array
    {
        $pdo = self::pdo();
        $staffId = Auth::staffId() ?? 2;

        // BR-09: every line must be counted and justified.
        $stmt = $pdo->prepare('SELECT COUNT(*) FROM Inventory_Count_Lines WHERE inventoryId = ? AND physicalQuantity IS NULL');
        $stmt->execute([$inventoryId]);
        if ((int) $stmt->fetchColumn() > 0) {
            Response::error('All count lines must be verified before closing (BR-09).', Response::CONFLICT);
        }
        $stmt = $pdo->prepare(
            'SELECT COUNT(*) FROM Inventory_Count_Lines WHERE inventoryId = ? AND difference <> 0 AND (justification IS NULL OR justification = "")'
        );
        $stmt->execute([$inventoryId]);
        if ((int) $stmt->fetchColumn() > 0) {
            Response::error('Every discrepancy needs a justification before closing (BR-09/BR-12).', Response::CONFLICT);
        }

        $stmt = $pdo->prepare('SELECT id, itemId, locationId, batchId, recordedQuantity, physicalQuantity, difference, justification FROM Inventory_Count_Lines WHERE inventoryId = ?');
        $stmt->execute([$inventoryId]);
        $lines = $stmt->fetchAll();

        $pdo->beginTransaction();
        try {
            $adjustments = 0;
            foreach ($lines as $l) {
                $diff = (int) $l['difference'];
                if ($diff === 0) {
                    continue;
                }
                $qty = abs($diff);
                $toLoc   = $diff > 0 ? $l['locationId'] : null;   // surplus -> into location
                $fromLoc = $diff < 0 ? $l['locationId'] : null;   // loss -> out of location
                self::insertMovement([
                    'itemId'    => $l['itemId'],
                    'batchId'   => $l['batchId'],
                    'movementType' => 'ADJUSTMENT',
                    'fromLocationId' => $fromLoc,
                    'toLocationId'   => $toLoc,
                    'quantity'  => $qty,
                    'reason'    => 'Inventory adjustment: ' . ($l['justification'] ?: 'count variance'),
                    'recordedById' => $staffId,
                    'countLineId'  => $l['id'],
                ]);
                $adjustments++;
            }

            $pdo->prepare("UPDATE Physical_Inventories SET status = 'CLOSED', closeDate = CURDATE(), closedById = ? WHERE id = ?")
                ->execute([$staffId, $inventoryId]);

            Audit::log(Auth::id(), 'CLOSE_COUNT', 'PhysicalInventory', $inventoryId, "Closed count with {$adjustments} adjustment(s)");
            $pdo->commit();
            return ['adjustments' => $adjustments];
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
    }

    // ------------------------------------------------------------- helpers

    public static function categoryIdByName(?string $name): ?int
    {
        if (!$name) {
            return null;
        }
        $stmt = self::pdo()->prepare('SELECT id FROM Expense_Categories WHERE name = ? LIMIT 1');
        $stmt->execute([$name]);
        $row = $stmt->fetch();
        return $row ? (int) $row['id'] : null;
    }

    public static function departmentIdByName(?string $name): ?int
    {
        if (!$name) {
            return null;
        }
        $stmt = self::pdo()->prepare('SELECT id FROM Departments WHERE name = ? LIMIT 1');
        $stmt->execute([$name]);
        $row = $stmt->fetch();
        return $row ? (int) $row['id'] : null;
    }
}
