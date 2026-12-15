/* ==========================================================
   FILE: js/pages/dashboard.js
   PAGE: DASHBOARD  (view id: dashboard)
   Sidebar: "Dashboard" | Roles: ALL (content changes per role)
   Summary cards, alerts and shortcuts. Helper functions daysUntil /
   timeRemaining / docStatus are used for document expiry badges.
   
   Adds its functions to the global UI object (see js/core/ui-core.js).
   ========================================================== */

Object.assign(UI, {
  // ============ DASHBOARD ============
  renderDashboard() {
    const role = Auth.currentUser.role;
    const el = document.getElementById('main-content');
    const d = DataStore.get();

    if (role === 'principal') {
      const pendingPR = d.purchaseRequests.filter(p => p.status === 'pending').length;
      const openRFQs = d.rfqs.filter(r => r.status === 'open').length;
      const pendingInv = d.invoices.filter(i => i.status === 'matched').length;
      const avail = Math.max(0, d.budget.total - d.budget.spent - d.budget.committed);
      const pct = Math.min(100, Math.round(((d.budget.spent + d.budget.committed) / d.budget.total) * 100));
      el.innerHTML = `
        <div class="stats-grid">
          <div class="stat-card blue"><div class="value">${pendingPR}</div><div class="label">Pending Requests</div></div>
          <div class="stat-card orange"><div class="value">${openRFQs}</div><div class="label">Open RFQs</div></div>
          <div class="stat-card green"><div class="value">${pendingInv}</div><div class="label">Invoices to Validate</div></div>
          <div class="stat-card red"><div class="value">${this.fmtDa(avail)}</div><div class="label">Available Budget</div></div>
        </div>
        ${pct >= 90 ? `<div class="alert alert-danger"><strong>Budget Warning:</strong> Total budget utilization is at ${pct}% (>= 90% threshold).</div>` : ''}
        <div class="card">
          <div class="card-header"><h3>Budget Overview <span class="text-xs font-normal text-slate-500">(Updated: ${Security.esc(d.budget.lastUpdated)})</span></h3></div>
          <div class="card-body">
            <div class="flex justify-between text-xs mb-2">
              <span>Total: ${this.fmtDa(d.budget.total)}</span>
              <span>Spent: ${this.fmtDa(d.budget.spent)} | Committed: ${this.fmtDa(d.budget.committed)} (${pct}%)</span>
            </div>
            <div class="progress-bar"><div class="fill" style="width:${pct}%;background:${pct >= 90 ? 'var(--danger)' : 'var(--primary)'};"></div></div>
          </div>
        </div>
        <div class="card">
          <div class="card-header"><h3>Pending Approvals</h3><button type="button" class="btn btn-outline btn-sm" onclick="UI.navigate('purchase-requests','Purchase Requests')">View All</button></div>
          <div class="card-body">
            ${d.purchaseRequests.filter(p => p.status === 'pending').map(p => `
              <div class="flex items-center justify-between py-2.5 border-b border-slate-100 last:border-none">
                <div><strong>${Security.esc(p.title)}</strong><div class="text-xs text-slate-500">${Security.esc(p.date)} — ${this.fmtDaExact(p.total)}</div></div>
                <button type="button" class="btn btn-primary btn-sm" onclick="UI.openPRApproval('${p.id}')">Review</button>
              </div>
            `).join('') || '<div class="empty-state">No pending approvals</div>'}
          </div>
        </div>
      `;
    } else if (role === 'inventory') {
      const low = d.items.filter(i => i.active !== false && i.type !== 'durable' && i.qty <= i.minStock);
      const expiring = d.items.filter(i => i.active !== false && i.type === 'perishable' && this.daysUntil(i.expiry) <= 30);
      const delCount = d.deliveries.filter(x => !x.inspected).length;
      const invCount = d.invoices.filter(x => x.status === 'to_match').length;
      el.innerHTML = `
        <div class="stats-grid">
          <div class="stat-card red"><div class="value">${low.length + expiring.length}</div><div class="label">Active Stock &amp; Expiry Alerts</div></div>
          <div class="stat-card blue"><div class="value">${delCount}</div><div class="label">Deliveries to Inspect</div></div>
          <div class="stat-card green"><div class="value">${invCount}</div><div class="label">Invoices to Match</div></div>
        </div>
        <div class="card">
          <div class="card-header"><h3>Low Stock &amp; Near-Expiry Alerts</h3><button type="button" class="btn btn-outline btn-sm" onclick="UI.navigate('items','Item Catalogue & Alerts')">Manage Items</button></div>
          <div class="card-body">
            ${low.map(i => `
              <div class="flex items-center justify-between py-2 border-b border-slate-100 last:border-none">
                <div><strong>${Security.esc(i.name)}</strong><div class="text-xs text-slate-500">${i.qty} ${Security.esc(i.unit)} remaining (min: ${i.minStock})</div></div>
                <span class="badge badge-danger">Low Stock</span>
              </div>
            `).join('')}
            ${expiring.map(i => `
              <div class="flex items-center justify-between py-2 border-b border-slate-100 last:border-none">
                <div><strong>${Security.esc(i.name)}</strong><div class="text-xs text-slate-500">Batch ${Security.esc(i.batch || 'N/A')} — Expires ${Security.esc(i.expiry)}</div></div>
                <span class="badge badge-warning">Expiring Soon</span>
              </div>
            `).join('')}
            ${(!low.length && !expiring.length) ? '<div class="empty-state">All stock levels and expiry dates are healthy</div>' : ''}
          </div>
        </div>
      `;
    } else if (role === 'admin') {
      el.innerHTML = `
        <div class="stats-grid">
          <div class="stat-card blue"><div class="value">${d.students.length}</div><div class="label">Total Students</div></div>
          <div class="stat-card green"><div class="value">${d.students.filter(s => s.transport).length}</div><div class="label">Transport Students</div></div>
          <div class="stat-card orange"><div class="value">${d.classes.filter(c => c.active !== false).length}</div><div class="label">Active Classes</div></div>
        </div>
        <div class="card">
          <div class="card-header"><h3>Quick Actions</h3></div>
          <div class="card-body flex gap-3 flex-wrap">
            <button type="button" class="btn btn-primary" onclick="UI.openStudentForm()">Register Student</button>
            <button type="button" class="btn btn-outline" onclick="UI.openAdminListsModal()">Generate Lists</button>
            <button type="button" class="btn btn-outline" onclick="UI.navigate('reports','Reports & Budget')">View Reports</button>
          </div>
        </div>
      `;
    } else if (role === 'driver') {
      const v = d.vehicles[0];
      const myRoutes = d.routes.filter(r => r.driverId === Auth.currentUser.id);
      const unacked = myRoutes.filter(r => r.modifiedAlert && !r.acknowledgedByDriver).length;
      el.innerHTML = `
        <div class="stats-grid">
          <div class="stat-card blue"><div class="value">${myRoutes.length}</div><div class="label">Assigned Routes</div></div>
          <div class="stat-card ${unacked ? 'red' : 'green'}"><div class="value">${unacked}</div><div class="label">Pending Route Acks</div></div>
          <div class="stat-card orange"><div class="value">${d.maintenanceRequests.length}</div><div class="label">Maintenance Requests</div></div>
        </div>
        <div class="card">
          <div class="card-header"><h3>Vehicle — ${Security.esc(v.reg)}</h3></div>
          <div class="card-body">
            <p class="text-xs text-slate-600 mb-3">Mileage: <strong>${v.mileage.toLocaleString()} km</strong> • Condition: <strong>${Security.esc(v.condition)}</strong></p>
            ${v.docs.map(doc => {
              const st = this.docStatus(doc.expiry);
              return `<div class="flex justify-between py-1.5 border-b border-slate-100 text-xs"><span>${Security.esc(doc.name)}</span><span class="badge ${st.badge}">${st.label} (${Security.esc(doc.expiry)})</span></div>`;
            }).join('')}
          </div>
        </div>
      `;
    } else if (role === 'supplier') {
      const open = d.rfqs.filter(r => r.status === 'open');
      el.innerHTML = `
        <div class="stats-grid">
          <div class="stat-card blue"><div class="value">${open.length}</div><div class="label">Open RFQs</div></div>
          <div class="stat-card green"><div class="value">${d.purchaseOrders.length}</div><div class="label">Purchase Orders</div></div>
          <div class="stat-card orange"><div class="value">${d.invoices.length}</div><div class="label">Invoices</div></div>
        </div>
        <div class="card">
          <div class="card-header"><h3>Open RFQs</h3></div>
          <div class="card-body">
            ${open.map(r => `
              <div class="flex items-center justify-between py-2.5 border-b border-slate-100 last:border-none">
                <div><strong>${Security.esc(r.title)}</strong><div class="text-xs text-slate-500">Deadline: ${Security.esc(r.deadline)} • Remaining: ${this.timeRemaining(r.deadline)}</div></div>
                <button type="button" class="btn btn-primary btn-sm" onclick="UI.openQuotationForm('${r.id}')">Submit Quote</button>
              </div>
            `).join('') || '<div class="empty-state">No open RFQs</div>'}
          </div>
        </div>
      `;
    }
  },

  // Days until.
  daysUntil(dateStr) {
    if (!dateStr) return 9999;
    const diff = new Date(dateStr).getTime() - Date.now();
    return Math.ceil(diff / 86400000);
  },

  // Time remaining.
  timeRemaining(dateStr) {
    const d = this.daysUntil(dateStr);
    if (d < 0) return 'Expired';
    if (d === 0) return 'Due today';
    return `${d} day(s) left`;
  },

  // Doc status.
  docStatus(expiryStr) {
    const days = this.daysUntil(expiryStr);
    if (days < 0) return { code: 'expired', label: 'Expired', badge: 'badge-danger' };
    if (days <= 30) return { code: 'warning', label: 'Expiring Soon', badge: 'badge-warning' };
    return { code: 'valid', label: 'Valid', badge: 'badge-success' };
  }
});
