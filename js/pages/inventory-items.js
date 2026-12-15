/* ==========================================================
   FILE: js/pages/inventory-items.js
   PAGE: ITEMS & ALERTS  (view id: items)
   Sidebar: "Items & Alerts" | Role: inventory
   Item catalogue, low-stock alerts, add/edit item form.
   
   Adds its functions to the global UI object (see js/core/ui-core.js).
   ========================================================== */

Object.assign(UI, {
  // ============ INVENTORY (UC1, UC2, UC3, UC5) ============
  renderItems() {
    const d = DataStore.get();
    const low = d.items.filter(i => i.active !== false && i.type !== 'durable' && i.qty <= i.minStock);
    const expiring = d.items.filter(i => i.active !== false && i.type === 'perishable' && this.daysUntil(i.expiry) <= 30);

    document.getElementById('main-content').innerHTML = `
      <div class="card">
        <div class="card-header">
          <h3>Low-Stock &amp; Near-Expiry Alerts (UC5)</h3>
          <button type="button" class="btn btn-warning btn-sm" onclick="UI.openPRFormFromAlerts()">Create PR from Alerts</button>
        </div>
        <div class="card-body">
          ${(!low.length && !expiring.length) ? '<div class="alert alert-success">All stock levels are above minimum and no batches are expiring within 30 days.</div>' : `
            <div class="flex flex-wrap gap-2">
              ${low.map(i => `<span class="badge badge-danger">Low Stock: ${Security.esc(i.name)} (${i.qty}/${i.minStock})</span>`).join('')}
              ${expiring.map(i => `<span class="badge badge-warning">Near Expiry: ${Security.esc(i.name)} (${Security.esc(i.expiry)})</span>`).join('')}
            </div>
          `}
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3>Item Catalogue</h3>
          <button type="button" class="btn btn-primary" onclick="UI.openItemForm()">Add Item</button>
        </div>
        <div class="card-body">
          <table><thead><tr><th>Code</th><th>Name</th><th>Type</th><th>Qty / Inv#</th><th>Origin / Dept</th><th>Price</th><th>Location</th><th>Actions</th></tr></thead><tbody>
            ${d.items.filter(i => i.active !== false).map(i => {
              const isLow = i.type !== 'durable' && i.qty <= i.minStock;
              const isExp = i.type === 'perishable' && this.daysUntil(i.expiry) <= 30;
              return `<tr class="${isLow ? 'row-danger' : isExp ? 'row-warning' : ''}">
                <td>${Security.esc(i.code)}</td>
                <td><strong>${Security.esc(i.name)}</strong> ${i.retired ? '<span class="badge badge-danger">To be retired</span>' : ''}</td>
                <td><span class="badge badge-info">${Security.esc(i.type)}</span></td>
                <td>${Security.esc(i.type === 'durable' ? (i.inventoryNo || '—') : `${i.qty} ${i.unit || ''} (min ${i.minStock})`)}</td>
                <td>${Security.esc(i.country || '—')} / ${Security.esc(i.department || '—')}</td>
                <td>${this.fmtDaExact(i.price || 0)}</td>
                <td>${Security.esc(i.location)}</td>
                <td class="table-actions">
                  ${i.type !== 'durable' ? `<button type="button" class="btn btn-outline btn-sm" onclick="UI.openStockModal('${i.id}')">Movement</button>` : ''}
                  <button type="button" class="btn btn-outline btn-sm" onclick="UI.openItemForm('${i.id}')">Edit</button>
                </td>
              </tr>`;
            }).join('')}
          </tbody></table>
        </div>
      </div>
    `;
  },

  // Opens the "item" popup form.
  openItemForm(id = null) {
    const d = DataStore.get();
    const it = id ? d.items.find(x => x.id === id) : null;
    const type = it ? it.type : 'consumable';
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal modal-lg">
        <div class="modal-header"><h3>${it ? 'Edit Item' : 'Add Item'}</h3><button type="button" class="close-btn" onclick="this.closest('.modal-overlay').remove()">&times;</button></div>
        <div class="modal-body">
          <div id="if-err"></div>
          <div class="form-row-3">
            <div class="form-group"><label>Type <span class="req-star">*</span></label><select id="if-type" class="form-control" onchange="UI.toggleItemTypeFields();UI.syncItemFormBtn()"><option value="consumable" ${type === 'consumable' ? 'selected' : ''}>Consumable</option><option value="perishable" ${type === 'perishable' ? 'selected' : ''}>Perishable</option><option value="durable" ${type === 'durable' ? 'selected' : ''}>Durable Equipment</option></select></div>
            <div class="form-group"><label>Code <span class="req-star">*</span></label><input id="if-code" class="form-control" value="${Security.esc(it ? it.code : 'ITM-' + (d.items.length + 1))}" oninput="UI.syncItemFormBtn()"></div>
            <div class="form-group"><label>Name <span class="req-star">*</span></label><input id="if-name" class="form-control" value="${Security.esc(it ? it.name : '')}" oninput="UI.syncItemFormBtn()"></div>
          </div>
          <div class="form-row-3">
            <div class="form-group"><label>Category <span class="req-star">*</span></label><input id="if-cat" class="form-control" value="${Security.esc(it ? it.category : 'Office Supplies')}" oninput="UI.syncItemFormBtn()"></div>
            <div class="form-group"><label>Unit <span class="req-star">*</span></label><input id="if-unit" class="form-control" value="${Security.esc(it ? it.unit : 'Unit')}" oninput="UI.syncItemFormBtn()"></div>
            <div class="form-group"><label>Country of Origin <span class="req-star">*</span></label><input id="if-cnt" class="form-control" value="${Security.esc(it ? it.country : 'France')}" oninput="UI.syncItemFormBtn()"></div>
          </div>
          <div class="form-row-3">
            <div class="form-group"><label>Supplier <span class="req-star">*</span></label><select id="if-sup" class="form-control">${d.suppliers.map(s => `<option value="${s.id}" ${it && it.supplierId === s.id ? 'selected' : ''}>${Security.esc(s.name)}</option>`).join('')}</select></div>
            <div class="form-group"><label>Quantity <span class="req-star">*</span></label><input type="number" id="if-qty" class="form-control" value="${it ? it.qty ?? 1 : 10}" oninput="UI.syncItemFormBtn()"></div>
            <div class="form-group"><label>Min Stock <span class="req-star">*</span></label><input type="number" id="if-min" class="form-control" value="${it ? it.minStock ?? 5 : 5}" oninput="UI.syncItemFormBtn()"></div>
          </div>
          <div class="form-row">
            <div class="form-group"><label>Purchase Price (DA) <span class="req-star">*</span></label><input type="number" step="0.01" id="if-price" class="form-control" value="${it ? it.price || 0 : 10}" oninput="UI.syncItemFormBtn()"></div>
            <div class="form-group"><label>Storage Location <span class="req-star">*</span></label><input id="if-loc" class="form-control" value="${Security.esc(it ? it.location : 'Main Store')}" oninput="UI.syncItemFormBtn()"></div>
          </div>

          <div id="if-perishable-box" class="hidden p-3 rounded-lg bg-amber-50 border border-amber-200 mb-3">
            <div class="text-xs font-bold text-amber-900 mb-2">Perishable Fields (A1)</div>
            <div class="form-row-3">
              <div class="form-group"><label>Batch Number <span class="req-star">*</span></label><input id="if-batch" class="form-control" value="${Security.esc(it ? it.batch || '' : '')}" oninput="UI.syncItemFormBtn()"></div>
              <div class="form-group"><label>Expiry Date <span class="req-star">*</span></label><input type="date" id="if-exp" class="form-control" value="${Security.esc(it ? it.expiry || '' : '')}" oninput="UI.syncItemFormBtn()"></div>
              <div class="form-group"><label>Storage Conditions <span class="req-star">*</span></label><input id="if-stor" class="form-control" value="${Security.esc(it ? it.storage || '' : 'Cool, dry place')}" oninput="UI.syncItemFormBtn()"></div>
            </div>
          </div>

          <div id="if-durable-box" class="hidden p-3 rounded-lg bg-blue-50 border border-blue-200 mb-3">
            <div class="text-xs font-bold text-blue-900 mb-2">Durable Equipment Fields (A2)</div>
            <div class="form-row-3">
              <div class="form-group"><label>Inventory Number <span class="req-star">*</span></label><input id="if-invno" class="form-control" value="${Security.esc(it ? it.inventoryNo || '' : '')}" oninput="UI.syncItemFormBtn()"></div>
              <div class="form-group"><label>Condition <span class="req-star">*</span></label><select id="if-cond" class="form-control"><option ${it?.condition === 'Good' ? 'selected' : ''}>Good</option><option ${it?.condition === 'Fair' ? 'selected' : ''}>Fair</option><option ${it?.condition === 'Poor' ? 'selected' : ''}>Poor</option></select></div>
              <div class="form-group"><label>Assigned Department <span class="req-star">*</span></label><input id="if-dept" class="form-control" value="${Security.esc(it ? it.department || '' : 'Academic')}" oninput="UI.syncItemFormBtn()"></div>
            </div>
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-outline" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
          <button type="button" id="if-save-btn" class="btn btn-primary" disabled onclick="UI.saveItem(${it ? `'${id}'` : 'null'})">Save Item</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    this.toggleItemTypeFields();
    this.syncItemFormBtn();
  },

  // Shows/hides or switches: item type fields.
  toggleItemTypeFields() {
    const t = document.getElementById('if-type')?.value;
    document.getElementById('if-perishable-box')?.classList.toggle('hidden', t !== 'perishable');
    document.getElementById('if-durable-box')?.classList.toggle('hidden', t !== 'durable');
  },

  // Enables the submit button only when the item form form is valid.
  syncItemFormBtn() {
    const t = document.getElementById('if-type')?.value;
    const code = document.getElementById('if-code')?.value.trim();
    const name = document.getElementById('if-name')?.value.trim();
    const loc = document.getElementById('if-loc')?.value.trim();
    let extraOk = true;
    if (t === 'perishable') {
      extraOk = !!(document.getElementById('if-batch')?.value.trim() && document.getElementById('if-exp')?.value && document.getElementById('if-stor')?.value.trim());
    } else if (t === 'durable') {
      extraOk = !!(document.getElementById('if-invno')?.value.trim() && document.getElementById('if-dept')?.value.trim());
    }
    const btn = document.getElementById('if-save-btn');
    if (btn) btn.disabled = !(code && name && loc && extraOk);
  },

  // Validates the form, saves item in DataStore, writes audit/notification, refreshes page.
  async saveItem(id) {
    const d = DataStore.get();
    const type = document.getElementById('if-type').value;
    const code = document.getElementById('if-code').value.trim();
    const name = document.getElementById('if-name').value.trim();
    const category = document.getElementById('if-cat').value.trim() || 'General';
    const unit = document.getElementById('if-unit').value.trim() || 'Unit';
    const country = document.getElementById('if-cnt').value.trim() || 'Unknown';
    const supplierId = document.getElementById('if-sup').value;
    const qty = Number(document.getElementById('if-qty').value) || 0;
    const minStock = Number(document.getElementById('if-min').value) || 0;
    const price = Number(document.getElementById('if-price').value) || 0;
    const location = document.getElementById('if-loc').value.trim();

    const today = new Date().toISOString().split('T')[0];
    let batch = '', expiry = '', storage = '', inventoryNo = '', condition = 'Good', department = 'Academic';

    if (type === 'perishable') {
      batch = document.getElementById('if-batch').value.trim();
      expiry = document.getElementById('if-exp').value;
      storage = document.getElementById('if-stor').value.trim();
      if (expiry < today) {
        document.getElementById('if-err').innerHTML = `<div class="alert alert-danger"><strong>Expired Date Refused (E3):</strong> Expiry date cannot be in the past.</div>`;
        return;
      }
    } else if (type === 'durable') {
      inventoryNo = document.getElementById('if-invno').value.trim();
      condition = document.getElementById('if-cond').value;
      department = document.getElementById('if-dept').value.trim();
      const dupInv = d.items.some(x => x.id !== id && (x.inventoryNo || '').toLowerCase() === inventoryNo.toLowerCase());
      if (dupInv) {
        document.getElementById('if-err').innerHTML = `<div class="alert alert-danger"><strong>Duplicate Inventory Number (E4):</strong> "${Security.esc(inventoryNo)}" already exists.</div>`;
        return;
      }
    }

    if (!id) {
      const dupItem = d.items.find(x => x.name.toLowerCase() === name.toLowerCase() && x.supplierId === supplierId);
      if (dupItem) {
        document.getElementById('if-err').innerHTML = `<div class="alert alert-warning"><strong>Duplicate Item (E2):</strong> "${Security.esc(dupItem.name)}" from this supplier already exists (${Security.esc(dupItem.code)}). <button type="button" class="btn btn-outline btn-sm ml-2" onclick="document.querySelector('.modal-overlay').remove();UI.openItemForm('${dupItem.id}')">Open Existing</button></div>`;
        return;
      }
    }

    this.confirmDialog('Save Item', `Save item "${name}"?`, async () => {
      if (DataStore.online) {
        try {
          const body = {
            type, code, name, category, unit, country, supplierId,
            qty, minStock, price, department, storage, batch, expiry, inventoryNo
          };
          if (id) body.id = id;
          await ApiClient.post('inventory.php', id ? 'updateItem' : 'createItem', body);
          await DataStore.refresh();
          document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
          this.renderItems();
          this.toast('Item saved.', 'success');
          return;
        } catch (err) {
          UI.toast(err.message || 'Could not save.', 'danger');
          return;
        }
      }
      const obj = {
        id: id || 'ITM' + Date.now(),
        type, code, name, category, unit, country, supplierId,
        qty, minStock, price, location, department,
        batch, expiry, storage, inventoryNo, condition,
        maintenanceHistory: id ? (d.items.find(x => x.id === id)?.maintenanceHistory || []) : [],
        active: true
      };
      if (id) {
        const idx = d.items.findIndex(x => x.id === id);
        d.items[idx] = { ...d.items[idx], ...obj };
      } else {
        d.items.push(obj);
        d.stockMovements.unshift({ id: 'SM' + Date.now(), itemId: obj.id, type: 'in', qty, recipient: location, reason: 'Initial stock registration', date: today, user: Auth.currentUser.id });
      }
      DataStore.logAudit(Auth.currentUser.id, id ? 'UPDATE_ITEM' : 'CREATE_ITEM', 'Item', obj.id, name);
      DataStore.save();
      document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
      this.renderItems();
      this.toast('Item saved.', 'success');
    });
  }
});
