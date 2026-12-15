/* ==========================================================
   FILE: js/core/datastore.js
   CORE: DATA STORE (DataStore object)
   Holds ALL app data (students, items, POs, routes ...) and saves it
   in the browser (localStorage). DataStore.get() returns the data,
   DataStore.save() stores it, DataStore.reset() restores demo data.
   ========================================================== */

const DataStore = {
  _data: null,
  _key: 'smis_data_v3',
  _vaultKey: 'smis_vault_v3',
  _encrypted: false,
  online: false,        // true once data is served by the PHP backend
  reachable: null,      // true = backend answered, false = network failure
  _serverUser: null,    // current user as returned by the backend

  async load() {
    // 1) Live backend. Succeeds when the PHP session is already signed in;
    //    a 401 (not signed in) or a network failure drops through to the
    //    offline fallback so the login screen still renders.
    try {
      const snapshot = await ApiClient.get('bootstrap.php');
      if (snapshot && typeof snapshot === 'object') {
        this.online = true;
        this.reachable = true;
        this._serverUser = snapshot.currentUser || null;
        this._data = this.normalizeData(snapshot);
        return;
      }
    } catch (e) { /* offline or unauthenticated */ }

    this.online = false;
    this.reachable = ApiClient.reachable;
    this._serverUser = null;

    // 2) Offline fallback: encrypted vault, then plain cache, then demo seed.
    try {
      const vault = localStorage.getItem(this._vaultKey);
      if (vault) {
        this._encrypted = true;
        const dec = await Security.decryptJson(JSON.parse(vault));
        if (dec) {
          this._data = this.normalizeData(dec);
          await this.ensureHashes();
          return;
        }
      }
      const raw = localStorage.getItem(this._key);
      if (raw) {
        this._data = this.normalizeData(JSON.parse(raw));
        await this.ensureHashes();
        return;
      }
    } catch (e) {}
    this._data = this.normalizeData(this.getSeedData());
    await this.ensureHashes();
    await this.save();
  },

  // Re-pull the full snapshot from the backend (call after a mutation).
  async refresh() {
    try {
      const snapshot = await ApiClient.get('bootstrap.php');
      if (snapshot && typeof snapshot === 'object') {
        this.online = true;
        this._serverUser = snapshot.currentUser || this._serverUser;
        this._data = this.normalizeData(snapshot);
      }
    } catch (e) { /* keep current in-memory data on failure */ }
    return this._data;
  },

  normalizeData(d) {
    const seed = this.getSeedData();
    d.students = (d.students || []).map(s => ({ ...s, classHistory: Array.isArray(s.classHistory) ? s.classHistory : [] }));
    d.classes = (d.classes || []).map(c => ({ capacity: 30, active: true, scheduleSlot: 'Mon/Wed 08:00', ...c }));
    d.teachers = (d.teachers || []).map(t => ({ active: true, assignedClasses: [], scheduleSlots: [], ...t }));
    d.adminStaff = Array.isArray(d.adminStaff) ? d.adminStaff : seed.adminStaff;
    d.activities = Array.isArray(d.activities) ? d.activities : seed.activities;
    d.physicalInventories = Array.isArray(d.physicalInventories) ? d.physicalInventories : [];
    d.segregatedItems = Array.isArray(d.segregatedItems) ? d.segregatedItems : [];
    d.payments = Array.isArray(d.payments) ? d.payments : [];
    d.budget = { total: 50000, spent: 12500, committed: 900, lastUpdated: new Date().toISOString().split('T')[0], categories: seed.budget.categories, ...(d.budget || {}) };
    d.academicYears = Array.isArray(d.academicYears) && d.academicYears.length ? d.academicYears : seed.academicYears;
    d.yearMetrics = d.yearMetrics || seed.yearMetrics;
    return d;
  },

  async ensureHashes() {
    let changed = false;
    for (const u of this._data.users) {
      if (!u.passwordHash) {
        u.passwordHash = await Security.hashPassword(u.seedPass || Security.DEMO_PASS);
        delete u.seedPass;
        changed = true;
      }
    }
    if (changed) await this.save();
  },

  async save() {
    if (!this._data) return;
    // In online mode the MySQL database is the single source of truth:
    // every mutation is sent to the backend, which also writes Audit_Log
    // and Notifications. Nothing is persisted in localStorage.
    if (this.online) return;
    this._data.budget.lastUpdated = new Date().toISOString().split('T')[0];
    if (this._encrypted) {
      const enc = await Security.encryptJson(this._data);
      localStorage.setItem(this._vaultKey, JSON.stringify(enc));
      localStorage.removeItem(this._key);
    } else {
      localStorage.setItem(this._key, JSON.stringify(this._data));
      localStorage.removeItem(this._vaultKey);
    }
    ApiBridge.sync({ updatedAt: new Date().toISOString() });
  },

  async setEncrypted(flag) {
    this._encrypted = !!flag;
    await this.save();
  },

  get() { return this._data; },

  async reset() {
    localStorage.removeItem(this._key);
    localStorage.removeItem(this._vaultKey);
    localStorage.removeItem('smis_session_v3');
    sessionStorage.removeItem('smis_session_v3');
    this._encrypted = false;
    this._data = this.normalizeData(this.getSeedData());
    await this.ensureHashes();
    await this.save();
  },

  logAudit(user, action, entity, entityId, details) {
    this._data.auditLog.unshift({
      id: 'AUD' + Date.now() + Math.random().toString(36).slice(2, 5),
      timestamp: new Date().toISOString(),
      user: user || 'system',
      action,
      entity,
      entityId,
      details
    });
    this.save();
  },

  notify(role, message, type = 'info') {
    this._data.notifications.unshift({
      id: 'NOT' + Date.now() + Math.random().toString(36).slice(2, 5),
      role,
      message,
      type,
      read: false,
      timestamp: new Date().toISOString()
    });
    this.save();
  },

  getSeedData() {
    const p = Security.DEMO_PASS;
    return {
      users: [
        { id: 'u1', name: 'Dr. Sarah Mitchell', email: 'principal@school.demo', role: 'principal', seedPass: p },
        { id: 'u2', name: 'James Okafor', email: 'inventory@school.demo', role: 'inventory', seedPass: p },
        { id: 'u3', name: 'Marie Dubois', email: 'admin@school.demo', role: 'admin', seedPass: p },
        { id: 'u4', name: 'Ahmed Benali', email: 'driver@school.demo', role: 'driver', seedPass: p },
        { id: 'u5', name: 'Global Supplies Ltd', email: 'supplier@school.demo', role: 'supplier', seedPass: p }
      ],
      students: [
        { id: 'STU001', firstName: 'Emma', lastName: 'Johnson', gender: 'F', dob: '2012-03-15', classId: 'CLS001', guardian: 'Mark Johnson', guardianPhone: '+1 555-0101', address: '12 Oak Street', academicYear: '2025-2026', transport: true, stop: 'Oak Street', classHistory: [{ fromClass: 'None', toClass: 'Grade 6A', date: '2025-09-01', reason: 'Initial enrolment', changedBy: 'Marie Dubois' }] },
        { id: 'STU002', firstName: 'Liam', lastName: 'Brown', gender: 'M', dob: '2011-07-22', classId: 'CLS001', guardian: 'Sarah Brown', guardianPhone: '+1 555-0102', address: '45 Maple Ave', academicYear: '2025-2026', transport: false, stop: '', classHistory: [{ fromClass: 'None', toClass: 'Grade 6A', date: '2025-09-01', reason: 'Initial enrolment', changedBy: 'Marie Dubois' }] },
        { id: 'STU003', firstName: 'Sophia', lastName: 'Davis', gender: 'F', dob: '2012-01-10', classId: 'CLS002', guardian: 'Robert Davis', guardianPhone: '+1 555-0103', address: '78 Pine Road', academicYear: '2025-2026', transport: true, stop: 'Pine Road', classHistory: [{ fromClass: 'None', toClass: 'Grade 6B', date: '2025-09-01', reason: 'Initial enrolment', changedBy: 'Marie Dubois' }] },
        { id: 'STU004', firstName: 'Noah', lastName: 'Wilson', gender: 'M', dob: '2011-11-30', classId: 'CLS002', guardian: 'Linda Wilson', guardianPhone: '+1 555-0104', address: '90 Elm Street', academicYear: '2025-2026', transport: true, stop: 'Elm Street', classHistory: [{ fromClass: 'None', toClass: 'Grade 6B', date: '2025-09-01', reason: 'Initial enrolment', changedBy: 'Marie Dubois' }] },
        { id: 'STU005', firstName: 'Olivia', lastName: 'Martinez', gender: 'F', dob: '2012-05-18', classId: 'CLS003', guardian: 'Carlos Martinez', guardianPhone: '+1 555-0105', address: '23 Cedar Lane', academicYear: '2025-2026', transport: false, stop: '', classHistory: [{ fromClass: 'None', toClass: 'Grade 7A', date: '2025-09-01', reason: 'Initial enrolment', changedBy: 'Marie Dubois' }] }
      ],
      classes: [
        { id: 'CLS001', name: 'Grade 6A', level: 'Grade 6', teacher: 'Ms. Anderson', academicYear: '2025-2026', room: '101', capacity: 25, scheduleSlot: 'Mon/Wed 08:00', active: true },
        { id: 'CLS002', name: 'Grade 6B', level: 'Grade 6', teacher: 'Mr. Thompson', academicYear: '2025-2026', room: '102', capacity: 25, scheduleSlot: 'Tue/Thu 08:00', active: true },
        { id: 'CLS003', name: 'Grade 7A', level: 'Grade 7', teacher: 'Mrs. Clark', academicYear: '2025-2026', room: '201', capacity: 28, scheduleSlot: 'Mon/Wed 10:00', active: true }
      ],
      teachers: [
        { id: 'T001', name: 'Ms. Anderson', subject: 'Mathematics', email: 'anderson@school.demo', assignedClasses: ['CLS001'], scheduleSlots: ['Mon/Wed 08:00'], active: true },
        { id: 'T002', name: 'Mr. Thompson', subject: 'Science', email: 'thompson@school.demo', assignedClasses: ['CLS002'], scheduleSlots: ['Tue/Thu 08:00'], active: true },
        { id: 'T003', name: 'Mrs. Clark', subject: 'English', email: 'clark@school.demo', assignedClasses: ['CLS003'], scheduleSlots: ['Mon/Wed 10:00'], active: true }
      ],
      adminStaff: [
        { id: 'STF001', name: 'Marie Dubois', department: 'Admissions & Records', roleTitle: 'Registrar', email: 'admin@school.demo', active: true },
        { id: 'STF002', name: 'James Okafor', department: 'Inventory & Logistics', roleTitle: 'Store Officer', email: 'inventory@school.demo', active: true }
      ],
      activities: [
        { id: 'ACT001', name: 'Annual Science Fair', date: '2026-05-15', classes: ['CLS001', 'CLS002'], description: 'Student science exhibitions and experiments.', attachmentNote: 'Lab safety authorization #42', vehicleId: '', resources: [{ itemId: 'ITM003', name: 'Lab Chemicals - Reagent A', qty: 3 }], status: 'planned', reserved: true }
      ],
      physicalInventories: [],
      segregatedItems: [],
      items: [
        { id: 'ITM001', type: 'consumable', code: 'CON-001', name: 'A4 Paper Ream', category: 'Office Supplies', unit: 'Ream', country: 'France', supplierId: 'SUP001', qty: 150, minStock: 50, price: 4.50, location: 'Warehouse A - Shelf 1', department: 'Administration', active: true },
        { id: 'ITM002', type: 'consumable', code: 'CON-002', name: 'Whiteboard Markers', category: 'Office Supplies', unit: 'Box', country: 'Germany', supplierId: 'SUP001', qty: 30, minStock: 20, price: 12.00, location: 'Warehouse A - Shelf 2', department: 'Academic', active: true },
        { id: 'ITM003', type: 'perishable', code: 'PER-001', name: 'Lab Chemicals - Reagent A', category: 'Laboratory', unit: 'Bottle', country: 'USA', supplierId: 'SUP002', qty: 15, minStock: 10, price: 45.00, location: 'Science Lab Storage', department: 'Science', batch: 'BATCH-2025-001', expiry: '2026-06-30', storage: 'Cool, dry place', active: true },
        { id: 'ITM004', type: 'perishable', code: 'PER-002', name: 'Art Paint Set', category: 'Art Supplies', unit: 'Set', country: 'Italy', supplierId: 'SUP003', qty: 8, minStock: 15, price: 22.00, location: 'Art Room', department: 'Arts', batch: 'BATCH-2025-002', expiry: '2026-01-05', storage: 'Room temperature', active: true },
        { id: 'ITM005', type: 'durable', code: 'DUR-001', name: 'Dell Laptop', category: 'IT Equipment', unit: 'Unit', inventoryNo: 'INV-2024-001', price: 850.00, country: 'China', supplierId: 'SUP004', condition: 'Good', location: 'Computer Lab', department: 'IT', maintenanceHistory: [], retired: false, active: true },
        { id: 'ITM006', type: 'durable', code: 'DUR-002', name: 'Projector Epson', category: 'IT Equipment', unit: 'Unit', inventoryNo: 'INV-2024-002', price: 450.00, country: 'Japan', supplierId: 'SUP004', condition: 'Fair', location: 'Room 101', department: 'Academic', maintenanceHistory: [{ date: '2025-01-15', description: 'Lamp replaced', cost: 120 }], retired: false, active: true }
      ],
      stockMovements: [
        { id: 'SM001', itemId: 'ITM001', type: 'in', qty: 100, recipient: 'Warehouse A', reason: 'Delivery reception', date: '2025-11-01', user: 'u2' },
        { id: 'SM002', itemId: 'ITM001', type: 'out', qty: 20, recipient: 'Admin Office', reason: 'Issued to Admin Office', date: '2025-11-05', user: 'u2' },
        { id: 'SM003', itemId: 'ITM003', type: 'out', qty: 5, recipient: 'Science Lab', reason: 'Science lab experiment', date: '2025-11-10', user: 'u2' }
      ],
      suppliers: [
        { id: 'SUP001', name: 'Global Supplies Ltd', contact: 'John Smith', email: 'john@globalsupplies.com', phone: '+1 555-1001', address: '100 Industrial Park', category: 'Office Supplies', rating: 4.5 },
        { id: 'SUP002', name: 'LabTech Solutions', contact: 'Dr. Emily Chen', email: 'emily@labtech.com', phone: '+1 555-1002', address: '200 Science Blvd', category: 'Laboratory', rating: 4.8 },
        { id: 'SUP003', name: 'Creative Arts Co.', contact: 'Maria Garcia', email: 'maria@creativearts.com', phone: '+1 555-1003', address: '300 Art Street', category: 'Art Supplies', rating: 4.2 },
        { id: 'SUP004', name: 'TechWorld Electronics', contact: 'David Kim', email: 'david@techworld.com', phone: '+1 555-1004', address: '400 Tech Avenue', category: 'IT Equipment', rating: 4.6 }
      ],
      purchaseRequests: [
        { id: 'PR001', title: 'Office Supplies Restock', category: 'Office Supplies', requestedBy: 'u2', date: '2025-11-15', status: 'pending', items: [{ itemId: 'ITM001', name: 'A4 Paper Ream', qty: 200, price: 4.50, custom: false }], total: 900, justification: 'Low stock levels', principalComment: '', approvedQty: null },
        { id: 'PR002', title: 'Science Lab Reagents', category: 'Laboratory', requestedBy: 'u2', date: '2025-11-20', status: 'approved', items: [{ itemId: 'ITM003', name: 'Lab Chemicals - Reagent A', qty: 20, price: 45.00, custom: false }], total: 900, justification: 'Upcoming experiments', principalComment: 'Approved', approvedQty: 20 },
        { id: 'PR003', title: 'Art Supplies for Spring', category: 'Art Supplies', requestedBy: 'u2', date: '2025-11-22', status: 'draft', items: [{ itemId: 'ITM004', name: 'Art Paint Set', qty: 30, price: 22.00, custom: false }], total: 660, justification: 'Spring semester art program', principalComment: '', approvedQty: null }
      ],
      rfqs: [
        { id: 'RFQ001', prId: 'PR002', title: 'RFQ - Science Lab Reagents', createdBy: 'u2', createdAt: '2025-11-21', deadline: '2026-12-31', status: 'open', items: [{ itemId: 'ITM003', name: 'Lab Chemicals - Reagent A', qty: 20, unitPrice: 45 }], invitedSuppliers: ['SUP002'], requirements: { taxes: true, warranty: true, paymentTerms: true, countryOfOrigin: true, shelfLife: true, complianceDocs: true } }
      ],
      quotations: [
        { id: 'QUO001', rfqId: 'RFQ001', supplierId: 'SUP002', submittedAt: '2025-11-25', status: 'submitted', items: [{ itemId: 'ITM003', name: 'Lab Chemicals - Reagent A', qty: 20, unitPrice: 43.00, tax: 20 }], deliveryDays: 7, paymentTerms: 'Net 30', warranty: '1 year', validity: '2026-12-31', country: 'USA', shelfLife: '18 months', complianceDoc: 'COA-2026.pdf', version: 1, history: [] },
        { id: 'QUO002', rfqId: 'RFQ001', supplierId: 'SUP001', submittedAt: '2025-11-26', status: 'submitted', items: [{ itemId: 'ITM003', name: 'Lab Chemicals - Reagent A', qty: 20, unitPrice: 41.00, tax: 20 }], deliveryDays: 14, paymentTerms: 'Net 15', warranty: '6 months', validity: '2025-01-01', country: 'France', shelfLife: '12 months', complianceDoc: '', version: 1, history: [] }
      ],
      purchaseOrders: [
        { id: 'PO001', quotationId: 'QUO001', rfqId: 'RFQ001', supplierId: 'SUP002', category: 'Laboratory', createdAt: '2025-11-28', status: 'pending_ack', total: 1032, expectedDelivery: '2026-12-20', delayReason: '', acknowledged: false, lines: [{ itemId: 'ITM003', name: 'Lab Chemicals - Reagent A', qty: 20, deliveredTotal: 0, unitPrice: 43.00, tax: 20 }] }
      ],
      deliveries: [
        { id: 'DEL001', poId: 'PO001', supplierId: 'SUP002', deliveryNote: 'DN-2025-001', deliveryDate: '2025-12-08', status: 'pending_inspection', partial: false, items: [{ itemId: 'ITM003', name: 'Lab Chemicals - Reagent A', orderedQty: 20, deliveredQty: 20, acceptedQty: 20, rejectedQty: 0, inspectionStatus: 'pending', rejectReason: '', batch: 'BATCH-2025-003', expiry: '2026-08-30' }], inspected: false }
      ],
      invoices: [
        { id: 'INV001', poId: 'PO001', supplierId: 'SUP002', category: 'Laboratory', invoiceNumber: 'INV-SUP-2025-001', invoiceDate: '2025-12-09', dueDate: '2026-01-09', status: 'to_match', lines: [{ itemId: 'ITM003', name: 'Lab Chemicals - Reagent A', qty: 20, unitPrice: 43.00, tax: 20, total: 1032 }], total: 1032, paidAmount: 0, disputeReason: '', matched: false, validated: false, paid: false, file: 'invoice_001.pdf', payments: [] }
      ],
      payments: [],
      routes: [
        { id: 'RT001', name: 'North Route - Morning', driverId: 'u4', vehicleId: 'VH001', stops: [{ name: 'Oak Street', time: '07:00', students: ['STU001'] }, { name: 'Pine Road', time: '07:15', students: ['STU003'] }, { name: 'Elm Street', time: '07:30', students: ['STU004'] }], status: 'approved', day: 'Monday-Friday', suspended: false, suspendReason: '', modifiedAlert: true, modificationSummary: 'Stop times adjusted by +5 min due to morning school zone schedule.', acknowledgedByDriver: false },
        { id: 'RT002', name: 'South Route - Afternoon', driverId: 'u4', vehicleId: 'VH002', stops: [{ name: 'Maple Ave', time: '15:30', students: [] }, { name: 'Cedar Lane', time: '15:45', students: [] }], status: 'pending_approval', day: 'Monday-Friday', suspended: true, suspendReason: 'Assigned vehicle VH002 insurance expired & inspection due.', modifiedAlert: false, modificationSummary: '', acknowledgedByDriver: true }
      ],
      vehicles: [
        { id: 'VH001', reg: 'SCH-001', capacity: 30, mileage: 45000, condition: 'Good', docs: [{ name: 'Insurance', expiry: '2027-06-30', status: 'valid' }, { name: 'Inspection', expiry: '2026-12-28', status: 'warning' }, { name: 'Registration', expiry: '2027-06-15', status: 'valid' }], maintenanceHistory: [{ date: '2025-10-12', type: 'Routine', detail: 'Oil & filter check', mileage: 43200, consumable: 'Engine Oil 5W-30 (4L)' }] },
        { id: 'VH002', reg: 'SCH-002', capacity: 25, mileage: 62000, condition: 'Fair', docs: [{ name: 'Insurance', expiry: '2025-11-30', status: 'expired' }, { name: 'Inspection', expiry: '2026-12-20', status: 'warning' }, { name: 'Registration', expiry: '2027-02-28', status: 'valid' }], maintenanceHistory: [] }
      ],
      trips: [
        { id: 'TRP001', routeId: 'RT001', driverId: 'u4', date: new Date().toISOString().split('T')[0], status: 'completed', startTime: '07:00', endTime: '07:45', stops: [{ name: 'Oak Street', scheduled: '07:00', actual: '07:02', status: 'arrived', skipReason: '' }, { name: 'Pine Road', scheduled: '07:15', actual: '07:18', status: 'arrived', skipReason: '' }, { name: 'Elm Street', scheduled: '07:30', actual: '07:35', status: 'arrived', skipReason: '' }], delayMinutes: 5, delayReason: 'Traffic' }
      ],
      incidents: [
        { id: 'INC001', driverId: 'u4', tripId: 'TRP001', type: 'Road problem', description: 'Road construction on Pine Road', location: 'Pine Road intersection', severity: 'Medium', routeModProposal: '', date: '2025-12-10T07:20:00', status: 'pending_review', decisionComment: '', adminAlert: false }
      ],
      maintenanceRequests: [
        { id: 'MR001', vehicleId: 'VH001', assetType: 'vehicle', driverId: 'u4', type: 'Routine', description: 'Brake pad inspection & oil change', urgency: 'Medium', estimatedCost: 350, mileage: 45000, status: 'pending_authorization', decisionComment: '', date: '2025-12-09', immobilized: false }
      ],
      notifications: [
        { id: 'NOT001', role: 'principal', message: 'New purchase request PR001 requires your approval', type: 'warning', read: false, timestamp: '2025-11-15T10:00:00' },
        { id: 'NOT002', role: 'inventory', message: 'Low stock alert: Art Paint Set (8 remaining)', type: 'warning', read: false, timestamp: '2025-11-14T09:00:00' },
        { id: 'NOT003', role: 'driver', message: 'Route RT001 schedule updated — acknowledgement required before trip', type: 'info', read: false, timestamp: '2025-12-08T08:00:00' }
      ],
      auditLog: [
        { id: 'AUD001', timestamp: '2025-11-15T10:00:00', user: 'u2', action: 'CREATE', entity: 'PurchaseRequest', entityId: 'PR001', details: 'Created purchase request for office supplies' },
        { id: 'AUD002', timestamp: '2025-11-20T14:30:00', user: 'u1', action: 'APPROVE', entity: 'PurchaseRequest', entityId: 'PR002', details: 'Approved science lab reagents request' }
      ],
      academicYears: ['2024-2025', '2025-2026', '2026-2027'],
      yearMetrics: {
        '2024-2025': { enrolment: 112, consumptionUnits: 420, expenditure: 29400 },
        '2025-2026': { enrolment: 128, consumptionUnits: 485, expenditure: 34200 },
        '2026-2027': { enrolment: 136, consumptionUnits: 510, expenditure: 38900 }
      },
      budget: {
        total: 50000,
        spent: 12500,
        committed: 900,
        lastUpdated: new Date().toISOString().split('T')[0],
        categories: {
          'Office Supplies': { allocated: 8000, spent: 7400 },
          'Laboratory': { allocated: 12000, spent: 2800 },
          'Art Supplies': { allocated: 6000, spent: 1200 },
          'IT Equipment': { allocated: 14000, spent: 1100 },
          'Transport & Maintenance': { allocated: 10000, spent: 0 }
        }
      }
    };
  }
};
