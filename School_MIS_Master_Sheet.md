# MASTER SHEET — School Management Information System (Topic 4)

**المصدر:** نموذج `School_Management_Model_v6_camelCase`، مع قرارات قاعدة البيانات السابقة للمشروع.

| الرمز | المعنى |
|---|---|
| **[M]** | موجود في النموذج (Class / Use Case / Sequence) |
| **[D]** | قرار سابق لك في تصميم قاعدة البيانات |
| **[P]** | اقتراح مني، غير موجود في المصدرين ويحتاج موافقتك |

**عام:** MySQL / MariaDB [D] · المبالغ `DECIMAL(14,2)` بالدينار `DA` [P].
**المرجع النهائي للحقول والقيود:** `school_mis_schema.sql`. الأقسام 2 و3 و4 مولّدة منه آلياً. كل جدول له `id` مفتاح أساسي، ما عدا `RFQ_Suppliers` (مفتاح مركب).

---

## 1) الأدوار (Actors)

| Role | ملاحظة |
|---|---|
| `Administrative_Staff` [M] | إدارة ملفات التلاميذ واستخراج القوائم |
| `School_Principal` [M] | يرث من `Administrative_Staff`، وهو صاحب الموافقات |
| `Inventory_Manager` [M] | المخزون والمشتريات |
| `External_Supplier` [M] | عروض الأسعار، الطلبيات، التسليم، الفواتير |
| `Transport_Driver` [M] | الرحلات، المركبة، الحوادث، الصيانة |
| `Admin` [P] | إدارة الحسابات فقط |

---

## 2) الجداول والحقول

### Administration

| Table | الحقول (`?` = يقبل NULL) | UNIQUE |
|---|---|---|
| `Departments` | name: VARCHAR(100) | name |
| `Users` | email: VARCHAR(150), passwordHash: VARCHAR(255), role: ENUM, isActive: BOOLEAN | email |
| `Staff_Members` | userId?: INT, departmentId?: INT, firstName: VARCHAR(80), lastName: VARCHAR(80), staffRole: ENUM, subject?: VARCHAR(100), phone?: VARCHAR(20), isActive: BOOLEAN | userId |
| `Academic_Years` | label: VARCHAR(20), startDate: DATE, endDate: DATE | label |
| `School_Classes` | academicYearId: INT, level: VARCHAR(30), name: VARCHAR(30), capacity: INT | academicYearId, level, name |
| `Students` | studentNumber: VARCHAR(30), firstName: VARCHAR(80), lastName: VARCHAR(80), guardianName?: VARCHAR(150), guardianPhone: VARCHAR(20), status: ENUM | studentNumber |
| `Student_Class_History` | studentId: INT, classId: INT, startDate: DATE, endDate?: DATE | تعيين واحد مفتوح لكل تلميذ · studentId, startDate |

### Inventory

| Table | الحقول (`?` = يقبل NULL) | UNIQUE |
|---|---|---|
| `Suppliers` | userId?: INT, name: VARCHAR(150), email: VARCHAR(150), phone?: VARCHAR(20), address?: VARCHAR(255), isActive: BOOLEAN | userId · email |
| `Items` | code: VARCHAR(30), name: VARCHAR(150), description?: TEXT, unit: VARCHAR(20), trackingType: ENUM, minimumQuantity: INT, preferredSupplierId?: INT, isActive: BOOLEAN | code |
| `Stock_Locations` | name: VARCHAR(100), isQuarantine: BOOLEAN | name |
| `Batches` | itemId: INT, batchNumber: VARCHAR(50), expiryDate: DATE | itemId, batchNumber |

### Budget, transport base

| Table | الحقول (`?` = يقبل NULL) | UNIQUE |
|---|---|---|
| `Expense_Categories` | name: VARCHAR(100) | name |
| `Budgets` | academicYearId: INT, expenseCategoryId: INT, allocatedAmount: DECIMAL(14,2) | academicYearId, expenseCategoryId |
| `Vehicles` | registrationNumber: VARCHAR(30), capacity: INT, mileage: INT, status: ENUM | registrationNumber |
| `Vehicle_Maintenances` | vehicleId: INT, requestedById: INT, expenseCategoryId: INT, academicYearId: INT, type: ENUM, description: TEXT, urgency?: ENUM, status: ENUM, requestDate: DATE, completionDate?: DATE, mileage?: INT, estimatedCost?: DECIMAL(14,2), actualCost?: DECIMAL(14,2), decidedById?: INT | — |

### Procurement

| Table | الحقول (`?` = يقبل NULL) | UNIQUE |
|---|---|---|
| `Purchase_Requests` | reference: VARCHAR(30), academicYearId: INT, requestedById: INT, relatedMaintenanceId?: INT, creationDate: DATE, justification: TEXT, status: ENUM, decidedById?: INT, decidedAt?: DATETIME, decisionNote?: TEXT | reference |
| `Purchase_Request_Items` | requestId: INT, itemId?: INT, description?: VARCHAR(255), lineType: ENUM, expenseCategoryId: INT, quantity: INT, estimatedUnitPrice: DECIMAL(14,2) | — |
| `RFQs` | requestId: INT, reference: VARCHAR(30), issueDate: DATE, responseDeadline: DATE, status: ENUM | reference |
| `RFQ_Lines` | rfqId: INT, requestItemId: INT, requestedQuantity: INT | rfqId, requestItemId |
| `RFQ_Suppliers` | rfqId: INT, supplierId: INT, sentAt?: DATETIME, readAt?: DATETIME | PK(rfqId, supplierId) |
| `Quotations` | rfqId: INT, supplierId: INT, receivedDate: DATE, validUntil: DATE, deliveryDays: INT, paymentTerms?: VARCHAR(255), warranty?: VARCHAR(255) | rfqId, supplierId |
| `Quotation_Lines` | quotationId: INT, rfqLineId: INT, offeredQuantity: INT, unitPrice: DECIMAL(14,2), taxRate: DECIMAL(5,2), technicalSpecification?: TEXT, countryOfOrigin?: VARCHAR(80), expiryDate?: DATE | quotationId, rfqLineId |
| `Supplier_Selections` | requestId: INT, quotationId: INT, decidedById: INT, decisionDate: DATE, reason: TEXT | requestId · quotationId |
| `Purchase_Orders` | number: VARCHAR(30), quotationId: INT, supplierId: INT, orderDate: DATE, deliveryDeadline?: DATE, status: ENUM, acknowledgedAt?: DATETIME | number · quotationId |
| `Purchase_Order_Lines` | orderId: INT, quotationLineId: INT, quantity: INT, unitPrice: DECIMAL(14,2), taxRate: DECIMAL(5,2) | orderId, quotationLineId |
| `Deliveries` | orderId: INT, deliveryNoteNumber: VARCHAR(50), deliveryDate: DATE, status: ENUM, receivedById?: INT | orderId, deliveryNoteNumber |
| `Delivery_Items` | deliveryId: INT, orderLineId: INT, deliveredQty: INT, acceptedQty?: INT, rejectedQty?: INT, rejectionReason?: VARCHAR(255) | — |
| `Invoices` | orderId: INT, supplierId: INT, invoiceNumber: VARCHAR(50), invoiceDate: DATE, dueDate: DATE, totalAmount: DECIMAL(14,2), status: ENUM, disputeReason?: TEXT | supplierId, invoiceNumber |
| `Invoice_Items` | invoiceId: INT, orderLineId: INT, quantity: INT, unitPrice: DECIMAL(14,2) | invoiceId, orderLineId |
| `Payments` | invoiceId: INT, paymentDate: DATE, amount: DECIMAL(14,2), method: ENUM, recordedById: INT | — |
| `Procurement_Documents` | type: VARCHAR(50), reference: VARCHAR(80), documentDate: DATE, notes?: TEXT, requestId?: INT, rfqId?: INT, quotationId?: INT, orderId?: INT, deliveryId?: INT, invoiceId?: INT | — |

### Stock requests, counts, movements, assets

| Table | الحقول (`?` = يقبل NULL) | UNIQUE |
|---|---|---|
| `Stock_Requests` | requestedById: INT, requestDate: DATE, status: ENUM | — |
| `Stock_Request_Items` | stockRequestId: INT, itemId: INT, quantity: INT | stockRequestId, itemId |
| `Physical_Inventories` | locationId: INT, startDate: DATE, closeDate?: DATE, status: ENUM | جرد واحد جارٍ لكل موقع |
| `Inventory_Count_Lines` | inventoryId: INT, itemId: INT, batchId?: INT, recordedQuantity: INT, physicalQuantity?: INT, discrepancyType?: ENUM, justification?: VARCHAR(255) | inventoryId, itemId, batchId |
| `Stock_Movements` | itemId: INT, batchId?: INT, movementType: ENUM, fromLocationId?: INT, toLocationId?: INT, quantity: INT, movementDate: DATETIME, recordedById: INT, deliveryItemId?: INT, stockRequestItemId?: INT, countLineId?: INT, issuedToStaffId?: INT, issuedToDeptId?: INT, returnedByStaffId?: INT, returnedByDeptId?: INT | — |
| `Equipment_Assets` | itemId: INT, inventoryNumber: VARCHAR(50), deliveryItemId?: INT, locationId: INT, itemCondition: ENUM, status: ENUM | inventoryNumber |
| `Asset_Movements` | assetId: INT, fromLocationId?: INT, toLocationId: INT, movementDate: DATETIME, recordedById: INT | — |
| `Activities` | academicYearId: INT, name: VARCHAR(150), activityDate: DATE, description?: TEXT, status: ENUM | — |
| `Resource_Reservations` | activityId: INT, itemId: INT, quantity: INT, releasedAt?: DATETIME | activityId, itemId |

### Transport

| Table | الحقول (`?` = يقبل NULL) | UNIQUE |
|---|---|---|
| `Document_Types` | name: VARCHAR(80) | name |
| `Vehicle_Documents` | vehicleId: INT, typeId: INT, issueDate: DATE, expiryDate: DATE | vehicleId, typeId, issueDate |
| `Vehicle_Expenses` | vehicleId: INT, expenseCategoryId: INT, academicYearId: INT, expenseDate: DATE, amount: DECIMAL(14,2), description?: VARCHAR(255) | — |
| `Transport_Routes` | academicYearId: INT, name: VARCHAR(100), vehicleId: INT, driverId: INT, status: ENUM, approvedById?: INT, approvalDate?: DATE | academicYearId, name |
| `Route_Stops` | routeId: INT, stopOrder: INT, stopName: VARCHAR(150), scheduledTime: TIME | routeId, stopOrder |
| `Route_Changes` | routeId: INT, changeDate: DATE, description: TEXT, approvedById?: INT | — |
| `Transport_Authorizations` | studentId: INT, routeId: INT, stopId: INT, academicYearId: INT | studentId, academicYearId |
| `Transport_Trips` | routeId: INT, vehicleId: INT, driverId: INT, tripDate: DATE, departureTime?: DATETIME, arrivalTime?: DATETIME, status: ENUM, delayReason?: VARCHAR(255) | routeId, tripDate |
| `Incidents` | tripId: INT, type: VARCHAR(50), description: TEXT, location?: VARCHAR(150), severity: ENUM, occurredAt: DATETIME, status: ENUM, reviewedById?: INT | — |

---

## 3) العلاقات وسياسة الحذف

الافتراضي `RESTRICT`. و`CASCADE` للأسطر التابعة فقط. الحذف المنطقي يكون بـ `status` أو `isActive`.

| العلاقة | FK | النوع | ON DELETE |
|---|---|---|---|
| Users → Staff_Members | `userId` | 1 — 0..1 (اختياري) | RESTRICT |
| Departments → Staff_Members | `departmentId` | 1 — N (اختياري) | RESTRICT |
| Academic_Years → School_Classes | `academicYearId` | 1 — N | RESTRICT |
| Students → Student_Class_History | `studentId` | 1 — N | RESTRICT |
| School_Classes → Student_Class_History | `classId` | 1 — N | RESTRICT |
| Users → Suppliers | `userId` | 1 — 0..1 (اختياري) | RESTRICT |
| Suppliers → Items | `preferredSupplierId` | 1 — N (اختياري) | RESTRICT |
| Items → Batches | `itemId` | 1 — N | RESTRICT |
| Academic_Years → Budgets | `academicYearId` | 1 — N | RESTRICT |
| Expense_Categories → Budgets | `expenseCategoryId` | 1 — N | RESTRICT |
| Vehicles → Vehicle_Maintenances | `vehicleId` | 1 — N | RESTRICT |
| Staff_Members → Vehicle_Maintenances | `requestedById` | 1 — N | RESTRICT |
| Staff_Members → Vehicle_Maintenances | `decidedById` | 1 — N (اختياري) | RESTRICT |
| Expense_Categories → Vehicle_Maintenances | `expenseCategoryId` | 1 — N | RESTRICT |
| Academic_Years → Vehicle_Maintenances | `academicYearId` | 1 — N | RESTRICT |
| Academic_Years → Purchase_Requests | `academicYearId` | 1 — N | RESTRICT |
| Staff_Members → Purchase_Requests | `requestedById` | 1 — N | RESTRICT |
| Staff_Members → Purchase_Requests | `decidedById` | 1 — N (اختياري) | RESTRICT |
| Vehicle_Maintenances → Purchase_Requests | `relatedMaintenanceId` | 1 — N (اختياري) | RESTRICT |
| Purchase_Requests → Purchase_Request_Items | `requestId` | 1 — N | CASCADE |
| Items → Purchase_Request_Items | `itemId` | 1 — N (اختياري) | RESTRICT |
| Expense_Categories → Purchase_Request_Items | `expenseCategoryId` | 1 — N | RESTRICT |
| Purchase_Requests → RFQs | `requestId` | 1 — N | RESTRICT |
| RFQs → RFQ_Lines | `rfqId` | 1 — N | RESTRICT |
| Purchase_Request_Items → RFQ_Lines | `requestItemId` | 1 — N | RESTRICT |
| RFQs → RFQ_Suppliers | `rfqId` | 1 — N | RESTRICT |
| Suppliers → RFQ_Suppliers | `supplierId` | 1 — N | RESTRICT |
| RFQ_Suppliers → Quotations | `rfqId, supplierId` | 1 — 0..1 | RESTRICT |
| Quotations → Quotation_Lines | `quotationId` | 1 — N | CASCADE |
| RFQ_Lines → Quotation_Lines | `rfqLineId` | 1 — N | RESTRICT |
| Purchase_Requests → Supplier_Selections | `requestId` | 1 — 0..1 | RESTRICT |
| Quotations → Supplier_Selections | `quotationId` | 1 — 0..1 | RESTRICT |
| Staff_Members → Supplier_Selections | `decidedById` | 1 — N | RESTRICT |
| Quotations → Purchase_Orders | `quotationId, supplierId` | 1 — N | RESTRICT |
| Purchase_Orders → Purchase_Order_Lines | `orderId` | 1 — N | RESTRICT |
| Quotation_Lines → Purchase_Order_Lines | `quotationLineId` | 1 — N | RESTRICT |
| Purchase_Orders → Deliveries | `orderId` | 1 — N | RESTRICT |
| Staff_Members → Deliveries | `receivedById` | 1 — N (اختياري) | RESTRICT |
| Deliveries → Delivery_Items | `deliveryId` | 1 — N | RESTRICT |
| Purchase_Order_Lines → Delivery_Items | `orderLineId` | 1 — N | RESTRICT |
| Purchase_Orders → Invoices | `orderId, supplierId` | 1 — N | RESTRICT |
| Invoices → Invoice_Items | `invoiceId` | 1 — N | RESTRICT |
| Purchase_Order_Lines → Invoice_Items | `orderLineId` | 1 — N | RESTRICT |
| Invoices → Payments | `invoiceId` | 1 — N | RESTRICT |
| Staff_Members → Payments | `recordedById` | 1 — N | RESTRICT |
| Purchase_Requests → Procurement_Documents | `requestId` | 1 — N (اختياري) | RESTRICT |
| RFQs → Procurement_Documents | `rfqId` | 1 — N (اختياري) | RESTRICT |
| Quotations → Procurement_Documents | `quotationId` | 1 — N (اختياري) | RESTRICT |
| Purchase_Orders → Procurement_Documents | `orderId` | 1 — N (اختياري) | RESTRICT |
| Deliveries → Procurement_Documents | `deliveryId` | 1 — N (اختياري) | RESTRICT |
| Invoices → Procurement_Documents | `invoiceId` | 1 — N (اختياري) | RESTRICT |
| Staff_Members → Stock_Requests | `requestedById` | 1 — N | RESTRICT |
| Stock_Requests → Stock_Request_Items | `stockRequestId` | 1 — N | CASCADE |
| Items → Stock_Request_Items | `itemId` | 1 — N | RESTRICT |
| Stock_Locations → Physical_Inventories | `locationId` | 1 — N | RESTRICT |
| Physical_Inventories → Inventory_Count_Lines | `inventoryId` | 1 — N | RESTRICT |
| Items → Inventory_Count_Lines | `itemId` | 1 — N | RESTRICT |
| Batches → Inventory_Count_Lines | `batchId, itemId` | 1 — N | RESTRICT |
| Items → Stock_Movements | `itemId` | 1 — N | RESTRICT |
| Batches → Stock_Movements | `batchId, itemId` | 1 — N | RESTRICT |
| Stock_Locations → Stock_Movements | `fromLocationId` | 1 — N (اختياري) | RESTRICT |
| Stock_Locations → Stock_Movements | `toLocationId` | 1 — N (اختياري) | RESTRICT |
| Staff_Members → Stock_Movements | `recordedById` | 1 — N | RESTRICT |
| Delivery_Items → Stock_Movements | `deliveryItemId` | 1 — N (اختياري) | RESTRICT |
| Stock_Request_Items → Stock_Movements | `stockRequestItemId` | 1 — N (اختياري) | RESTRICT |
| Inventory_Count_Lines → Stock_Movements | `countLineId` | 1 — N (اختياري) | RESTRICT |
| Staff_Members → Stock_Movements | `issuedToStaffId` | 1 — N (اختياري) | RESTRICT |
| Departments → Stock_Movements | `issuedToDeptId` | 1 — N (اختياري) | RESTRICT |
| Staff_Members → Stock_Movements | `returnedByStaffId` | 1 — N (اختياري) | RESTRICT |
| Departments → Stock_Movements | `returnedByDeptId` | 1 — N (اختياري) | RESTRICT |
| Items → Equipment_Assets | `itemId` | 1 — N | RESTRICT |
| Delivery_Items → Equipment_Assets | `deliveryItemId` | 1 — N (اختياري) | RESTRICT |
| Stock_Locations → Equipment_Assets | `locationId` | 1 — N | RESTRICT |
| Equipment_Assets → Asset_Movements | `assetId` | 1 — N | RESTRICT |
| Stock_Locations → Asset_Movements | `fromLocationId` | 1 — N (اختياري) | RESTRICT |
| Stock_Locations → Asset_Movements | `toLocationId` | 1 — N | RESTRICT |
| Staff_Members → Asset_Movements | `recordedById` | 1 — N | RESTRICT |
| Academic_Years → Activities | `academicYearId` | 1 — N | RESTRICT |
| Activities → Resource_Reservations | `activityId` | 1 — N | CASCADE |
| Items → Resource_Reservations | `itemId` | 1 — N | RESTRICT |
| Vehicles → Vehicle_Documents | `vehicleId` | 1 — N | RESTRICT |
| Document_Types → Vehicle_Documents | `typeId` | 1 — N | RESTRICT |
| Vehicles → Vehicle_Expenses | `vehicleId` | 1 — N | RESTRICT |
| Expense_Categories → Vehicle_Expenses | `expenseCategoryId` | 1 — N | RESTRICT |
| Academic_Years → Vehicle_Expenses | `academicYearId` | 1 — N | RESTRICT |
| Academic_Years → Transport_Routes | `academicYearId` | 1 — N | RESTRICT |
| Vehicles → Transport_Routes | `vehicleId` | 1 — N | RESTRICT |
| Staff_Members → Transport_Routes | `driverId` | 1 — N | RESTRICT |
| Staff_Members → Transport_Routes | `approvedById` | 1 — N (اختياري) | RESTRICT |
| Transport_Routes → Route_Stops | `routeId` | 1 — N | RESTRICT |
| Transport_Routes → Route_Changes | `routeId` | 1 — N | RESTRICT |
| Staff_Members → Route_Changes | `approvedById` | 1 — N (اختياري) | RESTRICT |
| Students → Transport_Authorizations | `studentId` | 1 — N | RESTRICT |
| Transport_Routes → Transport_Authorizations | `routeId, academicYearId` | 1 — N | RESTRICT |
| Route_Stops → Transport_Authorizations | `stopId, routeId` | 1 — N | RESTRICT |
| Transport_Routes → Transport_Trips | `routeId` | 1 — N | RESTRICT |
| Vehicles → Transport_Trips | `vehicleId` | 1 — N | RESTRICT |
| Staff_Members → Transport_Trips | `driverId` | 1 — N | RESTRICT |
| Transport_Trips → Incidents | `tripId` | 1 — N | RESTRICT |
| Staff_Members → Incidents | `reviewedById` | 1 — N (اختياري) | RESTRICT |

---

## 4) Enums

| الحقل | القيم |
|---|---|
| `Users.role` | ADMIN, ADMIN_STAFF, PRINCIPAL, INVENTORY_MANAGER, SUPPLIER, DRIVER |
| `Staff_Members.staffRole` | TEACHER, ADMINISTRATIVE, PRINCIPAL, INVENTORY_MANAGER, DRIVER, OTHER |
| `Students.status` | ACTIVE, INACTIVE |
| `Items.trackingType` | CONSUMABLE, PERISHABLE, ASSET |
| `Vehicles.status` | ACTIVE, IN_MAINTENANCE, RETIRED |
| `Vehicle_Maintenances.type` | ROUTINE, BREAKDOWN, MAJOR_REPAIR |
| `Vehicle_Maintenances.urgency` | LOW, MEDIUM, HIGH |
| `Vehicle_Maintenances.status` | REQUESTED, APPROVED, REJECTED, COMPLETED |
| `Purchase_Requests.status` | DRAFT, SUBMITTED, APPROVED, REJECTED, RETURNED |
| `Purchase_Request_Items.lineType` | GOODS, SERVICE, REPAIR |
| `RFQs.status` | DRAFT, SENT, CLOSED, CANCELLED |
| `Purchase_Orders.status` | DRAFT, VALIDATED, ORDERED, PARTIALLY_DELIVERED, DELIVERED, CANCELLED |
| `Deliveries.status` | ANNOUNCED, INSPECTED |
| `Invoices.status` | RECEIVED, MATCHED, TO_PAY, DISPUTED, PARTIALLY_PAID, PAID, CANCELLED |
| `Payments.method` | CASH, CHEQUE, BANK_TRANSFER |
| `Stock_Requests.status` | PENDING, PARTIALLY_ISSUED, ISSUED, CANCELLED |
| `Physical_Inventories.status` | IN_PROGRESS, CLOSED, CANCELLED |
| `Inventory_Count_Lines.discrepancyType` | LOSS, DAMAGE, EXPIRY, SURPLUS, ERROR |
| `Stock_Movements.movementType` | INITIAL_ENTRY, RECEIPT, ISSUE, TRANSFER, RETURN, ADJUSTMENT |
| `Equipment_Assets.itemCondition` | NEW, GOOD, DAMAGED |
| `Equipment_Assets.status` | IN_SERVICE, UNDER_REPAIR, RETIRED |
| `Activities.status` | PLANNED, CANCELLED, DONE |
| `Transport_Routes.status` | PROPOSED, APPROVED, REJECTED, SUSPENDED |
| `Transport_Trips.status` | PLANNED, STARTED, COMPLETED, CANCELLED |
| `Incidents.severity` | LOW, MEDIUM, HIGH |
| `Incidents.status` | REPORTED, REVIEWED |

---

## 5) Use Cases حسب الدور [M]

| Role | Use Cases |
|---|---|
| Administrative_Staff | Manage student records · Generate administrative lists («extend») |
| School_Principal | Manage classes, teachers and staff · Plan school activities and resources · Consult enrolment and budget reports · Approve or reject purchase requests · Select supplier and validate purchase order («include» Compare supplier quotations) · Review and validate invoices · Monitor payments · Approve transport routes and schedules · Review transport incidents · Authorize major repairs and equipment replacements |
| Inventory_Manager | Register consumable supplies and equipment · Record stock movements · Perform periodic physical inventory · Consult low-stock alerts · Create purchase request («extend» alerts) · Send request for quotation · Receive and inspect delivered goods · Match delivery note with invoice |
| External_Supplier | Consult requests for quotation · Submit price quotation («include» consult) · Consult validated purchase orders · Confirm delivery · Submit invoice |
| Transport_Driver | Consult assigned routes and schedules · Consult transported students list · Consult assigned vehicle details · Record trip execution and delays · Report transport incident («extend») · Submit vehicle maintenance request · Record routine maintenance |

---

## 6) دورة العمل الرئيسية

`Low stock` → `Purchase Request` → `موافقة المدير` → `RFQ` → `Quotations` → `مقارنة واختيار` → `Purchase Order` → `Delivery` → `فحص واستلام` → `Invoice` → `مطابقة ثلاثية` → `مصادقة` → `Payment`

---

## 7) Business Rules

### التلاميذ والأقسام
- **BR-01** [M] عند التسجيل: التحقق من الحقول الإلزامية وعدم التكرار، ثم توليد `studentNumber`.
- **BR-02** [M][D] تغيير القسم يُحفظ في السجل بتاريخ البداية والنهاية.
- **BR-03** [M] لا يتجاوز عدد التلاميذ سعة القسم (`isFull()`).
- **BR-04** [P] **لا يُحذف تلميذ مرتبط بالنقل** (RESTRICT). يُلغى الترخيص أولاً، ثم `status=INACTIVE`.

### المخزون
- **BR-05** [D] الرصيد **يُحسب من `Stock_Movements`** حسب المنتج والموقع والدفعة. لا يوجد حقل رصيد مخزَّن (انظر `v_stock_balance`).
- **BR-06** [M] قبل الإخراج: التحقق من الكمية المتوفرة وصلاحية الدفعة.
- **BR-07** [M] بعد كل حركة: فحص الحد الأدنى وإنشاء تنبيه عند الحاجة.
- **BR-08** [M] أثناء الجرد تُجمَّد الحركات ضمن نطاقه، وعند الإغلاق تُطبَّق التسويات ويُرفع التجميد.
- **BR-09** [M] لا يُغلق الجرد قبل التحقق من كل العدّ، والفروقات تحتاج تبريراً.
- **BR-10** [M] الاستلام: المقبول يدخل المخزون، القابل للتلف تُنشأ له دفعة (Batch)، وغير المطابق يُنقل إلى موقع معزول ويُبلَّغ عنه.
- **BR-11** [D] `Issued_To_*` و`Returned_By_*` بقيد XOR: طرف واحد بالضبط حسب نوع الحركة.

### المشتريات والمالية
- **BR-12** [M] التبرير إلزامي في طلب الشراء.
- **BR-13** [M] الموافقة تتطلب تأكيداً، ويُحسب بعدها المبلغ كالتزام على الميزانية.
- **BR-14** [D] تجاوز الميزانية **تحذير** للمدير، لا رفض آلي.
- **BR-15** [M] لا يُنشأ RFQ إلا من طلب `Approved`، ومهلة الرد في المستقبل.
- **BR-16** [D] يُسجَّل قرار اختيار المورّد (العرض، التاريخ، صاحب القرار، السبب).
- **BR-17** [M] لا يُقبل رقم فاتورة مكرر.
- **BR-18** [M] مطابقة ثلاثية: طلبية ↔ تسليم مقبول ↔ فاتورة. تُسجَّل الفروقات ويُبلَّغ المورّد.
- **BR-19** [M] الدفعة: `amount <= balance`، ثم تحديث حالة الدفع.
- **BR-20** [D] كل نفقة أو التزام يُحتسب مرة واحدة فقط.

### النقل
- **BR-21** [M] المصادقة على المسار تتطلب فحص **سعة المركبة وصلاحية وثائقها**.
- **BR-22** [M] السائق لا يرى إلا المسارات المسندة إليه وتلاميذها (وإلا `accessDenied`).
- **BR-23** [M] هاتف الولي يظهر عند الطلب فقط (حالة طارئة).
- **BR-24** [M] العداد الجديد لا يقل عن القيمة السابقة.
- **BR-25** [M] عند وجود طلب صيانة مفتوح مماثل يظهر تحذير ولا يُكرَّر.
- **BR-26** [M] الحادث يُشعِر المدير، ويمكن أن يقترح تعديل المسار.
- **BR-27** [D] ترخيص مسار واحد لكل تلميذ في السنة (فرضية مؤقتة).

### واجهة المستخدم
- **BR-28** [M] العمليات الحساسة (موافقة، مصادقة، دفع، إرسال) تتطلب تأكيداً.

---

## 8) قواعد يطبقها التطبيق (لا تضمنها قيود الجداول)

تُنفَّذ داخل Transaction في الـ backend:

1. لا رصيد مخزون سالب، والمادة `PERISHABLE` تتطلب `batchId` في كل حركة.
2. لا يتجاوز عدد التلاميذ سعة القسم أو المركبة.
3. لا تتداخل فترات `Student_Class_History`.
4. العرض المختار يتبع طلب الشراء نفسه، ولا يُنشأ `Purchase_Order` إلا منه.
5. سطر الطلبية من العرض نفسه، وسطرا التسليم والفاتورة من الطلبية نفسها.
6. الكمية المقبولة لا تتجاوز المطلوبة، ومجموع الدفعات لا يتجاوز مبلغ الفاتورة.
7. لا يُصادق على مسار بوثائق مركبة منتهية.
8. لا حركة على موقع فيه جرد `IN_PROGRESS`، ومخزون مواقع `isQuarantine` لا يُعد متاحاً.
9. الملتزم من الميزانية يُحسب من الطلبات الموافق عليها دون احتساب مزدوج مع الصيانة.
10. المعدات (`ASSET`) تُتبع في `Equipment_Assets`، لا في `Stock_Movements`.
11. تعديل الأسطر أو حذفها مسموح في حالة `DRAFT` فقط.

## 9) قرارات اعتمدتها (غيّرها إن أردت)

- **الميزانية:** تحذير فقط [D].
- **الأستاذ والقسم:** لا ربط بينهما [D].
- **الحسابات:** جدول `Users` مع `role` و`passwordHash`، لأنك ذكرت `Users` في طلبك [P].
- **السائق والأستاذ:** ليسا جدولين منفصلين، بل `Staff_Members.staffRole` [P].
- **`RETURN`:** إرجاع داخلي فقط. الإرجاع إلى المورّد غير مغطى [P].
- **نوع المادة:** حقل واحد `trackingType` بدل `isPerishable` و`isAsset` [P].
