(function () {
  'use strict';

  // ════════════════════════════════════════════════════════════════
  // QORVEX App Shell — shell.js
  // প্রতিটা পেজের </body> এর আগে এক লাইন দিলেই পুরো shell আসবে:
  // <script src="shell.js"></script>
  // ════════════════════════════════════════════════════════════════

  // ── URL → nav button ID ম্যাপিং ──
  const NAV_MAP = {
    'https://qorvexbd.com/app/'              : 'qshell-nav-home',
    'https://qorvexbd.com/app/index.html'    : 'qshell-nav-home',
    'https://qorvexbd.com/app/services.html' : 'qshell-nav-services',
    'https://qorvexbd.com/app/projects.html' : 'qshell-nav-projects',
    'https://qorvexbd.com/app/products.html' : 'qshell-nav-products',
    'https://qorvexbd.com/app/contact.html'  : 'qshell-nav-contact',
  };

  // বাইরে পাঠানোর যোগ্য domain গুলো
  const EXTERNAL_DOMAINS = [
    'youtube.com','youtu.be',
    'facebook.com','fb.com','fb.me',
    'instagram.com',
    'twitter.com','x.com',
    'wa.me','whatsapp.com',
    'm.me','messenger.com',
    'play.google.com',
    'tiktok.com','linkedin.com',
  ];

  function isExternal(url) {
    try {
      const host = new URL(url).hostname.replace('www.','');
      return EXTERNAL_DOMAINS.some(d => host === d || host.endsWith('.'+d));
    } catch { return false; }
  }

  // ── Language helper ──
  const _LANG_KEY = 'qvx_lang';
  function getLang() { return localStorage.getItem(_LANG_KEY) || 'bn'; }
  function applyLang(lang) {
    document.documentElement.setAttribute('data-lang', lang);
    document.documentElement.lang = lang;
  }

  // ════════════════════════════════════════════════════════════════
  // ১. CSS ইনজেক্ট
  // ════════════════════════════════════════════════════════════════
  const CSS = `
    /* ── QORVEX SHELL THEME ── */
    :root {
      --q-cyan:       #1A73E8;
      --q-cyan-dark:  #0D47A1;
      --q-cyan-light: #4285F4;
      --q-cyan-glow:  rgba(26,115,232,0.15);
      --q-cyan-glow2: rgba(26,115,232,0.35);
      --q-bg:         #000000;
      --q-surface:    #0A0A0A;
      --q-surface-2:  #121212;
      --q-surface-3:  #1A1A1A;
      --q-border:     #222222;
      --q-border-2:   #333333;
      --q-text:       #E4EEF5;
      --q-text-2:     #7A9BB0;
      --q-text-3:     #4A6A80;
      --nav-h:        56px;
      --bot-nav-h:    64px;
      --radius-sm:    8px;
      --radius-md:    12px;
      --radius-lg:    16px;
      --radius-pill:  50px;
      --shadow-1:     0 2px 8px rgba(0,0,0,0.8);
      --shadow-2:     0 6px 20px rgba(0,0,0,0.9);
      --font-bn:      'Noto Sans Bengali', sans-serif;
      --font-en:      'Exo 2', sans-serif;
    }

    /* ── BILINGUAL SYSTEM ── */
    [data-lang="bn"] .qvx-en { display: none !important; }
    [data-lang="en"] .qvx-bn { display: none !important; }
    [data-lang="en"] .qshell-drawer-row .qshell-row-label,
    [data-lang="en"] .qshell-nav-label {
      font-family: var(--font-en) !important;
    }

    html, body {
      height: 100%; width: 100%;
      -webkit-tap-highlight-color: transparent;
      margin: 0; padding: 0;
      -webkit-user-select: none;
      -moz-user-select: none;
      -ms-user-select: none;
      user-select: none;
      -webkit-touch-callout: none;
    }

    input, textarea, select {
      -webkit-user-select: text !important;
      -moz-user-select: text !important;
      user-select: text !important;
    }

    #qshell-content-wrap {
      position: fixed;
      top: var(--nav-h);
      left: 0; right: 0;
      bottom: var(--bot-nav-h);
      overflow-y: auto;
      overflow-x: hidden;
      -webkit-overflow-scrolling: touch;
    }

    /* ── TOP BAR ── */
    #qshell-top-bar {
      position: fixed;
      top: 0; left: 0; right: 0;
      height: var(--nav-h);
      background: var(--q-surface);
      display: flex;
      align-items: center;
      padding: 0 6px;
      gap: 2px;
      border-bottom: 1px solid var(--q-border);
      z-index: 1000;
      box-shadow: 0 2px 12px rgba(0,0,0,0.8);
    }
    #qshell-top-bar::before {
      content: '';
      position: absolute;
      left: 0; top: 0; bottom: 0;
      width: 3px;
      background: linear-gradient(to bottom, var(--q-cyan), transparent);
    }
    .qshell-icon-btn {
      width: 40px; height: 40px;
      border-radius: 50%;
      display: flex; align-items: center; justify-content: center;
      cursor: pointer; border: none;
      background: transparent; color: var(--q-text-2);
      flex-shrink: 0;
      transition: background 0.2s, color 0.2s;
      position: relative;
    }
    .qshell-icon-btn:hover, .qshell-icon-btn:active {
      background: var(--q-cyan-glow); color: var(--q-cyan);
    }
    .qshell-icon-btn .material-icons-round { font-size: 22px; }

    /* Cart badge on topbar icon */
    .qshell-topbar-badge {
      position: absolute;
      top: 4px; right: 4px;
      width: 16px; height: 16px;
      border-radius: 50%;
      background: var(--q-cyan);
      color: #fff;
      font-size: 9px; font-weight: 700;
      font-family: var(--font-en);
      display: flex; align-items: center; justify-content: center;
      pointer-events: none;
      display: none; /* hidden when 0 */
    }
    .qshell-topbar-badge.visible { display: flex; }

    /* Login / Profile button in topbar */
    #qshell-topbar-auth {
      height: 32px;
      padding: 0 12px;
      border-radius: var(--radius-pill);
      background: var(--q-cyan-glow);
      border: 1px solid var(--q-cyan-glow2);
      color: var(--q-cyan);
      font-size: 11.5px; font-weight: 600;
      font-family: var(--font-en);
      display: flex; align-items: center; gap: 5px;
      cursor: pointer;
      transition: background 0.2s, color 0.2s;
      white-space: nowrap;
      flex-shrink: 0;
    }
    #qshell-topbar-auth:hover {
      background: var(--q-cyan);
      color: #fff;
    }
    #qshell-topbar-auth .material-icons-round { font-size: 15px; }

    .qshell-top-brand {
      flex: 1; display: flex; align-items: center;
      gap: 10px; min-width: 0; padding: 0 4px;
    }
    .qshell-logo-img {
      height: 38px; width: auto; max-width: 200px;
      object-fit: contain; filter: brightness(1.1); flex-shrink: 0;
    }
    .qshell-logo-fallback {
      display: none;
      font-family: var(--font-en);
      font-size: 16px; font-weight: 800;
      color: var(--q-text); letter-spacing: 0.5px;
    }
    .qshell-logo-fallback span { color: var(--q-cyan); }

    /* ── BOTTOM NAV ── */
    #qshell-bottom-nav {
      position: fixed;
      bottom: 0; left: 0; right: 0;
      height: var(--bot-nav-h);
      background: var(--q-surface);
      border-top: 1px solid var(--q-border);
      display: flex; align-items: center;
      z-index: 1000;
      padding-bottom: env(safe-area-inset-bottom);
      height: calc(var(--bot-nav-h) + env(safe-area-inset-bottom));
    }
    .qshell-nav-item {
      flex: 1; height: 100%;
      display: flex; flex-direction: column;
      align-items: center; justify-content: center;
      gap: 3px; cursor: pointer; border: none;
      background: transparent; color: var(--q-text-3);
      position: relative; overflow: hidden;
      transition: color 0.2s; padding: 8px 2px;
    }
    .qshell-nav-item.active { color: var(--q-cyan); }
    .qshell-nav-item .material-icons-round {
      font-size: 22px; transition: transform 0.2s; position: relative; z-index: 1;
    }
    .qshell-nav-item.active .material-icons-round { transform: scale(1.1); }
    .qshell-nav-pill {
      position: absolute; top: 8px;
      width: 36px; height: 28px;
      background: var(--q-cyan-glow);
      border-radius: var(--radius-pill); opacity: 0;
    }
    .qshell-nav-item.active .qshell-nav-pill { opacity: 1; }
    .qshell-nav-item::before {
      content: '';
      position: absolute; top: 0; left: 50%;
      transform: translateX(-50%) scaleX(0);
      width: 24px; height: 2px;
      background: var(--q-cyan);
      transition: transform 0.2s;
    }
    .qshell-nav-item.active::before { transform: translateX(-50%) scaleX(1); }
    .qshell-nav-label {
      font-size: 9.5px; font-weight: 600;
      letter-spacing: 0.2px; font-family: var(--font-en);
    }

    /* Cart badge on bottom nav */
    .qshell-nav-badge {
      position: absolute;
      top: 7px; right: calc(50% - 18px);
      width: 15px; height: 15px;
      border-radius: 50%;
      background: var(--q-cyan);
      color: #fff;
      font-size: 8px; font-weight: 700;
      font-family: var(--font-en);
      display: none;
      align-items: center; justify-content: center;
    }
    .qshell-nav-badge.visible { display: flex; }

    /* ── FAB ── */
    #qshell-fab-container {
      position: fixed;
      bottom: calc(var(--bot-nav-h) + env(safe-area-inset-bottom) + 12px);
      right: 14px;
      display: flex; flex-direction: column-reverse;
      align-items: flex-end; gap: 10px; z-index: 999;
    }
    .qshell-fab-main {
      width: 52px; height: 52px; border-radius: 14px;
      background: linear-gradient(135deg, var(--q-cyan), var(--q-cyan-dark));
      display: flex; align-items: center; justify-content: center;
      cursor: pointer; border: none;
      box-shadow: var(--shadow-2); color: #fff;
      animation: qshell-fab-in 0.5s 1s both;
    }
    @keyframes qshell-fab-in { from{transform:scale(0);opacity:0} to{transform:scale(1);opacity:1} }
    .qshell-fab-main .material-icons-round { font-size: 22px; transition: transform 0.3s; }
    .qshell-fab-main.open .material-icons-round { transform: rotate(45deg); }
    .qshell-fab-items {
      display: flex; flex-direction: column;
      align-items: flex-end; gap: 10px;
      pointer-events: none; opacity: 0;
      transform: translateY(12px);
      transition: opacity 0.25s, transform 0.25s;
    }
    .qshell-fab-items.open { pointer-events: all; opacity: 1; transform: translateY(0); }
    .qshell-fab-item {
      display: flex; align-items: center; gap: 10px;
      cursor: pointer; border: none; background: transparent;
    }
    .qshell-fab-item-label {
      background: var(--q-surface-3); color: var(--q-text);
      font-size: 11px; font-weight: 600; font-family: var(--font-en);
      padding: 5px 10px; border-radius: var(--radius-sm);
      border: 1px solid var(--q-border-2);
    }
    .qshell-fab-item-btn {
      width: 44px; height: 44px; border-radius: 12px;
      display: flex; align-items: center; justify-content: center;
      border: none; cursor: pointer;
    }
    .qshell-fab-call { background: linear-gradient(135deg, var(--q-cyan), var(--q-cyan-dark)); }
    .qshell-fab-wa   { background: linear-gradient(135deg, #25D366, #128C7E); }
    .qshell-fab-msg  { background: linear-gradient(135deg, #0099FF, #0064CC); }
    .qshell-fab-item-btn svg { width: 22px; height: 22px; fill: #fff; }
    .qshell-fab-item-btn .material-icons-round { font-size: 20px; color: #fff; }

    /* ── DRAWER ── */
    #qshell-drawer-overlay {
      position: fixed; inset: 0;
      background: rgba(0,0,0,0.8);
      z-index: 1100; opacity: 0; visibility: hidden;
      transition: opacity 0.28s, visibility 0.28s;
      backdrop-filter: blur(3px);
    }
    #qshell-drawer-overlay.open { opacity: 1; visibility: visible; }
    #qshell-drawer {
      position: fixed; top: 0; left: 0;
      width: 290px; height: 100%;
      background: var(--q-surface-3); z-index: 1101;
      transform: translateX(-100%);
      transition: transform 0.3s cubic-bezier(0.4,0,0.2,1);
      display: flex; flex-direction: column;
      overflow: hidden;
      border-right: 1px solid var(--q-border-2);
    }
    #qshell-drawer.open { transform: translateX(0); }
    .qshell-drawer-header {
      padding: 44px 20px 22px;
      background: linear-gradient(160deg, #0F0F0F 0%, var(--q-surface-2) 100%);
      border-bottom: 1px solid var(--q-border);
      position: relative;
    }
    .qshell-drawer-header::after {
      content: ''; position: absolute;
      bottom: 0; left: 0; right: 0; height: 2px;
      background: linear-gradient(90deg, transparent, var(--q-cyan), transparent);
    }
    .qshell-drawer-logo-wrap {
      width: 120px; height: 48px; border-radius: 10px;
      background: var(--q-surface); border: 1px solid var(--q-border-2);
      display: flex; align-items: center; justify-content: center;
      margin-bottom: 14px; overflow: hidden; padding: 4px;
    }
    .qshell-drawer-logo-img { width: 100%; height: 100%; object-fit: contain; }
    .qshell-drawer-brand {
      font-family: var(--font-en); font-size: 18px; font-weight: 800;
      color: var(--q-text); letter-spacing: 0.5px;
    }
    .qshell-drawer-brand span { color: var(--q-cyan); }
    .qshell-drawer-sub {
      font-size: 10px; color: var(--q-text-2); margin-top: 3px;
      font-family: var(--font-en); letter-spacing: 1px; text-transform: uppercase;
    }
    .qshell-drawer-body { flex: 1; overflow-y: auto; padding: 8px 0; }
    .qshell-drawer-section {
      font-size: 9.5px; font-weight: 700; letter-spacing: 1.8px;
      color: var(--q-text-3); text-transform: uppercase;
      padding: 14px 18px 5px; font-family: var(--font-en);
    }
    .qshell-drawer-row {
      display: flex; align-items: center; gap: 14px; padding: 13px 18px;
      cursor: pointer; border: none; background: transparent;
      color: var(--q-text-2); width: 100%; text-align: left;
      position: relative; overflow: hidden;
    }
    .qshell-drawer-row:hover  { background: rgba(26,115,232,0.06); color: var(--q-text); }
    .qshell-drawer-row.active { background: rgba(26,115,232,0.1);  color: var(--q-cyan); }
    .qshell-drawer-row .material-icons-round { font-size: 19px; flex-shrink: 0; }
    .qshell-drawer-row .qshell-row-label {
      font-size: 13.5px; font-weight: 500; font-family: var(--font-bn);
      flex: 1;
    }
    .qshell-active-stripe {
      position: absolute; left: 0; top: 6px; bottom: 6px;
      width: 3px; background: var(--q-cyan);
      border-radius: 0 3px 3px 0; opacity: 0;
    }
    .qshell-drawer-row.active .qshell-active-stripe { opacity: 1; }
    .qshell-drawer-div { height: 1px; background: var(--q-border); margin: 6px 16px; }

    /* ── LANGUAGE SWITCHER ── */
    .qshell-lang-wrap {
      padding: 14px 18px;
      border-top: 1px solid var(--q-border);
    }
    .qshell-lang-title {
      font-size: 9.5px; font-weight: 700; letter-spacing: 1.8px;
      color: var(--q-text-3); text-transform: uppercase;
      font-family: var(--font-en); margin-bottom: 10px;
    }
    .qshell-lang-toggle {
      display: flex;
      background: var(--q-surface-2);
      border: 1px solid var(--q-border-2);
      border-radius: var(--radius-sm);
      padding: 3px; gap: 3px;
    }
    .qshell-lang-btn {
      flex: 1; height: 30px;
      border-radius: 6px;
      font-size: 11.5px; font-weight: 600;
      color: var(--q-text-3);
      border: none; cursor: pointer;
      background: transparent;
      display: flex; align-items: center; justify-content: center; gap: 5px;
      transition: background 0.2s, color 0.2s;
      font-family: var(--font-en);
    }
    .qshell-lang-btn.active {
      background: var(--q-cyan);
      color: #fff;
      box-shadow: 0 2px 8px rgba(26,115,232,0.4);
    }
    .qshell-lang-btn:not(.active):hover {
      background: var(--q-surface-3);
      color: var(--q-text);
    }

    .qshell-drawer-footer {
      padding: 14px 18px; border-top: 1px solid var(--q-border);
      font-size: 10px; color: var(--q-text-3); font-family: var(--font-en);
    }

    /* ── SNACKBAR ── */
    #qshell-snackbar {
      position: fixed;
      bottom: calc(var(--bot-nav-h) + env(safe-area-inset-bottom) + 10px);
      left: 10px; right: 10px;
      background: var(--q-surface-2); border: 1px solid var(--q-border-2);
      color: var(--q-text); border-radius: var(--radius-sm);
      padding: 13px 14px;
      display: flex; align-items: center; justify-content: space-between;
      font-size: 12.5px; box-shadow: var(--shadow-2);
      transform: translateY(110px); opacity: 0;
      transition: transform 0.28s cubic-bezier(0.4,0,0.2,1), opacity 0.28s;
      z-index: 1200;
    }
    #qshell-snackbar.show { transform: translateY(0); opacity: 1; }
    .qshell-snackbar-action {
      color: var(--q-cyan); font-weight: 700; cursor: pointer;
      font-size: 11px; padding-left: 14px; font-family: var(--font-en);
    }

    @keyframes qshell-spin { to { transform: rotate(360deg); } }
    .qshell-spinning { animation: qshell-spin 0.7s linear infinite; }
  `;

  // ════════════════════════════════════════════════════════════════
  // ২. Font ও CSS লিংক inject
  // ════════════════════════════════════════════════════════════════
  function injectHead() {
    if (!document.querySelector('link[href*="Noto+Sans+Bengali"]')) {
      const f1 = document.createElement('link');
      f1.rel = 'preconnect'; f1.href = 'https://fonts.googleapis.com';
      document.head.appendChild(f1);
      const f2 = document.createElement('link');
      f2.rel = 'stylesheet';
      f2.href = 'https://fonts.googleapis.com/css2?family=Noto+Sans+Bengali:wght@400;500;600;700&family=Exo+2:wght@400;500;600;700;800&display=swap';
      document.head.appendChild(f2);
    }
    if (!document.querySelector('link[href*="Material+Icons+Round"]')) {
      const icons = document.createElement('link');
      icons.rel = 'stylesheet';
      icons.href = 'https://fonts.googleapis.com/icon?family=Material+Icons+Round';
      document.head.appendChild(icons);
    }
    const style = document.createElement('style');
    style.id = 'qshell-css';
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  // ════════════════════════════════════════════════════════════════
  // ৩. HTML inject
  // ════════════════════════════════════════════════════════════════
  function injectHTML() {
    const lang = getLang();

    // পেজের বিদ্যমান content কে একটা scrollable div এ রাখি
    const bodyChildren = Array.from(document.body.childNodes);
    const contentWrap = document.createElement('div');
    contentWrap.id = 'qshell-content-wrap';
    bodyChildren.forEach(node => contentWrap.appendChild(node));
    document.body.appendChild(contentWrap);

    // ── TOP BAR ──
    document.body.insertAdjacentHTML('beforeend', `
      <div id="qshell-top-bar">
        <button class="qshell-icon-btn" onclick="qshell.toggleDrawer()">
          <span class="material-icons-round">menu</span>
        </button>
        <div class="qshell-top-brand">
          <img class="qshell-logo-img" src="https://qorvexbd.com/logo.png" alt="QORVEX Technology BD"
            onerror="this.style.display='none';document.getElementById('qshell-logo-fb').style.display='block'" />
          <div class="qshell-logo-fallback" id="qshell-logo-fb">QORVEX <span>Technology BD</span></div>
        </div>
        <button class="qshell-icon-btn" id="qshell-topbar-cart"
          onclick="qshell.navTo('https://qorvexbd.com/app/cart.html','')">
          <span class="material-icons-round">shopping_cart</span>
          <span class="qshell-topbar-badge" id="qshell-topbar-cart-badge">0</span>
        </button>
        <button class="qshell-icon-btn" onclick="qshell.shareApp()">
          <span class="material-icons-round">share</span>
        </button>
        <button id="qshell-topbar-auth"
          onclick="qshell.navTo('https://qorvexbd.com/app/login.html','')">
          <span class="material-icons-round">person</span>
          <span class="qvx-bn">লগইন</span>
          <span class="qvx-en">Login</span>
        </button>
      </div>
    `);

    // ── BOTTOM NAV ──
    document.body.insertAdjacentHTML('beforeend', `
      <nav id="qshell-bottom-nav">
        <button class="qshell-nav-item" id="qshell-nav-home"
          onclick="qshell.navTo('https://qorvexbd.com/app/','qshell-nav-home')">
          <div class="qshell-nav-pill"></div>
          <span class="material-icons-round">home</span>
          <span class="qshell-nav-label qvx-bn">হোম</span>
          <span class="qshell-nav-label qvx-en">Home</span>
        </button>
        <button class="qshell-nav-item" id="qshell-nav-services"
          onclick="qshell.navTo('https://qorvexbd.com/app/services.html','qshell-nav-services')">
          <div class="qshell-nav-pill"></div>
          <span class="material-icons-round">hub</span>
          <span class="qshell-nav-label qvx-bn">সেবা</span>
          <span class="qshell-nav-label qvx-en">Services</span>
        </button>
        <button class="qshell-nav-item" id="qshell-nav-projects"
          onclick="qshell.navTo('https://qorvexbd.com/app/projects.html','qshell-nav-projects')">
          <div class="qshell-nav-pill"></div>
          <span class="material-icons-round">science</span>
          <span class="qshell-nav-label qvx-bn">প্রজেক্ট</span>
          <span class="qshell-nav-label qvx-en">Projects</span>
        </button>
        <button class="qshell-nav-item" id="qshell-nav-products"
          onclick="qshell.navTo('https://qorvexbd.com/app/products.html','qshell-nav-products')">
          <div class="qshell-nav-pill"></div>
          <span class="material-icons-round">inventory_2</span>
          <span class="qshell-nav-label qvx-bn">প্রোডাক্ট</span>
          <span class="qshell-nav-label qvx-en">Products</span>
          <span class="qshell-nav-badge" id="qshell-botnav-cart-badge">0</span>
        </button>
        <button class="qshell-nav-item" id="qshell-nav-contact"
          onclick="qshell.navTo('https://qorvexbd.com/app/contact.html','qshell-nav-contact')">
          <div class="qshell-nav-pill"></div>
          <span class="material-icons-round">mail</span>
          <span class="qshell-nav-label qvx-bn">যোগাযোগ</span>
          <span class="qshell-nav-label qvx-en">Contact</span>
        </button>
      </nav>
    `);

    // ── FAB ──
    document.body.insertAdjacentHTML('beforeend', `
      <div id="qshell-fab-container">
        <div class="qshell-fab-items" id="qshell-fab-items">
          <div class="qshell-fab-item">
            <span class="qshell-fab-item-label qvx-bn">কল করুন</span>
            <span class="qshell-fab-item-label qvx-en">Call Us</span>
            <button class="qshell-fab-item-btn qshell-fab-call"
              onclick="qshell.openExternal('tel:+8801862360159')">
              <span class="material-icons-round">call</span>
            </button>
          </div>
          <div class="qshell-fab-item">
            <span class="qshell-fab-item-label">WhatsApp</span>
            <button class="qshell-fab-item-btn qshell-fab-wa"
              onclick="qshell.openExternal('https://wa.me/8801862360159')">
              <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
              </svg>
            </button>
          </div>
          <div class="qshell-fab-item">
            <span class="qshell-fab-item-label">Messenger</span>
            <button class="qshell-fab-item-btn qshell-fab-msg"
              onclick="qshell.openExternal('https://m.me/qorvexbd')">
              <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                <path d="M12 0C5.373 0 0 4.974 0 11.111c0 3.498 1.744 6.614 4.469 8.668V24l4.088-2.242c1.092.3 2.246.464 3.443.464 6.627 0 12-4.975 12-11.111C24 4.974 18.627 0 12 0zm1.191 14.963l-3.055-3.26-5.963 3.26L10.732 8l3.131 3.26L19.752 8l-6.561 6.963z"/>
              </svg>
            </button>
          </div>
        </div>
        <button class="qshell-fab-main" id="qshell-fab-main" onclick="qshell.toggleFab()">
          <span class="material-icons-round" id="qshell-fab-icon">chat</span>
        </button>
      </div>
    `);

    // ── DRAWER ──
    document.body.insertAdjacentHTML('beforeend', `
      <div id="qshell-drawer-overlay" onclick="qshell.closeDrawer()"></div>
      <div id="qshell-drawer">
        <div class="qshell-drawer-header">
          <div class="qshell-drawer-logo-wrap">
            <img class="qshell-drawer-logo-img" src="https://qorvexbd.com/logo.png" alt="QORVEX"
              onerror="this.style.display='none'" />
          </div>
          <div class="qshell-drawer-brand">QORVEX <span>Technology BD</span></div>
          <div class="qshell-drawer-sub">Innovating Bangladesh's Future</div>
        </div>
        <div class="qshell-drawer-body">
          <div class="qshell-drawer-section">
            <span class="qvx-bn">মেনু</span>
            <span class="qvx-en">Menu</span>
          </div>
          <button class="qshell-drawer-row" id="qshell-drw-home"
            onclick="qshell.drawerNav('https://qorvexbd.com/app/','qshell-nav-home')">
            <div class="qshell-active-stripe"></div>
            <span class="material-icons-round">home</span>
            <span class="qshell-row-label qvx-bn">হোম</span>
            <span class="qshell-row-label qvx-en">Home</span>
          </button>
          <button class="qshell-drawer-row" id="qshell-drw-about"
            onclick="qshell.drawerNav('https://qorvexbd.com/app/about.html',null)">
            <div class="qshell-active-stripe"></div>
            <span class="material-icons-round">info</span>
            <span class="qshell-row-label qvx-bn">আমাদের সম্পর্কে</span>
            <span class="qshell-row-label qvx-en">About Us</span>
          </button>
          <button class="qshell-drawer-row" id="qshell-drw-services"
            onclick="qshell.drawerNav('https://qorvexbd.com/app/services.html','qshell-nav-services')">
            <div class="qshell-active-stripe"></div>
            <span class="material-icons-round">hub</span>
            <span class="qshell-row-label qvx-bn">সেবাসমূহ</span>
            <span class="qshell-row-label qvx-en">Services</span>
          </button>
          <button class="qshell-drawer-row" id="qshell-drw-projects"
            onclick="qshell.drawerNav('https://qorvexbd.com/app/projects.html','qshell-nav-projects')">
            <div class="qshell-active-stripe"></div>
            <span class="material-icons-round">science</span>
            <span class="qshell-row-label qvx-bn">প্রজেক্ট</span>
            <span class="qshell-row-label qvx-en">Projects</span>
          </button>
          <button class="qshell-drawer-row" id="qshell-drw-products"
            onclick="qshell.drawerNav('https://qorvexbd.com/app/products.html','qshell-nav-products')">
            <div class="qshell-active-stripe"></div>
            <span class="material-icons-round">inventory_2</span>
            <span class="qshell-row-label qvx-bn">প্রোডাক্টস</span>
            <span class="qshell-row-label qvx-en">Products</span>
          </button>
          <button class="qshell-drawer-row" id="qshell-drw-research"
            onclick="qshell.drawerNav('https://qorvexbd.com/app/research.html',null)">
            <div class="qshell-active-stripe"></div>
            <span class="material-icons-round">biotech</span>
            <span class="qshell-row-label qvx-bn">রিসার্চ</span>
            <span class="qshell-row-label qvx-en">Research</span>
          </button>
          <button class="qshell-drawer-row" id="qshell-drw-apps"
            onclick="qshell.drawerNav('https://qorvexbd.com/app/app.html',null)">
            <div class="qshell-active-stripe"></div>
            <span class="material-icons-round">apps</span>
            <span class="qshell-row-label qvx-bn">অ্যাপ্লিকেশন্স</span>
            <span class="qshell-row-label qvx-en">Applications</span>
          </button>

          <div class="qshell-drawer-div"></div>
          <div class="qshell-drawer-section">
            <span class="qvx-bn">অ্যাকাউন্ট</span>
            <span class="qvx-en">Account</span>
          </div>
          <button class="qshell-drawer-row"
            onclick="qshell.drawerNav('https://qorvexbd.com/app/cart.html',null)">
            <div class="qshell-active-stripe"></div>
            <span class="material-icons-round">shopping_cart</span>
            <span class="qshell-row-label qvx-bn">কার্ট</span>
            <span class="qshell-row-label qvx-en">Cart</span>
          </button>
          <button class="qshell-drawer-row"
            onclick="qshell.drawerNav('https://qorvexbd.com/app/orders.html',null)">
            <div class="qshell-active-stripe"></div>
            <span class="material-icons-round">receipt_long</span>
            <span class="qshell-row-label qvx-bn">অর্ডার হিস্ট্রি</span>
            <span class="qshell-row-label qvx-en">Order History</span>
          </button>
          <button class="qshell-drawer-row"
            onclick="qshell.drawerNav('https://qorvexbd.com/app/profile.html',null)">
            <div class="qshell-active-stripe"></div>
            <span class="material-icons-round">manage_accounts</span>
            <span class="qshell-row-label qvx-bn">প্রোফাইল</span>
            <span class="qshell-row-label qvx-en">Profile</span>
          </button>

          <div class="qshell-drawer-div"></div>
          <div class="qshell-drawer-section">
            <span class="qvx-bn">সরাসরি</span>
            <span class="qvx-en">Direct</span>
          </div>
          <button class="qshell-drawer-row" id="qshell-drw-team"
            onclick="qshell.drawerNav('https://qorvexbd.com/app/team.html',null)">
            <div class="qshell-active-stripe"></div>
            <span class="material-icons-round">people</span>
            <span class="qshell-row-label qvx-bn">টিম মেম্বার</span>
            <span class="qshell-row-label qvx-en">Team Members</span>
          </button>
          <button class="qshell-drawer-row" id="qshell-drw-careers"
            onclick="qshell.drawerNav('https://qorvexbd.com/app/career.html',null)">
            <div class="qshell-active-stripe"></div>
            <span class="material-icons-round">work</span>
            <span class="qshell-row-label qvx-bn">ক্যারিয়ার</span>
            <span class="qshell-row-label qvx-en">Careers</span>
          </button>
          <button class="qshell-drawer-row" id="qshell-drw-contact"
            onclick="qshell.drawerNav('https://qorvexbd.com/app/contact.html','qshell-nav-contact')">
            <div class="qshell-active-stripe"></div>
            <span class="material-icons-round">mail</span>
            <span class="qshell-row-label qvx-bn">যোগাযোগ</span>
            <span class="qshell-row-label qvx-en">Contact</span>
          </button>

          <div class="qshell-drawer-div"></div>
          <div class="qshell-drawer-section">
            <span class="qvx-bn">যোগাযোগ করুন</span>
            <span class="qvx-en">Get in Touch</span>
          </div>
          <button class="qshell-drawer-row"
            onclick="qshell.openExternal('tel:+8801862360159');qshell.closeDrawer()">
            <div class="qshell-active-stripe"></div>
            <span class="material-icons-round">call</span>
            <span class="qshell-row-label">+88 01862360159</span>
          </button>
          <button class="qshell-drawer-row"
            onclick="qshell.openExternal('https://wa.me/8801862360159');qshell.closeDrawer()">
            <div class="qshell-active-stripe"></div>
            <span class="material-icons-round">chat</span>
            <span class="qshell-row-label">WhatsApp</span>
          </button>
          <button class="qshell-drawer-row"
            onclick="qshell.openExternal('mailto:info@qorvexbd.com');qshell.closeDrawer()">
            <div class="qshell-active-stripe"></div>
            <span class="material-icons-round">alternate_email</span>
            <span class="qshell-row-label">info@qorvexbd.com</span>
          </button>
        </div>

        <!-- Language Switcher -->
        <div class="qshell-lang-wrap">
          <div class="qshell-lang-title">
            <span class="qvx-bn">ভাষা পরিবর্তন</span>
            <span class="qvx-en">Language</span>
          </div>
          <div class="qshell-lang-toggle">
            <button class="qshell-lang-btn ${lang === 'bn' ? 'active' : ''}"
              id="qshell-lang-bn" onclick="qshell.setLang('bn')">
              🇧🇩 বাংলা
            </button>
            <button class="qshell-lang-btn ${lang === 'en' ? 'active' : ''}"
              id="qshell-lang-en" onclick="qshell.setLang('en')">
              🇬🇧 English
            </button>
          </div>
        </div>

        <div class="qshell-drawer-footer">
          &copy; 2026 QORVEX Technology BD &mdash; Rangpur, Bangladesh
        </div>
      </div>
    `);

    // ── SNACKBAR ──
    document.body.insertAdjacentHTML('beforeend', `
      <div id="qshell-snackbar">
        <div id="qshell-snackbar-msg">লোড হচ্ছে...</div>
        <div class="qshell-snackbar-action" onclick="qshell.dismissSnack()">
          <span class="qvx-bn">ঠিক আছে</span>
          <span class="qvx-en">OK</span>
        </div>
      </div>
    `);
  }

  // ════════════════════════════════════════════════════════════════
  // ৪. Shell Logic
  // ════════════════════════════════════════════════════════════════
  function initLogic() {
    // Language apply
    applyLang(getLang());

    const currentUrl = window.location.href;
    const activeNavId = NAV_MAP[currentUrl] || NAV_MAP[currentUrl.replace(/\/$/, '')] || null;
    if (activeNavId) setNav(activeNavId);
    syncDrawer(currentUrl);

    // Auth button — Supabase session চেক (future)
    // এখন default: লগইন button দেখাবে
    // পরে: qshell.updateAuth(user) call করলে profile এ বদলাবে
  }

  function setNav(navId) {
    document.querySelectorAll('.qshell-nav-item').forEach(el => el.classList.remove('active'));
    if (navId) {
      const el = document.getElementById(navId);
      if (el) el.classList.add('active');
    }
  }

  function syncDrawer(url) {
    document.querySelectorAll('.qshell-drawer-row').forEach(el => el.classList.remove('active'));
    document.querySelectorAll('.qshell-drawer-row').forEach(btn => {
      const oc = btn.getAttribute('onclick') || '';
      if (url && oc.includes(`'${url}'`)) btn.classList.add('active');
    });
  }

  // ════════════════════════════════════════════════════════════════
  // ৫. Public API — window.qshell
  // ════════════════════════════════════════════════════════════════
  window.qshell = {

    navTo(url, navId) {
      window.location.href = url;
    },

    drawerNav(url, navId) {
      this.closeDrawer();
      setTimeout(() => { window.location.href = url; }, 260);
    },

    openExternal(url) {
      if (isExternal(url) || url.startsWith('tel:') || url.startsWith('mailto:') || url.startsWith('whatsapp:')) {
        window.location.href = url;
      } else {
        window.open(url, '_blank');
      }
    },

    // ── Drawer ──
    toggleDrawer() {
      document.getElementById('qshell-drawer').classList.toggle('open');
      document.getElementById('qshell-drawer-overlay').classList.toggle('open');
    },
    closeDrawer() {
      document.getElementById('qshell-drawer').classList.remove('open');
      document.getElementById('qshell-drawer-overlay').classList.remove('open');
    },

    // ── FAB ──
    toggleFab() {
      const btn   = document.getElementById('qshell-fab-main');
      const items = document.getElementById('qshell-fab-items');
      const icon  = document.getElementById('qshell-fab-icon');
      const open  = btn.classList.toggle('open');
      items.classList.toggle('open', open);
      icon.textContent = open ? 'close' : 'chat';
    },

    // ── Language switcher ──
    setLang(lang) {
      localStorage.setItem(_LANG_KEY, lang);
      applyLang(lang);
      // toggle active buttons
      document.getElementById('qshell-lang-bn').classList.toggle('active', lang === 'bn');
      document.getElementById('qshell-lang-en').classList.toggle('active', lang === 'en');
      this.showSnack(lang === 'bn' ? 'বাংলায় পরিবর্তিত হয়েছে ✓' : 'Switched to English ✓');
    },

    // ── Cart count — যেকোনো পেজ থেকে call করো ──
    // qshell.updateCartCount(3)
    updateCartCount(n) {
      const count = parseInt(n) || 0;
      // topbar badge
      const tb = document.getElementById('qshell-topbar-cart-badge');
      if (tb) {
        tb.textContent = count;
        tb.classList.toggle('visible', count > 0);
      }
      // bottom nav badge
      const bb = document.getElementById('qshell-botnav-cart-badge');
      if (bb) {
        bb.textContent = count;
        bb.classList.toggle('visible', count > 0);
      }
    },

    // ── Auth update — Supabase login হলে call করো ──
    // qshell.updateAuth({ name: 'Ariful', avatar: '...' }) → profile দেখাবে
    // qshell.updateAuth(null) → login button দেখাবে
    updateAuth(user) {
      const btn = document.getElementById('qshell-topbar-auth');
      if (!btn) return;
      if (user) {
        btn.innerHTML = `
          <span class="material-icons-round">account_circle</span>
          <span style="max-width:80px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">
            ${user.name || 'Profile'}
          </span>
        `;
        btn.onclick = () => this.navTo('https://qorvexbd.com/app/profile.html', '');
      } else {
        btn.innerHTML = `
          <span class="material-icons-round">person</span>
          <span class="qvx-bn">লগইন</span>
          <span class="qvx-en">Login</span>
        `;
        btn.onclick = () => this.navTo('https://qorvexbd.com/app/login.html', '');
        applyLang(getLang()); // re-apply lang for new elements
      }
    },

    // ── Share ──
    shareApp() {
      if (navigator.share) {
        navigator.share({ title: 'QORVEX Technology BD', url: 'https://qorvexbd.com' });
      } else {
        navigator.clipboard?.writeText('https://qorvexbd.com');
        this.showSnack(getLang() === 'bn' ? 'লিংক কপি হয়েছে!' : 'Link copied!');
      }
    },

    // ── Snackbar ──
    showSnack(msg) {
      const el = document.getElementById('qshell-snackbar');
      document.getElementById('qshell-snackbar-msg').textContent = msg;
      el.classList.add('show');
      clearTimeout(this._snkTimer);
      this._snkTimer = setTimeout(() => el.classList.remove('show'), 2400);
    },
    dismissSnack() {
      document.getElementById('qshell-snackbar').classList.remove('show');
    },
  };

  // ── Zoom block ──
  document.addEventListener('touchstart', function(e) {
    if (e.touches.length > 1) e.preventDefault();
  }, { passive: false });

  let _lastTouch = 0;
  document.addEventListener('touchend', function(e) {
    const target = e.target;
    const inShell =
      target.closest('#qshell-top-bar') ||
      target.closest('#qshell-bottom-nav') ||
      target.closest('#qshell-fab-container') ||
      target.closest('#qshell-drawer');
    if (!inShell) return;
    const now = Date.now();
    if (now - _lastTouch <= 300) e.preventDefault();
    _lastTouch = now;
  }, { passive: false });

  window.addEventListener('contextmenu', function(e) {
    const tag = e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    e.preventDefault();
  }, { passive: false });

  // ════════════════════════════════════════════════════════════════
  // ৬. INIT
  // ════════════════════════════════════════════════════════════════
  function init() {
    injectHead();
    injectHTML();
    initLogic();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
