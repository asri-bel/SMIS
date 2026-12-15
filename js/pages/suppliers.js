/* ==========================================================
   FILE: js/pages/suppliers.js
   PAGE: SUPPLIERS  (view id: suppliers)
   Sidebar: "Suppliers" | Role: inventory
   List of suppliers.
   
   Adds its functions to the global UI object (see js/core/ui-core.js).
   ========================================================== */

Object.assign(UI, {
  // Draws the suppliers page/section into #main-content.
  renderSuppliers() {
    const d = DataStore.get();
    document.getElementById('main-content').innerHTML = `
      <div class="card">
        <div class="card-header"><h3>Suppliers</h3></div>
        <div class="card-body">
          <table><thead><tr><th>Name</th><th>Category</th><th>Contact</th><th>Email</th><th>Phone</th><th>Rating</th></tr></thead><tbody>
            ${d.suppliers.map(s => `<tr><td><strong>${Security.esc(s.name)}</strong></td><td>${Security.esc(s.category || 'General')}</td><td>${Security.esc(s.contact)}</td><td>${Security.esc(s.email)}</td><td>${Security.esc(s.phone)}</td><td>${s.rating} / 5</td></tr>`).join('')}
          </tbody></table>
        </div>
      </div>
    `;
  }
});
