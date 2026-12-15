/* ==========================================================
   FILE: js/core/auth.js
   CORE: AUTHENTICATION (Auth object)
   Login, sign-up, CAPTCHA, forgot/reset password, session, logout,
   and role handling (Auth.currentUser.role).
   ========================================================== */

const Auth = {
  currentUser: null,
  attempts: 0,
  lockUntil: 0,
  captchas: { login: 0, signup: 0 },

  async init() {
    this.refreshCaptcha('login');
    this.refreshCaptcha('signup');

    if ((window.location.hash || '').startsWith('#secure-link?')) {
      const res = await Security.verifySignedLink(window.location.hash);
      if (res.valid) {
        this.showMessage(`Verified signed link (${Security.esc(res.purpose)}) for <strong>${Security.esc(res.email)}</strong>.`, 'success');
      } else {
        this.showMessage(`Signed link rejected: ${Security.esc(res.reason)}`, 'danger');
      }
    }

    // ---- Live backend ----------------------------------------------------
    // DataStore.load() already asked the server for a snapshot. If it
    // answered AND we have a session user, go straight to the app.
    if (DataStore.online && DataStore._serverUser) {
      this.currentUser = this.mapServerUser(DataStore._serverUser);
      this.showApp();
      return;
    }
    // Server answered but nobody is signed in -> force the login screen
    // (ignore any stale local session so the UI agrees with the server).
    if (DataStore.reachable === true) {
      this.showLogin();
      return;
    }

    // ---- Offline fallback: locally signed session ------------------------
    const raw = localStorage.getItem('smis_session_v3') || sessionStorage.getItem('smis_session_v3');
    if (raw) {
      try {
        const s = JSON.parse(raw);
        const expected = await Security.hmac(`${s.userId}|${s.exp}`);
        if (s.exp > Date.now() && s.sig === expected) {
          const user = DataStore.get().users.find(u => u.id === s.userId);
          if (user) {
            this.currentUser = user;
            this.showApp();
            return;
          }
        }
      } catch (e) {}
    }
    this.showLogin();
  },

  // Map a backend user (Users table row) to the shape the UI expects.
  mapServerUser(u) {
    return {
      id: 'u' + u.id,
      userId: u.id,
      name: u.fullName,
      email: u.email,
      role: u.role,
      roleDb: u.roleDb,
      staffId: u.staffId,
      active: true
    };
  },

  switchTab(tab) {
    const isLogin = tab === 'login';
    document.getElementById('tab-login').classList.toggle('active', isLogin);
    document.getElementById('tab-signup').classList.toggle('active', !isLogin);
    document.getElementById('login-form').classList.toggle('hidden', !isLogin);
    document.getElementById('signup-form').classList.toggle('hidden', isLogin);
    document.getElementById('auth-message').innerHTML = '';
    this.refreshCaptcha(isLogin ? 'login' : 'signup');
    if (isLogin) this.syncLoginBtn();
    else this.syncSignupBtn();
  },

  showMessage(html, type = 'info') {
    document.getElementById('auth-message').innerHTML = `<div class="alert alert-${type}">${html}</div>`;
  },

  togglePassword(id) {
    const el = document.getElementById(id);
    if (el) el.type = el.type === 'password' ? 'text' : 'password';
  },

  // Login-page help: reveal/hide the Principal's contact email.
  toggleHelp(btn) {
    const box = document.getElementById('auth-help-mail');
    if (!box) return;
    const shown = box.classList.toggle('show');
    if (btn) btn.setAttribute('aria-expanded', String(shown));
  },

  refreshCaptcha(kind) {
    const a = Math.floor(Math.random() * 8) + 2;
    const b = Math.floor(Math.random() * 7) + 1;
    this.captchas[kind] = a + b;
    document.getElementById(`${kind}-captcha-q`).textContent = `${a} + ${b}`;
    document.getElementById(`${kind}-captcha`).value = '';
    if (kind === 'login') this.syncLoginBtn();
    else this.syncSignupBtn();
  },

  syncLoginBtn() {
    const email = document.getElementById('login-email')?.value.trim();
    const pw = document.getElementById('login-password')?.value;
    const cap = document.getElementById('login-captcha')?.value.trim();
    const btn = document.getElementById('login-submit-btn');
    if (btn) btn.disabled = !(email && pw && cap);
  },

  syncSignupBtn() {
    const name = document.getElementById('signup-name')?.value.trim();
    const email = document.getElementById('signup-email')?.value.trim();
    const pw = document.getElementById('signup-password')?.value;
    const conf = document.getElementById('signup-confirm')?.value;
    const cap = document.getElementById('signup-captcha')?.value.trim();
    const btn = document.getElementById('signup-submit-btn');
    if (btn) btn.disabled = !(name && email && pw && conf && cap);
  },

  setErr(inputId, errId, show) {
    document.getElementById(inputId)?.classList.toggle('invalid', !!show);
    document.getElementById(errId)?.classList.toggle('show', !!show);
  },

  async handleLogin(e) {
    e.preventDefault();
    document.getElementById('auth-message').innerHTML = '';

    if (Date.now() < this.lockUntil) {
      const sec = Math.ceil((this.lockUntil - Date.now()) / 1000);
      this.showMessage(`Too many failed attempts. Try again in ${sec}s.`, 'danger');
      return;
    }

    const email = document.getElementById('login-email').value.trim().toLowerCase();
    const password = document.getElementById('login-password').value;
    const captchaVal = Number(document.getElementById('login-captcha').value.trim());
    const remember = document.getElementById('login-remember').checked;

    let ok = true;
    if (!Security.isValidEmail(email)) { this.setErr('login-email', 'err-login-email', true); ok = false; }
    else this.setErr('login-email', 'err-login-email', false);

    if (!password) { this.setErr('login-password', 'err-login-password', true); ok = false; }
    else this.setErr('login-password', 'err-login-password', false);

    if (captchaVal !== this.captchas.login) { this.setErr('login-captcha', 'err-login-captcha', true); ok = false; }
    else this.setErr('login-captcha', 'err-login-captcha', false);

    // Always rotate the login CAPTCHA on every sign-in attempt (success or failure)
    this.refreshCaptcha('login');

    if (!ok) {
      return;
    }

    // ---- Live backend ----------------------------------------------------
    try {
      const u = await ApiClient.post('auth.php', 'login', { email, password, remember });
      this.attempts = 0;
      this.currentUser = this.mapServerUser(u);
      DataStore.online = true;
      DataStore.reachable = true;
      DataStore._serverUser = u;
      await DataStore.refresh();
      UI.toast(`Signed in as ${this.currentUser.role}.`, 'success');
      this.showApp();
      return;
    } catch (err) {
      if (!err.offline) {
        // The server answered: rejected credentials, locked or disabled account.
        this.showMessage(err.message || 'Invalid email or password.', 'danger');
        return;
      }
      // Server unreachable -> try the local (offline) credentials below.
    }

    // ---- Offline fallback ------------------------------------------------
    const user = DataStore.get().users.find(u => u.email.toLowerCase() === email);
    const validPw = user ? await Security.verifyPassword(password, user.passwordHash) : false;

    if (!user || !validPw) {
      this.attempts += 1;
      if (this.attempts >= Security.LOCK_AFTER) {
        this.lockUntil = Date.now() + Security.LOCK_MS;
        this.attempts = 0;
        DataStore.logAudit('guest', 'LOCKOUT', 'Auth', email, 'Login locked for 30s');
        this.showMessage('Login temporarily locked for 30 seconds after repeated failed attempts.', 'danger');
      } else {
        DataStore.logAudit('guest', 'FAILED_LOGIN', 'Auth', email, 'Failed sign-in attempt');
        this.showMessage('Invalid email or password.', 'danger');
      }
      return;
    }

    this.attempts = 0;
    await this.startSession(user, remember);
  },

  updateStrength() {
    const res = Security.checkPassword(document.getElementById('signup-password').value);
    const fill = document.getElementById('signup-strength-fill');
    const lbl = document.getElementById('signup-strength-label');
    fill.style.width = `${res.score}%`;
    fill.style.background = res.color;
    lbl.textContent = `${res.label} (${res.score}%) — 8+ chars, upper, lower, digit, symbol`;
  },

  async handleSignup(e) {
    e.preventDefault();
    document.getElementById('auth-message').innerHTML = '';

    const name = document.getElementById('signup-name').value.trim();
    const role = document.getElementById('signup-role').value;
    const email = document.getElementById('signup-email').value.trim().toLowerCase();
    const password = document.getElementById('signup-password').value;
    const confirm = document.getElementById('signup-confirm').value;
    const captchaVal = Number(document.getElementById('signup-captcha').value.trim());

    let ok = true;
    if (name.length < 2) { this.setErr('signup-name', 'err-signup-name', true); ok = false; }
    else this.setErr('signup-name', 'err-signup-name', false);

    const exists = DataStore.get().users.some(u => u.email.toLowerCase() === email);
    if (!Security.isValidEmail(email) || exists) { this.setErr('signup-email', 'err-signup-email', true); ok = false; }
    else this.setErr('signup-email', 'err-signup-email', false);

    if (!Security.checkPassword(password).valid) { this.setErr('signup-password', 'err-signup-password', true); ok = false; }
    else this.setErr('signup-password', 'err-signup-password', false);

    if (!confirm || password !== confirm) { this.setErr('signup-confirm', 'err-signup-confirm', true); ok = false; }
    else this.setErr('signup-confirm', 'err-signup-confirm', false);

    if (captchaVal !== this.captchas.signup) { this.setErr('signup-captcha', 'err-signup-captcha', true); ok = false; }
    else this.setErr('signup-captcha', 'err-signup-captcha', false);

    // Always rotate the signup CAPTCHA on every sign-up attempt (success or failure)
    this.refreshCaptcha('signup');

    if (!ok) {
      return;
    }

    // ---- Live backend ----------------------------------------------------
    try {
      await ApiClient.post('auth.php', 'signup', { name, email, password, role });
      const u = await ApiClient.post('auth.php', 'login', { email, password, remember: true });
      this.currentUser = this.mapServerUser(u);
      DataStore.online = true;
      DataStore.reachable = true;
      DataStore._serverUser = u;
      await DataStore.refresh();
      UI.toast('Account created successfully.', 'success');
      this.showApp();
      return;
    } catch (err) {
      if (!err.offline) {
        this.showMessage(err.message || 'Could not create the account.', 'danger');
        return;
      }
      // Server unreachable -> local fallback below.
    }

    // ---- Offline fallback ------------------------------------------------
    const passwordHash = await Security.hashPassword(password);
    const newUser = {
      id: 'u' + Date.now(),
      name,
      email,
      role,
      passwordHash
    };
    DataStore.get().users.push(newUser);
    DataStore.logAudit(newUser.id, 'SIGNUP', 'User', newUser.id, `Registered ${role} account (${email})`);
    DataStore.notify('principal', `New user registered: ${name} (${role})`, 'info');
    await DataStore.save();
    await this.startSession(newUser, true);
    UI.toast('Account created successfully.', 'success');
  },

  async startSession(user, remember) {
    this.currentUser = user;
    const exp = Date.now() + (remember ? 24 * 3600000 : 4 * 3600000);
    const sig = await Security.hmac(`${user.id}|${exp}`);
    const payload = JSON.stringify({ userId: user.id, exp, sig });
    localStorage.removeItem('smis_session_v3');
    sessionStorage.removeItem('smis_session_v3');
    if (remember) localStorage.setItem('smis_session_v3', payload);
    else sessionStorage.setItem('smis_session_v3', payload);

    DataStore.logAudit(user.id, 'LOGIN', 'Session', user.id, 'User signed in');
    this.showApp();
  },

  async openForgotPasswordModal() {
    const prefill = document.getElementById('login-email')?.value.trim() || '';
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal modal-sm">
        <div class="modal-header">
          <h3>Forgot / Reset Password</h3>
          <button type="button" class="close-btn" onclick="this.closest('.modal-overlay').remove()">&times;</button>
        </div>
        <div class="modal-body">
          <div id="fp-msg"></div>
          <div class="form-group">
            <label>Account Email <span class="req-star">*</span></label>
            <input type="email" id="fp-email" class="form-control" value="${Security.esc(prefill)}" placeholder="name@school.demo" oninput="Auth.syncForgotBtn()">
          </div>
          <div class="flex items-center justify-between mb-3 gap-2">
            <button type="button" class="btn btn-outline btn-sm" onclick="Auth.generateResetCode()">Generate Reset Token</button>
            <span id="fp-token-badge" class="text-xs font-mono text-blue-700 font-semibold"></span>
          </div>
          <div class="form-group">
            <label>Verification Token <span class="req-star">*</span></label>
            <input type="text" id="fp-token" class="form-control font-mono" placeholder="Click Generate Reset Token" oninput="Auth.syncForgotBtn()">
          </div>
          <div class="form-group">
            <label>New Password <span class="req-star">*</span></label>
            <input type="password" id="fp-new-pw" class="form-control" placeholder="8+ chars, A-Z, a-z, 0-9 &amp; symbol" oninput="Auth.syncForgotBtn()">
          </div>
          <div class="form-group">
            <label>Confirm New Password <span class="req-star">*</span></label>
            <input type="password" id="fp-conf-pw" class="form-control" placeholder="Repeat new password" oninput="Auth.syncForgotBtn()">
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-outline" onclick="this.closest('.modal-overlay').remove()">Cancel</button>
          <button type="button" id="fp-save-btn" class="btn btn-primary" disabled onclick="Auth.confirmResetPassword()">Reset Password</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    this.syncForgotBtn();
  },

  async generateResetCode() {
    const email = document.getElementById('fp-email').value.trim().toLowerCase();
    if (!Security.isValidEmail(email)) {
      document.getElementById('fp-msg').innerHTML = `<div class="alert alert-danger">Enter a registered account email first.</div>`;
      return;
    }

    // ---- Live backend ----------------------------------------------------
    try {
      const res = await ApiClient.post('auth.php', 'forgot', { email });
      const token = res && res.token;
      if (!token) {
        document.getElementById('fp-msg').innerHTML = `<div class="alert alert-danger">No account found for that email.</div>`;
        return;
      }
      document.getElementById('fp-token').value = token;
      document.getElementById('fp-token-badge').textContent = `Token: ${token}`;
      document.getElementById('fp-msg').innerHTML = `<div class="alert alert-success">Reset token issued for <strong>${Security.esc(email)}</strong> (valid 60m).</div>`;
      this.syncForgotBtn();
      return;
    } catch (err) {
      if (!err.offline) {
        document.getElementById('fp-msg').innerHTML = `<div class="alert alert-danger">${Security.esc(err.message)}</div>`;
        return;
      }
      // Server unreachable -> local fallback below.
    }

    // ---- Offline fallback ------------------------------------------------
    const user = DataStore.get().users.find(u => u.email.toLowerCase() === email);
    if (!user) {
      document.getElementById('fp-msg').innerHTML = `<div class="alert alert-danger">No account found for that email.</div>`;
      return;
    }
    const token = (await Security.hmac(`${email}|${Date.now()}`)).slice(0, 8).toUpperCase();
    document.getElementById('fp-token').value = token;
    document.getElementById('fp-token-badge').textContent = `Token: ${token}`;
    document.getElementById('fp-msg').innerHTML = `<div class="alert alert-success">Reset token generated for <strong>${Security.esc(email)}</strong> (valid 15m).</div>`;
    this.syncForgotBtn();
  },

  syncForgotBtn() {
    const em = document.getElementById('fp-email')?.value.trim();
    const tk = document.getElementById('fp-token')?.value.trim();
    const p1 = document.getElementById('fp-new-pw')?.value;
    const p2 = document.getElementById('fp-conf-pw')?.value;
    const btn = document.getElementById('fp-save-btn');
    if (btn) btn.disabled = !(em && tk && p1 && p2);
  },

  async confirmResetPassword() {
    const email = document.getElementById('fp-email').value.trim().toLowerCase();
    const token = document.getElementById('fp-token').value.trim();
    const p1 = document.getElementById('fp-new-pw').value;
    const p2 = document.getElementById('fp-conf-pw').value;
    if (!token || token.length < 6) {
      document.getElementById('fp-msg').innerHTML = `<div class="alert alert-danger">Invalid email or reset token.</div>`;
      return;
    }
    if (!Security.checkPassword(p1).valid) {
      document.getElementById('fp-msg').innerHTML = `<div class="alert alert-danger">Password must have 8+ chars, uppercase, lowercase, number, and symbol.</div>`;
      return;
    }
    if (p1 !== p2) {
      document.getElementById('fp-msg').innerHTML = `<div class="alert alert-danger">Passwords do not match.</div>`;
      return;
    }

    // ---- Live backend ----------------------------------------------------
    try {
      await ApiClient.post('auth.php', 'reset', { token, password: p1 });
      document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
      Auth.showMessage(`Password updated for <strong>${Security.esc(email)}</strong>. You can now sign in.`, 'success');
      UI.toast('Password reset successfully.', 'success');
      return;
    } catch (err) {
      if (!err.offline) {
        document.getElementById('fp-msg').innerHTML = `<div class="alert alert-danger">${Security.esc(err.message)}</div>`;
        return;
      }
      // Server unreachable -> local fallback below.
    }

    // ---- Offline fallback ------------------------------------------------
    const user = DataStore.get().users.find(u => u.email.toLowerCase() === email);
    if (!user) {
      document.getElementById('fp-msg').innerHTML = `<div class="alert alert-danger">Invalid email or reset token.</div>`;
      return;
    }
    UI.confirmDialog('Reset Account Password', `Update password for ${user.email}?`, async () => {
      user.passwordHash = await Security.hashPassword(p1);
      DataStore.logAudit(user.id, 'PASSWORD_RESET', 'User', user.id, `Password reset completed for ${user.email}`);
      await DataStore.save();
      document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
      Auth.showMessage(`Password updated for <strong>${Security.esc(user.email)}</strong>. You can now sign in.`, 'success');
      UI.toast('Password reset successfully.', 'success');
    });
  },

async logout() {
    if (DataStore.online) {
      // Invalidate the PHP session + remember-me cookie on the server.
      try { await ApiClient.post('auth.php', 'logout'); } catch (e) {}
    } else if (this.currentUser) {
      DataStore.logAudit(this.currentUser.id, 'LOGOUT', 'Session', this.currentUser.id, 'User signed out');
    }
    this.currentUser = null;
    localStorage.removeItem('smis_session_v3');
    sessionStorage.removeItem('smis_session_v3');
    this.showLogin();
  },

  showLogin() {
    document.getElementById('login-screen').classList.add('active');
    document.getElementById('main-screen').classList.remove('active');
    this.syncLoginBtn();
  },

  showApp() {
    document.getElementById('login-screen').classList.remove('active');
    document.getElementById('main-screen').classList.add('active');
    UI._view = 'dashboard';
    document.getElementById('page-title').textContent = 'Dashboard';
    UI.renderSidebar();
    UI.renderDashboard();
    UI.updateNotifCount();
  }
};
