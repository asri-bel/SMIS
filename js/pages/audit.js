/* ==========================================================
   FILE: js/pages/audit.js
   PAGE: AUDIT LOG  (view id: audit)
   Sidebar: "Audit Log" | Role: principal
   Read-only history of important actions.
   
   Adds its functions to the global UI object (see js/core/ui-core.js).
   ========================================================== */

Object.assign(UI, {
  // ============ AUDIT LOG ============
  renderAudit() {
    const d = DataStore.get();
    document.getElementById('main-content').innerHTML = `
      <div class="card">
        <div class="card-header"><h3>Audit Log</h3></div>
        <div class="card-body">
          <table><thead><tr><th>Time</th><th>User</th><th>Action</th><th>Entity</th><th>Details</th></tr></thead><tbody>
            ${d.auditLog.map(a => `<tr><td>${Security.esc(new Date(a.timestamp).toLocaleString())}</td><td>${Security.esc(a.user)}</td><td><span class="badge badge-info">${Security.esc(a.action)}</span></td><td>${Security.esc(a.entity)} (${Security.esc(a.entityId)})</td><td>${Security.esc(a.details)}</td></tr>`).join('')}
          </tbody></table>
        </div>
      </div>
    `;
  }
});
