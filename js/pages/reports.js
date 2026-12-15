/* ==========================================================
   FILE: js/pages/reports.js
   PAGE: REPORTS & BUDGET  (view id: reports)
   Sidebar: "Reports & Budget" | Roles: principal, admin
   Report types (enrolment, budget ...), drill-down, export.
   
   Adds its functions to the global UI object (see js/core/ui-core.js).
   ========================================================== */

Object.assign(UI, {
  // ============ REPORTS & BUDGET (UC4) ============
  renderReports() {
    const d = DataStore.get();
    const pctTotal = Math.min(100, Math.round(((d.budget.spent + d.budget.committed) / d.budget.total) * 100));
    let contentHtml = '';

    if (this._reportType === 'enrolment') {
      contentHtml = `
        <table><thead><tr><th>Class</th><th>Level</th><th>Enrolled</th><th>Capacity</th><th>Action</th></tr></thead><tbody>
          ${d.classes.map(c => {
            const cnt = d.students.filter(s => s.classId === c.id).length;
            return `<tr><td><strong>${Security.esc(c.name)}</strong></td><td>${Security.esc(c.level)}</td><td>${cnt}</td><td>${c.capacity || 25}</td><td><button type="button" class="btn btn-outline btn-sm" onclick="UI.drillDown('class', '${c.id}')">Drill Down</button></td></tr>`;
          }).join('')}
        </tbody></table>
      `;
    } else if (this._reportType === 'expenditure') {
      const cats = Object.entries(d.budget.categories || {});
      contentHtml = `
        <table><thead><tr><th>Category</th><th>Allocated</th><th>Spent</th><th>Utilization</th><th>Drill Down</th></tr></thead><tbody>
          ${cats.map(([cat, info]) => {
            const p = info.allocated ? Math.round((info.spent / info.allocated) * 100) : 0;
            return `<tr class="${p >= 90 ? 'row-danger' : p >= 75 ? 'row-warning' : ''}">
              <td><strong>${Security.esc(cat)}</strong></td>
              <td>${this.fmtDa(info.allocated)}</td>
              <td>${this.fmtDa(info.spent)}</td>
              <td><span class="badge ${p >= 90 ? 'badge-danger' : p >= 75 ? 'badge-warning' : 'badge-success'}">${p}%</span></td>
              <td><button type="button" class="btn btn-outline btn-sm" onclick="UI.drillDown('category', '${Security.esc(cat)}')">View Requests</button></td>
            </tr>`;
          }).join('')}
        </tbody></table>
      `;
    } else if (this._reportType === 'consumption_years' || this._reportType === 'year_comparison') {
      const yrs = d.academicYears;
      contentHtml = `
        <table><thead><tr><th>Academic Year</th><th>Enrolment</th><th>Stock Consumption (Units)</th><th>Expenditure (DA)</th></tr></thead><tbody>
          ${yrs.map(y => {
            const m = d.yearMetrics[y] || { enrolment: 0, consumptionUnits: 0, expenditure: 0 };
            return `<tr><td><strong>${Security.esc(y)}</strong></td><td>${m.enrolment}</td><td>${m.consumptionUnits}</td><td>${this.fmtDa(m.expenditure)}</td></tr>`;
          }).join('')}
        </tbody></table>
      `;
    } else if (this._reportType === 'pending_requests') {
      const pend = d.purchaseRequests.filter(p => p.status === 'pending' || p.status === 'draft');
      contentHtml = pend.length ? `<table><thead><tr><th>ID</th><th>Title</th><th>Category</th><th>Amount</th><th>Status</th></tr></thead><tbody>
        ${pend.map(p => `<tr><td>${Security.esc(p.id)}</td><td>${Security.esc(p.title)}</td><td>${Security.esc(p.category || 'General')}</td><td>${this.fmtDaExact(p.total)}</td><td><span class="badge badge-warning">${Security.esc(p.status)}</span></td></tr>`).join('')}
      </tbody></table>` : '<div class="empty-state">No pending requests.</div>';
    } else {
      const cats = Object.entries(d.budget.categories || {});
      contentHtml = `
        ${pctTotal >= 90 ? `<div class="alert alert-danger"><strong>Alert:</strong> Overall budget consumption is ${pctTotal}% (>= 90%).</div>` : ''}
        <div class="alert">Overall Budget: <strong>${this.fmtDa(d.budget.total)}</strong> • Spent: <strong>${this.fmtDa(d.budget.spent)}</strong> • Committed: <strong>${this.fmtDa(d.budget.committed)}</strong> (${pctTotal}%)</div>
        <table><thead><tr><th>Budget Line</th><th>Allocated</th><th>Spent</th><th>Remaining</th><th>% Used</th></tr></thead><tbody>
          ${cats.map(([cat, info]) => {
            const p = info.allocated ? Math.round((info.spent / info.allocated) * 100) : 0;
            return `<tr class="${p >= 90 ? 'row-danger' : ''}">
              <td><strong>${Security.esc(cat)}</strong> ${p >= 90 ? '<span class="badge badge-danger">>= 90%</span>' : ''}</td>
              <td>${this.fmtDa(info.allocated)}</td>
              <td>${this.fmtDa(info.spent)}</td>
              <td>${this.fmtDa(Math.max(0, info.allocated - info.spent))}</td>
              <td>${p}%</td>
            </tr>`;
          }).join('')}
        </tbody></table>
      `;
    }

    document.getElementById('main-content').innerHTML = `
      <div class="card">
        <div class="card-header">
          <h3>Reports &amp; Budget (UC4) <span class="text-xs font-normal text-slate-500">• Last updated: ${Security.esc(d.budget.lastUpdated)}</span></h3>
          <div class="flex gap-2 flex-wrap">
            <button type="button" class="btn btn-outline btn-sm" onclick="UI.exportCsv('smis_report.csv', ['Metric','Value'], [['Budget Total', '${d.budget.total}'], ['Spent', '${d.budget.spent}'], ['Committed', '${d.budget.committed}']])">Export CSV</button>
            <button type="button" class="btn btn-outline btn-sm" onclick="window.print()">Print / PDF</button>
          </div>
        </div>
        <div class="card-body">
          <div class="tab-bar">
            <button type="button" class="tab-btn ${this._reportType === 'enrolment' ? 'active' : ''}" onclick="UI._reportType='enrolment';UI.renderReports()">Enrolment by Class</button>
            <button type="button" class="tab-btn ${this._reportType === 'expenditure' ? 'active' : ''}" onclick="UI._reportType='expenditure';UI.renderReports()">Expenditure by Category</button>
            <button type="button" class="tab-btn ${this._reportType === 'consumption_years' ? 'active' : ''}" onclick="UI._reportType='consumption_years';UI.renderReports()">Consumption by Year</button>
            <button type="button" class="tab-btn ${this._reportType === 'year_comparison' ? 'active' : ''}" onclick="UI._reportType='year_comparison';UI.renderReports()">Compare Years</button>
            <button type="button" class="tab-btn ${this._reportType === 'pending_requests' ? 'active' : ''}" onclick="UI._reportType='pending_requests';UI.renderReports()">Pending Requests</button>
            <button type="button" class="tab-btn ${this._reportType === 'budget_status' ? 'active' : ''}" onclick="UI._reportType='budget_status';UI.renderReports()">Budget Status</button>
          </div>
          ${contentHtml}
          <div id="report-drilldown" class="mt-4"></div>
        </div>
      </div>
    `;
  },

  // Drill down.
  drillDown(kind, key) {
    const d = DataStore.get();
    const box = document.getElementById('report-drilldown');
    if (!box) return;
    if (kind === 'class') {
      const c = d.classes.find(x => x.id === key);
      const list = d.students.filter(s => s.classId === key);
      box.innerHTML = `<div class="p-3 rounded-lg border border-slate-200 bg-slate-50 text-xs"><strong>Drill-Down — ${Security.esc(c?.name || key)}:</strong> ${list.map(s => `${Security.esc(s.firstName)} ${Security.esc(s.lastName)} (${Security.esc(s.id)})`).join(', ') || 'No students'}</div>`;
    } else {
      const reqs = d.purchaseRequests.filter(p => (p.category || 'General') === key);
      box.innerHTML = `<div class="p-3 rounded-lg border border-slate-200 bg-slate-50 text-xs"><strong>Drill-Down — Category "${Security.esc(key)}":</strong> ${reqs.map(r => `${Security.esc(r.id)}: ${Security.esc(r.title)} ($${r.total}) [${Security.esc(r.status)}]`).join(' | ') || 'No purchase requests in this category'}</div>`;
    }
  }
});
