<?php
/**
 * SMIS API - Inventory (catalogue, stock movements, physical counts).
 * backend/api/inventory.php
 *
 *   GET  ?action=items|item&id=|movements|lowStock|inventories|countLines&id=
 *   POST ?action=createItem | updateItem | movement | startInventory | countLine | closeInventory
 */

declare(strict_types=1);

require_once __DIR__ . '/../core/bootstrap.php';
require_once __DIR__ . '/../repositories/InventoryRepository.php';

$action = $_GET['action'] ?? 'items';
$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');

if ($method === 'GET') {
    Auth::requireLogin();
    switch ($action) {
        case 'items':
            Response::success(InventoryRepository::items());
        case 'item':
            $id = Ids::parse($_GET['id'] ?? null);
            $item = $id ? InventoryRepository::item($id) : null;
            if (!$item) {
                Response::error('Item not found.', Response::NOT_FOUND);
            }
            Response::success($item);
        case 'movements':
            Response::success(InventoryRepository::movements((int) ($_GET['limit'] ?? 300)));
        case 'lowStock':
            Response::success(InventoryRepository::lowStockItems());
        case 'inventories':
            Response::success(InventoryRepository::physicalInventories());
        case 'countLines':
            $id = Ids::parse($_GET['id'] ?? null);
            if (!$id) {
                Response::error('Inventory id is required.', Response::UNPROCESSABLE);
            }
            Response::success(InventoryRepository::countLines($id));
        default:
            Response::error('Unknown inventory action: ' . $action, Response::NOT_FOUND);
    }
}

Response::requireMethod('POST');
Auth::requireRole(['INVENTORY', 'PRINCIPAL', 'SYSADMIN']);
$body = Response::body();

switch ($action) {
    case 'createItem':
        require_fields($body, ['name', 'category']);
        $id = InventoryRepository::createItem($body);
        Response::success(['id' => Ids::format(Ids::ITEM, $id)], Response::CREATED, 'Item created.');

    case 'updateItem':
        $id = Ids::parse($body['id'] ?? null);
        if (!$id) {
            Response::error('Item id is required.', Response::UNPROCESSABLE);
        }
        InventoryRepository::updateItem($id, $body);
        Response::success(null, Response::OK, 'Item updated.');

    case 'movement':
        require_fields($body, ['itemId', 'type', 'quantity']);
        $id = InventoryRepository::recordMovement($body);
        Response::success(['id' => Ids::format(Ids::MOVEMENT, $id)], Response::CREATED, 'Stock movement recorded.');

    case 'startInventory':
        $id = InventoryRepository::startInventory($body);
        Response::success(['id' => $id], Response::CREATED, 'Physical inventory started.');

    case 'countLine':
        $inventoryId = Ids::parse($body['inventoryId'] ?? null);
        if (!$inventoryId) {
            Response::error('inventoryId is required.', Response::UNPROCESSABLE);
        }
        InventoryRepository::recordCountLine($inventoryId, $body);
        Response::success(null, Response::OK, 'Count line recorded.');

    case 'closeInventory':
        $inventoryId = Ids::parse($body['inventoryId'] ?? $body['id'] ?? null);
        if (!$inventoryId) {
            Response::error('inventoryId is required.', Response::UNPROCESSABLE);
        }
        Response::success(InventoryRepository::closeInventory($inventoryId), Response::OK, 'Physical inventory closed.');

    default:
        Response::error('Unknown inventory action: ' . $action, Response::NOT_FOUND);
}
