/* ==========================================================
   FILE: js/core/ui-core.js
   CORE: UI CONTROLLER (UI object) - shared helpers
   Creates the global UI object and holds things used by EVERY page:
   theme (dark/light), toast messages, confirm dialog, CSV/PDF export,
   sidebar + role menu (getNav), navigate() router.
   
   HOW PAGES ARE ADDED: each file in js/pages/ does Object.assign(UI, {...})
   to attach its own render/open/save functions to this UI object.
   So this file must load BEFORE js/pages/*.js.
   ========================================================== */

const UI = {
  _view: 'dashboard',
  _staffTab: 'classes',
  _reportType: 'enrolment',
  _quoteSort: { key: 'total', dir: 'asc' },
  _themeKey: 'smis_theme_v1',

  // Init theme.
  initTheme() {
    let saved = 'light';
    try {
      const pref = localStorage.getItem(this._themeKey);
      if (pref === 'dark' || pref === 'light') {
        saved = pref;
      } else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
        saved = 'dark';
      }
    } catch (e) {}
    this.applyTheme(saved, false);
  },

  // Apply theme.
  applyTheme(theme, persist = true) {
    const mode = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', mode);
    if (persist) {
      try {
        localStorage.setItem(this._themeKey, mode);
      } catch (e) {}
    }
    const sunSvg = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>`;
    const moonSvg = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>`;
    const iconMarkup = mode === 'dark' ? sunSvg : moonSvg;
    const labelText = mode === 'dark' ? 'Light' : 'Dark';

    const iconEl = document.getElementById('theme-icon');
    const labelEl = document.getElementById('theme-label');
    if (iconEl) iconEl.innerHTML = iconMarkup;
    if (labelEl) labelEl.textContent = labelText;

    const authIconEl = document.getElementById('auth-theme-icon');
    const authLabelEl = document.getElementById('auth-theme-label');
    if (authIconEl) authIconEl.innerHTML = iconMarkup;
    if (authLabelEl) authLabelEl.textContent = labelText;
  },

  // Shows/hides or switches: theme.
  toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    const next = current === 'dark' ? 'light' : 'dark';
    this.applyTheme(next, true);
    this.toast(`Switched to ${next} mode.`, 'info');
  },

  // Fmt da.
  fmtDa(val) {
    const n = Number(val || 0);
    return `${n.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })} DA`;
  },

  // Fmt da exact.
  fmtDaExact(val) {
    const n = Number(val || 0);
    return `${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} DA`;
  },

  // Helper: toast.
  toast(msg, type = 'info') {
    const box = document.getElementById('toast-container');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(() => el.remove(), 3200);
  },

  // Final confirmation step: dialog - applies the change and refreshes.
  confirmDialog(title, message, onConfirm, confirmLabel = 'Confirm', confirmClass = 'btn-primary') {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay confirm-layer';
    overlay.innerHTML = `
      <div class="modal modal-sm">
        <div class="modal-header">
          <h3>${Security.esc(title)}</h3>
          <button type="button" class="close-btn" onclick="this.closest('.modal-overlay').remove()">&times;</button>
        </div>
        <div class="modal-body">
          <p class="text-sm text-slate-700">${Security.esc(message)}</p>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-outline" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
          <button type="button" id="confirm-ok-btn" class="btn ${confirmClass}">${Security.esc(confirmLabel)}</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);
    overlay.querySelector('#confirm-ok-btn').addEventListener('click', () => {
      overlay.remove();
      onConfirm();
    });
  },

  // Export csv.
  exportCsv(filename, headers, rows) {
    const escCell = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [headers.map(escCell).join(','), ...rows.map(r => r.map(escCell).join(','))];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    this.toast(`Exported ${filename}`, 'success');
  },

  // Export pdf summary.
  exportPdfSummary(title, subtitle, headers, rows, confidential = false) {
    const win = window.open('', '_blank');
    if (!win) {
      window.print();
      return;
    }
    win.document.write(`
      <!DOCTYPE html><html><head><title>${Security.esc(title)}</title>
      <style>
        body { font-family: Inter, Arial, sans-serif; padding: 24px; color: #0f172a; }
        .conf { background: #fef2f2; color: #991b1b; border: 1px solid #fecaca; padding: 8px 12px; font-weight: 700; margin-bottom: 14px; text-transform: uppercase; font-size: 12px; }
        h1 { font-size: 20px; margin-bottom: 4px; }
        p { font-size: 12px; color: #64748b; margin-bottom: 16px; }
        table { width: 100%; border-collapse: collapse; font-size: 12px; }
        th, td { border: 1px solid #cbd5e1; padding: 8px; text-align: left; }
        th { background: #f1f5f9; }
      </style></head><body>
      ${confidential ? '<div class="conf">CONFIDENTIAL — AUTHORIZED SCHOOL ADMINISTRATION USE ONLY</div>' : ''}
      <h1>${Security.esc(title)}</h1>
      <p>${Security.esc(subtitle)}</p>
      <table><thead><tr>${headers.map(h => `<th>${Security.esc(h)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(r => `<tr>${r.map(c => `<td>${Security.esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>
      <script>window.onload=function(){window.print();};<\/script>
      </body></html>
    `);
    win.document.close();
  },

  // Shows/hides or switches: sidebar.
  toggleSidebar(force = null) {
    const sb = document.getElementById('sidebar');
    const bd = document.getElementById('sidebar-backdrop');
    const next = force !== null ? force : !sb.classList.contains('open');
    sb.classList.toggle('open', next);
    bd.classList.toggle('open', next);
  },

  // Draws the sidebar page/section into #main-content.
  renderSidebar() {
    const u = Auth.currentUser;
    if (!u) return;
    document.getElementById('sidebar-user').innerHTML = `
      <div class="sidebar-avatar" aria-hidden="true">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M20 21a8 8 0 0 0-16 0"></path>
          <circle cx="12" cy="7" r="4"></circle>
        </svg>
      </div>
      <div class="sidebar-user-meta">
        <div class="name">${Security.esc(u.name)}</div>
        <div class="role">${Security.esc(u.role)}</div>
      </div>
    `;
    const sections = this.getNav(u.role);
    document.getElementById('sidebar-nav').innerHTML = sections.map(sec => `
      <div class="nav-section">${Security.esc(sec.title)}</div>
      ${sec.items.map(it => `
        <div class="nav-item ${it.view === this._view ? 'active' : ''}" onclick="UI.navigate('${it.view}', '${Security.esc(it.title)}')">
          ${Security.esc(it.label)}
        </div>
      `).join('')}
    `).join('');
  },

  // Get nav.
  getNav(role) {
    const map = {
      principal: [
        { title: 'Overview', items: [{ label: 'Dashboard', view: 'dashboard', title: 'Dashboard' }] },
        { title: 'Administration', items: [
          { label: 'Students', view: 'students', title: 'Student Records' },
          { label: 'Classes & Staff', view: 'classes', title: 'Classes & Staff' },
          { label: 'Activity & Year Planning', view: 'planning', title: 'Activity & Start-of-Year Planning' }
        ]},
        { title: 'Procurement', items: [
          { label: 'Purchase Requests', view: 'purchase-requests', title: 'Purchase Requests' },
          { label: 'RFQs', view: 'rfqs', title: 'Requests for Quotation' },
          { label: 'Quotations', view: 'quotations', title: 'Quotations' },
          { label: 'Purchase Orders', view: 'purchase-orders', title: 'Purchase Orders' },
          { label: 'Invoices & Payments', view: 'invoices', title: 'Invoices & Payments' }
        ]},
        { title: 'Transport', items: [
          { label: 'Routes', view: 'routes', title: 'Transport Routes' },
          { label: 'Incidents', view: 'incidents', title: 'Incidents' },
          { label: 'Maintenance', view: 'maintenance', title: 'Maintenance & Replacements' }
        ]},
        { title: 'System', items: [
          { label: 'Reports & Budget', view: 'reports', title: 'Reports & Budget' },
          { label: 'Audit Log', view: 'audit', title: 'Audit Log' }
        ]}
      ],
      inventory: [
        { title: 'Overview', items: [{ label: 'Dashboard', view: 'dashboard', title: 'Dashboard' }] },
        { title: 'Inventory', items: [
          { label: 'Items & Alerts', view: 'items', title: 'Item Catalogue & Alerts' },
          { label: 'Stock Movements', view: 'stock', title: 'Stock Movements' },
          { label: 'Physical Inventory', view: 'physical-inventory', title: 'Periodic Physical Inventory' },
          { label: 'Suppliers', view: 'suppliers', title: 'Suppliers' }
        ]},
        { title: 'Procurement', items: [
          { label: 'Purchase Requests', view: 'purchase-requests', title: 'Purchase Requests' },
          { label: 'RFQs', view: 'rfqs', title: 'Requests for Quotation' },
          { label: 'Deliveries', view: 'deliveries', title: 'Deliveries' },
          { label: 'Invoices', view: 'invoices', title: 'Invoices' }
        ]}
      ],
      admin: [
        { title: 'Overview', items: [{ label: 'Dashboard', view: 'dashboard', title: 'Dashboard' }] },
        { title: 'Administration', items: [
          { label: 'Students', view: 'students', title: 'Student Records' },
          { label: 'Classes & Staff', view: 'classes', title: 'Classes & Staff' },
          { label: 'Activity & Year Planning', view: 'planning', title: 'Activity & Start-of-Year Planning' },
          { label: 'Reports & Budget', view: 'reports', title: 'Reports & Budget' }
        ]}
      ],
      driver: [
        { title: 'Overview', items: [{ label: 'Dashboard', view: 'dashboard', title: 'Dashboard' }] },
        { title: 'Transport', items: [
          { label: 'My Routes', view: 'my-routes', title: 'My Routes' },
          { label: 'Trips', view: 'trips', title: 'Trips' },
          { label: 'Incidents', view: 'incidents', title: 'Incidents' },
          { label: 'Maintenance', view: 'maintenance', title: 'Maintenance' },
          { label: 'My Vehicle', view: 'vehicle', title: 'My Vehicle' }
        ]}
      ],
      supplier: [
        { title: 'Overview', items: [{ label: 'Dashboard', view: 'dashboard', title: 'Dashboard' }] },
        { title: 'Sales', items: [
          { label: 'RFQs', view: 'rfqs', title: 'Requests for Quotation' },
          { label: 'Purchase Orders', view: 'purchase-orders', title: 'Purchase Orders' },
          { label: 'Deliveries', view: 'deliveries', title: 'Deliveries' },
          { label: 'Invoices', view: 'invoices', title: 'Invoices' }
        ]}
      ]
    };
    return map[role] || [];
  },

  // Navigate (helper).
  navigate(view, title) {
    this._view = view;
    document.getElementById('page-title').textContent = title || 'Dashboard';
    this.renderSidebar();
    const routes = {
      dashboard: () => this.renderDashboard(),
      students: () => this.renderStudents(),
      classes: () => this.renderClasses(),
      staff: () => this.renderStaff(),
      planning: () => this.renderPlanning(),
      items: () => this.renderItems(),
      stock: () => this.renderStock(),
      'physical-inventory': () => this.renderPhysicalInventory(),
      suppliers: () => this.renderSuppliers(),
      'purchase-requests': () => this.renderPurchaseRequests(),
      rfqs: () => this.renderRFQs(),
      quotations: () => this.renderQuotations(),
      'purchase-orders': () => this.renderPurchaseOrders(),
      deliveries: () => this.renderDeliveries(),
      invoices: () => this.renderInvoices(),
      routes: () => this.renderRoutes(),
      'my-routes': () => this.renderMyRoutes(),
      trips: () => this.renderTrips(),
      incidents: () => this.renderIncidents(),
      maintenance: () => this.renderMaintenance(),
      vehicle: () => this.renderVehicle(),
      reports: () => this.renderReports(),
      audit: () => this.renderAudit()
    };
    if (routes[view]) routes[view]();
    this.toggleSidebar(false);
  },

  // Reset all data.
  async resetAllData() {
    this.confirmDialog('Reset Demo Data', 'This will erase local changes and restore initial demo data.', async () => {
      await DataStore.reset();
      Auth.currentUser = null;
      Auth.showLogin();
      this.toast('Demo data reset.', 'success');
    }, 'Reset Data', 'btn-danger');
  }
};
