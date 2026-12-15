<?php
/**
 * SMIS API - Procurement.
 * backend/api/procurement.php
 *
 *   GET  ?action=suppliers|requests|rfqs|quotations|orders|deliveries|invoices|payments
 *   POST ?action=... (see switch below)
 *
 * Roles: INVENTORY / PRINCIPAL / SYSADMIN manage the pipeline; SUPPLIER can
 * acknowledge orders, report delays, deliver and invoice; PRINCIPAL approves.
 */

declare(strict_types=1);

require_once __DIR__ . '/../core/bootstrap.php';
require_once __DIR__ . '/../repositories/ProcurementRepository.php';

$action = $_GET['action'] ?? 'requests';
$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');

if ($method === 'GET') {
    Auth::requireLogin();
    switch ($action) {
        case 'suppliers':  Response::success(ProcurementRepository::suppliers());
        case 'requests':   Response::success(ProcurementRepository::purchaseRequests());
        case 'rfqs':       Response::success(ProcurementRepository::rfqs());
        case 'quotations': Response::success(ProcurementRepository::quotations());
        case 'orders':     Response::success(ProcurementRepository::purchaseOrders());
        case 'deliveries': Response::success(ProcurementRepository::deliveries());
        case 'invoices':   Response::success(ProcurementRepository::invoices());
        case 'payments':   Response::success(ProcurementRepository::payments());
        default:
            Response::error('Unknown procurement action: ' . $action, Response::NOT_FOUND);
    }
}

Response::requireMethod('POST');
$user = Auth::requireLogin();
$role = Auth::normaliseRole($user['role']);
$body = Response::body();

$internal = in_array($role, ['INVENTORY', 'PRINCIPAL', 'SYSADMIN'], true);
$supplier = $role === 'SUPPLIER';

switch ($action) {
    // ------------------------------------------------------------- suppliers
    case 'createSupplier':
        if (!$internal) { Response::error('Not permitted.', Response::FORBIDDEN); }
        require_fields($body, ['name']);
        $id = ProcurementRepository::createSupplier($body);
        Response::success(['id' => Ids::format(Ids::SUPPLIER, $id)], Response::CREATED, 'Supplier created.');

    case 'updateSupplier':
        if (!$internal) { Response::error('Not permitted.', Response::FORBIDDEN); }
        $id = Ids::parse($body['id'] ?? null);
        if (!$id) { Response::error('Supplier id is required.', Response::UNPROCESSABLE); }
        ProcurementRepository::updateSupplier($id, $body);
        Response::success(null, Response::OK, 'Supplier updated.');

    case 'deleteSupplier':
        if (!$internal) { Response::error('Not permitted.', Response::FORBIDDEN); }
        $id = Ids::parse($body['id'] ?? null);
        if (!$id) { Response::error('Supplier id is required.', Response::UNPROCESSABLE); }
        ProcurementRepository::deleteSupplier($id);
        Response::success(null, Response::OK, 'Supplier deactivated.');

    // ------------------------------------------------------ purchase requests
    case 'createRequest':
        if (!$internal) { Response::error('Not permitted.', Response::FORBIDDEN); }
        $id = ProcurementRepository::createPurchaseRequest($body, in_bool($body, 'submit'));
        Response::success(['id' => Ids::format(Ids::REQUEST, $id)], Response::CREATED, 'Purchase request saved.');

    case 'updateRequest':
        if (!$internal) { Response::error('Not permitted.', Response::FORBIDDEN); }
        $id = Ids::parse($body['id'] ?? null);
        if (!$id) { Response::error('Request id is required.', Response::UNPROCESSABLE); }
        ProcurementRepository::updatePurchaseRequest($id, $body);
        Response::success(null, Response::OK, 'Purchase request updated.');

    case 'requestAction':
        $id = Ids::parse($body['id'] ?? null);
        $reqAction = in_str($body, 'requestAction') ?? in_str($body, 'decision');
        if (!$id || !$reqAction) {
            Response::error('Request id and action are required.', Response::UNPROCESSABLE);
        }
        $approval = in_array(strtolower($reqAction), ['approve', 'reject'], true);
        if ($approval && $role !== 'PRINCIPAL' && $role !== 'SYSADMIN') {
            Response::error('Only the principal can approve or reject requests.', Response::FORBIDDEN);
        }
        if (!$approval && !$internal) {
            Response::error('Not permitted.', Response::FORBIDDEN);
        }
        ProcurementRepository::setRequestStatus(
            $id,
            $reqAction,
            in_str($body, 'note'),
            is_array($body['approvedQtys'] ?? null) ? $body['approvedQtys'] : null
        );
        Response::success(null, Response::OK, 'Purchase request updated.');

    // ------------------------------------------------------------------ RFQ
    case 'createRfq':
        if (!$internal) { Response::error('Not permitted.', Response::FORBIDDEN); }
        $id = ProcurementRepository::createRfq($body);
        Response::success(['id' => Ids::format(Ids::RFQ, $id)], Response::CREATED, 'RFQ created.');

    // ------------------------------------------------------------ quotations
    case 'submitQuotation':
        if (!$internal && !$supplier) { Response::error('Not permitted.', Response::FORBIDDEN); }
        $id = ProcurementRepository::submitQuotation($body);
        Response::success(['id' => Ids::format(Ids::QUOTATION, $id)], Response::CREATED, 'Quotation submitted.');

    case 'selectSupplier':
        if (!$internal) { Response::error('Not permitted.', Response::FORBIDDEN); }
        $id = ProcurementRepository::selectSupplier($body);
        Response::success(['orderId' => Ids::format(Ids::ORDER, $id)], Response::CREATED, 'Supplier selected and order raised.');

    // -------------------------------------------------------- purchase orders
    case 'acknowledgeOrder':
        if (!$supplier && !$internal) { Response::error('Not permitted.', Response::FORBIDDEN); }
        $id = Ids::parse($body['id'] ?? null);
        if (!$id) { Response::error('Order id is required.', Response::UNPROCESSABLE); }
        ProcurementRepository::acknowledgeOrder($id);
        Response::success(null, Response::OK, 'Order acknowledged.');

    case 'reportDelay':
        if (!$supplier && !$internal) { Response::error('Not permitted.', Response::FORBIDDEN); }
        $id = Ids::parse($body['id'] ?? null);
        $newDate = in_str($body, 'newDate');
        $reason = in_str($body, 'reason');
        if (!$id || !$newDate || !$reason) {
            Response::error('Order id, new date and reason are required.', Response::UNPROCESSABLE);
        }
        ProcurementRepository::reportOrderDelay($id, $newDate, $reason);
        Response::success(null, Response::OK, 'Delay reported.');

    // ------------------------------------------------------------- deliveries
    case 'createDelivery':
        if (!$supplier && !$internal) { Response::error('Not permitted.', Response::FORBIDDEN); }
        $id = ProcurementRepository::createDelivery($body);
        Response::success(['id' => Ids::format(Ids::DELIVERY, $id)], Response::CREATED, 'Delivery recorded.');

    case 'inspectDelivery':
        if (!$internal) { Response::error('Only inventory staff can inspect deliveries.', Response::FORBIDDEN); }
        $deliveryId = Ids::parse($body['deliveryId'] ?? $body['id'] ?? null);
        $lines = $body['lines'] ?? $body['items'] ?? null;
        if (!$deliveryId || !is_array($lines)) {
            Response::error('deliveryId and lines[] are required.', Response::UNPROCESSABLE);
        }
        Response::success(ProcurementRepository::inspectDelivery($deliveryId, $lines), Response::OK, 'Delivery inspected.');

    // --------------------------------------------------------------- invoices
    case 'submitInvoice':
        if (!$supplier && !$internal) { Response::error('Not permitted.', Response::FORBIDDEN); }
        $id = ProcurementRepository::submitInvoice($body);
        Response::success(['id' => Ids::format(Ids::INVOICE, $id)], Response::CREATED, 'Invoice submitted.');

    case 'threeWayMatch':
        if (!$internal) { Response::error('Not permitted.', Response::FORBIDDEN); }
        $invoiceId = Ids::parse($body['invoiceId'] ?? $body['id'] ?? null);
        $decision = in_str($body, 'decision');
        if (!$invoiceId || !$decision) {
            Response::error('invoiceId and decision are required.', Response::UNPROCESSABLE);
        }
        Response::success(['status' => ProcurementRepository::threeWayMatch($invoiceId, $decision, in_str($body, 'reason'))], Response::OK, 'Invoice matched.');

    case 'recordPayment':
        if (!$internal) { Response::error('Not permitted.', Response::FORBIDDEN); }
        $id = ProcurementRepository::recordPayment($body);
        Response::success(['id' => Ids::format(Ids::PAYMENT, $id)], Response::CREATED, 'Payment recorded.');

    default:
        Response::error('Unknown procurement action: ' . $action, Response::NOT_FOUND);
}
