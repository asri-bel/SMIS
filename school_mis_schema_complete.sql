-- =====================================================================
-- SMIS - School Management Information System
-- MySQL 8.0.16+ / MariaDB 10.5+  |  InnoDB  |  utf8mb4
-- Run on a FRESH database. To rebuild a dev copy, uncomment the next line.
-- DROP DATABASE IF EXISTS school_mis;   -- destroys all data
-- =====================================================================
CREATE DATABASE IF NOT EXISTS school_mis CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE school_mis;
SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Status convention: UI value = lower-case of the DB ENUM value.
-- ON UPDATE CASCADE is omitted on FK columns used by a CHECK or a generated
-- column, because MySQL rejects that combination.

-- ===================== 1. Accounts & administration ==================
CREATE TABLE Departments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  fullName VARCHAR(150) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  passwordHash VARCHAR(255) NOT NULL,
  role ENUM('PRINCIPAL','INVENTORY','ADMIN','DRIVER','SUPPLIER','SYSADMIN') NOT NULL,
  isActive BOOLEAN NOT NULL DEFAULT TRUE,
  failedLoginAttempts INT NOT NULL DEFAULT 0,
  lockedUntil DATETIME,
  lastLoginAt DATETIME,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CHECK (failedLoginAttempts >= 0),
  INDEX idx_users_role (role, isActive)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Password_Reset_Tokens (
  id INT AUTO_INCREMENT PRIMARY KEY,
  userId INT NOT NULL,
  tokenHash CHAR(64) NOT NULL UNIQUE,
  expiresAt DATETIME NOT NULL,
  usedAt DATETIME,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (userId) REFERENCES Users(id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- "Keep me signed in"
CREATE TABLE User_Sessions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  userId INT NOT NULL,
  tokenHash CHAR(64) NOT NULL UNIQUE,
  rememberMe BOOLEAN NOT NULL DEFAULT FALSE,
  expiresAt DATETIME NOT NULL,
  revokedAt DATETIME,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_sessions_expiry (expiresAt),
  FOREIGN KEY (userId) REFERENCES Users(id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Staff_Members (
  id INT AUTO_INCREMENT PRIMARY KEY,
  userId INT UNIQUE,
  departmentId INT,
  firstName VARCHAR(80) NOT NULL,
  lastName VARCHAR(80) NOT NULL,
  email VARCHAR(150) UNIQUE,
  phone VARCHAR(20),
  staffRole ENUM('TEACHER','ADMINISTRATIVE','PRINCIPAL','INVENTORY_MANAGER','DRIVER','OTHER') NOT NULL,
  jobTitle VARCHAR(100),
  subject VARCHAR(100),
  isActive BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_staff_role (staffRole, isActive),
  INDEX idx_staff_name (lastName, firstName),
  FOREIGN KEY (userId) REFERENCES Users(id) ON UPDATE CASCADE,
  FOREIGN KEY (departmentId) REFERENCES Departments(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Academic_Years (
  id INT AUTO_INCREMENT PRIMARY KEY,
  label VARCHAR(20) NOT NULL UNIQUE,
  startDate DATE NOT NULL,
  endDate DATE NOT NULL,
  isCurrent BOOLEAN NOT NULL DEFAULT FALSE,
  currentFlag TINYINT AS (IF(isCurrent, 1, NULL)) VIRTUAL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_one_current_year (currentFlag),
  CHECK (endDate > startDate)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Historical figures for years that have no transactions in this system
CREATE TABLE Academic_Year_Snapshots (
  academicYearId INT PRIMARY KEY,
  enrolment INT NOT NULL DEFAULT 0,
  consumptionUnits INT NOT NULL DEFAULT 0,
  expenditure DECIMAL(14,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CHECK (enrolment >= 0 AND consumptionUnits >= 0 AND expenditure >= 0),
  FOREIGN KEY (academicYearId) REFERENCES Academic_Years(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE School_Classes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  academicYearId INT NOT NULL,
  level VARCHAR(30) NOT NULL,
  name VARCHAR(30) NOT NULL,
  capacity INT NOT NULL,
  room VARCHAR(30),
  scheduleSlot VARCHAR(30),
  teacherId INT,
  isActive BOOLEAN NOT NULL DEFAULT TRUE,
  -- a teacher cannot hold two active classes in the same slot
  activeTeacherId INT AS (IF(isActive, teacherId, NULL)) VIRTUAL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE (academicYearId, level, name),
  UNIQUE KEY uq_teacher_slot (academicYearId, activeTeacherId, scheduleSlot),
  CHECK (capacity > 0),
  FOREIGN KEY (academicYearId) REFERENCES Academic_Years(id) ON UPDATE CASCADE,
  FOREIGN KEY (teacherId) REFERENCES Staff_Members(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Students (
  id INT AUTO_INCREMENT PRIMARY KEY,
  studentNumber VARCHAR(30) NOT NULL UNIQUE,
  firstName VARCHAR(80) NOT NULL,
  lastName VARCHAR(80) NOT NULL,
  gender ENUM('F','M'),
  dateOfBirth DATE,
  address VARCHAR(255),
  guardianName VARCHAR(150),
  guardianPhone VARCHAR(20) NOT NULL,
  status ENUM('ACTIVE','INACTIVE') NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_students_name (lastName, firstName, dateOfBirth),
  INDEX idx_students_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Student_Class_History (
  id INT AUTO_INCREMENT PRIMARY KEY,
  studentId INT NOT NULL,
  classId INT NOT NULL,
  startDate DATE NOT NULL,
  endDate DATE,
  reason VARCHAR(255),
  changedById INT,
  -- only one open assignment per student
  openStudentId INT AS (IF(endDate IS NULL, studentId, NULL)) VIRTUAL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_open_assignment (openStudentId),
  INDEX idx_sch_student (studentId, startDate),
  CHECK (endDate IS NULL OR endDate >= startDate),
  FOREIGN KEY (studentId) REFERENCES Students(id),
  FOREIGN KEY (classId) REFERENCES School_Classes(id) ON UPDATE CASCADE,
  FOREIGN KEY (changedById) REFERENCES Users(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ===================== 2. Budget, suppliers, catalogue ===============
-- Also serves as the item / supplier category list
CREATE TABLE Expense_Categories (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Budgets (
  id INT AUTO_INCREMENT PRIMARY KEY,
  academicYearId INT NOT NULL,
  expenseCategoryId INT NOT NULL,
  allocatedAmount DECIMAL(14,2) NOT NULL,
  openingSpent DECIMAL(14,2) NOT NULL DEFAULT 0,  -- spent before go-live
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE (academicYearId, expenseCategoryId),
  CHECK (allocatedAmount >= 0 AND openingSpent >= 0),
  FOREIGN KEY (academicYearId) REFERENCES Academic_Years(id) ON UPDATE CASCADE,
  FOREIGN KEY (expenseCategoryId) REFERENCES Expense_Categories(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Suppliers (
  id INT AUTO_INCREMENT PRIMARY KEY,
  userId INT UNIQUE,
  name VARCHAR(150) NOT NULL,
  contactName VARCHAR(150),
  email VARCHAR(150) NOT NULL UNIQUE,
  phone VARCHAR(20),
  address VARCHAR(255),
  categoryId INT,
  rating DECIMAL(2,1),
  isActive BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_suppliers_name (name),
  CHECK (rating IS NULL OR (rating >= 0 AND rating <= 5)),
  FOREIGN KEY (userId) REFERENCES Users(id) ON UPDATE CASCADE,
  FOREIGN KEY (categoryId) REFERENCES Expense_Categories(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Stock_Locations (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  isQuarantine BOOLEAN NOT NULL DEFAULT FALSE,
  isActive BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(30) NOT NULL UNIQUE,
  name VARCHAR(150) NOT NULL,
  description TEXT,
  categoryId INT NOT NULL,
  unit VARCHAR(20) NOT NULL,
  trackingType ENUM('CONSUMABLE','PERISHABLE','DURABLE') NOT NULL,
  countryOfOrigin VARCHAR(80),
  purchasePrice DECIMAL(14,2) NOT NULL DEFAULT 0,
  minimumQuantity INT NOT NULL DEFAULT 0,
  preferredSupplierId INT,
  defaultLocationId INT,
  departmentId INT,
  storageConditions VARCHAR(150),
  isActive BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_items_name (name),
  INDEX idx_items_type (trackingType, isActive),
  CHECK (minimumQuantity >= 0 AND purchasePrice >= 0),
  FOREIGN KEY (categoryId) REFERENCES Expense_Categories(id) ON UPDATE CASCADE,
  FOREIGN KEY (preferredSupplierId) REFERENCES Suppliers(id) ON UPDATE CASCADE,
  FOREIGN KEY (defaultLocationId) REFERENCES Stock_Locations(id) ON UPDATE CASCADE,
  FOREIGN KEY (departmentId) REFERENCES Departments(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Batches (
  id INT AUTO_INCREMENT PRIMARY KEY,
  itemId INT NOT NULL,
  batchNumber VARCHAR(50) NOT NULL,
  expiryDate DATE NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE (itemId, batchNumber),
  UNIQUE (id, itemId),
  INDEX idx_batches_expiry (expiryDate),
  FOREIGN KEY (itemId) REFERENCES Items(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ===================== 3. Vehicles & routes ==========================
CREATE TABLE Vehicles (
  id INT AUTO_INCREMENT PRIMARY KEY,
  registrationNumber VARCHAR(30) NOT NULL UNIQUE,
  capacity INT NOT NULL,
  mileage INT NOT NULL DEFAULT 0,
  vehicleCondition ENUM('GOOD','FAIR','POOR') NOT NULL DEFAULT 'GOOD',
  status ENUM('ACTIVE','IN_MAINTENANCE','RETIRED') NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CHECK (capacity > 0),
  CHECK (mileage >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Document_Types (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL UNIQUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Vehicle_Documents (
  id INT AUTO_INCREMENT PRIMARY KEY,
  vehicleId INT NOT NULL,
  typeId INT NOT NULL,
  issueDate DATE NOT NULL,
  expiryDate DATE NOT NULL,
  filePath VARCHAR(255),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE (vehicleId, typeId, issueDate),
  INDEX idx_vdoc_expiry (expiryDate),
  CHECK (expiryDate > issueDate),
  FOREIGN KEY (vehicleId) REFERENCES Vehicles(id) ON UPDATE CASCADE,
  FOREIGN KEY (typeId) REFERENCES Document_Types(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Transport_Routes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  academicYearId INT NOT NULL,
  name VARCHAR(100) NOT NULL,
  vehicleId INT NOT NULL,
  driverId INT NOT NULL,
  serviceDays VARCHAR(50) NOT NULL DEFAULT 'Monday-Friday',
  status ENUM('PENDING_APPROVAL','APPROVED','REJECTED') NOT NULL DEFAULT 'PENDING_APPROVAL',
  isSuspended BOOLEAN NOT NULL DEFAULT FALSE,
  suspendReason VARCHAR(255),
  approvedById INT,
  approvalDate DATE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE (academicYearId, name),
  UNIQUE (id, academicYearId),
  INDEX idx_routes_status (status, isSuspended),
  FOREIGN KEY (academicYearId) REFERENCES Academic_Years(id) ON UPDATE CASCADE,
  FOREIGN KEY (vehicleId) REFERENCES Vehicles(id) ON UPDATE CASCADE,
  FOREIGN KEY (driverId) REFERENCES Staff_Members(id) ON UPDATE CASCADE,
  FOREIGN KEY (approvedById) REFERENCES Staff_Members(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Route_Stops (
  id INT AUTO_INCREMENT PRIMARY KEY,
  routeId INT NOT NULL,
  stopOrder INT NOT NULL,
  stopName VARCHAR(150) NOT NULL,
  scheduledTime TIME NOT NULL,
  isActive BOOLEAN NOT NULL DEFAULT TRUE,  -- retire a stop instead of deleting it
  activeOrder INT AS (IF(isActive, stopOrder, NULL)) VIRTUAL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE (id, routeId),
  UNIQUE KEY uq_stop_order (routeId, activeOrder),
  CHECK (stopOrder > 0),
  FOREIGN KEY (routeId) REFERENCES Transport_Routes(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- A change with acknowledgedAt IS NULL = "modified, awaiting driver"
CREATE TABLE Route_Changes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  routeId INT NOT NULL,
  changeDate DATE NOT NULL,
  description TEXT NOT NULL,
  changedById INT,
  approvedById INT,
  acknowledgedById INT,
  acknowledgedAt DATETIME,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_changes_pending (routeId, acknowledgedAt),
  FOREIGN KEY (routeId) REFERENCES Transport_Routes(id) ON UPDATE CASCADE,
  FOREIGN KEY (changedById) REFERENCES Staff_Members(id) ON UPDATE CASCADE,
  FOREIGN KEY (approvedById) REFERENCES Staff_Members(id) ON UPDATE CASCADE,
  FOREIGN KEY (acknowledgedById) REFERENCES Staff_Members(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- routeId / stopId may stay NULL until the student is placed on a route
CREATE TABLE Transport_Authorizations (
  id INT AUTO_INCREMENT PRIMARY KEY,
  studentId INT NOT NULL,
  academicYearId INT NOT NULL,
  routeId INT,
  stopId INT,
  requestedStopName VARCHAR(150),
  status ENUM('ACTIVE','CANCELLED') NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE (studentId, academicYearId),
  FOREIGN KEY (studentId) REFERENCES Students(id) ON UPDATE CASCADE,
  FOREIGN KEY (academicYearId) REFERENCES Academic_Years(id) ON UPDATE CASCADE,
  -- the route belongs to the year, the stop belongs to the route
  FOREIGN KEY (routeId, academicYearId) REFERENCES Transport_Routes(id, academicYearId) ON UPDATE CASCADE,
  FOREIGN KEY (stopId, routeId) REFERENCES Route_Stops(id, routeId) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Transport_Trips (
  id INT AUTO_INCREMENT PRIMARY KEY,
  routeId INT NOT NULL,
  vehicleId INT NOT NULL,
  driverId INT NOT NULL,
  tripDate DATE NOT NULL,
  departureTime DATETIME,
  arrivalTime DATETIME,
  status ENUM('PLANNED','IN_PROGRESS','COMPLETED','CANCELLED') NOT NULL DEFAULT 'PLANNED',
  delayMinutes INT NOT NULL DEFAULT 0,
  delayReason VARCHAR(255),
  -- a route cannot have two trips running at once
  runningRouteId INT AS (IF(status = 'IN_PROGRESS', routeId, NULL)) VIRTUAL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_running_trip (runningRouteId),
  INDEX idx_trips_route_date (routeId, tripDate),
  INDEX idx_trips_date (tripDate, status),
  CHECK (arrivalTime IS NULL OR arrivalTime >= departureTime),
  CHECK (delayMinutes >= 0 AND (delayMinutes = 0 OR delayReason IS NOT NULL)),
  FOREIGN KEY (routeId) REFERENCES Transport_Routes(id),
  FOREIGN KEY (vehicleId) REFERENCES Vehicles(id) ON UPDATE CASCADE,
  FOREIGN KEY (driverId) REFERENCES Staff_Members(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Trip_Stops (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tripId INT NOT NULL,
  routeStopId INT,
  stopOrder INT NOT NULL,
  stopName VARCHAR(150) NOT NULL,   -- snapshot taken at trip start
  scheduledTime TIME NOT NULL,
  actualTime TIME,
  status ENUM('PENDING','ARRIVED','SKIPPED') NOT NULL DEFAULT 'PENDING',
  skipReason VARCHAR(255),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE (tripId, stopOrder),
  CHECK (status <> 'SKIPPED' OR skipReason IS NOT NULL),
  FOREIGN KEY (tripId) REFERENCES Transport_Trips(id) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (routeStopId) REFERENCES Route_Stops(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Incidents (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tripId INT,
  reportedById INT NOT NULL,
  type ENUM('TRAFFIC','MECHANICAL_BREAKDOWN','ROAD_PROBLEM','PASSENGER_INCIDENT','OTHER') NOT NULL,
  severity ENUM('LOW','MEDIUM','HIGH') NOT NULL,
  description TEXT NOT NULL,
  location VARCHAR(150),
  routeModProposal VARCHAR(255),
  occurredAt DATETIME NOT NULL,
  status ENUM('PENDING_REVIEW','RESOLVED') NOT NULL DEFAULT 'PENDING_REVIEW',
  reviewedById INT,
  reviewedAt DATETIME,
  decisionComment TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_incidents_status (status, severity),
  INDEX idx_incidents_date (occurredAt),
  FOREIGN KEY (tripId) REFERENCES Transport_Trips(id) ON UPDATE CASCADE,
  FOREIGN KEY (reportedById) REFERENCES Staff_Members(id) ON UPDATE CASCADE,
  FOREIGN KEY (reviewedById) REFERENCES Staff_Members(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ===================== 4. Activities =================================
CREATE TABLE Activities (
  id INT AUTO_INCREMENT PRIMARY KEY,
  academicYearId INT NOT NULL,
  name VARCHAR(150) NOT NULL,
  activityDate DATE NOT NULL,
  description TEXT,
  attachmentNote VARCHAR(255),
  vehicleId INT,
  isStartOfYear BOOLEAN NOT NULL DEFAULT FALSE,
  status ENUM('PLANNED','CANCELLED','DONE') NOT NULL DEFAULT 'PLANNED',
  createdById INT,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_activities_date (activityDate, status),
  FOREIGN KEY (academicYearId) REFERENCES Academic_Years(id) ON UPDATE CASCADE,
  FOREIGN KEY (vehicleId) REFERENCES Vehicles(id) ON UPDATE CASCADE,
  FOREIGN KEY (createdById) REFERENCES Users(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Activity_Classes (
  activityId INT NOT NULL,
  classId INT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (activityId, classId),
  FOREIGN KEY (activityId) REFERENCES Activities(id) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (classId) REFERENCES School_Classes(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Resource_Reservations (
  id INT AUTO_INCREMENT PRIMARY KEY,
  activityId INT NOT NULL,
  itemId INT NOT NULL,
  quantity INT NOT NULL,                  -- requested
  reservedQuantity INT NOT NULL DEFAULT 0,
  releasedAt DATETIME,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE (activityId, itemId),
  CHECK (quantity > 0 AND reservedQuantity >= 0 AND reservedQuantity <= quantity),
  FOREIGN KEY (activityId) REFERENCES Activities(id) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (itemId) REFERENCES Items(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ===================== 5. Equipment & maintenance ====================
CREATE TABLE Equipment_Assets (
  id INT AUTO_INCREMENT PRIMARY KEY,
  itemId INT NOT NULL,
  inventoryNumber VARCHAR(50) NOT NULL UNIQUE,
  deliveryItemId INT,                     -- FK added at the end
  locationId INT NOT NULL,
  departmentId INT,
  purchasePrice DECIMAL(14,2),
  itemCondition ENUM('NEW','GOOD','FAIR','POOR','DAMAGED') NOT NULL DEFAULT 'NEW',
  status ENUM('IN_SERVICE','UNDER_REPAIR','RETIRED') NOT NULL DEFAULT 'IN_SERVICE',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_assets_status (status),
  CHECK (purchasePrice IS NULL OR purchasePrice >= 0),
  FOREIGN KEY (itemId) REFERENCES Items(id) ON UPDATE CASCADE,
  FOREIGN KEY (locationId) REFERENCES Stock_Locations(id) ON UPDATE CASCADE,
  FOREIGN KEY (departmentId) REFERENCES Departments(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Vehicle AND durable-equipment maintenance (one screen in the UI)
CREATE TABLE Vehicle_Maintenances (
  id INT AUTO_INCREMENT PRIMARY KEY,
  assetType ENUM('VEHICLE','EQUIPMENT') NOT NULL DEFAULT 'VEHICLE',
  vehicleId INT,
  assetId INT,
  requestedById INT NOT NULL,
  expenseCategoryId INT NOT NULL,
  academicYearId INT NOT NULL,
  type ENUM('ROUTINE','REPAIR','REPLACEMENT','BREAKDOWN','MAJOR_REPAIR') NOT NULL,
  description TEXT NOT NULL,
  urgency ENUM('LOW','MEDIUM','HIGH') NOT NULL DEFAULT 'MEDIUM',
  isImmobilized BOOLEAN NOT NULL DEFAULT FALSE,
  status ENUM('PENDING_AUTHORIZATION','AUTHORIZED','REJECTED','COMPLETED') NOT NULL DEFAULT 'PENDING_AUTHORIZATION',
  requestDate DATE NOT NULL,
  completionDate DATE,
  mileage INT,
  estimatedCost DECIMAL(14,2),
  actualCost DECIMAL(14,2),
  decidedById INT,
  decidedAt DATETIME,
  decisionComment TEXT,
  partUsed VARCHAR(150),
  workSummary TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_maint_status (status, requestDate),
  CHECK ((assetType = 'VEHICLE' AND vehicleId IS NOT NULL AND assetId IS NULL)
      OR (assetType = 'EQUIPMENT' AND assetId IS NOT NULL AND vehicleId IS NULL)),
  CHECK ((estimatedCost IS NULL OR estimatedCost >= 0) AND (actualCost IS NULL OR actualCost >= 0)),
  FOREIGN KEY (vehicleId) REFERENCES Vehicles(id),
  FOREIGN KEY (assetId) REFERENCES Equipment_Assets(id),
  FOREIGN KEY (requestedById) REFERENCES Staff_Members(id) ON UPDATE CASCADE,
  FOREIGN KEY (decidedById) REFERENCES Staff_Members(id) ON UPDATE CASCADE,
  FOREIGN KEY (expenseCategoryId) REFERENCES Expense_Categories(id) ON UPDATE CASCADE,
  FOREIGN KEY (academicYearId) REFERENCES Academic_Years(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Vehicle_Expenses (
  id INT AUTO_INCREMENT PRIMARY KEY,
  vehicleId INT NOT NULL,
  expenseCategoryId INT NOT NULL,
  academicYearId INT NOT NULL,
  maintenanceId INT UNIQUE,   -- set when already counted through maintenance
  expenseDate DATE NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  description VARCHAR(255),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CHECK (amount > 0),
  FOREIGN KEY (vehicleId) REFERENCES Vehicles(id) ON UPDATE CASCADE,
  FOREIGN KEY (expenseCategoryId) REFERENCES Expense_Categories(id) ON UPDATE CASCADE,
  FOREIGN KEY (academicYearId) REFERENCES Academic_Years(id) ON UPDATE CASCADE,
  FOREIGN KEY (maintenanceId) REFERENCES Vehicle_Maintenances(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ===================== 6. Procurement ================================
CREATE TABLE Purchase_Requests (
  id INT AUTO_INCREMENT PRIMARY KEY,
  reference VARCHAR(30) NOT NULL UNIQUE,
  title VARCHAR(200) NOT NULL,
  academicYearId INT NOT NULL,
  expenseCategoryId INT NOT NULL,
  requestedById INT NOT NULL,
  relatedMaintenanceId INT,
  relatedActivityId INT,
  creationDate DATE NOT NULL,
  justification TEXT NOT NULL,
  status ENUM('DRAFT','PENDING','APPROVED','REJECTED','TO_BE_REVISED',
              'CONSULTATION_IN_PROGRESS','ORDERED','CANCELLED') NOT NULL DEFAULT 'DRAFT',
  decidedById INT,
  decidedAt DATETIME,
  decisionNote TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_pr_status (status, creationDate),
  FOREIGN KEY (academicYearId) REFERENCES Academic_Years(id) ON UPDATE CASCADE,
  FOREIGN KEY (expenseCategoryId) REFERENCES Expense_Categories(id) ON UPDATE CASCADE,
  FOREIGN KEY (requestedById) REFERENCES Staff_Members(id) ON UPDATE CASCADE,
  FOREIGN KEY (decidedById) REFERENCES Staff_Members(id) ON UPDATE CASCADE,
  FOREIGN KEY (relatedMaintenanceId) REFERENCES Vehicle_Maintenances(id) ON UPDATE CASCADE,
  FOREIGN KEY (relatedActivityId) REFERENCES Activities(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Purchase_Request_Items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  requestId INT NOT NULL,
  itemId INT,
  description VARCHAR(255),               -- required for custom items
  lineType ENUM('GOODS','SERVICE','REPAIR') NOT NULL DEFAULT 'GOODS',
  expenseCategoryId INT NOT NULL,
  quantity INT NOT NULL,
  approvedQuantity INT,
  estimatedUnitPrice DECIMAL(14,2) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CHECK (quantity > 0 AND estimatedUnitPrice >= 0),
  CHECK (approvedQuantity IS NULL OR (approvedQuantity >= 0 AND approvedQuantity <= quantity)),
  CHECK (itemId IS NOT NULL OR description IS NOT NULL),
  FOREIGN KEY (requestId) REFERENCES Purchase_Requests(id) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (itemId) REFERENCES Items(id),
  FOREIGN KEY (expenseCategoryId) REFERENCES Expense_Categories(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE RFQs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  requestId INT NOT NULL,
  reference VARCHAR(30) NOT NULL UNIQUE,
  title VARCHAR(200) NOT NULL,
  issueDate DATE NOT NULL,
  responseDeadline DATE NOT NULL,
  status ENUM('DRAFT','OPEN','CLOSED','CANCELLED') NOT NULL DEFAULT 'DRAFT',
  inviteAll BOOLEAN NOT NULL DEFAULT FALSE,
  reqTaxes BOOLEAN NOT NULL DEFAULT TRUE,
  reqWarranty BOOLEAN NOT NULL DEFAULT TRUE,
  reqPaymentTerms BOOLEAN NOT NULL DEFAULT TRUE,
  reqCountryOfOrigin BOOLEAN NOT NULL DEFAULT TRUE,
  reqShelfLife BOOLEAN NOT NULL DEFAULT TRUE,
  reqComplianceDocs BOOLEAN NOT NULL DEFAULT TRUE,
  createdById INT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_rfq_status (status, responseDeadline),
  CHECK (responseDeadline >= issueDate),
  FOREIGN KEY (requestId) REFERENCES Purchase_Requests(id) ON UPDATE CASCADE,
  FOREIGN KEY (createdById) REFERENCES Staff_Members(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE RFQ_Lines (
  id INT AUTO_INCREMENT PRIMARY KEY,
  rfqId INT NOT NULL,
  requestItemId INT NOT NULL,
  requestedQuantity INT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE (rfqId, requestItemId),
  CHECK (requestedQuantity > 0),
  FOREIGN KEY (rfqId) REFERENCES RFQs(id) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (requestItemId) REFERENCES Purchase_Request_Items(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE RFQ_Suppliers (
  rfqId INT NOT NULL,
  supplierId INT NOT NULL,
  sentAt DATETIME,
  readAt DATETIME,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (rfqId, supplierId),
  FOREIGN KEY (rfqId) REFERENCES RFQs(id) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (supplierId) REFERENCES Suppliers(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Quotations (
  id INT AUTO_INCREMENT PRIMARY KEY,
  rfqId INT NOT NULL,
  supplierId INT NOT NULL,
  status ENUM('DRAFT','SUBMITTED','SELECTED','REJECTED','WITHDRAWN') NOT NULL DEFAULT 'DRAFT',
  versionNumber INT NOT NULL DEFAULT 1,
  receivedDate DATE,                      -- NULL while draft
  validUntil DATE NOT NULL,
  deliveryDays INT NOT NULL,
  paymentTerms VARCHAR(255),
  warranty VARCHAR(255),
  countryOfOrigin VARCHAR(80),
  shelfLife VARCHAR(50),
  complianceDocRef VARCHAR(255),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE (rfqId, supplierId),
  UNIQUE (id, supplierId),
  INDEX idx_quot_status (status),
  CHECK (deliveryDays > 0 AND versionNumber > 0),
  -- only an invited supplier can quote
  FOREIGN KEY (rfqId, supplierId) REFERENCES RFQ_Suppliers(rfqId, supplierId) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Quotation_History (
  id INT AUTO_INCREMENT PRIMARY KEY,
  quotationId INT NOT NULL,
  versionNumber INT NOT NULL,
  snapshot JSON,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE (quotationId, versionNumber),
  FOREIGN KEY (quotationId) REFERENCES Quotations(id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Quotation_Lines (
  id INT AUTO_INCREMENT PRIMARY KEY,
  quotationId INT NOT NULL,
  rfqLineId INT NOT NULL,
  offeredQuantity INT NOT NULL,
  unitPrice DECIMAL(14,2) NOT NULL,
  taxRate DECIMAL(5,2) NOT NULL DEFAULT 0,
  technicalSpecification TEXT,
  countryOfOrigin VARCHAR(80),
  expiryDate DATE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE (quotationId, rfqLineId),
  CHECK (offeredQuantity > 0 AND unitPrice >= 0),
  CHECK (taxRate >= 0 AND taxRate <= 100),
  FOREIGN KEY (quotationId) REFERENCES Quotations(id) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (rfqLineId) REFERENCES RFQ_Lines(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Several rows per request are allowed (split selection)
CREATE TABLE Supplier_Selections (
  id INT AUTO_INCREMENT PRIMARY KEY,
  requestId INT NOT NULL,
  quotationId INT NOT NULL UNIQUE,
  decidedById INT NOT NULL,
  decisionDate DATE NOT NULL,
  isException BOOLEAN NOT NULL DEFAULT FALSE,
  reason TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (requestId) REFERENCES Purchase_Requests(id) ON UPDATE CASCADE,
  FOREIGN KEY (quotationId) REFERENCES Quotations(id) ON UPDATE CASCADE,
  FOREIGN KEY (decidedById) REFERENCES Staff_Members(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Purchase_Orders (
  id INT AUTO_INCREMENT PRIMARY KEY,
  number VARCHAR(30) NOT NULL UNIQUE,
  quotationId INT NOT NULL UNIQUE,
  supplierId INT NOT NULL,
  academicYearId INT NOT NULL,
  expenseCategoryId INT NOT NULL,
  orderDate DATE NOT NULL,
  deliveryDeadline DATE,                  -- original promise
  expectedDeliveryDate DATE,              -- updated when a delay is reported
  delayReason VARCHAR(255),
  status ENUM('DRAFT','PENDING_ACK','ACKNOWLEDGED','PARTIALLY_DELIVERED','DELIVERED','CANCELLED')
         NOT NULL DEFAULT 'PENDING_ACK',
  acknowledgedAt DATETIME,
  createdById INT,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE (id, supplierId),
  INDEX idx_po_status (status, expectedDeliveryDate),
  FOREIGN KEY (quotationId, supplierId) REFERENCES Quotations(id, supplierId) ON UPDATE CASCADE,
  FOREIGN KEY (academicYearId) REFERENCES Academic_Years(id) ON UPDATE CASCADE,
  FOREIGN KEY (expenseCategoryId) REFERENCES Expense_Categories(id) ON UPDATE CASCADE,
  FOREIGN KEY (createdById) REFERENCES Staff_Members(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Purchase_Order_Lines (
  id INT AUTO_INCREMENT PRIMARY KEY,
  orderId INT NOT NULL,
  quotationLineId INT NOT NULL,
  quantity INT NOT NULL,
  unitPrice DECIMAL(14,2) NOT NULL,
  taxRate DECIMAL(5,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE (orderId, quotationLineId),
  CHECK (quantity > 0 AND unitPrice >= 0),
  CHECK (taxRate >= 0 AND taxRate <= 100),
  FOREIGN KEY (orderId) REFERENCES Purchase_Orders(id) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (quotationLineId) REFERENCES Quotation_Lines(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Deliveries (
  id INT AUTO_INCREMENT PRIMARY KEY,
  orderId INT NOT NULL,
  deliveryNoteNumber VARCHAR(50) NOT NULL,
  deliveryDate DATE NOT NULL,
  status ENUM('PENDING_INSPECTION','ACCEPTED','PARTIALLY_ACCEPTED','REJECTED')
         NOT NULL DEFAULT 'PENDING_INSPECTION',
  isPartial BOOLEAN NOT NULL DEFAULT FALSE,
  receivedById INT,                       -- who inspected / received
  inspectedAt DATETIME,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE (orderId, deliveryNoteNumber),
  INDEX idx_deliveries_status (status, deliveryDate),
  FOREIGN KEY (orderId) REFERENCES Purchase_Orders(id) ON UPDATE CASCADE,
  FOREIGN KEY (receivedById) REFERENCES Staff_Members(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Delivery_Items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  deliveryId INT NOT NULL,
  orderLineId INT NOT NULL,
  deliveredQty INT NOT NULL,
  acceptedQty INT,
  rejectedQty INT,
  rejectionReason VARCHAR(255),
  batchNumber VARCHAR(50),
  expiryDate DATE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CHECK (deliveredQty >= 0),
  CHECK ((acceptedQty IS NULL AND rejectedQty IS NULL)
      OR (acceptedQty IS NOT NULL AND rejectedQty IS NOT NULL
          AND acceptedQty >= 0 AND rejectedQty >= 0 AND acceptedQty + rejectedQty = deliveredQty)),
  CHECK (rejectedQty IS NULL OR rejectedQty = 0 OR rejectionReason IS NOT NULL),
  FOREIGN KEY (deliveryId) REFERENCES Deliveries(id) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (orderLineId) REFERENCES Purchase_Order_Lines(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Invoices (
  id INT AUTO_INCREMENT PRIMARY KEY,
  orderId INT NOT NULL,
  supplierId INT NOT NULL,
  invoiceNumber VARCHAR(50) NOT NULL,
  invoiceDate DATE NOT NULL,
  dueDate DATE NOT NULL,
  totalAmount DECIMAL(14,2) NOT NULL,
  status ENUM('TO_MATCH','VALIDATED','DISPUTED','PARTIALLY_PAID','PAID','CANCELLED')
         NOT NULL DEFAULT 'TO_MATCH',
  disputeReason TEXT,
  filePath VARCHAR(255),
  matchedById INT,
  matchedAt DATETIME,
  validatedById INT,
  validatedAt DATETIME,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE (supplierId, invoiceNumber),
  INDEX idx_invoices_status (status, dueDate),
  CHECK (totalAmount >= 0 AND dueDate >= invoiceDate),
  CHECK (status <> 'DISPUTED' OR disputeReason IS NOT NULL),
  -- the invoice supplier must be the order supplier
  FOREIGN KEY (orderId, supplierId) REFERENCES Purchase_Orders(id, supplierId) ON UPDATE CASCADE,
  FOREIGN KEY (matchedById) REFERENCES Staff_Members(id) ON UPDATE CASCADE,
  FOREIGN KEY (validatedById) REFERENCES Staff_Members(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Invoice_Items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  invoiceId INT NOT NULL,
  orderLineId INT NOT NULL,
  quantity INT NOT NULL,
  unitPrice DECIMAL(14,2) NOT NULL,
  taxRate DECIMAL(5,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE (invoiceId, orderLineId),
  CHECK (quantity > 0 AND unitPrice >= 0),
  CHECK (taxRate >= 0 AND taxRate <= 100),
  FOREIGN KEY (invoiceId) REFERENCES Invoices(id) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (orderLineId) REFERENCES Purchase_Order_Lines(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Payments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  invoiceId INT NOT NULL,
  paymentDate DATE NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  method ENUM('CASH','CHEQUE','BANK_TRANSFER') NOT NULL,
  reference VARCHAR(50) NOT NULL UNIQUE,
  recordedById INT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_payments_date (paymentDate),
  CHECK (amount > 0),
  FOREIGN KEY (invoiceId) REFERENCES Invoices(id) ON UPDATE CASCADE,
  FOREIGN KEY (recordedById) REFERENCES Staff_Members(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Procurement_Documents (
  id INT AUTO_INCREMENT PRIMARY KEY,
  type VARCHAR(50) NOT NULL,
  reference VARCHAR(80) NOT NULL,
  documentDate DATE NOT NULL,
  filePath VARCHAR(255),
  notes TEXT,
  requestId INT, rfqId INT, quotationId INT, orderId INT, deliveryId INT, invoiceId INT,
  uploadedById INT,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CHECK ((requestId IS NOT NULL) + (rfqId IS NOT NULL) + (quotationId IS NOT NULL)
       + (orderId IS NOT NULL) + (deliveryId IS NOT NULL) + (invoiceId IS NOT NULL) = 1),
  FOREIGN KEY (requestId) REFERENCES Purchase_Requests(id),
  FOREIGN KEY (rfqId) REFERENCES RFQs(id),
  FOREIGN KEY (quotationId) REFERENCES Quotations(id),
  FOREIGN KEY (orderId) REFERENCES Purchase_Orders(id),
  FOREIGN KEY (deliveryId) REFERENCES Deliveries(id),
  FOREIGN KEY (invoiceId) REFERENCES Invoices(id),
  FOREIGN KEY (uploadedById) REFERENCES Users(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ===================== 7. Stock requests, counts, movements ==========
CREATE TABLE Stock_Requests (
  id INT AUTO_INCREMENT PRIMARY KEY,
  requestedById INT NOT NULL,
  requestDate DATE NOT NULL,
  status ENUM('PENDING','PARTIALLY_ISSUED','ISSUED','CANCELLED') NOT NULL DEFAULT 'PENDING',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_stockreq_status (status, requestDate),
  FOREIGN KEY (requestedById) REFERENCES Staff_Members(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Stock_Request_Items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  stockRequestId INT NOT NULL,
  itemId INT NOT NULL,
  quantity INT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE (stockRequestId, itemId),
  CHECK (quantity > 0),
  FOREIGN KEY (stockRequestId) REFERENCES Stock_Requests(id) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (itemId) REFERENCES Items(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Physical_Inventories (
  id INT AUTO_INCREMENT PRIMARY KEY,
  locationId INT,                         -- NULL = all locations
  scope VARCHAR(150) NOT NULL DEFAULT 'All Active Stock Items',
  startDate DATE NOT NULL,
  closeDate DATE,
  status ENUM('IN_PROGRESS','CLOSED','CANCELLED') NOT NULL DEFAULT 'IN_PROGRESS',
  startedById INT NOT NULL,
  closedById INT,
  openLocationId INT AS (IF(status = 'IN_PROGRESS', IFNULL(locationId, 0), NULL)) VIRTUAL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_running_count (openLocationId),
  CHECK (closeDate IS NULL OR closeDate >= startDate),
  FOREIGN KEY (locationId) REFERENCES Stock_Locations(id),
  FOREIGN KEY (startedById) REFERENCES Staff_Members(id) ON UPDATE CASCADE,
  FOREIGN KEY (closedById) REFERENCES Staff_Members(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Inventory_Count_Lines (
  id INT AUTO_INCREMENT PRIMARY KEY,
  inventoryId INT NOT NULL,
  itemId INT NOT NULL,
  locationId INT NOT NULL,
  batchId INT,
  recordedQuantity INT NOT NULL,
  physicalQuantity INT,
  difference INT AS (physicalQuantity - recordedQuantity) VIRTUAL,
  discrepancyType ENUM('LOSS','DAMAGE','EXPIRY','SURPLUS','ERROR'),
  justification VARCHAR(255),
  batchKey INT AS (IFNULL(batchId, 0)) VIRTUAL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_count_line (inventoryId, itemId, locationId, batchKey),
  CHECK (recordedQuantity >= 0 AND (physicalQuantity IS NULL OR physicalQuantity >= 0)),
  FOREIGN KEY (inventoryId) REFERENCES Physical_Inventories(id) ON UPDATE CASCADE,
  FOREIGN KEY (itemId) REFERENCES Items(id) ON UPDATE CASCADE,
  FOREIGN KEY (locationId) REFERENCES Stock_Locations(id) ON UPDATE CASCADE,
  FOREIGN KEY (batchId, itemId) REFERENCES Batches(id, itemId)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Stock_Movements (
  id INT AUTO_INCREMENT PRIMARY KEY,
  itemId INT NOT NULL,
  batchId INT,
  movementType ENUM('INITIAL_ENTRY','STOCK_IN','RECEIPT','ISSUE','TRANSFER','RETURN','ADJUSTMENT') NOT NULL,
  fromLocationId INT,
  toLocationId INT,
  quantity INT NOT NULL,
  movementDate DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reason VARCHAR(255) NOT NULL,
  returnCondition ENUM('USABLE','DAMAGED'),
  recordedById INT NOT NULL,
  deliveryItemId INT,
  stockRequestItemId INT,
  countLineId INT,
  issuedToStaffId INT,
  issuedToDeptId INT,
  returnedByStaffId INT,
  returnedByDeptId INT,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_mov_item (itemId, movementDate),
  INDEX idx_mov_date (movementDate),
  INDEX idx_mov_type (movementType, movementDate),
  CHECK (quantity > 0),
  CHECK ((CASE movementType
    WHEN 'INITIAL_ENTRY' THEN fromLocationId IS NULL AND toLocationId IS NOT NULL
    WHEN 'STOCK_IN' THEN fromLocationId IS NULL AND toLocationId IS NOT NULL
    WHEN 'RECEIPT' THEN fromLocationId IS NULL AND toLocationId IS NOT NULL AND deliveryItemId IS NOT NULL
    WHEN 'ISSUE' THEN fromLocationId IS NOT NULL AND toLocationId IS NULL
    WHEN 'RETURN' THEN fromLocationId IS NULL AND toLocationId IS NOT NULL
    WHEN 'TRANSFER' THEN fromLocationId IS NOT NULL AND toLocationId IS NOT NULL AND fromLocationId <> toLocationId
    ELSE (fromLocationId IS NULL) <> (toLocationId IS NULL) AND countLineId IS NOT NULL
  END) = 1),
  CHECK ((issuedToStaffId IS NOT NULL) + (issuedToDeptId IS NOT NULL) = IF(movementType = 'ISSUE', 1, 0)),
  CHECK ((returnedByStaffId IS NOT NULL) + (returnedByDeptId IS NOT NULL) = IF(movementType = 'RETURN', 1, 0)),
  FOREIGN KEY (itemId) REFERENCES Items(id) ON UPDATE CASCADE,
  FOREIGN KEY (batchId, itemId) REFERENCES Batches(id, itemId) ON UPDATE CASCADE,
  FOREIGN KEY (fromLocationId) REFERENCES Stock_Locations(id),
  FOREIGN KEY (toLocationId) REFERENCES Stock_Locations(id),
  FOREIGN KEY (recordedById) REFERENCES Staff_Members(id) ON UPDATE CASCADE,
  FOREIGN KEY (deliveryItemId) REFERENCES Delivery_Items(id),
  FOREIGN KEY (stockRequestItemId) REFERENCES Stock_Request_Items(id) ON UPDATE CASCADE,
  FOREIGN KEY (countLineId) REFERENCES Inventory_Count_Lines(id),
  FOREIGN KEY (issuedToStaffId) REFERENCES Staff_Members(id),
  FOREIGN KEY (issuedToDeptId) REFERENCES Departments(id),
  FOREIGN KEY (returnedByStaffId) REFERENCES Staff_Members(id),
  FOREIGN KEY (returnedByDeptId) REFERENCES Departments(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Asset_Movements (
  id INT AUTO_INCREMENT PRIMARY KEY,
  assetId INT NOT NULL,
  fromLocationId INT,
  toLocationId INT NOT NULL,
  movementDate DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reason VARCHAR(255),
  recordedById INT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_assetmov_date (assetId, movementDate),
  FOREIGN KEY (assetId) REFERENCES Equipment_Assets(id) ON UPDATE CASCADE,
  FOREIGN KEY (fromLocationId) REFERENCES Stock_Locations(id) ON UPDATE CASCADE,
  FOREIGN KEY (toLocationId) REFERENCES Stock_Locations(id) ON UPDATE CASCADE,
  FOREIGN KEY (recordedById) REFERENCES Staff_Members(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ===================== 8. Notifications & audit ======================
-- One row per recipient, so "read" is personal
CREATE TABLE Notifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  userId INT NOT NULL,
  message VARCHAR(500) NOT NULL,
  type ENUM('INFO','SUCCESS','WARNING','DANGER') NOT NULL DEFAULT 'INFO',
  entityType VARCHAR(50),
  entityId INT,
  isRead BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_notif_user (userId, isRead, created_at),
  FOREIGN KEY (userId) REFERENCES Users(id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE Audit_Log (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  userId INT,                             -- NULL = guest / system
  actorLabel VARCHAR(150),
  action VARCHAR(50) NOT NULL,
  entity VARCHAR(50) NOT NULL,
  entityId VARCHAR(150),
  details TEXT,
  ipAddress VARCHAR(45),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_audit_time (created_at),
  INDEX idx_audit_entity (entity, entityId),
  FOREIGN KEY (userId) REFERENCES Users(id) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ===================== Deferred foreign key ==========================
ALTER TABLE Equipment_Assets
  ADD CONSTRAINT fk_asset_delivery_item
  FOREIGN KEY (deliveryItemId) REFERENCES Delivery_Items(id) ON UPDATE CASCADE;

-- ===================== Views (derived values, never stored) ==========
CREATE VIEW v_stock_balance AS
SELECT itemId, locationId, batchId, SUM(qty) AS quantity
FROM (
  SELECT itemId, toLocationId AS locationId, batchId, quantity AS qty
  FROM Stock_Movements WHERE toLocationId IS NOT NULL
  UNION ALL
  SELECT itemId, fromLocationId, batchId, -quantity
  FROM Stock_Movements WHERE fromLocationId IS NOT NULL
) m
GROUP BY itemId, locationId, batchId;

-- Catalogue screen and alerts (quarantine stock is excluded)
CREATE VIEW v_item_stock AS
SELECT x.*,
       x.onHand - x.reserved AS available,
       (x.trackingType <> 'DURABLE' AND x.onHand - x.reserved <= x.minimumQuantity) AS isLowStock,
       (x.nearestExpiry IS NOT NULL AND x.nearestExpiry <= CURRENT_DATE + INTERVAL 30 DAY) AS isExpiringSoon
FROM (
  SELECT i.id AS itemId, i.code, i.name, i.trackingType, i.minimumQuantity, i.isActive,
    CASE WHEN i.trackingType = 'DURABLE'
      THEN (SELECT COUNT(*) FROM Equipment_Assets a WHERE a.itemId = i.id AND a.status <> 'RETIRED')
      ELSE (SELECT COALESCE(SUM(b.quantity), 0) FROM v_stock_balance b
            JOIN Stock_Locations l ON l.id = b.locationId
            WHERE b.itemId = i.id AND l.isQuarantine = 0)
    END AS onHand,
    (SELECT COALESCE(SUM(r.reservedQuantity), 0) FROM Resource_Reservations r
       JOIN Activities ac ON ac.id = r.activityId
      WHERE r.itemId = i.id AND r.releasedAt IS NULL AND ac.status = 'PLANNED') AS reserved,
    (SELECT MIN(bt.expiryDate) FROM v_stock_balance b
       JOIN Batches bt ON bt.id = b.batchId
       JOIN Stock_Locations l ON l.id = b.locationId
      WHERE b.itemId = i.id AND b.quantity > 0 AND l.isQuarantine = 0) AS nearestExpiry
  FROM Items i
) x;

CREATE VIEW v_class_enrolment AS
SELECT c.id AS classId, c.academicYearId, c.name, c.level, c.capacity, c.isActive,
       COUNT(h.id) AS enrolled
FROM School_Classes c
LEFT JOIN Student_Class_History h ON h.classId = c.id AND h.endDate IS NULL
GROUP BY c.id, c.academicYearId, c.name, c.level, c.capacity, c.isActive;

-- Students table: class, year and transport filters
CREATE VIEW v_student_directory AS
SELECT s.id AS studentId, s.studentNumber, s.firstName, s.lastName, s.guardianName,
       s.guardianPhone, s.status, c.id AS classId, c.name AS className,
       y.id AS academicYearId, y.label AS academicYear,
       (ta.id IS NOT NULL) AS usesTransport,
       COALESCE(rs.stopName, ta.requestedStopName) AS stopName
FROM Students s
LEFT JOIN Student_Class_History h ON h.studentId = s.id AND h.endDate IS NULL
LEFT JOIN School_Classes c ON c.id = h.classId
LEFT JOIN Academic_Years y ON y.id = c.academicYearId
LEFT JOIN Transport_Authorizations ta
       ON ta.studentId = s.id AND ta.academicYearId = y.id AND ta.status = 'ACTIVE'
LEFT JOIN Route_Stops rs ON rs.id = ta.stopId;

CREATE VIEW v_student_class_history AS
SELECT h.id, h.studentId, h.startDate AS changeDate,
       LAG(c.name) OVER (PARTITION BY h.studentId ORDER BY h.startDate, h.id) AS fromClass,
       c.name AS toClass, h.reason, u.fullName AS changedBy
FROM Student_Class_History h
JOIN School_Classes c ON c.id = h.classId
LEFT JOIN Users u ON u.id = h.changedById;

CREATE VIEW v_vehicle_document_status AS
SELECT d.id, d.vehicleId, v.registrationNumber, t.name AS documentType, d.expiryDate,
       CASE WHEN d.expiryDate < CURRENT_DATE THEN 'expired'
            WHEN d.expiryDate <= CURRENT_DATE + INTERVAL 30 DAY THEN 'warning'
            ELSE 'valid' END AS status
FROM Vehicle_Documents d
JOIN Vehicles v ON v.id = d.vehicleId
JOIN Document_Types t ON t.id = d.typeId
WHERE d.issueDate = (SELECT MAX(d2.issueDate) FROM Vehicle_Documents d2
                     WHERE d2.vehicleId = d.vehicleId AND d2.typeId = d.typeId);

CREATE VIEW v_purchase_request_totals AS
SELECT requestId,
       SUM(quantity * estimatedUnitPrice) AS requestedTotal,
       SUM(COALESCE(approvedQuantity, quantity) * estimatedUnitPrice) AS approvedTotal
FROM Purchase_Request_Items
GROUP BY requestId;

CREATE VIEW v_quotation_totals AS
SELECT quotationId,
       SUM(ROUND(offeredQuantity * unitPrice * (1 + taxRate / 100), 2)) AS total
FROM Quotation_Lines
GROUP BY quotationId;

CREATE VIEW v_purchase_order_totals AS
SELECT orderId,
       SUM(ROUND(quantity * unitPrice * (1 + taxRate / 100), 2)) AS total
FROM Purchase_Order_Lines
GROUP BY orderId;

CREATE VIEW v_invoice_balances AS
SELECT i.id AS invoiceId, i.orderId, i.totalAmount,
       COALESCE(SUM(p.amount), 0) AS paidAmount,
       i.totalAmount - COALESCE(SUM(p.amount), 0) AS balance
FROM Invoices i
LEFT JOIN Payments p ON p.invoiceId = i.id
GROUP BY i.id, i.orderId, i.totalAmount;

-- Spent and committed, each amount counted once (BR-20)
CREATE VIEW v_budget_status AS
SELECT b.academicYearId, b.expenseCategoryId, c.name AS category, b.allocatedAmount,
       b.openingSpent + COALESCE(m.spent, 0) AS spent,
       COALESCE(m.committed, 0) AS committed,
       b.allocatedAmount - b.openingSpent - COALESCE(m.spent, 0) - COALESCE(m.committed, 0) AS available,
       b.updated_at
FROM Budgets b
JOIN Expense_Categories c ON c.id = b.expenseCategoryId
LEFT JOIN (
  SELECT academicYearId, expenseCategoryId, SUM(spent) AS spent, SUM(committed) AS committed
  FROM (
    -- payments
    SELECT po.academicYearId, po.expenseCategoryId, p.amount AS spent, 0 AS committed
    FROM Payments p
    JOIN Invoices i ON i.id = p.invoiceId
    JOIN Purchase_Orders po ON po.id = i.orderId
    UNION ALL
    -- completed maintenance not bought through a purchase request
    SELECT vm.academicYearId, vm.expenseCategoryId, vm.actualCost, 0
    FROM Vehicle_Maintenances vm
    WHERE vm.status = 'COMPLETED' AND vm.actualCost IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM Purchase_Requests r WHERE r.relatedMaintenanceId = vm.id
                      AND r.status NOT IN ('DRAFT','REJECTED','CANCELLED'))
    UNION ALL
    -- other vehicle expenses
    SELECT academicYearId, expenseCategoryId, amount, 0
    FROM Vehicle_Expenses WHERE maintenanceId IS NULL
    UNION ALL
    -- approved requests with no order yet
    SELECT r.academicYearId, r.expenseCategoryId, 0, t.approvedTotal
    FROM Purchase_Requests r
    JOIN v_purchase_request_totals t ON t.requestId = r.id
    WHERE r.status IN ('APPROVED','CONSULTATION_IN_PROGRESS','ORDERED')
      AND NOT EXISTS (SELECT 1 FROM RFQs q
                      JOIN Quotations qt ON qt.rfqId = q.id
                      JOIN Purchase_Orders po ON po.quotationId = qt.id
                      WHERE q.requestId = r.id AND po.status <> 'CANCELLED')
    UNION ALL
    -- unpaid part of live orders
    SELECT po.academicYearId, po.expenseCategoryId, 0,
           GREATEST(t.total - COALESCE((SELECT SUM(p.amount) FROM Payments p
                    JOIN Invoices i ON i.id = p.invoiceId WHERE i.orderId = po.id), 0), 0)
    FROM Purchase_Orders po
    JOIN v_purchase_order_totals t ON t.orderId = po.id
    WHERE po.status NOT IN ('DRAFT','CANCELLED')
      AND NOT (po.status = 'DELIVERED'
        AND EXISTS (SELECT 1 FROM Invoices i WHERE i.orderId = po.id AND i.status = 'PAID')
        AND NOT EXISTS (SELECT 1 FROM Invoices i WHERE i.orderId = po.id
                        AND i.status NOT IN ('PAID','CANCELLED')))
    UNION ALL
    -- authorized maintenance not yet done and not on a purchase request
    SELECT vm.academicYearId, vm.expenseCategoryId, 0, COALESCE(vm.estimatedCost, 0)
    FROM Vehicle_Maintenances vm
    WHERE vm.status = 'AUTHORIZED'
      AND NOT EXISTS (SELECT 1 FROM Purchase_Requests r WHERE r.relatedMaintenanceId = vm.id
                      AND r.status NOT IN ('DRAFT','REJECTED','CANCELLED'))
  ) u
  GROUP BY academicYearId, expenseCategoryId
) m ON m.academicYearId = b.academicYearId AND m.expenseCategoryId = b.expenseCategoryId;

-- Reports: consumption by year / compare years
CREATE VIEW v_year_metrics AS
SELECT y.id AS academicYearId, y.label,
  COALESCE(s.enrolment, (SELECT COUNT(DISTINCT h.studentId) FROM Student_Class_History h
     JOIN School_Classes c ON c.id = h.classId WHERE c.academicYearId = y.id)) AS enrolment,
  COALESCE(s.consumptionUnits, (SELECT COALESCE(SUM(m.quantity), 0) FROM Stock_Movements m
     WHERE m.movementType = 'ISSUE' AND m.movementDate >= y.startDate
       AND m.movementDate < y.endDate + INTERVAL 1 DAY)) AS consumptionUnits,
  COALESCE(s.expenditure, (SELECT COALESCE(SUM(v.spent), 0) FROM v_budget_status v
     WHERE v.academicYearId = y.id)) AS expenditure
FROM Academic_Years y
LEFT JOIN Academic_Year_Snapshots s ON s.academicYearId = y.id;

-- ===================== Reference data ================================
INSERT INTO Departments (name) VALUES
 ('Administration'), ('Admissions & Records'), ('Inventory & Logistics'),
 ('Academic'), ('Science'), ('Arts'), ('IT');
INSERT INTO Expense_Categories (name) VALUES
 ('Office Supplies'), ('Laboratory'), ('Art Supplies'), ('IT Equipment'), ('Transport & Maintenance');
INSERT INTO Document_Types (name) VALUES ('Insurance'), ('Inspection'), ('Registration');
INSERT INTO Stock_Locations (name, isQuarantine) VALUES ('Main Store', FALSE), ('Quarantine / Segregated', TRUE);
INSERT INTO Academic_Years (label, startDate, endDate, isCurrent) VALUES
 ('2024-2025', '2024-09-01', '2025-08-31', FALSE),
 ('2025-2026', '2025-09-01', '2026-08-31', FALSE),
 ('2026-2027', '2026-09-01', '2027-08-31', TRUE);
