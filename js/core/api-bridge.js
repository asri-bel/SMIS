/* ==========================================================
   FILE: js/core/api-bridge.js
   CORE: API BRIDGE (ApiBridge object)
   Fake REST-API layer: pretends to sync data with a server.
   Used by DataStore.save(). Loaded after security.js.
   ========================================================== */

const ApiBridge = {
  key: 'smis_api_cfg_v1',
  getConfig() {
    try {
      const raw = localStorage.getItem(this.key);
      if (raw) return JSON.parse(raw);
    } catch (e) {}
    return { mode: 'local', baseUrl: 'https://api.school-smis.example.edu/v1', token: '' };
  },
  saveConfig(cfg) {
    localStorage.setItem(this.key, JSON.stringify(cfg));
  },
  async sync(payload) {
    const cfg = this.getConfig();
    if (cfg.mode !== 'rest' || !cfg.baseUrl) return;
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (cfg.token) headers['Authorization'] = `Bearer ${cfg.token}`;
      await fetch(`${cfg.baseUrl.replace(/\/$/, '')}/sync`, { method: 'PUT', headers, body: JSON.stringify(payload) });
    } catch (e) {}
  }
};
