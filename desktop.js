/* QORVEX Home — desktop shim. Loaded in <head> of every page, before app.js. */
(function () {
  var D = window.qvxDesktop; // exposed by preload.js inside the Electron app (absent in a plain browser)
  document.documentElement.classList.add('qvx-desktop');

  // Desktop is not a phone: no Android bridge, but sign-in must still use the custom-scheme redirect
  // inside Electron (Google blocks embedded browsers), so Electron gets a tiny Capacitor-style stub.
  if (D && !window.Capacitor) {
    window.Capacitor = { Plugins: { Browser: { open: function (o) { D.openExternal(o && o.url); } } } };
  }

  // Deep link (com.qorvex.home://auth-callback?code=…) forwarded by the main process
  if (D && D.onAuthCallback) {
    D.onAuthCallback(function (url) {
      var t = setInterval(function () {
        if (window.QVX && QVX.auth && QVX.auth.handleCallback) {
          clearInterval(t);
          Promise.resolve(QVX.auth.handleCallback(url)).then(function () { location.href = 'home.html'; }, function () {});
        }
      }, 150);
      setTimeout(function () { clearInterval(t); }, 15000);
    });
  }

  // Android-only features have no desktop equivalent: hide them
  function hideAndroidOnly() {
    var css = document.createElement('style');
    css.textContent =
      'a[href="tilesmanager.html"],[onclick*="tilesmanager.html"]{display:none!important}' +
      '[data-android-only]{display:none!important}';
    document.head.appendChild(css);
  }
  hideAndroidOnly();

  // Keyboard shortcuts: Alt+1..5 jump between the main sections, Alt+Left goes back
  var pages = ['home.html', 'devices.html', 'myhub.html', 'user.html', 'app-settings.html'];
  document.addEventListener('keydown', function (e) {
    if (!e.altKey || e.ctrlKey || e.metaKey) return;
    var n = parseInt(e.key, 10);
    if (n >= 1 && n <= 5) { e.preventDefault(); location.href = pages[n - 1]; }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); history.back(); }
  });
})();
