/* QORVEX Home — অ্যাকাউন্ট/ডিভাইস (Supabase + MQTT) লেয়ার + শেয়ার্ড হেল্পার */
(function () {
  var q = localStorage;
  document.documentElement.setAttribute('data-theme', q.getItem('ascend_theme') || 'qvx');

  // ── অ্যাপ থিম মোড: light / dark / auto (system) ──
  // মোড সেভ হয় 'qvx_theme_mode'-এ। প্রকৃত থিম <html data-qvx-mode="light|dark">-এ বসে (theme.css দেখে)।
  // auto/system হলে ডিভাইসের ডার্ক/লাইট সেটিং পরিবর্তনের সাথে সাথে থিম বদলে যায়। ডিফল্ট: light
  var MODE_KEY = 'qvx_theme_mode', mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function isAuto(m) { return m === 'auto' || m === 'system'; }
  function themeMode() {
    var m = q.getItem(MODE_KEY);
    if (m === 'dark' || m === 'light' || isAuto(m)) return m;
    return 'light';
  }
  function applyTheme() {
    var m = themeMode(), r = isAuto(m) ? (mq && mq.matches ? 'dark' : 'light') : m;
    document.documentElement.setAttribute('data-qvx-mode', r);
    document.documentElement.style.colorScheme = r;
    if (window.QvxNative && window.QvxNative.setTheme) {
      try { window.QvxNative.setTheme(r); } catch (e) {}
    }
    return r;
  }
  function setThemeMode(m) { q.setItem(MODE_KEY, m); applyTheme(); }
  applyTheme();
  if (mq) {
    var onMq = function () { if (isAuto(themeMode())) applyTheme(); };
    mq.addEventListener ? mq.addEventListener('change', onMq) : mq.addListener(onMq);
  }

  // প্রতিটা প্রোডাক্ট টাইপ: নাম, বিবরণ, আইকন, ড্যাশবোর্ড ও সেটিংস পেজ, MQTT client-id প্রিফিক্স
  var T = {
    pro:  { n: 'Ascend Node Pro',  s: '2-channel relay', i: 'fa-plug', p: 'nodeprodashboard.html', sp: 'nodeprosettings.html', pfx: 'AscendNodePro-' },
    quad: { n: 'Ascend Node Quad', s: '4-channel relay', i: 'fa-grip', p: 'nodeqdashboard.html',   sp: 'nodeqsettings.html',   pfx: 'AscendNodeQuad-' }
  };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  // ══════════════════════════════════════════════════════════════════════════
  //  ক্লাউড লেয়ার (অ্যাকাউন্ট-সিংকড)
  //  • সাইন ইন: Google → Supabase Auth (লোকাল নেটওয়ার্ক / IP / mDNS / স্ক্যান — কিছুই নেই)
  //  • ইউজারের তথ্য: user_details টেবিল (id = auth user id)
  //  • ইউজারের ডিভাইস: linked_devices টেবিল (user_id = auth user id) — device_name = MQTT ইউজারনেম, pass = MQTT পাসওয়ার্ড
  //  • কন্ট্রোল: EMQX ব্রোকারে WebSocket-TLS (8084); টপিক qvx/<client-id>/{status,state,cmd,ack}
  // ══════════════════════════════════════════════════════════════════════════
  var SB_URL = 'https://ydiqmuwusriwjhgmvrpi.supabase.co';
  var SB_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlkaXFtdXd1c3Jpd2poZ212cnBpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODEzNDA1MDgsImV4cCI6MjA5NjkxNjUwOH0.uRVR42S9ugEQk5W4ivIZODFDa9lXp3j5rKnwvMhehkk'; // anon (public) key — সুরক্ষা RLS দিয়ে
  var MQTT_HOST = 'q6f1fda8.ala.asia-southeast1.emqxsl.com';
  var WSS_URL = 'wss://' + MQTT_HOST + ':8084/mqtt';
  var LIB_MQTT = 'https://cdnjs.cloudflare.com/ajax/libs/mqtt/5.10.1/mqtt.min.js';
  var LIB_SB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js';
  // অ্যাপের ভেতরে Google সাইন ইন শেষে ব্রাউজার যেখানে ফেরত পাঠাবে (Supabase → Auth → Redirect URLs-এ এটা যোগ করতে হবে,
  // আর অ্যান্ড্রয়েডে এই scheme-এর intent-filter থেকে URL পেয়ে QVX.auth.handleCallback(url) কল করতে হবে)
  var AUTH_REDIRECT = 'com.qorvex.home://auth-callback';
  var PROFILE_TABLE = 'user_details', DEVICE_TABLE = 'linked_devices';

  var S = { ready: false, signed: false, sb: null, session: null, uid: '', profile: null, perr: '', derr: '', devs: [], akeys: [], akerr: '' };

  function loadScript(u) {
    return new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = u; s.async = true;
      s.onload = function () { res(); }; s.onerror = function () { rej(new Error('Could not load ' + u)); };
      document.head.appendChild(s);
    });
  }
  function shouldGate() { return !window.__qvxHeadless && !window.__qvxPopup; }

  // ── ডিভাইস রেজিস্ট্রি (linked_devices সারি → অ্যাপের ডিভাইস অবজেক্ট) ──
  function cidOf(type, name) { // MQTT client-id = ইউজারনেম = টপিক প্রিফিক্স (যেমন AscendNodePro-AABBCCDDEEFF)
    var v = String(name || '').trim().replace(/[:\s]/g, '');
    if (/^AscendNode(Pro|Quad)-/i.test(v)) return T[type].pfx + v.split('-').pop().toUpperCase();
    return T[type].pfx + v.toUpperCase();
  }
  function typeOf(r) {
    var n = String(r.device_name != null ? r.device_name : (r.device_id != null ? r.device_id : '')).trim();
    var pn = String(r.product_name != null ? r.product_name : (r.device_type != null ? r.device_type : ''));
    if (/^AscendNodePro-/i.test(n)) return 'pro';
    if (/^AscendNodeQuad-/i.test(n)) return 'quad';
    if (/^[0-9A-F:]{12,17}$/i.test(n)) return /pro/i.test(pn) ? 'pro' : (/tank|guard|robot|companion/i.test(pn) ? '' : 'quad'); // শুধু MAC থাকলে প্রোডাক্টের নাম দেখে ঠিক করি
    return ''; // অন্য ডিভাইস (এই অ্যাপে এখন শুধু Node Pro ও Node Quad)
  }
  function timeOf(r) { var t = Date.parse(r.linked_at || r.created_at || r.updated_at || ''); return isNaN(t) ? 0 : t; }
  function metaAll() { try { return JSON.parse(q.getItem('qvx_dev_meta') || '{}') || {}; } catch (e) { return {}; } }
  function mapRow(r, meta) {
    var type = typeOf(r); if (!type) return null;
    if (r.status != null && r.status !== 'active') return null;
    var raw = r.device_name != null ? r.device_name : r.device_id, m = meta[String(r.id)] || {};
    return {
      id: String(r.id), type: type, device_name: raw, cid: cidOf(type, raw),
      pass: (r.pass != null ? r.pass : r.password) || '', product_name: r.product_name || '',
      name: m.name || r.label || T[type].n, room: m.room || '', roomType: m.roomType || '', sortAt: timeOf(r)
    };
  }
  function list() { return S.devs; }
  function find(id) { id = String(id == null ? '' : id); for (var i = 0; i < S.devs.length; i++) if (S.devs[i].id === id) return S.devs[i]; return null; }
  function active() { return find(q.getItem('qvx_active_device') || ''); }
  // নাম/রুম এই ফোনেই থাকে (linked_devices-এ এমন কলাম নেই) — devices পেজের এডিট শীট থেকে বদলায়
  function setMeta(id, m) {
    var a = metaAll(), cur = Object.assign({}, a[id] || {}, m);
    Object.keys(cur).forEach(function (k) { if (!cur[k]) delete cur[k]; });
    if (Object.keys(cur).length) a[id] = cur; else delete a[id];
    q.setItem('qvx_dev_meta', JSON.stringify(a));
    var d = find(id);
    if (d) { var r = d.raw || {}; d.name = cur.name || r.label || T[d.type].n; d.room = cur.room || ''; d.roomType = cur.roomType || ''; }
    syncTiles();
    return d;
  }

  // ── Quick Tiles: নেটিভ টাইল সার্ভিস যা পড়ে (ব্রোকার host + ডিভাইসের client-id/পাসওয়ার্ড + রিলে নম্বর) ──
  function syncTiles() {
    try {
      var A = JSON.parse(q.getItem('qvx_tiles') || '[]'), ch = false;
      if (!Array.isArray(A)) return;
      A = A.map(function (t) {
        if (!t) return t;
        var d = find(t.devId);
        if (!d) { if (S.derr) return t; ch = true; return null; } // ডিভাইস লিস্ট লোড না হলে টাইল মুছি না
        if (t.cid !== d.cid || t.pass !== d.pass || t.dn !== d.name || t.broker !== MQTT_HOST) { t.cid = d.cid; t.pass = d.pass; t.dn = d.name; t.broker = MQTT_HOST; ch = true; }
        return t;
      });
      if (ch) { var j = JSON.stringify(A); q.setItem('qvx_tiles', j); try { if (window.QvxTiles) window.QvxTiles.saveTiles(j); } catch (e) {} }
    } catch (e) {}
  }

  function loadCache(uid) {
    if (!uid) return;
    var meta = metaAll();
    try {
      var cp = q.getItem('qvx_cache_profile_' + uid);
      if (cp) S.profile = JSON.parse(cp);
    } catch (e) {}
    try {
      var cd = q.getItem('qvx_cache_devs_' + uid);
      if (cd) {
        var rows = JSON.parse(cd);
        if (Array.isArray(rows)) {
          S.devs = rows.map(function (r) { var d = mapRow(r, meta); if (d) d.raw = r; return d; }).filter(Boolean)
            .sort(function (a, b) { return b.sortAt - a.sortAt; });
          syncTiles();
        }
      }
    } catch (e) {}
    try {
      var ca = q.getItem('qvx_cache_ak_' + uid);
      if (ca) {
        var akRows = JSON.parse(ca);
        if (Array.isArray(akRows)) {
          S.akeys = akRows.map(akRow).filter(Boolean)
            .sort(function (x, y) { return (y.prem ? 1 : 0) - (x.prem ? 1 : 0) || (y.exp || 9e15) - (x.exp || 9e15) || y.no - x.no; });
          akApply();
        }
      }
    } catch (e) {}
  }

  async function loadAccount() {
    var uid = S.uid, meta = metaAll();
    if (uid) loadCache(uid); // ১. সাথে সাথে লোকাল ক্যাশ থেকে ডাটা পপুলেট
    try {
      var rs = await Promise.all([
        S.sb.from(PROFILE_TABLE).select('*').eq('id', uid).maybeSingle(),
        S.sb.from(DEVICE_TABLE).select('*').eq('user_id', uid) // শুধু এই ইউজারের ডিভাইস
      ]);
      if (!rs[0].error) {
        S.profile = rs[0].data || null; S.perr = '';
        if (rs[0].data) { try { q.setItem('qvx_cache_profile_' + uid, JSON.stringify(rs[0].data)); } catch (e) {} }
      } else { S.perr = rs[0].error.message; }

      if (!rs[1].error) {
        S.derr = '';
        var rawList = rs[1].data || [];
        try { q.setItem('qvx_cache_devs_' + uid, JSON.stringify(rawList)); } catch (e) {}
        S.devs = rawList.map(function (r) { var d = mapRow(r, meta); if (d) d.raw = r; return d; }).filter(Boolean)
          .sort(function (a, b) { return b.sortAt - a.sortAt; });
        syncTiles();
      } else { S.derr = rs[1].error.message; }

      window.dispatchEvent(new CustomEvent('qvx-account-updated'));
    } catch (e) { console.warn('loadAccount network fetch error:', e); }
    await loadAssistantKeys(uid);
  }

  // ── Assistant key: qorvex_assistant_key টেবিল থেকে অটো সিংক (ইউজারকে আর কি বসাতে হয় না) ──
  // টেবিল: id, user_id, api_key, key_type (Free / Premium 7 days / Premium 30 days / Premium 90 days), expires_at, key_no
  // RLS-এ ইউজার শুধু নিজের সারি দেখে। মেয়াদ শেষ হওয়া কি বাদ যায়। একটাই প্যাকেজ থাকলে সেটাই ডিফল্ট; একাধিক থাকলে ইউজার বাছাই করে (বাছাই key_no দিয়ে মনে থাকে)
  var AK_TABLE = 'qorvex_assistant_key', AK_FMT = /^qvx_[0-9a-f]{48}$/, AK_SEL = 'qvx_ai_keyno';
  function akRow(r) {
    var k = String(r.api_key || '').trim();
    if (!AK_FMT.test(k)) return null;
    var t = String(r.key_type || 'Free').trim() || 'Free';
    var exp = r.expires_at ? new Date(r.expires_at).getTime() : 0;
    if (exp && exp <= Date.now()) return null; // মেয়াদ শেষ
    return { key: k, type: t, no: Number(r.key_no) || 0, exp: exp, prem: /^premium/i.test(t) };
  }
  async function loadAssistantKeys(uid) {
    var list = [], err = '';
    try {
      var r = await S.sb.from(AK_TABLE).select('*').eq('user_id', uid);
      if (r.error) throw new Error(r.error.message);
      var rawAk = r.data || [];
      try { q.setItem('qvx_cache_ak_' + uid, JSON.stringify(rawAk)); } catch (e) {}
      list = rawAk.map(akRow).filter(Boolean)
        .sort(function (x, y) { return (y.prem ? 1 : 0) - (x.prem ? 1 : 0) || (y.exp || 9e15) - (x.exp || 9e15) || y.no - x.no; }); // প্রিমিয়াম আগে, তার মধ্যে বেশি মেয়াদ আগে
    } catch (e) { err = String(e && e.message || e); }
    S.akerr = err;
    if (!err) { S.akeys = list; akApply(); } // নেটওয়ার্ক এরর হলে আগের কি-ই থাকুক
  }
  // বাছাই করা প্যাকেজের কি localStorage-এ বসায় (assistant.js এটাই পড়ে); বাছাই না থাকলে বা মেয়াদ শেষ হলে তালিকার প্রথমটা (প্রিমিয়াম আগে, নইলে Free)
  function akPick() {
    var want = q.getItem(AK_SEL) || '', hit = S.akeys.filter(function (x) { return String(x.no) === want; })[0];
    return hit || S.akeys[0] || null;
  }
  function akApply() {
    var p = akPick();
    if (p) { q.setItem('qvx_groq_key', p.key); q.setItem(AK_SEL, String(p.no)); } else { q.removeItem('qvx_groq_key'); q.removeItem(AK_SEL); }
  }
  var assistantKey = {
    list: function () { return S.akeys.map(function (x) { return { no: x.no, type: x.type, premium: x.prem, expires: x.exp }; }); }, // আসল কি কখনো পেজে যায় না
    selected: function () { var p = akPick(); return p ? p.no : 0; },
    select: function (no) {
      if (!S.akeys.some(function (x) { return x.no === Number(no); })) return false;
      q.setItem(AK_SEL, String(no)); akApply(); return true;
    },
    error: function () { return S.akerr; }
  };

  // ── বুট: লাইব্রেরি লোড → সেশন → প্রোফাইল + ডিভাইস ──
  var bootP = null;
  function boot() {
    if (bootP) return bootP;
    bootP = (async function () {
      try {
        await Promise.all([window.supabase ? 0 : loadScript(LIB_SB), window.mqtt ? 0 : loadScript(LIB_MQTT)]);
        S.sb = window.supabase.createClient(SB_URL, SB_KEY, { auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
        S.sb.auth.onAuthStateChange(onAuth);

        var href = location.href;
        if (/[?#&](code|access_token)=/.test(href)) {
          try { await handleCallback(href); } catch (err) { console.warn('Callback error:', err); }
          try { history.replaceState(null, '', location.pathname); } catch (e) {}
        }

        var r = await S.sb.auth.getSession();
        S.session = r && r.data ? r.data.session : null;
      } catch (e) { S.error = e; }
      if (S.session) {
        S.signed = true; S.uid = S.session.user.id;
        var g = document.getElementById('qvx-gate'); if (g) g.remove();
        loadCache(S.uid);
        loadAccount().catch(function (e) { S.derr = S.derr || String(e && e.message || e); });
      }
      else if (shouldGate()) gate();
      S.ready = true;
      return S.signed;
    })();
    return bootP;
  }
  function onAuth(ev, session) {
    if (ev === 'SIGNED_OUT') { if (S.signed) { S.signed = false; location.href = 'home.html'; } return; }
    if ((ev === 'SIGNED_IN' || ev === 'INITIAL_SESSION' || ev === 'TOKEN_REFRESHED') && session && !S.signed) {
      S.signed = true; S.session = session; S.uid = session.user.id;
      var g = document.getElementById('qvx-gate'); if (g) g.remove();
      loadAccount().catch(function (e) { console.error(e); });
    }
  }
  function ready(cb) { return boot().then(function (ok) { if (ok && cb) { try { return cb(); } catch (e) { console.error(e); } } }); }

  // ── সাইন ইন / সাইন আউট ──
  function openExternal(url) {
    try {
      var P = window.Capacitor && window.Capacitor.Plugins;
      if (P && P.Browser) { P.Browser.open({ url: url }); return; }
      if (window.cordova) { window.open(url, '_system'); return; }
    } catch (e) {}
    var a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
  }
  function inApp() { return !!(window.QvxNative || window.Capacitor || window.cordova); }
  async function signIn() {
    await boot();
    if (!S.sb) throw new Error('Could not start sign-in — check your internet connection');
    var app = inApp(), opt = { redirectTo: app ? AUTH_REDIRECT : location.origin + location.pathname, queryParams: { prompt: 'select_account' } };
    if (app) opt.skipBrowserRedirect = true; // অ্যাপে WebView-এর বদলে বাইরের ব্রাউজারে (Google WebView-এ সাইন ইন আটকায়)
    var r = await S.sb.auth.signInWithOAuth({ provider: 'google', options: opt });
    if (r.error) throw r.error;
    if (app && r.data && r.data.url) openExternal(r.data.url);
  }
  // নেটিভ Google Sign-In (Credential Manager) থেকে ID token পেলে সরাসরি সেশন বানানো যায়
  async function signInWithIdToken(token, nonce) {
    await boot();
    var r = await S.sb.auth.signInWithIdToken({ provider: 'google', token: token, nonce: nonce });
    if (r.error) throw r.error;
  }
  // ডিপ লিংক (qorvexhome://auth?code=… অথবা #access_token=…&refresh_token=…) ফেরত এলে নেটিভ এটা কল করবে
  var handleCallbackP = null;
  var handledCodes = {};
  async function handleCallback(u) {
    if (S.signed && S.session) {
      var g0 = document.getElementById('qvx-gate'); if (g0) g0.remove();
      return;
    }
    if (handleCallbackP) return handleCallbackP;

    handleCallbackP = (async function () {
      u = String(u || location.href);
      var c = /[?#&]code=([^&#]+)/.exec(u);
      if (c) {
        var code = decodeURIComponent(c[1]);
        if (handledCodes[code]) {
          var cur0 = S.sb ? await S.sb.auth.getSession() : null;
          if (cur0 && cur0.data && cur0.data.session) {
            S.session = cur0.data.session; S.signed = true; S.uid = S.session.user.id;
            var g = document.getElementById('qvx-gate'); if (g) g.remove();
            await loadAccount();
          }
          return;
        }
        handledCodes[code] = true;
        if (!S.sb) {
          await Promise.all([window.supabase ? 0 : loadScript(LIB_SB), window.mqtt ? 0 : loadScript(LIB_MQTT)]);
          S.sb = window.supabase.createClient(SB_URL, SB_KEY, { auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
        }
        var r = await S.sb.auth.exchangeCodeForSession(code);
        if (r.error) {
          var cur = await S.sb.auth.getSession();
          if (cur && cur.data && cur.data.session) {
            S.session = cur.data.session; S.signed = true; S.uid = S.session.user.id;
            var g1 = document.getElementById('qvx-gate'); if (g1) g1.remove();
            await loadAccount();
            return;
          }
          throw r.error;
        }
        S.session = r.data.session; S.signed = true; S.uid = r.data.session ? r.data.session.user.id : null;
        var g2 = document.getElementById('qvx-gate'); if (g2) g2.remove();
        await loadAccount();
        return;
      }
      var a = /access_token=([^&#]+)/.exec(u), b = /refresh_token=([^&#]+)/.exec(u);
      if (a && b) {
        if (!S.sb) {
          await Promise.all([window.supabase ? 0 : loadScript(LIB_SB), window.mqtt ? 0 : loadScript(LIB_MQTT)]);
          S.sb = window.supabase.createClient(SB_URL, SB_KEY, { auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
        }
        var r2 = await S.sb.auth.setSession({ access_token: decodeURIComponent(a[1]), refresh_token: decodeURIComponent(b[1]) });
        if (r2.error) throw r2.error;
        S.session = r2.data.session; S.signed = true; S.uid = r2.data.session ? r2.data.session.user.id : null;
        var g3 = document.getElementById('qvx-gate'); if (g3) g3.remove();
        await loadAccount();
      }
    })().finally(function () {
      handleCallbackP = null;
    });

    return handleCallbackP;
  }
  async function signOut() {
    closeAll();
    try { if (S.sb) await S.sb.auth.signOut(); } catch (e) {}
    if (S.uid) {
      try {
        q.removeItem('qvx_cache_profile_' + S.uid);
        q.removeItem('qvx_cache_devs_' + S.uid);
        q.removeItem('qvx_cache_ak_' + S.uid);
      } catch (e) {}
    }
    S.signed = false;
    ['qvx_active_device', 'qvx_dev_meta', 'qvx_tiles', 'qvx_groq_key', AK_SEL].forEach(function (k) { q.removeItem(k); }); // টাইলে ডিভাইসের পাসওয়ার্ড থাকে
    try { if (window.QvxTiles) window.QvxTiles.saveTiles('[]'); } catch (e) {}
    location.href = 'home.html';
  }

  // ── সাইন ইন গেট: সাইন ইন না থাকলে যেকোনো পেজের ওপর এই কার্ড দেখায় (পেজের ডিজাইন বদলায় না) ──
  function gate() {
    if (document.getElementById('qvx-gate')) return;
    function build() {
      if (document.getElementById('qvx-gate') || !document.body) return;
      var w = document.createElement('div'); w.id = 'qvx-gate';
      w.style.cssText = 'position:fixed;inset:0;z-index:9700;background:var(--bg);color:var(--text);display:flex;align-items:center;justify-content:center;padding:24px;overflow:auto';
      w.innerHTML =
        '<div style="width:100%;max-width:340px;text-align:center">' +
        '<div style="display:flex;align-items:center;justify-content:center;gap:12px;margin:0 0 22px;flex-wrap:nowrap">' +
        '<img class="logo-dark-theme" src="logo.png" alt="QORVEX Home" style="height:40px;width:auto;object-fit:contain">' +
        '<img class="logo-light-theme" src="logo-light.png" alt="QORVEX Home" style="height:40px;width:auto;object-fit:contain">' +
        '<span style="font-size:13px;opacity:.65;line-height:1">by</span>' +
        '<img src="qorvex_logo.png" alt="QORVEX" style="height:34px;width:auto;object-fit:contain">' +
        '</div>' +
        '<h1 style="font-size:26px;font-weight:700;letter-spacing:-.6px;margin-bottom:8px">Welcome to Qorvex Home</h1>' +
        '<p style="font-size:14px;line-height:1.5;color:var(--text-dim);margin-bottom:6px">Sign in with Google to see your profile, your Qorvex devices and their dashboards.</p>' +
        '<button id="qvx-gbtn" style="width:100%;margin-top:22px;padding:13px;border-radius:var(--shape-md);border:1px solid var(--border);background:var(--bg-card);color:var(--text);font-size:15px;font-weight:600;display:flex;align-items:center;justify-content:center;gap:10px;cursor:pointer">' +
        '<svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.6 5.9c4.5-4.1 7-10.2 7-17.6z"/><path fill="#FBBC05" d="M10.5 28.7A14.5 14.5 0 0 1 9.5 24c0-1.6.3-3.2.8-4.7l-7.9-6.1A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.8l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg>' +
        'Continue with Google</button>' +
        '<div id="qvx-gerr" style="margin-top:14px;font-size:13px;line-height:1.4;color:var(--danger)"></div></div>';
      document.body.appendChild(w);
      var b = w.querySelector('#qvx-gbtn'), er = w.querySelector('#qvx-gerr');
      if (S.error) er.textContent = 'Could not connect. Check your internet and reopen the app.';
      b.onclick = function () {
        b.disabled = true; er.textContent = '';
        signIn().catch(function (e) { er.textContent = (e && e.message) || 'Sign in failed'; }).then(function () { setTimeout(function () { b.disabled = false; }, 1500); });
      };
    }
    if (document.body) build(); else document.addEventListener('DOMContentLoaded', build);
  }

  // ── MQTT কানেকশন (প্রতিটা ডিভাইসের নিজের client-id/পাসওয়ার্ড) ──
  var conns = {};
  function norm(type, s) { // Node Quad-এর অ্যারে স্টেট (r[], t[], lAuto[]…) → r1..r4, t1..t4, lNAuto… (Node Pro-র মতো ফ্ল্যাট)
    if (!s || typeof s !== 'object') return s;
    var o = Object.assign({}, s);
    if (type === 'quad') for (var i = 1; i <= 4; i++) {
      if (Array.isArray(s.r)) o['r' + i] = !!s.r[i - 1];
      if (Array.isArray(s.t)) o['t' + i] = s.t[i - 1] || 0;
      if (Array.isArray(s.lAuto)) o['l' + i + 'Auto'] = !!s.lAuto[i - 1];
      if (Array.isArray(s.lOn)) o['l' + i + 'On'] = s.lOn[i - 1] || '';
      if (Array.isArray(s.lOff)) o['l' + i + 'Off'] = s.lOff[i - 1] || '';
    }
    return o;
  }
  function emit(c, name, a) {
    (c.h[name] || []).slice().forEach(function (f) { try { f(a); } catch (e) { console.error(e); } });
    if (name === 'status') { try { window.dispatchEvent(new CustomEvent('qvx-presence', { detail: { id: c.id, online: a } })); } catch (e) {} }
  }
  function rawPub(c, obj) { if (c.cl && c.link) c.cl.publish(c.base + '/cmd', JSON.stringify(obj), { qos: 1 }); }
  function ackIn(c, a) {
    for (var i = 0; i < c.pend.length; i++) if (c.pend[i].cmd === a.cmd) {
      var w = c.pend.splice(i, 1)[0]; clearTimeout(w.t);
      if (a.ok) w.res(a); else w.rej(new Error(a.err || 'Failed'));
      break;
    }
    emit(c, 'ack', a);
  }
  function conn(d) {
    var c = conns[d.id];
    if (c && c.pass === d.pass) { c.d = d; return c; }
    if (c) closeConn(c);
    c = conns[d.id] = { id: d.id, d: d, base: 'qvx/' + d.cid, pass: d.pass, cl: null, link: false, online: null, raw: null, state: null, at: 0, h: {}, pend: [], nopass: !d.pass, authFail: false };
    if (!d.pass) { c.online = false; return c; }
    var cl = c.cl = window.mqtt.connect(WSS_URL, { clientId: 'qvx-app-' + Math.random().toString(16).slice(2, 10), username: d.cid, password: d.pass, clean: true, reconnectPeriod: 4000, connectTimeout: 10000 });
    cl.on('connect', function () {
      c.link = true; emit(c, 'link', true);
      cl.subscribe([c.base + '/status', c.base + '/state', c.base + '/ack'], { qos: 1 });
    });
    cl.on('close', function () {
      c.link = false;
      if (c.online !== false) { c.online = false; emit(c, 'status', false); }
      emit(c, 'link', false);
    });
    cl.on('error', function (e) {
      if (e && (e.code === 4 || e.code === 5 || e.code === 134 || e.code === 135 || /not authorized|bad user/i.test(e.message || ''))) { c.authFail = true; c.online = false; try { cl.end(true); } catch (x) {} emit(c, 'status', false); }
    });
    cl.on('message', function (t, p) {
      var m = p.toString();
      if (t === c.base + '/status') {
        var on = m === 'online', was = c.online; c.online = on;
        if (on && was !== true) setTimeout(function () { rawPub(c, { cmd: 'get_state' }); }, 250); // ডিভাইস শুধু বদলালে স্টেট পাঠায় — তাই কানেক্ট হলেই একবার তাজা স্টেট চেয়ে নিই
        emit(c, 'status', on);
      } else if (t === c.base + '/state') {
        try {
          c.raw = JSON.parse(m); c.state = norm(d.type, c.raw); c.at = Date.now(); emit(c, 'state', c.state);
          if (c.state && window.QvxTiles && window.QvxTiles.setRelayState) {
            [1, 2, 3, 4].forEach(function (r) { if (c.state['r' + r] !== undefined) window.QvxTiles.setRelayState(d.cid, r, !!c.state['r' + r]); });
          }
        } catch (e) {}
      } else if (t === c.base + '/ack') {
        try { ackIn(c, JSON.parse(m)); } catch (e) {}
      }
    });
    return c;
  }
  function closeConn(c) {
    c.pend.splice(0).forEach(function (w) { clearTimeout(w.t); w.rej(new Error('Disconnected')); });
    try { if (c.cl) { c.cl.removeAllListeners(); c.cl.end(true); } } catch (e) {}
    delete conns[c.id];
  }
  function closeAll() { Object.keys(conns).forEach(function (k) { closeConn(conns[k]); }); }
  window.addEventListener('pagehide', closeAll);

  // কানেকশন খুলে (দরকার হলে) ডিভাইসের status জানা পর্যন্ত অপেক্ষা — ms পরে যা জানা আছে তা নিয়েই এগোয়
  function ensure(id, ms) {
    var d = find(id); if (!d) return Promise.reject(new Error('Unknown device'));
    var c = conn(d);
    if (c.nopass || c.authFail || (c.link && c.online !== null)) return Promise.resolve(c);
    return new Promise(function (res) {
      var done = false, offs = [], t = setTimeout(fin, ms || 3500);
      function fin() { if (done) return; done = true; clearTimeout(t); offs.forEach(function (f) { f(); }); res(c); }
      offs.push(on(c, 'status', fin));
    });
  }
  function on(c, name, fn) { (c.h[name] = c.h[name] || []).push(fn); return function () { var a = c.h[name] || [], k = a.indexOf(fn); if (k > -1) a.splice(k, 1); }; }
  function problem(c) {
    if (c.nopass) return 'No MQTT password is set for this device';
    if (c.authFail) return 'The server rejected this device login';
    if (!c.link) return 'Not connected to the server';
    if (c.online !== true) return 'Device is offline';
    return '';
  }

  var cloud = {
    // কমান্ড পাঠায় ({cmd:'set_relay', relay:1, state:true} …); ডিভাইসের ack এলে resolve, ব্যর্থ/টাইমআউটে reject
    send: function (id, cmd, ms) {
      return ensure(id, 4000).then(function (c) {
        var p = problem(c); if (p) throw new Error(p);
        return new Promise(function (res, rej) {
          var o = Object.assign({}, cmd); o.reqId = Math.random().toString(36).slice(2, 8);
          var w = { cmd: o.cmd, res: res, rej: rej, t: setTimeout(function () { var k = c.pend.indexOf(w); if (k > -1) c.pend.splice(k, 1); rej(new Error('No response from the device')); }, ms || 8000) };
          c.pend.push(w);
          c.cl.publish(c.base + '/cmd', JSON.stringify(o), { qos: 1 }, function (err) { if (err) { clearTimeout(w.t); var k = c.pend.indexOf(w); if (k > -1) c.pend.splice(k, 1); rej(err); } });
        });
      });
    },
    // তাজা স্টেট (Node Quad হলে ফ্ল্যাট করা): ৪ সেকেন্ডের মধ্যের হলে ক্যাশ, নইলে get_state চেয়ে
    state: function (id, ms, fresh) {
      return ensure(id, 3500).then(function (c) {
        var p = problem(c); if (p) throw new Error(p);
        if (!fresh && c.state && Date.now() - c.at < 4000) return c.state;
        return new Promise(function (res, rej) {
          var off = on(c, 'state', function (s) { clearTimeout(t); off(); res(s); });
          var t = setTimeout(function () { off(); if (c.state) res(c.state); else rej(new Error('No status from the device')); }, ms || 4000);
          rawPub(c, { cmd: 'get_state' });
        });
      });
    },
    refresh: function (id) { var c = conns[id]; if (c) rawPub(c, { cmd: 'get_state' }); },
    // লাইভ আপডেট: cb(name, value) — name = 'link' (ব্রোকার কানেক্ট?) | 'status' (ডিভাইস অনলাইন?) | 'state' | 'ack'; বর্তমান মান সাথে সাথে পাঠায়
    watch: function (id, cb) {
      var d = find(id); if (!d) return function () {};
      var c = conn(d), offs = ['link', 'status', 'state', 'ack'].map(function (n) { return on(c, n, function (v) { cb(n, v); }); });
      setTimeout(function () { cb('link', c.link); if (c.online !== null) cb('status', c.online); if (c.state) cb('state', c.state); }, 0);
      return function () { offs.forEach(function (f) { f(); }); };
    },
    info: function (id) { var c = conns[id]; return c ? { link: c.link, online: c.online, state: c.state, at: c.at, nopass: c.nopass, authFail: c.authFail } : null; },
    // কয়টা ডিভাইস লিংকড ও এই মুহূর্তে অনলাইন (কানেকশন যেগুলো খোলা আছে সেগুলোর ভিত্তিতে)
    summary: function () {
      var on1 = 0; S.devs.forEach(function (d) { var c = conns[d.id]; if (c && c.online === true) on1++; });
      return { total: S.devs.length, online: on1 };
    },
    problem: function (id) { var c = conns[id]; return c ? problem(c) : ''; },
    broker: MQTT_HOST
  };

  // অনলাইন কিনা: 'on' | 'off' | 'key' (পাসওয়ার্ড নেই / লগইন প্রত্যাখ্যাত)
  function ping(d) {
    return ensure(d.id, 3500).then(function (c) { return c.nopass || c.authFail ? 'key' : (c.online === true ? 'on' : 'off'); }, function () { return 'off'; });
  }

  // ডিভাইসের ড্যাশবোর্ড খোলা (সিলেক্টেড ডিভাইস মনে রেখে)
  function open(id) {
    var d = find(id), t = d && T[d.type];
    if (!t) return;
    q.setItem('qvx_active_device', id);
    location.href = t.p;
  }

  function toast(m) {
    var e = document.getElementById('toast');
    if (!e) { e = document.createElement('div'); e.id = 'toast'; document.body.appendChild(e); }
    e.textContent = m; e.classList.add('show');
    setTimeout(function () { e.classList.remove('show'); }, 2200);
  }

  function header(right) {
    document.body.insertAdjacentHTML('afterbegin',
      '<header class="header"><div class="header-inner"><div class="header-left">' +
      '<img class="header-logo logo-dark-theme" src="logo.png" alt="QORVEX">' +
      '<img class="header-logo logo-light-theme" src="logo-light.png" alt="QORVEX">' +
      '</div><div class="header-right">' + (right || '') + '</div></div></header>');
  }

  // বটম নেভের আইকন — সব ইনলাইন SVG (ইমোজি/ফন্ট আইকন নেই), রঙ আসে currentColor থেকে
  var NAV_SVG = {
    home: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v9.5a1 1 0 0 0 1 1H10v-6h4v6h3.5a1 1 0 0 0 1-1V10"/>',
    devices: '<path d="m12 3 9 4.5-9 4.5-9-4.5L12 3Z"/><path d="m3 12 9 4.5 9-4.5"/><path d="m3 16.5 9 4.5 9-4.5"/>',
    myhub: '<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>',
    user: '<circle cx="12" cy="8" r="3.6"/><path d="M4.5 20.5c0-3.9 3.4-6.5 7.5-6.5s7.5 2.6 7.5 6.5"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 14.5a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3h0a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8v0a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1Z"/>'
  };
  function nav(active) {
    var it = [['home', 'home.html', 'Home'], ['devices', 'devices.html', 'Devices'], ['myhub', 'myhub.html', 'My Hub'], ['user', 'user.html', 'User'], ['settings', 'app-settings.html', 'Settings']];
    document.body.insertAdjacentHTML('beforeend', '<nav class="bottomnav">' + it.map(function (x) {
      return '<a href="' + x[1] + '" class="navitem' + (x[0] === active ? ' active' : '') + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + NAV_SVG[x[0]] + '</svg>' + x[2] + '</a>';
    }).join('') + '</nav>');
  }

  // ওয়েদার এলাকা — একটাই তালিকা, সব পেজ এখান থেকে পড়ে (lat/lon সহ)
  var AREAS = [
    { key: 'rangpur', label: 'Rangpur', lat: 25.7439, lon: 89.2752 },
    { key: 'dhaka', label: 'Dhaka', lat: 23.8103, lon: 90.4125 },
    { key: 'chattogram', label: 'Chattogram', lat: 22.3569, lon: 91.7832 },
    { key: 'khulna', label: 'Khulna', lat: 22.8456, lon: 89.5403 },
    { key: 'rajshahi', label: 'Rajshahi', lat: 24.3745, lon: 88.6042 },
    { key: 'sylhet', label: 'Sylhet', lat: 24.8949, lon: 91.8687 },
    { key: 'barishal', label: 'Barishal', lat: 22.7010, lon: 90.3535 },
    { key: 'mymensingh', label: 'Mymensingh', lat: 24.7471, lon: 90.4203 }
  ];
  function areaKey() { return q.getItem('qvx_area') || 'rangpur'; }
  function setArea(k) { q.setItem('qvx_area', k); }


  // ── অ্যাপ আপডেট নোটিফিকেশন (Supabase Storage-এর JSON থেকে) ──
  var VERSION = '12.11.26.1';
  // Supabase Storage (বাকেট: firmware) এর public JSON। ফাঁকা করলে চেক বন্ধ।
  // উদাহরণ: https://<project>.supabase.co/storage/v1/object/public/<bucket>/app-update.json
  var UPDATE_URL = 'https://ydiqmuwusriwjhgmvrpi.supabase.co/storage/v1/object/public/firmware/qorvex-home-update.json';

  function newer(a, b) { // a > b ?
    a = String(a).split('.'); b = String(b).split('.');
    for (var i = 0; i < Math.max(a.length, b.length); i++) {
      var x = parseInt(a[i], 10) || 0, y = parseInt(b[i], 10) || 0;
      if (x !== y) return x > y;
    }
    return false;
  }

  // লিংক অ্যাপের ভেতরে না খুলে বাইরের ব্রাউজার / Play Store অ্যাপে খোলে
  function openExternal(url) {
    try {
      var P = window.Capacitor && window.Capacitor.Plugins;
      if (P && P.Browser) { P.Browser.open({ url: url }); return; }
      if (window.cordova) { window.open(url, '_system'); return; }
    } catch (e) {}
    var a = document.createElement('a');
    a.href = url; a.target = '_blank'; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
  }

  function showUpdate(u) {
    if (document.getElementById('qvx-upd')) return;
    var force = u.force === true;
    var css = document.createElement('style');
    css.textContent =
      '#qvx-upd{position:fixed;inset:0;z-index:9000;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(0,0,0,.6);font-family:system-ui,Roboto,sans-serif;--pb:#fff;--pt:#1a1d24;--ps:#6b7280;--pl:rgba(0,0,0,.08)}' +
      'html[data-qvx-mode=dark] #qvx-upd{--pb:#1e2230;--pt:#f2f3f6;--ps:#9aa0ac;--pl:rgba(255,255,255,.1)}' +
      '#qvx-upd .bx{position:relative;width:100%;max-width:340px;background:var(--pb);color:var(--pt);border-radius:18px;padding:22px 20px 18px}' +
      '#qvx-upd .x{position:absolute;top:10px;right:10px;width:32px;height:32px;border:0;border-radius:50%;background:transparent;color:var(--ps);font-size:16px}' +
      '#qvx-upd h3{margin:0 0 6px;font-size:17px;font-weight:700}' +
      '#qvx-upd .v{font-size:13px;color:var(--ps);margin-bottom:10px}' +
      '#qvx-upd .n{font-size:14px;line-height:1.5;white-space:pre-line;margin-bottom:16px;max-height:40vh;overflow:auto}' +
      '#qvx-upd .bt{display:flex;gap:10px}' +
      '#qvx-upd button.b{flex:1;padding:11px 0;border:0;border-radius:12px;font-size:14px;font-weight:600}' +
      '#qvx-upd .go{background:var(--accent,#2563eb);color:var(--on-accent,#fff)}' +
      '#qvx-upd .lt{background:var(--pl);color:var(--pt)}';
    document.head.appendChild(css);
    var w = document.createElement('div'); w.id = 'qvx-upd';
    w.innerHTML =
      '<div class="bx">' + (force ? '' : '<button class="x" aria-label="Close">✕</button>') +
      '<h3>' + esc(u.title || 'Update available') + '</h3>' +
      '<div class="v">v' + esc(VERSION) + ' → v' + esc(u.version) + '</div>' +
      (u.notes ? '<div class="n">' + esc(u.notes) + '</div>' : '') +
      '<div class="bt">' + (force ? '' : '<button class="b lt">Later</button>') +
      (u.url ? '<button class="b go">Update</button>' : '') + '</div></div>';
    function close() {
      try { sessionStorage.setItem('qvx_upd_dismissed', u.version); } catch (e) {}
      w.remove(); css.remove();
    }
    if (!force) {
      w.querySelector('.x').onclick = close;
      w.querySelector('.lt').onclick = close;
      w.addEventListener('click', function (e) { if (e.target === w) close(); });
    }
    var go = w.querySelector('.go');
    if (go) go.onclick = function () { openExternal(u.url); };
    document.body.appendChild(w);
  }

  async function checkUpdate() {
    if (!UPDATE_URL) return;
    try {
      var r = await fetch(UPDATE_URL + (UPDATE_URL.indexOf('?') < 0 ? '?' : '&') + 't=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) return;
      var u = await r.json();
      if (!u || !u.version || !newer(u.version, VERSION)) return;
      // "Later" চাপলে এই সেশনে আর দেখাবে না (force হলে সবসময় দেখাবে)
      if (u.force !== true && sessionStorage.getItem('qvx_upd_dismissed') === String(u.version)) return;
      showUpdate(u);
    } catch (e) {}
  }
  document.addEventListener('DOMContentLoaded', checkUpdate);


  // ── ডিভাইস ফার্মওয়্যার আপডেট পপআপ ──
  // পেজে ঢুকে /status থেকে updateAvailable পেলে প্রথমেই এই পপআপ দেখাবে।
  // একটা পেজ লোডে একবারই দেখায় (৫-৮ সেকেন্ড পরপর সিংক হলেও বারবার আসবে না);
  // আবার পেজে ঢুকলে নতুন করে দেখাবে। onUpdate(btn, close) — "Update Device" চাপলে চলবে।
  var devUpdShown = false;
  function deviceUpdatePopup(d, onUpdate) {
    if (devUpdShown || !d || !d.updateAvailable || d.updateInProgress) return;
    if (document.getElementById('qvx-dupd')) return;
    devUpdShown = true;
    var css = document.createElement('style');
    css.textContent =
      '#qvx-dupd{position:fixed;inset:0;z-index:9500;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(0,0,0,.6);font-family:system-ui,Roboto,sans-serif;--pb:#fff;--pt:#1a1d24;--ps:#6b7280;--pl:rgba(0,0,0,.08)}' +
      'html[data-qvx-mode=dark] #qvx-dupd{--pb:#1e2230;--pt:#f2f3f6;--ps:#9aa0ac;--pl:rgba(255,255,255,.1)}' +
      '#qvx-dupd .bx{position:relative;width:100%;max-width:340px;background:var(--pb);color:var(--pt);border-radius:18px;padding:22px 20px 18px}' +
      '#qvx-dupd .x{position:absolute;top:10px;right:10px;width:32px;height:32px;border:0;border-radius:50%;background:transparent;color:var(--ps);font-size:16px}' +
      '#qvx-dupd h3{margin:0 0 6px;font-size:17px;font-weight:700}' +
      '#qvx-dupd .v{font-size:13px;color:var(--ps);margin-bottom:10px}' +
      '#qvx-dupd .n{font-size:14px;line-height:1.5;white-space:pre-line;margin-bottom:16px;max-height:40vh;overflow:auto}' +
      '#qvx-dupd .bt{display:flex;gap:10px}' +
      '#qvx-dupd button.b{flex:1;padding:11px 0;border:0;border-radius:12px;font-size:14px;font-weight:600}' +
      '#qvx-dupd button.b:disabled{opacity:.6}' +
      '#qvx-dupd .go{background:var(--accent,#2563eb);color:var(--on-accent,#fff)}' +
      '#qvx-dupd .lt{background:var(--pl);color:var(--pt)}';
    document.head.appendChild(css);
    var w = document.createElement('div'); w.id = 'qvx-dupd';
    w.innerHTML =
      '<div class="bx"><button class="x" aria-label="Close">✕</button>' +
      '<h3>Device Update Available</h3>' +
      '<div class="v">' + (d.fw ? 'v' + esc(d.fw) + ' → ' : '') + 'v' + esc(d.latestVersion || '') +
      (d.updateType ? ' (' + esc(d.updateType) + ')' : '') + '</div>' +
      '<div class="n">' + esc(d.updateNotes || 'A new firmware version is available.') + '</div>' +
      '<div class="bt"><button class="b lt">Later</button>' +
      (onUpdate ? '<button class="b go">Update Device</button>' : '') + '</div></div>';
    function close() { w.remove(); css.remove(); }
    w.querySelector('.x').onclick = close;
    w.querySelector('.lt').onclick = close;
    w.addEventListener('click', function (e) { if (e.target === w) close(); });
    var go = w.querySelector('.go');
    if (go) go.onclick = function () { onUpdate(go, close); };
    document.body.appendChild(w);
  }


  // ── আইকন: Font Awesome-এর ফন্ট ফাইল লাগে না — সব আইকন ইনলাইন SVG হিসেবে বসে ──
  // <i class="fa-solid fa-xxx"> যেখানেই থাকুক (পরে JS দিয়ে বসানো/বদলানো হলেও) নিজে থেকে SVG হয়ে যাবে
  var P = {
    'plus': '<path d="M5 12h14M12 5v14"/>',
    'user': '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    'key': '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 2.3 2.3a1 1 0 0 0 1.4 0l2.1-2.1a1 1 0 0 0 0-1.4L19 4"/>',
    'language': '<path d="m5 8 6 6M4 14l6-6 2-3M2 5h12M7 2h1M22 22l-5-10-5 10M14 18h6"/>',
    'download': '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
    'microphone': '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3"/>',
    'battery-half': '<rect x="2" y="7" width="16" height="10" rx="2"/><path d="M22 11v2M6 10v4M10 10v4"/>',
    'triangle-exclamation': '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4M12 17h.01"/>',
    'circle-exclamation': '<circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>',
    'hand': '<path d="M18 11V6a2 2 0 0 0-4 0M14 10V4a2 2 0 0 0-4 0v2M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-6-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/>',
    'chart-line': '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="m19 9-5 5-4-4-3 3"/>',
    'droplet-slash': '<path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"/><path d="m2 2 20 20"/>',
    'gauge-high': '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
    'arrows-rotate': '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
    'arrows-up-down': '<path d="m21 16-4 4-4-4M17 20V4M3 8l4-4 4 4M7 4v16"/>',
    'droplet': '<path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"/>',
    'table-cells-large': '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
    'grip': '<g fill="currentColor" stroke="none"><circle cx="6" cy="6" r="1.6"/><circle cx="12" cy="6" r="1.6"/><circle cx="18" cy="6" r="1.6"/><circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/><circle cx="6" cy="18" r="1.6"/><circle cx="12" cy="18" r="1.6"/><circle cx="18" cy="18" r="1.6"/></g>',
    'location-dot': '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/>',
    'cloud': '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9z"/>',
    'cloud-sun': '<path d="M12 2v2M4.93 4.93l1.41 1.41M20 12h2M19.07 4.93l-1.41 1.41M15.95 12.65a4 4 0 0 0-5.93-4.13"/><path d="M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6z"/>',
    'cloud-moon': '<path d="M16 2.5a4 4 0 1 0 4.5 5.5 3.2 3.2 0 0 1-4.5-5.5z"/><path d="M17 21H8a4.5 4.5 0 1 1 .6-8.96A5.5 5.5 0 0 1 17 13a4 4 0 0 1 0 8z"/>',
    'cloud-rain': '<path d="M4 14.9A7 7 0 1 1 15.7 8h1.8a4.5 4.5 0 0 1 2.5 8.2"/><path d="M16 14v6M8 14v6M12 16v6"/>',
    'cloud-showers-heavy': '<path d="M4 14.9A7 7 0 1 1 15.7 8h1.8a4.5 4.5 0 0 1 2.5 8.2"/><path d="M8 19v1M8 14v1M16 19v1M16 14v1M12 21v1M12 16v1"/>',
    'cloud-bolt': '<path d="M6 16.33A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 .5 8.97"/><path d="m13 12-3 5h4l-3 5"/>',
    'smog': '<path d="M4 14.9A7 7 0 1 1 15.7 8h1.8a4.5 4.5 0 0 1 2.5 8.2"/><path d="M16 17H7M17 21H9"/>',
    'snowflake': '<path d="M2 12h20M12 2v20M20 16l-4-4 4-4M4 8l4 4-4 4M16 4l-4 4-4-4M8 20l4-4 4 4"/>',
    'circle-half-stroke': '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>',
    'sun': '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
    'moon': '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"/>',
    'wind': '<path d="M17.7 7.7a2.5 2.5 0 1 1 1.8 4.3H2M9.6 4.6A2 2 0 1 1 11 8H2M12.6 19.4A2 2 0 1 0 14 16H2"/>',
    'temperature-half': '<path d="M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0z"/>',
    'trash': '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6"/>',
    'robot': '<path d="M12 8V4H8"/><rect x="4" y="8" width="16" height="12" rx="2"/><path d="M2 14h2M20 14h2M15 13v2M9 13v2"/>',
    'power-off': '<path d="M12 2v10M18.4 6.6a9 9 0 1 1-12.77.04"/>',
    'plug': '<path d="M12 22v-5M9 8V2M15 8V2M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8z"/>',
    'pen': '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z"/>',
    'microchip': '<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M9 1v3M15 1v3M9 20v3M15 20v3M20 9h3M20 14h3M1 9h3M1 14h3"/>',
    'lock': '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    'lightbulb': '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5M9 18h6M10 22h4"/>',
    'layer-group': '<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 12 10 5 10-5M2 17l10 5 10-5"/>',
    'house': '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    'gear': '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
    'file-import': '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M12 18v-6M9 15l3 3 3-3"/>',
    'fan': '<path d="M10.827 16.379a6.082 6.082 0 0 1-8.618-7.002l5.412 1.45a6.082 6.082 0 0 1 7.002-8.618l-1.45 5.412a6.082 6.082 0 0 1 8.618 7.002l-5.412-1.45a6.082 6.082 0 0 1-7.002 8.618l1.45-5.412Z"/><path d="M12 12v.01"/>',
    'copy': '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    'check': '<path d="M20 6 9 17l-5-5"/>',
    'arrow-left': '<path d="M19 12H5M12 19l-7-7 7-7"/>',
    'chevron-right': '<path d="m9 18 6-6-6-6"/>',
    'chevron-left': '<path d="m15 18-6-6 6-6"/>',
    'chevron-down': '<path d="m6 9 6 6 6-6"/>',
    'bell': '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    'id-card': '<rect x="2" y="5" width="20" height="14" rx="2"/><circle cx="8.5" cy="11" r="2"/><path d="M5.5 16c.6-1.6 1.8-2.4 3-2.4s2.4.8 3 2.4M14 10h5M14 14h4"/>',
    'phone': '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
    'crown': '<path d="M11.562 3.266a.5.5 0 0 1 .876 0L15.39 8.87a1 1 0 0 0 1.516.294L21.183 5.5a.5.5 0 0 1 .798.519l-2.834 10.246a1 1 0 0 1-.956.734H5.81a1 1 0 0 1-.957-.734L2.02 6.02a.5.5 0 0 1 .798-.519l4.276 3.664a1 1 0 0 0 1.516-.294z"/><path d="M5 21h14"/>',
    'memory': '<path d="M6 19v-3M10 19v-3M14 19v-3M18 19v-3M8 11V9M16 11V9M12 11V9M2 15h20"/><path d="M2 7a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v1.1a2 2 0 0 0 0 3.837V17a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-5.1a2 2 0 0 0 0-3.837z"/>',
    'hard-drive': '<path d="M22 12H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/><path d="M6 16h.01M10 16h.01"/>',
    'android': '<path d="M5 18v-6a7 7 0 0 1 14 0v6z"/><path d="M8 3l1.5 2.5M16 3l-1.5 2.5M9.5 12h.01M14.5 12h.01"/>',
    'circle-nodes': '<circle cx="12" cy="5" r="2.5"/><circle cx="5" cy="18" r="2.5"/><circle cx="19" cy="18" r="2.5"/><path d="M12 7.5V12M12 12l-5.2 4.3M12 12l5.2 4.3"/>'
  };
  var st = document.createElement('style');
  st.textContent = 'i.qvx-ico{display:inline-flex;align-items:center;justify-content:center;font-style:normal;line-height:1}' +
    'i.qvx-ico::before{content:none!important}' +
    'i.qvx-ico svg{width:1em;height:1em;display:block;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;overflow:visible}';
  document.head.appendChild(st);
  function ico(el) {
    var cl = el.classList, n = null;
    for (var k = 0; k < cl.length; k++) {
      var m = /^fa-(.+)$/.exec(cl[k]);
      if (m && P[m[1]]) { n = m[1]; break; }
    }
    if (!n) return;
    if (el.getAttribute('data-ic') !== n) {
      el.setAttribute('data-ic', n);
      el.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + P[n] + '</svg>';
    }
    if (!cl.contains('qvx-ico')) cl.add('qvx-ico');
  }
  function scan(root) {
    if (!root || root.nodeType !== 1) return;
    if (root.tagName === 'I') ico(root);
    var a = root.querySelectorAll ? root.querySelectorAll('i[class*="fa-"]') : [];
    for (var i = 0; i < a.length; i++) ico(a[i]);
  }
  var pend = [], raf = 0;
  function flush() {
    raf = 0; var a = pend; pend = [];
    for (var i = 0; i < a.length; i++) scan(a[i]);
  }
  new MutationObserver(function (ms) {
    for (var k = 0; k < ms.length; k++) {
      var m = ms[k];
      if (m.type === 'attributes') { if (m.target.tagName === 'I') pend.push(m.target); }
      else for (var j = 0; j < m.addedNodes.length; j++) pend.push(m.addedNodes[j]);
    }
    if (pend.length && !raf) raf = requestAnimationFrame(flush);
  }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  document.addEventListener('DOMContentLoaded', function () {
    scan(document.body);
    try { // Quick Tiles-এর ডাটা নেটিভ সার্ভিসে পৌঁছে দেওয়া
      if (window.QvxTiles) {
        var t = localStorage.getItem('qvx_tiles');
        if (t) window.QvxTiles.saveTiles(t);
      }
    } catch (e) {}
  });

  // ── কাস্টম কনফার্ম পপআপ (ব্রাউজারের "This page says" ডায়ালগের বদলে) ──
  // ব্যবহার: QVX.confirm({ title, msg, ok, cancel, danger }).then(function (yes) { ... })
  function qvxConfirm(o) {
    o = o || {};
    return new Promise(function (resolve) {
      var css = document.createElement('style');
      css.textContent =
        '#qvx-cf{position:fixed;inset:0;z-index:9800;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(0,0,0,.6);font-family:system-ui,Roboto,sans-serif;--pb:#fff;--pt:#1a1d24;--ps:#6b7280;--pl:rgba(0,0,0,.08)}' +
        'html[data-qvx-mode=dark] #qvx-cf{--pb:#1e2230;--pt:#f2f3f6;--ps:#9aa0ac;--pl:rgba(255,255,255,.1)}' +
        '#qvx-cf .bx{width:100%;max-width:320px;background:var(--pb);color:var(--pt);border-radius:18px;padding:22px 20px 18px}' +
        '#qvx-cf h3{margin:0 0 6px;font-size:17px;font-weight:700}' +
        '#qvx-cf .m{font-size:14px;line-height:1.5;color:var(--ps);margin-bottom:18px;white-space:pre-line}' +
        '#qvx-cf .bt{display:flex;gap:10px}' +
        '#qvx-cf button{flex:1;padding:11px 0;border:0;border-radius:12px;font-size:14px;font-weight:600;cursor:pointer}' +
        '#qvx-cf .no{background:var(--pl);color:var(--pt)}' +
        '#qvx-cf .yes{background:var(--accent,#2563eb);color:var(--on-accent,#fff)}' +
        '#qvx-cf .yes.dg{background:var(--danger,#c73a30);color:#fff}';
      document.head.appendChild(css);
      var w = document.createElement('div'); w.id = 'qvx-cf';
      w.innerHTML = '<div class="bx"><h3>' + esc(o.title || 'Are you sure?') + '</h3>' +
        (o.msg ? '<div class="m">' + esc(o.msg) + '</div>' : '') +
        '<div class="bt"><button class="no">' + esc(o.cancel || 'Cancel') + '</button>' +
        '<button class="yes' + (o.danger ? ' dg' : '') + '">' + esc(o.ok || 'OK') + '</button></div></div>';
      function done(v) { w.remove(); css.remove(); resolve(v); }
      w.querySelector('.no').onclick = function () { done(false); };
      w.querySelector('.yes').onclick = function () { done(true); };
      w.addEventListener('click', function (e) { if (e.target === w) done(false); });
      document.body.appendChild(w);
    });
  }

  // ── ইউজার প্রোফাইল: user_details টেবিল থেকে সিংক (full_name, username, email, phone, address, avatar) ──
  // Nick Name আর নেই — নামের প্রথম অংশ (firstName) দিয়েই গ্রিটিং আর অ্যাসিস্ট্যান্ট ডাকে
  function firstOf(n) { return String(n || '').trim().split(/\s+/)[0] || ''; }
  var user = {
    get: function () {
      var p = S.profile || {}, au = S.session && S.session.user;
      return {
        name: p.full_name || '', firstName: firstOf(p.full_name), nickname: firstOf(p.full_name), username: p.username || '',
        email: p.email || (au && au.email) || '', phone: p.phone || '', mobile: p.phone || '', address: p.address || '',
        avatar: p.avatar_url || p.google_avatar_url || (au && au.user_metadata && (au.user_metadata.avatar_url || au.user_metadata.picture)) || '',
        hasProfile: !!S.profile
      };
    },
    // o: { name, phone, address } — যেগুলো দেওয়া হবে শুধু সেগুলো বদলায়; user_details-এ সেভ হয়
    save: async function (o) {
      o = o || {};
      var patch = {};
      function cl(v, max, what) { v = String(v == null ? '' : v).trim(); if (v.length > max) throw new Error(what + ' is too long (max ' + max + ')'); return v || null; }
      if (o.name !== undefined) patch.full_name = cl(o.name, 60, 'Name');
      if (o.phone !== undefined || o.mobile !== undefined) { patch.phone = cl(o.phone !== undefined ? o.phone : o.mobile, 20, 'Phone number'); }
      if (o.address !== undefined) patch.address = cl(o.address, 300, 'Address');
      if (Object.keys(patch).length) {
        if (!S.sb || !S.signed) throw new Error('Sign in first');
        var r = await S.sb.from(PROFILE_TABLE).update(patch).eq('id', S.uid).select().maybeSingle();
        if (r.error) throw new Error(r.error.message);
        if (!r.data) throw new Error('Your Qorvex profile was not found, so nothing was saved');
        S.profile = r.data;
      }
      return user.get();
    },
    roomDevices: function () { return list().filter(function (d) { return d.roomType === 'user'; }); }
  };

  // ── My Hub শেয়ার্ড ডাটা লেয়ার: myhub.html ও অ্যাসিস্ট্যান্ট দুজনেই এটা ব্যবহার করে (localStorage JSON) ──
  var HUB_DW = [['sun', 'sunday', 'রবি', 'রবিবার'], ['mon', 'monday', 'সোম', 'সোমবার'], ['tue', 'tues', 'tuesday', 'মঙ্গল', 'মঙ্গলবার'], ['wed', 'wednesday', 'বুধ', 'বুধবার'], ['thu', 'thur', 'thurs', 'thursday', 'বৃহ', 'বৃহস্পতি', 'বৃহস্পতিবার'], ['fri', 'friday', 'শুক্র', 'শুক্রবার'], ['sat', 'saturday', 'শনি', 'শনিবার']];
  function hubDIdx(w) { w = w.toLowerCase(); for (var i = 0; i < 7; i++) if (HUB_DW[i].indexOf(w) > -1) return i; return -1; }
  var HUB_TT = '\\d{1,2}(?::\\d{2})?\\s*(?:am|pm)?', HUB_RG = new RegExp('(' + HUB_TT + ')\\s*(?:-|–|—|to)\\s*(' + HUB_TT + ')', 'i'), HUB_SG = /\b\d{1,2}:\d{2}\s*(?:am|pm)?|\b\d{1,2}\s*(?:am|pm)\b/i;
  // র-টেক্সট → স্ট্রাকচার্ড JSON [{day, dayIdx, start, end, title}]
  function hubParse(raw) {
    var out = [], cur = null;
    raw.replace(/[০-৯]/g, function (d) { return '০১২৩৪৫৬৭৮৯'.indexOf(d); }).split(/\r?\n/).forEach(function (ln) {
      ln = ln.trim(); if (!ln) return;
      var m = ln.match(/^([A-Za-z\u0980-\u09FF]+)\s*[:\-–—]?\s*(.*)$/), rest = ln;
      if (m && hubDIdx(m[1]) > -1) { cur = { day: m[1], idx: hubDIdx(m[1]) }; rest = m[2]; if (!rest) return; }
      var st = '', en = '', r = rest.match(HUB_RG);
      if (r && /:|am|pm/i.test(r[0])) { st = r[1].trim(); en = r[2].trim(); rest = rest.replace(r[0], ' '); }
      else { var s = rest.match(HUB_SG); if (s) { st = s[0].trim(); rest = rest.replace(s[0], ' '); } }
      var t = rest.replace(/^[\s,:;|@\-–—]+|[\s,:;|@\-–—]+$/g, '') || ln;
      out.push({ day: cur ? cur.day : '', idx: cur ? cur.idx : -1, start: st, end: en, title: t });
    });
    return out;
  }
  var hub = {
    K: { r: 'qvx_myhub_routines', t: 'qvx_myhub_todos', n: 'qvx_myhub_notes' },
    parse: hubParse, dayIdx: hubDIdx, DAYS: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
    uid: function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); },
    read: function (k, d) { try { var v = JSON.parse(q.getItem(k)); return v && typeof v === 'object' ? v : d; } catch (e) { return d; } },
    write: function (k, v) { try { q.setItem(k, JSON.stringify(v)); } catch (e) { return false; } try { window.dispatchEvent(new Event('qvx-hub')); } catch (e) {} return true; }
  };

  window.QVX = {
    hub: hub, confirm: qvxConfirm, T: T, list: list, find: find, active: active, esc: esc, ping: ping, open: open,
    ready: ready, boot: boot, cloud: cloud, setMeta: setMeta,
    auth: { signIn: signIn, signOut: signOut, signInWithIdToken: signInWithIdToken, handleCallback: handleCallback, signedIn: function () { return S.signed; }, session: function () { return S.session; }, client: function () { return S.sb; } },
    account: { profileError: function () { return S.perr; }, devicesError: function () { return S.derr; } }, assistantKey: assistantKey,
    toast: toast, header: header, nav: nav, user: user, AREAS: AREAS, areaKey: areaKey, setArea: setArea,
    VERSION: VERSION, checkUpdate: checkUpdate, deviceUpdatePopup: deviceUpdatePopup, theme: { get: themeMode, set: setThemeMode, resolved: applyTheme }
  };
})();
