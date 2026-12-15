/* ==========================================================
   FILE: js/pages/stock-movements.js
   PAGE: STOCK MOVEMENTS  (view id: stock)
   Sidebar: "Stock Movements" | Role: inventory
   Record stock in/out and see the movement history.
   
   Adds its functions to the global UI object (see js/core/ui-core.js).
   ========================================================== */

Object.assign(UI, {
  // Opens the "stock" popup window.
  openStockModal(id) {
    const d = DataStore.get();
    const it = d.items.find(x => x.id === id);
    if (!it) return;
    const frozen = d.physicalInventories.some(pi => pi.status === 'in_progress');
    // Real stock locations from the backend drive the transfer destination
    // (the DB needs a numeric location id, not free text).
    const locs = (d.reference && Array.isArray(d.reference.stockLocations)) ? d.reference.stockLocations : [];
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal">
        <div class="modal-header"><h3>Stock Movement — ${Security.esc(it.name)}</h3><button type="button" class="close-btn" onclick="this.closest('.modal-overlay').remove()">&times;</button></div>
        <div class="modal-body">
          <div id="sm-err"></div>
          ${frozen ? `<div class="alert alert-danger"><strong>Stock Frozen:</strong> A periodic physical inventory is currently in progress.</div>` : ''}
          <div class="alert">Current quantity: <strong>${it.qty}</strong> ${Security.esc(it.unit || '')} • Location: <strong>${Security.esc(it.location)}</strong>
            ${it.type === 'perishable' ? `<br><strong>FEFO Suggestion:</strong> Nearest expiry batch <strong>${Security.esc(it.batch || 'BATCH-01')}</strong> (Expires: <strong>${Security.esc(it.expiry || 'N/A')}</strong>)` : ''}
          </div>
          <div class="form-row">
            <div class="form-group"><label>Movement Type <span class="req-star">*</span></label><select id="sm-dir" class="form-control" onchange="UI.toggleStockFields()">
              <option value="out">Issue (Stock Out)</option>
              <option value="in">Stock In</option>
              <option value="transfer">Transfer (Location / Dept)</option>
              <option value="return">Return</option>
            </select></div>
            <div class="form-group"><label>Quantity <span class="req-star">*</span></label><input type="number" id="sm-q" class="form-control" min="1" max="${it.qty}" value="1" oninput="UI.syncStockBtn()"></div>
          </div>
          <div id="sm-issue-box" class="form-group">
            <label>Recipient (Teacher or Department) <span class="req-star">*</span></label>
            <input id="sm-rec" list="sm-rec-list" class="form-control" placeholder="Select or type teacher / department">
            <datalist id="sm-rec-list">
              ${d.teachers.map(t => `<option value="${Security.esc(t.name)} (Teacher)">`).join('')}
              <option value="Science Department"><option value="Administration"><option value="IT Department">
            </datalist>
          </div>
          <div id="sm-transfer-box" class="form-group hidden">
            <label>Destination Location <span class="req-star">*</span></label>
            ${locs.length
              ? `<select id="sm-dest" class="form-control">${locs.map(l => `<option value="${l.id}">${Security.esc(l.name)}</option>`).join('')}</select>`
              : `<input id="sm-dest" class="form-control" placeholder="e.g. Main Store">`}
          </div>
          <div id="sm-return-box" class="form-group hidden">
            <label>Returned Item Condition <span class="req-star">*</span></label>
            <select id="sm-cond" class="form-control"><option value="usable">Usable (Add to Stock)</option><option value="damaged">Damaged / Non-usable (Segregate)</option></select>
          </div>
          <div class="form-group"><label>Reason / Notes <span class="req-star">*</span></label><input id="sm-r" class="form-control" placeholder="Reason" oninput="UI.syncStockBtn()"></div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-outline" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
          <button type="button" id="sm-save-btn" class="btn btn-primary" ${frozen ? 'disabled' : 'disabled'} onclick="UI.saveStock('${id}')">Confirm Movement</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    this.toggleStockFields();
    this.syncStockBtn();
  },

  // Shows/hides or switches: stock fields.
  toggleStockFields() {
    const dir = document.getElementById('sm-dir')?.value;
    document.getElementById('sm-issue-box')?.classList.toggle('hidden', dir !== 'out');
    document.getElementById('sm-transfer-box')?.classList.toggle('hidden', dir !== 'transfer');
    document.getElementById('sm-return-box')?.classList.toggle('hidden', dir !== 'return');
  },

  // Enables the submit button only when the stock form is valid.
  syncStockBtn() {
    const q = Number(document.getElementById('sm-q')?.value);
    const r = document.getElementById('sm-r')?.value.trim();
    const btn = document.getElementById('sm-save-btn');
    if (btn) btn.disabled = !(q > 0 && r);
  },

  // Validates the form, saves stock in DataStore, writes audit/notification, refreshes page.
  async saveStock(id) {
    const d = DataStore.get();
    const it = d.items.find(x => x.id === id);
    const dir = document.getElementById('sm-dir').value;
    const q = Number(document.getElementById('sm-q').value);
    const r = document.getElementById('sm-r').value.trim();
    const today = new Date().toISOString().split('T')[0];

    if ((dir === 'out' || dir === 'transfer') && it.type === 'perishable' && it.expiry && this.daysUntil(it.expiry) < 0) {
      document.getElementById('sm-err').innerHTML = `<div class="alert alert-danger"><strong>Expired Batch Blocked (E2):</strong> Batch ${Security.esc(it.batch || '')} expired on ${Security.esc(it.expiry)}.</div>`;
      return;
    }
    if ((dir === 'out' || dir === 'transfer') && q > it.qty) {
      document.getElementById('sm-err').innerHTML = `<div class="alert alert-danger"><strong>Insufficient Quantity (E1):</strong> Only ${it.qty} available.</div>`;
      return;
    }

    this.confirmDialog('Confirm Stock Movement', `Record ${dir.toUpperCase()} of ${q} ${it.name}?`, async () => {
      if (DataStore.online) {
        try {
          const body = { itemId: id, type: dir, quantity: q, reason: r };
          if (dir === 'out') {
            body.recipient = document.getElementById('sm-rec').value.trim() || 'Department';
          } else if (dir === 'transfer') {
            body.toLocationId = document.getElementById('sm-dest').value;
          } else if (dir === 'return') {
            body.returnCondition = document.getElementById('sm-cond').value;
          }
          await ApiClient.post('inventory.php', 'movement', body);
          await DataStore.refresh();
          document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
          this.renderItems();
          this.updateNotifCount();
          this.toast('Stock movement recorded.', 'success');
          return;
        } catch (err) {
          UI.toast(err.message || 'Could not save.', 'danger');
          return;
        }
      }
      let recipient = 'Main Store';
      if (dir === 'out') {
        recipient = document.getElementById('sm-rec').value.trim() || 'Department';
        it.qty -= q;
      } else if (dir === 'in') {
        it.qty += q;
        recipient = it.location;
      } else if (dir === 'transfer') {
        const destEl = document.getElementById('sm-dest');
        recipient = destEl.tagName === 'SELECT' ? destEl.options[destEl.selectedIndex].text : (destEl.value.trim() || 'New Location');
        it.location = recipient;
      } else if (dir === 'return') {
        const cond = document.getElementById('sm-cond').value;
        if (cond === 'damaged') {
          recipient = 'Non-usable / Segregated';
          d.segregatedItems.push({ id: 'SEG' + Date.now(), itemId: it.id, name: it.name, qty: q, reason: `Damaged return: ${r}`, date: today });
        } else {
          recipient = 'Returned to Stock';
          it.qty += q;
        }
      }

      d.stockMovements.unshift({ id: 'SM' + Date.now(), itemId: id, type: dir, qty: q, recipient, reason: r, date: today, user: Auth.currentUser.id });
      if (it.type !== 'durable' && it.qty <= it.minStock) {
        DataStore.notify('inventory', `Low stock alert: ${it.name} (${it.qty} remaining, min ${it.minStock})`, 'warning');
      }
      DataStore.logAudit(Auth.currentUser.id, `STOCK_${dir.toUpperCase()}`, 'Item', id, `${q} ${it.name} -> ${recipient}`);
      DataStore.save();
      document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
      this.renderItems();
      this.updateNotifCount();
      this.toast('Stock movement recorded.', 'success');
    });
  },

  // Draws the stock page/section into #main-content.
  renderStock() {
    const d = DataStore.get();
    document.getElementById('main-content').innerHTML = `
      <div class="card">
        <div class="card-header"><h3>Stock Movements</h3></div>
        <div class="card-body">
          <table><thead><tr><th>Date</th><th>Item</th><th>Type</th><th>Qty</th><th>Recipient / Location</th><th>Reason</th></tr></thead><tbody>
            ${d.stockMovements.map(m => {
              const it = d.items.find(i => i.id === m.itemId);
              return `<tr><td>${Security.esc(m.date)}</td><td>${it ? Security.esc(it.name) : m.itemId}</td><td><span class="badge badge-info">${Security.esc(m.type)}</span></td><td>${m.qty}</td><td>${Security.esc(m.recipient || '—')}</td><td>${Security.esc(m.reason)}</td></tr>`;
            }).join('')}
          </tbody></table>
        </div>
      </div>
      ${d.segregatedItems.length ? `<div class="card"><div class="card-header"><h3>Segregated / Non-Usable Items</h3></div><div class="card-body"><table><thead><tr><th>Date</th><th>Item</th><th>Qty</th><th>Reason</th></tr></thead><tbody>${d.segregatedItems.map(s => `<tr class="row-danger"><td>${Security.esc(s.date)}</td><td>${Security.esc(s.name)}</td><td>${s.qty}</td><td>${Security.esc(s.reason)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
    `;
  }
});
