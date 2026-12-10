/* Qorvex Home — নেটিভ ব্রিজ শিম (অ্যাপ নিজে থেকে প্রতিটা HTML পেজের <head>-এ বসায়)
   • http/https fetch() → Android-এর HttpURLConnection দিয়ে যায় (CORS ও mixed-content বাধা নেই)
   • navigator.clipboard.writeText → নেটিভ ক্লিপবোর্ড */
(function () {
  if (window.__qvxNet || !window.QvxNative) return;
  window.__qvxNet = 1;
  var nf = window.fetch ? window.fetch.bind(window) : null, seq = 0, P = {};
  window.__qvxRes = function (id, o) { var p = P[id]; if (p) { delete P[id]; p(o); } };

  function mk(o) {
    var s = o.status, nb = (s === 101 || s === 204 || s === 205 || s === 304);
    return new Response(nb ? null : (o.body || ''), { status: s, headers: { 'content-type': o.type || 'text/plain' } });
  }

  window.fetch = function (input, init) {
    init = init || {};
    var url = typeof input === 'string' ? input : (input && input.url) || String(input);
    if (!/^https?:\/\//i.test(url) || url.indexOf(location.origin + '/') === 0) return nf(input, init);
    var method = String(init.method || (input && input.method) || 'GET').toUpperCase();
    var headers = {}, h = init.headers || (input && input.headers), k;
    if (h) {
      if (Array.isArray(h)) h.forEach(function (a) { headers[a[0]] = a[1]; });
      else if (typeof h.forEach === 'function') h.forEach(function (v, key) { headers[key] = v; });
      else for (k in h) headers[k] = h[k];
    }
    var body = init.body == null ? null : (typeof init.body === 'string' ? init.body : String(init.body));
    var sig = init.signal;
    return new Promise(function (resolve, reject) {
      if (sig && sig.aborted) { reject(new DOMException('Aborted', 'AbortError')); return; }
      var id = ++seq;
      function ab() { delete P[id]; try { QvxNative.cancel(id); } catch (e) {} reject(new DOMException('Aborted', 'AbortError')); }
      P[id] = function (o) {
        if (sig) sig.removeEventListener('abort', ab);
        if (o.error) reject(new TypeError('Failed to fetch')); else resolve(mk(o));
      };
      if (sig) sig.addEventListener('abort', ab);
      QvxNative.request(id, JSON.stringify({ m: method, u: url, h: headers, b: body, t: 30000 }));
    });
  };

  try {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: function (t) { try { QvxNative.copy(String(t)); return Promise.resolve(); } catch (e) { return Promise.reject(e); } } }
    });
  } catch (e) {}
})();
