/* ==========================================================
   FILE: js/pages/vehicle.js
   PAGE: MY VEHICLE  (view id: vehicle)
   Sidebar: "My Vehicle" | Role: driver
   Vehicle details for the logged-in driver.
   
   Adds its functions to the global UI object (see js/core/ui-core.js).
   ========================================================== */

Object.assign(UI, {
  // Draws the vehicle page/section into #main-content.
  renderVehicle() {
    const d = DataStore.get();
    const v = d.vehicles[0];
    document.getElementById('main-content').innerHTML = `
      <div class="card">
        <div class="card-header"><h3>Vehicle &amp; Documents — ${Security.esc(v.reg)}</h3></div>
        <div class="card-body">
          <p class="text-xs text-slate-600 mb-4">Capacity: <strong>${v.capacity}</strong> • Mileage: <strong>${v.mileage.toLocaleString()} km</strong> • Condition: <strong>${Security.esc(v.condition)}</strong></p>
          <h4 class="text-xs font-bold uppercase text-slate-500 mb-2">Regulatory Documents</h4>
          <table><thead><tr><th>Document</th><th>Expiry</th><th>Status</th></tr></thead><tbody>
            ${v.docs.map(doc => {
              const st = this.docStatus(doc.expiry);
              return `<tr class="${st.code === 'expired' ? 'row-danger' : st.code === 'warning' ? 'row-warning' : ''}">
                <td><strong>${Security.esc(doc.name)}</strong></td>
                <td>${Security.esc(doc.expiry)}</td>
                <td><span class="badge ${st.badge}">${st.label}</span></td>
              </tr>`;
            }).join('')}
          </tbody></table>
          <h4 class="text-xs font-bold uppercase text-slate-500 mt-6 mb-2">Maintenance History</h4>
          ${(v.maintenanceHistory || []).length ? `<table><thead><tr><th>Date</th><th>Type</th><th>Detail</th><th>Consumable</th></tr></thead><tbody>
            ${v.maintenanceHistory.map(m => `<tr><td>${Security.esc(m.date)}</td><td>${Security.esc(m.type)}</td><td>${Security.esc(m.detail)}</td><td>${Security.esc(m.consumable || '—')}</td></tr>`).join('')}
          </tbody></table>` : '<div class="empty-state">No maintenance history.</div>'}
        </div>
      </div>
    `;
  }
});
