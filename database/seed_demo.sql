-- =====================================================================
-- SMIS - Demo seed data
-- database/seed_demo.sql
--
-- PREREQUISITE: import school_mis_schema_complete.sql first (it creates
-- the database, all tables, views and the reference data for
-- Departments / Expense_Categories / Document_Types / Stock_Locations /
-- Academic_Years with deterministic ids 1..n).
--
-- This file then adds users, staff, students, catalogue, stock,
-- transport, procurement and reporting demo records.
--
-- Demo sign-in password for EVERY account below:  SmisDemo#2026
--   principal@school.demo / inventory@school.demo / admin@school.demo
--   driver@school.demo    / supplier@school.demo  / sysadmin@school.demo
-- =====================================================================
USE school_mis;
SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;
SET FOREIGN_KEY_CHECKS = 0;

-- Clean previous demo rows (idempotent re-import).
TRUNCATE TABLE Audit_Log;
TRUNCATE TABLE Notifications;
TRUNCATE TABLE Asset_Movements;
TRUNCATE TABLE Stock_Movements;
TRUNCATE TABLE Inventory_Count_Lines;
TRUNCATE TABLE Physical_Inventories;
TRUNCATE TABLE Stock_Request_Items;
TRUNCATE TABLE Stock_Requests;
TRUNCATE TABLE Procurement_Documents;
TRUNCATE TABLE Payments;
TRUNCATE TABLE Invoice_Items;
TRUNCATE TABLE Invoices;
TRUNCATE TABLE Delivery_Items;
TRUNCATE TABLE Deliveries;
TRUNCATE TABLE Purchase_Order_Lines;
TRUNCATE TABLE Purchase_Orders;
TRUNCATE TABLE Supplier_Selections;
TRUNCATE TABLE Quotation_Lines;
TRUNCATE TABLE Quotation_History;
TRUNCATE TABLE Quotations;
TRUNCATE TABLE RFQ_Suppliers;
TRUNCATE TABLE RFQ_Lines;
TRUNCATE TABLE RFQs;
TRUNCATE TABLE Purchase_Request_Items;
TRUNCATE TABLE Purchase_Requests;
TRUNCATE TABLE Vehicle_Expenses;
TRUNCATE TABLE Vehicle_Maintenances;
TRUNCATE TABLE Equipment_Assets;
TRUNCATE TABLE Resource_Reservations;
TRUNCATE TABLE Activity_Classes;
TRUNCATE TABLE Activities;
TRUNCATE TABLE Incidents;
TRUNCATE TABLE Trip_Stops;
TRUNCATE TABLE Transport_Trips;
TRUNCATE TABLE Transport_Authorizations;
TRUNCATE TABLE Route_Changes;
TRUNCATE TABLE Route_Stops;
TRUNCATE TABLE Transport_Routes;
TRUNCATE TABLE Vehicle_Documents;
TRUNCATE TABLE Vehicles;
TRUNCATE TABLE Academic_Year_Snapshots;
TRUNCATE TABLE Budgets;
TRUNCATE TABLE Items;
TRUNCATE TABLE Suppliers;
TRUNCATE TABLE Student_Class_History;
TRUNCATE TABLE Students;
TRUNCATE TABLE School_Classes;
TRUNCATE TABLE Staff_Members;
TRUNCATE TABLE User_Sessions;
TRUNCATE TABLE Password_Reset_Tokens;
TRUNCATE TABLE Users;

SET FOREIGN_KEY_CHECKS = 1;

-- ===================== Users =========================================
-- Password hash below is bcrypt for "SmisDemo#2026".
SET @pwd = '$2y$10$pgllUDOR3XTfIxgtIM78XOxHjnPlcSrrNa.c6ElImjGxa/VyVJTgu';

INSERT INTO Users (id, fullName, email, passwordHash, role, isActive, lastLoginAt) VALUES
 (1, 'Dr. Sarah Mitchell', 'principal@school.demo', @pwd, 'PRINCIPAL', TRUE, NULL),
 (2, 'James Okafor',       'inventory@school.demo', @pwd, 'INVENTORY', TRUE, NULL),
 (3, 'Marie Dubois',       'admin@school.demo',     @pwd, 'ADMIN',     TRUE, NULL),
 (4, 'Ahmed Benali',       'driver@school.demo',    @pwd, 'DRIVER',    TRUE, NULL),
 (5, 'Global Supplies Ltd','supplier@school.demo',  @pwd, 'SUPPLIER',  TRUE, NULL),
 (6, 'System Administrator','sysadmin@school.demo', @pwd, 'SYSADMIN',  TRUE, NULL);

-- ===================== Staff_Members =================================
-- Departments: 1 Administration, 2 Admissions & Records, 3 Inventory & Logistics,
--              4 Academic, 5 Science, 6 Arts, 7 IT
INSERT INTO Staff_Members (id, userId, departmentId, firstName, lastName, email, phone, staffRole, jobTitle, subject, isActive) VALUES
 (1, 1, 1, 'Sarah',  'Mitchell', 'principal@school.demo', '+1 555-2001', 'PRINCIPAL',         'Principal',            NULL,          TRUE),
 (2, 2, 3, 'James',  'Okafor',   'inventory@school.demo', '+1 555-2002', 'INVENTORY_MANAGER', 'Store Officer',        NULL,          TRUE),
 (3, 3, 2, 'Marie',  'Dubois',   'admin@school.demo',     '+1 555-2003', 'ADMINISTRATIVE',    'Registrar',            NULL,          TRUE),
 (4, 4, 3, 'Ahmed',  'Benali',   'driver@school.demo',    '+1 555-2004', 'DRIVER',            'School Bus Driver',    NULL,          TRUE),
 (5, NULL, 4, 'Grace', 'Anderson','anderson@school.demo', '+1 555-2005', 'TEACHER',           'Class Teacher',        'Mathematics', TRUE),
 (6, NULL, 5, 'Paul',  'Thompson','thompson@school.demo', '+1 555-2006', 'TEACHER',           'Class Teacher',        'Science',     TRUE),
 (7, NULL, 6, 'Emily', 'Clark',   'clark@school.demo',    '+1 555-2007', 'TEACHER',           'Class Teacher',        'English',     TRUE);

-- ===================== School_Classes (current year 3 = 2026-2027) ====
INSERT INTO School_Classes (id, academicYearId, level, name, capacity, room, scheduleSlot, teacherId, isActive) VALUES
 (1, 3, 'Grade 6', 'Grade 6A', 25, '101', 'Mon/Wed 08:00', 5, TRUE),
 (2, 3, 'Grade 6', 'Grade 6B', 25, '102', 'Tue/Thu 08:00', 6, TRUE),
 (3, 3, 'Grade 7', 'Grade 7A', 28, '201', 'Mon/Wed 10:00', 7, TRUE);

-- ===================== Students + class history ======================
INSERT INTO Students (id, studentNumber, firstName, lastName, gender, dateOfBirth, address, guardianName, guardianPhone, status) VALUES
 (1, 'STU001', 'Emma',    'Johnson',  'F', '2012-03-15', '12 Oak Street',  'Mark Johnson',    '+1 555-0101', 'ACTIVE'),
 (2, 'STU002', 'Liam',    'Brown',    'M', '2011-07-22', '45 Maple Ave',   'Sarah Brown',     '+1 555-0102', 'ACTIVE'),
 (3, 'STU003', 'Sophia',  'Davis',    'F', '2012-01-10', '78 Pine Road',   'Robert Davis',    '+1 555-0103', 'ACTIVE'),
 (4, 'STU004', 'Noah',    'Wilson',   'M', '2011-11-30', '90 Elm Street',  'Linda Wilson',    '+1 555-0104', 'ACTIVE'),
 (5, 'STU005', 'Olivia',  'Martinez', 'F', '2012-05-18', '23 Cedar Lane',  'Carlos Martinez', '+1 555-0105', 'ACTIVE');

INSERT INTO Student_Class_History (studentId, classId, startDate, endDate, reason, changedById) VALUES
 (1, 1, '2026-09-01', NULL, 'Initial enrolment', 3),
 (2, 1, '2026-09-01', NULL, 'Initial enrolment', 3),
 (3, 2, '2026-09-01', NULL, 'Initial enrolment', 3),
 (4, 2, '2026-09-01', NULL, 'Initial enrolment', 3),
 (5, 3, '2026-09-01', NULL, 'Initial enrolment', 3);

-- ===================== Suppliers =====================================
-- Expense_Categories: 1 Office Supplies, 2 Laboratory, 3 Art Supplies,
--                     4 IT Equipment, 5 Transport & Maintenance
INSERT INTO Suppliers (id, userId, name, contactName, email, phone, address, categoryId, rating, isActive) VALUES
 (1, 5,  'Global Supplies Ltd',   'John Smith',    'john@globalsupplies.com', '+1 555-1001', '100 Industrial Park', 1, 4.5, TRUE),
 (2, NULL,'LabTech Solutions',    'Dr. Emily Chen','emily@labtech.com',       '+1 555-1002', '200 Science Blvd',    2, 4.8, TRUE),
 (3, NULL,'Creative Arts Co.',    'Maria Garcia',  'maria@creativearts.com',  '+1 555-1003', '300 Art Street',      3, 4.2, TRUE),
 (4, NULL,'TechWorld Electronics','David Kim',     'david@techworld.com',     '+1 555-1004', '400 Tech Avenue',     4, 4.6, TRUE);

-- ===================== Items & batches ===============================
-- Stock_Locations: 1 Main Store, 2 Quarantine / Segregated
INSERT INTO Items (id, code, name, description, categoryId, unit, trackingType, countryOfOrigin, purchasePrice, minimumQuantity, preferredSupplierId, defaultLocationId, departmentId, storageConditions, isActive) VALUES
 (1, 'CON-001', 'A4 Paper Ream',             'Standard 80gsm A4 paper ream.',            1, 'Ream',  'CONSUMABLE', 'France',  4.50,  50, 1, 1, 1, NULL, TRUE),
 (2, 'CON-002', 'Whiteboard Markers',        'Pack of 4 assorted colours.',              1, 'Box',   'CONSUMABLE', 'Germany', 12.00, 20, 1, 1, 4, NULL, TRUE),
 (3, 'PER-001', 'Lab Chemicals - Reagent A', 'Analytical reagent for science labs.',     2, 'Bottle','PERISHABLE', 'USA',     45.00, 10, 2, 1, 5, 'Cool, dry place', TRUE),
 (4, 'PER-002', 'Art Paint Set',             'Acrylic paint set for art classes.',       3, 'Set',   'PERISHABLE', 'Italy',   22.00, 15, 3, 1, 6, 'Room temperature', TRUE),
 (5, 'DUR-001', 'Dell Laptop',               'Staff laptop, 15 inch.',                   4, 'Unit',  'DURABLE',    'China',   850.00, 0, 4, 1, 7, NULL, TRUE),
 (6, 'DUR-002', 'Projector Epson',           'Classroom projector.',                     4, 'Unit',  'DURABLE',    'Japan',   450.00, 0, 4, 1, 4, NULL, TRUE);

INSERT INTO Batches (id, itemId, batchNumber, expiryDate) VALUES
 (1, 3, 'BATCH-2025-001', '2026-06-30'),
 (2, 4, 'BATCH-2025-002', '2026-01-05');

-- ===================== Equipment assets (durables) ===================
INSERT INTO Equipment_Assets (id, itemId, inventoryNumber, locationId, departmentId, purchasePrice, itemCondition, status) VALUES
 (1, 5, 'INV-2024-001', 1, 7, 850.00, 'GOOD', 'IN_SERVICE'),
 (2, 6, 'INV-2024-002', 1, 4, 450.00, 'FAIR', 'IN_SERVICE');

-- ===================== Stock movements ===============================
INSERT INTO Stock_Movements (itemId, batchId, movementType, fromLocationId, toLocationId, quantity, movementDate, reason, recordedById) VALUES
 (1, NULL, 'INITIAL_ENTRY', NULL, 1, 150, '2026-09-01 08:00:00', 'Opening balance', 2),
 (2, NULL, 'INITIAL_ENTRY', NULL, 1,  30, '2026-09-01 08:00:00', 'Opening balance', 2),
 (3, 1,    'INITIAL_ENTRY', NULL, 1,  15, '2026-09-01 08:05:00', 'Opening balance', 2),
 (4, 2,    'INITIAL_ENTRY', NULL, 1,   8, '2026-09-01 08:05:00', 'Opening balance', 2);

INSERT INTO Stock_Movements (itemId, movementType, fromLocationId, toLocationId, quantity, movementDate, reason, recordedById, issuedToDeptId) VALUES
 (1, 'ISSUE', 1, NULL, 20, '2026-11-05 09:30:00', 'Issued to Admin Office', 2, 1),
 (3, 'ISSUE', 1, NULL,  5, '2026-11-10 10:15:00', 'Science lab experiment', 2, 5);

-- ===================== Vehicles & documents ==========================
-- Document_Types: 1 Insurance, 2 Inspection, 3 Registration
INSERT INTO Vehicles (id, registrationNumber, capacity, mileage, vehicleCondition, status) VALUES
 (1, 'SCH-001', 30, 45000, 'GOOD', 'ACTIVE'),
 (2, 'SCH-002', 25, 62000, 'FAIR', 'ACTIVE');

INSERT INTO Vehicle_Documents (vehicleId, typeId, issueDate, expiryDate, filePath) VALUES
 (1, 1, '2024-07-01', '2027-06-30', 'docs/sch-001-insurance.pdf'),
 (1, 2, '2024-12-29', '2026-12-28', 'docs/sch-001-inspection.pdf'),
 (1, 3, '2024-06-16', '2027-06-15', 'docs/sch-001-registration.pdf'),
 (2, 1, '2024-12-01', '2025-11-30', 'docs/sch-002-insurance.pdf'),
 (2, 2, '2024-12-21', '2026-12-20', 'docs/sch-002-inspection.pdf'),
 (2, 3, '2024-03-01', '2027-02-28', 'docs/sch-002-registration.pdf');

-- ===================== Transport routes & stops ======================
INSERT INTO Transport_Routes (id, academicYearId, name, vehicleId, driverId, serviceDays, status, isSuspended, suspendReason, approvedById, approvalDate) VALUES
 (1, 3, 'North Route - Morning',   1, 4, 'Monday-Friday', 'APPROVED',         FALSE, NULL, 1, '2026-09-01'),
 (2, 3, 'South Route - Afternoon', 2, 4, 'Monday-Friday', 'PENDING_APPROVAL', TRUE,  'Assigned vehicle SCH-002 insurance expired & inspection due.', NULL, NULL);

INSERT INTO Route_Stops (id, routeId, stopOrder, stopName, scheduledTime, isActive) VALUES
 (1, 1, 1, 'Oak Street',  '07:00:00', TRUE),
 (2, 1, 2, 'Pine Road',   '07:15:00', TRUE),
 (3, 1, 3, 'Elm Street',  '07:30:00', TRUE),
 (4, 2, 1, 'Maple Ave',   '15:30:00', TRUE),
 (5, 2, 2, 'Cedar Lane',  '15:45:00', TRUE);

-- A pending change: acknowledgedAt IS NULL => driver must acknowledge.
INSERT INTO Route_Changes (routeId, changeDate, description, changedById, approvedById, acknowledgedById, acknowledgedAt) VALUES
 (1, '2026-12-08', 'Stop times adjusted by +5 min due to morning school zone schedule.', 1, 1, NULL, NULL);

-- ===================== Transport authorizations ======================
INSERT INTO Transport_Authorizations (studentId, academicYearId, routeId, stopId, requestedStopName, status) VALUES
 (1, 3, 1, 1, NULL, 'ACTIVE'),
 (3, 3, 1, 2, NULL, 'ACTIVE'),
 (4, 3, 1, 3, NULL, 'ACTIVE');

-- ===================== Trips & stops =================================
INSERT INTO Transport_Trips (id, routeId, vehicleId, driverId, tripDate, departureTime, arrivalTime, status, delayMinutes, delayReason) VALUES
 (1, 1, 1, 4, '2026-12-12', '2026-12-12 07:00:00', '2026-12-12 07:45:00', 'COMPLETED', 5, 'Traffic');

INSERT INTO Trip_Stops (tripId, routeStopId, stopOrder, stopName, scheduledTime, actualTime, status) VALUES
 (1, 1, 1, 'Oak Street', '07:00:00', '07:02:00', 'ARRIVED'),
 (1, 2, 2, 'Pine Road',  '07:15:00', '07:18:00', 'ARRIVED'),
 (1, 3, 3, 'Elm Street', '07:30:00', '07:35:00', 'ARRIVED');

-- ===================== Incidents =====================================
INSERT INTO Incidents (tripId, reportedById, type, severity, description, location, routeModProposal, occurredAt, status) VALUES
 (1, 4, 'ROAD_PROBLEM', 'MEDIUM', 'Road construction on Pine Road', 'Pine Road intersection', NULL, '2026-12-10 07:20:00', 'PENDING_REVIEW');

-- ===================== Activities & reservations =====================
INSERT INTO Activities (id, academicYearId, name, activityDate, description, attachmentNote, vehicleId, isStartOfYear, status, createdById) VALUES
 (1, 3, 'Annual Science Fair', '2026-05-15', 'Student science exhibitions and experiments.', 'Lab safety authorization #42', NULL, FALSE, 'PLANNED', 1);

INSERT INTO Activity_Classes (activityId, classId) VALUES
 (1, 1), (1, 2);

INSERT INTO Resource_Reservations (activityId, itemId, quantity, reservedQuantity) VALUES
 (1, 3, 3, 3);

-- ===================== Maintenance ===================================
INSERT INTO Vehicle_Maintenances (id, assetType, vehicleId, assetId, requestedById, expenseCategoryId, academicYearId, type, description, urgency, isImmobilized, status, requestDate, mileage, estimatedCost) VALUES
 (1, 'VEHICLE', 1, NULL, 4, 5, 3, 'ROUTINE', 'Brake pad inspection & oil change', 'MEDIUM', FALSE, 'PENDING_AUTHORIZATION', '2026-12-09', 45000, 350.00);

-- ===================== Budgets (current year 3) ======================
-- openingSpent represents spend recorded before go-live.
INSERT INTO Budgets (academicYearId, expenseCategoryId, allocatedAmount, openingSpent) VALUES
 (3, 1,  8000.00, 7400.00),
 (3, 2, 12000.00, 2800.00),
 (3, 3,  6000.00, 1200.00),
 (3, 4, 14000.00, 1100.00),
 (3, 5, 10000.00,    0.00);

-- ===================== Purchase requests & items =====================
INSERT INTO Purchase_Requests (id, reference, title, academicYearId, expenseCategoryId, requestedById, creationDate, justification, status, decidedById, decidedAt, decisionNote) VALUES
 (1, 'PR001', 'Office Supplies Restock',  3, 1, 2, '2026-11-15', 'Low stock levels',        'PENDING',   NULL, NULL, NULL),
 (2, 'PR002', 'Science Lab Reagents',     3, 2, 2, '2026-11-20', 'Upcoming experiments',     'APPROVED',  1, '2026-11-21 09:00:00', 'Approved'),
 (3, 'PR003', 'Art Supplies for Spring',  3, 3, 2, '2026-11-22', 'Spring semester art program','DRAFT',    NULL, NULL, NULL);

INSERT INTO Purchase_Request_Items (id, requestId, itemId, description, lineType, expenseCategoryId, quantity, approvedQuantity, estimatedUnitPrice) VALUES
 (1, 1, 1, NULL, 'GOODS', 1, 200, NULL, 4.50),
 (2, 2, 3, NULL, 'GOODS', 2,  20, 20,   45.00),
 (3, 3, 4, NULL, 'GOODS', 3,  30, NULL, 22.00);

-- ===================== RFQ / quotations ==============================
INSERT INTO RFQs (id, requestId, reference, title, issueDate, responseDeadline, status, inviteAll, createdById) VALUES
 (1, 2, 'RFQ-2025-001', 'RFQ - Science Lab Reagents', '2026-11-21', '2026-12-31', 'OPEN', FALSE, 2);

INSERT INTO RFQ_Lines (id, rfqId, requestItemId, requestedQuantity) VALUES
 (1, 1, 2, 20);

INSERT INTO RFQ_Suppliers (rfqId, supplierId, sentAt, readAt) VALUES
 (1, 2, '2026-11-21 10:00:00', '2026-11-22 08:00:00'),
 (1, 1, '2026-11-21 10:00:00', '2026-11-22 09:00:00');

INSERT INTO Quotations (id, rfqId, supplierId, status, versionNumber, receivedDate, validUntil, deliveryDays, paymentTerms, warranty, countryOfOrigin, shelfLife, complianceDocRef) VALUES
 (1, 1, 2, 'SUBMITTED', 1, '2026-11-25', '2026-12-31',  7, 'Net 30', '1 year',   'USA',    '18 months', 'COA-2026.pdf'),
 (2, 1, 1, 'SUBMITTED', 1, '2026-11-26', '2027-01-01', 14, 'Net 15', '6 months', 'France', '12 months', NULL);

INSERT INTO Quotation_Lines (id, quotationId, rfqLineId, offeredQuantity, unitPrice, taxRate, countryOfOrigin) VALUES
 (1, 1, 1, 20, 43.00, 20, 'USA'),
 (2, 2, 1, 20, 41.00, 20, 'France');

INSERT INTO Supplier_Selections (requestId, quotationId, decidedById, decisionDate, isException, reason) VALUES
 (2, 1, 1, '2026-11-28', FALSE, 'Best combination of price and delivery time');

-- ===================== Purchase orders ===============================
INSERT INTO Purchase_Orders (id, number, quotationId, supplierId, academicYearId, expenseCategoryId, orderDate, deliveryDeadline, expectedDeliveryDate, status, createdById) VALUES
 (1, 'PO-2025-001', 1, 2, 3, 2, '2026-11-28', '2026-12-20', '2026-12-20', 'PENDING_ACK', 2);

INSERT INTO Purchase_Order_Lines (id, orderId, quotationLineId, quantity, unitPrice, taxRate) VALUES
 (1, 1, 1, 20, 43.00, 20);

-- ===================== Deliveries ====================================
INSERT INTO Deliveries (id, orderId, deliveryNoteNumber, deliveryDate, status, isPartial, receivedById, inspectedAt) VALUES
 (1, 1, 'DN-2025-001', '2026-12-08', 'PENDING_INSPECTION', FALSE, NULL, NULL);

INSERT INTO Delivery_Items (id, deliveryId, orderLineId, deliveredQty, acceptedQty, rejectedQty, rejectionReason, batchNumber, expiryDate) VALUES
 (1, 1, 1, 20, NULL, NULL, NULL, 'BATCH-2025-003', '2026-08-30');

-- ===================== Invoices & payments ===========================
INSERT INTO Invoices (id, orderId, supplierId, invoiceNumber, invoiceDate, dueDate, totalAmount, status, filePath) VALUES
 (1, 1, 2, 'INV-SUP-2025-001', '2026-12-09', '2027-01-09', 1032.00, 'TO_MATCH', 'invoice_001.pdf');

INSERT INTO Invoice_Items (invoiceId, orderLineId, quantity, unitPrice, taxRate) VALUES
 (1, 1, 20, 43.00, 20);

-- ===================== Academic year snapshots (history) =============
INSERT INTO Academic_Year_Snapshots (academicYearId, enrolment, consumptionUnits, expenditure) VALUES
 (1, 112, 420, 29400.00),
 (2, 128, 485, 34200.00);

-- ===================== Notifications =================================
INSERT INTO Notifications (userId, message, type, entityType, entityId, isRead, created_at) VALUES
 (1, 'New purchase request PR001 requires your approval', 'WARNING', 'PurchaseRequest', 1, FALSE, '2026-11-15 10:00:00'),
 (2, 'Low stock alert: Art Paint Set (8 remaining)',      'WARNING', 'Item',            4, FALSE, '2026-11-14 09:00:00'),
 (4, 'Route RT001 schedule updated - acknowledgement required before trip', 'INFO', 'TransportRoute', 1, FALSE, '2026-12-08 08:00:00');

-- ===================== Audit log =====================================
INSERT INTO Audit_Log (userId, actorLabel, action, entity, entityId, details, created_at) VALUES
 (2, 'James Okafor',       'CREATE',  'PurchaseRequest', '1', 'Created purchase request for office supplies', '2026-11-15 10:00:00'),
 (1, 'Dr. Sarah Mitchell', 'APPROVE', 'PurchaseRequest', '2', 'Approved science lab reagents request',         '2026-11-21 09:00:00');

-- Done.
