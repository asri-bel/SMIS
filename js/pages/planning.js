/* ==========================================================
   FILE: js/pages/planning.js
   PAGE: ACTIVITY & YEAR PLANNING  (view id: planning)
   Sidebar: "Activity & Year Planning" | Roles: principal, admin
   Create/cancel school activities, check room/date availability,
   start-of-year requirements.
   
   Adds its functions to the global UI object (see js/core/ui-core.js).
   ========================================================== */

Object.assign(UI, {
  // ============ PLANNING & START-OF-YEAR REQUIREMENTS (UC3) ============
  renderPlanning() {
    const d = DataStore.get();
    const canPlan = ['principal', 'admin'].includes(Auth.currentUser.role);
    document.getElementById('main-content').innerHTML = `
      <div class="card">
        <div class="card-header">
          <h3>Planned Activities &amp; Start-of-Year Requirements (UC3)</h3>
          ${canPlan ? `<div class="flex gap-2 flex-wrap">
            <button type="button" class="btn btn-outline" onclick="UI.openActivityForm(null, true)">Start-of-Year Proposal</button>
            <button type="button" class="btn btn-primary" onclick="UI.openActivityForm(null, false)">Plan Activity</button>
          </div>` : ''}
        </div>
        <div class="card-body">
          ${!d.activities.length ? '<div class="empty-state">No activities planned yet.</div>' : `
            <table><thead><tr><th>Activity</th><th>Date</th><th>Vehicle</th><th>Resources</th><th>Status</th>${canPlan ? '<th>Actions</th>' : ''}</tr></thead><tbody>
              ${d.activities.map(a => `<tr>
                <td><strong>${Security.esc(a.name)}</strong><div class="text-xs text-slate-500">${Security.esc(a.description)}</div></td>
                <td>${Security.esc(a.date)}</td>
                <td>${a.vehicleId ? Security.esc(a.vehicleId) : 'None'}</td>
                <td>${(a.resources || []).map(r => `${Security.esc(r.name)} (${r.qty})`).join(', ') || '—'}</td>
                <td><span class="badge ${a.status === 'cancelled' ? 'badge-danger' : 'badge-success'}">${Security.esc(a.status)}</span></td>
                ${canPlan ? `<td class="table-actions">
                  ${a.status !== 'cancelled' ? `<button type="button" class="btn btn-outline btn-sm" onclick="UI.openActivityForm('${a.id}', false)">Edit</button>` : ''}
                  ${a.status !== 'cancelled' ? `<button type="button" class="btn btn-danger btn-sm" onclick="UI.cancelActivity('${a.id}')">Cancel</button>` : ''}
                </td>` : ''}
              </tr>`).join('')}
            </tbody></table>
          `}
        </div>
      </div>
    `;
  },

  // Opens the "activity" popup form.
  openActivityForm(actId = null, startOfYear = false) {
    const d = DataStore.get();
    const act = actId ? d.activities.find(x => x.id === actId) : null;
    const proposedQty = Math.max(10, Math.round(d.students.length * 1.5));
    const defaultName = startOfYear ? `Start-of-Year Requirements (${d.academicYears[2] || '2026-2027'})` : (act ? act.name : '');
    const defaultItem = act?.resources?.[0]?.itemId || 'ITM001';
    const defaultQty = act?.resources?.[0]?.qty || (startOfYear ? proposedQty : 10);

    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal modal-lg">
        <div class="modal-header"><h3>${act ? 'Edit Activity' : startOfYear ? 'Start-of-Year Requirements Proposal' : 'Plan School Activity'}</h3><button type="button" class="close-btn" onclick="this.closest('.modal-overlay').remove()">&times;</button></div>
        <div class="modal-body">
          ${startOfYear ? `<div class="alert">Based on <strong>${d.students.length}</strong> enrolled students &amp; prior consumption, suggested baseline quantity is <strong>${proposedQty}</strong> units.</div>` : ''}
          <div class="form-row">
            <div class="form-group"><label>Activity Name <span class="req-star">*</span></label><input id="act-name" class="form-control" value="${Security.esc(defaultName)}" oninput="UI.syncActBtn()"></div>
            <div class="form-group"><label>Date <span class="req-star">*</span></label><input type="date" id="act-date" class="form-control" value="${Security.esc(act ? act.date : '2026-09-01')}" oninput="UI.syncActBtn()"></div>
          </div>
          <div class="form-row">
            <div class="form-group"><label>Item Resource</label><select id="act-item" class="form-control" onchange="UI.checkActivityAvailability()">${d.items.filter(i => i.active !== false).map(i => `<option value="${i.id}" ${i.id === defaultItem ? 'selected' : ''}>${Security.esc(i.name)} (Stock: ${i.qty ?? 1})</option>`).join('')}</select></div>
            <div class="form-group"><label>Required Quantity <span class="req-star">*</span></label><input type="number" id="act-qty" class="form-control" min="1" value="${defaultQty}" oninput="UI.checkActivityAvailability();UI.syncActBtn()"></div>
          </div>
          <div class="form-row">
            <div class="form-group"><label>Vehicle (Optional)</label><select id="act-veh" class="form-control" onchange="UI.checkActivityAvailability()">
              <option value="">No vehicle required</option>
              ${d.vehicles.map(v => `<option value="${v.id}" ${act && act.vehicleId === v.id ? 'selected' : ''}>${Security.esc(v.reg)} (Cap: ${v.capacity})</option>`).join('')}
            </select></div>
            <div class="form-group"><label>Attachment / Authorization Note</label><input id="act-att" class="form-control" value="${Security.esc(act ? act.attachmentNote || '' : '')}" placeholder="Program / authorization ref"></div>
          </div>
          <div class="form-group"><label>Description <span class="req-star">*</span></label><textarea id="act-desc" class="form-control" oninput="UI.syncActBtn()">${Security.esc(act ? act.description : '')}</textarea></div>
          <div id="act-avail-box" class="mt-3"></div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-outline" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
          <button type="button" id="act-save-btn" class="btn btn-primary" disabled onclick="UI.saveActivity(${actId ? `'${actId}'` : 'null'})">Confirm &amp; Reserve</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    this.checkActivityAvailability();
    this.syncActBtn();
  },

  // Enables the submit button only when the act form is valid.
  syncActBtn() {
    const n = document.getElementById('act-name')?.value.trim();
    const dt = document.getElementById('act-date')?.value;
    const q = Number(document.getElementById('act-qty')?.value);
    const ds = document.getElementById('act-desc')?.value.trim();
    const btn = document.getElementById('act-save-btn');
    if (btn) btn.disabled = !(n && dt && q > 0 && ds);
  },

  // Check activity availability.
  checkActivityAvailability() {
    const d = DataStore.get();
    const dt = document.getElementById('act-date')?.value;
    const itemId = document.getElementById('act-item')?.value;
    const reqQty = Number(document.getElementById('act-qty')?.value) || 0;
    const vehId = document.getElementById('act-veh')?.value || '';
    const box = document.getElementById('act-avail-box');
    if (!box) return;

    const today = new Date().toISOString().split('T')[0];
    const pastDate = dt && dt < today;
    const it = d.items.find(x => x.id === itemId);
    const availQty = it ? (it.type === 'durable' ? (it.retired ? 0 : 1) : (it.qty || 0)) : 0;
    const shortage = Math.max(0, reqQty - availQty);

    let vehMsg = '';
    if (vehId) {
      const tripConflict = d.trips.some(t => t.date === dt) || d.activities.some(a => a.status !== 'cancelled' && a.vehicleId === vehId && a.date === dt);
      const v = d.vehicles.find(x => x.id === vehId);
      const hasExpired = (v?.docs || []).some(doc => this.daysUntil(doc.expiry) < 0);
      if (tripConflict || hasExpired) {
        const altDate = dt ? new Date(new Date(dt).getTime() + 86400000 * 2).toISOString().split('T')[0] : 'next week';
        vehMsg = `<div class="alert alert-danger mt-2"><strong>Vehicle Conflict / Document Issue (E2):</strong> ${Security.esc(v.reg)} unavailable on ${Security.esc(dt)}. Suggested alternative date: <strong>${altDate}</strong>.</div>`;
      } else {
        vehMsg = `<div class="alert alert-success mt-2">Vehicle <strong>${Security.esc(v.reg)}</strong> is available on ${Security.esc(dt)}.</div>`;
      }
    }

    box.innerHTML = `
      ${pastDate ? `<div class="alert alert-danger"><strong>Date in Past (E1):</strong> Selected date is before today (${today}).</div>` : ''}
      <div class="p-3 rounded-lg border border-slate-200 bg-slate-50 text-xs">
        <div class="font-bold mb-1">Availability Summary</div>
        <div>Item: <strong>${Security.esc(it?.name || '')}</strong> — Needed: <strong>${reqQty}</strong>, Available: <strong>${availQty}</strong></div>
        ${shortage > 0 ? `<div class="text-red-600 font-bold mt-1">Shortage: ${shortage} unit(s) unavailable — will auto-generate a Purchase Request on confirmation.</div>` : `<div class="text-green-700 font-semibold mt-1">Stock sufficient for reservation.</div>`}
      </div>
      ${vehMsg}
    `;
  },

  // Validates the form, saves activity in DataStore, writes audit/notification, refreshes page.
  saveActivity(actId) {
    const d = DataStore.get();
    const name = document.getElementById('act-name').value.trim();
    const date = document.getElementById('act-date').value;
    const itemId = document.getElementById('act-item').value;
    const reqQty = Number(document.getElementById('act-qty').value);
    const vehId = document.getElementById('act-veh').value;
    const att = document.getElementById('act-att').value.trim();
    const desc = document.getElementById('act-desc').value.trim();

    const today = new Date().toISOString().split('T')[0];
    if (!name || !date || !reqQty || !desc) { this.toast('Fill all * fields.', 'danger'); return; }
    if (date < today) { this.toast('Activity date cannot be in the past (E1).', 'danger'); return; }

    this.confirmDialog('Confirm Activity Plan', `Save "${name}" and reserve available resources?`, async () => {
      if (DataStore.online) {
        const payload = {
          name,
          date,
          description: desc,
          attachmentNote: att,
          vehicleId: vehId,
          isStartOfYear: false,
          status: 'planned',
          classes: d.classes.map(c => c.id),
          resources: [{ itemId, qty: reqQty }]
        };
        try {
          if (actId) {
            await ApiClient.post('activities.php', 'update', { id: actId, ...payload });
          } else {
            await ApiClient.post('activities.php', 'create', payload);
          }
          await DataStore.refresh();
        } catch (err) {
          UI.toast(err.message || 'Could not save.', 'danger');
          return;
        }
        document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
        this.renderPlanning();
        this.updateNotifCount();
        this.toast('Activity saved & resources reserved.', 'success');
        return;
      }

      const it = d.items.find(x => x.id === itemId);
      const availQty = it && it.type !== 'durable' ? it.qty : 0;
      const reserveQty = Math.min(reqQty, availQty);
      const shortage = Math.max(0, reqQty - availQty);

      if (it && it.type !== 'durable' && reserveQty > 0) {
        it.qty -= reserveQty;
        d.stockMovements.unshift({ id: 'SM' + Date.now(), itemId: it.id, type: 'out', qty: reserveQty, recipient: name, reason: `Reserved for activity: ${name}`, date: today, user: Auth.currentUser.id });
      }

      if (shortage > 0 && it) {
        const prId = 'PR' + String(d.purchaseRequests.length + 1).padStart(3, '0');
        d.purchaseRequests.push({
          id: prId,
          title: `Auto PR (${name}) - ${it.name}`,
          category: it.category || 'General',
          requestedBy: Auth.currentUser.id,
          date: today,
          status: 'pending',
          items: [{ itemId: it.id, name: it.name, qty: shortage, price: it.price || 10, custom: false }],
          total: shortage * (it.price || 10),
          justification: `Auto-generated shortage from planning "${name}" (${shortage} missing)`,
          principalComment: ''
        });
        DataStore.notify('inventory', `Auto Purchase Request ${prId} created for ${shortage}x ${it.name}`, 'warning');
        DataStore.notify('principal', `Auto Purchase Request ${prId} needs review for "${name}"`, 'warning');
      }

      const rec = {
        id: actId || 'ACT' + String(d.activities.length + 1).padStart(3, '0'),
        name,
        date,
        classes: d.classes.map(c => c.id),
        description: desc,
        attachmentNote: att,
        vehicleId: vehId,
        resources: [{ itemId, name: it?.name || itemId, qty: reqQty, reserved: reserveQty }],
        status: 'planned',
        reserved: true
      };

      if (actId) {
        const idx = d.activities.findIndex(x => x.id === actId);
        d.activities[idx] = rec;
      } else {
        d.activities.push(rec);
      }

      DataStore.logAudit(Auth.currentUser.id, actId ? 'UPDATE_ACTIVITY' : 'PLAN_ACTIVITY', 'Activity', rec.id, name);
      DataStore.save();
      document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
      this.renderPlanning();
      this.updateNotifCount();
      this.toast(shortage > 0 ? `Activity saved & Purchase Request created for ${shortage} missing units.` : 'Activity saved & resources reserved.', 'success');
    });
  },

  // Cancel activity.
  cancelActivity(id) {
    const d = DataStore.get();
    const act = d.activities.find(x => x.id === id);
    this.confirmDialog('Cancel Activity', `Cancel "${act.name}" and release reserved stock?`, async () => {
      if (DataStore.online) {
        try {
          await ApiClient.post('activities.php', 'status', { id, status: 'cancelled' });
          await DataStore.refresh();
        } catch (err) {
          UI.toast(err.message || 'Could not save.', 'danger');
          return;
        }
        this.renderPlanning();
        this.toast('Activity cancelled and reservations released.', 'warning');
        return;
      }

      act.status = 'cancelled';
      (act.resources || []).forEach(r => {
        const it = d.items.find(x => x.id === r.itemId);
        if (it && it.type !== 'durable' && r.reserved > 0) {
          it.qty += r.reserved;
        }
      });
      DataStore.logAudit(Auth.currentUser.id, 'CANCEL_ACTIVITY', 'Activity', id, act.name);
      DataStore.save();
      this.renderPlanning();
      this.toast('Activity cancelled and reservations released.', 'warning');
    }, 'Cancel Activity', 'btn-danger');
  }
});
