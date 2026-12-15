/* ==========================================================
   FILE: js/pages/trips.js
   PAGES: MY ROUTES + TRIPS  (view ids: my-routes, trips)
   Sidebar: "My Routes", "Trips" | Role: driver
   Acknowledge route changes, start trip, mark stops, skip stop, complete trip.
   
   Adds its functions to the global UI object (see js/core/ui-core.js).
   ========================================================== */

Object.assign(UI, {
  // Draws the my routes page/section into #main-content.
  renderMyRoutes() {
    const d = DataStore.get();
    const my = d.routes.filter(r => r.driverId === Auth.currentUser.id);
    document.getElementById('main-content').innerHTML = `
      <div class="card">
        <div class="card-header"><h3>My Assigned Routes</h3></div>
        <div class="card-body">
          ${my.map(r => {
            const v = d.vehicles.find(x => x.id === r.vehicleId);
            const needsAck = r.modifiedAlert && !r.acknowledgedByDriver;
            return `<div class="p-4 border border-slate-200 rounded-lg mb-3 ${r.suspended ? 'bg-red-50' : ''}">
              <div class="flex justify-between items-center flex-wrap gap-2">
                <div>
                  <strong>${Security.esc(r.name)} (${Security.esc(r.id)})</strong> — Vehicle: <strong>${Security.esc(v?.reg || '—')}</strong>
                  <div class="text-xs text-slate-600 mt-1">${r.stops.map(s => `${Security.esc(s.name)} (${Security.esc(s.time)})`).join(' → ')}</div>
                </div>
                <div class="flex gap-2">
                  ${needsAck ? `<button type="button" class="btn btn-warning btn-sm" onclick="UI.ackRouteMod('${r.id}')">Acknowledge Changes</button>` : `<span class="badge badge-success">Acknowledged</span>`}
                  <button type="button" class="btn btn-primary btn-sm" ${r.suspended ? 'disabled' : ''} onclick="UI.startTrip('${r.id}')">Start Trip</button>
                </div>
              </div>
              ${needsAck ? `<div class="alert alert-warning mt-3 mb-0"><strong>Updated Schedule / Stops:</strong> ${Security.esc(r.modificationSummary || 'Route modified.')}</div>` : ''}
              ${r.suspended ? `<div class="alert alert-danger mt-3 mb-0"><strong>Route Suspended:</strong> ${Security.esc(r.suspendReason || 'Vehicle/compliance issue.')}</div>` : ''}
            </div>`;
          }).join('')}
        </div>
      </div>
    `;
  },

  // Helper: ack route mod.
  ackRouteMod(routeId) {
    this.confirmDialog('Acknowledge Route Modification', `Confirm you have read the updated schedule/stops for ${routeId}?`, async () => {
      if (DataStore.online) {
        try {
          const r = DataStore.get().routes.find(x => x.id === routeId);
          await ApiClient.post('transport.php', 'acknowledgeChange', { changeId: r?.pendingChangeId });
          await DataStore.refresh();
          this.renderMyRoutes();
          this.toast('Route changes acknowledged.', 'success');
          return;
        } catch (err) {
          this.toast(err.message || 'Could not acknowledge.', 'danger');
          return;
        }
      }
      const r = DataStore.get().routes.find(x => x.id === routeId);
      if (!r) return;
      r.acknowledgedByDriver = true;
      r.modifiedAlert = false;
      DataStore.logAudit(Auth.currentUser.id, 'ACK_ROUTE', 'Route', routeId, 'Driver acknowledged route changes');
      DataStore.save();
      this.renderMyRoutes();
      this.toast('Route changes acknowledged.', 'success');
    });
  },

  // Start trip.
  async startTrip(routeId) {
    const d = DataStore.get();
    const r = d.routes.find(x => x.id === routeId);
    if (!r) return;
    if (r.suspended) { this.toast('Cannot start a suspended route (E1).', 'danger'); return; }
    if (r.modifiedAlert && !r.acknowledgedByDriver) {
      this.toast('Acknowledge route modifications before starting the trip (E2).', 'warning');
      return;
    }
    const v = d.vehicles.find(x => x.id === r.vehicleId);
    if ((v?.docs || []).some(doc => this.daysUntil(doc.expiry) < 0)) {
      this.toast('Trip blocked: assigned vehicle has expired documents.', 'danger');
      return;
    }

    const now = new Date().toTimeString().slice(0, 5);
    if (DataStore.online) {
      try {
        await ApiClient.post('transport.php', 'createTrip', { routeId, status: 'in_progress', startTime: now });
        await DataStore.refresh();
        this._view = 'trips';
        document.getElementById('page-title').textContent = 'Trips';
        this.renderSidebar();
        this.renderTrips();
        this.toast(`Trip started at ${now}.`, 'success');
        return;
      } catch (err) {
        this.toast(err.message || 'Could not start trip.', 'danger');
        return;
      }
    }
    const trip = {
      id: 'TRP' + String(d.trips.length + 1).padStart(3, '0'),
      routeId,
      driverId: Auth.currentUser.id,
      date: new Date().toISOString().split('T')[0],
      status: 'in_progress',
      startTime: now,
      endTime: '',
      stops: r.stops.map(s => ({ name: s.name, scheduled: s.time, actual: '', status: 'pending', skipReason: '' })),
      delayMinutes: 0,
      delayReason: ''
    };
    d.trips.unshift(trip);
    DataStore.logAudit(Auth.currentUser.id, 'START_TRIP', 'Trip', trip.id, `Started ${routeId} at ${now}`);
    DataStore.save();
    this._view = 'trips';
    document.getElementById('page-title').textContent = 'Trips';
    this.renderSidebar();
    this.renderTrips();
    this.toast(`Trip ${trip.id} started at ${now}.`, 'success');
  },

  // Draws the trips page/section into #main-content.
  renderTrips() {
    const d = DataStore.get();
    const isDriver = Auth.currentUser.role === 'driver';
    document.getElementById('main-content').innerHTML = `
      <div class="card">
        <div class="card-header"><h3>Trips &amp; Stop Tracking (UC3)</h3></div>
        <div class="card-body">
          ${d.trips.map(t => `
            <div class="p-4 border border-slate-200 rounded-lg mb-4">
              <div class="flex justify-between items-center flex-wrap gap-2 mb-3">
                <div>
                  <strong>${Security.esc(t.id)}</strong> — Route <strong>${Security.esc(t.routeId)}</strong> (${Security.esc(t.date)}) • Start: ${Security.esc(t.startTime || '—')} ${t.endTime ? `• End: ${Security.esc(t.endTime)}` : ''}
                  ${t.delayMinutes > 0 ? `<div class="text-xs text-amber-700 mt-0.5">Delay: ${t.delayMinutes} min (${Security.esc(t.delayReason)})</div>` : ''}
                </div>
                <div class="flex items-center gap-2">
                  <span class="badge ${t.status === 'completed' ? 'badge-success' : 'badge-warning'}">${Security.esc(t.status)}</span>
                  ${isDriver && t.status === 'in_progress' ? `<button type="button" class="btn btn-success btn-sm" onclick="UI.completeTrip('${t.id}')">Complete Trip</button>` : ''}
                </div>
              </div>
              <table><thead><tr><th>Stop</th><th>Scheduled</th><th>Actual</th><th>Status</th><th>Skip Reason</th>${isDriver && t.status === 'in_progress' ? '<th>Actions</th>' : ''}</tr></thead><tbody>
                ${(t.stops || []).map((st, idx) => `<tr>
                  <td><strong>${Security.esc(st.name)}</strong></td>
                  <td>${Security.esc(st.scheduled)}</td>
                  <td>${Security.esc(st.actual || '—')}</td>
                  <td><span class="badge ${st.status === 'arrived' ? 'badge-success' : st.status === 'skipped' ? 'badge-danger' : 'badge-secondary'}">${Security.esc(st.status)}</span></td>
                  <td>${Security.esc(st.skipReason || '—')}</td>
                  ${isDriver && t.status === 'in_progress' ? `<td class="table-actions">
                    <button type="button" class="btn btn-outline btn-sm" onclick="UI.markStopArrived('${t.id}', ${idx})">Arrived</button>
                    <button type="button" class="btn btn-danger btn-sm" onclick="UI.openSkipStopModal('${t.id}', ${idx})">Skip</button>
                  </td>` : ''}
                </tr>`).join('')}
              </tbody></table>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  },

  // Mark stop arrived.
  async markStopArrived(tripId, idx) {
    const d = DataStore.get();
    const t = d.trips.find(x => x.id === tripId);
    const st = t?.stops?.[idx];
    if (!st) return;
    const actual = new Date().toTimeString().slice(0, 5);
    if (DataStore.online) {
      try {
        await ApiClient.post('transport.php', 'updateTripStop', { tripId, stopOrder: idx + 1, status: 'arrived', actual });
        await DataStore.refresh();
        this.renderTrips();
        this.toast(`Stop "${st.name}" marked arrived at ${actual}.`, 'success');
        return;
      } catch (err) {
        this.toast(err.message || 'Could not update stop.', 'danger');
        return;
      }
    }
    st.status = 'arrived';
    st.actual = actual;
    DataStore.save();
    this.renderTrips();
    this.toast(`Stop "${st.name}" marked arrived at ${actual}.`, 'success');
  },

  // Opens the "skip stop" popup window.
  openSkipStopModal(tripId, idx) {
    const t = DataStore.get().trips.find(x => x.id === tripId);
    const st = t?.stops?.[idx];
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal modal-sm">
        <div class="modal-header"><h3>Skip Stop — ${Security.esc(st?.name || '')}</h3><button type="button" class="close-btn" onclick="this.closest('.modal-overlay').remove()">&times;</button></div>
        <div class="modal-body">
          <div class="form-group"><label>Reason for Skipping Stop <span class="req-star">*</span></label><textarea id="sk-rsn" class="form-control" placeholder="e.g. Road closure"></textarea></div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-outline" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
          <button type="button" class="btn btn-danger" onclick="UI.confirmSkipStop('${tripId}', ${idx})">Confirm Skip</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  },

  // Final confirmation step: skip stop - applies the change and refreshes.
  async confirmSkipStop(tripId, idx) {
    const rsn = document.getElementById('sk-rsn').value.trim();
    if (!rsn) { this.toast('Skip reason is mandatory (E2).', 'danger'); return; }
    if (DataStore.online) {
      try {
        await ApiClient.post('transport.php', 'updateTripStop', { tripId, stopOrder: idx + 1, status: 'skipped', skipReason: rsn });
        await DataStore.refresh();
        document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
        this.renderTrips();
        this.updateNotifCount();
        this.toast('Stop marked skipped.', 'warning');
        return;
      } catch (err) {
        this.toast(err.message || 'Could not skip stop.', 'danger');
        return;
      }
    }
    const d = DataStore.get();
    const t = d.trips.find(x => x.id === tripId);
    t.stops[idx].status = 'skipped';
    t.stops[idx].skipReason = rsn;
    DataStore.notify('principal', `Stop "${t.stops[idx].name}" skipped on trip ${tripId}: ${rsn}`, 'warning');
    DataStore.save();
    document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
    this.renderTrips();
    this.updateNotifCount();
    this.toast('Stop marked skipped.', 'warning');
  },

  // Complete trip.
  completeTrip(tripId) {
    const d = DataStore.get();
    const t = d.trips.find(x => x.id === tripId);
    const hasPending = (t.stops || []).some(s => s.status === 'pending');
    if (hasPending) {
      this.toast('Complete or skip all stops before completing the trip (E1).', 'danger');
      return;
    }
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal modal-sm">
        <div class="modal-header"><h3>Complete Trip — ${Security.esc(tripId)}</h3><button type="button" class="close-btn" onclick="this.closest('.modal-overlay').remove()">&times;</button></div>
        <div class="modal-body">
          <div class="form-group"><label>Delay (minutes, 0 if on time)</label><input type="number" id="ct-min" class="form-control" min="0" value="0"></div>
          <div class="form-group"><label>Delay Reason (required if delay &gt; 0)</label><input id="ct-rsn" class="form-control" placeholder="e.g. Traffic"></div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-outline" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
          <button type="button" class="btn btn-success" onclick="UI.confirmCompleteTrip('${tripId}')">Finish Trip</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  },

  // Final confirmation step: complete trip - applies the change and refreshes.
  confirmCompleteTrip(tripId) {
    const mins = Number(document.getElementById('ct-min').value) || 0;
    const rsn = document.getElementById('ct-rsn').value.trim();
    if (mins > 0 && !rsn) {
      this.toast('Delay reason is required when delay minutes > 0.', 'danger');
      return;
    }
    this.confirmDialog('Finish Trip', `Mark trip ${tripId} as completed?`, async () => {
      if (DataStore.online) {
        try {
          await ApiClient.post('transport.php', 'updateTrip', { id: tripId, status: 'completed', delayMinutes: mins, delayReason: rsn });
          await DataStore.refresh();
          document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
          this.renderTrips();
          this.toast('Trip completed.', 'success');
          return;
        } catch (err) {
          this.toast(err.message || 'Could not complete trip.', 'danger');
          return;
        }
      }
      const d = DataStore.get();
      const t = d.trips.find(x => x.id === tripId);
      t.status = 'completed';
      t.endTime = new Date().toTimeString().slice(0, 5);
      t.delayMinutes = mins;
      t.delayReason = rsn;
      DataStore.logAudit(Auth.currentUser.id, 'COMPLETE_TRIP', 'Trip', tripId, `Completed (delay ${mins}m)`);
      DataStore.save();
      document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
      this.renderTrips();
      this.toast('Trip completed.', 'success');
    });
  }
});
