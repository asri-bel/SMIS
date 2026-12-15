/* ==========================================================
   FILE: js/pages/rfqs-quotations.js
   PAGES: RFQs + QUOTATIONS  (view ids: rfqs, quotations)
   Sidebar: "RFQs" (principal, inventory, supplier) and "Quotations" (principal)
   Create RFQ, suppliers submit quotes, compare/sort quotes, select winner.
   
   Adds its functions to the global UI object (see js/core/ui-core.js).
   ========================================================== */

Object.assign(UI, {
  // Opens the "create rfq" popup window.
  openCreateRFQModal(prId) {
    const d = DataStore.get();
    const pr = d.purchaseRequests.find(x => x.id === prId);
    if (!pr || pr.status !== 'approved') {
      this.toast('Purchase request must be approved first (E1).', 'danger');
      return;
    }
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal modal-lg">
        <div class="modal-header"><h3>Create Request for Quotation — ${Security.esc(pr.title)}</h3><button type="button" class="close-btn" onclick="this.closest('.modal-overlay').remove()">&times;</button></div>
        <div class="modal-body">
          <div id="rfq-err"></div>
          <div class="form-row">
            <div class="form-group"><label>Response Deadline <span class="req-star">*</span></label><input type="date" id="rfq-dl" class="form-control" value="2026-12-31"></div>
            <div class="form-group"><label>Call for Tenders Mode</label><label class="flex items-center gap-2 mt-2 text-xs"><input type="checkbox" id="rfq-all-sup" onchange="UI.toggleRFQSuppliers()"> Invite all registered suppliers (A1)</label></div>
          </div>
          <div class="form-group" id="rfq-sup-group">
            <label>Select Suppliers to Consult <span class="req-star">*</span></label>
            <div class="grid grid-cols-2 gap-2">
              ${d.suppliers.map(s => `<label class="flex items-center gap-2 p-2 border border-slate-200 rounded text-xs cursor-pointer"><input type="checkbox" class="rfq-sup-chk" value="${s.id}" ${s.id === 'SUP001' ? 'checked' : ''}><span>${Security.esc(s.name)} (${Security.esc(s.category || 'General')})</span></label>`).join('')}
            </div>
          </div>
          <div class="form-group">
            <label>Required Offer Terms &amp; Documents</label>
            <div class="grid grid-cols-3 gap-2 text-xs">
              <label class="flex items-center gap-1.5"><input type="checkbox" id="req-tax" checked> Taxes</label>
              <label class="flex items-center gap-1.5"><input type="checkbox" id="req-war" checked> Warranty</label>
              <label class="flex items-center gap-1.5"><input type="checkbox" id="req-pay" checked> Payment Terms</label>
              <label class="flex items-center gap-1.5"><input type="checkbox" id="req-cnt" checked> Country of Origin</label>
              <label class="flex items-center gap-1.5"><input type="checkbox" id="req-exp" checked> Shelf Life / Expiry</label>
              <label class="flex items-center gap-1.5"><input type="checkbox" id="req-doc" checked> Compliance Docs</label>
            </div>
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-outline" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
          <button type="button" class="btn btn-primary" onclick="UI.confirmCreateRFQ('${prId}')">Send RFQ</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  },

  // Shows/hides or switches: rfqsuppliers.
  toggleRFQSuppliers() {
    const all = document.getElementById('rfq-all-sup')?.checked;
    document.querySelectorAll('.rfq-sup-chk').forEach(c => { c.checked = all || c.checked; });
  },

  // Final confirmation step: create rfq - applies the change and refreshes.
  confirmCreateRFQ(prId) {
    const d = DataStore.get();
    const pr = d.purchaseRequests.find(p => p.id === prId);
    const deadline = document.getElementById('rfq-dl').value;
    const today = new Date().toISOString().split('T')[0];
    if (!deadline || deadline < today) {
      document.getElementById('rfq-err').innerHTML = `<div class="alert alert-danger">Deadline must be a future date.</div>`;
      return;
    }
    const selected = Array.from(document.querySelectorAll('.rfq-sup-chk:checked')).map(x => x.value);
    if (!selected.length) {
      document.getElementById('rfq-err').innerHTML = `<div class="alert alert-danger">Select at least one supplier (E2).</div>`;
      return;
    }

    this.confirmDialog('Send RFQ', `Send RFQ to ${selected.length} supplier(s) with deadline ${deadline}?`, async () => {
      if (DataStore.online) {
        try {
          await ApiClient.post('procurement.php', 'createRfq', {
            prId,
            title: `RFQ - ${pr.title}`,
            deadline,
            invitedSuppliers: selected,
            inviteAll: !!document.getElementById('rfq-all-sup')?.checked
          });
          await DataStore.refresh();
          document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
          this.renderPurchaseRequests();
          this.updateNotifCount();
          this.toast('RFQ sent.', 'success');
          return;
        } catch (err) {
          UI.toast(err.message || 'Could not create RFQ.', 'danger');
          return;
        }
      }
      const rfq = {
        id: 'RFQ' + String(d.rfqs.length + 1).padStart(3, '0'),
        prId,
        title: `RFQ - ${pr.title}`,
        createdBy: Auth.currentUser.id,
        createdAt: today,
        deadline,
        status: 'open',
        items: pr.items,
        invitedSuppliers: selected,
        requirements: {
          taxes: document.getElementById('req-tax').checked,
          warranty: document.getElementById('req-war').checked,
          paymentTerms: document.getElementById('req-pay').checked,
          countryOfOrigin: document.getElementById('req-cnt').checked,
          shelfLife: document.getElementById('req-exp').checked,
          complianceDocs: document.getElementById('req-doc').checked
        }
      };
      d.rfqs.push(rfq);
      pr.status = 'consultation_in_progress';
      DataStore.notify('supplier', `New RFQ ${rfq.id} available (deadline ${deadline})`, 'info');
      DataStore.logAudit(Auth.currentUser.id, 'CREATE_RFQ', 'RFQ', rfq.id, `Sent to ${selected.length} suppliers`);
      DataStore.save();
      document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
      this.renderPurchaseRequests();
      this.updateNotifCount();
      this.toast('RFQ sent.', 'success');
    });
  },

  // Draws the rfqs page/section into #main-content.
  renderRFQs() {
    const d = DataStore.get();
    const role = Auth.currentUser.role;
    document.getElementById('main-content').innerHTML = `
      <div class="card">
        <div class="card-header"><h3>Requests for Quotation</h3></div>
        <div class="card-body">
          <table><thead><tr><th>ID</th><th>Title</th><th>Deadline</th><th>Remaining</th><th>Status</th><th>Actions</th></tr></thead><tbody>
            ${d.rfqs.map(r => {
              const expired = this.daysUntil(r.deadline) < 0;
              return `<tr>
                <td>${Security.esc(r.id)}</td>
                <td><strong>${Security.esc(r.title)}</strong></td>
                <td>${Security.esc(r.deadline)}</td>
                <td><span class="badge ${expired ? 'badge-danger' : 'badge-info'}">${this.timeRemaining(r.deadline)}</span></td>
                <td><span class="badge ${r.status === 'open' && !expired ? 'badge-success' : 'badge-secondary'}">${expired ? 'Expired/Closed' : r.status}</span></td>
                <td>${role === 'supplier' && r.status === 'open' && !expired ? `<button type="button" class="btn btn-primary btn-sm" onclick="UI.openQuotationForm('${r.id}')">Submit / Edit Quote</button>` : ''}</td>
              </tr>`;
            }).join('')}
          </tbody></table>
        </div>
      </div>
    `;
  },

  // Opens the "quotation" popup form.
  openQuotationForm(rfqId) {
    const d = DataStore.get();
    const rfq = d.rfqs.find(r => r.id === rfqId);
    if (!rfq) return;
    const expired = this.daysUntil(rfq.deadline) < 0;
    const existing = d.quotations.find(q => q.rfqId === rfqId && q.supplierId === 'SUP001');
    const initPrice = existing?.items?.[0]?.unitPrice || 40;
    const initTax = existing?.items?.[0]?.tax ?? 20;

    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal modal-lg">
        <div class="modal-header"><h3>Quotation — ${Security.esc(rfq.title)}</h3><button type="button" class="close-btn" onclick="this.closest('.modal-overlay').remove()">&times;</button></div>
        <div class="modal-body">
          <div id="qf-err"></div>
          <div class="alert ${expired ? 'alert-danger' : 'alert-info'}">
            Deadline: <strong>${Security.esc(rfq.deadline)}</strong> • Time Remaining: <strong>${this.timeRemaining(rfq.deadline)}</strong>
            ${existing ? ` • Current Version: <strong>v${existing.version || 1}</strong> (${Security.esc(existing.status)})` : ''}
          </div>
          <div class="form-row-3">
            <div class="form-group"><label>Unit Price (DA) <span class="req-star">*</span></label><input type="number" step="0.01" id="qf-p" class="form-control" value="${initPrice}" oninput="UI.recalcQuoteTotal(${rfq.items[0]?.qty || 20})"></div>
            <div class="form-group"><label>Tax (%) <span class="req-star">*</span></label><input type="number" step="0.1" id="qf-t" class="form-control" value="${initTax}" oninput="UI.recalcQuoteTotal(${rfq.items[0]?.qty || 20})"></div>
            <div class="form-group"><label>Delivery Days <span class="req-star">*</span></label><input type="number" id="qf-d" class="form-control" value="${existing?.deliveryDays || 7}"></div>
          </div>
          <div class="form-row-3">
            <div class="form-group"><label>Payment Terms <span class="req-star">*</span></label><input id="qf-pay" class="form-control" value="${Security.esc(existing?.paymentTerms || 'Net 30')}"></div>
            <div class="form-group"><label>Warranty <span class="req-star">*</span></label><input id="qf-war" class="form-control" value="${Security.esc(existing?.warranty || '1 year')}"></div>
            <div class="form-group"><label>Offer Validity Date <span class="req-star">*</span></label><input type="date" id="qf-val" class="form-control" value="${Security.esc(existing?.validity || rfq.deadline)}"></div>
          </div>
          <div class="form-row-3">
            <div class="form-group"><label>Country of Origin <span class="req-star">*</span></label><input id="qf-cnt" class="form-control" value="${Security.esc(existing?.country || 'France')}"></div>
            <div class="form-group"><label>Shelf Life / Expiry</label><input id="qf-sh" class="form-control" value="${Security.esc(existing?.shelfLife || '18 months')}"></div>
            <div class="form-group"><label>Compliance Doc Ref <span class="req-star">*</span></label><input id="qf-doc" class="form-control" value="${Security.esc(existing?.complianceDoc || 'ISO-COMPLIANCE.pdf')}"></div>
          </div>
          <div class="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs mt-2">
            Qty: <strong>${rfq.items[0]?.qty || 20}</strong> • Auto-Calculated Total (incl. tax): <strong id="qf-tot">${UI.fmtDaExact(0)}</strong>
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-outline" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
          <button type="button" class="btn btn-outline" ${expired ? 'disabled' : ''} onclick="UI.saveQuotation('${rfqId}', 'draft')">Save Draft (A1)</button>
          <button type="button" class="btn btn-primary" ${expired ? 'disabled' : ''} onclick="UI.saveQuotation('${rfqId}', 'submitted')">Submit Quotation</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    this.recalcQuoteTotal(rfq.items[0]?.qty || 20);
  },

  // Recalculates totals for quote total when inputs change.
  recalcQuoteTotal(qty) {
    const p = Number(document.getElementById('qf-p')?.value) || 0;
    const t = Number(document.getElementById('qf-t')?.value) || 0;
    const tot = qty * p * (1 + t / 100);
    const el = document.getElementById('qf-tot');
    if (el) el.textContent = this.fmtDaExact(tot);
  },

  // Validates the form, saves quotation in DataStore, writes audit/notification, refreshes page.
  saveQuotation(rfqId, mode) {
    const d = DataStore.get();
    const rfq = d.rfqs.find(r => r.id === rfqId);
    if (this.daysUntil(rfq.deadline) < 0) {
      document.getElementById('qf-err').innerHTML = `<div class="alert alert-danger">Deadline has passed (E1).</div>`;
      return;
    }
    const price = Number(document.getElementById('qf-p').value);
    const tax = Number(document.getElementById('qf-t').value) || 0;
    const days = Number(document.getElementById('qf-d').value);
    const paymentTerms = document.getElementById('qf-pay').value.trim();
    const warranty = document.getElementById('qf-war').value.trim();
    const validity = document.getElementById('qf-val').value;
    const country = document.getElementById('qf-cnt').value.trim();
    const shelfLife = document.getElementById('qf-sh').value.trim();
    const complianceDoc = document.getElementById('qf-doc').value.trim();

    if (!price || price <= 0 || !days || !paymentTerms || !warranty || !validity || !country) {
      document.getElementById('qf-err').innerHTML = `<div class="alert alert-danger">Complete all * required fields (E2).</div>`;
      return;
    }
    if (validity < new Date().toISOString().split('T')[0]) {
      document.getElementById('qf-err').innerHTML = `<div class="alert alert-danger">Offer validity period cannot be already expired (E3).</div>`;
      return;
    }

    const runSave = async () => {
      if (DataStore.online) {
        try {
          await ApiClient.post('procurement.php', 'submitQuotation', {
            rfqId,
            supplierId: 'SUP001',
            items: rfq.items.map(i => ({ rfqLineId: i.lineId, qty: i.qty, unitPrice: price, tax })),
            deliveryDays: days,
            paymentTerms,
            warranty,
            validity,
            country,
            shelfLife,
            complianceDoc
          });
          await DataStore.refresh();
          document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
          this.renderRFQs();
          this.updateNotifCount();
          this.toast(mode === 'draft' ? 'Quotation saved as draft.' : 'Quotation submitted.', 'success');
          return;
        } catch (err) {
          UI.toast(err.message || 'Could not save quotation.', 'danger');
          return;
        }
      }
      const existingIdx = d.quotations.findIndex(q => q.rfqId === rfqId && q.supplierId === 'SUP001');
      const payload = {
        id: existingIdx >= 0 ? d.quotations[existingIdx].id : ('QUO' + String(d.quotations.length + 1).padStart(3, '0')),
        rfqId,
        supplierId: 'SUP001',
        submittedAt: new Date().toISOString().split('T')[0],
        status: mode,
        items: rfq.items.map(i => ({ ...i, unitPrice: price, tax })),
        deliveryDays: days,
        paymentTerms,
        warranty,
        validity,
        country,
        shelfLife,
        complianceDoc,
        version: existingIdx >= 0 ? (d.quotations[existingIdx].version || 1) + 1 : 1,
        history: existingIdx >= 0 ? [...(d.quotations[existingIdx].history || []), { version: d.quotations[existingIdx].version || 1, date: new Date().toISOString().split('T')[0] }] : []
      };
      if (existingIdx >= 0) d.quotations[existingIdx] = payload;
      else d.quotations.push(payload);
      if (mode === 'submitted') DataStore.notify('principal', `Quotation ${payload.id} submitted for ${rfq.title}`, 'info');
      DataStore.save();
      document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
      this.renderRFQs();
      this.updateNotifCount();
      this.toast(mode === 'draft' ? 'Quotation saved as draft.' : 'Quotation submitted.', 'success');
    };

    if (mode === 'submitted') this.confirmDialog('Submit Quotation', `Submit quotation for ${rfq.title}?`, runSave);
    else runSave();
  },

  // Draws the quotations page/section into #main-content.
  renderQuotations() {
    const d = DataStore.get();
    const isPrincipal = Auth.currentUser.role === 'principal';
    const rows = d.quotations.map(q => {
      const sup = d.suppliers.find(s => s.id === q.supplierId);
      const total = q.items.reduce((s, it) => s + it.qty * it.unitPrice * (1 + (it.tax || 0) / 100), 0);
      const validityOk = !q.validity || this.daysUntil(q.validity) >= 0;
      const docOk = !!q.complianceDoc;
      const compliant = validityOk && docOk;
      return { q, sup, total, compliant, validityOk, docOk };
    });

    rows.sort((a, b) => {
      const dir = this._quoteSort.dir === 'asc' ? 1 : -1;
      if (this._quoteSort.key === 'delivery') return (a.q.deliveryDays - b.q.deliveryDays) * dir;
      if (this._quoteSort.key === 'rating') return ((a.sup?.rating || 0) - (b.sup?.rating || 0)) * dir;
      return (a.total - b.total) * dir;
    });

    const lowestPrice = rows.length ? Math.min(...rows.map(r => r.total)) : 0;

    document.getElementById('main-content').innerHTML = `
      <div class="card">
        <div class="card-header">
          <h3>Supplier Quotations Comparison (UC7)</h3>
          ${isPrincipal ? `<button type="button" class="btn btn-outline btn-sm" onclick="UI.openExceptionSelectionModal()">Exception / Split Selection (A2/A3)</button>` : ''}
        </div>
        <div class="card-body">
          <div class="alert">Lowest price and full compliance are highlighted. Click column headers to sort by Total Price, Delivery Days, or Supplier Rating.</div>
          <table><thead><tr>
            <th>Quote</th><th>Supplier</th>
            <th class="sortable" onclick="UI.sortQuotes('total')">Total (incl. Tax) &#8597;</th>
            <th class="sortable" onclick="UI.sortQuotes('delivery')">Delivery &#8597;</th>
            <th class="sortable" onclick="UI.sortQuotes('rating')">Rating &#8597;</th>
            <th>Compliance &amp; Terms</th>
            <th>Status</th>
            ${isPrincipal ? '<th>Actions</th>' : ''}
          </tr></thead><tbody>
            ${rows.map(({ q, sup, total, compliant, validityOk, docOk }) => {
              const isLowest = Math.abs(total - lowestPrice) < 0.01;
              return `<tr class="${isLowest && compliant ? 'row-warning' : ''}">
                <td><strong>${Security.esc(q.id)}</strong> <span class="text-xs text-slate-400">v${q.version || 1}</span></td>
                <td>${Security.esc(sup ? sup.name : q.supplierId)}</td>
                <td><strong>${this.fmtDaExact(total)}</strong> ${isLowest ? '<span class="badge badge-warning">Lowest Price</span>' : ''}</td>
                <td>${q.deliveryDays} days</td>
                <td>${sup?.rating ?? '—'}/5</td>
                <td class="text-xs">
                  ${compliant ? `<span class="badge badge-success">Compliant</span>` : `<span class="badge badge-danger">Non-Compliant</span>`}
                  <div class="text-slate-500 mt-0.5">${Security.esc(q.paymentTerms || 'Net 30')} • ${Security.esc(q.warranty || '—')} • Val: ${Security.esc(q.validity || '—')} ${!validityOk ? '(Expired)' : ''} ${!docOk ? '(Missing Doc)' : ''}</div>
                </td>
                <td><span class="badge ${q.status === 'selected' ? 'badge-success' : q.status === 'rejected' ? 'badge-danger' : 'badge-info'}">${Security.esc(q.status)}</span></td>
                ${isPrincipal ? `<td>${q.status !== 'selected' && q.status !== 'rejected' ? `<button type="button" class="btn btn-success btn-sm" onclick="UI.selectQuotation('${q.id}')">Select &amp; Create PO</button>` : ''}</td>` : ''}
              </tr>`;
            }).join('')}
          </tbody></table>
        </div>
      </div>
    `;
  },

  // Sort quotes.
  sortQuotes(key) {
    if (this._quoteSort.key === key) this._quoteSort.dir = this._quoteSort.dir === 'asc' ? 'desc' : 'asc';
    else { this._quoteSort.key = key; this._quoteSort.dir = 'asc'; }
    this.renderQuotations();
  },

  // Select quotation.
  selectQuotation(qId) {
    const d = DataStore.get();
    const q = d.quotations.find(x => x.id === qId);
    if (!q) return;
    const sup = d.suppliers.find(s => s.id === q.supplierId);
    const total = q.items.reduce((s, it) => s + it.qty * it.unitPrice * (1 + (it.tax || 0) / 100), 0);
    const validityOk = !q.validity || this.daysUntil(q.validity) >= 0;
    const docOk = !!q.complianceDoc;
    if (!validityOk || !docOk) {
      this.toast('Quote is non-compliant (expired validity or missing compliance doc). Use Exception Selection (A2) with justification if needed.', 'danger');
      return;
    }

    const remainingBudget = Math.max(0, d.budget.total - d.budget.spent);
    if (total > remainingBudget) {
      this.toast(`Selected quotation (${this.fmtDaExact(total)}) exceeds available budget (${this.fmtDa(remainingBudget)}) (E2).`, 'danger');
      return;
    }

    this.confirmDialog('Select Quotation & Generate PO', `Award PO to ${sup?.name || q.supplierId} for ${this.fmtDaExact(total)} and reject competing quotes?`, async () => {
      if (DataStore.online) {
        try {
          const reason = `Selected compliant quotation ${q.id} from ${sup?.name || q.supplierId} (${this.fmtDaExact(total)}).`;
          const res = await ApiClient.post('procurement.php', 'selectSupplier', { quotationId: qId, reason, isException: false });
          await DataStore.refresh();
          document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
          this.renderQuotations();
          this.updateNotifCount();
          this.toast(`Quotation selected and Purchase Order ${res?.orderId || ''} generated.`, 'success');
          return;
        } catch (err) {
          UI.toast(err.message || 'Could not select supplier.', 'danger');
          return;
        }
      }
      q.status = 'selected';
      d.quotations.forEach(other => {
        if (other.rfqId === q.rfqId && other.id !== q.id && other.status !== 'selected') other.status = 'rejected';
      });
      const rfq = d.rfqs.find(r => r.id === q.rfqId);
      if (rfq) rfq.status = 'closed';
      const pr = rfq ? d.purchaseRequests.find(p => p.id === rfq.prId) : null;
      if (pr) pr.status = 'ordered';

      const po = {
        id: 'PO' + String(d.purchaseOrders.length + 1).padStart(3, '0'),
        quotationId: q.id,
        rfqId: q.rfqId,
        supplierId: q.supplierId,
        category: pr?.category || 'General',
        createdAt: new Date().toISOString().split('T')[0],
        status: 'pending_ack',
        total,
        expectedDelivery: new Date(Date.now() + (q.deliveryDays || 7) * 86400000).toISOString().split('T')[0],
        delayReason: '',
        acknowledged: false,
        lines: q.items.map(it => ({ ...it, deliveredTotal: 0 }))
      };
      d.purchaseOrders.push(po);
      d.budget.committed += total;
      DataStore.notify('supplier', `New Purchase Order ${po.id} issued (${this.fmtDaExact(total)})`, 'success');
      DataStore.notify('inventory', `Purchase Order ${po.id} issued for upcoming delivery`, 'info');
      DataStore.logAudit(Auth.currentUser.id, 'AWARD_PO', 'PurchaseOrder', po.id, `Awarded to ${sup?.name} (${this.fmtDaExact(total)})`);
      DataStore.save();
      document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
      this.renderQuotations();
      this.updateNotifCount();
      this.toast(`Quotation selected and Purchase Order ${po.id} generated.`, 'success');
    });
  },

  // Opens the "exception selection" popup window.
  openExceptionSelectionModal() {
    const d = DataStore.get();
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal">
        <div class="modal-header"><h3>Exception / Split Selection (A2 / A3)</h3><button type="button" class="close-btn" onclick="this.closest('.modal-overlay').remove()">&times;</button></div>
        <div class="modal-body">
          <div class="form-group">
            <label>Quotation <span class="req-star">*</span></label>
            <select id="ex-q" class="form-control">${d.quotations.map(q => {
              const s = d.suppliers.find(x => x.id === q.supplierId);
              return `<option value="${q.id}">${Security.esc(q.id)} — ${Security.esc(s?.name || q.supplierId)}</option>`;
            }).join('')}</select>
          </div>
          <div class="form-group">
            <label>Written Justification (Mandatory for non-lowest or non-compliant quote) <span class="req-star">*</span></label>
            <textarea id="ex-j" class="form-control" placeholder="e.g. Faster delivery or urgent laboratory need"></textarea>
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-outline" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
          <button type="button" class="btn btn-primary" onclick="UI.confirmExceptionSelection()">Award PO with Justification</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  },

  // Final confirmation step: exception selection - applies the change and refreshes.
  confirmExceptionSelection() {
    const j = document.getElementById('ex-j').value.trim();
    if (!j) { this.toast('Written justification is required for exception selection (E1).', 'danger'); return; }
    const qId = document.getElementById('ex-q').value;
    const d = DataStore.get();
    const q = d.quotations.find(x => x.id === qId);
    const total = q.items.reduce((s, it) => s + it.qty * it.unitPrice * (1 + (it.tax || 0) / 100), 0);
    this.confirmDialog('Confirm Exception PO', `Create PO ${q.id} with recorded justification?`, async () => {
      if (DataStore.online) {
        try {
          const res = await ApiClient.post('procurement.php', 'selectSupplier', { quotationId: qId, reason: j, isException: true });
          await DataStore.refresh();
          document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
          this.renderQuotations();
          this.toast(`Exception PO ${res?.orderId || ''} created.`, 'success');
          return;
        } catch (err) {
          UI.toast(err.message || 'Could not create exception PO.', 'danger');
          return;
        }
      }
      q.status = 'selected';
      const po = {
        id: 'PO' + String(d.purchaseOrders.length + 1).padStart(3, '0'),
        quotationId: q.id,
        rfqId: q.rfqId,
        supplierId: q.supplierId,
        category: 'General',
        createdAt: new Date().toISOString().split('T')[0],
        status: 'pending_ack',
        total,
        expectedDelivery: new Date(Date.now() + (q.deliveryDays || 7) * 86400000).toISOString().split('T')[0],
        delayReason: '',
        acknowledged: false,
        justification: j,
        lines: q.items.map(it => ({ ...it, deliveredTotal: 0 }))
      };
      d.purchaseOrders.push(po);
      DataStore.logAudit(Auth.currentUser.id, 'EXCEPTION_PO', 'PurchaseOrder', po.id, j);
      DataStore.save();
      document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
      this.renderQuotations();
      this.toast(`Exception PO ${po.id} created.`, 'success');
    });
  }
});
