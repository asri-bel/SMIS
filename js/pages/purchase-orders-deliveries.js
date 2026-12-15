/* ==========================================================
   FILE: js/pages/purchase-orders-deliveries.js
   PAGES: PURCHASE ORDERS + DELIVERIES  (view ids: purchase-orders, deliveries)
   Sidebar: "Purchase Orders" (principal, supplier), "Deliveries" (inventory, supplier)
   Acknowledge/delay PO, record delivery, inspect goods.
   
   Adds its functions to the global UI object (see js/core/ui-core.js).
   ========================================================== */

Object.assign(UI, {
  // Draws the purchase orders page/section into #main-content.
  renderPurchaseOrders() {
    const d = DataStore.get();
    const role = Auth.currentUser.role;
    document.getElementById('main-content').innerHTML = `
      <div class="card">
        <div class="card-header"><h3>Purchase Orders</h3></div>
        <div class="card-body">
          <table><thead><tr><th>PO</th><th>Supplier</th><th>Created</th><th>Expected</th><th>Total</th><th>Status</th><th>Actions</th></tr></thead><tbody>
            ${d.purchaseOrders.map(po => {
              const sup = d.suppliers.find(s => s.id === po.supplierId);
              return `<tr>
                <td><strong>${Security.esc(po.id)}</strong></td>
                <td>${Security.esc(sup ? sup.name : po.supplierId)}</td>
                <td>${Security.esc(po.createdAt)}</td>
                <td>${Security.esc(po.expectedDelivery || '—')} ${po.delayReason ? `<div class="text-xs text-amber-700">Delay: ${Security.esc(po.delayReason)}</div>` : ''}</td>
                <td>${this.fmtDaExact(po.total)}</td>
                <td><span class="badge ${po.status === 'acknowledged' || po.status === 'delivered' ? 'badge-success' : 'badge-warning'}">${Security.esc(po.status)}</span></td>
                <td class="table-actions">
                  ${role === 'supplier' && !po.acknowledged ? `<button type="button" class="btn btn-primary btn-sm" onclick="UI.acknowledgePO('${po.id}')">Acknowledge PO</button>` : ''}
                  ${role === 'supplier' ? `<button type="button" class="btn btn-outline btn-sm" onclick="UI.openDelayPO('${po.id}')">Report Delay</button>` : ''}
                  ${role === 'supplier' ? `<button type="button" class="btn btn-success btn-sm" onclick="UI.openRecordDelivery('${po.id}')">Record Delivery</button>` : ''}
                </td>
              </tr>`;
            }).join('')}
          </tbody></table>
        </div>
      </div>
    `;
  },

  // Acknowledge po.
  acknowledgePO(id) {
    this.confirmDialog('Acknowledge Purchase Order', `Confirm receipt and acceptance of ${id}?`, async () => {
      if (DataStore.online) {
        try {
          await ApiClient.post('procurement.php', 'acknowledgeOrder', { id });
          await DataStore.refresh();
          this.renderPurchaseOrders();
          this.updateNotifCount();
          this.toast(`${id} acknowledged.`, 'success');
          return;
        } catch (err) {
          UI.toast(err.message || 'Could not save.', 'danger');
          return;
        }
      }
      const po = DataStore.get().purchaseOrders.find(x => x.id === id);
      if (!po) return;
      po.acknowledged = true;
      po.status = 'acknowledged';
      DataStore.notify('inventory', `Supplier acknowledged ${id}`, 'info');
      DataStore.save();
      this.renderPurchaseOrders();
      this.updateNotifCount();
      this.toast(`${id} acknowledged.`, 'success');
    });
  },

  // Opens the delay po popup window.
  openDelayPO(id) {
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal modal-sm">
        <div class="modal-header"><h3>Report Delivery Delay — ${Security.esc(id)}</h3><button type="button" class="close-btn" onclick="this.closest('.modal-overlay').remove()">&times;</button></div>
        <div class="modal-body">
          <div class="form-group"><label>New Expected Date <span class="req-star">*</span></label><input type="date" id="dl-dt" class="form-control" value="2026-12-28"></div>
          <div class="form-group"><label>Delay Reason <span class="req-star">*</span></label><textarea id="dl-rs" class="form-control"></textarea></div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-outline" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
          <button type="button" class="btn btn-warning" onclick="UI.savePODelay('${id}')">Save Delay</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  },

  // Validates the form, saves podelay in DataStore, writes audit/notification, refreshes page.
  savePODelay(id) {
    const dt = document.getElementById('dl-dt').value;
    const rs = document.getElementById('dl-rs').value.trim();
    if (!dt || !rs) { this.toast('New date and reason are required.', 'danger'); return; }
    this.confirmDialog('Update Expected Delivery', `Update ${id} expected delivery to ${dt}?`, async () => {
      if (DataStore.online) {
        try {
          await ApiClient.post('procurement.php', 'reportDelay', { id, newDate: dt, reason: rs });
          await DataStore.refresh();
          document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
          this.renderPurchaseOrders();
          this.updateNotifCount();
          this.toast('Delay recorded.', 'warning');
          return;
        } catch (err) {
          UI.toast(err.message || 'Could not save.', 'danger');
          return;
        }
      }
      const po = DataStore.get().purchaseOrders.find(x => x.id === id);
      po.expectedDelivery = dt;
      po.delayReason = rs;
      DataStore.notify('inventory', `Delay reported for ${id}: ${rs} (new date ${dt})`, 'warning');
      DataStore.notify('principal', `Delay reported for ${id}: ${rs}`, 'warning');
      DataStore.save();
      document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
      this.renderPurchaseOrders();
      this.updateNotifCount();
      this.toast('Delay recorded.', 'warning');
    });
  },

  // Opens the record delivery popup window.
  openRecordDelivery(poId) {
    const d = DataStore.get();
    const po = d.purchaseOrders.find(x => x.id === poId);
    if (!po) return;
    const firstLine = po.lines?.[0] || { itemId: 'ITM003', name: 'Item', qty: 10, deliveredTotal: 0 };
    const rem = Math.max(1, firstLine.qty - (firstLine.deliveredTotal || 0));

    const modal = document.createElement('div');
    modal.className = 'modal';
    modal.innerHTML = `
      <div class="modal-header"><h3>Record Delivery — ${Security.esc(poId)}</h3><button type="button" class="close-btn" onclick="this.closest('.modal-overlay').remove()">&times;</button></div>
      <div class="modal-body">
        <div class="form-row">
          <div class="form-group"><label>Delivery Note Ref <span class="req-star">*</span></label><input id="rd-dn" class="form-control" value="DN-${Date.now().toString().slice(-4)}"></div>
          <div class="form-group"><label>Delivered Qty (Remaining: ${rem}) <span class="req-star">*</span></label><input type="number" id="rd-q" class="form-control" min="1" max="${rem}" value="${rem}"></div>
        </div>
        <div class="form-row">
          <div class="form-group"><label>Batch Number</label><input id="rd-b" class="form-control" value="BATCH-2026-01"></div>
          <div class="form-group"><label>Expiry Date (if perishable)</label><input type="date" id="rd-e" class="form-control" value="2026-12-31"></div>
        </div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-outline" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
        <button type="button" class="btn btn-success" onclick="UI.saveDelivery('${poId}')">Submit Delivery</button>
      </div>
    `;
    document.body.appendChild(modal);
  },

  // Validates the form, saves delivery in DataStore, writes audit/notification, refreshes page.
  saveDelivery(poId) {
    const d = DataStore.get();
    const po = d.purchaseOrders.find(x => x.id === poId);
    const dn = document.getElementById('rd-dn').value.trim();
    const qty = Number(document.getElementById('rd-q').value);
    const batch = document.getElementById('rd-b').value.trim();
    const expiry = document.getElementById('rd-e').value;
    const firstLine = po.lines[0];
    const rem = Math.max(0, firstLine.qty - (firstLine.deliveredTotal || 0));

    if (!dn || !qty || qty <= 0) { this.toast('Delivery note and quantity are required.', 'danger'); return; }
    if (qty > rem) { this.toast(`Quantity (${qty}) exceeds remaining ordered quantity (${rem}) (E1).`, 'danger'); return; }

    this.confirmDialog('Submit Delivery Note', `Record delivery of ${qty} unit(s) for ${poId}?`, async () => {
      if (DataStore.online) {
        try {
          await ApiClient.post('procurement.php', 'createDelivery', {
            poId,
            deliveryNote: dn,
            deliveryDate: new Date().toISOString().split('T')[0],
            partial: qty < rem,
            items: [{ orderLineId: firstLine.lineId, deliveredQty: qty, batch, expiry }]
          });
          await DataStore.refresh();
          document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
          this.renderPurchaseOrders();
          this.updateNotifCount();
          this.toast('Delivery recorded for inspection.', 'success');
          return;
        } catch (err) {
          UI.toast(err.message || 'Could not save.', 'danger');
          return;
        }
      }
      const del = {
        id: 'DEL' + String(d.deliveries.length + 1).padStart(3, '0'),
        poId,
        supplierId: po.supplierId,
        deliveryNote: dn,
        deliveryDate: new Date().toISOString().split('T')[0],
        status: 'pending_inspection',
        partial: qty < rem,
        items: [{ itemId: firstLine.itemId, name: firstLine.name, orderedQty: firstLine.qty, deliveredQty: qty, acceptedQty: qty, rejectedQty: 0, inspectionStatus: 'pending', rejectReason: '', batch, expiry }],
        inspected: false
      };
      d.deliveries.push(del);
      DataStore.notify('inventory', `Delivery ${del.id} arrived for ${poId} — inspection required`, 'info');
      DataStore.save();
      document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
      this.renderPurchaseOrders();
      this.updateNotifCount();
      this.toast('Delivery recorded for inspection.', 'success');
    });
  },

  // Draws the deliveries page/section into #main-content.
  renderDeliveries() {
    const d = DataStore.get();
    const role = Auth.currentUser.role;
    document.getElementById('main-content').innerHTML = `
      <div class="card">
        <div class="card-header"><h3>Deliveries &amp; Reception Inspection</h3></div>
        <div class="card-body">
          <table><thead><tr><th>Delivery</th><th>PO</th><th>Delivery Note</th><th>Date</th><th>Items</th><th>Status</th>${role === 'inventory' ? '<th>Actions</th>' : ''}</tr></thead><tbody>
            ${d.deliveries.map(del => `<tr>
              <td><strong>${Security.esc(del.id)}</strong></td>
              <td>${Security.esc(del.poId)}</td>
              <td>${Security.esc(del.deliveryNote)}</td>
              <td>${Security.esc(del.deliveryDate)}</td>
              <td>${del.items.map(i => `${Security.esc(i.name)} (${i.deliveredQty})`).join(', ')}</td>
              <td><span class="badge ${del.inspected ? 'badge-success' : 'badge-warning'}">${Security.esc(del.status)}</span></td>
              ${role === 'inventory' ? `<td>${!del.inspected ? `<button type="button" class="btn btn-primary btn-sm" onclick="UI.openInspectModal('${del.id}')">Inspect</button>` : ''}</td>` : ''}
            </tr>`).join('')}
          </tbody></table>
        </div>
      </div>
    `;
  },

  // Opens the "inspect" popup window.
  openInspectModal(delId) {
    const del = DataStore.get().deliveries.find(x => x.id === delId);
    const it = del.items[0];
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal">
        <div class="modal-header"><h3>Inspect Delivery — ${Security.esc(delId)}</h3><button type="button" class="close-btn" onclick="this.closest('.modal-overlay').remove()">&times;</button></div>
        <div class="modal-body">
          <p class="text-xs mb-3">Item: <strong>${Security.esc(it.name)}</strong> • Delivered Qty: <strong>${it.deliveredQty}</strong></p>
          <div class="form-row">
            <div class="form-group"><label>Accepted Qty <span class="req-star">*</span></label><input type="number" id="ins-acc" class="form-control" min="0" max="${it.deliveredQty}" value="${it.deliveredQty}" oninput="UI.syncInspectReject()"></div>
            <div class="form-group"><label>Rejected Qty</label><input type="number" id="ins-rej" class="form-control" readonly value="0"></div>
          </div>
          <div class="form-group"><label>Rejection / Discrepancy Reason (if Rejected Qty &gt; 0) <span class="req-star">*</span></label><textarea id="ins-rsn" class="form-control"></textarea></div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-outline" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
          <button type="button" class="btn btn-success" onclick="UI.confirmInspection('${delId}')">Validate Inspection</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  },

  // Keeps the inspect reject form fields in sync (show/hide or enable/disable).
  syncInspectReject() {
    const delId = document.querySelector('.modal-header h3')?.textContent.split('—')[1]?.trim();
    const del = DataStore.get().deliveries.find(x => x.id === delId);
    const delivered = del?.items?.[0]?.deliveredQty || 0;
    const acc = Math.max(0, Math.min(delivered, Number(document.getElementById('ins-acc')?.value) || 0));
    const rej = Math.max(0, delivered - acc);
    const rejEl = document.getElementById('ins-rej');
    if (rejEl) rejEl.value = rej;
  },

  // Final confirmation step: inspection - applies the change and refreshes.
  confirmInspection(delId) {
    const d = DataStore.get();
    const del = d.deliveries.find(x => x.id === delId);
    const it = del.items[0];
    const acc = Number(document.getElementById('ins-acc').value);
    const rej = Number(document.getElementById('ins-rej').value);
    const rsn = document.getElementById('ins-rsn').value.trim();

    if (acc < 0 || acc > it.deliveredQty) { this.toast('Accepted quantity out of range (E1).', 'danger'); return; }
    if (rej > 0 && !rsn) { this.toast('Rejection reason is mandatory when items are rejected (E2).', 'danger'); return; }

    this.confirmDialog('Validate Reception', `Accept ${acc} and reject ${rej} of ${it.name}?`, async () => {
      if (DataStore.online) {
        try {
          await ApiClient.post('procurement.php', 'inspectDelivery', {
            deliveryId: delId,
            lines: [{ lineId: it.lineId, acceptedQty: acc, rejectedQty: rej, reason: rsn, batch: it.batch, expiry: it.expiry }]
          });
          await DataStore.refresh();
          document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
          this.renderDeliveries();
          this.updateNotifCount();
          this.toast('Inspection validated and stock updated.', 'success');
          return;
        } catch (err) {
          UI.toast(err.message || 'Could not save.', 'danger');
          return;
        }
      }
      it.acceptedQty = acc;
      it.rejectedQty = rej;
      it.rejectReason = rsn;
      del.inspected = true;
      del.status = rej > 0 ? 'partially_accepted' : 'accepted';

      const catItem = d.items.find(x => x.id === it.itemId);
      if (catItem && catItem.type !== 'durable' && acc > 0) {
        catItem.qty += acc;
        if (it.batch) catItem.batch = it.batch;
        if (it.expiry) catItem.expiry = it.expiry;
        d.stockMovements.unshift({ id: 'SM' + Date.now(), itemId: catItem.id, type: 'in', qty: acc, recipient: catItem.location, reason: `Reception ${del.id} (${del.deliveryNote})`, date: new Date().toISOString().split('T')[0], user: Auth.currentUser.id });
      }

      if (rej > 0) {
        d.segregatedItems.push({ id: 'SEG' + Date.now(), itemId: it.itemId, name: it.name, qty: rej, reason: `Rejected on ${del.id}: ${rsn}`, date: new Date().toISOString().split('T')[0] });
        DataStore.notify('supplier', `Discrepancy on delivery ${del.id}: ${rej} rejected (${rsn})`, 'warning');
      }

      const po = d.purchaseOrders.find(p => p.id === del.poId);
      if (po) {
        po.lines[0].deliveredTotal = (po.lines[0].deliveredTotal || 0) + acc;
        po.status = po.lines[0].deliveredTotal >= po.lines[0].qty ? 'delivered' : 'partially_delivered';
      }

      DataStore.logAudit(Auth.currentUser.id, 'INSPECT_DELIVERY', 'Delivery', delId, `Accepted ${acc}, Rejected ${rej}`);
      DataStore.save();
      document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
      this.renderDeliveries();
      this.updateNotifCount();
      this.toast('Inspection validated and stock updated.', 'success');
    });
  }
});
