/* ==========================================================
   FILE: js/pages/help.js
   PANEL: HELP & USER GUIDE  (Help button in top bar)
   Not a sidebar page. Opens a role-aware help panel for every role.
   Content: getting started, a quick guide tailored to the signed-in
   role, a glossary of key terms, FAQ/tips and support contact.
   
   Adds its functions to the global UI object (see js/core/ui-core.js).
   ========================================================== */

// ---- Static help content (English, matching the rest of the UI) ----
const HelpContent = {
  // Short "quick guide" per role. Each item: a task and the steps to do it.
  roleGuides: {
    principal: {
      title: 'School Principal',
      tasks: [
        { task: 'Approve or reject purchase requests', steps: ['Open Procurement > Purchase Requests.', 'Click a request with status PENDING.', 'Review the line items and budget impact, then Approve, Reject or send back for Revision.'] },
        { task: 'Create an RFQ and choose a supplier', steps: ['After a request is APPROVED, open Requests for Quotation and click New RFQ.', 'Invite suppliers (or all), then compare the Quotations.', 'Select the best offer — a reason is required if it is not the lowest price.'] },
        { task: 'Validate invoices and record payments', steps: ['Open Invoices & Payments and open an invoice.', 'Run the 3-Way Match (PO / delivery / invoice) and Validate or Dispute it.', 'For a validated invoice, click Record Payment (cannot exceed the balance).'] },
        { task: 'Manage students, classes and staff', steps: ['Use Students and Classes & Staff in the Administration group.', 'Add or edit records; the Save button enables once all required fields are filled.'] },
        { task: 'Approve routes and handle incidents', steps: ['Open Transport > Routes to approve a pending route.', 'Open Incidents to review and resolve a driver report.'] },
        { task: 'Authorise maintenance', steps: ['Open Maintenance, Authorise or Reject a request, then Complete it with the actual cost.'] },
        { task: 'Monitor budget and activity', steps: ['Open Reports & Budget for dashboards and exports.', 'Open Audit Log to see every important action.'] }
      ]
    },
    inventory: {
      title: 'Inventory Manager',
      tasks: [
        { task: 'Manage the item catalogue and alerts', steps: ['Open Items & Alerts.', 'Click Add Item and choose the type: Consumable, Perishable or Durable.', 'The alerts banner shows low-stock and soon-to-expire items.'] },
        { task: 'Record a stock movement', steps: ['Open Stock Movements and pick an item.', 'Choose the type: Stock-in, Issue, Transfer or Return.', 'Movements are blocked while a physical count is in progress.'] },
        { task: 'Run a physical inventory', steps: ['Open Physical Inventory and click Start.', 'Enter each counted quantity; a justification is required for any difference.', 'Click Close to apply the adjustments to stock.'] },
        { task: 'Raise a purchase request', steps: ['Open Purchase Requests and click New (or create directly from the low-stock alerts).', 'Add lines and Submit for approval.'] },
        { task: 'Request quotations', steps: ['For an APPROVED request, open RFQs and click New RFQ, then invite suppliers.'] },
        { task: 'Inspect deliveries', steps: ['Open Deliveries and click Inspect.', 'Enter accepted/rejected quantities — a reason is required for rejections.', 'Accepted goods enter stock; rejected goods go to quarantine.'] },
        { task: 'Match an invoice', steps: ['Open Invoices and run the 3-Way Match before it can be paid.'] }
      ]
    },
    admin: {
      title: 'Administrative Staff',
      tasks: [
        { task: 'Manage student records', steps: ['Open Students to add, edit or change a student\'s class.', 'Use Export to download class lists or guardian contacts.'] },
        { task: 'Manage classes and staff', steps: ['Open Classes & Staff and use the tabs for Classes, Teachers and Administrative Staff.'] },
        { task: 'Plan activities and the school year', steps: ['Open Activity & Year Planning to create activities and reserve resources.'] },
        { task: 'View reports', steps: ['Open Reports & Budget to view enrolment, expenditure and budget figures.'] }
      ]
    },
    driver: {
      title: 'Transport Driver',
      tasks: [
        { task: 'See your routes', steps: ['Open My Routes. If a route was modified, acknowledge the change first.'] },
        { task: 'Run a trip', steps: ['Open Trips and click Start on your route.', 'Mark each stop as Arrived, or Skip it (a reason is required).', 'Click Complete when all stops are resolved.'] },
        { task: 'Report an incident', steps: ['Open Incidents and click New; the description is required.'] },
        { task: 'Request vehicle maintenance', steps: ['Open Maintenance and click New.', 'If the vehicle is immobilised, its route is suspended automatically.'] },
        { task: 'Check your vehicle', steps: ['Open My Vehicle to see documents and their expiry status.'] }
      ]
    },
    supplier: {
      title: 'External Supplier',
      tasks: [
        { task: 'Quote on a request', steps: ['Open RFQs and click Submit Quote on an open one.', 'Enter your prices before the deadline.'] },
        { task: 'Confirm purchase orders', steps: ['Open Purchase Orders and click Acknowledge, or Report Delay with a reason and a new date.'] },
        { task: 'Record a delivery', steps: ['Open Deliveries and click New, then submit it for inspection.'] },
        { task: 'Submit an invoice', steps: ['Open Invoices and click New against a purchase order.'] }
      ]
    }
  },

  // Glossary of key terms used across the system.
  glossary: [
    ['Purchase Request (PR)', 'An internal request to buy items. It must be approved before anything is ordered.'],
    ['RFQ', 'Request for Quotation — sent to suppliers to ask for their prices.'],
    ['Quotation', 'A supplier\'s offer: unit prices, taxes, delivery time and validity.'],
    ['Purchase Order (PO)', 'The confirmed order placed with the chosen supplier.'],
    ['Delivery', 'Goods received from a supplier; they must pass inspection.'],
    ['Invoice', 'The supplier\'s bill; it must pass the 3-way match before payment.'],
    ['3-Way Match', 'Compares the PO, the accepted delivery and the invoice before validating it.'],
    ['Physical Inventory', 'A periodic count of stock that can freeze movements and adjust quantities.'],
    ['Quarantine', 'A location for rejected or expired stock, excluded from the available balance.'],
    ['Audit Log', 'A record of every important action performed in the system.']
  ],

  // Frequently asked questions / tips.
  faq: [
    ['Why is the Save button disabled?', 'It stays disabled until every field marked with * is valid.'],
    ['Why can\'t I record a stock movement?', 'A physical inventory is in progress. Finish and close it first.'],
    ['Where do notifications appear?', 'Click the bell icon at the top right of the screen.'],
    ['Can I use the system without the internet?', 'Yes. It works on the local network and falls back to offline mode, syncing later.'],
    ['How do I change the look or reset the demo?', 'Use the theme toggle and Reset Demo Data buttons in the top bar.']
  ],

  support: 'principal@school.demo'
};

Object.assign(UI, {
  _helpKey: 'smis_help_v1',

  // ============ HELP & USER GUIDE ============
  // Opens/closes the help panel. Pass false to force-close.
  toggleHelp(force = null) {
    const panel = document.getElementById('help-panel');
    if (!panel) return;
    const next = force !== null ? !!force : !panel.classList.contains('active');
    panel.classList.toggle('active', next);
    if (next) this.renderHelp();
  },

  // Draws the help panel content into #help-body, tailored to the current role.
  renderHelp() {
    const role = Auth.currentUser?.role;
    const guide = HelpContent.roleGuides[role] || HelpContent.roleGuides.admin;

    // Remember which sections the user expanded.
    let open = {};
    try { open = JSON.parse(localStorage.getItem(this._helpKey) || '{}'); } catch (e) { open = {}; }
    const isOpen = (k, def) => (k in open ? open[k] : def);
    const attr = (k, def) => (isOpen(k, def) ? 'open' : '');

    const roleTasks = guide.tasks.map(t => `
      <li class="help-task">
        <div class="help-task-name">${Security.esc(t.task)}</div>
        <ol class="help-steps">${t.steps.map(s => `<li>${Security.esc(s)}</li>`).join('')}</ol>
      </li>
    `).join('');

    const glossary = HelpContent.glossary.map(([term, def]) => `
      <li><strong>${Security.esc(term)}:</strong> ${Security.esc(def)}</li>
    `).join('');

    const faq = HelpContent.faq.map(([q, a]) => `
      <li><strong>${Security.esc(q)}</strong><br>${Security.esc(a)}</li>
    `).join('');

    document.getElementById('help-body').innerHTML = `
      <section class="help-intro">
        <p>Welcome to <strong>SMIS</strong>. This guide shows the main tasks for your role and explains the key terms used across the system.</p>
        <p>You are signed in as:
          <span class="help-role-badge">${Security.esc(guide.title)}</span>
        </p>
      </section>

      <details class="help-section" data-help="start" ${attr('start', true)}>
        <summary>Getting started</summary>
        <div class="help-content">
          <ol class="help-steps">
            <li>Sign in with your school email and password.</li>
            <li>Use the left sidebar to move between the pages allowed for your role.</li>
            <li>The top bar has the theme toggle, Reset Demo Data, this Help button and the notifications bell.</li>
            <li>Buttons stay disabled until all required fields (marked <span class="req-star">*</span>) are filled.</li>
          </ol>
        </div>
      </details>

      <details class="help-section" data-help="role" ${attr('role', true)}>
        <summary>Quick guide — ${Security.esc(guide.title)}</summary>
        <div class="help-content">
          <ul class="help-task-list">${roleTasks}</ul>
        </div>
      </details>

      <details class="help-section" data-help="glossary" ${attr('glossary', false)}>
        <summary>Key terms</summary>
        <div class="help-content">
          <ul>${glossary}</ul>
        </div>
      </details>

      <details class="help-section" data-help="faq" ${attr('faq', false)}>
        <summary>FAQ &amp; tips</summary>
        <div class="help-content">
          <ul>${faq}</ul>
        </div>
      </details>

      <section class="help-section help-support">
        <div class="help-content">
          <p>Still stuck? Contact the school principal at
            <a href="mailto:${Security.esc(HelpContent.support)}">${Security.esc(HelpContent.support)}</a>.
          </p>
        </div>
      </section>
    `;

    // Save the open/closed state of each section.
    document.querySelectorAll('#help-body details.help-section').forEach(el => {
      el.addEventListener('toggle', () => {
        open[el.dataset.help] = el.open;
        try { localStorage.setItem(this._helpKey, JSON.stringify(open)); } catch (e) {}
      });
    });
  }
});
