/* ==========================================================
   FILE: js/pages/purchase-requests.js
   PAGE: PURCHASE REQUESTS  (view id: purchase-requests)
   Sidebar: "Purchase Requests" | Roles: principal, inventory
   Create/submit PRs, principal approval or rejection.
   
   Adds its functions to the global UI object (see js/core/ui-core.js).
   ========================================================== */

Object.assign(UI, {
  // ============ PROCUREMENT: PRs, RFQs, QUOTATIONS, POs, DELIVERIES, INVOICES ============
  renderPurchaseRequests() {
    const d = DataStore.get();
    const role = Auth.currentUser.role;
    const lowCount = d.items.filter(i => i.active !== false && i.type !== 'durable' && i.qty <= i.minStock).length;
    document.getElementById('main-content').innerHTML = `
      <div class="card">
        <div class="card-header">
          <h3>Purchase Requests (UC4 &amp; UC5)</h3>
          ${role === 'inventory' ? `<div class="flex gap-2 flex-wrap">
            <button type="button" class="btn btn-warning" onclick="UI.openPRFormFromAlerts()">From Low-Stock Alerts (${lowCount})</button>
            <button type="button" class="btn btn-primary" onclick="UI.openPRForm()">New Request</button>
          </div>` : ''}
        </div>
        <div class="card-body">
          <table><thead><tr><th>ID</th><th>Title</th><th>Category</th><th>Date</th><th>Total</th><th>Status</th><th>Actions</th></tr></thead><tbody>
            ${d.purchaseRequests.map(pr => `<tr>
              <td>${Security.esc(pr.id)}</td>
              <td><strong>${Security.esc(pr.title)}</strong>${pr.principalComment ? `<div class="text-xs text-slate-500">Note: ${Security.esc(pr.principalComment)}</div>` : ''}</td>
              <td>${Security.esc(pr.category || 'General')}</td>
              <td>${Security.esc(pr.date)}</td>
              <td>${this.fmtDaExact(pr.total)}</td>
              <td><span class="badge ${pr.status === 'approved' || pr.status === 'ordered' ? 'badge-success' : pr.status === 'pending' ? 'badge-warning' : pr.status === 'rejected' ? 'badge-danger' : 'badge-secondary'}">${Security.esc(pr.status)}</span></td>
              <td class="table-actions">
                ${role === 'principal' && pr.status === 'pending' ? `<button type="button" class="btn btn-primary btn-sm" onclick="UI.openPRApproval('${pr.id}')">Review / Approve</button>` : ''}
                ${role === 'inventory' && (pr.status === 'draft' || pr.status === 'to_be_revised') ? `<button type="button" class="btn btn-outline btn-sm" onclick="UI.openPRForm('${pr.id}')">Edit / Revise</button>` : ''}
                ${role === 'inventory' && pr.status === 'draft' ? `<button type="button" class="btn btn-primary btn-sm" onclick="UI.submitPR('${pr.id}')">Submit</button>` : ''}
                ${role === 'inventory' && pr.status === 'approved' ? `<button type="button" class="btn btn-success btn-sm" onclick="UI.openCreateRFQModal('${pr.id}')">Create RFQ</button>` : ''}
              </td>
            </tr>`).join('')}
          </tbody></table>
        </div>
      </div>
    `;
  },

  // Opens the prform from alerts popup window.
  openPRFormFromAlerts() {
    const low = DataStore.get().items.filter(i => i.active !== false && i.type !== 'durable' && i.qty <= i.minStock);
    if (!low.length) {
      this.toast('No items below minimum stock.', 'info');
      return;
    }
    this.openPRForm(null, low.map(i => ({ itemId: i.id, name: i.name, qty: Math.max(10, i.minStock * 2 - i.qty), price: i.price || 10, custom: false })));
  },

  // Opens the "pr" popup form.
  openPRForm(editId = null, presetLines = null) {
    const d = DataStore.get();
    const existing = editId ? d.purchaseRequests.find(x => x.id === editId) : null;
    const lines = presetLines || (existing ? existing.items : [{ itemId: d.items[0]?.id || '', name: d.items[0]?.name || '', qty: 10, price: d.items[0]?.price || 10, custom: false }]);

    const wrap = document.createElement('div');
    wrap.className = 'modal-overlay';
    wrap.innerHTML = `
      <div class="modal modal-lg">
        <div class="modal-header"><h3>${existing ? 'Revise Purchase Request' : 'New Purchase Request'}</h3><button type="button" class="close-btn" onclick="this.closest('.modal-overlay').remove()">&times;</button></div>
        <div class="modal-body">
          <div class="form-row">
            <div class="form-group"><label>Title <span class="req-star">*</span></label><input id="pr-t" class="form-control" value="${Security.esc(existing ? existing.title : (presetLines ? 'Replenishment from Low-Stock Alerts' : ''))}" oninput="UI.syncPRBtn()"></div>
            <div class="form-group"><label>Budget Category <span class="req-star">*</span></label><select id="pr-cat" class="form-control">${Object.keys(d.budget.categories || {}).map(c => `<option ${existing?.category === c ? 'selected' : ''}>${Security.esc(c)}</option>`).join('')}</select></div>
          </div>
          <div class="mb-2 flex justify-between items-center">
            <span class="text-xs font-bold uppercase text-slate-500">Request Lines</span>
            <div class="flex gap-2">
              <button type="button" class="btn btn-outline btn-sm" onclick="UI.addPRLine(false)">+ Catalogue Item</button>
              <button type="button" class="btn btn-outline btn-sm" onclick="UI.addPRLine(true)">+ Custom Item (A3)</button>
            </div>
          </div>
          <div id="pr-lines-box"></div>
          <div class="form-group mt-3"><label>Justification <span class="req-star">*</span></label><textarea id="pr-j" class="form-control" oninput="UI.syncPRBtn()">${Security.esc(existing ? existing.justification : '')}</textarea></div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-outline" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
          <button type="button" id="pr-draft-btn" class="btn btn-outline" disabled onclick="UI.savePR(${editId ? `'${editId}'` : 'null'}, 'draft')">Save Draft</button>
          <button type="button" id="pr-sub-btn" class="btn btn-primary" disabled onclick="UI.savePR(${editId ? `'${editId}'` : 'null'}, 'pending')">Submit for Approval</button>
        </div>
      </div>
    `;
    document.body.appendChild(wrap);
    this._tempPRLines = lines.map(x => ({ ...x }));
    this.renderPRLinesEditor();
    this.syncPRBtn();
  },

  // Add prline.
  addPRLine(custom) {
    const d = DataStore.get();
    this._tempPRLines.push(custom
      ? { itemId: 'CUSTOM-' + Date.now(), name: '', qty: 1, price: 25, custom: true }
      : { itemId: d.items[0].id, name: d.items[0].name, qty: 1, price: d.items[0].price || 10, custom: false }
    );
    this.renderPRLinesEditor();
  },

  // Draws the prlines editor page/section into #main-content.
  renderPRLinesEditor() {
    const d = DataStore.get();
    const box = document.getElementById('pr-lines-box');
    if (!box) return;
    box.innerHTML = this._tempPRLines.map((ln, i) => `
      <div class="grid grid-cols-12 gap-2 mb-2 items-center">
        <div class="col-span-6">
          ${ln.custom
            ? `<input class="form-control" placeholder="Custom item description &amp; specs *" value="${Security.esc(ln.name)}" oninput="UI._tempPRLines[${i}].name=this.value">`
            : `<select class="form-control" onchange="const it=DataStore.get().items.find(x=>x.id===this.value);UI._tempPRLines[${i}].itemId=this.value;UI._tempPRLines[${i}].name=it.name;UI._tempPRLines[${i}].price=it.price||10;UI.renderPRLinesEditor()">
                ${d.items.map(it => `<option value="${it.id}" ${it.id === ln.itemId ? 'selected' : ''}>${Security.esc(it.name)} (${UI.fmtDa(it.price || 0)})</option>`).join('')}
              </select>`}
        </div>
        <div class="col-span-2"><input type="number" min="1" class="form-control" value="${ln.qty}" oninput="UI._tempPRLines[${i}].qty=Number(this.value)||1"></div>
        <div class="col-span-2"><input type="number" step="0.01" min="0" class="form-control" value="${ln.price}" oninput="UI._tempPRLines[${i}].price=Number(this.value)||0"></div>
        <div class="col-span-2"><button type="button" class="btn btn-danger btn-sm w-full" onclick="UI._tempPRLines.splice(${i},1);UI.renderPRLinesEditor()">Remove</button></div>
      </div>
    `).join('');
  },

  // Enables the submit button only when the pr form is valid.
  syncPRBtn() {
    const t = document.getElementById('pr-t')?.value.trim();
    const j = document.getElementById('pr-j')?.value.trim();
    const ok = !!(t && j && this._tempPRLines?.length);
    const b1 = document.getElementById('pr-draft-btn');
    const b2 = document.getElementById('pr-sub-btn');
    if (b1) b1.disabled = !ok;
    if (b2) b2.disabled = !ok;
  },

  // Validates the form, saves pr in DataStore, writes audit/notification, refreshes page.
  savePR(editId, targetStatus) {
    const d = DataStore.get();
    const t = document.getElementById('pr-t').value.trim();
    const cat = document.getElementById('pr-cat').value;
    const j = document.getElementById('pr-j').value.trim();
    if (!t || !j || !this._tempPRLines.length || this._tempPRLines.some(l => !l.name.trim() || l.qty <= 0)) {
      this.toast('Title, justification, and valid item lines are required (E1).', 'danger');
      return;
    }
    const total = this._tempPRLines.reduce((s, l) => s + l.qty * l.price, 0);
    const apiItems = this._tempPRLines.map(l => ({ itemId: l.custom ? null : l.itemId, name: l.name, qty: l.qty, price: l.price }));

    this.confirmDialog(targetStatus === 'pending' ? 'Submit Purchase Request' : 'Save Draft', `${targetStatus === 'pending' ? 'Submit' : 'Save draft'} request "${t}" (${this.fmtDaExact(total)})?`, async () => {
      if (DataStore.online) {
        try {
          if (editId) {
            await ApiClient.post('procurement.php', 'updateRequest', { id: editId, title: t, category: cat, justification: j, items: apiItems });
            if (targetStatus === 'pending') await ApiClient.post('procurement.php', 'requestAction', { id: editId, requestAction: 'submit' });
          } else {
            await ApiClient.post('procurement.php', 'createRequest', { title: t, category: cat, justification: j, items: apiItems, submit: targetStatus === 'pending' });
          }
          await DataStore.refresh();
          document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
          this.renderPurchaseRequests();
          this.updateNotifCount();
          this.toast(targetStatus === 'pending' ? 'Submitted for principal approval.' : 'Draft saved.', 'success');
          return;
        } catch (err) {
          UI.toast(err.message || 'Could not save.', 'danger');
          return;
        }
      }
      if (editId) {
        const pr = d.purchaseRequests.find(x => x.id === editId);
        Object.assign(pr, { title: t, category: cat, items: [...this._tempPRLines], total, justification: j, status: targetStatus });
        DataStore.logAudit(Auth.currentUser.id, 'REVISE_PR', 'PurchaseRequest', editId, t);
      } else {
        const id = 'PR' + String(d.purchaseRequests.length + 1).padStart(3, '0');
        d.purchaseRequests.push({ id, title: t, category: cat, requestedBy: Auth.currentUser.id, date: new Date().toISOString().split('T')[0], status: targetStatus, items: [...this._tempPRLines], total, justification: j, principalComment: '' });
        DataStore.logAudit(Auth.currentUser.id, 'CREATE_PR', 'PurchaseRequest', id, t);
      }
      if (targetStatus === 'pending') DataStore.notify('principal', `Purchase request "${t}" submitted for approval`, 'warning');
      DataStore.save();
      document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
      this.renderPurchaseRequests();
      this.updateNotifCount();
      this.toast(targetStatus === 'pending' ? 'Submitted for principal approval.' : 'Draft saved.', 'success');
    });
  },

  // Submit pr.
  submitPR(id) {
    this.confirmDialog('Submit Request', `Submit purchase request ${id} for approval?`, async () => {
      if (DataStore.online) {
        try {
          await ApiClient.post('procurement.php', 'requestAction', { id, requestAction: 'submit' });
          await DataStore.refresh();
          this.renderPurchaseRequests();
          this.updateNotifCount();
          this.toast('Submitted for approval.', 'success');
          return;
        } catch (err) {
          UI.toast(err.message || 'Could not submit.', 'danger');
          return;
        }
      }
      const pr = DataStore.get().purchaseRequests.find(p => p.id === id);
      if (!pr) return;
      pr.status = 'pending';
      DataStore.notify('principal', `Purchase request ${id} awaits approval`, 'warning');
      DataStore.save();
      this.renderPurchaseRequests();
      this.updateNotifCount();
      this.toast('Submitted for approval.', 'success');
    });
  },

  // Opens the prapproval popup window.
  openPRApproval(id) {
    const d = DataStore.get();
    const pr = d.purchaseRequests.find(p => p.id === id);
    if (!pr) return;
    const catInfo = d.budget.categories?.[pr.category] || { allocated: d.budget.total, spent: d.budget.spent };
    const remainingCat = Math.max(0, catInfo.allocated - catInfo.spent);
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal modal-lg">
        <div class="modal-header"><h3>Review Purchase Request — ${Security.esc(pr.title)}</h3><button type="button" class="close-btn" onclick="this.closest('.modal-overlay').remove()">&times;</button></div>
        <div class="modal-body">
          <div id="pra-err"></div>
          <div class="alert">
            Category: <strong>${Security.esc(pr.category || 'General')}</strong> • Remaining Category Budget: <strong>${this.fmtDa(remainingCat)}</strong> • Request Total: <strong id="pra-total">${this.fmtDaExact(pr.total)}</strong>
          </div>
          <p class="text-xs mb-3"><strong>Justification:</strong> ${Security.esc(pr.justification || '—')}</p>
          <table><thead><tr><th>Item</th><th>Requested Qty</th><th>Approved Qty (A3)</th><th>Unit Price</th><th>Line Total</th></tr></thead><tbody>
            ${pr.items.map((it, idx) => `<tr>
              <td>${Security.esc(it.name)}</td>
              <td>${it.qty}</td>
              <td><input type="number" min="0" max="${it.qty}" class="form-control pra-qty" data-idx="${idx}" style="width:90px;" value="${it.qty}" oninput="UI.recalcPRApproval(${pr.items.map(x => x.price).join(',')})"></td>
              <td>${this.fmtDaExact(it.price)}</td>
              <td class="pra-line-tot">${this.fmtDaExact(it.qty * it.price)}</td>
            </tr>`).join('')}
          </tbody></table>
          <div class="form-group mt-3"><label>Comment / Rejection or Revision Reason <span class="req-star">*</span> (required for Reject / Revise)</label><textarea id="pra-c" class="form-control"></textarea></div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-outline" onclick="UI.decidePR('${id}','to_be_revised', ${remainingCat})">Return (To Be Revised)</button>
          <button type="button" class="btn btn-danger" onclick="UI.decidePR('${id}','rejected', ${remainingCat})">Reject</button>
          <button type="button" class="btn btn-success" onclick="UI.decidePR('${id}','approved', ${remainingCat})">Approve</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  },

  // Recalculates totals for prapproval when inputs change.
  recalcPRApproval(...prices) {
    const inputs = document.querySelectorAll('.pra-qty');
    const cells = document.querySelectorAll('.pra-line-tot');
    let sum = 0;
    inputs.forEach((inp, i) => {
      const q = Math.max(0, Number(inp.value) || 0);
      const p = prices[i] || 0;
      const lt = q * p;
      sum += lt;
      if (cells[i]) cells[i].textContent = this.fmtDaExact(lt);
    });
    const totEl = document.getElementById('pra-total');
    if (totEl) totEl.textContent = this.fmtDaExact(sum);
    return sum;
  },

  // Records the approve/reject decision for pr.
  decidePR(id, status, remainingCat) {
    const d = DataStore.get();
    const pr = d.purchaseRequests.find(p => p.id === id);
    const c = document.getElementById('pra-c').value.trim();

    if ((status === 'rejected' || status === 'to_be_revised') && !c) {
      document.getElementById('pra-err').innerHTML = `<div class="alert alert-danger">A reason/comment is mandatory when rejecting or returning a request.</div>`;
      return;
    }
    if (status === 'approved' && !(pr.justification || '').trim()) {
      document.getElementById('pra-err').innerHTML = `<div class="alert alert-danger">Missing justification (E2). Return for revision instead.</div>`;
      return;
    }

    const inputs = Array.from(document.querySelectorAll('.pra-qty'));
    const updatedItems = pr.items.map((it, idx) => ({ ...it, qty: Math.max(0, Number(inputs[idx]?.value ?? it.qty)) }));
    const finalTotal = updatedItems.reduce((s, x) => s + x.qty * x.price, 0);

    if (status === 'approved' && finalTotal > remainingCat) {
      document.getElementById('pra-err').innerHTML = `<div class="alert alert-danger"><strong>Budget Exceeded (E1):</strong> Approved amount (${this.fmtDaExact(finalTotal)}) exceeds remaining category budget (${this.fmtDa(remainingCat)}). Reduce quantities (A3) or reject.</div>`;
      return;
    }

    this.confirmDialog(`Confirm ${status.toUpperCase()}`, `Apply decision "${status}" for ${pr.id} (${this.fmtDaExact(finalTotal)})?`, async () => {
      if (DataStore.online) {
        try {
          const actionMap = { approved: 'approve', rejected: 'reject', to_be_revised: 'revise' };
          const body = { id, requestAction: actionMap[status] || status, note: c };
          if (status === 'approved') body.approvedQtys = updatedItems.map(it => ({ lineId: it.lineId, approvedQty: it.qty }));
          await ApiClient.post('procurement.php', 'requestAction', body);
          await DataStore.refresh();
          document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
          this.renderPurchaseRequests();
          this.updateNotifCount();
          this.toast(`Request ${status}.`, 'success');
          return;
        } catch (err) {
          UI.toast(err.message || 'Could not update request.', 'danger');
          return;
        }
      }
      pr.items = updatedItems;
      pr.total = finalTotal;
      pr.status = status;
      pr.principalComment = c || status;
      if (status === 'approved') {
        d.budget.committed += finalTotal;
      }
      DataStore.logAudit(Auth.currentUser.id, status.toUpperCase(), 'PurchaseRequest', id, `${pr.title} (${this.fmtDaExact(finalTotal)})`);
      DataStore.notify('inventory', `PR ${id} marked ${status}`, status === 'approved' ? 'success' : 'warning');
      DataStore.save();
      document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
      this.renderPurchaseRequests();
      this.updateNotifCount();
      this.toast(`Request ${status}.`, 'success');
    });
  }
});
