/* ==========================================================
   FILE: js/core/security.js
   CORE: SECURITY (Security object)
   Password hashing, encryption, HTML escaping (Security.esc),
   signed reset links, CAPTCHA/token helpers. Loaded FIRST.
   ========================================================== */

const Security = {
  DEMO_PASS: 'SmisDemo#2026',
  LOCK_AFTER: 5,
  LOCK_MS: 30000,

  esc(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  },

  isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
  },

  checkPassword(pwd) {
    const s = String(pwd || '');
    const checks = [s.length >= 8, /[A-Z]/.test(s), /[a-z]/.test(s), /[0-9]/.test(s), /[^A-Za-z0-9]/.test(s)];
    const score = checks.filter(Boolean).length * 20;
    return {
      score,
      valid: score === 100,
      label: score === 100 ? 'Strong' : score >= 60 ? 'Medium' : 'Weak',
      color: score === 100 ? '#16a34a' : score >= 60 ? '#d97706' : '#dc2626'
    };
  },

  toHex(buf) {
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
  },

  fromHex(hex) {
    const clean = String(hex || '').replace(/[^0-9a-fA-F]/g, '');
    const arr = new Uint8Array(clean.length / 2);
    for (let i = 0; i < arr.length; i++) arr[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
    return arr;
  },

  async hashPassword(password, saltHex = null) {
    const salt = saltHex ? this.fromHex(saltHex) : crypto.getRandomValues(new Uint8Array(16));
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 120000, hash: 'SHA-256' }, key, 256);
    return `${this.toHex(salt)}:${this.toHex(bits)}`;
  },

  async verifyPassword(password, stored) {
    if (!stored || !stored.includes(':')) return false;
    const [saltHex, expected] = stored.split(':');
    const actual = (await this.hashPassword(password, saltHex)).split(':')[1];
    return actual === expected;
  },

  async deriveAesKey(passphrase, saltHex) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: this.fromHex(saltHex), iterations: 100000, hash: 'SHA-256' },
      base,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  },

  async encryptJson(obj, passphrase = 'SMIS_AES_GCM_KEY_2026') {
    const saltHex = this.toHex(crypto.getRandomValues(new Uint8Array(16)));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await this.deriveAesKey(passphrase, saltHex);
    const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj)));
    return { alg: 'AES-GCM-256', saltHex, ivHex: this.toHex(iv), dataHex: this.toHex(cipher) };
  },

  async decryptJson(payload, passphrase = 'SMIS_AES_GCM_KEY_2026') {
    if (!payload || payload.alg !== 'AES-GCM-256') return null;
    const key = await this.deriveAesKey(passphrase, payload.saltHex);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: this.fromHex(payload.ivHex) }, key, this.fromHex(payload.dataHex));
    return JSON.parse(new TextDecoder().decode(plain));
  },

  async hmac(msg, secret = 'SMIS_HMAC_SECRET_2026') {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(msg));
    return this.toHex(sig);
  },

  async createSignedLink(purpose, email, ttlMinutes = 15) {
    const exp = Date.now() + ttlMinutes * 60000;
    const nonce = this.toHex(crypto.getRandomValues(new Uint8Array(6)));
    const sig = await this.hmac(`${purpose}|${email}|${exp}|${nonce}`);
    return `#secure-link?purpose=${encodeURIComponent(purpose)}&email=${encodeURIComponent(email)}&exp=${exp}&nonce=${nonce}&sig=${sig}`;
  },

  async verifySignedLink(hash) {
    if (!hash || !hash.startsWith('#secure-link?')) return { valid: false, reason: 'Invalid format.' };
    const p = new URLSearchParams(hash.slice('#secure-link?'.length));
    const purpose = p.get('purpose') || '';
    const email = p.get('email') || '';
    const exp = Number(p.get('exp') || 0);
    const nonce = p.get('nonce') || '';
    const sig = p.get('sig') || '';
    if (!purpose || !email || !exp || !nonce || !sig) return { valid: false, reason: 'Missing parameters.' };
    if (Date.now() > exp) return { valid: false, reason: 'Link has expired.' };
    const expected = await this.hmac(`${purpose}|${email}|${exp}|${nonce}`);
    if (sig !== expected) return { valid: false, reason: 'Invalid signature.' };
    return { valid: true, purpose, email, exp };
  }
};
