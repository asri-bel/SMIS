/* ==========================================================
   FILE: js/core/api-client.js
   CORE: API CLIENT (ApiClient object)
   Thin wrapper around fetch() for the PHP backend under backend/api/.
   Uses RELATIVE urls (so it works on http://localhost/smis/ and on
   http://<pc-ip>/smis/ over the LAN) and always sends the session
   cookie with credentials:'include'. Loaded before datastore.js.
   ========================================================== */

const ApiClient = {
  base: 'backend/api',
  online: false,        // set true once a backend call succeeds
  reachable: null,      // null = unknown, true = server answered, false = network failure

  // Build the request URL (path + query only) relative to the current page.
  _url(endpoint, action, params) {
    const u = new URL(`${this.base}/${endpoint}`, document.baseURI);
    if (action) u.searchParams.set('action', action);
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        if (v !== undefined && v !== null) u.searchParams.set(k, v);
      }
    }
    return u.pathname + u.search;
  },

  // Core request. Returns json.data on success, throws Error on failure.
  async request(endpoint, { action = null, method = 'GET', body = null, params = null } = {}) {
    const opts = { method, credentials: 'include', headers: { 'Accept': 'application/json' } };
    if (body !== null) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }

    let res;
    try {
      res = await fetch(this._url(endpoint, action, params), opts);
      this.reachable = true;
    } catch (e) {
      this.reachable = false;
      const err = new Error('Cannot reach the SMIS server. Check that Apache and MySQL are running.');
      err.offline = true;
      throw err;
    }

    let json = null;
    const text = await res.text();
    if (text) {
      try { json = JSON.parse(text); } catch (e) { json = null; }
    }

    if (!res.ok || (json && json.success === false)) {
      const msg = (json && (json.message || json.error)) || `Request failed (HTTP ${res.status}).`;
      const err = new Error(msg);
      err.status = res.status;
      err.data = json ? json.data : null;
      throw err;
    }

    this.online = true;
    return json ? json.data : null;
  },

  get(endpoint, action = null, params = null) {
    return this.request(endpoint, { action, params });
  },

  post(endpoint, action, body = {}) {
    return this.request(endpoint, { action, method: 'POST', body });
  }
};
