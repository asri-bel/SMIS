/* ==========================================================
   FILE: js/pages/physical-inventory.js
   PAGE: PHYSICAL INVENTORY  (view id: physical-inventory)
   Sidebar: "Physical Inventory" | Role: inventory
   Start a count, enter counted quantities, close count & adjust stock.
   
   Adds its functions to the global UI object (see js/core/ui-core.js).
   ========================================================== */

Object.assign(UI, {
  // The backend snapshot exposes each count as `lines_data` (fields itemName /
  // recorded / physical / justification) and `startDate`; the templates below
  // render `lines` (name / recordedQty / physicalQty / reason) and `date`. Map
  // the online shape onto the shape this page already uses. Offline rows are
  // already in that shape and are left untouched.
  _normalizeCountData() {
    const d = DataStore.get();
    if (!d || !Array.isArray(d.physicalInventories)) return;
    d.physicalInventories.forEach(pi => {
      if (Array.isArray(pi.lines_data)) {
        pi.lines = pi.lines_data.map(ln => ({
          id: ln.id,
          itemId: ln.itemId,
          name: ln.itemName,
          recordedQty: ln.recorded,
          physicalQty: (ln.physical === null || ln.physical === undefined) ? ln.recorded : ln.physical,
          reason: ln.justification || ''
        }));
      }
      if (!pi.date && pi.startDate) pi.date = pi.startDate;
    });
  },

  // Draws the physical inventory page/section into #main-content.
  renderPhysicalInventory() {
    const d = DataStore.get();
    this._normalizeCountData();
    const activeCount = d.physicalInventories.find(x => x.status === 'in_progress');
    document.getElementById('main-content').innerHTML = `
      <div class="card">
        <div class="card-header">
          <h3>Periodic Physical Inventory (UC3)</h3>
          ${!activeCount ? `<button type="button" class="btn btn-primary" onclick="UI.startPhysicalInventory()">New Inventory Count</button>` : ''}
        </div>
        <div class="card-body">
          ${activeCount ? `
            <div class="alert alert-warning"><strong>Movements Frozen:</strong> Physical inventory <strong>${Security.esc(activeCount.id)}</strong> (${Security.esc(activeCount.scope)}) is in progress. Discrepancies are highlighted in red and require justification before closing.</div>
            <table><thead><tr><th>Item</th><th>Recorded</th><th>Physical Qty <span class="req-star">*</span></th><th>Diff</th><th>Justification <span class="req-star">*</span></th></tr></thead><tbody>
              ${activeCount.lines.map((ln, idx) => {
                const diff = Number(ln.physicalQty ?? ln.recordedQty) - ln.recordedQty;
                const hasDiff = diff !== 0;
                return `<tr class="${hasDiff ? 'row-danger' : ''}">
                  <td><strong>${Security.esc(ln.name)}</strong></td>
                  <td>${ln.recordedQty}</td>
                  <td><input type="number" class="form-control" style="width:90px;" value="${ln.physicalQty ?? ln.recordedQty}" oninput="UI.updateCountLine('${activeCount.id}', ${idx}, this.value, null)"></td>
                  <td><span class="badge ${hasDiff ? 'badge-danger' : 'badge-success'}">${diff > 0 ? '+' + diff : diff}</span></td>
                  <td><input type="text" class="form-control" placeholder="${hasDiff ? 'Mandatory reason (loss/damage/expiry/error)' : 'Optional'}" value="${Security.esc(ln.reason || '')}" oninput="UI.updateCountLine('${activeCount.id}', ${idx}, null, this.value)"></td>
                </tr>`;
              }).join('')}
            </tbody></table>
            <div class="mt-4 flex justify-end gap-2">
              <button type="button" class="btn btn-success" onclick="UI.closePhysicalInventory('${activeCount.id}')">Close &amp; Reconcile Inventory</button>
            </div>
          ` : '<div class="empty-state">No inventory count currently in progress. Click "New Inventory Count" to freeze movements and begin.</div>'}

          ${d.physicalInventories.filter(x => x.status === 'closed').length ? `
            <h4 class="text-xs font-bold uppercase text-slate-500 mt-6 mb-2">Completed Inventory Reports</h4>
            <table><thead><tr><th>ID</th><th>Date</th><th>Scope</th><th>Status</th></tr></thead><tbody>
              ${d.physicalInventories.filter(x => x.status === 'closed').map(x => `<tr><td>${Security.esc(x.id)}</td><td>${Security.esc(x.date)}</td><td>${Security.esc(x.scope)}</td><td><span class="badge badge-success">Closed</span></td></tr>`).join('')}
            </tbody></table>
          ` : ''}
        </div>
      </div>
    `;
  },

  // Start physical inventory.
  async startPhysicalInventory() {
    const d = DataStore.get();
    if (d.physicalInventories.some(x => x.status === 'in_progress')) {
      this.toast('An inventory count is already in progress.', 'warning');
      return;
    }
    if (DataStore.online) {
      try {
        await ApiClient.post('inventory.php', 'startInventory', { scope: 'All Active Stock Items' });
        await DataStore.refresh();
        this.renderPhysicalInventory();
        this.toast('Physical inventory started; stock movements frozen.', 'warning');
        return;
      } catch (err) {
        UI.toast(err.message || 'Could not save.', 'danger');
        return;
      }
    }
    const rec = {
      id: 'INV-CNT-' + Date.now().toString().slice(-4),
      date: new Date().toISOString().split('T')[0],
      scope: 'All Active Stock Items',
      status: 'in_progress',
      lines: d.items.filter(i => i.active !== false && i.type !== 'durable').map(i => ({
        itemId: i.id,
        name: i.name,
        recordedQty: i.qty,
        physicalQty: i.qty,
        reason: ''
      }))
    };
    d.physicalInventories.unshift(rec);
    DataStore.logAudit(Auth.currentUser.id, 'START_PHYSICAL_INV', 'PhysicalInventory', rec.id, 'Stock movements frozen for count');
    DataStore.save();
    this.renderPhysicalInventory();
    this.toast('Physical inventory started; stock movements frozen.', 'warning');
  },

  // Update count line.
  async updateCountLine(cntId, idx, physVal, reasonVal) {
    const cnt = DataStore.get().physicalInventories.find(x => x.id === cntId);
    if (!cnt) return;
    this._normalizeCountData();
    if (!cnt.lines || !cnt.lines[idx]) return;

    // Merge the incoming edit with the row's current values.
    const ln = cnt.lines[idx];
    const physical = physVal !== null ? Number(physVal) : Number(ln.physicalQty ?? ln.recordedQty ?? 0);
    const justification = reasonVal !== null ? reasonVal : (ln.reason || '');

    if (DataStore.online) {
      // Mirror the edit locally so the row redraws straight away.
      ln.physicalQty = physical;
      ln.reason = justification;
      const ld = Array.isArray(cnt.lines_data) ? cnt.lines_data[idx] : null;
      if (ld) { ld.physical = physical; ld.justification = justification; }
      // BR-12: only persist once the row is complete (a discrepancy needs a reason).
      const complete = physical === Number(ln.recordedQty) || !!String(justification).trim();
      if (complete) {
        try {
          await ApiClient.post('inventory.php', 'countLine', {
            inventoryId: cntId, lineId: ln.id, physical, justification
          });
          await DataStore.refresh();
        } catch (err) {
          UI.toast(err.message || 'Could not save.', 'danger');
          return;
        }
      }
      this.renderPhysicalInventory();
      return;
    }

    if (physVal !== null) cnt.lines[idx].physicalQty = Number(physVal);
    if (reasonVal !== null) cnt.lines[idx].reason = reasonVal;
    DataStore.save();
    this.renderPhysicalInventory();
  },

  // Closes/finishes: physical inventory.
  async closePhysicalInventory(cntId) {
    const d = DataStore.get();
    this._normalizeCountData();
    const cnt = d.physicalInventories.find(x => x.id === cntId);
    if (!cnt) return;
    for (const ln of cnt.lines) {
      if (ln.physicalQty === '' || ln.physicalQty === null || Number(ln.physicalQty) < 0) {
        this.toast(`Missing physical count for ${ln.name} (E2).`, 'danger');
        return;
      }
      if (Number(ln.physicalQty) !== ln.recordedQty && !(ln.reason || '').trim()) {
        this.toast(`Discrepancy on ${ln.name} requires a justification before closing (E1).`, 'danger');
        return;
      }
    }

    this.confirmDialog('Close Physical Inventory', 'Adjust recorded stock quantities to physical count and unfreeze movements? This action is irreversible.', async () => {
      if (DataStore.online) {
        try {
          // Make sure every line is counted (BR-09) before finalising.
          for (const ln of cnt.lines) {
            await ApiClient.post('inventory.php', 'countLine', {
              inventoryId: cntId, lineId: ln.id,
              physical: Number(ln.physicalQty), justification: (ln.reason || '')
            });
          }
          await ApiClient.post('inventory.php', 'closeInventory', { inventoryId: cntId });
          await DataStore.refresh();
          this.renderPhysicalInventory();
          this.toast('Physical inventory closed and stock adjusted.', 'success');
          return;
        } catch (err) {
          UI.toast(err.message || 'Could not save.', 'danger');
          return;
        }
      }
      cnt.lines.forEach(ln => {
        const it = d.items.find(x => x.id === ln.itemId);
        if (it) it.qty = Number(ln.physicalQty);
      });
      cnt.status = 'closed';
      DataStore.logAudit(Auth.currentUser.id, 'CLOSE_PHYSICAL_INV', 'PhysicalInventory', cntId, 'Reconciled stock & unfroze movements');
      DataStore.save();
      this.renderPhysicalInventory();
      this.toast('Physical inventory closed and stock adjusted.', 'success');
    }, 'Close Inventory', 'btn-success');
  }
});
