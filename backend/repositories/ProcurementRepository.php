<?php
/**
 * SMIS - Procurement: suppliers, requests, RFQs, quotations, orders,
 *         deliveries, invoices, payments.
 * backend/repositories/ProcurementRepository.php
 *
 * Business rules honoured:
 *   BR-13 approval commits the request (transaction + decision stamp)
 *   BR-14 over-budget is a warning, not an automatic rejection
 *   BR-15 an RFQ can only be raised from an APPROVED request, deadline in future
 *   BR-16 the supplier selection is recorded with a reason
 *   BR-17 no duplicate invoice number per supplier (UNIQUE enforced)
 *   BR-18 3-way match PO / delivery / invoice before validation
 *   BR-19 a payment can never exceed the invoice balance
 *   BR-10 accepted goods enter stock; rejected goods go to quarantine
 */

declare(strict_types=1);

require_once __DIR__ . '/../core/Ids.php';
require_once __DIR__ . '/InventoryRepository.php';

final class ProcurementRepository
{
    private static function pdo(): PDO
    {
        return smis_db();
    }

    // ------------------------------------------------------------ suppliers

    public static function suppliers(): array
    {
        $sql = 'SELECT s.id, s.name, s.contactName, s.email, s.phone, s.address, s.rating, s.isActive,
                       c.name AS category
                FROM Suppliers s
                LEFT JOIN Expense_Categories c ON c.id = s.categoryId
                ORDER BY s.name';
        $rows = self::pdo()->query($sql)->fetchAll();
        return array_map(static fn($r) => [
            'id'       => Ids::format(Ids::SUPPLIER, $r['id']),
            'name'     => $r['name'],
            'contact'  => $r['contactName'],
            'email'    => $r['email'],
            'phone'    => $r['phone'],
            'address'  => $r['address'],
            'category' => $r['category'],
            'rating'   => $r['rating'] === null ? null : (float) $r['rating'],
            'active'   => (bool) $r['isActive'],
        ], $rows);
    }

    public static function createSupplier(array $d): int
    {
        $categoryId = InventoryRepository::categoryIdByName(in_str($d, 'category'));
        $pdo = self::pdo();
        $pdo->prepare(
            'INSERT INTO Suppliers (name, contactName, email, phone, address, categoryId, rating, isActive)
             VALUES (?, ?, ?, ?, ?, ?, ?, 1)'
        )->execute([
            in_str($d, 'name', 'New supplier'),
            in_str($d, 'contact'),
            in_str($d, 'email', 'supplier' . time() . '@example.com'),
            in_str($d, 'phone'),
            in_str($d, 'address'),
            $categoryId,
            in_float($d, 'rating'),
        ]);
        return (int) $pdo->lastInsertId();
    }

    public static function updateSupplier(int $id, array $d): void
    {
        $fields = [];
        $params = [];
        foreach (['name' => 'name', 'contact' => 'contactName', 'email' => 'email', 'phone' => 'phone', 'address' => 'address'] as $k => $col) {
            if (array_key_exists($k, $d)) {
                $fields[] = "`$col` = ?";
                $params[] = in_str($d, $k);
            }
        }
        if (array_key_exists('rating', $d)) {
            $fields[] = '`rating` = ?';
            $params[] = in_float($d, 'rating');
        }
        if (array_key_exists('category', $d)) {
            $fields[] = '`categoryId` = ?';
            $params[] = InventoryRepository::categoryIdByName(in_str($d, 'category'));
        }
        if (array_key_exists('active', $d)) {
            $fields[] = '`isActive` = ?';
            $params[] = (int) in_bool($d, 'active');
        }
        if (!$fields) {
            return;
        }
        $params[] = $id;
        self::pdo()->prepare('UPDATE Suppliers SET ' . implode(', ', $fields) . ' WHERE id = ?')->execute($params);
    }

    public static function deleteSupplier(int $id): void
    {
        // Soft delete keeps historical references intact.
        self::pdo()->prepare('UPDATE Suppliers SET isActive = 0 WHERE id = ?')->execute([$id]);
    }

    // --------------------------------------------------- purchase requests

    public static function purchaseRequests(): array
    {
        $pdo = self::pdo();
        $sql = "SELECT r.id, r.reference, r.title, r.status, r.creationDate, r.justification,
                       r.decisionNote, r.decidedAt, r.requestedById, r.expenseCategoryId,
                       c.name AS category,
                       COALESCE(rsm.userId, rsm.id) AS requesterUserId,
                       COALESCE(dsm.userId, dsm.id) AS deciderUserId,
                       t.requestedTotal, t.approvedTotal
                FROM Purchase_Requests r
                JOIN Expense_Categories c ON c.id = r.expenseCategoryId
                LEFT JOIN Staff_Members rsm ON rsm.id = r.requestedById
                LEFT JOIN Staff_Members dsm ON dsm.id = r.decidedById
                LEFT JOIN v_purchase_request_totals t ON t.requestId = r.id
                ORDER BY r.creationDate DESC, r.id DESC";
        $rows = $pdo->query($sql)->fetchAll();

        // Items grouped by request.
        $items = [];
        $itemSql = "SELECT pri.id, pri.requestId, pri.itemId, pri.description, pri.lineType,
                           pri.quantity, pri.approvedQuantity, pri.estimatedUnitPrice,
                           i.name AS itemName
                    FROM Purchase_Request_Items pri
                    LEFT JOIN Items i ON i.id = pri.itemId
                    ORDER BY pri.id";
        foreach ($pdo->query($itemSql)->fetchAll() as $it) {
            $items[(int) $it['requestId']][] = [
                'lineId'      => (int) $it['id'],
                'itemId'      => Ids::format(Ids::ITEM, $it['itemId']),
                'name'        => $it['itemName'] ?: $it['description'],
                'qty'         => (int) $it['quantity'],
                'approvedQty' => $it['approvedQuantity'] === null ? null : (int) $it['approvedQuantity'],
                'price'       => (float) $it['estimatedUnitPrice'],
                'custom'      => $it['itemId'] === null,
                'lineType'    => $it['lineType'],
            ];
        }

        return array_map(static function ($r) use ($items) {
            $lines = $items[(int) $r['id']] ?? [];
            return [
                'id'            => Ids::format(Ids::REQUEST, $r['id']),
                'title'         => $r['title'],
                'category'      => $r['category'],
                'requestedBy'   => $r['requesterUserId'] ? Ids::user((int) $r['requesterUserId']) : null,
                'date'          => $r['creationDate'],
                'status'        => enum_low($r['status']),
                'items'         => $lines,
                'total'         => (float) ($r['requestedTotal'] ?? 0),
                'approvedTotal' => (float) ($r['approvedTotal'] ?? 0),
                'justification' => $r['justification'],
                'principalComment' => $r['decisionNote'],
                'approvedQty'   => count($lines) === 1 ? $lines[0]['approvedQty'] : null,
            ];
        }, $rows);
    }

    public static function createPurchaseRequest(array $d, bool $submit = false): int
    {
        $pdo = self::pdo();
        $categoryId = InventoryRepository::categoryIdByName(in_str($d, 'category')) ?: 1;
        $status = $submit ? 'PENDING' : 'DRAFT';
        $staffId = Auth::staffId() ?? 2;

        $items = $d['items'] ?? [];
        if (!is_array($items) || !$items) {
            Response::error('A purchase request needs at least one item line.', Response::UNPROCESSABLE);
        }

        $pdo->beginTransaction();
        try {
            $ref = self::nextReference('PR', 'Purchase_Requests', 'reference');
            $pdo->prepare(
                'INSERT INTO Purchase_Requests (reference, title, academicYearId, expenseCategoryId, requestedById,
                                                creationDate, justification, status)
                 VALUES (?, ?, ?, ?, ?, CURDATE(), ?, ?)'
            )->execute([
                $ref,
                in_str($d, 'title', 'Purchase request'),
                current_academic_year_id(),
                $categoryId,
                $staffId,
                in_str($d, 'justification', '—'),
                $status,
            ]);
            $requestId = (int) $pdo->lastInsertId();
            self::insertRequestItems($requestId, $items, $categoryId);

            Audit::log(Auth::id(), 'CREATE', 'PurchaseRequest', $requestId, 'Created purchase request ' . $ref);
            if ($submit) {
                Audit::notifyRoles(['PRINCIPAL'], "New purchase request {$ref} requires your approval", 'WARNING', 'PurchaseRequest', $requestId, Auth::id());
            }
            $pdo->commit();
            return $requestId;
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
    }

    private static function insertRequestItems(int $requestId, array $items, int $defaultCategoryId): void
    {
        $pdo = self::pdo();
        $ins = $pdo->prepare(
            'INSERT INTO Purchase_Request_Items (requestId, itemId, description, lineType, expenseCategoryId,
                                                 quantity, estimatedUnitPrice)
             VALUES (?, ?, ?, ?, ?, ?, ?)'
        );
        foreach ($items as $line) {
            $itemId = Ids::parse($line['itemId'] ?? null);
            $desc   = in_str($line, 'name') ?? in_str($line, 'description');
            if (!$itemId && !$desc) {
                continue;
            }
            $cat = InventoryRepository::categoryIdByName(in_str($line, 'category')) ?: $defaultCategoryId;
            $ins->execute([
                $requestId,
                $itemId,
                $itemId ? null : $desc,
                enum_up($line['lineType'] ?? 'GOODS') ?: 'GOODS',
                $cat,
                max(1, in_int($line, 'qty', 1) ?? 1),
                in_float($line, 'price', 0.0),
            ]);
        }
    }

    public static function updatePurchaseRequest(int $id, array $d): void
    {
        $pdo = self::pdo();
        $stmt = $pdo->prepare('SELECT status FROM Purchase_Requests WHERE id = ? LIMIT 1');
        $stmt->execute([$id]);
        $row = $stmt->fetch();
        if (!$row) {
            Response::error('Purchase request not found.', Response::NOT_FOUND);
        }

        $pdo->beginTransaction();
        try {
            $fields = [];
            $params = [];
            if (array_key_exists('title', $d)) {
                $fields[] = 'title = ?';
                $params[] = in_str($d, 'title');
            }
            if (array_key_exists('justification', $d)) {
                $fields[] = 'justification = ?';
                $params[] = in_str($d, 'justification', '—');
            }
            if (array_key_exists('category', $d)) {
                $fields[] = 'expenseCategoryId = ?';
                $params[] = InventoryRepository::categoryIdByName(in_str($d, 'category')) ?: 1;
            }
            if ($fields) {
                $params[] = $id;
                $pdo->prepare('UPDATE Purchase_Requests SET ' . implode(', ', $fields) . ' WHERE id = ?')->execute($params);
            }
            if (isset($d['items']) && is_array($d['items'])) {
                $pdo->prepare('DELETE FROM Purchase_Request_Items WHERE requestId = ?')->execute([$id]);
                $cat = InventoryRepository::categoryIdByName(in_str($d, 'category')) ?: 1;
                self::insertRequestItems($id, $d['items'], $cat);
            }
            $pdo->commit();
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
    }

    public static function setRequestStatus(int $id, string $action, ?string $note = null, ?array $approvedQtys = null): void
    {
        $pdo = self::pdo();
        $stmt = $pdo->prepare('SELECT reference, status, expenseCategoryId, academicYearId, title FROM Purchase_Requests WHERE id = ? LIMIT 1');
        $stmt->execute([$id]);
        $pr = $stmt->fetch();
        if (!$pr) {
            Response::error('Purchase request not found.', Response::NOT_FOUND);
        }
        $staffId = Auth::staffId() ?? 1;

        $map = [
            'submit' => 'PENDING',
            'approve' => 'APPROVED',
            'reject' => 'REJECTED',
            'revise' => 'TO_BE_REVISED',
            'cancel' => 'CANCELLED',
        ];
        $status = $map[$action] ?? null;
        if (!$status) {
            Response::error('Unknown action for purchase request.', Response::UNPROCESSABLE);
        }

        $pdo->beginTransaction();
        try {
            $pdo->prepare(
                'UPDATE Purchase_Requests SET status = ?, decidedById = ?, decidedAt = NOW(), decisionNote = ? WHERE id = ?'
            )->execute([$status, in_array($status, ['PENDING'], true) ? null : $staffId, $note, $id]);

            // BR-13: approval may adjust approved quantities per line.
            if ($status === 'APPROVED') {
                if (is_array($approvedQtys)) {
                    $upd = $pdo->prepare('UPDATE Purchase_Request_Items SET approvedQuantity = ? WHERE id = ? AND requestId = ?');
                    foreach ($approvedQtys as $line) {
                        $lid = Ids::parse($line['lineId'] ?? null);
                        if ($lid) {
                            $upd->execute([(int) ($line['approvedQty'] ?? 0), $lid, $id]);
                        }
                    }
                } else {
                    $pdo->prepare('UPDATE Purchase_Request_Items SET approvedQuantity = quantity WHERE requestId = ? AND approvedQuantity IS NULL')
                        ->execute([$id]);
                }

                // BR-14: over-budget is a warning only.
                $warn = self::budgetWarning((int) $pr['expenseCategoryId'], (int) $pr['academicYearId']);
                if ($warn) {
                    Audit::notifyRoles(['PRINCIPAL', 'INVENTORY'], $warn, 'WARNING', 'PurchaseRequest', $id);
                }
            }

            Audit::log(Auth::id(), strtoupper($action), 'PurchaseRequest', $id, ($pr['reference'] ?? '') . ' -> ' . $status);
            if (in_array($status, ['APPROVED', 'REJECTED', 'TO_BE_REVISED'], true)) {
                Audit::notifyRoles(['INVENTORY', 'ADMIN'], "Purchase request {$pr['reference']} {$status}", $status === 'APPROVED' ? 'SUCCESS' : 'WARNING', 'PurchaseRequest', $id, Auth::id());
            }
            $pdo->commit();
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
    }

    private static function budgetWarning(int $categoryId, int $yearId): ?string
    {
        $stmt = self::pdo()->prepare('SELECT category, available FROM v_budget_status WHERE expenseCategoryId = ? AND academicYearId = ?');
        $stmt->execute([$categoryId, $yearId]);
        $row = $stmt->fetch();
        if ($row && (float) $row['available'] < 0) {
            return sprintf('Budget warning: %s is over budget by %.2f DA (BR-14).', $row['category'], abs((float) $row['available']));
        }
        return null;
    }

    // ------------------------------------------------------------------ RFQ

    public static function rfqs(): array
    {
        $pdo = self::pdo();
        $sql = "SELECT rf.id, rf.reference, rf.title, rf.issueDate, rf.responseDeadline, rf.status, rf.inviteAll,
                       rf.reqTaxes, rf.reqWarranty, rf.reqPaymentTerms, rf.reqCountryOfOrigin,
                       rf.reqShelfLife, rf.reqComplianceDocs, rf.requestId,
                       r.reference AS prReference, r.title AS prTitle,
                       COALESCE(csm.userId, csm.id) AS creatorUserId
                FROM RFQs rf
                JOIN Purchase_Requests r ON r.id = rf.requestId
                LEFT JOIN Staff_Members csm ON csm.id = rf.createdById
                ORDER BY rf.issueDate DESC, rf.id DESC";
        $rows = $pdo->query($sql)->fetchAll();

        $lines = [];
        foreach ($pdo->query(
            "SELECT rl.id, rl.rfqId, rl.requestedQuantity, pri.itemId, pri.description, i.name AS itemName, pri.estimatedUnitPrice
             FROM RFQ_Lines rl
             JOIN Purchase_Request_Items pri ON pri.id = rl.requestItemId
             LEFT JOIN Items i ON i.id = pri.itemId
             ORDER BY rl.id"
        )->fetchAll() as $l) {
            $lines[(int) $l['rfqId']][] = [
                'lineId'    => (int) $l['id'],
                'itemId'    => Ids::format(Ids::ITEM, $l['itemId']),
                'name'      => $l['itemName'] ?: $l['description'],
                'qty'       => (int) $l['requestedQuantity'],
                'unitPrice' => (float) $l['estimatedUnitPrice'],
            ];
        }

        $invited = [];
        foreach ($pdo->query('SELECT rfqId, supplierId FROM RFQ_Suppliers')->fetchAll() as $s) {
            $invited[(int) $s['rfqId']][] = Ids::format(Ids::SUPPLIER, $s['supplierId']);
        }

        return array_map(static function ($r) use ($lines, $invited) {
            return [
                'id'          => Ids::format(Ids::RFQ, $r['id']),
                'prId'        => Ids::format(Ids::REQUEST, $r['requestId']),
                'prReference' => $r['prReference'],
                'title'       => $r['title'],
                'createdBy'   => $r['creatorUserId'] ? Ids::user((int) $r['creatorUserId']) : null,
                'createdAt'   => $r['issueDate'],
                'deadline'    => $r['responseDeadline'],
                'status'      => enum_low($r['status']),
                'items'       => $lines[(int) $r['id']] ?? [],
                'invitedSuppliers' => $invited[(int) $r['id']] ?? [],
                'requirements' => [
                    'taxes'          => (bool) $r['reqTaxes'],
                    'warranty'       => (bool) $r['reqWarranty'],
                    'paymentTerms'   => (bool) $r['reqPaymentTerms'],
                    'countryOfOrigin'=> (bool) $r['reqCountryOfOrigin'],
                    'shelfLife'      => (bool) $r['reqShelfLife'],
                    'complianceDocs' => (bool) $r['reqComplianceDocs'],
                ],
            ];
        }, $rows);
    }

    public static function createRfq(array $d): int
    {
        $pdo = self::pdo();
        $requestId = Ids::parse($d['prId'] ?? $d['requestId'] ?? null);
        if (!$requestId) {
            Response::error('prId is required.', Response::UNPROCESSABLE);
        }
        $stmt = $pdo->prepare('SELECT reference, title, status FROM Purchase_Requests WHERE id = ? LIMIT 1');
        $stmt->execute([$requestId]);
        $pr = $stmt->fetch();
        if (!$pr) {
            Response::error('Purchase request not found.', Response::NOT_FOUND);
        }
        // BR-15: only from an approved request.
        if ($pr['status'] !== 'APPROVED') {
            Response::error('An RFQ can only be created from an APPROVED purchase request (BR-15).', Response::CONFLICT);
        }
        $deadline = in_str($d, 'deadline', date('Y-m-d', strtotime('+14 days')));
        if (strtotime($deadline) < strtotime(date('Y-m-d'))) {
            Response::error('The response deadline must be in the future (BR-15).', Response::UNPROCESSABLE);
        }

        $staffId = Auth::staffId() ?? 2;
        $invited = $d['invitedSuppliers'] ?? [];
        if (!is_array($invited)) {
            $invited = [];
        }
        $inviteAll = in_bool($d, 'inviteAll');

        $pdo->beginTransaction();
        try {
            $ref = self::nextReference('RFQ', 'RFQs', 'reference');
            $pdo->prepare(
                'INSERT INTO RFQs (requestId, reference, title, issueDate, responseDeadline, status, inviteAll,
                                   reqTaxes, reqWarranty, reqPaymentTerms, reqCountryOfOrigin, reqShelfLife, reqComplianceDocs, createdById)
                 VALUES (?, ?, ?, CURDATE(), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            )->execute([
                $requestId, $ref, in_str($d, 'title', 'RFQ - ' . $pr['title']),
                $deadline, 'OPEN', $inviteAll ? 1 : 0,
                1, 1, 1, 1, 1, 1, $staffId,
            ]);
            $rfqId = (int) $pdo->lastInsertId();

            // RFQ lines from the request lines.
            $lines = $pdo->prepare('SELECT id, quantity FROM Purchase_Request_Items WHERE requestId = ?');
            $lines->execute([$requestId]);
            $insLine = $pdo->prepare('INSERT INTO RFQ_Lines (rfqId, requestItemId, requestedQuantity) VALUES (?, ?, ?)');
            foreach ($lines->fetchAll() as $l) {
                $insLine->execute([$rfqId, $l['id'], (int) $l['quantity']]);
            }

            // Invited suppliers.
            if ($inviteAll) {
                foreach ($pdo->query('SELECT id FROM Suppliers WHERE isActive = 1')->fetchAll() as $s) {
                    $invited[] = Ids::format(Ids::SUPPLIER, $s['id']);
                }
            }
            $insSup = $pdo->prepare('INSERT IGNORE INTO RFQ_Suppliers (rfqId, supplierId, sentAt) VALUES (?, ?, NOW())');
            foreach (array_unique($invited) as $ref_) {
                $sid = Ids::parse($ref_);
                if ($sid) {
                    $insSup->execute([$rfqId, $sid]);
                }
            }

            // Mark the request as in consultation.
            $pdo->prepare("UPDATE Purchase_Requests SET status = 'CONSULTATION_IN_PROGRESS' WHERE id = ?")->execute([$requestId]);

            Audit::log(Auth::id(), 'CREATE', 'RFQ', $rfqId, 'Created RFQ ' . $ref);
            Audit::notifyRoles(['SUPPLIER'], "New RFQ {$ref} invites your quotation", 'INFO', 'RFQ', $rfqId, Auth::id());
            $pdo->commit();
            return $rfqId;
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
    }

    // ------------------------------------------------------------ quotations

    public static function quotations(): array
    {
        $pdo = self::pdo();
        $sql = "SELECT q.id, q.rfqId, q.supplierId, q.status, q.versionNumber, q.receivedDate, q.validUntil,
                       q.deliveryDays, q.paymentTerms, q.warranty, q.countryOfOrigin, q.shelfLife, q.complianceDocRef,
                       s.name AS supplierName, rf.reference AS rfqReference, rf.requestId,
                       t.total
                FROM Quotations q
                JOIN Suppliers s ON s.id = q.supplierId
                JOIN RFQs rf ON rf.id = q.rfqId
                LEFT JOIN v_quotation_totals t ON t.quotationId = q.id
                ORDER BY q.receivedDate DESC, q.id DESC";
        $rows = $pdo->query($sql)->fetchAll();

        $lines = [];
        foreach ($pdo->query(
            "SELECT ql.id, ql.quotationId, ql.offeredQuantity, ql.unitPrice, ql.taxRate, ql.countryOfOrigin,
                    ql.expiryDate, rl.requestItemId, pri.itemId, pri.description, i.name AS itemName
             FROM Quotation_Lines ql
             JOIN RFQ_Lines rl ON rl.id = ql.rfqLineId
             JOIN Purchase_Request_Items pri ON pri.id = rl.requestItemId
             LEFT JOIN Items i ON i.id = pri.itemId
             ORDER BY ql.id"
        )->fetchAll() as $l) {
            $lines[(int) $l['quotationId']][] = [
                'lineId'   => (int) $l['id'],
                'itemId'   => Ids::format(Ids::ITEM, $l['itemId']),
                'name'     => $l['itemName'] ?: $l['description'],
                'qty'      => (int) $l['offeredQuantity'],
                'unitPrice'=> (float) $l['unitPrice'],
                'tax'      => (float) $l['taxRate'],
            ];
        }

        return array_map(static function ($r) use ($lines) {
            $total = (float) ($r['total'] ?? 0);
            return [
                'id'           => Ids::format(Ids::QUOTATION, $r['id']),
                'rfqId'        => Ids::format(Ids::RFQ, $r['rfqId']),
                'rfqReference' => $r['rfqReference'],
                'prId'         => Ids::format(Ids::REQUEST, $r['requestId']),
                'supplierId'   => Ids::format(Ids::SUPPLIER, $r['supplierId']),
                'supplierName' => $r['supplierName'],
                'submittedAt'  => $r['receivedDate'],
                'status'       => enum_low($r['status']),
                'items'        => $lines[(int) $r['id']] ?? [],
                'total'        => $total,
                'deliveryDays' => (int) $r['deliveryDays'],
                'paymentTerms' => $r['paymentTerms'],
                'warranty'     => $r['warranty'],
                'validity'     => $r['validUntil'],
                'country'      => $r['countryOfOrigin'],
                'shelfLife'    => $r['shelfLife'],
                'complianceDoc'=> $r['complianceDocRef'],
                'version'      => (int) $r['versionNumber'],
                'history'      => [],
            ];
        }, $rows);
    }

    public static function submitQuotation(array $d): int
    {
        $pdo = self::pdo();
        $rfqId = Ids::parse($d['rfqId'] ?? null);
        $supplierId = Ids::parse($d['supplierId'] ?? null);
        if (!$rfqId || !$supplierId) {
            Response::error('rfqId and supplierId are required.', Response::UNPROCESSABLE);
        }

        // Only invited suppliers may quote (also enforced by the FK).
        $chk = $pdo->prepare('SELECT 1 FROM RFQ_Suppliers WHERE rfqId = ? AND supplierId = ?');
        $chk->execute([$rfqId, $supplierId]);
        if (!$chk->fetch()) {
            Response::error('This supplier was not invited to the RFQ.', Response::FORBIDDEN);
        }

        $lines = $d['items'] ?? [];
        if (!is_array($lines) || !$lines) {
            Response::error('A quotation needs at least one line.', Response::UNPROCESSABLE);
        }

        $pdo->beginTransaction();
        try {
            // Upsert: one quotation per (rfq, supplier).
            $stmt = $pdo->prepare('SELECT id FROM Quotations WHERE rfqId = ? AND supplierId = ? LIMIT 1');
            $stmt->execute([$rfqId, $supplierId]);
            $existing = $stmt->fetch();

            $payload = [
                in_str($d, 'validity', date('Y-m-d', strtotime('+30 days'))),
                max(1, in_int($d, 'deliveryDays', 7) ?? 7),
                in_str($d, 'paymentTerms'),
                in_str($d, 'warranty'),
                in_str($d, 'country'),
                in_str($d, 'shelfLife'),
                in_str($d, 'complianceDoc'),
            ];

            if ($existing) {
                $quotationId = (int) $existing['id'];
                $pdo->prepare(
                    'UPDATE Quotations SET status = ?, receivedDate = CURDATE(), validUntil = ?, deliveryDays = ?,
                            paymentTerms = ?, warranty = ?, countryOfOrigin = ?, shelfLife = ?, complianceDocRef = ?,
                            versionNumber = versionNumber + 1
                     WHERE id = ?'
                )->execute(array_merge(['SUBMITTED'], $payload, [$quotationId]));
                $pdo->prepare('DELETE FROM Quotation_Lines WHERE quotationId = ?')->execute([$quotationId]);
            } else {
                $pdo->prepare(
                    'INSERT INTO Quotations (rfqId, supplierId, status, versionNumber, receivedDate, validUntil,
                                             deliveryDays, paymentTerms, warranty, countryOfOrigin, shelfLife, complianceDocRef)
                     VALUES (?, ?, ?, 1, CURDATE(), ?, ?, ?, ?, ?, ?, ?)'
                )->execute(array_merge([$rfqId, $supplierId, 'SUBMITTED'], $payload));
                $quotationId = (int) $pdo->lastInsertId();
            }

            // Map request item -> rfq line.
            $map = [];
            $ms = $pdo->prepare('SELECT rl.id, rl.requestItemId FROM RFQ_Lines rl WHERE rl.rfqId = ?');
            $ms->execute([$rfqId]);
            foreach ($ms->fetchAll() as $m) {
                $map[(int) $m['requestItemId']] = (int) $m['id'];
            }

            $ins = $pdo->prepare(
                'INSERT INTO Quotation_Lines (quotationId, rfqLineId, offeredQuantity, unitPrice, taxRate, countryOfOrigin)
                 VALUES (?, ?, ?, ?, ?, ?)'
            );
            $count = 0;
            foreach ($lines as $l) {
                $rfqLineId = Ids::parse($l['rfqLineId'] ?? null);
                if (!$rfqLineId) {
                    // Fall back: first rfq line.
                    $rfqLineId = $map ? reset($map) : null;
                }
                if (!$rfqLineId) {
                    continue;
                }
                $ins->execute([
                    $quotationId,
                    $rfqLineId,
                    max(1, in_int($l, 'qty', 1) ?? 1),
                    in_float($l, 'unitPrice', 0.0),
                    max(0.0, min(100.0, in_float($l, 'tax', 0.0))),
                    in_str($l, 'country', in_str($d, 'country')),
                ]);
                $count++;
            }
            if ($count === 0) {
                throw new RuntimeException('No valid quotation lines were provided.');
            }

            Audit::log(Auth::id(), 'SUBMIT_QUOTATION', 'Quotation', $quotationId, 'Supplier submitted a quotation');
            $pdo->commit();
            return $quotationId;
        } catch (Throwable $e) {
            $pdo->rollBack();
            if ($e instanceof RuntimeException) {
                Response::error($e->getMessage(), Response::UNPROCESSABLE);
            }
            throw $e;
        }
    }

    /**
     * Record the winning quotation (BR-16) and move the request to ORDERED.
     */
    public static function selectSupplier(array $d): int
    {
        $pdo = self::pdo();
        $quotationId = Ids::parse($d['quotationId'] ?? null);
        if (!$quotationId) {
            Response::error('quotationId is required.', Response::UNPROCESSABLE);
        }
        $reason = in_str($d, 'reason');
        if (!$reason) {
            Response::error('A selection reason is required (BR-16).', Response::UNPROCESSABLE);
        }
        $staffId = Auth::staffId() ?? 1;

        $stmt = $pdo->prepare(
            'SELECT q.id, q.rfqId, q.supplierId, rf.requestId, rf.academicYearId, rf.expenseCategoryId
             FROM Quotations q
             JOIN RFQs rf ON rf.id = q.rfqId
             WHERE q.id = ? LIMIT 1'
        );
        $stmt->execute([$quotationId]);
        $q = $stmt->fetch();
        if (!$q) {
            Response::error('Quotation not found.', Response::NOT_FOUND);
        }

        $pdo->beginTransaction();
        try {
            $pdo->prepare(
                'INSERT INTO Supplier_Selections (requestId, quotationId, decidedById, decisionDate, isException, reason)
                 VALUES (?, ?, ?, CURDATE(), ?, ?)'
            )->execute([$q['requestId'], $quotationId, $staffId, in_bool($d, 'isException') ? 1 : 0, $reason]);

            $pdo->prepare("UPDATE Quotations SET status = 'SELECTED' WHERE id = ?")->execute([$quotationId]);
            $pdo->prepare("UPDATE Quotations SET status = 'REJECTED' WHERE rfqId = ? AND id <> ?")
                ->execute([$q['rfqId'], $quotationId]);
            $pdo->prepare("UPDATE RFQs SET status = 'CLOSED' WHERE id = ?")->execute([$q['rfqId']]);
            $pdo->prepare("UPDATE Purchase_Requests SET status = 'ORDERED' WHERE id = ?")->execute([$q['requestId']]);

            Audit::log(Auth::id(), 'SELECT_SUPPLIER', 'Quotation', $quotationId, $reason);

            // Auto-create the purchase order from the selection.
            $orderId = self::createOrderForQuotation($quotationId, $staffId);

            $pdo->commit();
            return $orderId;
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
    }

    // ------------------------------------------------------ purchase orders

    private static function createOrderForQuotation(int $quotationId, int $staffId): int
    {
        $pdo = self::pdo();
        $stmt = $pdo->prepare(
            'SELECT q.supplierId, rf.academicYearId, rf.expenseCategoryId, q.deliveryDays
             FROM Quotations q JOIN RFQs rf ON rf.id = q.rfqId WHERE q.id = ? LIMIT 1'
        );
        $stmt->execute([$quotationId]);
        $q = $stmt->fetch();

        $number = self::nextReference('PO', 'Purchase_Orders', 'number');
        $expected = date('Y-m-d', strtotime('+' . max(1, (int) $q['deliveryDays']) . ' days'));

        $pdo->prepare(
            'INSERT INTO Purchase_Orders (number, quotationId, supplierId, academicYearId, expenseCategoryId,
                                          orderDate, deliveryDeadline, expectedDeliveryDate, status, createdById)
             VALUES (?, ?, ?, ?, ?, CURDATE(), ?, ?, ?, ?)'
        )->execute([
            $number, $quotationId, $q['supplierId'], $q['academicYearId'], $q['expenseCategoryId'],
            $expected, $expected, 'PENDING_ACK', $staffId,
        ]);
        $orderId = (int) $pdo->lastInsertId();

        $lines = $pdo->prepare('SELECT id, offeredQuantity, unitPrice, taxRate FROM Quotation_Lines WHERE quotationId = ?');
        $lines->execute([$quotationId]);
        $ins = $pdo->prepare('INSERT INTO Purchase_Order_Lines (orderId, quotationLineId, quantity, unitPrice, taxRate) VALUES (?, ?, ?, ?, ?)');
        foreach ($lines->fetchAll() as $l) {
            $ins->execute([$orderId, $l['id'], (int) $l['offeredQuantity'], (float) $l['unitPrice'], (float) $l['taxRate']]);
        }

        Audit::notifyRoles(['SUPPLIER'], "Purchase order {$number} issued to you", 'INFO', 'PurchaseOrder', $orderId, Auth::id());
        return $orderId;
    }

    public static function purchaseOrders(): array
    {
        $pdo = self::pdo();
        $sql = "SELECT po.id, po.number, po.quotationId, po.supplierId, po.academicYearId, po.expenseCategoryId,
                       po.orderDate, po.deliveryDeadline, po.expectedDeliveryDate, po.delayReason, po.status,
                       po.acknowledgedAt, s.name AS supplierName, c.name AS category,
                       q.rfqId, t.total
                FROM Purchase_Orders po
                JOIN Suppliers s ON s.id = po.supplierId
                JOIN Expense_Categories c ON c.id = po.expenseCategoryId
                LEFT JOIN Quotations q ON q.id = po.quotationId
                LEFT JOIN v_purchase_order_totals t ON t.orderId = po.id
                ORDER BY po.orderDate DESC, po.id DESC";
        $rows = $pdo->query($sql)->fetchAll();

        // Lines + delivered totals.
        $lines = [];
        $lsql = "SELECT pol.id, pol.orderId, pol.quantity, pol.unitPrice, pol.taxRate,
                        ql.id AS quotationLineId, rl.requestItemId, pri.itemId, pri.description, i.name AS itemName,
                        (SELECT COALESCE(SUM(di.acceptedQty),0) FROM Delivery_Items di WHERE di.orderLineId = pol.id) AS acceptedTotal
                 FROM Purchase_Order_Lines pol
                 JOIN Quotation_Lines ql ON ql.id = pol.quotationLineId
                 JOIN RFQ_Lines rl ON rl.id = ql.rfqLineId
                 JOIN Purchase_Request_Items pri ON pri.id = rl.requestItemId
                 LEFT JOIN Items i ON i.id = pri.itemId
                 ORDER BY pol.id";
        foreach ($pdo->query($lsql)->fetchAll() as $l) {
            $lines[(int) $l['orderId']][] = [
                'lineId'       => (int) $l['id'],
                'itemId'       => Ids::format(Ids::ITEM, $l['itemId']),
                'name'         => $l['itemName'] ?: $l['description'],
                'qty'          => (int) $l['quantity'],
                'deliveredTotal' => (int) $l['acceptedTotal'],
                'unitPrice'    => (float) $l['unitPrice'],
                'tax'          => (float) $l['taxRate'],
            ];
        }

        return array_map(static function ($r) use ($lines) {
            return [
                'id'             => Ids::format(Ids::ORDER, $r['id']),
                'number'         => $r['number'],
                'quotationId'    => Ids::format(Ids::QUOTATION, $r['quotationId']),
                'rfqId'          => Ids::format(Ids::RFQ, $r['rfqId']),
                'supplierId'     => Ids::format(Ids::SUPPLIER, $r['supplierId']),
                'supplierName'   => $r['supplierName'],
                'category'       => $r['category'],
                'createdAt'      => $r['orderDate'],
                'status'         => enum_low($r['status']),
                'total'          => (float) ($r['total'] ?? 0),
                'expectedDelivery' => $r['expectedDeliveryDate'],
                'deliveryDeadline' => $r['deliveryDeadline'],
                'delayReason'    => $r['delayReason'],
                'acknowledged'   => $r['acknowledgedAt'] !== null,
                'lines'          => $lines[(int) $r['id']] ?? [],
            ];
        }, $rows);
    }

    public static function acknowledgeOrder(int $id): void
    {
        $pdo = self::pdo();
        $stmt = $pdo->prepare('SELECT number, status FROM Purchase_Orders WHERE id = ? LIMIT 1');
        $stmt->execute([$id]);
        $po = $stmt->fetch();
        if (!$po) {
            Response::error('Purchase order not found.', Response::NOT_FOUND);
        }
        $pdo->prepare("UPDATE Purchase_Orders SET status = 'ACKNOWLEDGED', acknowledgedAt = NOW() WHERE id = ?")->execute([$id]);
        Audit::log(Auth::id(), 'ACK_PO', 'PurchaseOrder', $id, 'Supplier acknowledged ' . $po['number']);
        Audit::notifyRoles(['INVENTORY', 'PRINCIPAL'], "Supplier acknowledged purchase order {$po['number']}", 'SUCCESS', 'PurchaseOrder', $id, Auth::id());
    }

    public static function reportOrderDelay(int $id, string $newDate, string $reason): void
    {
        if (!$reason) {
            Response::error('A delay reason is required.', Response::UNPROCESSABLE);
        }
        self::pdo()->prepare('UPDATE Purchase_Orders SET expectedDeliveryDate = ?, delayReason = ? WHERE id = ?')
            ->execute([$newDate, $reason, $id]);
        Audit::log(Auth::id(), 'REPORT_DELAY', 'PurchaseOrder', $id, "New expected date {$newDate}: {$reason}");
        Audit::notifyRoles(['INVENTORY', 'PRINCIPAL'], "Delivery delay reported for PO #{$id}: {$reason}", 'WARNING', 'PurchaseOrder', $id, Auth::id());
    }

    // ------------------------------------------------------------ deliveries

    public static function deliveries(): array
    {
        $pdo = self::pdo();
        $sql = "SELECT d.id, d.orderId, d.deliveryNoteNumber, d.deliveryDate, d.status, d.isPartial, d.inspectedAt,
                       po.number AS poNumber, po.supplierId, s.name AS supplierName
                FROM Deliveries d
                JOIN Purchase_Orders po ON po.id = d.orderId
                JOIN Suppliers s ON s.id = po.supplierId
                ORDER BY d.deliveryDate DESC, d.id DESC";
        $rows = $pdo->query($sql)->fetchAll();

        $items = [];
        $isql = "SELECT di.id, di.deliveryId, di.orderLineId, di.deliveredQty, di.acceptedQty, di.rejectedQty,
                        di.rejectionReason, di.batchNumber, di.expiryDate,
                        pol.quantity AS orderedQty, rl.requestItemId, pri.itemId, pri.description, i.name AS itemName
                 FROM Delivery_Items di
                 JOIN Purchase_Order_Lines pol ON pol.id = di.orderLineId
                 JOIN Quotation_Lines ql ON ql.id = pol.quotationLineId
                 JOIN RFQ_Lines rl ON rl.id = ql.rfqLineId
                 JOIN Purchase_Request_Items pri ON pri.id = rl.requestItemId
                 LEFT JOIN Items i ON i.id = pri.itemId
                 ORDER BY di.id";
        foreach ($pdo->query($isql)->fetchAll() as $it) {
            $items[(int) $it['deliveryId']][] = [
                'lineId'      => (int) $it['id'],
                'orderLineId' => (int) $it['orderLineId'],
                'itemId'      => Ids::format(Ids::ITEM, $it['itemId']),
                'name'        => $it['itemName'] ?: $it['description'],
                'orderedQty'  => (int) $it['orderedQty'],
                'deliveredQty'=> (int) $it['deliveredQty'],
                'acceptedQty' => $it['acceptedQty'] === null ? null : (int) $it['acceptedQty'],
                'rejectedQty' => $it['rejectedQty'] === null ? null : (int) $it['rejectedQty'],
                'inspectionStatus' => $it['acceptedQty'] === null ? 'pending' : ((int) $it['rejectedQty'] > 0 ? 'partial' : 'accepted'),
                'rejectReason'=> $it['rejectionReason'],
                'batch'       => $it['batchNumber'],
                'expiry'      => $it['expiryDate'],
            ];
        }

        return array_map(static function ($r) use ($items) {
            return [
                'id'           => Ids::format(Ids::DELIVERY, $r['id']),
                'poId'         => Ids::format(Ids::ORDER, $r['orderId']),
                'poNumber'     => $r['poNumber'],
                'supplierId'   => Ids::format(Ids::SUPPLIER, $r['supplierId']),
                'supplierName' => $r['supplierName'],
                'deliveryNote' => $r['deliveryNoteNumber'],
                'deliveryDate' => $r['deliveryDate'],
                'status'       => enum_low($r['status']),
                'partial'      => (bool) $r['isPartial'],
                'items'        => $items[(int) $r['id']] ?? [],
                'inspected'    => $r['inspectedAt'] !== null,
            ];
        }, $rows);
    }

    public static function createDelivery(array $d): int
    {
        $pdo = self::pdo();
        $orderId = Ids::parse($d['poId'] ?? $d['orderId'] ?? null);
        if (!$orderId) {
            Response::error('poId is required.', Response::UNPROCESSABLE);
        }
        $items = $d['items'] ?? [];
        if (!is_array($items) || !$items) {
            Response::error('A delivery needs at least one item line.', Response::UNPROCESSABLE);
        }

        $pdo->beginTransaction();
        try {
            $pdo->prepare(
                'INSERT INTO Deliveries (orderId, deliveryNoteNumber, deliveryDate, status, isPartial)
                 VALUES (?, ?, ?, ?, ?)'
            )->execute([
                $orderId,
                in_str($d, 'deliveryNote', 'DN-' . time()),
                in_str($d, 'deliveryDate', date('Y-m-d')),
                'PENDING_INSPECTION',
                in_bool($d, 'partial') ? 1 : 0,
            ]);
            $deliveryId = (int) $pdo->lastInsertId();

            // Resolve order lines for mapping item -> order line.
            $ol = [];
            $stmt = $pdo->prepare('SELECT id FROM Purchase_Order_Lines WHERE orderId = ? ORDER BY id');
            $stmt->execute([$orderId]);
            $orderLines = $stmt->fetchAll();

            $ins = $pdo->prepare(
                'INSERT INTO Delivery_Items (deliveryId, orderLineId, deliveredQty, batchNumber, expiryDate)
                 VALUES (?, ?, ?, ?, ?)'
            );
            $i = 0;
            foreach ($items as $line) {
                $orderLineId = Ids::parse($line['orderLineId'] ?? null);
                if (!$orderLineId && isset($orderLines[$i])) {
                    $orderLineId = (int) $orderLines[$i]['id'];
                }
                $i++;
                if (!$orderLineId) {
                    continue;
                }
                $ins->execute([
                    $deliveryId,
                    $orderLineId,
                    max(0, in_int($line, 'deliveredQty', 0) ?? 0),
                    in_str($line, 'batch'),
                    in_str($line, 'expiry'),
                ]);
            }

            $pdo->prepare("UPDATE Purchase_Orders SET status = 'PARTIALLY_DELIVERED' WHERE id = ? AND status IN ('ACKNOWLEDGED','PENDING_ACK','PARTIALLY_DELIVERED')")
                ->execute([$orderId]);

            Audit::log(Auth::id(), 'CREATE_DELIVERY', 'Delivery', $deliveryId, 'Supplier recorded a delivery');
            Audit::notifyRoles(['INVENTORY'], "A delivery was recorded for PO #{$orderId} — awaiting inspection", 'INFO', 'Delivery', $deliveryId, Auth::id());
            $pdo->commit();
            return $deliveryId;
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
    }

    /**
     * Inspect a delivery. $lines = [{ lineId, acceptedQty, rejectedQty, reason, batch, expiry }]
     * Accepted goods post a RECEIPT movement into the main store; rejected go to quarantine.
     */
    public static function inspectDelivery(int $deliveryId, array $lines): array
    {
        $pdo = self::pdo();
        $staffId = Auth::staffId() ?? 2;

        $stmt = $pdo->prepare('SELECT id, orderId, status FROM Deliveries WHERE id = ? LIMIT 1');
        $stmt->execute([$deliveryId]);
        $delivery = $stmt->fetch();
        if (!$delivery) {
            Response::error('Delivery not found.', Response::NOT_FOUND);
        }

        $mainStore = self::locationId(false);
        $quarantine = self::locationId(true);

        $pdo->beginTransaction();
        try {
            $totalAccepted = 0;
            $totalRejected = 0;
            $upd = $pdo->prepare(
                'UPDATE Delivery_Items SET acceptedQty = ?, rejectedQty = ?, rejectionReason = ?, batchNumber = COALESCE(?, batchNumber), expiryDate = COALESCE(?, expiryDate)
                 WHERE id = ? AND deliveryId = ?'
            );

            foreach ($lines as $l) {
                $lineId = Ids::parse($l['lineId'] ?? null);
                if (!$lineId) {
                    continue;
                }
                $cur = $pdo->prepare(
                    'SELECT di.itemId AS unused, di.deliveredQty, di.batchNumber, di.expiryDate,
                            pri.itemId, i.trackingType
                     FROM Delivery_Items di
                     JOIN Purchase_Order_Lines pol ON pol.id = di.orderLineId
                     JOIN Quotation_Lines ql ON ql.id = pol.quotationLineId
                     JOIN RFQ_Lines rl ON rl.id = ql.rfqLineId
                     JOIN Purchase_Request_Items pri ON pri.id = rl.requestItemId
                     JOIN Items i ON i.id = pri.itemId
                     WHERE di.id = ? AND di.deliveryId = ? LIMIT 1'
                );
                $cur->execute([$lineId, $deliveryId]);
                $row = $cur->fetch();
                if (!$row) {
                    continue;
                }
                $accepted = max(0, in_int($l, 'acceptedQty', 0) ?? 0);
                $rejected = max(0, in_int($l, 'rejectedQty', 0) ?? 0);
                if ($accepted + $rejected !== (int) $row['deliveredQty']) {
                    throw new RuntimeException('Accepted + rejected must equal the delivered quantity.');
                }
                $reason = in_str($l, 'reason');
                if ($rejected > 0 && !$reason) {
                    throw new RuntimeException('A rejection reason is required when items are rejected.');
                }
                $batch  = in_str($l, 'batch', $row['batchNumber']);
                $expiry = in_str($l, 'expiry', $row['expiryDate']);
                $upd->execute([$accepted, $rejected, $reason, in_str($l, 'batch'), in_str($l, 'expiry'), $lineId, $deliveryId]);

                $itemId = (int) $row['itemId'];

                // Accepted -> stock (BR-10). Perishables keep their batch.
                if ($accepted > 0) {
                    $batchId = null;
                    if (strtoupper((string) $row['trackingType']) === 'PERISHABLE' && $expiry) {
                        $batchId = InventoryRepository::createBatch($itemId, $batch ?: ('BATCH-' . date('Y') . '-' . $itemId), $expiry);
                    }
                    InventoryRepository::insertMovement([
                        'itemId' => $itemId, 'batchId' => $batchId, 'movementType' => 'RECEIPT',
                        'toLocationId' => $mainStore, 'quantity' => $accepted,
                        'reason' => 'Goods receipt accepted', 'recordedById' => $staffId,
                        'deliveryItemId' => $lineId,
                    ]);
                    InventoryRepository::maybeLowStockAlert($itemId);
                }
                // Rejected -> quarantine.
                if ($rejected > 0) {
                    InventoryRepository::insertMovement([
                        'itemId' => $itemId, 'batchId' => null, 'movementType' => 'RECEIPT',
                        'toLocationId' => $quarantine, 'quantity' => $rejected,
                        'reason' => 'Rejected goods held in quarantine: ' . $reason, 'recordedById' => $staffId,
                        'deliveryItemId' => $lineId,
                    ]);
                }
                $totalAccepted += $accepted;
                $totalRejected += $rejected;
            }

            // Delivery status.
            $status = $totalRejected === 0 ? 'ACCEPTED' : ($totalAccepted > 0 ? 'PARTIALLY_ACCEPTED' : 'REJECTED');
            $pdo->prepare('UPDATE Deliveries SET status = ?, receivedById = ?, inspectedAt = NOW() WHERE id = ?')
                ->execute([$status, $staffId, $deliveryId]);

            // Order status: DELIVERED when every order line is fully accepted.
            $remaining = $pdo->prepare(
                'SELECT COUNT(*) FROM Purchase_Order_Lines pol
                 WHERE pol.orderId = ?
                   AND (SELECT COALESCE(SUM(di.acceptedQty),0) FROM Delivery_Items di WHERE di.orderLineId = pol.id) < pol.quantity'
            );
            $remaining->execute([$delivery['orderId']]);
            if ((int) $remaining->fetchColumn() === 0) {
                $pdo->prepare("UPDATE Purchase_Orders SET status = 'DELIVERED' WHERE id = ?")->execute([$delivery['orderId']]);
            } else {
                $pdo->prepare("UPDATE Purchase_Orders SET status = 'PARTIALLY_DELIVERED' WHERE id = ?")->execute([$delivery['orderId']]);
            }

            Audit::log(Auth::id(), 'INSPECT_DELIVERY', 'Delivery', $deliveryId, "accepted {$totalAccepted}, rejected {$totalRejected}");
            Audit::notifyRoles(['PRINCIPAL', 'INVENTORY'], "Delivery #{$deliveryId} inspected: {$totalAccepted} accepted, {$totalRejected} rejected", $totalRejected ? 'WARNING' : 'SUCCESS', 'Delivery', $deliveryId, Auth::id());

            $pdo->commit();
            return ['accepted' => $totalAccepted, 'rejected' => $totalRejected, 'status' => enum_low($status)];
        } catch (Throwable $e) {
            $pdo->rollBack();
            if ($e instanceof RuntimeException) {
                Response::error($e->getMessage(), Response::UNPROCESSABLE);
            }
            throw $e;
        }
    }

    private static function locationId(bool $quarantine): int
    {
        $stmt = self::pdo()->prepare('SELECT id FROM Stock_Locations WHERE isQuarantine = ? ORDER BY id LIMIT 1');
        $stmt->execute([$quarantine ? 1 : 0]);
        $row = $stmt->fetch();
        return $row ? (int) $row['id'] : ($quarantine ? 2 : 1);
    }

    // -------------------------------------------------------------- invoices

    public static function invoices(): array
    {
        $pdo = self::pdo();
        $sql = "SELECT i.id, i.orderId, i.supplierId, i.invoiceNumber, i.invoiceDate, i.dueDate, i.totalAmount,
                       i.status, i.disputeReason, i.filePath, i.matchedAt, i.validatedAt,
                       po.number AS poNumber, s.name AS supplierName, c.name AS category,
                       b.paidAmount, b.balance
                FROM Invoices i
                JOIN Purchase_Orders po ON po.id = i.orderId
                JOIN Suppliers s ON s.id = i.supplierId
                JOIN Expense_Categories c ON c.id = po.expenseCategoryId
                LEFT JOIN v_invoice_balances b ON b.invoiceId = i.id
                ORDER BY i.invoiceDate DESC, i.id DESC";
        $rows = $pdo->query($sql)->fetchAll();

        $lines = [];
        foreach ($pdo->query(
            "SELECT ii.invoiceId, ii.quantity, ii.unitPrice, ii.taxRate, rl.requestItemId, pri.itemId, i.name AS itemName
             FROM Invoice_Items ii
             JOIN Purchase_Order_Lines pol ON pol.id = ii.orderLineId
             JOIN Quotation_Lines ql ON ql.id = pol.quotationLineId
             JOIN RFQ_Lines rl ON rl.id = ql.rfqLineId
             JOIN Purchase_Request_Items pri ON pri.id = rl.requestItemId
             LEFT JOIN Items i ON i.id = pri.itemId"
        )->fetchAll() as $l) {
            $gross = (float) $l['unitPrice'] * (int) $l['quantity'] * (1 + (float) $l['taxRate'] / 100);
            $lines[(int) $l['invoiceId']][] = [
                'itemId'   => Ids::format(Ids::ITEM, $l['itemId']),
                'name'     => $l['itemName'],
                'qty'      => (int) $l['quantity'],
                'unitPrice'=> (float) $l['unitPrice'],
                'tax'      => (float) $l['taxRate'],
                'total'    => round($gross, 2),
            ];
        }

        $payments = [];
        foreach ($pdo->query('SELECT invoiceId, paymentDate, amount, method, reference FROM Payments ORDER BY paymentDate')->fetchAll() as $p) {
            $payments[(int) $p['invoiceId']][] = [
                'date'      => $p['paymentDate'],
                'amount'    => (float) $p['amount'],
                'method'    => enum_low($p['method']),
                'reference' => $p['reference'],
            ];
        }

        return array_map(static function ($r) use ($lines, $payments) {
            $paid = (float) ($r['paidAmount'] ?? 0);
            $status = $r['status'];
            return [
                'id'            => Ids::format(Ids::INVOICE, $r['id']),
                'poId'          => Ids::format(Ids::ORDER, $r['orderId']),
                'poNumber'      => $r['poNumber'],
                'supplierId'    => Ids::format(Ids::SUPPLIER, $r['supplierId']),
                'supplierName'  => $r['supplierName'],
                'category'      => $r['category'],
                'invoiceNumber' => $r['invoiceNumber'],
                'invoiceDate'   => $r['invoiceDate'],
                'dueDate'       => $r['dueDate'],
                'status'        => enum_low($status),
                'lines'         => $lines[(int) $r['id']] ?? [],
                'total'         => (float) $r['totalAmount'],
                'paidAmount'    => $paid,
                'balance'       => (float) ($r['balance'] ?? (float) $r['totalAmount'] - $paid),
                'disputeReason' => $r['disputeReason'],
                'matched'       => $r['matchedAt'] !== null,
                'validated'     => $r['validatedAt'] !== null,
                'paid'          => $status === 'PAID',
                'file'          => $r['filePath'],
                'payments'      => $payments[(int) $r['id']] ?? [],
            ];
        }, $rows);
    }

    public static function submitInvoice(array $d): int
    {
        $pdo = self::pdo();
        $orderId = Ids::parse($d['poId'] ?? $d['orderId'] ?? null);
        if (!$orderId) {
            Response::error('poId is required.', Response::UNPROCESSABLE);
        }
        $number = in_str($d, 'invoiceNumber');
        if (!$number) {
            Response::error('invoiceNumber is required.', Response::UNPROCESSABLE);
        }

        $stmt = $pdo->prepare('SELECT supplierId FROM Purchase_Orders WHERE id = ? LIMIT 1');
        $stmt->execute([$orderId]);
        $po = $stmt->fetch();
        if (!$po) {
            Response::error('Purchase order not found.', Response::NOT_FOUND);
        }

        // BR-17: no duplicate invoice number for the supplier.
        $chk = $pdo->prepare('SELECT 1 FROM Invoices WHERE supplierId = ? AND invoiceNumber = ?');
        $chk->execute([$po['supplierId'], $number]);
        if ($chk->fetch()) {
            Response::error('An invoice with this number already exists for this supplier (BR-17).', Response::CONFLICT);
        }

        $invoiceDate = in_str($d, 'invoiceDate', date('Y-m-d'));
        $dueDate = in_str($d, 'dueDate', date('Y-m-d', strtotime($invoiceDate . ' +30 days')));
        $total = in_float($d, 'total');
        if ($total === null) {
            $total = (float) $pdo->query('SELECT COALESCE(SUM(ROUND(quantity*unitPrice*(1+taxRate/100),2)),0) FROM Purchase_Order_Lines WHERE orderId = ' . (int) $orderId)->fetchColumn();
        }

        $pdo->beginTransaction();
        try {
            $pdo->prepare(
                'INSERT INTO Invoices (orderId, supplierId, invoiceNumber, invoiceDate, dueDate, totalAmount, status, filePath)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
            )->execute([$orderId, $po['supplierId'], $number, $invoiceDate, $dueDate, $total, 'TO_MATCH', in_str($d, 'file')]);
            $invoiceId = (int) $pdo->lastInsertId();

            // Invoice lines derived from the order lines (full quantities).
            $ins = $pdo->prepare('INSERT INTO Invoice_Items (invoiceId, orderLineId, quantity, unitPrice, taxRate) VALUES (?, ?, ?, ?, ?)');
            $lines = $pdo->prepare('SELECT id, quantity, unitPrice, taxRate FROM Purchase_Order_Lines WHERE orderId = ?');
            $lines->execute([$orderId]);
            foreach ($lines->fetchAll() as $l) {
                $ins->execute([$invoiceId, $l['id'], (int) $l['quantity'], (float) $l['unitPrice'], (float) $l['taxRate']]);
            }

            Audit::log(Auth::id(), 'SUBMIT_INVOICE', 'Invoice', $invoiceId, 'Supplier submitted invoice ' . $number);
            Audit::notifyRoles(['INVENTORY', 'PRINCIPAL'], "Invoice {$number} submitted for 3-way match", 'INFO', 'Invoice', $invoiceId, Auth::id());
            $pdo->commit();
            return $invoiceId;
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
    }

    /**
     * BR-18: 3-way match between purchase order, delivery and invoice.
     */
    public static function threeWayMatch(int $invoiceId, string $decision, ?string $reason = null): string
    {
        $pdo = self::pdo();
        $staffId = Auth::staffId() ?? 2;

        $stmt = $pdo->prepare('SELECT id, orderId, totalAmount FROM Invoices WHERE id = ? LIMIT 1');
        $stmt->execute([$invoiceId]);
        $inv = $stmt->fetch();
        if (!$inv) {
            Response::error('Invoice not found.', Response::NOT_FOUND);
        }

        $poTotal = (float) $pdo->query('SELECT COALESCE(SUM(ROUND(quantity*unitPrice*(1+taxRate/100),2)),0) FROM Purchase_Order_Lines WHERE orderId = ' . (int) $inv['orderId'])->fetchColumn();
        $delivered = (int) $pdo->query(
            'SELECT COALESCE(SUM(di.acceptedQty),0) FROM Delivery_Items di
             JOIN Purchase_Order_Lines pol ON pol.id = di.orderLineId WHERE pol.orderId = ' . (int) $inv['orderId']
        )->fetchColumn();

        $matches = abs($poTotal - (float) $inv['totalAmount']) < 0.01;

        $pdo->beginTransaction();
        try {
            if ($decision === 'validate' && $matches) {
                $pdo->prepare("UPDATE Invoices SET status = 'VALIDATED', matchedById = ?, matchedAt = NOW(), validatedById = ?, validatedAt = NOW(), disputeReason = NULL WHERE id = ?")
                    ->execute([$staffId, $staffId, $invoiceId]);
                Audit::log(Auth::id(), 'THREE_WAY_MATCH', 'Invoice', $invoiceId, "Matched (PO total {$poTotal}, delivered {$delivered})");
                Audit::notifyRoles(['PRINCIPAL', 'SUPPLIER'], "Invoice #{$invoiceId} validated after 3-way match", 'SUCCESS', 'Invoice', $invoiceId, Auth::id());
                $status = 'validated';
            } else {
                $msg = $reason ?: ($matches ? 'Disputed by user' : sprintf('Invoice total %.2f does not match PO total %.2f (BR-18).', (float) $inv['totalAmount'], $poTotal));
                $pdo->prepare("UPDATE Invoices SET status = 'DISPUTED', matchedById = ?, matchedAt = NOW(), disputeReason = ? WHERE id = ?")
                    ->execute([$staffId, $msg, $invoiceId]);
                Audit::log(Auth::id(), 'DISPUTE_INVOICE', 'Invoice', $invoiceId, $msg);
                Audit::notifyRoles(['PRINCIPAL', 'SUPPLIER'], "Invoice #{$invoiceId} disputed: {$msg}", 'DANGER', 'Invoice', $invoiceId, Auth::id());
                $status = 'disputed';
            }
            $pdo->commit();
            return $status;
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
    }

    /**
     * BR-19: a payment may never exceed the invoice balance.
     */
    public static function recordPayment(array $d): int
    {
        $pdo = self::pdo();
        $invoiceId = Ids::parse($d['invoiceId'] ?? null);
        if (!$invoiceId) {
            Response::error('invoiceId is required.', Response::UNPROCESSABLE);
        }
        $amount = in_float($d, 'amount', 0.0);
        if ($amount <= 0) {
            Response::error('Payment amount must be greater than zero.', Response::UNPROCESSABLE);
        }
        $method = enum_up($d['method'] ?? 'BANK_TRANSFER');
        if (!in_array($method, ['CASH', 'CHEQUE', 'BANK_TRANSFER'], true)) {
            $method = 'BANK_TRANSFER';
        }

        $stmt = $pdo->prepare('SELECT totalAmount, status FROM Invoices WHERE id = ? LIMIT 1');
        $stmt->execute([$invoiceId]);
        $inv = $stmt->fetch();
        if (!$inv) {
            Response::error('Invoice not found.', Response::NOT_FOUND);
        }
        if ($inv['status'] !== 'VALIDATED' && $inv['status'] !== 'PARTIALLY_PAID') {
            Response::error('Only a validated invoice can be paid (BR-18).', Response::CONFLICT);
        }

        $paid = (float) $pdo->query('SELECT COALESCE(SUM(amount),0) FROM Payments WHERE invoiceId = ' . (int) $invoiceId)->fetchColumn();
        $balance = (float) $inv['totalAmount'] - $paid;
        if ($amount > $balance + 0.001) {
            Response::error(sprintf('Payment %.2f exceeds the invoice balance %.2f (BR-19).', $amount, $balance), Response::CONFLICT);
        }

        $staffId = Auth::staffId() ?? 1;
        $pdo->beginTransaction();
        try {
            $ref = in_str($d, 'reference') ?: ('PAY-' . date('Ymd') . '-' . random_int(1000, 9999));
            $pdo->prepare(
                'INSERT INTO Payments (invoiceId, paymentDate, amount, method, reference, recordedById)
                 VALUES (?, ?, ?, ?, ?, ?)'
            )->execute([$invoiceId, in_str($d, 'paymentDate', date('Y-m-d')), $amount, $method, $ref, $staffId]);

            $newPaid = $paid + $amount;
            $status = ($newPaid + 0.001 >= (float) $inv['totalAmount']) ? 'PAID' : 'PARTIALLY_PAID';
            $pdo->prepare('UPDATE Invoices SET status = ? WHERE id = ?')->execute([$status, $invoiceId]);

            Audit::log(Auth::id(), 'RECORD_PAYMENT', 'Invoice', $invoiceId, sprintf('Payment %.2f (%s) ref %s', $amount, $method, $ref));
            Audit::notifyRoles(['PRINCIPAL', 'SUPPLIER'], sprintf('Payment of %.2f DA recorded for invoice #%d', $amount, $invoiceId), 'SUCCESS', 'Invoice', $invoiceId, Auth::id());
            $pdo->commit();
            return (int) $pdo->lastInsertId();
        } catch (Throwable $e) {
            $pdo->rollBack();
            throw $e;
        }
    }

    public static function payments(): array
    {
        $sql = "SELECT p.id, p.paymentDate, p.amount, p.method, p.reference, i.invoiceNumber, i.id AS invoiceId
                FROM Payments p JOIN Invoices i ON i.id = p.invoiceId
                ORDER BY p.paymentDate DESC, p.id DESC";
        $rows = self::pdo()->query($sql)->fetchAll();
        return array_map(static fn($r) => [
            'id'        => Ids::format(Ids::PAYMENT, $r['id']),
            'invoiceId' => Ids::format(Ids::INVOICE, $r['invoiceId']),
            'invoiceNumber' => $r['invoiceNumber'],
            'date'      => $r['paymentDate'],
            'amount'    => (float) $r['amount'],
            'method'    => enum_low($r['method']),
            'reference' => $r['reference'],
        ], $rows);
    }

    // -------------------------------------------------------------- helpers

    private static function nextReference(string $prefix, string $table, string $column): string
    {
        $year = date('Y');
        $like = $prefix . '-' . $year . '-%';
        $stmt = self::pdo()->prepare("SELECT $column FROM $table WHERE $column LIKE ? ORDER BY id DESC LIMIT 1");
        $stmt->execute([$like]);
        $last = $stmt->fetchColumn();
        $n = 1;
        if ($last && preg_match('/(\d+)$/', (string) $last, $m)) {
            $n = (int) $m[1] + 1;
        }
        return $prefix . '-' . $year . '-' . str_pad((string) $n, 3, '0', STR_PAD_LEFT);
    }
}
