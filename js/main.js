/* ==========================================================
   FILE: js/main.js
   START-UP (runs last)
   When the page finishes loading: set theme, load data, start Auth
   (shows login or the last logged-in session).
   ========================================================== */

window.addEventListener('DOMContentLoaded', async () => {
  UI.initTheme();
  await DataStore.load();
  await Auth.init();
});
