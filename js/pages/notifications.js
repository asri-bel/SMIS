/* ==========================================================
   FILE: js/pages/notifications.js
   PANEL: NOTIFICATIONS  (bell button in top bar)
   Not a sidebar page. Opens the notification panel for every role.
   Mark one / all as read, update the bell counter.
   
   Adds its functions to the global UI object (see js/core/ui-core.js).
   ========================================================== */

Object.assign(UI, {
  // ============ NOTIFICATIONS ============
  toggleNotifications() {
    const panel = document.getElementById('notification-panel');
    panel.classList.toggle('active');
    if (panel.classList.contains('active')) this.renderNotifications();
  },

  // Draws the notifications page/section into #main-content.
  renderNotifications() {
    const role = Auth.currentUser?.role;
    const list = DataStore.get().notifications.filter(n => !n.role || n.role === role);
    const el = document.getElementById('notification-list');
    el.innerHTML = list.length ? list.map(n => `
      <div class="notification-item ${n.read ? 'opacity-60' : 'font-semibold'}" onclick="UI.markRead('${n.id}')">
        <div>${Security.esc(n.message)}</div>
        <div class="text-[11px] text-slate-400 mt-0.5">${Security.esc(new Date(n.timestamp).toLocaleString())}</div>
      </div>
    `).join('') : '<div class="empty-state">No notifications</div>';
  },

  // Mark read.
  async markRead(id) {
    if (DataStore.online) {
      try {
        await ApiClient.post('notifications.php', 'read', { id });
        await DataStore.refresh();
      } catch (err) {
        UI.toast(err.message || 'Could not update.', 'danger');
        return;
      }
      this.renderNotifications();
      this.updateNotifCount();
      return;
    }
    const n = DataStore.get().notifications.find(x => x.id === id);
    if (n) n.read = true;
    DataStore.save();
    this.renderNotifications();
    this.updateNotifCount();
  },

  // Mark all read.
  async markAllRead() {
    if (DataStore.online) {
      try {
        await ApiClient.post('notifications.php', 'readAll');
        await DataStore.refresh();
      } catch (err) {
        UI.toast(err.message || 'Could not update.', 'danger');
        return;
      }
      this.renderNotifications();
      this.updateNotifCount();
      return;
    }
    const role = Auth.currentUser?.role;
    DataStore.get().notifications.forEach(n => { if (n.role === role) n.read = true; });
    DataStore.save();
    this.renderNotifications();
    this.updateNotifCount();
  },

  // Update notif count.
  updateNotifCount() {
    const role = Auth.currentUser?.role;
    const cnt = DataStore.get().notifications.filter(n => (!n.role || n.role === role) && !n.read).length;
    const el = document.getElementById('notif-count');
    if (el) el.textContent = cnt;
  }
});
