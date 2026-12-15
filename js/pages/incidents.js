/* ==========================================================
   FILE: js/pages/incidents.js
   PAGE: INCIDENTS  (view id: incidents)
   Sidebar: "Incidents" | Roles: principal, driver
   Drivers report incidents; principal reviews/decides.
   
   Adds its functions to the global UI object (see js/core/ui-core.js).
   ========================================================== */

Object.assign(UI, {
  // Draws the incidents page/section into #main-content.
  renderIncidents() {
    const d = DataStore.get();
    const role = Auth.currentUser.role;
    document.getElementById('main-content').innerHTML = `
      <div class="card">
        <div class="card-header">
          <h3>Incidents &amp; Delays (UC4)</h3>
          ${role === 'driver' ? `<button type="button" class="btn btn-danger" onclick="UI.openIncidentForm()">Report Incident</button>` : ''}
        </div>
        <div class="card-body">
          <table><thead><tr><th>ID</th><th>Type</th><th>Description</th><th>Severity</th><th>Status</th>${role === 'principal' ? '<th>Actions</th>' : ''}</tr></thead><tbody>
            ${d.incidents.map(inc => `<tr>
              <td>${Security.esc(inc.id)}</td>
              <td>${Security.esc(inc.type)}</td>
              <td><strong>${Security.esc(inc.description)}</strong>${inc.routeModProposal ? `<div class="text-xs text-slate-500">Proposed reroute: ${Security.esc(inc.routeModProposal)}</div>` : ''}${inc.decisionComment ? `<div class="text-xs text-blue-700">Decision: ${Security.esc(inc.decisionComment)}</div>` : ''}</td>
              <td><span class="badge ${inc.severity === 'High' ? 'badge-danger' : 'badge-warning'}">${Security.esc(inc.severity)}</span></td>
              <td><span class="badge ${inc.status === 'resolved' ? 'badge-success' : 'badge-warning'}">${Security.esc(inc.status)}</span></td>
              ${role === 'principal' ? `<td>${inc.status !== 'resolved' ? `<button type="button" class="btn btn-primary btn-sm" onclick="UI.openIncidentDecision('${inc.id}')">Review / Resolve</button>` : ''}</td>` : ''}
            </tr>`).join('')}
          </tbody></table>
        </div>
      </div>
    `;
  },

  // Opens the "incident" popup form.
  openIncidentForm() {
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal">
        <div class="modal-header"><h3>Report Incident / Delay</h3><button type="button" class="close-btn" onclick="this.closest('.modal-overlay').remove()">&times;</button></div>
        <div class="modal-body">
          <div class="form-row-3">
            <div class="form-group"><label>Type <span class="req-star">*</span></label><select id="ifn-t" class="form-control"><option>Traffic</option><option>Mechanical breakdown</option><option>Road problem</option><option>Passenger incident</option></select></div>
            <div class="form-group"><label>Severity <span class="req-star">*</span></label><select id="ifn-s" class="form-control"><option>Low</option><option selected>Medium</option><option>High</option></select></div>
            <div class="form-group"><label>Location</label><input id="ifn-l" class="form-control" placeholder="Street / Stop"></div>
          </div>
          <div class="form-group"><label>Description <span class="req-star">*</span></label><textarea id="ifn-d" class="form-control"></textarea></div>
          <div class="form-group"><label>Proposed Route Adjustment / Reroute (Optional)</label><input id="ifn-r" class="form-control" placeholder="e.g. Bypass Pine Road via Elm Ave"></div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-outline" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
          <button type="button" class="btn btn-danger" onclick="UI.saveIncident()">Submit Incident</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  },

  // Validates the form, saves incident in DataStore, writes audit/notification, refreshes page.
  saveIncident() {
    const d = DataStore.get();
    const type = document.getElementById('ifn-t').value;
    const severity = document.getElementById('ifn-s').value;
    const location = document.getElementById('ifn-l').value.trim();
    const description = document.getElementById('ifn-d').value.trim();
    const routeModProposal = document.getElementById('ifn-r').value.trim();
    if (!description) { this.toast('Incident description is required (E1).', 'danger'); return; }

    this.confirmDialog('Submit Incident Report', `Report ${severity} severity incident (${type})?`, async () => {
      if (DataStore.online) {
        try {
          await ApiClient.post('transport.php', 'createIncident', { type, severity, description, tripId: d.trips[0]?.id || '', location, routeModProposal });
          await DataStore.refresh();
          document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
          this.renderIncidents();
          this.updateNotifCount();
          this.toast('Incident reported.', 'warning');
          return;
        } catch (err) {
          this.toast(err.message || 'Could not report incident.', 'danger');
          return;
        }
      }
      const inc = {
        id: 'INC' + String(d.incidents.length + 1).padStart(3, '0'),
        driverId: Auth.currentUser.id,
        tripId: d.trips[0]?.id || '',
        type,
        description,
        location,
        severity,
        routeModProposal,
        date: new Date().toISOString(),
        status: 'pending_review',
        decisionComment: '',
        adminAlert: true
      };
      d.incidents.unshift(inc);
      DataStore.notify('principal', `${severity} incident reported (${type}): ${description}`, severity === 'High' ? 'danger' : 'warning');
      DataStore.logAudit(Auth.currentUser.id, 'REPORT_INCIDENT', 'Incident', inc.id, description);
      DataStore.save();
      document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
      this.renderIncidents();
      this.updateNotifCount();
      this.toast('Incident reported.', 'warning');
    });
  },

  // Opens the incident decision popup window.
  openIncidentDecision(incId) {
    const inc = DataStore.get().incidents.find(x => x.id === incId);
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal">
        <div class="modal-header"><h3>Resolve Incident — ${Security.esc(incId)}</h3><button type="button" class="close-btn" onclick="this.closest('.modal-overlay').remove()">&times;</button></div>
        <div class="modal-body">
          <p class="text-xs mb-3"><strong>Incident:</strong> ${Security.esc(inc.description)} (${Security.esc(inc.severity)})</p>
          <div class="form-group"><label>Decision / Action Notes <span class="req-star">*</span></label><textarea id="icd-c" class="form-control"></textarea></div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-outline" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
          <button type="button" class="btn btn-success" onclick="UI.confirmIncidentDecision('${incId}')">Mark Resolved</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  },

  // Final confirmation step: incident decision - applies the change and refreshes.
  confirmIncidentDecision(incId) {
    const c = document.getElementById('icd-c').value.trim();
    if (!c) { this.toast('Decision note is required.', 'danger'); return; }
    this.confirmDialog('Resolve Incident', `Close incident ${incId} with recorded action?`, async () => {
      if (DataStore.online) {
        try {
          await ApiClient.post('transport.php', 'reviewIncident', { id: incId, status: 'resolved', decisionComment: c });
          await DataStore.refresh();
          document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
          this.renderIncidents();
          this.updateNotifCount();
          this.toast('Incident resolved.', 'success');
          return;
        } catch (err) {
          this.toast(err.message || 'Could not resolve incident.', 'danger');
          return;
        }
      }
      const d = DataStore.get();
      const inc = d.incidents.find(x => x.id === incId);
      inc.status = 'resolved';
      inc.decisionComment = c;
      DataStore.notify('driver', `Incident ${incId} resolved: ${c}`, 'success');
      DataStore.save();
      document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
      this.renderIncidents();
      this.updateNotifCount();
      this.toast('Incident resolved.', 'success');
    });
  }
});
