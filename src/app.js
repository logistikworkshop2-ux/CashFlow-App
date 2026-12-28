(function () {
  'use strict';

  /* =========================================================
   * 1. Konfigurasi & utilitas
   * ========================================================= */
  var CFG = window.APP_CONFIG || {};
  var API_URL = String(CFG.API_URL || '').trim();
  var DRIVE_URL = String(CFG.DRIVE_URL || '').trim();

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function n(v) { var x = Number(v); return isFinite(x) ? x : 0; }

  var rpFmt = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
  var numFmt = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });

  function fmtRp(v) { return rpFmt.format(n(v)).replace(/\u00a0/g, ' '); }
  function fmtNum(v) { return numFmt.format(n(v)); }
  function pad2(x) { return String(x).padStart(2, '0'); }
  function fmtDate(iso) {
    if (!iso) return '-';
    var p = String(iso).slice(0, 10).split('-');
    return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : String(iso);
  }
  function isValidISODate(s) {
    s = String(s || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var y = Number(s.slice(0, 4)), m = Number(s.slice(5, 7)), d = Number(s.slice(8, 10));
    if (y < 2000 || y > 2100) return false;
    var dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }
  function safeBuktiUrl(url) {
    url = String(url || '').trim();
    if (/^https:\/\/drive\.google\.com\/file\/d\/[A-Za-z0-9_-]+\/(view|preview)(\?[^\s"'<>]*)?$/.test(url)) return url;
    if (/^drive:\/\/[A-Za-z0-9_-]+$/.test(url)) return url;
    if (/^data:(image\/(png|jpeg)|application\/pdf);base64,[A-Za-z0-9+\/=]+$/.test(url)) return url;
    return '';
  }
  function hasNum(v) {
    return v !== '' && v !== null && v !== undefined && isFinite(Number(v));
  }
  function parseOptionalNumber(raw) {
    var s = String(raw == null ? '' : raw).trim();
    if (s === '') return '';
    s = s.replace(/\s+/g, '');
    if (!/^-?[\d.,]+$/.test(s)) return '';
    var hasDot = s.indexOf('.') !== -1;
    var hasComma = s.indexOf(',') !== -1;
    var cleaned;
    if (hasDot && hasComma) {
      if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
        cleaned = s.replace(/\./g, '').replace(/,/g, '.');
      } else {
        cleaned = s.replace(/,/g, '');
      }
    } else if (hasComma) {
      cleaned = s.replace(/,/g, '.');
    } else if (hasDot) {
      cleaned = /^-?\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '') : s;
    } else {
      cleaned = s;
    }
    var x = Number(cleaned);
    return isFinite(x) ? x : '';
  }
  function formatInputNumber(v) {
    if (v === '' || v === null || v === undefined) return '';
    var x = parseOptionalNumber(v);
    if (x === '') return '';
    return numFmt.format(x);
  }
  // Format langsung nilai input angka: ribuan pakai titik, desimal pakai koma.
  // prevFormatted = tampilan terakhir yang sudah diformat; titik di dalamnya
  // pasti pemisah ribuan, bukan desimal. Ini mencegah "1.234" + "5" jadi "1,23".
  function formatNumberInputValue(raw, prevFormatted) {
    var s = String(raw == null ? '' : raw).trim();
    if (s === '') return '';
    var prevStr = String(prevFormatted == null ? '' : prevFormatted);
    var hasComma = s.indexOf(',') !== -1;
    var dotCount = (s.match(/\./g) || []).length;
    var prevDotCount = (prevStr.match(/\./g) || []).length;
    if (hasComma) {
      // Koma adalah pemisah desimal; semua titik adalah pemisah ribuan.
      s = s.replace(/\./g, '');
    } else if (dotCount && dotCount <= prevDotCount) {
      // Tidak ada titik baru yang diketik: titik lama semuanya pemisah ribuan.
      s = s.replace(/\./g, '');
    } else if (dotCount && /^\d{1,3}(\.\d{3})+$/.test(s)) {
      // Tempelan angka berformat ribuan yang sah, mis. "1.234.567".
      s = s.replace(/\./g, '');
    } else if (dotCount) {
      // Titik baru yang diketik = pemisah desimal; titik sebelumnya ribuan.
      var lastDot = s.lastIndexOf('.');
      s = s.slice(0, lastDot).replace(/\./g, '') + ',' + s.slice(lastDot + 1);
    }
    s = s.replace(/[^\d,]/g, '');
    if (s === '') return '';
    var parts = s.split(',');
    var intPart = parts[0].replace(/^0+(?=\d)/, '');
    var decPart = parts.length > 1 ? parts.slice(1).join('').slice(0, 2) : '';
    if (intPart === '' && decPart === '') return s.indexOf(',') !== -1 ? '0,' : '';
    var formattedInt = (intPart === '' ? '0' : intPart).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return s.indexOf(',') !== -1 ? formattedInt + ',' + decPart : formattedInt;
  }
  function formatNumericInput(el) {
    if (!el) return;
    var old = String(el.value || '');
    var start = (typeof el.selectionStart === 'number') ? el.selectionStart : old.length;
    var digitsBefore = old.slice(0, start).replace(/\D/g, '').length;
    var formatted = formatNumberInputValue(old, el._fmtPrev || '');
    el._fmtPrev = formatted;
    if (formatted === old) return;
    el.value = formatted;
    var pos = 0, count = 0;
    for (var i = 0; i < formatted.length; i++) {
      if (/\d/.test(formatted.charAt(i))) count++;
      if (count >= digitsBefore) { pos = i + 1; break; }
    }
    if (digitsBefore === 0) pos = 0;
    if (count < digitsBefore) pos = formatted.length;
    if (digitsBefore > 0 && formatted.charAt(pos) === ',') pos++;
    try { el.setSelectionRange(pos, pos); } catch (e) { /* abaikan */ }
  }
  function fmtDateTime(iso) {
    if (!iso) return '-';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) + ' ' +
      d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  }
  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  // Tanggal hari ini menurut WIB (UTC+7), sama dengan aturan kunci di server.
  function wibTodayStr() {
    var d = new Date(Date.now() + 7 * 3600000);
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  }
  // Transaksi bulan sebelum bulan berjalan (WIB) terkunci untuk user.
  function isLockedMonth(tanggal) {
    var m = String(tanggal || '').slice(0, 7);
    return /^\d{4}-\d{2}$/.test(m) && m < wibTodayStr().slice(0, 7);
  }
  function isDeletedTrx(t) {
    return !!(t && t.dihapus_pada);
  }
  function stamp() { return todayISO().replace(/-/g, ''); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function slugs(s) {
    return String(s || 'pengguna').trim().replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'pengguna';
  }
  function initials(name) {
    var parts = String(name || '').trim().split(/\s+/).filter(Boolean).slice(0, 2);
    return parts.map(function (p) { return p.charAt(0).toUpperCase(); }).join('') || 'U';
  }
  function currentMonthRange() {
    var s = wibTodayStr();
    var ym = s.slice(0, 7);
    return { from: ym + '-01', to: s };
  }
  function defaultFilters() {
    // Filter tanggal dikosongkan secara visual; logika tabel tetap memakai
    // bulan berjalan lewat effectiveFilters() di bawah.
    return { from: '', to: '', jenis: 'all', q: '', sort: 'asc' };
  }
  function effectiveFilters(f) {
    f = f || {};
    if (!f.from && !f.to) {
      var r = currentMonthRange();
      return { from: r.from, to: r.to, jenis: f.jenis || 'all', q: f.q || '', sort: f.sort || 'asc' };
    }
    return { from: f.from || '', to: f.to || '', jenis: f.jenis || 'all', q: f.q || '', sort: f.sort || 'asc' };
  }
  function hasFilter(f) {
    return !!(f.from || f.to || (f.jenis && f.jenis !== 'all') || f.q);
  }
  function filterWarning(f) {
    if (f.from && f.to && f.from > f.to) return 'Rentang tanggal terbalik: "Dari Tanggal" melebihi "Sampai Tanggal".';
    return '';
  }
  function renderFilterWarning(sel, f) {
    var el = $(sel);
    if (!el) return;
    var msg = filterWarning(f);
    el.textContent = msg;
    el.classList.toggle('hidden', !msg);
  }
  function periodLabel(f) {
    if (f.from && f.to) return fmtDate(f.from) + ' s.d. ' + fmtDate(f.to);
    if (f.from) return 'Sejak ' + fmtDate(f.from);
    if (f.to) return 'Sampai ' + fmtDate(f.to);
    return 'Semua periode';
  }

  // Token disimpan di beberapa tempat agar sesi tetap hidup saat halaman di-refresh.
  // localStorage bisa kosong/terblokir di embed iframe, file://, atau mode privat;
  // window.name, sessionStorage, cookie, dan history.state dipakai sebagai cadangan.
  var TOKEN_STORE_KEY = 'lk_token';
  var TOKEN_NAME_PREFIX = 'CASHFLOW_TK:';
  var TOKEN_COOKIE_MAXAGE = 21600;
  var tokenMemory = '';
  function tokenCookieGet() {
    try {
      var parts = String(document.cookie || '').split(';');
      for (var i = 0; i < parts.length; i++) {
        var kv = parts[i].replace(/^\s+/, '');
        if (kv.indexOf(TOKEN_STORE_KEY + '=') === 0) {
          return decodeURIComponent(kv.slice(TOKEN_STORE_KEY.length + 1));
        }
      }
    } catch (e) { /* abaikan */ }
    return '';
  }
  function tokenCookieSet(token) {
    try {
      if (token) {
        document.cookie = TOKEN_STORE_KEY + '=' + encodeURIComponent(token) + '; path=/; max-age=' + TOKEN_COOKIE_MAXAGE + '; SameSite=Lax';
      } else {
        document.cookie = TOKEN_STORE_KEY + '=; path=/; max-age=0; SameSite=Lax';
      }
    } catch (e) { /* abaikan */ }
  }
  function tokenStoreGet() {
    var t = '';
    try { t = localStorage.getItem(TOKEN_STORE_KEY) || ''; } catch (e) { /* abaikan */ }
    if (!t) { try { t = sessionStorage.getItem(TOKEN_STORE_KEY) || ''; } catch (e) { /* abaikan */ } }
    if (!t) {
      try {
        if (window.name && window.name.indexOf(TOKEN_NAME_PREFIX) === 0) t = window.name.slice(TOKEN_NAME_PREFIX.length);
      } catch (e) { /* abaikan */ }
    }
    if (!t) {
      try {
        var st = window.history && window.history.state;
        if (st && st.tk) t = String(st.tk);
      } catch (e) { /* abaikan */ }
    }
    if (!t) t = tokenCookieGet();
    if (t) tokenMemory = t;
    return t || tokenMemory;
  }
  function tokenStoreSet(token) {
    token = String(token || '');
    tokenMemory = token;
    try {
      if (token) localStorage.setItem(TOKEN_STORE_KEY, token);
      else localStorage.removeItem(TOKEN_STORE_KEY);
    } catch (e) { /* abaikan */ }
    try {
      if (token) sessionStorage.setItem(TOKEN_STORE_KEY, token);
      else sessionStorage.removeItem(TOKEN_STORE_KEY);
    } catch (e) { /* abaikan */ }
    try {
      if (token) window.name = TOKEN_NAME_PREFIX + token;
      else if (String(window.name || '').indexOf(TOKEN_NAME_PREFIX) === 0) window.name = '';
    } catch (e) { /* abaikan */ }
    tokenCookieSet(token);
    try {
      if (window.history && window.history.replaceState) {
        var st = window.history.state || {};
        var next = Object.assign({}, st, { tk: token });
        window.history.replaceState(next, '');
      }
    } catch (e) { /* abaikan */ }
  }

  /* =========================================================
   * 2. State
   * ========================================================= */
  var state = {
    token: tokenStoreGet(),
    user: null,
    trx: [],
    filters: defaultFilters(),
    userPage: 1,
    userPageSize: 10,
    adminFilters: { q: '', from: '', to: '', jenis: 'all' },
    adminReports: [],
    adminDetail: null,
    adminEditCtx: null,
    detailPage: 1,
    detailPageSize: 10,
    adminUsers: [],
    adminAudit: [],
    auditQ: '',
    exportSource: 'user',
    adminTab: 'reports',
    passwordForced: false,
    resetUser: null,
    resetEmail: ''
  };

  /* =========================================================
   * 3. Toast & navigasi view
   * ========================================================= */
  var toastTimer = null;
  function hideToast() {
    var el = $('#toast');
    clearTimeout(toastTimer);
    if (el) { el.className = 'toast'; el.textContent = ''; }
  }
  function toast(msg, type) {
    var el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.className = 'toast show' + (type ? ' ' + type : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.className = 'toast'; }, 3400);
  }

  function showView(name) {
    ['login', 'app', 'admin'].forEach(function (v) {
      var el = $('#view-' + v);
      if (el) el.classList.toggle('hidden', v !== name);
    });
    window.scrollTo(0, 0);
  }

  function clearSession() {
    stopPolling();
    state.token = '';
    state.user = null;
    state.trx = [];
    state.filters = defaultFilters();
    state.userPage = 1;
    state.adminReports = [];
    state.adminDetail = null;
    state.adminEditCtx = null;
    state.adminUsers = [];
    state.adminAudit = [];
    state.auditQ = '';
    state.adminTab = 'reports';
    state.passwordForced = false;
    state.resetUser = null;
    closeAllModals();
    var regNama = $('#reg-nama'); if (regNama) regNama.value = '';
    var regEmail = $('#reg-email'); if (regEmail) regEmail.value = '';
    var regPass = $('#reg-password'); if (regPass) regPass.value = '';
    var audq = $('#aud-q');
    if (audq) audq.value = '';
    tokenStoreSet('');
    $$('.profile-menu').forEach(function (m) { m.classList.add('hidden'); });
    $$('.profile-btn').forEach(function (b) { b.setAttribute('aria-expanded', 'false'); });
  }

  /* =========================================================
   * 4. Router riwayat (hash) agar tombol Back browser bekerja
   * ========================================================= */
  var nav = { ready: false, applying: false, current: { path: '', modals: [] } };
  var navEventMark = { hash: '', time: 0, kind: '' };

  function sameModals(a, b) {
    a = a || []; b = b || [];
    if (a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) { if (a[i] !== b[i]) return false; }
    return true;
  }
  function routeHash(path, modals) {
    var h = '#' + path;
    if (modals && modals.length) h += '?m=' + modals.join(',');
    return h;
  }
  function parseRouteHash() {
    var h = String(window.location.hash || '');
    if (h.indexOf('#/') !== 0) return null;
    var q = h.indexOf('?');
    var path = q === -1 ? h.slice(1) : h.slice(1, q);
    var modals = [];
    if (q !== -1) {
      var m = /(?:^|&)m=([^&]*)/.exec(h.slice(q + 1));
      if (m) {
        try {
          modals = decodeURIComponent(m[1]).split(',').filter(function (x) {
            return MODAL_IDS.indexOf(x) !== -1;
          });
        } catch (e) { modals = []; }
      }
    }
    return { path: path, modals: modals };
  }
  function parseRoutePath(path) {
    path = String(path || '');
    if (path === '/login') return { name: 'login' };
    if (path === '/app') return { name: 'app' };
    var m = /^\/admin\/(reports|users|audit)(?:\/([^\/]+))?$/.exec(path);
    if (!m) return null;
    var id = '';
    if (m[2]) { try { id = decodeURIComponent(m[2]); } catch (e) { id = ''; } }
    return { name: 'admin', tab: m[1], detailId: id };
  }
  function homePath() {
    return state.user && state.user.role === 'admin' ? '/admin/reports' : '/app';
  }
  function adminTabPath(tab) {
    return '/admin/' + (tab === 'users' ? 'users' : tab === 'audit' ? 'audit' : 'reports');
  }
  function parentPathOf(path) {
    var p = parseRoutePath(path);
    if (p && p.name === 'admin' && p.detailId) return adminTabPath(p.tab);
    return path;
  }
  function normalizeRoute(route) {
    var p = parseRoutePath(route.path);
    var logged = !!(state.token && state.user);
    if (!logged) {
      if (!p || p.name !== 'login') return { path: '/login', modals: [] };
      return { path: '/login', modals: route.modals };
    }
    if (!p || p.name === 'login') return { path: homePath(), modals: [] };
    if (p.name === 'admin' && state.user.role !== 'admin') return { path: '/app', modals: [] };
    if (p.name === 'app' && state.user.role === 'admin') return { path: '/admin/reports', modals: [] };
    return route;
  }
  function navStateFrom() {
    var st = window.history.state;
    return st && st.cfNav ? st.from : null;
  }
  function navHistState(fromHash) {
    return { cfNav: 1, from: fromHash, tk: tokenMemory };
  }
  function safePush(hash, fromHash) {
    try {
      window.history.pushState(navHistState(fromHash), '', hash);
      return true;
    } catch (e) {
      try { window.location.hash = hash; } catch (e2) { /* abaikan */ }
      return false;
    }
  }
  function safeReplace(hash, fromHash) {
    try {
      window.history.replaceState(navHistState(fromHash), '', hash);
      return true;
    } catch (e) {
      try { window.location.replace(hash); return true; } catch (e2) { return false; }
    }
  }
  function navPushModal(id) {
    if (!nav.ready || !nav.current.path) return;
    if (MODAL_IDS.indexOf(id) === -1) return;
    if (nav.current.modals.indexOf(id) !== -1) return;
    var next = nav.current.modals.concat([id]);
    var oldHash = routeHash(nav.current.path, nav.current.modals);
    var newHash = routeHash(nav.current.path, next);
    if (!safePush(newHash, oldHash)) return;
    nav.current.modals = next;
  }
  function navCloseModal(id, opts) {
    if (!nav.ready || nav.applying) return false;
    if (nav.current.modals.indexOf(id) === -1) return false;
    var next = nav.current.modals.filter(function (x) { return x !== id; });
    if (opts && opts.replaceWith) {
      if (MODAL_IDS.indexOf(opts.replaceWith) !== -1 && next.indexOf(opts.replaceWith) === -1) {
        next.push(opts.replaceWith);
      }
      if (safeReplace(routeHash(nav.current.path, next), navStateFrom())) {
        nav.current.modals = next;
      }
      return false;
    }
    // Jangan pakai history.back(): di iframe/WebView tablet, back bisa keluar dari
    // aplikasi dan meninggalkan halaman putih. Cukup ganti entri hash saat ini.
    var prevHash = routeHash(nav.current.path, next);
    nav.current.modals = next;
    safeReplace(prevHash, navStateFrom());
    return false;
  }
  function navGo(path, modals) {
    if (!nav.ready) return;
    modals = modals || [];
    var oldHash = routeHash(nav.current.path, nav.current.modals);
    var newHash = routeHash(path, modals);
    if (oldHash === newHash) return;
    if (!safePush(newHash, oldHash)) return;
    applyRoute({ path: path, modals: modals });
  }
  function navReplace(path, modals, opts) {
    if (!nav.ready) return;
    modals = modals || [];
    var newHash = routeHash(path, modals);
    var from = navStateFrom();
    try {
      if (opts && opts.dropSearch) {
        window.history.replaceState(navHistState(from), '', window.location.pathname + newHash);
      } else {
        window.history.replaceState(navHistState(from), '', newHash);
      }
    } catch (e) { /* abaikan */ }
    applyRoute({ path: path, modals: modals });
  }
  function applyModals(target) {
    var kept = false;
    modalStack.slice().forEach(function (id) {
      if (target.indexOf(id) !== -1) return;
      if (!modalCanClose(id)) { kept = true; return; }
      closeModalEl(id, { fromRoute: true });
    });
    var extra = modalStack.filter(function (id) { return target.indexOf(id) === -1; });
    nav.current.modals = modalStack.slice();
    return kept && extra.length > 0;
  }
  function applyBaseRoute(path) {
    var p = parseRoutePath(path);
    if (!p || p.name === 'login') { showView('login'); return; }
    if (!state.token || !state.user) { showView('login'); return; }
    if (p.name === 'app') {
      if (state.user.role !== 'admin') showView('app');
      return;
    }
    if (state.user.role !== 'admin') { showView('app'); return; }
    $('#admin-name').textContent = state.user.nama;
    $('#admin-avatar').textContent = initials(state.user.nama);
    showView('admin');
    state.adminTab = p.tab;
    state.adminDetail = null;
    state.adminEditCtx = null;
    if (p.detailId) {
      applyAdminTabUi();
      $('#admin-list-panel').classList.add('hidden');
      $('#admin-users-panel').classList.add('hidden');
      openAdminDetail(p.detailId, { fromRoute: true });
      return;
    }
    applyAdminTab(p.tab);
  }
  function applyRoute(route) {
    var prevPath = nav.current.path;
    nav.applying = true;
    var guard = false;
    try {
      nav.current = { path: route.path, modals: route.modals.slice() };
      if (route.path !== prevPath) applyBaseRoute(route.path);
      guard = applyModals(route.modals);
    } finally {
      nav.applying = false;
    }
    var targetHash = routeHash(route.path, route.modals);
    var actualHash = routeHash(nav.current.path, nav.current.modals);
    if (actualHash !== targetHash) {
      if (guard) safePush(actualHash, targetHash);
      else safeReplace(actualHash, navStateFrom());
    }
  }
  function reconcileFromLocation() {
    var parsed = parseRouteHash();
    var base = parsed || { path: nav.current.path || homePath(), modals: [] };
    var norm = normalizeRoute(base);
    var targetHash = routeHash(norm.path, norm.modals);
    if (!parsed || parsed.path !== norm.path || !sameModals(parsed.modals, norm.modals)) {
      try {
        window.history.replaceState(navHistState(null), '', targetHash);
      } catch (e) { /* abaikan */ }
    }
    if (norm.path === nav.current.path && sameModals(norm.modals, nav.current.modals)) {
      // Back mendarat di entri akar kembar: pasang cadangan lagi agar tidak keluar aplikasi.
      if (state.token && state.user) safePush(targetHash, targetHash);
      return;
    }
    applyRoute(norm);
  }
  function onLocationEvent(kind) {
    if (!nav.ready) return;
    var h = String(window.location.hash || '');
    var now = Date.now();
    if (h === navEventMark.hash && navEventMark.kind && navEventMark.kind !== kind && (now - navEventMark.time) < 100) return;
    navEventMark = { hash: h, time: now, kind: kind };
    reconcileFromLocation();
  }
  function navEnterLogin(modalId) {
    var modals = modalId ? [modalId] : [];
    var h = routeHash('/login', modals);
    try { window.history.replaceState(navHistState(null), '', h); } catch (e) { /* abaikan */ }
    nav.ready = true;
    nav.current = { path: '/login', modals: modals };
    nav.applying = true;
    try {
      closeAllModals();
      showView('login');
    } finally {
      nav.applying = false;
    }
    if (modalId) openModalEl(modalId, modalId === 'modal-reset-password' ? '#rp-new' : '', { fromRoute: true });
  }
  function navEnterFromAuth(initialTrx) {
    var home = homePath();
    var h = routeHash(home, []);
    try { window.history.replaceState(navHistState(null), '', h); } catch (e) { /* abaikan */ }
    safePush(h, h);
    nav.ready = true;
    nav.current = { path: home, modals: [] };
    return enterApp(initialTrx);
  }
  function navBootEnterApp(initialTrx, path) {
    var targetHash = routeHash(path, []);
    var parentHash = routeHash(parentPathOf(path), []);
    try { window.history.replaceState(navHistState(null), '', parentHash); } catch (e) { /* abaikan */ }
    safePush(targetHash, parentHash);
    nav.current = { path: path, modals: [] };
    return enterApp(initialTrx, { routePath: path });
  }

  /* =========================================================
   * 5. Lapisan API (Apps Script)
   * ========================================================= */
  function api(action, payload) {
    payload = payload || {};
    if (!API_URL) {
      return Promise.reject(new Error('API_URL belum dikonfigurasi. Hubungi pengelola.'));
    }
    return fetch(API_URL, {
      method: 'POST',
      headers: Object.assign(
        { 'Content-Type': 'text/plain;charset=utf-8' },
        // Supabase memerlukan header Authorization (anon key) saat verify_jwt aktif.
        window.APP_CONFIG && window.APP_CONFIG.SUPABASE_ANON_KEY
          ? { Authorization: 'Bearer ' + window.APP_CONFIG.SUPABASE_ANON_KEY }
          : {}
      ),
      body: JSON.stringify(Object.assign({ action: action, token: state.token }, payload))
    }).then(function (res) {
      if (!res.ok) throw new Error('Server membalas dengan kode ' + res.status + '.');
      return res.json().catch(function () { return null; });
    }).then(function (data) {
      if (!data) throw new Error('Respons server tidak valid.');
      if (!data.ok) {
        var e = new Error(data.error || 'Permintaan gagal.');
        e.code = data.code || 'ERROR';
        if (e.code === 'AUTH' && state.user) {
          clearSession();
          if (nav.ready) navReplace('/login', []);
          else showView('login');
        }
        throw e;
      }
      return data.data;
    });
  }

  /* =========================================================
   * 6. Perhitungan saldo, filter, ringkasan
   * ========================================================= */
  function computeBalances(trx) {
    var asc = trx.slice().sort(compareChrono);
    var bal = 0;
    var map = new Map();
    asc.forEach(function (t) {
      bal += n(t.masuk) - n(t.keluar);
      map.set(t.id, bal);
    });
    return map;
  }

  function compareChrono(a, b) {
    var ka = String(a.tanggal || '') + '|' + String(a.dibuat_pada || '');
    var kb = String(b.tanggal || '') + '|' + String(b.dibuat_pada || '');
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  }

  function applyFilters(trx, f) {
    var q = String(f.q || '').toLowerCase();
    var rows = trx.filter(function (t) {
      if (f.from && t.tanggal < f.from) return false;
      if (f.to && t.tanggal > f.to) return false;
      if (f.jenis === 'masuk' && n(t.masuk) <= 0) return false;
      if (f.jenis === 'keluar' && n(t.keluar) <= 0) return false;
      if (q && String(t.uraian || '').toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
    rows.sort(function (a, b) {
      var c = compareChrono(a, b);
      return f.sort === 'asc' ? c : -c;
    });
    return rows;
  }

  function summarize(rows, balances, allTrx) {
    var masuk = 0, keluar = 0, last = null;
    rows.forEach(function (r) {
      masuk += n(r.masuk);
      keluar += n(r.keluar);
      if (!last || compareChrono(r, last) > 0) last = r;
    });
    var saldoTerkini = 0;
    (allTrx || []).forEach(function (t) { saldoTerkini += n(t.masuk) - n(t.keluar); });
    var saldoAkhir = null;
    if (last) {
      var v = balances.get(last.id);
      saldoAkhir = typeof v === 'number' && isFinite(v) ? v : null;
    }
    return { masuk: masuk, keluar: keluar, saldoAkhir: saldoAkhir, saldoTerkini: saldoTerkini };
  }
  function fmtSaldoAkhir(v) { return v === null || v === undefined ? '—' : fmtRp(v); }

  /* =========================================================
   * 7. Render tabel & opsi
   * ========================================================= */
  function privateBuktiId(t) {
    var u = safeBuktiUrl(t && t.bukti_url);
    if (u && u.indexOf('drive://') === 0) return u.slice(8);
    return '';
  }
  // Ambil file id Drive dari bukti_url (drive://<id> atau tautan drive.google.com/file/d/<id>).
  function buktiFileId(u) {
    u = String(u || '');
    if (u.indexOf('drive://') === 0) return u.slice(8);
    var m = /^https:\/\/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)\//.exec(u);
    return m ? m[1] : '';
  }
  // Tombol, bukan <a href="#">: embed Google Sites memblokir klik tautan jangkar.
  function buktiLinkHtml(t, linkText) {
    var label = linkText || 'Lihat Bukti';
    var u = safeBuktiUrl(t && t.bukti_url);
    if (!u) return '';
    var fid = buktiFileId(u);
    if (fid) {
      return '<button type="button" class="bukti-link" data-bukti-file="' + esc(fid) + '" data-bukti-name="' + esc(t.bukti_nama || 'bukti') + '">' + esc(label) + '</button>';
    }
    return '<a class="bukti-link" href="' + esc(u) + '" target="_blank" rel="noopener">' + esc(label) + '</a>';
  }
  function buktiCell(t) {
    var u = safeBuktiUrl(t && t.bukti_url);
    if (!u) return '<span class="dash">—</span>';
    return buktiLinkHtml(t, 'Lihat Bukti');
  }
  function buktiExportLabel(t) {
    if (!safeBuktiUrl(t && t.bukti_url)) return '—';
    return String(t.bukti_nama || 'Bukti').replace(/[\x00-\x1f\x7f]/g, '').slice(0, 120) || 'Bukti';
  }
  function buktiExportUrl(t) {
    var u = safeBuktiUrl(t && t.bukti_url);
    if (!u) return '';
    if (u.indexOf('drive://') === 0) return 'https://drive.google.com/file/d/' + u.slice(8) + '/view';
    var m = /^https:\/\/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)\//.exec(u);
    if (m) return u;
    return '';
  }
  function dataUrlToBlobUrl(dataUrl) {
    var parts = String(dataUrl || '').split(',');
    if (parts.length < 2) throw new Error('Data bukti tidak valid.');
    var mime = parts[0].slice(5).split(';')[0] || 'application/octet-stream';
    var bin = atob(parts[1]);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return URL.createObjectURL(new Blob([bytes], { type: mime }));
  }
  function openBlobUrl(blobUrl) {
    var w = window.open(blobUrl, '_blank');
    if (w) { try { w.opener = null; } catch (e) { /* abaikan */ } }
    setTimeout(function () { URL.revokeObjectURL(blobUrl); }, 60000);
  }
  var buktiViewBlobUrl = '';
  function revokeBuktiViewBlob() {
    if (buktiViewBlobUrl) {
      try { URL.revokeObjectURL(buktiViewBlobUrl); } catch (e) { /* abaikan */ }
      buktiViewBlobUrl = '';
    }
  }
  var buktiRenderSeq = 0;
  var buktiPdfDoc = null;
  function resetBuktiViewer() {
    buktiRenderSeq++;
    if (buktiPdfDoc) {
      try { buktiPdfDoc.destroy(); } catch (e) { /* abaikan */ }
      buktiPdfDoc = null;
    }
    revokeBuktiViewBlob();
    var bodyEl = $('#bukti-view-body');
    if (bodyEl) {
      bodyEl.innerHTML = '';
      bodyEl.classList.remove('is-image', 'is-pdf', 'dragging', 'zoomed');
    }
    var bar = $('#bukti-zoom-bar');
    if (bar) bar.classList.add('hidden');
  }
  var buktiPdfWorkerUrl = '';
  function ensurePdfWorkerUrl() {
    if (buktiPdfWorkerUrl) return buktiPdfWorkerUrl;
    var el = document.getElementById('pdf-worker-src');
    var src = el ? String(el.textContent || '') : '';
    if (!src || src.indexOf('__PDF_WORKER__') !== -1) return '';
    buktiPdfWorkerUrl = URL.createObjectURL(new Blob([src], { type: 'application/javascript' }));
    return buktiPdfWorkerUrl;
  }
  // Pratinjau PDF dirender ke canvas (iframe/embed diblokir di embed Google Sites).
  function renderBuktiPdf(seq, bodyEl) {
    var lib = window.pdfjsLib;
    var fail = function () {
      if (seq !== buktiRenderSeq) return;
      bodyEl.innerHTML = '<p class="bukti-view-note">Pratinjau PDF tidak dapat ditampilkan di sini. Tekan "Unduh File" untuk membukanya.</p>';
    };
    if (!lib || typeof lib.getDocument !== 'function') { fail(); return; }
    var workerUrl = ensurePdfWorkerUrl();
    if (workerUrl) lib.GlobalWorkerOptions.workerSrc = workerUrl;
    fetch(buktiViewBlobUrl).then(function (r) { return r.arrayBuffer(); }).then(function (buf) {
      return lib.getDocument({ data: buf }).promise;
    }).then(function (doc) {
      if (seq !== buktiRenderSeq) {
        try { doc.destroy(); } catch (e) { /* abaikan */ }
        return;
      }
      buktiPdfDoc = doc;
      var total = Math.min(doc.numPages, 30);
      var chain = Promise.resolve();
      for (var p = 1; p <= total; p++) {
        (function (pageNo) {
          chain = chain.then(function () {
            if (seq !== buktiRenderSeq) return null;
            return doc.getPage(pageNo);
          }).then(function (page) {
            if (!page || seq !== buktiRenderSeq) return null;
            var vp = page.getViewport({ scale: 2 });
            var canvas = document.createElement('canvas');
            canvas.className = 'bukti-pdf-page';
            canvas.width = Math.floor(vp.width);
            canvas.height = Math.floor(vp.height);
            var wrap = document.createElement('div');
            wrap.className = 'bukti-pdf-page-wrap';
            wrap.appendChild(canvas);
            if (!bodyEl.querySelector('.bukti-pdf-page-wrap')) bodyEl.innerHTML = '';
            bodyEl.appendChild(wrap);
            return page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
          });
        })(p);
      }
      if (total < doc.numPages) {
        chain = chain.then(function () {
          if (seq !== buktiRenderSeq) return;
          var more = document.createElement('p');
          more.className = 'bukti-view-note';
          more.textContent = 'Hanya ' + total + ' dari ' + doc.numPages + ' halaman yang ditampilkan. Unduh file untuk melihat semuanya.';
          bodyEl.appendChild(more);
        });
      }
      chain.catch(function (err) {
        console.error('Pratinjau PDF gagal:', err);
        if (seq === buktiRenderSeq && !bodyEl.querySelector('.bukti-pdf-page-wrap')) fail();
      });
    }).catch(function (err) {
      console.error('Pratinjau PDF gagal:', err);
      fail();
    });
  }
  function setupBuktiZoom(viewport, img) {
    var scale = 1, tx = 0, ty = 0, maxScale = 6;
    var ptrs = {}, lastDist = 0;
    function apply() {
      img.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + scale + ')';
      var pct = $('#bukti-zoom-pct');
      if (pct) pct.textContent = Math.round(scale * 100) + '%';
      viewport.classList.toggle('zoomed', scale > 1.001);
    }
    function clampPan() {
      var bw = img.offsetWidth || 0, bh = img.offsetHeight || 0;
      var maxX = Math.max(0, (bw * scale - viewport.clientWidth) / 2 + 12);
      var maxY = Math.max(0, (bh * scale - viewport.clientHeight) / 2 + 12);
      tx = Math.max(-maxX, Math.min(maxX, tx));
      ty = Math.max(-maxY, Math.min(maxY, ty));
    }
    function zoomAt(clientX, clientY, nextScale) {
      nextScale = Math.max(1, Math.min(maxScale, nextScale));
      if (Math.abs(nextScale - scale) < 0.0001) return;
      var r = img.getBoundingClientRect();
      var k = 1 - nextScale / scale;
      tx += (clientX - (r.left + r.width / 2)) * k;
      ty += (clientY - (r.top + r.height / 2)) * k;
      scale = nextScale;
      if (scale <= 1.0001) { scale = 1; tx = 0; ty = 0; }
      clampPan();
      apply();
    }
    function zoomCenter(nextScale) {
      var r = viewport.getBoundingClientRect();
      zoomAt(r.left + r.width / 2, r.top + r.height / 2, nextScale);
    }
    function reset() { scale = 1; tx = 0; ty = 0; apply(); }
    function ptrDist() {
      var ids = Object.keys(ptrs);
      if (ids.length < 2) return 0;
      var a = ptrs[ids[0]], b = ptrs[ids[1]];
      return Math.hypot(a.x - b.x, a.y - b.y);
    }
    viewport.addEventListener('wheel', function (e) {
      e.preventDefault();
      zoomAt(e.clientX, e.clientY, scale * (e.deltaY < 0 ? 1.2 : 1 / 1.2));
    }, { passive: false });
    viewport.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      try { viewport.setPointerCapture(e.pointerId); } catch (err) { /* abaikan */ }
      ptrs[e.pointerId] = { x: e.clientX, y: e.clientY };
      lastDist = ptrDist();
      viewport.classList.add('dragging');
    });
    viewport.addEventListener('pointermove', function (e) {
      var prev = ptrs[e.pointerId];
      if (!prev) return;
      ptrs[e.pointerId] = { x: e.clientX, y: e.clientY };
      var ids = Object.keys(ptrs);
      if (ids.length === 2) {
        var d = ptrDist();
        if (lastDist > 0 && d > 0) {
          var a = ptrs[ids[0]], b = ptrs[ids[1]];
          zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, scale * (d / lastDist));
        }
        lastDist = d;
        return;
      }
      if (scale > 1) {
        tx += e.clientX - prev.x;
        ty += e.clientY - prev.y;
        clampPan();
        apply();
      }
    });
    function endPtr(e) {
      if (!ptrs[e.pointerId]) return;
      delete ptrs[e.pointerId];
      lastDist = ptrDist();
      if (!Object.keys(ptrs).length) viewport.classList.remove('dragging');
    }
    viewport.addEventListener('pointerup', endPtr);
    viewport.addEventListener('pointercancel', endPtr);
    var zi = $('#bukti-zoom-in'), zo = $('#bukti-zoom-out'), zr = $('#bukti-zoom-reset');
    if (zi) zi.onclick = function () { zoomCenter(scale * 1.35); };
    if (zo) zo.onclick = function () { zoomCenter(scale / 1.35); };
    if (zr) zr.onclick = function () { reset(); };
    apply();
  }
  function openBuktiViewer(dataUrl, name) {
    var bodyEl = $('#bukti-view-body');
    if (!bodyEl) throw new Error('Penampil bukti tidak tersedia.');
    var parts = String(dataUrl || '').split(',');
    if (parts.length < 2) throw new Error('Data bukti tidak valid.');
    var mime = parts[0].slice(5).split(';')[0] || 'application/octet-stream';
    resetBuktiViewer();
    var seq = buktiRenderSeq;
    buktiViewBlobUrl = dataUrlToBlobUrl(dataUrl);
    var fileName = String(name || 'bukti').replace(/[\x00-\x1f\x7f]/g, '') || 'bukti';
    bodyEl.innerHTML = '';
    var bar = $('#bukti-zoom-bar');
    if (mime.indexOf('image/') === 0) {
      var img = document.createElement('img');
      img.src = buktiViewBlobUrl;
      img.alt = 'Bukti transaksi';
      img.draggable = false;
      bodyEl.classList.add('is-image');
      bodyEl.appendChild(img);
      setupBuktiZoom(bodyEl, img);
      if (bar) bar.classList.remove('hidden');
    } else if (mime === 'application/pdf') {
      bodyEl.classList.add('is-pdf');
      bodyEl.innerHTML = '<p class="bukti-view-note">Memuat pratinjau PDF...</p>';
    } else {
      bodyEl.innerHTML = '<p class="bukti-view-note">File ini tidak dapat ditampilkan sebagai gambar. Tekan "Unduh File" untuk membukanya.</p>';
    }
    var dl = $('#btn-bukti-view-download');
    if (dl) {
      dl.href = buktiViewBlobUrl;
      dl.download = fileName;
      dl.classList.remove('hidden');
    }
    openModalEl('modal-bukti-view', '#btn-bukti-view-download');
    if (mime === 'application/pdf') renderBuktiPdf(seq, bodyEl);
  }
  function openBuktiPrivate(fileId, name) {
    var bodyEl = $('#bukti-view-body');
    if (bodyEl) bodyEl.innerHTML = '<p class="bukti-view-note">Memuat bukti...</p>';
    var dl = $('#btn-bukti-view-download');
    if (dl) dl.classList.add('hidden');
    openModalEl('modal-bukti-view');
    api('bukti.get', { file_id: fileId }).then(function (res) {
      var dataUrl = res && res.dataUrl;
      if (!dataUrl) throw new Error('Bukti tidak ditemukan.');
      openBuktiViewer(dataUrl, name);
    }).catch(function (ex) {
      closeModalEl('modal-bukti-view');
      toast((ex && ex.message) || 'Gagal membuka bukti.', 'error');
    });
  }

  function computePage(rows, page, pageSize) {
    var total = rows.length;
    var size = Number(pageSize) || 10;
    var totalPages = Math.max(1, Math.ceil(total / size));
    page = Math.max(1, Math.min(Number(page) || 1, totalPages));
    var start = (page - 1) * size;
    return { page: page, size: size, total: total, totalPages: totalPages, start: start, slice: rows.slice(start, start + size) };
  }
  function updatePager(ids, pg) {
    var info = $('#' + ids.info), prev = $('#' + ids.prev), next = $('#' + ids.next), sizeSel = $('#' + ids.size);
    if (info) {
      info.textContent = pg.total === 0
        ? 'Tidak ada transaksi untuk ditampilkan.'
        : 'Menampilkan ' + (pg.start + 1) + '–' + (pg.start + pg.slice.length) + ' dari ' + pg.total + ' transaksi · Halaman ' + pg.page + ' / ' + pg.totalPages;
    }
    if (prev) prev.disabled = pg.page <= 1;
    if (next) next.disabled = pg.page >= pg.totalPages;
    if (sizeSel && String(sizeSel.value) !== String(pg.size)) sizeSel.value = String(pg.size);
  }

  function menuItem(attr, id, label, cls) {
    return '<button class="row-menu-item' + (cls ? ' ' + cls : '') + '" type="button" role="menuitem" ' + attr + '="' + esc(id) + '">' + esc(label) + '</button>';
  }
  function menuWrap(items) {
    return '<div class="row-menu">' +
      '<button class="btn btn-ghost btn-sm row-menu-btn" type="button" aria-haspopup="menu" aria-expanded="false" data-menu-toggle>⋯</button>' +
      '<div class="row-menu-list hidden" role="menu">' + items.join('') + '</div>' +
      '</div>';
  }
  function renderRows(tbody, rows, balances, opts) {
    if (!rows.length) {
      var msg = opts.hasFilter
        ? 'Tidak ada transaksi yang cocok dengan filter. Atur ulang filter untuk melihat semua data.'
        : 'Belum ada transaksi. Klik "Tambah Transaksi" untuk mulai mencatat.';
      var actionHtml = (!opts.hasFilter && opts.actions)
        ? '<br><button class="btn btn-primary btn-sm" type="button" id="btn-empty-add">+ Tambah Transaksi Pertama</button>'
        : '';
      tbody.innerHTML = '<tr><td class="empty-cell" colspan="' + (opts.actions ? 11 : 10) + '">' + esc(msg) + actionHtml + '</td></tr>';
      if (actionHtml) {
        var emptyBtn = $('#btn-empty-add');
        if (emptyBtn) emptyBtn.addEventListener('click', function () { openModal(null); });
      }
      return;
    }
    var offset = opts.startIndex || 0;
    tbody.innerHTML = rows.map(function (t, i) {
      var masuk = n(t.masuk), keluar = n(t.keluar);
      var deleted = isDeletedTrx(t);
      var saldoVal = balances.get(t.id);
      var cells = [
        '<td class="num">' + (offset + i + 1) + '</td>',
        '<td class="nowrap">' + esc(fmtDate(t.tanggal)) + '</td>',
        '<td class="col-uraian">' + esc(t.uraian) + (deleted ? ' <span class="tag-deleted">Dihapus</span>' : '') + '</td>',
        '<td class="num">' + esc(fmtNum(t.qty)) + '</td>',
        '<td>' + esc(t.satuan) + '</td>',
        '<td class="num">' + esc(fmtRp(t.harga)) + '</td>',
        '<td class="num ' + (masuk > 0 ? 'in' : 'dash') + '">' + (masuk > 0 ? esc(fmtRp(masuk)) : '—') + '</td>',
        '<td class="num ' + (keluar > 0 ? 'out' : 'dash') + '">' + (keluar > 0 ? esc(fmtRp(keluar)) : '—') + '</td>',
        '<td class="num saldo">' + (deleted || typeof saldoVal !== 'number' ? '<span class="dash">—</span>' : esc(fmtRp(saldoVal))) + '</td>',
        '<td>' + buktiCell(t) + '</td>'
      ];
      if (opts.actions) {
        var actHtml;
        if (opts.mode === 'admin') {
          if (deleted) {
            actHtml = menuWrap([
              menuItem('data-adm-restore', t.id, 'Pulihkan', '')
            ]);
          } else {
            actHtml = menuWrap([
              menuItem('data-adm-edit', t.id, 'Edit', ''),
              menuItem('data-adm-del', t.id, 'Hapus', 'danger')
            ]);
          }
        } else if (isLockedMonth(t.tanggal)) {
          actHtml = '<span class="lock-note" title="Transaksi bulan sebelumnya terkunci">Terkunci</span>';
        } else {
          actHtml = menuWrap([
            menuItem('data-edit', t.id, 'Edit', ''),
            menuItem('data-del', t.id, 'Hapus', 'danger')
          ]);
        }
        cells.push('<td class="center nowrap">' + actHtml + '</td>');
      }
      return '<tr' + (deleted ? ' class="row-deleted"' : '') + ' tabindex="0">' + cells.join('') + '</tr>';
    }).join('');
  }

  function renderCards(container, rows, balances, opts) {
    if (!container) return;
    opts = opts || {};
    if (!rows || !rows.length) {
      var msg = opts.hasFilter
        ? 'Tidak ada transaksi yang cocok dengan filter. Atur ulang filter untuk melihat semua data.'
        : 'Belum ada transaksi. Klik "Tambah Transaksi" untuk mulai mencatat.';
      var actionHtml = (!opts.hasFilter && opts.actions)
        ? '<button class="btn btn-primary btn-sm" type="button" id="btn-empty-add-card">+ Tambah Transaksi Pertama</button>'
        : '';
      container.innerHTML = '<div class="empty-card">' + esc(msg) + (actionHtml ? '<br>' + actionHtml : '') + '</div>';
      if (actionHtml) {
        var emptyBtn = $('#btn-empty-add-card');
        if (emptyBtn) emptyBtn.addEventListener('click', function () { openModal(null); });
      }
      return;
    }
    var offset = opts.startIndex || 0;
    container.innerHTML = rows.map(function (t, i) {
      var masuk = n(t.masuk), keluar = n(t.keluar);
      var deleted = isDeletedTrx(t);
      var saldoVal = balances.get(t.id);
      var actHtml = '';
      if (opts.actions) {
        if (opts.mode === 'admin') {
          if (deleted) {
            actHtml = menuWrap([
              menuItem('data-adm-restore', t.id, 'Pulihkan', '')
            ]);
          } else {
            actHtml = menuWrap([
              menuItem('data-adm-edit', t.id, 'Edit', ''),
              menuItem('data-adm-del', t.id, 'Hapus', 'danger')
            ]);
          }
        } else if (isLockedMonth(t.tanggal)) {
          actHtml = '<span class="lock-note" title="Transaksi bulan sebelumnya terkunci">Terkunci</span>';
        } else {
          actHtml = menuWrap([
            menuItem('data-edit', t.id, 'Edit', ''),
            menuItem('data-del', t.id, 'Hapus', 'danger')
          ]);
        }
      }
      var u = safeBuktiUrl(t && t.bukti_url);
      var buktiHtml = u ? buktiLinkHtml(t, 'Lihat Bukti') : '<span class="dash">—</span>';
      return '<article class="trx-card' + (deleted ? ' trx-card-deleted' : '') + '" tabindex="0">' +
        '<div class="trx-card-head">' +
          '<span class="trx-card-no">#' + (offset + i + 1) + '</span>' +
          '<span class="trx-card-date">' + esc(fmtDate(t.tanggal)) + '</span>' +
        '</div>' +
        '<div class="trx-card-uraian">' + esc(t.uraian) + (deleted ? ' <span class="tag-deleted">Dihapus</span>' : '') + '</div>' +
        '<div class="trx-card-grid">' +
          '<div><span class="lbl">Qty</span><span class="val">' + esc(fmtNum(t.qty)) + ' ' + esc(t.satuan) + '</span></div>' +
          '<div><span class="lbl">Harga</span><span class="val">' + esc(fmtRp(t.harga)) + '</span></div>' +
          '<div><span class="lbl">Masuk</span><span class="val in">' + (masuk > 0 ? esc(fmtRp(masuk)) : '—') + '</span></div>' +
          '<div><span class="lbl">Keluar</span><span class="val out">' + (keluar > 0 ? esc(fmtRp(keluar)) : '—') + '</span></div>' +
          '<div><span class="lbl">Saldo</span><span class="val saldo">' + (deleted || typeof saldoVal !== 'number' ? '—' : esc(fmtRp(saldoVal))) + '</span></div>' +
          '<div><span class="lbl">Bukti</span><span class="val">' + buktiHtml + '</span></div>' +
        '</div>' +
        (opts.actions ? '<div class="trx-card-actions">' + actHtml + '</div>' : '') +
      '</article>';
    }).join('');
  }

  function fillSatuanSelect(select, trx, current) {
    var opts = Array.from(new Set(trx.map(function (t) { return String(t.satuan || '').trim(); }).filter(Boolean)))
      .sort(function (a, b) { return a.localeCompare(b, 'id'); });
    select.innerHTML = '<option value="">Semua satuan</option>' + opts.map(function (s) {
      return '<option value="' + esc(s) + '">' + esc(s) + '</option>';
    }).join('');
    select.value = opts.indexOf(current) !== -1 ? current : '';
    return select.value;
  }

  function fillSatuanDatalist(trx) {
    var base = ['pcs', 'kg', 'liter', 'unit', 'paket', 'bulan', 'lembar', 'rim', 'cup', 'proyek', 'event'];
    var all = Array.from(new Set(base.concat(trx.map(function (t) { return String(t.satuan || '').trim(); })).filter(Boolean)))
      .sort(function (a, b) { return a.localeCompare(b, 'id'); });
    $('#satuan-list').innerHTML = all.map(function (s) { return '<option value="' + esc(s) + '"></option>'; }).join('');
  }

  /* =========================================================
   * 8. Aplikasi pengguna
   * ========================================================= */
  function syncUserFilterInputs() {
    var f = state.filters || {};
    var from = $('#flt-from'); if (from) from.value = f.from || '';
    var to = $('#flt-to'); if (to) to.value = f.to || '';
    var jenis = $('#flt-jenis'); if (jenis) jenis.value = f.jenis || 'all';
    var q = $('#flt-q'); if (q) q.value = f.q || '';
    var sort = $('#flt-sort'); if (sort) sort.value = f.sort || 'desc';
  }
  function applyUserTransactions(list) {
    state.trx = list || [];
    fillSatuanDatalist(state.trx);
    syncUserFilterInputs();
    renderUser();
  }

  function loadUserData() {
    return api('transactions.list').then(function (res) {
      state.user = res.user;
      applyUserTransactions(res.transactions || []);
    });
  }

  var USER_PAGER = { info: 'page-info', prev: 'page-prev', next: 'page-next', size: 'page-size' };

  function renderUser() {
    var balances = computeBalances(state.trx);
    var f = state.filters;
    var ef = effectiveFilters(f);
    var rows = applyFilters(state.trx, ef);
    var sum = summarize(rows, balances, state.trx);
    $('#sum-masuk').textContent = fmtRp(sum.masuk);
    $('#sum-keluar').textContent = fmtRp(sum.keluar);
    $('#sum-saldo').textContent = fmtSaldoAkhir(sum.saldoAkhir);
    $('#sum-count').textContent = rows.length + ' transaksi ditampilkan';
    $('#sum-current').textContent = 'Saldo terkini (semua data): ' + fmtRp(sum.saldoTerkini);
    $('#user-period-label').textContent = periodLabel(ef);
    renderFilterWarning('#filter-warning', f);
    // Hasil filter (termasuk tampilan bulan berjalan) ditampilkan seluruhnya
    // tanpa pemecahan per 10 baris. Tanpa filter, gunakan paging biasa.
    var pg;
    if (hasFilter(ef)) {
      pg = computePage(rows, 1, Math.max(1, rows.length || 1));
    } else {
      pg = computePage(rows, state.userPage, state.userPageSize);
    }
    state.userPage = pg.page;
    renderRows($('#trx-table-body'), pg.slice, balances, { actions: true, hasFilter: hasFilter(ef), startIndex: pg.start });
    renderCards($('#trx-cards'), pg.slice, balances, { actions: true, hasFilter: hasFilter(ef), startIndex: pg.start });
    updatePager(USER_PAGER, pg);
  }

  function readUserFilters() {
    state.filters = {
      from: $('#flt-from').value,
      to: $('#flt-to').value,
      jenis: $('#flt-jenis').value,
      q: $('#flt-q').value.trim(),
      sort: $('#flt-sort').value
    };
    state.userPage = 1;
    renderUser();
  }

  function resetUserFilters() {
    state.filters = defaultFilters();
    syncUserFilterInputs();
    state.userPage = 1;
    renderUser();
  }

  function currentUserExport() {
    var balances = computeBalances(state.trx);
    var ef = effectiveFilters(state.filters);
    var rows = applyFilters(state.trx, ef);
    var sum = summarize(rows, balances, state.trx);
    return {
      rows: rows,
      balances: balances,
      sum: sum,
      meta: { nama: state.user.nama, period: periodLabel(ef), saldoTerkini: sum.saldoTerkini, lokasi: state.user.lokasi || '' }
    };
  }

  /* =========================================================
   * 9. Export PDF & Excel
   * ========================================================= */
  function excelDateSerial(iso) {
    var p = String(iso || '').slice(0, 10).split('-');
    if (p.length !== 3) return null;
    var utc = Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    if (!isFinite(utc)) return null;
    return Math.round(utc / 86400000) + 25569;
  }

  function exportExcel(data) {
    var rows = data.rows, balances = data.balances, sum = data.sum, meta = data.meta;
    var escXml = function (s) {
      return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c];
      });
    };
    var serialDate = function (iso) { return excelDateSerial(iso); };
    var moneyFmtId = 164, qtyFmtId = 165, dateFmtId = 166;

    // Style keys -> cellXf index (built below).
    var styleIndex = {};
    var styleKeys = ['title', 'label', 'blank', 'header', 'data', 'dataQty', 'dataMoney', 'dataDate', 'totalLabel', 'totalMoney', 'currentLabel', 'currentMoney'];
    styleKeys.forEach(function (k, i) { styleIndex[k] = i; });

    var widths = [5, 12, 36, 8, 10, 17, 17, 17, 18, 24];

    // Build sheet rows as array of arrays of cell objects: {t:'s'|'n', v, style}
    var sheetRows = [];
    function pushRow(cells) { sheetRows.push(cells); }
    pushRow([{ t: 's', v: 'Laporan Keuangan', style: 'title' }]);
    pushRow([{ t: 's', v: 'Pengguna', style: 'label' }, { t: 's', v: meta.nama, style: 'label' }]);
    pushRow([{ t: 's', v: 'Lokasi', style: 'label' }, { t: 's', v: meta.lokasi || '-', style: 'label' }]);
    pushRow([{ t: 's', v: 'Periode', style: 'label' }, { t: 's', v: meta.period, style: 'label' }]);
    pushRow([]);
    var headerCells = ['No', 'Tanggal', 'Uraian', 'Qty', 'Satuan', 'Harga', 'Masuk', 'Keluar', 'Saldo', 'Bukti'].map(function (h) {
      return { t: 's', v: h, style: 'header' };
    });
    pushRow(headerCells);
    var dataStart = sheetRows.length;
    rows.forEach(function (t, i) {
      pushRow([
        { t: 'n', v: i + 1, style: 'data' },
        { t: 'n', v: serialDate(t.tanggal), style: 'dataDate' },
        { t: 's', v: t.uraian, style: 'data' },
        { t: 'n', v: n(t.qty), style: 'dataQty' },
        { t: 's', v: t.satuan, style: 'data' },
        { t: 'n', v: n(t.harga), style: 'dataMoney' },
        { t: 'n', v: n(t.masuk), style: 'dataMoney' },
        { t: 'n', v: n(t.keluar), style: 'dataMoney' },
        { t: 'n', v: n(balances.get(t.id)), style: 'dataMoney' },
        (function () {
          var url = buktiExportUrl(t);
          if (!url) return { t: 's', v: '—', style: 'data' };
          return { t: 's', v: 'bukti', style: 'data', f: 'HYPERLINK("' + url + '","bukti")' };
        })()
      ]);
    });
    pushRow([]);
    var saldoAkhirVal = sum.saldoAkhir === null ? '—' : n(sum.saldoAkhir);
    var saldoAkhirIsNum = sum.saldoAkhir !== null;
    pushRow([
      { t: 's', v: '', style: 'blank' },
      { t: 's', v: '', style: 'blank' },
      { t: 's', v: '', style: 'blank' },
      { t: 's', v: '', style: 'blank' },
      { t: 's', v: '', style: 'blank' },
      { t: 's', v: 'TOTAL', style: 'totalLabel' },
      { t: 'n', v: n(sum.masuk), style: 'totalMoney' },
      { t: 'n', v: n(sum.keluar), style: 'totalMoney' },
      saldoAkhirIsNum ? { t: 'n', v: n(sum.saldoAkhir), style: 'totalMoney' } : { t: 's', v: '—', style: 'totalMoney' },
      { t: 's', v: '', style: 'blank' }
    ]);
    pushRow([
      { t: 's', v: '', style: 'blank' },
      { t: 's', v: '', style: 'blank' },
      { t: 's', v: 'Saldo terkini (semua data)', style: 'currentLabel' },
      { t: 's', v: '', style: 'blank' },
      { t: 's', v: '', style: 'blank' },
      { t: 's', v: '', style: 'blank' },
      { t: 's', v: '', style: 'blank' },
      { t: 's', v: '', style: 'blank' },
      { t: 'n', v: n(sum.saldoTerkini), style: 'currentMoney' },
      { t: 's', v: '', style: 'blank' }
    ]);

    // Build sheet XML
    var sheetXml = '';
    sheetXml += '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    sheetXml += '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">';
    // Aktifkan mode "sesuai lebar 1 halaman" agar seluruh kolom tidak terpotong saat dicetak.
    sheetXml += '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>';
    // cols
    sheetXml += '<cols>';
    widths.forEach(function (w, i) {
      sheetXml += '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>';
    });
    sheetXml += '</cols>';
    sheetXml += '<sheetData>';
    sheetRows.forEach(function (row, rIdx) {
      if (!row || !row.length) {
        // blank row still as empty row element
        sheetXml += '<row r="' + (rIdx + 1) + '"></row>';
        return;
      }
      sheetXml += '<row r="' + (rIdx + 1) + '">';
      row.forEach(function (cell, cIdx) {
        if (cell === undefined || cell === null) return;
        if (cell.v === '' && cell.t === 's' && (cell.style === 'blank' || !cell.style)) {
          // skip empty blank cells to keep file small? keep for borders? blank style has no border, skip
        }
        var colLetter = String.fromCharCode(65 + cIdx);
        var addr = colLetter + (rIdx + 1);
        var styleAttr = ' s="' + styleIndex[cell.style] + '"';
        if (cell.t === 'n') {
          sheetXml += '<c r="' + addr + '" t="n"' + styleAttr + '><v>' + (isFinite(cell.v) ? cell.v : 0) + '</v></c>';
        } else if (cell.f) {
          sheetXml += '<c r="' + addr + '" t="str"' + styleAttr + '><f>' + escXml(cell.f) + '</f><v>' + escXml(cell.v) + '</v></c>';
        } else {
          sheetXml += '<c r="' + addr + '" t="str"' + styleAttr + '><v>' + escXml(cell.v) + '</v></c>';
        }
      });
      sheetXml += '</row>';
    });
    sheetXml += '</sheetData>';
    // Pengaturan halaman: semua kolom muat dalam 1 halaman lebar.
    sheetXml += '<pageMargins left="0.5" right="0.5" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>';
    sheetXml += '<pageSetup orientation="landscape" paperSize="9" fitToWidth="1" fitToHeight="0"/>';
    // merge title cell A1:J1? keep simple, no merge
    sheetXml += '</worksheet>';

    // styles.xml
    var stylesXml = '';
    stylesXml += '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    stylesXml += '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">';
    // numFmts
    stylesXml += '<numFmts count="3">';
    stylesXml += '<numFmt numFmtId="' + moneyFmtId + '" formatCode="&quot;Rp&quot;#,##0"/>';
    stylesXml += '<numFmt numFmtId="' + qtyFmtId + '" formatCode="#,##0.##"/>';
    stylesXml += '<numFmt numFmtId="' + dateFmtId + '" formatCode="dd/mm/yyyy"/>';
    stylesXml += '</numFmts>';
    // fonts
    stylesXml += '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/><color rgb="FFFFFFFF"/></font></fonts>';
    // fills
    stylesXml += '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0F766E"/></patternFill></fill></fills>';
    // borders
    stylesXml += '<borders count="2"><border><left/><right/><top/><bottom/></border><border><left style="thin"><color rgb="FFCBD5E1"/></left><right style="thin"><color rgb="FFCBD5E1"/></right><top style="thin"><color rgb="FFCBD5E1"/></top><bottom style="thin"><color rgb="FFCBD5E1"/></bottom></border></borders>';
    // cellStyleXfs
    stylesXml += '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>';
    // cellXfs
    // order of styleKeys: title,label,blank,header,data,dataQty,dataMoney,dataDate,totalLabel,totalMoney,currentLabel,currentMoney
    function xf(opts) {
      var numFmtId = opts.numFmtId || 0;
      var fontId = opts.bold ? 1 : 0;
      var fillId = opts.fill ? 1 : 0;
      var borderId = opts.border ? 1 : 0;
      var align = opts.align ? '<alignment horizontal="' + opts.align + '" vertical="center"/>' : '<alignment vertical="center"/>';
      if (opts.wrap) align = '<alignment horizontal="center" vertical="center" wrapText="1"/>';
      return '<xf numFmtId="' + numFmtId + '" fontId="' + fontId + '" fillId="' + fillId + '" borderId="' + borderId + '" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">' + align + '</xf>';
    }
    var xfs = [];
    xfs.push(xf({ bold: true, size: 14 })); // title (no border)
    // fix title: no border, no fill
    xfs[0] = '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>';
    // Actually fontId 1 is header font (white). Need separate. Let's redefine fonts: 0=normal,1=bold black,2=bold white.
    // Redo fonts properly:
    stylesXml = stylesXml.replace('<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/><color rgb="FFFFFFFF"/></font></fonts>',
      '<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/><color rgb="FFFFFFFF"/></font></fonts>');
    // rebuild xfs with correct font ids
    xfs = [];
    xfs.push('<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>'); // title
    xfs.push('<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>'); // label
    xfs.push('<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center"/></xf>'); // blank
    xfs.push('<xf numFmtId="0" fontId="1" fillId="1" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>'); // header
    xfs.push('<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>'); // data
    xfs.push('<xf numFmtId="' + qtyFmtId + '" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>'); // dataQty
    xfs.push('<xf numFmtId="' + moneyFmtId + '" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>'); // dataMoney
    xfs.push('<xf numFmtId="' + dateFmtId + '" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>'); // dataDate
    xfs.push('<xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>'); // totalLabel
    xfs.push('<xf numFmtId="' + moneyFmtId + '" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>'); // totalMoney
    xfs.push('<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>'); // currentLabel
    xfs.push('<xf numFmtId="' + moneyFmtId + '" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>'); // currentMoney

    stylesXml += '<cellXfs count="' + xfs.length + '">' + xfs.join('') + '</cellXfs>';
    stylesXml += '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>';
    stylesXml += '</styleSheet>';

    // Build zip (stored) with multiple files
    function crc32(buf) {
      var table = crc32.table || (crc32.table = (function () {
        var t = new Uint32Array(256);
        for (var i = 0; i < 256; i++) {
          var c = i;
          for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
          t[i] = c >>> 0;
        }
        return t;
      })());
      var crc = 0xFFFFFFFF;
      for (var i = 0; i < buf.length; i++) crc = table[(crc ^ buf[i]) & 0xFF] ^ (crc >>> 8);
      return (crc ^ 0xFFFFFFFF) >>> 0;
    }
    function strToBytes(s) {
      // Encode string as UTF-8.
      var out = [];
      for (var i = 0; i < s.length; i++) {
        var c = s.charCodeAt(i);
        if (c < 0x80) { out.push(c); }
        else if (c < 0x800) { out.push(0xC0 | (c >> 6)); out.push(0x80 | (c & 0x3F)); }
        else if (c >= 0xD800 && c <= 0xDBFF) {
          i++;
          var c2 = s.charCodeAt(i);
          var cp = 0x10000 + ((c - 0xD800) << 10) + (c2 - 0xDC00);
          out.push(0xF0 | (cp >> 18));
          out.push(0x80 | ((cp >> 12) & 0x3F));
          out.push(0x80 | ((cp >> 6) & 0x3F));
          out.push(0x80 | (cp & 0x3F));
        } else {
          out.push(0xE0 | (c >> 12));
          out.push(0x80 | ((c >> 6) & 0x3F));
          out.push(0x80 | (c & 0x3F));
        }
      }
      return new Uint8Array(out);
    }
    function concatBytes(arr) { var len = 0; arr.forEach(function (a) { len += a.length; }); var out = new Uint8Array(len); var off = 0; arr.forEach(function (a) { out.set(a, off); off += a.length; }); return out; }

    var files = [];
    function addFile(name, content) {
      var data = (content instanceof Uint8Array) ? content : strToBytes(content);
      files.push({ name: name, data: data });
    }

    addFile('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>');
    addFile('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
    addFile('xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Laporan" sheetId="1" r:id="rId1"/></sheets><calcPr fullCalcOnLoad="1"/></workbook>');
    addFile('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
    addFile('xl/worksheets/sheet1.xml', sheetXml);
    addFile('xl/styles.xml', stylesXml);

    // Build zip
    var localParts = [];
    var centralParts = [];
    var offset = 0;
    files.forEach(function (f) {
      var nameBytes = strToBytes(f.name);
      var data = f.data;
      var crc = crc32(data);
      // local header
      var lh = new Uint8Array(30 + nameBytes.length);
      var dv = new DataView(lh.buffer);
      dv.setUint32(0, 0x04034b50, true);
      dv.setUint16(4, 20, true); // version
      dv.setUint16(6, 0, true); // flags
      dv.setUint16(8, 0, true); // method stored
      dv.setUint16(10, 0, true); // mod time
      dv.setUint16(12, 0, true); // mod date
      dv.setUint32(14, crc, true);
      dv.setUint32(18, data.length, true); // compressed size
      dv.setUint32(22, data.length, true); // uncompressed size
      dv.setUint16(26, nameBytes.length, true);
      dv.setUint16(28, 0, true); // extra len
      lh.set(nameBytes, 30);
      localParts.push(lh);
      localParts.push(data);

      // central dir entry
      var cd = new Uint8Array(46 + nameBytes.length);
      var cdv = new DataView(cd.buffer);
      cdv.setUint32(0, 0x02014b50, true);
      cdv.setUint16(4, 20, true); // version made by
      cdv.setUint16(6, 20, true); // version needed
      cdv.setUint16(8, 0, true); // flags
      cdv.setUint16(10, 0, true); // method
      cdv.setUint16(12, 0, true); // mod time
      cdv.setUint16(14, 0, true); // mod date
      cdv.setUint32(16, crc, true);
      cdv.setUint32(20, data.length, true);
      cdv.setUint32(24, data.length, true);
      cdv.setUint16(28, nameBytes.length, true);
      cdv.setUint16(30, 0, true); // extra
      cdv.setUint16(32, 0, true); // comment
      cdv.setUint16(34, 0, true); // disk start
      cdv.setUint16(36, 0, true); // internal attr
      cdv.setUint32(38, 0, true); // external attr
      cdv.setUint32(42, offset, true); // local header offset
      cd.set(nameBytes, 46);
      centralParts.push(cd);

      offset += lh.length + data.length;
    });

    var centralDir = concatBytes(centralParts);
    var localAll = concatBytes(localParts);
    var cdOffset = localAll.length;

    // end of central directory
    var eocd = new Uint8Array(22);
    var eocdv = new DataView(eocd.buffer);
    eocdv.setUint32(0, 0x06054b50, true);
    eocdv.setUint16(4, 0, true); // disk number
    eocdv.setUint16(6, 0, true); // disk with cd
    eocdv.setUint16(8, files.length, true); // entries this disk
    eocdv.setUint16(10, files.length, true); // total entries
    eocdv.setUint32(12, centralDir.length, true); // cd size
    eocdv.setUint32(16, cdOffset, true); // cd offset
    eocdv.setUint16(20, 0, true); // comment len

    var zipBytes = concatBytes([localAll, centralDir, eocd]);
    var blob = new Blob([zipBytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'Laporan-Keuangan_' + slugs(meta.nama) + '_' + stamp() + '.xlsx';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }

  function drawPdfFooter(doc, pageW, pageH, pageNo, totalPages) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    var total = totalPages || doc.getNumberOfPages();
    doc.text('Halaman ' + pageNo + ' dari ' + total, pageW - 36, pageH - 18, { align: 'right' });
    doc.text('Dibuat ' + new Date().toLocaleString('id-ID'), 36, pageH - 18);
  }

  function buildPdfDoc(data) {
    var JsPDF = window.jspdf && window.jspdf.jsPDF;
    if (!JsPDF || !JsPDF.API.autoTable) throw new Error('Library PDF belum termuat. Periksa koneksi internet lalu coba lagi.');
    var rows = data.rows, balances = data.balances, sum = data.sum, meta = data.meta;
    var doc = new JsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
    var pageW = doc.internal.pageSize.getWidth();
    var pageH = doc.internal.pageSize.getHeight();

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(15, 23, 42);
    doc.text('Laporan Keuangan', 36, 40);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.text('Pengguna: ' + meta.nama, 36, 58);
    doc.text('Lokasi: ' + (meta.lokasi || '-'), 36, 72);
    doc.text('Periode: ' + meta.period, 36, 86);

    var body = rows.map(function (t, i) {
      return [
        i + 1,
        fmtDate(t.tanggal),
        t.uraian,
        fmtNum(t.qty),
        t.satuan,
        fmtRp(t.harga),
        n(t.masuk) > 0 ? fmtRp(t.masuk) : '—',
        n(t.keluar) > 0 ? fmtRp(t.keluar) : '—',
        fmtRp(balances.get(t.id))
      ];
    });
    if (!body.length) {
      body.push([{ content: 'Tidak ada transaksi pada filter ini.', colSpan: 9, styles: { halign: 'center', textColor: [100, 116, 139] } }]);
    }

    doc.autoTable({
      startY: 100,
      head: [['No', 'Tanggal', 'Uraian', 'Qty', 'Satuan', 'Harga', 'Masuk', 'Keluar', 'Saldo']],
      body: body,
      showHead: 'everyPage',
      rowPageBreak: 'avoid',
      styles: { font: 'helvetica', fontSize: 7, cellPadding: 3.5, textColor: [30, 41, 59], lineColor: [226, 232, 240], lineWidth: 0.5, overflow: 'linebreak' },
      headStyles: { fillColor: [15, 118, 110], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7 },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        0: { cellWidth: 20, halign: 'right' },
        1: { cellWidth: 44 },
        2: { cellWidth: 150 },
        3: { cellWidth: 30, halign: 'right' },
        4: { cellWidth: 38 },
        5: { cellWidth: 56, halign: 'right' },
        6: { cellWidth: 60, halign: 'right' },
        7: { cellWidth: 60, halign: 'right' },
        8: { cellWidth: 64, halign: 'right', fontStyle: 'bold' }
      },
      margin: { top: 40, left: 36, right: 36, bottom: 54 }
    });

    var finalY = doc.lastAutoTable ? doc.lastAutoTable.finalY : 600;
    var y = finalY + 20;
    // Ringkasan butuh 2 baris (ringkasan + saldo terkini); jangan sampai menimpa footer.
    if (y + 24 > pageH - 38) {
      doc.addPage();
      y = 48;
      drawPdfFooter(doc, pageW, pageH, doc.getNumberOfPages());
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text('Total Masuk: ' + fmtRp(sum.masuk), 36, y);
    doc.text('Total Keluar: ' + fmtRp(sum.keluar), 220, y);
    doc.setFont('helvetica', 'bold');
    doc.text('Saldo Akhir: ' + fmtSaldoAkhir(sum.saldoAkhir), 400, y);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text('Saldo terkini (semua data): ' + fmtRp(sum.saldoTerkini), 36, y + 14);
    // Gambar footer dengan nomor halaman total di semua halaman (termasuk
    // halaman yang dibuat autoTable) agar keterangan halaman tersambung.
    var totalPages = doc.getNumberOfPages();
    for (var pi = 1; pi <= totalPages; pi++) {
      doc.setPage(pi);
      drawPdfFooter(doc, pageW, pageH, pi, totalPages);
    }
    return doc;
  }

  function exportPdf(data) {
    var doc = buildPdfDoc(data);
    doc.save('Laporan-Keuangan_' + slugs(data.meta.nama) + '_' + stamp() + '.pdf');
  }

  function buildPdfPreviewHtml(data) {
    var rows = data.rows, balances = data.balances, sum = data.sum, meta = data.meta;
    var bodyRows = rows.map(function (t, i) {
      return '<tr>' +
        '<td class="num">' + (i + 1) + '</td>' +
        '<td>' + esc(fmtDate(t.tanggal)) + '</td>' +
        '<td>' + esc(t.uraian) + '</td>' +
        '<td class="num">' + esc(fmtNum(t.qty)) + '</td>' +
        '<td>' + esc(t.satuan) + '</td>' +
        '<td class="num">' + esc(fmtRp(t.harga)) + '</td>' +
        '<td class="num">' + (n(t.masuk) > 0 ? esc(fmtRp(t.masuk)) : '—') + '</td>' +
        '<td class="num">' + (n(t.keluar) > 0 ? esc(fmtRp(t.keluar)) : '—') + '</td>' +
        '<td class="num strong">' + esc(fmtRp(balances.get(t.id))) + '</td>' +
        '</tr>';
    }).join('');
    if (!bodyRows) bodyRows = '<tr><td class="empty" colspan="9">Tidak ada transaksi pada filter ini.</td></tr>';
    return '<p class="pdf-preview-title">Laporan Keuangan</p>' +
      '<p class="pdf-preview-meta">Pengguna: ' + esc(meta.nama) + ' &middot; Lokasi: ' + esc(meta.lokasi || '-') + ' &middot; Periode: ' + esc(meta.period) + '</p>' +
      '<table class="pdf-preview-table">' +
      '<thead><tr><th>No</th><th>Tanggal</th><th>Uraian</th><th>Qty</th><th>Satuan</th><th>Harga</th><th>Masuk</th><th>Keluar</th><th>Saldo</th></tr></thead>' +
      '<tbody>' + bodyRows + '</tbody>' +
      '</table>' +
      '<div class="pdf-preview-sum">' +
      '<span>Total Masuk: <strong>' + esc(fmtRp(sum.masuk)) + '</strong></span>' +
      '<span>Total Keluar: <strong>' + esc(fmtRp(sum.keluar)) + '</strong></span>' +
      '<span>Saldo Akhir: <strong>' + esc(fmtSaldoAkhir(sum.saldoAkhir)) + '</strong></span>' +
      '<span>Saldo terkini (semua data): <strong>' + esc(fmtRp(sum.saldoTerkini)) + '</strong></span>' +
      '</div>' +
      '<p class="pdf-preview-note">Ini ringkasan isi laporan. File PDF asli dibuat saat kamu menekan Unduh PDF.</p>';
  }

  function previewPdf(data) {
    var body = $('#pdf-preview-body');
    if (!body) throw new Error('Pratinjau PDF tidak tersedia.');
    // Pratinjau HTML, bukan plugin PDF browser, agar tetap tampil di dalam iframe Google Sites.
    body.innerHTML = buildPdfPreviewHtml(data);
    body.scrollTop = 0;
    var dl = $('#btn-pdf-download');
    if (dl) {
      dl.onclick = function () {
        try {
          exportPdf(data);
          toast('File laporan sedang diunduh.', 'success');
        } catch (ex) {
          toast(ex.message || 'Export gagal.', 'error');
        }
      };
    }
    openModalEl('modal-pdf-preview', '#btn-pdf-download');
  }

  function runExport(fn, getter, btn) {
    btn = btn || document.activeElement;
    var isButton = btn && btn.tagName === 'BUTTON';
    if (isButton) busyButton(btn, true, 'Memproses...');
    try {
      fn(getter());
      if (fn !== previewPdf) toast('File laporan sedang diunduh.', 'success');
    } catch (ex) {
      toast(ex.message || 'Export gagal.', 'error');
    } finally {
      if (isButton) busyButton(btn, false);
    }
  }

  /* =========================================================
   * 10. Modal manager (aksesibel, focus trap, bertumpuk)
   * ========================================================= */
     var MODAL_IDS = ['modal-trx', 'modal-password', 'modal-user', 'modal-user-edit', 'modal-reset', 'modal-bukti', 'modal-bukti-view', 'modal-export', 'modal-pdf-preview', 'modal-forgot', 'modal-register', 'modal-reset-password'];
  var modalStack = [];
  var modalReturnFocus = [];

  function isModalOpen(id) {
    var el = $('#' + id);
    return !!el && !el.classList.contains('hidden');
  }
  function modalCanClose(id) {
    if (id === 'modal-password' && state.passwordForced) return false;
    return true;
  }
  function focusableIn(root) {
    return $$('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])', root).filter(function (el) {
      return !el.disabled && el.offsetParent !== null && !el.classList.contains('hidden');
    });
  }
  function openModalEl(id, focusSel, opts) {
    var el = $('#' + id);
    if (!el) return;
    if (!(opts && opts.fromRoute) && nav.ready && !nav.applying) navPushModal(id);
    if (!isModalOpen(id)) {
      modalReturnFocus.push(document.activeElement);
      modalStack.push(id);
      el.classList.remove('hidden');
      document.body.classList.add('modal-open');
    }
    setTimeout(function () {
      var target = (focusSel && $(focusSel, el)) || focusableIn(el)[0];
      if (target) target.focus();
    }, 30);
  }
  function closeModalEl(id, opts) {
    opts = opts || {};
    if (!id || !isModalOpen(id) || !modalCanClose(id)) return false;
    if (!opts.fromRoute && nav.ready && !nav.applying) {
      if (navCloseModal(id, opts)) return true;
    }
    var el = $('#' + id);
    el.classList.add('hidden');
    if (id === 'modal-bukti-view') resetBuktiViewer();
    modalStack = modalStack.filter(function (x) { return x !== id; });
    if (!modalStack.length) document.body.classList.remove('modal-open');
    var back = modalReturnFocus.pop() || null;
    if (back && back.focus && document.contains(back)) {
      setTimeout(function () { try { back.focus(); } catch (e) { /* abaikan */ } }, 20);
    }
    return true;
  }
  function closeAllModals() {
    MODAL_IDS.forEach(function (id) { var el = $('#' + id); if (el) el.classList.add('hidden'); });
    modalStack = [];
    modalReturnFocus = [];
    if (document.body) document.body.classList.remove('modal-open');
  }
  function topModalId() { return modalStack.length ? modalStack[modalStack.length - 1] : ''; }

  function showFormError(msg) {
    var el = $('#form-error');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
  }
  function hideFormError() {
    var el = $('#form-error');
    if (el) el.classList.add('hidden');
  }
  function showErr(sel, msg) {
    var el = $(sel);
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
  }
  function hideErr(sel) {
    var el = $(sel);
    if (el) el.classList.add('hidden');
  }

  function busyButton(btn, busy, busyLabel) {
    if (!btn) return;
    if (busy) {
      if (!btn.dataset.normalLabel) btn.dataset.normalLabel = btn.textContent;
      btn.disabled = true;
      if (busyLabel) btn.textContent = busyLabel;
    } else {
      btn.disabled = false;
      if (btn.dataset.normalLabel) {
        btn.textContent = btn.dataset.normalLabel;
        delete btn.dataset.normalLabel;
      }
    }
  }

  function lastTrxType() {
    // Tipe transaksi terakhir yang dipakai pengguna (untuk smart default tombol Masuk/Keluar).
    var list = state.trx || [];
    if (list.length) {
      var last = list.slice().sort(function (a, b) {
        var ka = String((a && (a.diubah_pada || a.dibuat_pada)) || '');
        var kb = String((b && (b.diubah_pada || b.dibuat_pada)) || '');
        return ka < kb ? -1 : ka > kb ? 1 : 0;
      }).pop();
      if (last && n(last.keluar) > 0 && !(n(last.masuk) > 0)) return 'keluar';
      if (last && n(last.masuk) > 0) return 'masuk';
    }
    // Cadangan: pilihan terakhir yang diingat di browser (untuk pengguna baru / data kosong).
    try {
      var remembered = localStorage.getItem('lk_last_trx_type');
      if (remembered === 'keluar' || remembered === 'masuk') return remembered;
    } catch (e) { /* abaikan */ }
    return 'masuk';
  }

  function openModal(trx) {
    var editing = !!trx;
    if (!editing) state.adminEditCtx = null;
    $('#modal-title').textContent = editing ? 'Edit Transaksi' : 'Tambah Transaksi';
    hideFormError();
    $('#trx-form').reset();
    $('#f-id').value = editing ? trx.id : '';
    $('#f-tanggal').value = editing ? trx.tanggal : todayISO();
    var dateEl = $('#f-tanggal');
    if (dateEl) {
      if (state.adminEditCtx) dateEl.removeAttribute('min');
      else dateEl.setAttribute('min', wibTodayStr().slice(0, 7) + '-01');
    }
    $('#f-uraian').value = editing ? trx.uraian : '';
    $('#f-qty').value = editing ? formatInputNumber(trx.qty) : '';
    $('#f-satuan').value = editing ? trx.satuan : '';
    $('#f-harga').value = editing ? formatInputNumber(trx.harga) : '';
    $('#f-qty')._fmtPrev = $('#f-qty').value;
    $('#f-harga')._fmtPrev = $('#f-harga').value;
    var editType = 'masuk';
    var editAmount = 0;
    if (editing) {
      if (n(trx.keluar) > 0 && !(n(trx.masuk) > 0)) { editType = 'keluar'; editAmount = trx.keluar; }
      else { editType = 'masuk'; editAmount = trx.masuk; }
    } else {
      // Smart default: arahkan tombol ke pilihan terakhir user di transaksi sebelumnya.
      editType = lastTrxType();
      editAmount = 0;
    }
    setTrxType(editType);
    $('#f-jumlah').value = editing ? formatInputNumber(editAmount) : '0';
    $('#f-jumlah')._fmtPrev = $('#f-jumlah').value;
    $('#f-masuk').value = '0';
    $('#f-keluar').value = '0';
    recalcAmount();
    $('#f-bukti').value = '';
    var buktiInput = $('#f-bukti');
    if (buktiInput) buktiInput.removeAttribute('capture');
    var nameEl = $('#f-bukti-name');
    if (nameEl) nameEl.textContent = 'Belum ada file dipilih';
    var info = $('#f-bukti-info');
    if (editing && safeBuktiUrl(trx.bukti_url)) {
      info.innerHTML = 'Bukti saat ini: ' + buktiLinkHtml(trx, trx.bukti_nama || 'Lihat bukti') +
        '. Pilih file baru untuk mengganti.';
    } else {
      info.textContent = 'Opsional. Format JPG, PNG, atau PDF, maksimal 5 MB.';
    }
    openModalEl('modal-trx', '#f-uraian');
  }

  function closeModal() {
    return closeModalEl('modal-trx');
  }

  function validateTrxClient(p) {
    if (!p.tanggal) return 'Tanggal wajib diisi.';
    if (!isValidISODate(p.tanggal)) return 'Tanggal tidak valid.';
    if (!p.uraian) return 'Uraian wajib diisi.';
    if (p.uraian.length > 200) return 'Uraian maksimal 200 karakter.';
    if (p.qty === '' || !isFinite(Number(p.qty)) || !(Number(p.qty) > 0)) return 'Qty wajib diisi dan harus lebih dari 0.';
    if (!p.satuan) return 'Satuan wajib diisi.';
    if (p.satuan.length > 40) return 'Satuan maksimal 40 karakter.';
    if (p.harga === '' || !isFinite(Number(p.harga)) || !(Number(p.harga) >= 0)) return 'Harga wajib diisi dan tidak boleh negatif.';
    var masuk = Number(p.masuk), keluar = Number(p.keluar);
    if (!isFinite(masuk) || masuk < 0 || !isFinite(keluar) || keluar < 0) return 'Nilai Masuk/Keluar tidak valid.';
    if (masuk > 0 && keluar > 0) return 'Isi hanya salah satu: Masuk atau Keluar.';
    if (masuk === 0 && keluar === 0) return 'Isi Masuk atau Keluar lebih dari 0.';
    return '';
  }

  function validateFile(file) {
    var allowed = ['image/jpeg', 'image/png', 'application/pdf'];
    if (allowed.indexOf(file.type) === -1) return 'Tipe file harus JPG, PNG, atau PDF.';
    if (file.size > 5 * 1024 * 1024) return 'Ukuran file maksimal 5 MB.';
    return '';
  }

  function readFileBase64(file) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () {
        var s = String(r.result || '');
        resolve(s.slice(s.indexOf(',') + 1));
      };
      r.onerror = function () { reject(new Error('Gagal membaca file.')); };
      r.readAsDataURL(file);
    });
  }

  function uploadBukti(file, tanggal) {
    if (!DRIVE_URL) {
      return Promise.reject(new Error('DRIVE_URL belum dikonfigurasi. Hubungi pengelola.'));
    }
    return readFileBase64(file).then(function (b64) {
      return fetch(DRIVE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'drive.upload', filename: file.name, mime: file.type,
          dataBase64: b64, tanggal: tanggal, token: state.token
        })
      }).then(function (res) {
        if (!res.ok) throw new Error('Server Drive membalas dengan kode ' + res.status + '.');
        return res.json().catch(function () { return null; });
      }).then(function (data) {
        if (!data || !data.ok) throw new Error((data && data.error) || 'Gagal mengunggah bukti ke Drive.');
        return data.data;
      });
    });
  }

  function setTrxType(type) {
    type = (type === 'keluar') ? 'keluar' : 'masuk';
    var form = $('#trx-form');
    if (form) form.dataset.type = type;
    var bIn = $('#btn-type-masuk');
    var bOut = $('#btn-type-keluar');
    if (bIn) bIn.classList.toggle('active', type === 'masuk');
    if (bOut) bOut.classList.toggle('active', type === 'keluar');
  }

  function syncAmountFields() {
    var form = $('#trx-form');
    var type = (form && form.dataset.type) || 'masuk';
    var jumlahRaw = parseOptionalNumber($('#f-jumlah').value);
    var jumlah = (jumlahRaw === '') ? 0 : jumlahRaw;
    if (type === 'keluar') {
      $('#f-keluar').value = formatInputNumber(jumlah);
      $('#f-masuk').value = '0';
    } else {
      $('#f-masuk').value = formatInputNumber(jumlah);
      $('#f-keluar').value = '0';
    }
  }

  function recalcAmount() {
    var qty = parseOptionalNumber($('#f-qty').value);
    var harga = parseOptionalNumber($('#f-harga').value);
    var jumlahEl = $('#f-jumlah');
    var adaQty = qty !== '';
    var adaHarga = harga !== '';
    if (adaQty && adaHarga) {
      var total = Math.round(n(qty) * n(harga) * 100) / 100;
      jumlahEl.value = formatInputNumber(total);
      jumlahEl._fmtPrev = jumlahEl.value;
      jumlahEl.readOnly = true;
      jumlahEl.setAttribute('aria-readonly', 'true');
    } else {
      jumlahEl.readOnly = false;
      jumlahEl.removeAttribute('aria-readonly');
    }
    syncAmountFields();
  }

  function handleTrxSubmit(e) {
    e.preventDefault();
    hideFormError();
    syncAmountFields();
    var editingId = $('#f-id').value;
    var masukRaw = parseOptionalNumber($('#f-masuk').value);
    var keluarRaw = parseOptionalNumber($('#f-keluar').value);
    var payload = {
      tanggal: $('#f-tanggal').value,
      uraian: $('#f-uraian').value.trim(),
      qty: parseOptionalNumber($('#f-qty').value),
      satuan: $('#f-satuan').value.trim(),
      harga: parseOptionalNumber($('#f-harga').value),
      masuk: masukRaw === '' ? 0 : masukRaw,
      keluar: keluarRaw === '' ? 0 : keluarRaw
    };
    var err = validateTrxClient(payload);
    if (err) { showFormError(err); return; }

    var admCtx = state.adminEditCtx;
    if (!admCtx && isLockedMonth(payload.tanggal)) {
      showFormError('Transaksi bulan sebelumnya terkunci. Hanya transaksi bulan berjalan yang dapat disimpan.');
      return;
    }

    var fileInput = $('#f-bukti');
    var file = (!admCtx && fileInput.files) ? fileInput.files[0] : null;
    if (file) {
      var ferr = validateFile(file);
      if (ferr) { showFormError(ferr); return; }
    }

    var existing = null;
    if (admCtx) {
      existing = (state.adminDetail ? state.adminDetail.trx : []).filter(function (t) { return t.id === editingId; })[0] || null;
    } else {
      existing = editingId ? state.trx.filter(function (t) { return t.id === editingId; })[0] : null;
    }
    var btn = $('#btn-save');
    btn.disabled = true;
    btn.textContent = 'Menyimpan...';

    var chain = file ? uploadBukti(file, payload.tanggal).then(function (up) {
      payload.bukti_file_id = String(up.file_id || '');
    }) : Promise.resolve();

    chain.then(function () {
      if (!('bukti_file_id' in payload)) {
        payload.bukti_file_id = existing ? (existing.bukti_file_id || '') : '';
      }
      if (admCtx) {
        if (!editingId) throw new Error('Aksi tidak didukung.');
        payload.bukti_file_id = existing ? (existing.bukti_file_id || '') : '';
        return api('admin.transactions.update', Object.assign({ id: editingId, user_id: admCtx.user_id }, payload));
      }
      if (editingId) return api('transactions.update', Object.assign({ id: editingId }, payload));
      return api('transactions.create', payload);
    }).then(function (saved) {
      closeModalEl('modal-trx');
      if (admCtx) {
        state.adminEditCtx = null;
        if (state.adminDetail) {
          state.adminDetail.trx = state.adminDetail.trx.map(function (t) { return t.id === editingId ? saved : t; });
          renderAdminDetail();
        }
        toast('Transaksi berhasil diperbarui.', 'success');
        return;
      }
      try {
        var savedType = (saved && n(saved.keluar) > 0 && !(n(saved.masuk) > 0)) ? 'keluar' : 'masuk';
        localStorage.setItem('lk_last_trx_type', savedType);
      } catch (e) { /* abaikan */ }
      if (editingId) {
        state.trx = state.trx.map(function (t) { return t.id === editingId ? saved : t; });
      } else if (saved && saved.id) {
        state.trx = state.trx.concat([saved]);
      } else {
        return loadUserData().then(function () {
          toast(editingId ? 'Transaksi berhasil diperbarui.' : 'Transaksi berhasil disimpan.', 'success');
        });
      }
      applyUserTransactions(state.trx);
      toast(editingId ? 'Transaksi berhasil diperbarui.' : 'Transaksi berhasil disimpan.', 'success');
    }).catch(function (ex) {
      showFormError(ex.message || 'Gagal menyimpan transaksi.');
    }).then(function () {
      btn.disabled = false;
      btn.textContent = 'Simpan';
    });
  }

  function handleDelete(id, btn) {
    var t = state.trx.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    if (!window.confirm('Hapus transaksi "' + t.uraian + '" tanggal ' + fmtDate(t.tanggal) + '? Saldo akan dihitung ulang.')) return;
    busyButton(btn, true, 'Menghapus...');
    api('transactions.delete', { id: id }).then(function () {
      state.trx = state.trx.filter(function (x) { return x.id !== id; });
      applyUserTransactions(state.trx);
      toast('Transaksi dihapus.', 'success');
    }).catch(function (ex) {
      toast(ex.message || 'Gagal menghapus transaksi.', 'error');
    }).then(function () {
      busyButton(btn, false);
    });
  }

  /* =========================================================
   * 11. Panel admin
   * ========================================================= */
  function loadAdminReports() {
    var f = state.adminFilters;
    $('#adm-reports-meta').textContent = 'Memuat data...';
    return api('admin.reports', { q: f.q, from: f.from, to: f.to, jenis: f.jenis }).then(function (reports) {
      state.adminReports = reports || [];
      renderAdminReports();
    }).catch(function (ex) {
      $('#adm-reports-meta').textContent = 'Gagal memuat data.';
      toast(ex.message || 'Gagal memuat laporan pengguna.', 'error');
    });
  }

  function renderAdminReports() {
    var reports = (state.adminReports || []).slice().sort(function (a, b) {
      var ta = String((a && a.terakhir_diperbarui) || '');
      var tb = String((b && b.terakhir_diperbarui) || '');
      if (ta > tb) return -1;
      if (ta < tb) return 1;
      return 0;
    });
    var tbody = $('#adm-table-body');
    var f = state.adminFilters;
    renderFilterWarning('#adm-filter-warning', f);
    var active = [];
    if (f.q) active.push('cari "' + f.q + '"');
    $('#adm-reports-meta').textContent = reports.length + ' pengguna ditemukan' + (active.length ? ' · filter: ' + active.join(', ') : ' · semua data');

    if (!reports.length) {
      tbody.innerHTML = '<tr><td class="empty-cell" colspan="8">Tidak ada pengguna yang cocok dengan filter. Atur ulang filter untuk melihat semua pengguna.</td></tr>';
      return;
    }
    tbody.innerHTML = reports.map(function (r) {
      var periode = r.periode_awal
        ? esc(fmtDate(r.periode_awal)) + ' – ' + esc(fmtDate(r.periode_akhir))
        : '<span class="dash">—</span>';
      return '<tr>' +
        '<td class="cell-user"><strong>' + esc(r.nama) + '</strong>' +
          (r.lokasi ? '<span>' + esc(r.lokasi) + '</span>' : '<span class="dash">—</span>') +
          '<span>' + esc(r.email) + '</span></td>' +
        '<td class="nowrap">' + periode + '</td>' +
        '<td class="num in">' + esc(fmtRp(r.total_masuk)) + '</td>' +
        '<td class="num out">' + esc(fmtRp(r.total_keluar)) + '</td>' +
        '<td class="num saldo">' + esc(fmtSaldoAkhir(r.saldo_akhir)) + '</td>' +
        '<td class="num">' + esc(fmtNum(r.jumlah_transaksi)) + '</td>' +
        '<td class="nowrap">' + esc(fmtDateTime(r.terakhir_diperbarui)) + '</td>' +
        '<td class="center"><button class="btn btn-ghost btn-sm" type="button" data-detail="' + esc(r.user_id) + '">Lihat Detail</button></td>' +
        '</tr>';
    }).join('');
  }

  function readAdminFilters() {
    state.adminFilters = {
      q: $('#adm-q').value.trim(),
      from: '',
      to: '',
      jenis: 'all'
    };
    loadAdminReports();
  }

  function resetAdminFilters() {
    $('#adm-q').value = '';
    readAdminFilters();
  }

  /* ---------- Tab admin & kelola pengguna ---------- */
  function applyAdminTabUi() {
    var tab = state.adminTab;
    var users = tab === 'users', audit = tab === 'audit';
    $('#adm-tab-reports').classList.toggle('active', tab === 'reports');
    $('#adm-tab-users').classList.toggle('active', users);
    $('#adm-tab-audit').classList.toggle('active', audit);
    $('#adm-tab-reports').setAttribute('aria-selected', tab === 'reports' ? 'true' : 'false');
    $('#adm-tab-users').setAttribute('aria-selected', users ? 'true' : 'false');
    $('#adm-tab-audit').setAttribute('aria-selected', audit ? 'true' : 'false');
    $('#admin-list-panel').classList.toggle('hidden', tab !== 'reports');
    $('#admin-users-panel').classList.toggle('hidden', !users);
    $('#admin-audit-panel').classList.toggle('hidden', !audit);
    $('#admin-detail-panel').classList.add('hidden');
  }

  function applyAdminTab(tab) {
    state.adminTab = tab === 'users' ? 'users' : tab === 'audit' ? 'audit' : 'reports';
    state.adminDetail = null;
    state.adminEditCtx = null;
    applyAdminTabUi();
    if (state.adminTab === 'users') return loadAdminUsers();
    if (state.adminTab === 'audit') return loadAdminAudit();
    return loadAdminReports();
  }

  function setAdminTab(tab) {
    tab = tab === 'users' ? 'users' : tab === 'audit' ? 'audit' : 'reports';
    if (nav.ready) { navGo(adminTabPath(tab), []); return; }
    applyAdminTab(tab);
  }

  var AUDIT_LABELS = {
    'login_ok': 'Masuk berhasil',
    'login_fail': 'Gagal masuk',
    'login_inactive': 'Akun nonaktif saat masuk',
    'password_change': 'Ganti kata sandi',
    'upload': 'Unggah bukti',
    'trx_create': 'Tambah transaksi',
    'trx_update': 'Ubah transaksi',
    'trx_delete': 'Hapus transaksi',
    'admin_user_create': 'Buat pengguna',
    'admin_user_update:set_active': 'Ubah status pengguna',
    'admin_user_update:update': 'Ubah data pengguna',
    'admin_user_update:reset_password': 'Atur ulang kata sandi pengguna',
    'admin_user_delete': 'Hapus pengguna',
    'admin_trx_update': 'Ubah transaksi pengguna',
    'admin_trx_delete': 'Hapus transaksi pengguna',
    'admin_trx_restore': 'Pulihkan transaksi pengguna'
  };
  function auditLabel(aksi) {
    aksi = String(aksi || '');
    return AUDIT_LABELS[aksi] || aksi || '-';
  }

  function loadAdminAudit() {
    $('#aud-meta').textContent = 'Memuat data...';
    return api('admin.audit.list', { q: state.auditQ, limit: 200 }).then(function (rows) {
      state.adminAudit = rows || [];
      renderAdminAudit();
    }).catch(function (ex) {
      $('#aud-meta').textContent = 'Gagal memuat data.';
      toast(ex.message || 'Gagal memuat audit log.', 'error');
    });
  }

  function renderAdminAudit() {
    var rows = state.adminAudit;
    var tbody = $('#aud-table-body');
    $('#aud-meta').textContent = rows.length + ' aktivitas terbaru' +
      (state.auditQ ? ' · cari "' + state.auditQ + '"' : '') + ' · maksimal 200 baris terakhir';
    if (!rows.length) {
      tbody.innerHTML = '<tr><td class="empty-cell" colspan="5">' +
        (state.auditQ ? 'Tidak ada aktivitas yang cocok.' : 'Belum ada aktivitas tercatat.') + '</td></tr>';
      return;
    }
    tbody.innerHTML = rows.map(function (r) {
      return '<tr>' +
        '<td class="nowrap">' + esc(fmtDateTime(r.waktu)) + '</td>' +
        '<td>' + (r.aktor_email ? esc(r.aktor_email) : '<span class="dash">—</span>') + '</td>' +
        '<td>' + esc(auditLabel(r.aksi)) + '</td>' +
        '<td class="col-uraian">' + (r.target ? esc(r.target) : '<span class="dash">—</span>') + '</td>' +
        '<td class="col-uraian">' + (r.detail ? esc(r.detail) : '<span class="dash">—</span>') + '</td>' +
        '</tr>';
    }).join('');
  }

  function loadAdminUsers() {
    $('#usr-meta').textContent = 'Memuat data...';
    return api('admin.users.list').then(function (users) {
      state.adminUsers = users || [];
      renderAdminUsers();
    }).catch(function (ex) {
      $('#usr-meta').textContent = 'Gagal memuat data.';
      toast(ex.message || 'Gagal memuat daftar pengguna.', 'error');
    });
  }

  function findAdminUser(id) {
    return state.adminUsers.filter(function (u) { return String(u.id) === String(id); })[0] || null;
  }

  function renderAdminUsers() {
    var q = ($('#usr-q') ? $('#usr-q').value : '').trim().toLowerCase();
    var users = (state.adminUsers || []).filter(function (u) {
      if (!q) return true;
      return String(u.nama || '').toLowerCase().includes(q) ||
        String(u.email || '').toLowerCase().includes(q);
    });
    var tbody = $('#usr-table-body');
    var aktif = users.filter(function (u) { return u.aktif; }).length;
    $('#usr-meta').textContent = users.length + ' pengguna ditemukan' +
      (q ? ' · filter: cari "' + q + '"' : ' · semua data') +
      ' · ' + aktif + ' aktif';
    if (!users.length) {
      tbody.innerHTML = '<tr><td class="empty-cell" colspan="5">' +
        (q ? 'Tidak ada pengguna yang cocok.' : 'Belum ada pengguna.') + '</td></tr>';
      return;
    }
    tbody.innerHTML = users.map(function (u) {
      var isUser = u.role === 'user';
      var isSelf = String(u.id) === String(state.user && state.user.id);
      var peran = u.role === 'admin'
        ? '<button type="button" class="badge badge-admin btn-inline" data-usr-edit="' + esc(u.id) + '">Pengelola</button>'
        : '<button type="button" class="badge badge-user btn-inline" data-usr-edit="' + esc(u.id) + '">Pengguna</button>';
      var status = u.aktif
        ? '<button type="button" class="badge badge-on btn-inline" data-usr-edit="' + esc(u.id) + '">Aktif</button>'
        : '<button type="button" class="badge badge-off btn-inline" data-usr-edit="' + esc(u.id) + '">Nonaktif</button>';
      var items = [];
      if (!isSelf) {
        items.push(menuItem('data-usr-role', u.id, (u.role === 'admin' ? 'Jadikan Pengguna' : 'Jadikan Pengelola'), ''));
        if (isUser) {
          items.push(menuItem('data-usr-reset', u.id, 'Atur Ulang Kata Sandi', ''));
          items.push(menuItem('data-usr-toggle', u.id, (u.aktif ? 'Nonaktifkan' : 'Aktifkan'), ''));
          items.push(menuItem('data-usr-del', u.id, 'Hapus', 'danger'));
        }
      }
      var aksi = isSelf
        ? '<span class="dash">—</span>'
        : menuWrap(items);
      return '<tr>' +
        '<td class="cell-user"><button type="button" class="link-inline" data-usr-edit="' + esc(u.id) + '"><strong>' + esc(u.nama) + '</strong></button>' +
          (u.lokasi ? '<span>' + esc(u.lokasi) + '</span>' : '<span class="dash">—</span>') +
          '<span>' + esc(u.email) + '</span>' +
          (u.harus_ganti_password ? ' <span class="badge badge-warn">Wajib ganti kata sandi</span>' : '') + '</td>' +
        '<td>' + peran + '</td>' +
        '<td>' + status + '</td>' +
        '<td class="nowrap">' + esc(fmtDate(u.dibuat_pada)) + '</td>' +
        '<td class="center">' + aksi + '</td>' +
        '</tr>';
    }).join('');
  }

  function handleToggleUser(id, btn) {
    var u = findAdminUser(id);
    if (!u) return;
    var msg = u.aktif
      ? 'Nonaktifkan pengguna ' + u.nama + ' (' + u.email + ')? Semua sesinya akan keluar dan ia tidak bisa masuk sampai diaktifkan kembali.'
      : 'Aktifkan kembali pengguna ' + u.nama + ' (' + u.email + ')?';
    if (!window.confirm(msg)) return;
    busyButton(btn, true, 'Memproses...');
    api('admin.users.update', { user_id: u.id, aksi: 'set_active', aktif: !u.aktif }).then(function () {
      toast(u.aktif ? 'Pengguna dinonaktifkan.' : 'Pengguna diaktifkan.', 'success');
      return Promise.all([loadAdminUsers(), loadAdminReports()]);
    }).catch(function (ex) {
      toast(ex.message || 'Gagal mengubah status pengguna.', 'error');
    }).then(function () {
      busyButton(btn, false);
    });
  }

  function handleRoleChange(id, btn) {
    var u = findAdminUser(id);
    if (!u || String(u.id) === String(state.user && state.user.id)) return;
    var newRole = u.role === 'admin' ? 'user' : 'admin';
    var msg = newRole === 'admin'
      ? 'Jadikan ' + u.nama + ' (' + u.email + ') sebagai pengelola? Ia akan memiliki akses panel admin.'
      : 'Jadikan ' + u.nama + ' (' + u.email + ') sebagai pengguna biasa? Akses panel adminnya akan hilang.';
    if (!window.confirm(msg)) return;
    busyButton(btn, true, 'Memproses...');
    api('admin.users.update', { user_id: u.id, aksi: 'set_role', role: newRole }).then(function (res) {
      toast(newRole === 'admin' ? 'Pengguna dijadikan pengelola.' : 'Pengelola dijadikan pengguna.', 'success');
      state.adminUsers = state.adminUsers.map(function (x) { return String(x.id) === String(u.id) ? res : x; });
      renderAdminUsers();
      return loadAdminReports();
    }).catch(function (ex) {
      toast(ex.message || 'Gagal mengubah peran pengguna.', 'error');
    }).then(function () {
      busyButton(btn, false);
    });
  }

  function handleDeleteUser(id, btn) {
    var u = findAdminUser(id);
    if (!u) return;
    var msg = 'Hapus pengguna ' + u.nama + ' (' + u.email + ') secara permanen? Semua data transaksi dan unggahan miliknya ikut terhapus. Berkas bukti di Google Drive tidak ikut terhapus.';
    if (!window.confirm(msg)) return;
    busyButton(btn, true, 'Menghapus...');
    api('admin.users.delete', { user_id: u.id }).then(function () {
      toast('Pengguna dihapus.', 'success');
      return Promise.all([loadAdminUsers(), loadAdminReports()]);
    }).catch(function (ex) {
      toast(ex.message || 'Gagal menghapus pengguna.', 'error');
    }).then(function () {
      busyButton(btn, false);
    });
  }

  function openUserModal() {
    $('#user-form').reset();
    hideErr('#user-error');
    openModalEl('modal-user', '#u-nama');
  }

  function handleUserSubmit(e) {
    e.preventDefault();
    hideErr('#user-error');
    var nama = $('#u-nama').value.trim();
    var email = $('#u-email').value.trim().toLowerCase();
    var password = $('#u-password').value;
    if (!nama) { showErr('#user-error', 'Nama wajib diisi.'); return; }
    if (nama.length > 100) { showErr('#user-error', 'Nama maksimal 100 karakter.'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { showErr('#user-error', 'Surel tidak valid.'); return; }
    if (password.length < 8) { showErr('#user-error', 'Kata sandi awal minimal 8 karakter.'); return; }
    if (!password.trim()) { showErr('#user-error', 'Kata sandi awal tidak boleh kosong.'); return; }
    if (password.toLowerCase() === email) { showErr('#user-error', 'Kata sandi tidak boleh sama dengan surel.'); return; }
    var btn = $('#btn-user-save');
    btn.disabled = true; btn.textContent = 'Membuat...';
    api('admin.users.create', { nama: nama, email: email, password: password }).then(function () {
      closeModalEl('modal-user');
      toast('Pengguna berhasil dibuat. Wajib ganti kata sandi saat masuk pertama kali.', 'success');
      return Promise.all([loadAdminUsers(), loadAdminReports()]);
    }).catch(function (ex) {
      showErr('#user-error', ex.message || 'Gagal membuat pengguna.');
    }).then(function () {
      btn.disabled = false; btn.textContent = 'Buat Pengguna';
    });
  }

  function openUserEditModal(id) {
    var u = findAdminUser(id);
    if (!u) return;
    $('#ue-id').value = u.id;
    $('#ue-nama').value = u.nama || '';
    $('#ue-email').value = u.email || '';
    $('#ue-lokasi').value = u.lokasi || '';
    $('#ue-role').value = u.role || 'user';
    $('#ue-status').value = u.aktif ? 'true' : 'false';
    var isAdmin = u.role === 'admin';
    var isSelf = String(u.id) === String(state.user && state.user.id);
    // Akun pengelola: hanya peran yang bisa diubah dari sini
    $('#ue-nama').disabled = isAdmin;
    $('#ue-email').disabled = isAdmin;
    $('#ue-lokasi').disabled = isAdmin;
    $('#ue-status').disabled = isAdmin || isSelf;
    $('#ue-role').disabled = isSelf;
    var hint = $('#ue-hint');
    if (isAdmin) {
      hint.textContent = 'Akun pengelola: hanya peran yang dapat diubah dari menu ini. Nama, surel, lokasi, dan status diubah lewat Ganti Kata Sandi.';
    } else if (isSelf) {
      hint.textContent = 'Anda tidak dapat mengubah peran atau status akun sendiri dari sini.';
    } else {
      hint.textContent = '';
    }
    hideErr('#user-edit-error');
    openModalEl('modal-user-edit', '#ue-nama');
  }

  function handleUserEditSubmit(e) {
    e.preventDefault();
    hideErr('#user-edit-error');
    var id = $('#ue-id').value;
    var u = findAdminUser(id);
    if (!u) return;
    var btn = $('#btn-user-edit-save');
    var isAdmin = u.role === 'admin';
    var isSelf = String(u.id) === String(state.user && state.user.id);
    var payload = { user_id: u.id, aksi: 'update' };
    if (!isAdmin) {
      var nama = $('#ue-nama').value.trim();
      var email = $('#ue-email').value.trim().toLowerCase();
      var lokasi = $('#ue-lokasi').value.trim();
      if (!nama) { showErr('#user-edit-error', 'Nama wajib diisi.'); return; }
      if (nama.length > 100) { showErr('#user-edit-error', 'Nama maksimal 100 karakter.'); return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { showErr('#user-edit-error', 'Surel tidak valid.'); return; }
      payload.nama = nama;
      payload.email = email;
      payload.lokasi = lokasi;
      payload.aktif = $('#ue-status').value === 'true';
    }
    if (!isSelf) {
      payload.role = $('#ue-role').value;
    }
    btn.disabled = true; btn.textContent = 'Menyimpan...';
    api('admin.users.update', payload).then(function (res) {
      closeModalEl('modal-user-edit');
      toast('Data pengguna diperbarui.', 'success');
      state.adminUsers = state.adminUsers.map(function (x) { return String(x.id) === String(u.id) ? res : x; });
      renderAdminUsers();
      return loadAdminReports();
    }).catch(function (ex) {
      showErr('#user-edit-error', ex.message || 'Gagal memperbarui pengguna.');
    }).then(function () {
      btn.disabled = false; btn.textContent = 'Simpan';
    });
  }

  function openResetModal(id) {
    var u = findAdminUser(id);
    if (!u) return;
    state.resetUser = u;
    $('#reset-target').textContent = 'Atur ulang kata sandi untuk ' + u.nama + ' (' + u.email + ').';
    $('#reset-form').reset();
    hideErr('#reset-error');
    openModalEl('modal-reset', '#r-password');
  }

  function handleResetSubmit(e) {
    e.preventDefault();
    hideErr('#reset-error');
    var u = state.resetUser;
    if (!u) { showErr('#reset-error', 'Pengguna tidak ditemukan.'); return; }
    var password = $('#r-password').value;
    if (password.length < 8) { showErr('#reset-error', 'Kata sandi baru minimal 8 karakter.'); return; }
    if (!password.trim()) { showErr('#reset-error', 'Kata sandi baru tidak boleh kosong.'); return; }
    if (password.toLowerCase() === String(u.email || '').toLowerCase()) { showErr('#reset-error', 'Kata sandi tidak boleh sama dengan surel.'); return; }
    var btn = $('#btn-reset-save');
    btn.disabled = true; btn.textContent = 'Menyimpan...';
    api('admin.users.update', { user_id: u.id, aksi: 'reset_password', password: password }).then(function () {
      closeModalEl('modal-reset');
      toast('Kata sandi pengguna berhasil diatur ulang. Ia wajib mengganti kata sandi saat masuk berikutnya.', 'success');
      return loadAdminUsers();
    }).catch(function (ex) {
      showErr('#reset-error', ex.message || 'Gagal mengatur ulang kata sandi.');
    }).then(function () {
      btn.disabled = false; btn.textContent = 'Atur Ulang Kata Sandi';
    });
  }

  function openPasswordModal() {
    var must = !!(state.user && state.user.harus_ganti_password);
    state.passwordForced = must;
    $('#password-title').textContent = must ? 'Wajib Ganti Kata Sandi' : 'Ganti Kata Sandi';
    $('#password-hint').textContent = must
      ? 'Anda memakai kata sandi bawaan atau hasil atur ulang pengelola. Demi keamanan, ganti kata sandi dulu sebelum melanjutkan. Minimal 8 karakter dan berbeda dari kata sandi lama.'
      : 'Minimal 8 karakter dan berbeda dari kata sandi lama.';
    $('#password-form').reset();
    hideErr('#password-error');
    $('#btn-password-logout').classList.toggle('hidden', !must);
    $('#btn-password-cancel').classList.toggle('hidden', must);
    $('#password-close').classList.toggle('hidden', must);
    openModalEl('modal-password', '#p-old');
  }

  function handlePasswordSubmit(e) {
    e.preventDefault();
    hideErr('#password-error');
    var oldP = $('#p-old').value;
    var newP = $('#p-new').value;
    var email = String((state.user && state.user.email) || '').toLowerCase();
    if (!oldP || !newP) { showErr('#password-error', 'Kata sandi lama dan baru wajib diisi.'); return; }
    if (newP.length < 8) { showErr('#password-error', 'Kata sandi baru minimal 8 karakter.'); return; }
    if (!newP.trim()) { showErr('#password-error', 'Kata sandi baru tidak boleh kosong.'); return; }
    if (email && newP.toLowerCase() === email) { showErr('#password-error', 'Kata sandi tidak boleh sama dengan surel.'); return; }
    if (newP === oldP) { showErr('#password-error', 'Kata sandi baru harus berbeda dari kata sandi lama.'); return; }
    var btn = $('#btn-password-save');
    btn.disabled = true; btn.textContent = 'Menyimpan...';
    api('auth.changePassword', { old_password: oldP, new_password: newP }).then(function (res) {
      state.token = res.token;
      tokenStoreSet(res.token);
      state.user = res.user;
      state.passwordForced = false;
      $('#password-form').reset();
      closeModalEl('modal-password');
      toast('Kata sandi berhasil diganti.', 'success');
    }).catch(function (ex) {
      showErr('#password-error', ex.message || 'Gagal mengganti kata sandi.');
    }).then(function () {
      btn.disabled = false; btn.textContent = 'Simpan Kata Sandi';
    });
  }

  function maybeForcePassword() {
    if (state.user && state.user.harus_ganti_password) {
      openPasswordModal(true);
      return true;
    }
    return false;
  }

  function openAdminDetail(userId, opts) {
    if (!(opts && opts.fromRoute)) {
      if (nav.ready) {
        var tab = state.adminTab === 'users' ? 'users' : 'reports';
        navGo(adminTabPath(tab) + '/' + encodeURIComponent(userId), []);
        return;
      }
    }
    var tabAtCall = state.adminTab;
    var expectPath = adminTabPath(tabAtCall) + '/' + encodeURIComponent(userId);
    api('admin.transactions', { user_id: userId }).then(function (res) {
      if (nav.ready && nav.current.path !== expectPath) return;
      state.adminDetail = { user: res.user, trx: res.transactions || [], filters: defaultFilters(), showDeleted: false };
      state.detailPage = 1;
      if ($('#d-show-deleted')) $('#d-show-deleted').checked = false;
      $('#detail-title').textContent = res.user.nama;
      $('#detail-sub').textContent = res.user.email;
      $('#d-from').value = '';
      $('#d-to').value = '';
      $('#d-jenis').value = 'all';
      $('#d-q').value = '';
      $('#d-sort').value = 'desc';
      $('#admin-list-panel').classList.add('hidden');
      $('#admin-users-panel').classList.add('hidden');
      $('#admin-detail-panel').classList.remove('hidden');
      renderAdminDetail();
      window.scrollTo(0, 0);
    }).catch(function (ex) {
      toast(ex.message || 'Gagal memuat detail pengguna.', 'error');
      if (nav.ready && nav.current.path === expectPath) navReplace(adminTabPath(tabAtCall), []);
    });
  }

  function refreshAdminDetail() {
    var d = state.adminDetail;
    if (!d) return Promise.resolve();
    return api('admin.transactions', { user_id: d.user.id }).then(function (res) {
      if (!state.adminDetail) return;
      state.adminDetail.user = res.user;
      state.adminDetail.trx = res.transactions || [];
      renderAdminDetail();
    });
  }

  function handleAdminDelete(id, btn) {
    var d = state.adminDetail;
    if (!d) return;
    var t = d.trx.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    if (!window.confirm('Hapus transaksi "' + t.uraian + '" tanggal ' + fmtDate(t.tanggal) + ' milik ' + d.user.nama + '? Transaksi dapat dipulihkan kembali.')) return;
    busyButton(btn, true, 'Menghapus...');
    api('admin.transactions.delete', { user_id: d.user.id, id: id }).then(function () {
      return refreshAdminDetail().then(function () {
        toast('Transaksi dihapus. Dapat dipulihkan dari daftar transaksi terhapus.', 'success');
      });
    }).catch(function (ex) {
      toast(ex.message || 'Gagal menghapus transaksi.', 'error');
    }).then(function () {
      busyButton(btn, false);
    });
  }

  function handleAdminRestore(id, btn) {
    var d = state.adminDetail;
    if (!d) return;
    busyButton(btn, true, 'Memulihkan...');
    api('admin.transactions.restore', { user_id: d.user.id, id: id }).then(function () {
      return refreshAdminDetail().then(function () {
        toast('Transaksi dipulihkan.', 'success');
      });
    }).catch(function (ex) {
      toast(ex.message || 'Gagal memulihkan transaksi.', 'error');
    }).then(function () {
      busyButton(btn, false);
    });
  }

  function closeAdminDetail(opts) {
    if (!(opts && opts.fromRoute) && nav.ready) {
      // Ganti entri riwayat detail dengan daftar; jangan history.back() agar
      // tidak keluar dari aplikasi di iframe/WebView tablet.
      navReplace(adminTabPath(state.adminTab), []);
      return;
    }
    state.adminDetail = null;
    state.adminEditCtx = null;
    $('#admin-detail-panel').classList.add('hidden');
    if (state.adminTab === 'users') {
      $('#admin-list-panel').classList.add('hidden');
      $('#admin-users-panel').classList.remove('hidden');
      loadAdminUsers();
    } else {
      $('#admin-users-panel').classList.add('hidden');
      $('#admin-list-panel').classList.remove('hidden');
      loadAdminReports();
    }
    window.scrollTo(0, 0);
  }

  var DETAIL_PAGER = { info: 'd-page-info', prev: 'd-page-prev', next: 'd-page-next', size: 'd-page-size' };

  function renderAdminDetail() {
    var d = state.adminDetail;
    if (!d) return;
    var activeTrx = d.trx.filter(function (t) { return !isDeletedTrx(t); });
    var balances = computeBalances(activeTrx);
    var source = d.showDeleted ? d.trx : activeTrx;
    var ef = effectiveFilters(d.filters);
    var rows = applyFilters(source, ef);
    var activeRows = rows.filter(function (t) { return !isDeletedTrx(t); });
    var sum = summarize(activeRows, balances, activeTrx);
    $('#d-sum-masuk').textContent = fmtRp(sum.masuk);
    $('#d-sum-keluar').textContent = fmtRp(sum.keluar);
    $('#d-sum-saldo').textContent = fmtSaldoAkhir(sum.saldoAkhir);
    $('#d-sum-count').textContent = activeRows.length + ' transaksi · ' + periodLabel(ef) +
      (d.showDeleted ? ' · ' + (rows.length - activeRows.length) + ' terhapus' : '');
    $('#d-sum-current').textContent = 'Saldo terkini (semua data): ' + fmtRp(sum.saldoTerkini);
    $('#detail-sub').textContent = d.user.email;
    renderFilterWarning('#d-filter-warning', d.filters);
    var pg = computePage(rows, state.detailPage, state.detailPageSize);
    state.detailPage = pg.page;
    renderRows($('#detail-table-body'), pg.slice, balances, {
      actions: true, mode: 'admin', hasFilter: hasFilter(ef), startIndex: pg.start
    });
    renderCards($('#detail-cards'), pg.slice, balances, {
      actions: true, mode: 'admin', hasFilter: hasFilter(ef), startIndex: pg.start
    });
    updatePager(DETAIL_PAGER, pg);
  }

  function readDetailFilters() {
    var d = state.adminDetail;
    if (!d) return;
    d.filters = {
      from: $('#d-from').value,
      to: $('#d-to').value,
      jenis: $('#d-jenis').value,
      q: $('#d-q').value.trim(),
      sort: $('#d-sort').value
    };
    state.detailPage = 1;
    renderAdminDetail();
  }

  function resetDetailFilters() {
    var d = state.adminDetail;
    if (!d) return;
    d.filters = defaultFilters();
    var f = d.filters;
    $('#d-from').value = f.from || '';
    $('#d-to').value = f.to || '';
    $('#d-jenis').value = f.jenis || 'all';
    $('#d-q').value = f.q || '';
    $('#d-sort').value = f.sort || 'asc';
    state.detailPage = 1;
    renderAdminDetail();
  }

  function currentDetailExport() {
    var d = state.adminDetail;
    var activeTrx = d.trx.filter(function (t) { return !isDeletedTrx(t); });
    var balances = computeBalances(activeTrx);
    var ef = effectiveFilters(d.filters);
    var rows = applyFilters(activeTrx, ef);
    return {
      rows: rows,
      balances: balances,
      sum: summarize(rows, balances, activeTrx),
      meta: { nama: d.user.nama, period: periodLabel(ef), lokasi: d.user.lokasi || '' }
    };
  }

  function currentExportData() {
    if (state.exportSource === 'detail' && state.adminDetail) return currentDetailExport();
    return currentUserExport();
  }


  /* =========================================================
   * 12. Login, logout, boot
   * ========================================================= */
  function handleLogin(e) {
    e.preventDefault();
    var email = $('#login-email').value.trim().toLowerCase();
    var password = $('#login-password').value;
    var errEl = $('#login-error');
    errEl.classList.add('hidden');
    if (!email || !password) {
      errEl.textContent = !email ? 'Surel wajib diisi.' : 'Kata sandi wajib diisi.';
      errEl.classList.remove('hidden');
      (!email ? $('#login-email') : $('#login-password')).focus();
      return;
    }
    var btn = $('#login-btn');
    btn.disabled = true;
    btn.classList.add('is-loading');
    btn.textContent = 'Memproses...';
    api('login', { email: email, password: password }).then(function (res) {
      state.token = res.token;
      tokenStoreSet(res.token);
      state.user = res.user;
      $('#login-password').value = '';
      hideToast();
      return navEnterFromAuth(res.transactions);
    }).catch(function (ex) {
      errEl.textContent = ex.message || 'Gagal masuk.';
      errEl.classList.remove('hidden');
    }).then(function () {
      btn.disabled = false;
      btn.classList.remove('is-loading');
      btn.textContent = 'Masuk';
    });
  }

  function handleLogout() {
    var done = function () {
      clearSession();
      if (nav.ready) navReplace('/login', []);
      else showView('login');
      toast('Anda sudah keluar.', 'success');
    };
    if (!state.token) { done(); return; }
    api('logout').then(done).catch(done);
  }

  function enterApp(initialTrx, opts) {
    opts = opts || {};
    var u = state.user;
    if (!u) { showView('login'); return Promise.resolve(); }
    startPolling();
    var p = opts.routePath ? parseRoutePath(opts.routePath) : null;
    if (u.role === 'admin') {
      $('#admin-name').textContent = u.nama;
      $('#admin-avatar').textContent = initials(u.nama);
      state.adminTab = (p && p.name === 'admin') ? p.tab : 'reports';
      state.adminDetail = null;
      state.adminEditCtx = null;
      applyAdminTabUi();
      showView('admin');
      maybeForcePassword();
      if (p && p.name === 'admin' && p.detailId) {
        $('#admin-list-panel').classList.add('hidden');
        $('#admin-users-panel').classList.add('hidden');
        openAdminDetail(p.detailId, { fromRoute: true });
        return Promise.resolve();
      }
      if (state.adminTab === 'users') return loadAdminUsers();
      if (state.adminTab === 'audit') return loadAdminAudit();
      return loadAdminReports();
    }
    $('#user-name').textContent = u.nama;
    $('#user-avatar').textContent = initials(u.nama);
    showView('app');
    maybeForcePassword();
    if (Array.isArray(initialTrx)) {
      applyUserTransactions(initialTrx);
      return Promise.resolve();
    }
    return loadUserData().catch(function (ex) {
      toast(ex.message || 'Gagal memuat data.', 'error');
    });
  }

  /* =========================================================
   * Polling real-time (latar belakang)
   * ========================================================= */
  var pollTimer = null;
  var pollInFlight = false;
  var POLL_MS = 20000;

  function isAnyModalOpen() {
    return (modalStack && modalStack.length > 0) ||
      (document.body && document.body.classList.contains('modal-open'));
  }

  function isAdminDetailOpen() {
    var el = $('#admin-detail-panel');
    return !!el && !el.classList.contains('hidden');
  }

  function isUserTyping() {
    var ae = document.activeElement;
    if (!ae) return false;
    var tag = String(ae.tagName || '').toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select';
  }

  function refreshCurrentData() {
    if (!state.token || !state.user) return;
    if (document.hidden) return;
    if (isAnyModalOpen()) return;
    if (isUserTyping()) return;
    if (pollInFlight) return;
    pollInFlight = true;
    var p;
    try {
      if (state.user.role === 'admin') {
        if (isAdminDetailOpen()) p = refreshAdminDetail();
        else if (state.adminTab === 'users') p = loadAdminUsers();
        else if (state.adminTab === 'audit') p = loadAdminAudit();
        else p = loadAdminReports();
      } else {
        p = loadUserData();
      }
    } catch (e) { pollInFlight = false; return; }
    Promise.resolve(p).then(function () { pollInFlight = false; }, function () { pollInFlight = false; });
  }

  function startPolling() {
    stopPolling();
    pollTimer = setInterval(refreshCurrentData, POLL_MS);
  }

  function stopPolling() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    pollInFlight = false;
  }

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && state.token && state.user) {
      refreshCurrentData();
    }
  });

  function boot() {
    bindEvents();
    // Cek tautan pengaturan ulang kata sandi di URL
    try {
      var params = new URLSearchParams(window.location.search || '');
      var resetTok = params.get('reset');
      if (resetTok) {
        state.resetToken = resetTok;
        nav.ready = true;
        navEnterLogin('modal-reset-password');
        return;
      }
    } catch (e) { /* abaikan */ }
    var t = tokenStoreGet();
    if (!t) {
      state.token = '';
      nav.ready = true;
      navEnterLogin('');
      return;
    }
    state.token = t;
    // Tampilkan tampilan app segera agar tidak flash ke halaman login saat muat ulang.
    try { showView('app'); } catch (e) { /* abaikan */ }
    api('me').then(function (res) {
      state.user = res && res.user ? res.user : res;
      var route = parseRouteHash() || { path: homePath(), modals: [] };
      var norm = normalizeRoute(route);
      nav.ready = true;
      try {
        var p = navBootEnterApp(res && res.transactions, norm.path);
        if (p && p.catch) p.catch(function () { /* abaikan */ });
      } catch (e) { /* abaikan */ }
    }, function (ex) {
      nav.ready = true;
      if (ex && ex.code === 'AUTH') {
        clearSession();
        navEnterLogin('');
        return;
      }
      // Gangguan jaringan/server tidak boleh memindahkan pengguna ke halaman login.
      // Tetap di halaman yang sedang dibuka; polling berkala akan mencoba lagi.
      var route = parseRouteHash() || { path: nav.current.path || '/app', modals: [] };
      nav.current = { path: route.path || nav.current.path || '/app', modals: (route.modals || []).slice() };
      toast(ex && ex.message ? ex.message : 'Gagal memuat data dari server.', 'error');
    });
  }

  /* =========================================================
   * 13. Event binding
   * ========================================================= */
  function bindEvents() {
    window.addEventListener('popstate', function () { onLocationEvent('pop'); });
    window.addEventListener('hashchange', function () { onLocationEvent('hash'); });
    // Tautan login: delegasi di level dokumen agar selalu aktif meski elemen dibuat ulang.
    document.addEventListener('click', function (e) {
      var link = e.target && e.target.closest ? e.target.closest('#register-link, #forgot-link') : null;
      if (!link) return;
      e.preventDefault();
      if (link.id === 'register-link') {
        ['#reg-nama', '#reg-email', '#reg-password'].forEach(function (sel) {
          var el = $(sel); if (el) el.value = '';
        });
        var regErr = $('#register-error');
        if (regErr) { regErr.classList.add('hidden'); regErr.textContent = ''; }
        openModalEl('modal-register', '#reg-nama');
      } else {
        var emailEl = $('#forgot-email');
        var loginEmail = $('#login-email');
        if (emailEl && loginEmail) emailEl.value = loginEmail.value.trim();
        var errEl = $('#forgot-error'); if (errEl) { errEl.classList.add('hidden'); errEl.textContent = ''; }
        var succEl = $('#forgot-success'); if (succEl) { succEl.classList.add('hidden'); succEl.textContent = ''; }
        openModalEl('modal-forgot', '#forgot-email');
      }
    });
    // Kolom isian dengan teks petunjuk: klik/fokus otomatis mengosongkan nilai yang sama dengan petunjuk.
    function clearHintOnFocus(e) {
      var el = e.target;
      if (!el || el.tagName !== 'INPUT' || !el.placeholder) return;
      if (String(el.value || '') === String(el.placeholder || '')) {
        el.value = '';
        try { el.dispatchEvent(new Event('input', { bubbles: true })); } catch (err) { /* abaikan */ }
      }
    }
    document.addEventListener('focusin', clearHintOnFocus);
    document.addEventListener('click', clearHintOnFocus);
    // Toggle tampil/sembunyi kata sandi pada semua kolom sandi (modal)
    document.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('.pw-toggle') : null;
      if (!btn) return;
      var targetId = btn.getAttribute('data-target');
      var input = targetId ? document.getElementById(targetId) : null;
      if (!input) return;
      var show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      var icon = btn.querySelector('.material-symbols-outlined');
      if (icon) icon.textContent = show ? 'visibility_off' : 'visibility';
      btn.setAttribute('aria-label', show ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi');
      btn.setAttribute('aria-pressed', show ? 'true' : 'false');
    });
    $('#login-form').addEventListener('submit', handleLogin);
    ['#login-email', '#login-password'].forEach(function (sel) {
      var input = $(sel);
      if (!input) return;
      input.addEventListener('input', function () {
        var errEl = $('#login-error');
        if (errEl && !errEl.classList.contains('hidden')) {
          errEl.classList.add('hidden');
          errEl.textContent = '';
        }
      });
    });
    $$('.js-logout').forEach(function (btn) { btn.addEventListener('click', handleLogout); });

    // Daftar akun baru
    var registerForm = $('#register-form');
    if (registerForm) {
      registerForm.addEventListener('input', function () {
        var regErr = $('#register-error');
        if (regErr && !regErr.classList.contains('hidden')) { regErr.classList.add('hidden'); regErr.textContent = ''; }
      });
      registerForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var nama = ($('#reg-nama').value || '').trim();
        var email = ($('#reg-email').value || '').trim().toLowerCase();
        var pass = $('#reg-password').value;
        var errEl = $('#register-error');
        function showRegErr(msg, focusSel) {
          errEl.textContent = msg; errEl.classList.remove('hidden');
          var f = focusSel ? $(focusSel) : null; if (f) f.focus();
        }
        errEl.classList.add('hidden'); errEl.textContent = '';
        if (!nama) { showRegErr('Nama wajib diisi.', '#reg-nama'); return; }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { showRegErr('Surel tidak valid.', '#reg-email'); return; }
        if (pass.length < 8) { showRegErr('Kata sandi minimal 8 karakter.', '#reg-password'); return; }
        var btn = $('#register-btn');
        btn.disabled = true; btn.textContent = 'Mendaftar...';
        api('register', { nama: nama, email: email, password: pass }).then(function (res) {
          state.token = res.token;
          tokenStoreSet(res.token);
          state.user = res.user;
          $('#reg-password').value = '';
          closeModalEl('modal-register', { fromRoute: true });
          hideToast();
          toast('Akun berhasil dibuat. Selamat datang, ' + ((res.user && res.user.nama) || nama) + '!', 'success');
          return navEnterFromAuth(res.transactions);
        }).catch(function (ex) {
          errEl.textContent = ex.message || 'Gagal membuat akun.';
          errEl.classList.remove('hidden');
        }).then(function () {
          btn.disabled = false; btn.textContent = 'Daftar';
        });
      });
    }

    // Lupa kata sandi
    var forgotForm = $('#forgot-form');
    if (forgotForm) {
      forgotForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var email = ($('#forgot-email').value || '').trim().toLowerCase();
        var errEl = $('#forgot-error');
        var succEl = $('#forgot-success');
        var btn = $('#forgot-btn');
        if (errEl) { errEl.classList.add('hidden'); errEl.textContent = ''; }
        if (succEl) { succEl.classList.add('hidden'); succEl.textContent = ''; }
        if (!email) {
          if (errEl) { errEl.textContent = 'Surel wajib diisi.'; errEl.classList.remove('hidden'); }
          return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          if (errEl) { errEl.textContent = 'Format surel tidak valid.'; errEl.classList.remove('hidden'); }
          return;
        }
        if (btn) { btn.disabled = true; btn.textContent = 'Mengirim...'; }
        state.resetEmail = email;
        closeModalEl('modal-forgot', { replaceWith: 'modal-reset-password' });
        var rpErr = $('#reset-password-error'); if (rpErr) { rpErr.classList.add('hidden'); rpErr.textContent = ''; }
        var rpNew = $('#rp-new'); if (rpNew) rpNew.value = '';
        openModalEl('modal-reset-password', '#rp-new');
        if (btn) { btn.disabled = false; btn.textContent = 'Lanjut'; }
      });
    }

    // Atur ulang kata sandi (dari tautan email)
    var resetForm = $('#reset-password-form');
    if (resetForm) {
      resetForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var newP = $('#rp-new').value;
        var errEl = $('#reset-password-error');
        if (errEl) { errEl.classList.add('hidden'); errEl.textContent = ''; }
        if (!newP || newP.length < 8) {
          if (errEl) { errEl.textContent = 'Kata sandi baru minimal 8 karakter.'; errEl.classList.remove('hidden'); }
          return;
        }
        var btn = $('#rp-btn');
        if (btn) { btn.disabled = true; btn.textContent = 'Menyimpan...'; }
        var resetReq = state.resetToken
          ? api('auth.resetPassword', { token: state.resetToken, new_password: newP })
          : api('auth.resetPasswordDirect', { email: state.resetEmail, new_password: newP });
        resetReq.then(function (res) {
          state.token = ''; state.user = null; tokenStoreSet('');
          state.resetEmail = ''; state.resetToken = '';
          var lp = $('#login-password'); if (lp) lp.value = '';
          var le = $('#login-error'); if (le) { le.classList.add('hidden'); le.textContent = ''; }
          toast('Kata sandi berhasil diatur ulang. Silakan masuk.', 'success');
          if (nav.ready) navReplace('/login', [], { dropSearch: true });
          else showView('login');
        }).catch(function (ex) {
          if (errEl) { errEl.textContent = ex.message || 'Gagal mengatur ulang kata sandi.'; errEl.classList.remove('hidden'); }
        }).then(function () {
          if (btn) { btn.disabled = false; btn.textContent = 'Simpan Kata Sandi'; }
        });
      });
    }


    // Menu profil (klik nama/avatar): Ganti Password & Keluar
    function closeProfileMenus() {
      $$('.profile-menu').forEach(function (m) { m.classList.add('hidden'); });
      $$('.profile-btn').forEach(function (b) { b.setAttribute('aria-expanded', 'false'); });
    }
    function bindProfileMenu(btnId, menuId, passId) {
      var btn = $('#' + btnId), menu = $('#' + menuId);
      if (!btn || !menu) return;
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        var willOpen = menu.classList.contains('hidden');
        closeProfileMenus();
        if (willOpen) {
          menu.classList.remove('hidden');
          btn.setAttribute('aria-expanded', 'true');
        }
      });
      $('#' + passId).addEventListener('click', function () {
        closeProfileMenus();
        openPasswordModal();
      });
      menu.addEventListener('click', function (e) { e.stopPropagation(); });
    }
    bindProfileMenu('user-profile-btn', 'user-profile-menu', 'user-menu-password');
    bindProfileMenu('admin-profile-btn', 'admin-profile-menu', 'admin-menu-password');
    document.addEventListener('click', closeProfileMenus);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeProfileMenus(); });

    // Pengguna
    $('#btn-add').addEventListener('click', function () { openModal(null); });
    if ($('#btn-bukti')) {
      $('#btn-bukti').addEventListener('click', function () { openModalEl('modal-bukti', '#btn-bukti-file'); });
      $('#btn-bukti-file').addEventListener('click', function () {
        var inp = $('#f-bukti');
        if (inp) { inp.removeAttribute('capture'); inp.click(); }
        closeModalEl('modal-bukti');
      });
      $('#btn-bukti-camera').addEventListener('click', function () {
        var inp = $('#f-bukti');
        if (inp) { inp.setAttribute('capture', 'environment'); inp.click(); }
        closeModalEl('modal-bukti');
      });
      $('#f-bukti').addEventListener('change', function () {
        var f = this.files && this.files[0];
        var nameEl = $('#f-bukti-name');
        if (nameEl) nameEl.textContent = f ? f.name : 'Belum ada file dipilih';
      });
    }
    $('#btn-export').addEventListener('click', function () { state.exportSource = 'user'; openModalEl('modal-export', '#btn-export-pdf-choice'); });
    if ($('#btn-export-pdf-choice')) {
      $('#btn-export-pdf-choice').addEventListener('click', function () {
        closeModalEl('modal-export', { replaceWith: 'modal-pdf-preview' });
        runExport(previewPdf, currentExportData);
      });
    }
    if ($('#btn-export-excel-choice')) {
      $('#btn-export-excel-choice').addEventListener('click', function () {
        closeModalEl('modal-export');
        runExport(exportExcel, currentExportData);
      });
    }
    ['flt-from', 'flt-to', 'flt-jenis', 'flt-sort'].forEach(function (id) {
      $('#' + id).addEventListener('change', readUserFilters);
    });
    $('#flt-q').addEventListener('input', readUserFilters);
    $('#btn-reset-filter').addEventListener('click', resetUserFilters);
    $('#page-prev').addEventListener('click', function () { state.userPage = Math.max(1, state.userPage - 1); renderUser(); });
    $('#page-next').addEventListener('click', function () { state.userPage = state.userPage + 1; renderUser(); });
    $('#page-size').addEventListener('change', function () {
      state.userPageSize = Number($('#page-size').value) || 10;
      state.userPage = 1;
      renderUser();
    });
    $('#trx-table-body').addEventListener('click', function (e) {
      var ed = e.target.closest('[data-edit]');
      if (ed) {
        var t = state.trx.filter(function (x) { return x.id === ed.getAttribute('data-edit'); })[0];
        if (t) { state.adminEditCtx = null; openModal(t); }
        return;
      }
      var del = e.target.closest('[data-del]');
      if (del) handleDelete(del.getAttribute('data-del'), del);
    });

    // Menu aksi per baris (⋯): buka/tutup dropdown
    document.addEventListener('click', function (e) {
      var toggle = e.target && e.target.closest ? e.target.closest('[data-menu-toggle]') : null;
      if (toggle) {
        e.stopPropagation();
        var wrap = toggle.parentElement;
        var list = wrap ? wrap.querySelector('.row-menu-list') : null;
        if (!list) return;
        var willOpen = list.classList.contains('hidden');
        document.querySelectorAll('.row-menu-list').forEach(function (l) { l.classList.add('hidden'); });
        document.querySelectorAll('[data-menu-toggle]').forEach(function (b) { b.setAttribute('aria-expanded', 'false'); });
        if (willOpen) { list.classList.remove('hidden'); toggle.setAttribute('aria-expanded', 'true'); }
        return;
      }
      if (e.target && e.target.closest && e.target.closest('.row-menu-item')) {
        document.querySelectorAll('.row-menu-list').forEach(function (l) { l.classList.add('hidden'); });
        document.querySelectorAll('[data-menu-toggle]').forEach(function (b) { b.setAttribute('aria-expanded', 'false'); });
        return;
      }
      if (!(e.target && e.target.closest && e.target.closest('.row-menu'))) {
        document.querySelectorAll('.row-menu-list').forEach(function (l) { l.classList.add('hidden'); });
        document.querySelectorAll('[data-menu-toggle]').forEach(function (b) { b.setAttribute('aria-expanded', 'false'); });
      }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        document.querySelectorAll('.row-menu-list').forEach(function (l) { l.classList.add('hidden'); });
        document.querySelectorAll('[data-menu-toggle]').forEach(function (b) { b.setAttribute('aria-expanded', 'false'); });
      }
    });

    // Klik ganda pada baris tabel transaksi -> Edit
    function dblEdit(tbody, attr, ctxSetter) {
      if (!tbody) return;
      tbody.addEventListener('dblclick', function (e) {
        if (e.target && e.target.closest && e.target.closest('.row-menu')) return;
        var tr = e.target && e.target.closest ? e.target.closest('tr') : null;
        if (!tr) return;
        var btn = tr.querySelector('[' + attr + ']');
        if (!btn) return;
        var t = null;
        if (attr === 'data-edit') t = state.trx.filter(function (x) { return x.id === btn.getAttribute(attr); })[0];
        else t = (state.adminDetail ? state.adminDetail.trx : []).filter(function (x) { return x.id === btn.getAttribute(attr); })[0];
        if (!t) return;
        if (ctxSetter) state.adminEditCtx = { user_id: state.adminDetail.user.id };
        else state.adminEditCtx = null;
        openModal(t);
      });
    }
    dblEdit($('#trx-table-body'), 'data-edit', false);
    dblEdit($('#detail-table-body'), 'data-adm-edit', true);

    // Klik ganda pada kartu (mobile)
    function cardDbl(container, attr, ctxSetter) {
      if (!container) return;
      container.addEventListener('dblclick', function (e) {
        if (e.target && e.target.closest && e.target.closest('.row-menu')) return;
        var card = e.target && e.target.closest ? e.target.closest('.trx-card') : null;
        if (!card) return;
        var btn = card.querySelector('[' + attr + ']');
        if (!btn) return;
        var t = null;
        if (attr === 'data-edit') t = state.trx.filter(function (x) { return x.id === btn.getAttribute(attr); })[0];
        else t = (state.adminDetail ? state.adminDetail.trx : []).filter(function (x) { return x.id === btn.getAttribute(attr); })[0];
        if (!t) return;
        if (ctxSetter) state.adminEditCtx = { user_id: state.adminDetail.user.id };
        else state.adminEditCtx = null;
        openModal(t);
      });
    }
    cardDbl($('#trx-cards'), 'data-edit', false);
    cardDbl($('#detail-cards'), 'data-adm-edit', true);

    // Delegasi klik untuk kartu (mobile) agar menu aksi tetap berfungsi
    function wireCardClicks(container, mode) {
      if (!container) return;
      container.addEventListener('click', function (e) {
        var ed = e.target.closest('[data-edit]');
        if (ed) { var t = state.trx.filter(function (x) { return x.id === ed.getAttribute('data-edit'); })[0]; if (t) { state.adminEditCtx = null; openModal(t); } return; }
        var del = e.target.closest('[data-del]');
        if (del) { handleDelete(del.getAttribute('data-del'), del); return; }
        var aed = e.target.closest('[data-adm-edit]');
        if (aed) { var d = state.adminDetail; if (!d) return; var t2 = d.trx.filter(function (x) { return x.id === aed.getAttribute('data-adm-edit'); })[0]; if (t2) { state.adminEditCtx = { user_id: d.user.id }; openModal(t2); } return; }
        var adel = e.target.closest('[data-adm-del]');
        if (adel) { handleAdminDelete(adel.getAttribute('data-adm-del'), adel); return; }
        var arest = e.target.closest('[data-adm-restore]');
        if (arest) { handleAdminRestore(arest.getAttribute('data-adm-restore'), arest); return; }
      });
    }
    wireCardClicks($('#trx-cards'), 'user');
    wireCardClicks($('#detail-cards'), 'admin');

    // Klik kanan pada baris/kartu -> buka menu aksi (pengganti menu konteks browser)
    function openRowMenu(row) {
      var btn = row ? row.querySelector('[data-menu-toggle]') : null;
      if (!btn) return;
      btn.click();
    }
    function wireContextMenu(container) {
      if (!container) return;
      container.addEventListener('contextmenu', function (e) {
        var row = e.target && e.target.closest ? (e.target.closest('tr') || e.target.closest('.trx-card')) : null;
        if (!row) return;
        e.preventDefault();
        openRowMenu(row);
      });
    }
    wireContextMenu($('#trx-table-body'));
    wireContextMenu($('#detail-table-body'));
    wireContextMenu($('#trx-cards'));
    wireContextMenu($('#detail-cards'));

    // Pintasan keyboard saat baris/kartu fokus
    function findTrxFromRow(row) {
      if (!row) return null;
      var btn = row.querySelector('[data-edit]') || row.querySelector('[data-adm-edit]');
      if (!btn) return null;
      var id = btn.getAttribute('data-edit') || btn.getAttribute('data-adm-edit');
      var isAdmin = !!btn.getAttribute('data-adm-edit');
      var list = isAdmin ? (state.adminDetail ? state.adminDetail.trx : []) : state.trx;
      return { trx: list.filter(function (x) { return x.id === id; })[0], isAdmin: isAdmin };
    }
    function wireKeydown(container, isAdmin) {
      if (!container) return;
      container.addEventListener('keydown', function (e) {
        var row = e.target && (e.target.tagName === 'TR' || (e.target.classList && e.target.classList.contains('trx-card'))) ? e.target : null;
        if (!row) return;
        var info = findTrxFromRow(row);
        if (e.key === 'Enter') {
          if (info && info.trx) {
            e.preventDefault();
            if (info.isAdmin) state.adminEditCtx = { user_id: state.adminDetail.user.id };
            else state.adminEditCtx = null;
            openModal(info.trx);
          }
        } else if (e.key === 'Delete' || e.key === 'Backspace') {
          if (info && info.trx) {
            e.preventDefault();
            if (info.isAdmin) handleAdminDelete(info.trx.id, row);
            else handleDelete(info.trx.id, row);
          }
        } else if (e.key === 'r' || e.key === 'R') {
          var restoreBtn = row.querySelector('[data-adm-restore]');
          if (restoreBtn) {
            e.preventDefault();
            handleAdminRestore(restoreBtn.getAttribute('data-adm-restore'), restoreBtn);
          }
        }
      });
    }
    wireKeydown($('#trx-table-body'), false);
    wireKeydown($('#detail-table-body'), true);
    wireKeydown($('#trx-cards'), false);
    wireKeydown($('#detail-cards'), true);

    // Admin
    $('#adm-tab-reports').addEventListener('click', function () { setAdminTab('reports'); });
    $('#adm-tab-users').addEventListener('click', function () { setAdminTab('users'); });
    $('#adm-tab-audit').addEventListener('click', function () { setAdminTab('audit'); });
    var audTimer = null;
    $('#aud-q').addEventListener('input', function () {
      state.auditQ = $('#aud-q').value.trim();
      clearTimeout(audTimer);
      audTimer = setTimeout(loadAdminAudit, 250);
    });
    $('#btn-aud-reset').addEventListener('click', function () {
      $('#aud-q').value = '';
      state.auditQ = '';
      loadAdminAudit();
    });
    $('#btn-audit-refresh').addEventListener('click', loadAdminAudit);
    var admTimer = null;
    function scheduleAdmin() {
      clearTimeout(admTimer);
      admTimer = setTimeout(readAdminFilters, 250);
    }
    $('#adm-q').addEventListener('input', scheduleAdmin);
    $('#adm-table-body').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-detail]');
      if (btn) openAdminDetail(btn.getAttribute('data-detail'));
    });

    // Kelola pengguna
    $('#btn-add-user').addEventListener('click', openUserModal);
    var usrTimer = null;
    function scheduleUsers() {
      clearTimeout(usrTimer);
      usrTimer = setTimeout(renderAdminUsers, 250);
    }
    var usrQ = $('#usr-q');
    if (usrQ) usrQ.addEventListener('input', scheduleUsers);
    $('#usr-table-body').addEventListener('click', function (e) {
      var bEdit = e.target.closest('[data-usr-edit]');
      if (bEdit) { openUserEditModal(bEdit.getAttribute('data-usr-edit')); return; }
      var bReset = e.target.closest('[data-usr-reset]');
      if (bReset) { openResetModal(bReset.getAttribute('data-usr-reset')); return; }
      var bRole = e.target.closest('[data-usr-role]');
      if (bRole) { handleRoleChange(bRole.getAttribute('data-usr-role'), bRole); return; }
      var bToggle = e.target.closest('[data-usr-toggle]');
      if (bToggle) { handleToggleUser(bToggle.getAttribute('data-usr-toggle'), bToggle); return; }
      var bDel = e.target.closest('[data-usr-del]');
      if (bDel) handleDeleteUser(bDel.getAttribute('data-usr-del'), bDel);
    });

    // Detail pengguna
    $('#detail-back').addEventListener('click', closeAdminDetail);
    $('#detail-table-body').addEventListener('click', function (e) {
      var d = state.adminDetail;
      if (!d) return;
      var ed = e.target.closest('[data-adm-edit]');
      if (ed) {
        var t = d.trx.filter(function (x) { return x.id === ed.getAttribute('data-adm-edit'); })[0];
        if (t) { state.adminEditCtx = { user_id: d.user.id }; openModal(t); }
        return;
      }
      var del = e.target.closest('[data-adm-del]');
      if (del) { handleAdminDelete(del.getAttribute('data-adm-del'), del); return; }
      var res = e.target.closest('[data-adm-restore]');
      if (res) handleAdminRestore(res.getAttribute('data-adm-restore'), res);
    });
    if ($('#d-show-deleted')) {
      $('#d-show-deleted').addEventListener('change', function () {
        if (!state.adminDetail) return;
        state.adminDetail.showDeleted = this.checked;
        state.detailPage = 1;
        renderAdminDetail();
      });
    }
    if ($('#d-btn-export')) {
      $('#d-btn-export').addEventListener('click', function () { state.exportSource = 'detail'; openModalEl('modal-export', '#btn-export-pdf-choice'); });
    }
    ['d-from', 'd-to', 'd-jenis', 'd-sort'].forEach(function (id) {
      $('#' + id).addEventListener('change', readDetailFilters);
    });
    $('#d-q').addEventListener('input', readDetailFilters);
    $('#d-reset').addEventListener('click', resetDetailFilters);
    $('#d-page-prev').addEventListener('click', function () { state.detailPage = Math.max(1, state.detailPage - 1); renderAdminDetail(); });
    $('#d-page-next').addEventListener('click', function () { state.detailPage = state.detailPage + 1; renderAdminDetail(); });
    $('#d-page-size').addEventListener('change', function () {
      state.detailPageSize = Number($('#d-page-size').value) || 10;
      state.detailPage = 1;
      renderAdminDetail();
    });

    // Modal: tutup via tombol/backdrop
    document.addEventListener('click', function (e) {
      var closer = e.target.closest && e.target.closest('[data-close-modal]');
      if (!closer) return;
      var modal = closer.closest('.modal');
      if (modal) closeModalEl(modal.id);
    });
    $('#trx-form').addEventListener('submit', handleTrxSubmit);
    $('#btn-type-masuk').addEventListener('click', function () { setTrxType('masuk'); syncAmountFields(); try { localStorage.setItem('lk_last_trx_type', 'masuk'); } catch (e) { /* abaikan */ } });
    $('#btn-type-keluar').addEventListener('click', function () { setTrxType('keluar'); syncAmountFields(); try { localStorage.setItem('lk_last_trx_type', 'keluar'); } catch (e) { /* abaikan */ } });
    $('#f-jumlah').addEventListener('input', function () {
      formatNumericInput(this);
      syncAmountFields();
    });
    $('#f-qty').addEventListener('input', function () {
      formatNumericInput(this);
      recalcAmount();
    });
    $('#f-harga').addEventListener('input', function () {
      formatNumericInput(this);
      recalcAmount();
    });
    $('#password-form').addEventListener('submit', handlePasswordSubmit);
    $('#btn-password-logout').addEventListener('click', handleLogout);
    $('#user-form').addEventListener('submit', handleUserSubmit);
    $('#user-edit-form').addEventListener('submit', handleUserEditSubmit);
    $('#reset-form').addEventListener('submit', handleResetSubmit);

    // Papan ketik: Escape menutup modal teratas, Tab terjebak di dalam modal
    document.addEventListener('keydown', function (e) {
      var top = topModalId();
      if (!top) return;
      if (e.key === 'Escape') {
        if (modalCanClose(top)) { e.preventDefault(); closeModalEl(top); }
        return;
      }
      if (e.key === 'Tab') {
        var modal = $('#' + top);
        var items = focusableIn(modal);
        if (!items.length) { e.preventDefault(); return; }
        var first = items[0], last = items[items.length - 1];
        var active = document.activeElement;
        if (e.shiftKey) {
          if (active === first || !modal.contains(active)) { e.preventDefault(); last.focus(); }
        } else if (active === last || !modal.contains(active)) {
          e.preventDefault(); first.focus();
        }
      }
    });

         // Buka bukti: privat lewat bukti.get (drive:// atau tautan Drive), atau data URL.
    document.addEventListener('click', function (e) {
      var el = e.target.closest && e.target.closest('.bukti-link');
      if (!el) return;
      var fileId = el.getAttribute('data-bukti-file');
      if (fileId) {
        e.preventDefault();
        openBuktiPrivate(fileId, el.getAttribute('data-bukti-name'));
        return;
      }
      if (el.tagName !== 'A') return;
      var href = el.getAttribute('href') || '';
      if (href.indexOf('data:') !== 0) return;
      e.preventDefault();
      try {
        openBuktiViewer(href, el.getAttribute('data-bukti-name'));
      } catch (err) {
        toast('Gagal membuka bukti.', 'error');
      }
    });
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
