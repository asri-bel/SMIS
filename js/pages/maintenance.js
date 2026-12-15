/* ==========================================================
   FILE: js/pages/maintenance.js
   PAGE: MAINTENANCE & REPLACEMENTS  (view id: maintenance)
   Sidebar: "Maintenance" | Roles: principal, driver
   Request maintenance, approve/reject, complete it.
   
   Adds its functions to the global UI object (see js/core/ui-core.js).
   ========================================================== */

Object.assign(UI, {
  // Draws the maintenance page/section into #main-content.
  renderMaintenance() {
    const d = DataStore.get();
    const role = Auth.currentUser.role;
    document.getElementById('main-content').innerHTML = `
      <div class="card">
        <div class="card-header">
          <h3>Maintenance &amp; Equipment Replacements (UC5)</h3>
          <div class="flex gap-2">
            ${role === 'driver' ? `<button type="button" class="btn btn-primary" onclick="UI.openMaintenanceForm('vehicle')">Request Vehicle Maintenance</button>` : ''}
            ${role === 'principal' ? `<button type="button" class="btn btn-outline" onclick="UI.openMaintenanceForm('equipment')">Equipment Maintenance / Replacement</button>` : ''}
          </div>
        </div>
        <div class="card-body">
          <table><thead><tr><th>ID</th><th>Asset</th><th>Type</th><th>Description</th><th>Est. Cost</th><th>Status</th>${role === 'principal' ? '<th>Actions</th>' : ''}</tr></thead><tbody>
            ${d.maintenanceRequests.map(mr => `<tr>
              <td>${Security.esc(mr.id)}</td>
              <td>${Security.esc(mr.vehicleId)}</td>
              <td>${Security.esc(mr.type)} ${mr.immobilized ? '<span class="badge badge-danger">Immobilized</span>' : ''}</td>
              <td><strong>${Security.esc(mr.description)}</strong>${mr.decisionComment ? `<div class="text-xs text-slate-500">Note: ${Security.esc(mr.decisionComment)}</div>` : ''}</td>
              <td>${this.fmtDaExact(mr.estimatedCost || 0)}</td>
              <td><span class="badge ${mr.status === 'authorized' || mr.status === 'completed' ? 'badge-success' : mr.status === 'rejected' ? 'badge-danger' : 'badge-warning'}">${Security.esc(mr.status)}</span></td>
              ${role === 'principal' ? `<td class="table-actions">
                ${mr.status === 'pending_authorization' ? `<button type="button" class="btn btn-success btn-sm" onclick="UI.decideMaintenance('${mr.id}', 'authorized')">Authorize</button><button type="button" class="btn btn-danger btn-sm" onclick="UI.decideMaintenance('${mr.id}', 'rejected')">Reject</button>` : ''}
                ${mr.status === 'authorized' ? `<button type="button" class="btn btn-primary btn-sm" onclick="UI.openCompleteMaintenanceModal('${mr.id}')">Complete</button>` : ''}
              </td>` : ''}
            </tr>`).join('')}
          </tbody></table>
        </div>
      </div>
    `;
  },

  // Opens the "maintenance" popup form.
  openMaintenanceForm(mode = 'vehicle') {
    const d = DataStore.get();
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal">
        <div class="modal-header"><h3>${mode === 'equipment' ? 'Equipment Maintenance / Replacement (A3)' : 'Request Vehicle Maintenance'}</h3><button type="button" class="close-btn" onclick="this.closest('.modal-overlay').remove()">&times;</button></div>
        <div class="modal-body">
          <div class="form-row-3">
            <div class="form-group"><label>${mode === 'equipment' ? 'Durable Equipment' : 'Vehicle'} <span class="req-star">*</span></label>
              <select id="mf-v" class="form-control">
                ${mode === 'equipment'
                  ? d.items.filter(i => i.type === 'durable').map(i => `<option value="${i.id}">${Security.esc(i.name)} (${Security.esc(i.inventoryNo || i.code)})</option>`).join('')
                  : d.vehicles.map(v => `<option value="${v.id}">${Security.esc(v.reg)} (${v.mileage} km)</option>`).join('')}
              </select>
            </div>
            <div class="form-group"><label>Type <span class="req-star">*</span></label><select id="mf-t" class="form-control"><option>Routine</option><option>Repair</option><option>Replacement</option></select></div>
            <div class="form-group"><label>Estimated Cost (DA) <span class="req-star">*</span></label><input type="number" step="0.01" id="mf-c" class="form-control" value="250"></div>
          </div>
          <div class="form-group"><label>Description &amp; Mileage / Condition <span class="req-star">*</span></label><textarea id="mf-d" class="form-control"></textarea></div>
          ${mode === 'vehicle' ? `<label class="flex items-center gap-2 text-xs text-red-700 font-semibold"><input type="checkbox" id="mf-imm"> Vehicle immobilized / unsafe to operate (A2)</label>` : ''}
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-outline" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
          <button type="button" class="btn btn-primary" onclick="UI.saveMaintenanceRequest('${mode}')">Submit Request</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  },

  // Validates the form, saves maintenance request in DataStore, writes audit/notification, refreshes page.
  saveMaintenanceRequest(mode) {
    const d = DataStore.get();
    const assetId = document.getElementById('mf-v').value;
    const type = document.getElementById('mf-t').value;
    const cost = Number(document.getElementById('mf-c').value) || 0;
    const desc = document.getElementById('mf-d').value.trim();
    const imm = !!document.getElementById('mf-imm')?.checked;
    if (!desc) { this.toast('Description is required (E1).', 'danger'); return; }

    this.confirmDialog('Submit Maintenance Request', `Submit ${type} request for ${assetId} (${this.fmtDaExact(cost)})?`, async () => {
      if (DataStore.online) {
        try {
          await ApiClient.post('maintenance.php', 'create', {
            assetType: mode,
            vehicleId: mode === 'vehicle' ? assetId : null,
            assetId: mode === 'equipment' ? assetId : null,
            type,
            description: desc,
            urgency: imm ? 'High' : 'Medium',
            estimatedCost: cost,
            immobilized: imm
          });
          await DataStore.refresh();
          document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
          this.renderMaintenance();
          this.updateNotifCount();
          this.toast('Maintenance request submitted.', 'success');
          return;
        } catch (err) {
          this.toast(err.message || 'Could not submit request.', 'danger');
          return;
        }
      }
      const mr = {
        id: 'MR' + String(d.maintenanceRequests.length + 1).padStart(3, '0'),
        vehicleId: assetId,
        assetType: mode,
        driverId: Auth.currentUser.id,
        type,
        description: desc,
        urgency: imm ? 'High' : 'Medium',
        estimatedCost: cost,
        status: 'pending_authorization',
        decisionComment: '',
        date: new Date().toISOString().split('T')[0],
        immobilized: imm
      };
      d.maintenanceRequests.unshift(mr);
      if (imm) {
        d.routes.forEach(r => { if (r.vehicleId === assetId) { r.suspended = true; r.suspendReason = `Vehicle immobilized for maintenance: ${desc}`; } });
      }
      DataStore.notify('principal', `Maintenance request ${mr.id} (${type}) awaits authorization`, imm ? 'danger' : 'warning');
      DataStore.logAudit(Auth.currentUser.id, 'REQUEST_MAINTENANCE', 'Maintenance', mr.id, desc);
      DataStore.save();
      document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
      this.renderMaintenance();
      this.updateNotifCount();
      this.toast('Maintenance request submitted.', 'success');
    });
  },

  // Records the approve/reject decision for maintenance.
  decideMaintenance(mrId, status) {
    this.confirmDialog(`${status === 'authorized' ? 'Authorize' : 'Reject'} Maintenance`, `Mark maintenance request ${mrId} as ${status}?`, async () => {
      if (DataStore.online) {
        try {
          await ApiClient.post('maintenance.php', 'decide', { id: mrId, status, decisionComment: status === 'authorized' ? 'Authorized by Principal' : 'Rejected by Principal' });
          await DataStore.refresh();
          this.renderMaintenance();
          this.updateNotifCount();
          this.toast(`Maintenance ${status}.`, 'success');
          return;
        } catch (err) {
          this.toast(err.message || 'Could not save decision.', 'danger');
          return;
        }
      }
      const d = DataStore.get();
      const mr = d.maintenanceRequests.find(x => x.id === mrId);
      mr.status = status;
      mr.decisionComment = status === 'authorized' ? 'Authorized by Principal' : 'Rejected by Principal';
      if (status === 'authorized' && mr.estimatedCost > 0) {
        d.budget.committed += mr.estimatedCost;
      }
      DataStore.notify('driver', `Maintenance request ${mrId} ${status}`, status === 'authorized' ? 'success' : 'danger');
      DataStore.save();
      this.renderMaintenance();
      this.updateNotifCount();
      this.toast(`Maintenance ${status}.`, 'success');
    });
  },

  // Opens the "complete maintenance" popup window.
  openCompleteMaintenanceModal(mrId) {
    const mr = DataStore.get().maintenanceRequests.find(x => x.id === mrId);
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal modal-sm">
        <div class="modal-header"><h3>Complete Maintenance — ${Security.esc(mrId)}</h3><button type="button" class="close-btn" onclick="this.closest('.modal-overlay').remove()">&times;</button></div>
        <div class="modal-body">
          <div class="form-group"><label>Actual Cost (DA) <span class="req-star">*</span></label><input type="number" step="0.01" id="cm-cost" class="form-control" value="${mr.estimatedCost || 250}"></div>
          <div class="form-group"><label>Consumable / Part Used</label><input id="cm-part" class="form-control" placeholder="e.g. Brake Pads Set"></div>
          <div class="form-group"><label>Work Summary <span class="req-star">*</span></label><textarea id="cm-sum" class="form-control"></textarea></div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-outline" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
          <button type="button" class="btn btn-success" onclick="UI.confirmCompleteMaintenance('${mrId}')">Record Completion</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  },

  // Final confirmation step: complete maintenance - applies the change and refreshes.
  confirmCompleteMaintenance(mrId) {
    const cost = Number(document.getElementById('cm-cost').value) || 0;
    const part = document.getElementById('cm-part').value.trim();
    const sum = document.getElementById('cm-sum').value.trim();
    if (!sum) { this.toast('Work summary is required.', 'danger'); return; }

    this.confirmDialog('Complete Maintenance', `Record completion for ${mrId} (${this.fmtDaExact(cost)})?`, async () => {
      if (DataStore.online) {
        try {
          await ApiClient.post('maintenance.php', 'decide', {
            id: mrId,
            status: 'completed',
            decisionComment: sum,
            actualCost: cost,
            completionDate: new Date().toISOString().split('T')[0],
            partUsed: part,
            workSummary: sum
          });
          await DataStore.refresh();
          document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
          this.renderMaintenance();
          this.toast('Maintenance completed and budget updated.', 'success');
          return;
        } catch (err) {
          this.toast(err.message || 'Could not complete maintenance.', 'danger');
          return;
        }
      }
      const d = DataStore.get();
      const mr = d.maintenanceRequests.find(x => x.id === mrId);
      mr.status = 'completed';
      mr.decisionComment = `${sum}${part ? ` (Part: ${part})` : ''}`;
      d.budget.spent += cost;
      if (d.budget.categories?.['Transport & Maintenance']) {
        d.budget.categories['Transport & Maintenance'].spent += cost;
      }
      if (mr.assetType === 'vehicle') {
        const v = d.vehicles.find(x => x.id === mr.vehicleId);
        if (v) {
          v.maintenanceHistory = v.maintenanceHistory || [];
          v.maintenanceHistory.unshift({ date: new Date().toISOString().split('T')[0], type: mr.type, detail: sum, mileage: v.mileage, consumable: part || 'None' });
        }
      } else {
        const it = d.items.find(x => x.id === mr.vehicleId);
        if (it) {
          it.maintenanceHistory = it.maintenanceHistory || [];
          it.maintenanceHistory.unshift({ date: new Date().toISOString().split('T')[0], description: sum, cost });
          if (mr.type === 'Replacement') it.retired = true;
        }
      }
      DataStore.logAudit(Auth.currentUser.id, 'COMPLETE_MAINTENANCE', 'Maintenance', mrId, `${sum} (${this.fmtDaExact(cost)})`);
      DataStore.save();
      document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
      this.renderMaintenance();
      this.toast('Maintenance completed and budget updated.', 'success');
    });
  }
});
