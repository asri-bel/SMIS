/* ==========================================================
   FILE: js/pages/invoices-payments.js
   PAGE: INVOICES & PAYMENTS  (view id: invoices)
   Sidebar: "Invoices" | Roles: principal, inventory, supplier
   Submit invoice, 3-way match (PO/delivery/invoice), pay invoice.
   
   Adds its functions to the global UI object (see js/core/ui-core.js).
   ========================================================== */

Object.assign(UI, {
  // Draws the invoices page/section into #main-content.
  renderInvoices() {
    const d = DataStore.get();
    const role = Auth.currentUser.role;
    document.getElementById('main-content').innerHTML = `
      <div class="card">
        <div class="card-header">
          <h3>Invoices &amp; Payments (3-Way Match)</h3>
          ${role === 'supplier' ? `<button type="button" class="btn btn-primary" onclick="UI.openSubmitInvoice()">Submit Invoice</button>` : ''}
        </div>
        <div class="card-body">
          <table><thead><tr><th>Invoice</th><th>PO</th><th>Supplier</th><th>Total</th><th>Paid</th><th>Status</th><th>Actions</th></tr></thead><tbody>
            ${d.invoices.map(inv => {
              const sup = d.suppliers.find(s => s.id === inv.supplierId);
              const paidAmt = inv.paidAmount || 0;
              return `<tr>
                <td><strong>${Security.esc(inv.invoiceNumber)}</strong></td>
                <td>${Security.esc(inv.poId)}</td>
                <td>${Security.esc(sup ? sup.name : inv.supplierId)}</td>
                <td>${this.fmtDaExact(inv.total)}</td>
                <td>${this.fmtDaExact(paidAmt)}</td>
                <td><span class="badge ${inv.status === 'paid' ? 'badge-success' : inv.status === 'validated' ? 'badge-info' : inv.status === 'disputed' ? 'badge-danger' : 'badge-warning'}">${Security.esc(inv.status)}</span></td>
                <td class="table-actions">
                  ${role === 'inventory' && inv.status === 'to_match' ? `<button type="button" class="btn btn-primary btn-sm" onclick="UI.openThreeWayMatch('${inv.id}')">3-Way Match</button>` : ''}
                  ${role === 'principal' && inv.status === 'validated' ? `<button type="button" class="btn btn-success btn-sm" onclick="UI.openPayInvoice('${inv.id}')">Record Payment</button>` : ''}
                </td>
              </tr>`;
            }).join('')}
          </tbody></table>
        </div>
      </div>
    `;
  },

  // Opens the submit invoice popup window.
  openSubmitInvoice() {
    const d = DataStore.get();
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal">
        <div class="modal-header"><h3>Submit Supplier Invoice</h3><button type="button" class="close-btn" onclick="this.closest('.modal-overlay').remove()">&times;</button></div>
        <div class="modal-body">
          <div class="form-row">
            <div class="form-group"><label>Purchase Order <span class="req-star">*</span></label><select id="si-po" class="form-control" onchange="UI.autofillInvoicePO()">${d.purchaseOrders.map(p => `<option value="${p.id}">${Security.esc(p.id)} (${UI.fmtDaExact(p.total)})</option>`).join('')}</select></div>
            <div class="form-group"><label>Invoice Number <span class="req-star">*</span></label><input id="si-num" class="form-control" value="INV-${Date.now().toString().slice(-4)}"></div>
          </div>
          <div class="form-row">
            <div class="form-group"><label>Amount (DA) <span class="req-star">*</span></label><input type="number" step="0.01" id="si-amt" class="form-control" value="${d.purchaseOrders[0]?.total || 100}"></div>
            <div class="form-group"><label>Attachment Reference</label><input id="si-f" class="form-control" value="invoice_scan.pdf"></div>
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-outline" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
          <button type="button" class="btn btn-primary" onclick="UI.saveSupplierInvoice()">Submit Invoice</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  },

  // Autofill invoice po.
  autofillInvoicePO() {
    const poId = document.getElementById('si-po')?.value;
    const po = DataStore.get().purchaseOrders.find(x => x.id === poId);
    if (po) document.getElementById('si-amt').value = po.total;
  },

  // Validates the form, saves supplier invoice in DataStore, writes audit/notification, refreshes page.
  saveSupplierInvoice() {
    const d = DataStore.get();
    const poId = document.getElementById('si-po').value;
    const po = d.purchaseOrders.find(x => x.id === poId);
    const num = document.getElementById('si-num').value.trim();
    const amt = Number(document.getElementById('si-amt').value);
    const f = document.getElementById('si-f').value.trim();
    if (!num || !amt) { this.toast('Invoice number and amount are required.', 'danger'); return; }

    this.confirmDialog('Submit Invoice', `Submit invoice ${num} for ${this.fmtDaExact(amt)} against ${poId}?`, async () => {
      if (DataStore.online) {
        try {
          await ApiClient.post('procurement.php', 'submitInvoice', {
            poId,
            invoiceNumber: num,
            invoiceDate: new Date().toISOString().split('T')[0],
            dueDate: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
            total: amt,
            file: f
          });
          await DataStore.refresh();
          document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
          this.renderInvoices();
          this.updateNotifCount();
          this.toast('Invoice submitted.', 'success');
          return;
        } catch (err) {
          UI.toast(err.message || 'Could not save.', 'danger');
          return;
        }
      }
      const inv = {
        id: 'INV' + String(d.invoices.length + 1).padStart(3, '0'),
        poId,
        supplierId: po.supplierId,
        category: po.category || 'General',
        invoiceNumber: num,
        invoiceDate: new Date().toISOString().split('T')[0],
        dueDate: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
        status: 'to_match',
        total: amt,
        paidAmount: 0,
        disputeReason: '',
        matched: false,
        validated: false,
        paid: false,
        file: f,
        payments: []
      };
      d.invoices.push(inv);
      DataStore.notify('inventory', `New invoice ${num} received for ${poId} — 3-way match needed`, 'info');
      DataStore.save();
      document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
      this.renderInvoices();
      this.updateNotifCount();
      this.toast('Invoice submitted.', 'success');
    });
  },

  // Opens the three way match popup window.
  openThreeWayMatch(invId) {
    const d = DataStore.get();
    const inv = d.invoices.find(x => x.id === invId);
    const po = d.purchaseOrders.find(x => x.id === inv.poId);
    const del = d.deliveries.find(x => x.poId === inv.poId && x.inspected);
    const acceptedQty = del?.items?.[0]?.acceptedQty ?? 0;
    const unitPrice = po?.lines?.[0]?.unitPrice ?? 0;
    const tax = po?.lines?.[0]?.tax ?? 0;
    const expectedTotal = acceptedQty * unitPrice * (1 + tax / 100);
    const diff = Math.abs(inv.total - expectedTotal);

    const modal = document.createElement('div');
    modal.className = 'modal';
    modal.innerHTML = `
      <div class="modal-header"><h3>3-Way Match — ${Security.esc(inv.invoiceNumber)}</h3><button type="button" class="close-btn" onclick="this.closest('.modal-overlay').remove()">&times;</button></div>
      <div class="modal-body">
        <div class="alert ${diff <= 0.05 ? 'alert-success' : 'alert-danger'}">
          PO Total: <strong>${this.fmtDaExact(po?.total || 0)}</strong> • Accepted Reception Qty: <strong>${acceptedQty}</strong> • Expected Payable (Accepted Qty): <strong>${this.fmtDaExact(expectedTotal)}</strong> • Invoice Amount: <strong>${this.fmtDaExact(inv.total)}</strong>
          ${diff > 0.05 ? `<br><strong>Discrepancy Detected (${this.fmtDaExact(diff)}):</strong> Approve only if authorized, or flag as Disputed with a reason.` : ''}
        </div>
        <div class="form-group"><label>Discrepancy / Dispute Reason (required if flagging Disputed)</label><textarea id="twm-rsn" class="form-control"></textarea></div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-danger" onclick="UI.resolveThreeWayMatch('${invId}', 'disputed')">Flag Disputed</button>
        <button type="button" class="btn btn-success" onclick="UI.resolveThreeWayMatch('${invId}', 'validated')">Validate Match</button>
      </div>
    `;
    document.body.appendChild(modal);
  },

  // Resolve three way match.
  resolveThreeWayMatch(invId, outcome) {
    const d = DataStore.get();
    const inv = d.invoices.find(x => x.id === invId);
    const rsn = document.getElementById('twm-rsn').value.trim();
    if (outcome === 'disputed' && !rsn) {
      this.toast('Discrepancy reason is required when flagging an invoice as disputed (E1).', 'danger');
      return;
    }
    this.confirmDialog(`Confirm ${outcome.toUpperCase()}`, `Mark invoice ${inv.invoiceNumber} as ${outcome}?`, async () => {
      if (DataStore.online) {
        try {
          await ApiClient.post('procurement.php', 'threeWayMatch', {
            invoiceId: invId,
            decision: outcome === 'validated' ? 'validate' : 'dispute',
            reason: rsn
          });
          await DataStore.refresh();
          document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
          this.renderInvoices();
          this.updateNotifCount();
          this.toast(`Invoice marked ${outcome}.`, outcome === 'validated' ? 'success' : 'warning');
          return;
        } catch (err) {
          UI.toast(err.message || 'Could not save.', 'danger');
          return;
        }
      }
      inv.status = outcome;
      inv.matched = outcome === 'validated';
      inv.validated = outcome === 'validated';
      inv.disputeReason = rsn;
      if (outcome === 'validated') DataStore.notify('principal', `Invoice ${inv.invoiceNumber} matched and ready for payment`, 'info');
      else DataStore.notify('supplier', `Invoice ${inv.invoiceNumber} disputed: ${rsn}`, 'danger');
      DataStore.save();
      document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
      this.renderInvoices();
      this.updateNotifCount();
      this.toast(`Invoice marked ${outcome}.`, outcome === 'validated' ? 'success' : 'warning');
    });
  },

  // Opens the pay invoice popup window.
  openPayInvoice(invId) {
    const inv = DataStore.get().invoices.find(x => x.id === invId);
    const balance = Math.max(0, inv.total - (inv.paidAmount || 0));
    const modal = document.createElement('div');
    modal.className = 'modal modal-sm';
    modal.innerHTML = `
      <div class="modal-header"><h3>Record Payment — ${Security.esc(inv.invoiceNumber)}</h3><button type="button" class="close-btn" onclick="this.closest('.modal-overlay').remove()">&times;</button></div>
      <div class="modal-body">
        <p class="text-xs mb-3">Remaining Balance: <strong>${this.fmtDaExact(balance)}</strong></p>
        <div class="form-group"><label>Payment Amount (DA) <span class="req-star">*</span></label><input type="number" step="0.01" id="pay-amt" class="form-control" max="${balance}" value="${balance.toFixed(2)}"></div>
        <div class="form-group"><label>Payment Method <span class="req-star">*</span></label><select id="pay-m" class="form-control"><option>Bank Transfer</option><option>Check</option></select></div>
        <div class="form-group"><label>Reference <span class="req-star">*</span></label><input id="pay-ref" class="form-control" value="PAY-${Date.now().toString().slice(-4)}"></div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-outline" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
        <button type="button" class="btn btn-success" onclick="UI.confirmPayment('${invId}')">Confirm Payment</button>
      </div>
    `;
    document.body.appendChild(modal);
  },

  // Final confirmation step: payment - applies the change and refreshes.
  confirmPayment(invId) {
    const d = DataStore.get();
    const inv = d.invoices.find(x => x.id === invId);
    const balance = Math.max(0, inv.total - (inv.paidAmount || 0));
    const amt = Number(document.getElementById('pay-amt').value);
    const method = document.getElementById('pay-m').value;
    const ref = document.getElementById('pay-ref').value.trim();

    if (!amt || amt <= 0) { this.toast('Enter a positive payment amount.', 'danger'); return; }
    if (amt > balance + 0.001) { this.toast(`Payment (${this.fmtDaExact(amt)}) exceeds remaining balance (${this.fmtDaExact(balance)}) (E1).`, 'danger'); return; }
    if (!ref) { this.toast('Payment reference is required.', 'danger'); return; }

    this.confirmDialog('Confirm Payment', `Record payment of ${this.fmtDaExact(amt)} (${method}, ${ref})?`, async () => {
      if (DataStore.online) {
        try {
          await ApiClient.post('procurement.php', 'recordPayment', {
            invoiceId: invId,
            amount: amt,
            // Map the UI label to the DB ENUM ('BANK_TRANSFER' | 'CHEQUE').
            method: method === 'Check' ? 'CHEQUE' : 'BANK_TRANSFER',
            paymentDate: new Date().toISOString().split('T')[0],
            reference: ref
          });
          await DataStore.refresh();
          document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
          this.renderInvoices();
          this.updateNotifCount();
          this.toast('Payment recorded and budget updated.', 'success');
          return;
        } catch (err) {
          UI.toast(err.message || 'Could not save.', 'danger');
          return;
        }
      }
      inv.paidAmount = (inv.paidAmount || 0) + amt;
      inv.payments = inv.payments || [];
      inv.payments.push({ date: new Date().toISOString().split('T')[0], amount: amt, method, ref });
      if (inv.paidAmount >= inv.total - 0.001) {
        inv.status = 'paid';
        inv.paid = true;
      }
      d.budget.spent += amt;
      d.budget.committed = Math.max(0, d.budget.committed - amt);
      if (d.budget.categories?.[inv.category]) {
        d.budget.categories[inv.category].spent += amt;
      }
      d.payments.push({ id: 'PAY' + Date.now(), invoiceId: invId, amount: amt, method, ref, date: new Date().toISOString().split('T')[0] });
      DataStore.notify('supplier', `Payment of ${this.fmtDaExact(amt)} recorded for invoice ${inv.invoiceNumber} (${ref})`, 'success');
      DataStore.logAudit(Auth.currentUser.id, 'PAY_INVOICE', 'Invoice', invId, `${this.fmtDaExact(amt)} via ${method} (${ref})`);
      DataStore.save();
      document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
      this.renderInvoices();
      this.updateNotifCount();
      this.toast('Payment recorded and budget updated.', 'success');
    });
  }
});
