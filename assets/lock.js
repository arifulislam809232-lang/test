/* ============================================================================
   lock.js
   QORVEX Technology BD — Ascend Node Pro
   ----------------------------------------------------------------------------
   এই স্ক্রিপ্টটি পিঞ্চ-জুম, ডাবল-ট্যাপ জুম, রাইট-ক্লিক (কনটেক্সট মেনু),
   টেক্সট সিলেকশন এবং ড্র্যাগ বন্ধ করে দেয় — যাতে অ্যাপটি নেটিভ অ্যাপের
   মতো ফিল দেয়।

   ব্যবহার: dashboard.html, settings.html, remote.html — প্রতিটার
   </body>-এর ঠিক আগে এই লাইনটা যোগ করুন:

     <script src="lock.js"></script>

   এটা কোনো external dependency ছাড়াই কাজ করে, তাই যেকোনো জায়গায় বসানো যায়
   (মাথায় বা শেষে) — তবে </body>-এর আগে বসানোই ভালো অভ্যাস।
   ============================================================================ */

(function () {
  'use strict';

  // ── পিঞ্চ-জুম (gesture events, মূলত Safari/iOS) ─────────────────────────
  document.addEventListener('gesturestart', function (e) { e.preventDefault(); });
  document.addEventListener('gesturechange', function (e) { e.preventDefault(); });
  document.addEventListener('gestureend', function (e) { e.preventDefault(); });

  // পিঞ্চ/ডাবল-ট্যাপ জুম এখন CSS-এ (touch-action: pan-x pan-y, theme.css) — আগের non-passive
  // touchmove/touchend লিসেনার স্ক্রলে ল্যাগ দিত (প্রতিটা টাচে JS-এর জন্য অপেক্ষা), তাই সরানো হয়েছে।

  // ── কীবোর্ড জুম (Ctrl/Cmd + '+' / '-' / '0', Ctrl + স্ক্রল হুইল) ────────
  document.addEventListener('keydown', function (e) {
    const ctrlOrCmd = e.ctrlKey || e.metaKey;
    if (ctrlOrCmd && ['+', '-', '=', '0'].includes(e.key)) {
      e.preventDefault();
    }
  }, { passive: false });

  document.addEventListener('wheel', function (e) {
    if (e.ctrlKey) e.preventDefault();
  }, { passive: false });

  // ── রাইট-ক্লিক / কনটেক্সট মেনু বন্ধ ──────────────────────────────────
  document.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  // ── টেক্সট সিলেকশন ও ড্র্যাগ বন্ধ ────────────────────────────────────
  // টেক্সট সিলেকশন বন্ধ এখন CSS-এ (user-select: none)
  document.addEventListener('dragstart', function (e) { e.preventDefault(); });

})();

/* ============================================================================
   নেটিভ Android পলিশ: Ripple + Haptic + Status bar sync
   একই lock.js-এ — dashboard.html, settings.html, remote.html সব জায়গায়
   স্বয়ংক্রিয়ভাবে কাজ করবে, কোনো HTML এডিট লাগবে না
   ============================================================================ */
(function () {
  'use strict';

  var RIPPLE_SELECTOR = '.btn, .icon-btn, .back-btn, .theme-swatch, .btn-primary, ' +
    '.btn-ghost-sm, .btn-connect, .btn-t, .primary-btn, .device-item, .feature-item, ' +
    '.more-toggle, .modal-close, .status, .manual-toggle, .dashboard-trigger';

  function haptic() {
    try {
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate(10);
      }
    } catch (e) {}
  }

  function spawnRipple(el, x, y) {
    el.classList.add('qvx-ripple-host');
    var rect = el.getBoundingClientRect();
    var size = Math.max(rect.width, rect.height) * 1.6;
    var span = document.createElement('span');
    span.className = 'qvx-ripple';
    span.style.width = span.style.height = size + 'px';
    span.style.left = (x - rect.left - size / 2) + 'px';
    span.style.top = (y - rect.top - size / 2) + 'px';
    el.appendChild(span);
    span.addEventListener('animationend', function () { span.remove(); });
  }

  document.addEventListener('pointerdown', function (e) {
    var el = e.target.closest(RIPPLE_SELECTOR);
    if (!el || el.disabled) return;
    haptic();
    spawnRipple(el, e.clientX, e.clientY);
  }, { passive: true });

  // ── স্ট্যাটাস বার সিংক — থিম বদলালে <meta name="theme-color">-ও বদলে যাবে
  function ensureThemeColorMeta() {
    var meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'theme-color';
      document.head.appendChild(meta);
    }
    return meta;
  }

  function syncStatusBar() {
    var meta = ensureThemeColorMeta();
    var bg = getComputedStyle(document.documentElement).getPropertyValue('--bar-bg').trim() || getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
    if (bg) meta.setAttribute('content', bg);
  }

  syncStatusBar();
  new MutationObserver(syncStatusBar).observe(document.documentElement, {
    attributes: true, attributeFilter: ['data-theme', 'data-qvx-mode']
  });

})();
