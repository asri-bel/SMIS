/* ==========================================================
   FILE: js/pages/routes.js
   PAGE: TRANSPORT ROUTES  (view id: routes)
   Sidebar: "Routes" | Role: principal
   Create/edit routes and approve them.
   
   Adds its functions to the global UI object (see js/core/ui-core.js).
   ========================================================== */

Object.assign(UI, {
  // ============ TRANSPORT (UC1–UC5) ============
  renderRoutes() {
    const d = DataStore.get();
    const isPrincipal = Auth.currentUser.role === 'principal';
    document.getElementById('main-content').innerHTML = `
      <div class="card">
        <div class="card-header">
          <h3>Transport Routes</h3>
          ${isPrincipal ? `<button type="button" class="btn btn-primary" onclick="UI.openRouteForm()">Create Route</button>` : ''}
        </div>
        <div class="card-body">
          <table><thead><tr><th>Route</th><th>Schedule</th><th>Vehicle</th><th>Stops</th><th>Status</th>${isPrincipal ? '<th>Actions</th>' : ''}</tr></thead><tbody>
            ${d.routes.map(r => {
              const v = d.vehicles.find(x => x.id === r.vehicleId);
              return `<tr class="${r.suspended ? 'row-danger' : ''}">
                <td><strong>${Security.esc(r.name)}</strong>${r.suspended ? `<div class="text-xs text-red-700">Suspended: ${Security.esc(r.suspendReason)}</div>` : ''}</td>
                <td>${Security.esc(r.day)}</td>
                <td>${v ? Security.esc(v.reg) : '—'}</td>
                <td>${r.stops.map(s => `${Security.esc(s.name)} (${Security.esc(s.time)})`).join(' → ')}</td>
                <td><span class="badge ${r.suspended ? 'badge-danger' : r.status === 'approved' ? 'badge-success' : 'badge-warning'}">${r.suspended ? 'suspended' : r.status}</span></td>
                ${isPrincipal ? `<td class="table-actions">
                  <button type="button" class="btn btn-outline btn-sm" onclick="UI.openRouteForm('${r.id}')">Edit</button>
                  ${r.status !== 'approved' ? `<button type="button" class="btn btn-success btn-sm" onclick="UI.approveRoute('${r.id}')">Approve</button>` : ''}
                </td>` : ''}
              </tr>`;
            }).join('')}
          </tbody></table>
        </div>
      </div>
    `;
  },

  // Opens the "route" popup form.
  openRouteForm(routeId = null) {
    const d = DataStore.get();
    const r = routeId ? d.routes.find(x => x.id === routeId) : null;
    const stopsText = r ? r.stops.map(s => `${s.name} @ ${s.time}`).join(', ') : 'Oak Street @ 07:00, Pine Road @ 07:15';
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal">
        <div class="modal-header"><h3>${r ? 'Edit Route' : 'Create Route'}</h3><button type="button" class="close-btn" onclick="this.closest('.modal-overlay').remove()">&times;</button></div>
        <div class="modal-body">
          <div id="rf-err"></div>
          <div class="form-row">
            <div class="form-group"><label>Route Name <span class="req-star">*</span></label><input id="rf-n" class="form-control" value="${Security.esc(r ? r.name : '')}"></div>
            <div class="form-group"><label>Vehicle <span class="req-star">*</span></label><select id="rf-v" class="form-control">${d.vehicles.map(v => `<option value="${v.id}" ${r && r.vehicleId === v.id ? 'selected' : ''}>${Security.esc(v.reg)} (Cap: ${v.capacity})</option>`).join('')}</select></div>
          </div>
          <div class="form-group"><label>Stops &amp; Times (e.g. Stop A @ 07:00, Stop B @ 07:15) <span class="req-star">*</span></label><input id="rf-s" class="form-control" value="${Security.esc(stopsText)}"></div>
          ${r ? `<div class="form-group"><label>Modification Summary for Driver <span class="req-star">*</span></label><input id="rf-mod" class="form-control" value="${Security.esc(r.modificationSummary || 'Schedule/stop updated')}" placeholder="Explain changes"></div>` : ''}
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-outline" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
          <button type="button" class="btn btn-primary" onclick="UI.saveRoute(${routeId ? `'${routeId}'` : 'null'})">Save Route</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  },

  // Validates the form, saves route in DataStore, writes audit/notification, refreshes page.
  saveRoute(routeId) {
    const d = DataStore.get();
    const name = document.getElementById('rf-n').value.trim();
    const vehId = document.getElementById('rf-v').value;
    const stopsRaw = document.getElementById('rf-s').value.trim();
    const modSum = document.getElementById('rf-mod')?.value.trim() || 'Route schedule updated';
    if (!name || !stopsRaw) { this.toast('Route name and stops are required.', 'danger'); return; }

    const v = d.vehicles.find(x => x.id === vehId);
    const expiredDocs = (v?.docs || []).filter(doc => this.daysUntil(doc.expiry) < 0);
    if (expiredDocs.length) {
      document.getElementById('rf-err').innerHTML = `<div class="alert alert-danger"><strong>Vehicle Document Expired (E3):</strong> ${Security.esc(v.reg)} has expired ${expiredDocs.map(x => x.name).join(', ')}. Renew documents or assign a compliant vehicle.</div>`;
      return;
    }

    const parsedStops = stopsRaw.split(',').map(part => {
      const [nm, tm] = part.split('@').map(s => (s || '').trim());
      return { name: nm || 'Stop', time: tm || '07:30', students: [] };
    });

    this.confirmDialog('Save Route', `Save route "${name}"?`, async () => {
      if (DataStore.online) {
        try {
          if (routeId) {
            await ApiClient.post('transport.php', 'updateRoute', { id: routeId, name, vehicleId: vehId, stops: parsedStops, modificationSummary: modSum });
          } else {
            await ApiClient.post('transport.php', 'createRoute', { name, vehicleId: vehId, driverId: 'u4', day: 'Monday-Friday', status: 'pending_approval', suspended: false, stops: parsedStops });
          }
          await DataStore.refresh();
          document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
          this.renderRoutes();
          this.updateNotifCount();
          this.toast('Route saved.', 'success');
          return;
        } catch (err) {
          this.toast(err.message || 'Could not save.', 'danger');
          return;
        }
      }
      if (routeId) {
        const r = d.routes.find(x => x.id === routeId);
        r.name = name;
        r.vehicleId = vehId;
        r.stops = parsedStops;
        r.modifiedAlert = true;
        r.modificationSummary = modSum;
        r.acknowledgedByDriver = false;
        DataStore.notify('driver', `Route ${r.id} (${name}) modified — acknowledge before starting trip`, 'warning');
      } else {
        const nr = { id: 'RT' + String(d.routes.length + 1).padStart(3, '0'), name, driverId: 'u4', vehicleId: vehId, stops: parsedStops, status: 'pending_approval', day: 'Monday-Friday', suspended: false, suspendReason: '', modifiedAlert: true, modificationSummary: 'New route assigned', acknowledgedByDriver: false };
        d.routes.push(nr);
        DataStore.notify('driver', `New route ${nr.id} (${name}) assigned — acknowledge before starting trip`, 'info');
      }
      DataStore.save();
      document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
      this.renderRoutes();
      this.updateNotifCount();
      this.toast('Route saved.', 'success');
    });
  },

  // Approve route.
  approveRoute(id) {
    this.confirmDialog('Approve Route', `Approve route ${id}?`, async () => {
      if (DataStore.online) {
        try {
          await ApiClient.post('transport.php', 'setRouteStatus', { id, status: 'approved' });
          await DataStore.refresh();
          this.renderRoutes();
          this.toast('Route approved.', 'success');
          return;
        } catch (err) {
          this.toast(err.message || 'Could not approve.', 'danger');
          return;
        }
      }
      const r = DataStore.get().routes.find(x => x.id === id);
      if (!r) return;
      r.status = 'approved';
      r.suspended = false;
      DataStore.save();
      this.renderRoutes();
      this.toast('Route approved.', 'success');
    });
  }
});
