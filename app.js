/* Ascend Node Quad v1.9 — MQTT কন্ট্রোল পেজ
 * টপিক: qvx/AscendNodeQuad-<MAC>/{status,state,cmd,ack}
 * ব্রাউজার থেকে EMQX Cloud-এ WebSocket TLS (8084) দিয়ে কানেক্ট হয়। */

const MQTT_HOST = 'q6f1fda8.ala.asia-southeast1.emqxsl.com';
const WSS_URL   = `wss://${MQTT_HOST}:8084/mqtt`;
const PATTERNS  = ['Classic Beep', 'Heavy Sleeper', 'Escalating Pulse', 'Rapid Burst', 'Gentle Wake'];
const DAY_LABELS = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহ', 'শুক্র', 'শনি']; // bit0 = Sun
const LS_KEY = 'qvx_quad_conn';

const $ = (id) => document.getElementById(id);
let client = null;
let base = '';
let state = null;
let stateAt = 0;
let devOnline = false;
const dirty = { auto: false, cool: false, pr: false, alarms: {} };

/* ───────── টুলস ───────── */
function toast(msg, err = false) {
  const t = $('toast');
  t.textContent = msg;
  t.className = 'toast' + (err ? ' err' : '');
  t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (t.hidden = true), 2500);
}
function fmtSec(s) {
  s = Math.max(0, Math.round(s));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0');
}
function normalizeId(v) {
  v = v.trim().replace(/[:\-\s]/g, (c) => (c === '-' ? '-' : '')); // কোলন/স্পেস বাদ
  if (/^AscendNodeQuad-/i.test(v)) return 'AscendNodeQuad-' + v.split('-').pop().toUpperCase();
  return 'AscendNodeQuad-' + v.toUpperCase();
}

/* ───────── কানেক্ট ───────── */
function connect() {
  const dev = $('inDevice').value, pass = $('inPass').value;
  // ইউজারনেম ফাঁকা থাকলে ডিভাইসের ClientID-ই ইউজারনেম (ফার্মওয়্যারের মতো)
  const user = $('inUser').value.trim() || (dev.trim() ? normalizeId(dev) : '');
  if (!dev.trim() || !user || !pass) return toast('Device ID, ইউজারনেম ও পাসওয়ার্ড দাও', true);

  const id = normalizeId(dev);
  base = `qvx/${id}`;

  if ($('inRemember').checked) {
    localStorage.setItem(LS_KEY, JSON.stringify({ dev, user, pass }));
  } else {
    localStorage.removeItem(LS_KEY);
  }

  if (client) client.end(true);
  setConn('সংযোগ হচ্ছে…', false);

  client = mqtt.connect(WSS_URL, {
    clientId: 'qvx-web-' + Math.random().toString(16).slice(2, 10),
    username: user,
    password: pass,
    clean: true,
    reconnectPeriod: 4000,
    connectTimeout: 10000,
  });

  client.on('connect', () => {
    setConn('ব্রোকার: যুক্ত', true);
    $('btnConnect').hidden = true;
    $('btnDisconnect').hidden = false;
    client.subscribe([`${base}/status`, `${base}/state`, `${base}/ack`], { qos: 1 }, (err, granted) => {
      if (err) return toast('সাবস্ক্রাইব ব্যর্থ: ' + err.message, true);
      if ((granted || []).some((g) => g.qos === 128)) {
        toast('সাবস্ক্রাইব অনুমতি নেই (EMQX ACL চেক করো)', true);
      }
    });
  });
  client.on('reconnect', () => setConn('পুনরায় সংযোগ…', false));
  client.on('close', () => { setConn('ব্রোকার: বিচ্ছিন্ন', false); setDevice(false); });
  client.on('error', (e) => toast('MQTT ত্রুটি: ' + (e.message || e), true));

  client.on('message', (topic, payload) => {
    const msg = payload.toString();
    if (topic === `${base}/status`) {
      setDevice(msg === 'online');
    } else if (topic === `${base}/state`) {
      try { state = JSON.parse(msg); stateAt = Date.now(); render(); } catch (_) {}
    } else if (topic === `${base}/ack`) {
      try {
        const a = JSON.parse(msg);
        if (a.ok) toast('✓ ' + a.cmd);
        else toast(`${a.cmd}: ${a.err || 'ব্যর্থ'}`, true);
      } catch (_) {}
    }
  });
}
function disconnect() {
  if (client) client.end(true);
  client = null; state = null;
  $('btnConnect').hidden = false;
  $('btnDisconnect').hidden = true;
  setConn('ব্রোকার: বিচ্ছিন্ন', false);
  setDevice(false);
}
function setConn(text, ok) {
  const p = $('connPill');
  p.textContent = text;
  p.className = 'pill ' + (ok ? 'on' : 'off');
}
function setDevice(online) {
  devOnline = online;
  const p = $('devPill');
  p.textContent = online ? 'ডিভাইস: অনলাইন' : 'ডিভাইস: অফলাইন';
  p.className = 'pill ' + (online ? 'on' : 'off');
  $('panel').classList.toggle('locked', !online);
}

/* ───────── কমান্ড ───────── */
function send(obj) {
  if (!client || !client.connected) return toast('ব্রোকারে যুক্ত নেই', true);
  if (!devOnline) return toast('ডিভাইস অফলাইন', true);
  obj.reqId = Math.random().toString(36).slice(2, 8);
  client.publish(`${base}/cmd`, JSON.stringify(obj), { qos: 1 });
}

/* ───────── UI তৈরি (একবারই) ───────── */
function buildRelays() {
  const box = $('relays');
  for (let i = 1; i <= 4; i++) {
    const d = document.createElement('div');
    d.className = 'relay';
    d.id = 'relay' + i;
    d.innerHTML = `
      <div class="relay-head">
        <div><div class="relay-name">L${i}</div><div class="relay-state" id="rs${i}">বন্ধ</div></div>
        <label class="switch"><input type="checkbox" id="rt${i}"><span></span></label>
      </div>
      <div class="timer-line" id="rtl${i}"></div>
      <div class="timer-set">
        <input type="number" id="rmin${i}" min="1" max="1440" placeholder="মিনিট">
        <button class="sm" data-timer="${i}">টাইমার</button>
        <button class="sm ghost" data-cancel="${i}">বাতিল</button>
      </div>`;
    box.appendChild(d);

    $('rt' + i).addEventListener('change', (e) => {
      send({ cmd: 'set_relay', relay: i, state: e.target.checked });
    });
  }
  box.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.timer) {
      const i = +t.dataset.timer, m = parseFloat($('rmin' + i).value);
      if (!(m > 0) || m > 1440) return toast('১–১৪৪০ মিনিট দাও', true);
      send({ cmd: 'set_timer', relay: i, seconds: Math.round(m * 60) });
    } else if (t.dataset.cancel) {
      send({ cmd: 'set_timer', relay: +t.dataset.cancel, seconds: 0 });
    }
  });
}

function buildAlarms() {
  const box = $('alarms');
  for (let i = 1; i <= 5; i++) {
    const d = document.createElement('div');
    d.className = 'alarm';
    d.id = 'alarm' + i;
    d.innerHTML = `
      <div class="alarm-head">
        <b>অ্যালার্ম ${i}</b>
        <label class="switch"><input type="checkbox" id="aen${i}"><span></span></label>
      </div>
      <div class="alarm-grid">
        <label>সময় <input type="time" id="at${i}"></label>
        <label>প্যাটার্ন
          <select id="ap${i}">${PATTERNS.map((n, k) => `<option value="${k}">${n}</option>`).join('')}</select>
        </label>
      </div>
      <label class="chk" style="margin-top:8px"><input type="checkbox" id="acr${i}"> ক্রেজি মোড (L1 চালু করে)</label>
      <div class="days" id="ad${i}">
        ${DAY_LABELS.map((n, b) => `<div class="day" data-bit="${b}">${n}</div>`).join('')}
      </div>
      <div class="row">
        <button class="primary sm" data-save="${i}">সেভ</button>
        <button class="sm" data-prev="${i}">প্রিভিউ</button>
      </div>`;
    box.appendChild(d);

    d.addEventListener('input', () => (dirty.alarms[i] = true));
    d.querySelector('.days').addEventListener('click', (e) => {
      const el = e.target.closest('.day');
      if (el) { el.classList.toggle('sel'); dirty.alarms[i] = true; }
    });
  }
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.save) saveAlarm(+b.dataset.save);
    if (b.dataset.prev) {
      const i = +b.dataset.prev;
      if (b.dataset.on) {
        send({ cmd: 'preview_pattern', stop: true });
        b.dataset.on = ''; b.textContent = 'প্রিভিউ';
      } else {
        send({ cmd: 'preview_pattern', p: +$('ap' + i).value });
        b.dataset.on = '1'; b.textContent = 'থামাও';
        setTimeout(() => { b.dataset.on = ''; b.textContent = 'প্রিভিউ'; }, 5000);
      }
    }
  });
}
function saveAlarm(i) {
  let days = 0;
  $('ad' + i).querySelectorAll('.day.sel').forEach((el) => (days |= 1 << +el.dataset.bit));
  if (!days) return toast('অন্তত একটা দিন বাছাই করো', true);
  const t = $('at' + i).value;
  if (!t) return toast('সময় দাও', true);
  send({
    cmd: 'set_alarm', id: i, t,
    en: $('aen' + i).checked,
    crazy: $('acr' + i).checked,
    p: +$('ap' + i).value,
    days,
  });
  dirty.alarms[i] = false;
}

function buildAuto() {
  const box = $('autoRows');
  for (let i = 1; i <= 4; i++) {
    const r = document.createElement('div');
    r.className = 'auto-row';
    r.innerHTML = `
      <label class="chk"><input type="checkbox" id="ae${i}"> L${i}</label>
      <label>চালু <input type="time" id="aon${i}"></label>
      <label>বন্ধ <input type="time" id="aoff${i}"></label>`;
    box.appendChild(r);
  }
  box.addEventListener('input', () => (dirty.auto = true));
}

/* ───────── রেন্ডার ───────── */
function render() {
  const s = state;
  if (!s) return;

  $('stTime').textContent = s.time || '--';
  $('stWifi').textContent = s.wifiConnected ? 'যুক্ত' : 'নেই';
  $('stRssi').textContent = s.rssi == null ? '--' : s.rssi + ' dBm';
  $('stFw').textContent = 'v' + s.fw;

  // রিলে
  for (let i = 1; i <= 4; i++) {
    const on = !!s.r[i - 1];
    $('relay' + i).classList.toggle('on', on);
    $('rt' + i).checked = on;
    $('rs' + i).textContent = on ? 'চালু' : 'বন্ধ';
  }

  // অ্যালার্ম ব্যানার
  $('ringBanner').hidden = !s.alarmRinging;
  if (s.alarmRinging) $('ringText').textContent = `অ্যালার্ম ${s.alarmRingId} বাজছে`;

  // আপডেট ব্যানার
  const showUpd = s.updateAvailable || s.updateInProgress;
  $('updBanner').hidden = !showUpd;
  if (showUpd) {
    $('updText').textContent = s.updateInProgress
      ? 'আপডেট ইনস্টল হচ্ছে… ডিভাইস বন্ধ করো না'
      : `নতুন ফার্মওয়্যার v${s.latestVersion}` + (s.updateNotes ? ' — ' + s.updateNotes : '');
    $('btnUpdate').hidden = s.updateInProgress;
  }

  // অ্যালার্ম স্লট
  (s.alarms || []).forEach((a) => {
    const i = a.id;
    $('alarm' + i).classList.toggle('ringing', s.alarmRinging && s.alarmRingId === i);
    if (dirty.alarms[i]) return;
    $('aen' + i).checked = !!a.en;
    $('at' + i).value = a.t;
    $('ap' + i).value = a.p;
    $('acr' + i).checked = !!a.crazy;
    $('ad' + i).querySelectorAll('.day').forEach((el) =>
      el.classList.toggle('sel', !!(a.days & (1 << +el.dataset.bit))));
  });

  // অটো
  if (!dirty.auto) {
    for (let i = 1; i <= 4; i++) {
      $('ae' + i).checked = !!s.lAuto[i - 1];
      $('aon' + i).value = s.lOn[i - 1];
      $('aoff' + i).value = s.lOff[i - 1];
    }
  }

  // কুলডাউন
  if (!dirty.cool) {
    $('coolEn').checked = !!s.coolEn;
    $('coolRelay').value = s.coolRelay;
    $('coolRun').value = s.coolRun;
    $('coolOff').value = s.coolOff;
  }

  // পাওয়ার রিস্টোর
  if (!dirty.pr) {
    $('prEn').checked = !!s.powerRestoreEn;
    $('prStart').value = s.restoreWinStart;
    $('prEnd').value = s.restoreWinEnd;
  }

  $('beepEn').checked = !!s.beepEn;
  tick();
}

/* টাইমার/কুলডাউন কাউন্টডাউন (ডিভাইস শুধু বদলালে স্টেট পাঠায়, তাই লোকালি গুনছি) */
function tick() {
  if (!state) return;
  const el = (Date.now() - stateAt) / 1000;
  for (let i = 1; i <= 4; i++) {
    const t = state.t[i - 1];
    const line = $('rtl' + i);
    if (t > 0 && state.r[i - 1]) line.innerHTML = `বাকি: <b>${fmtSec(t - el)}</b>`;
    else line.textContent = '';
  }
  if (state.coolEn) {
    const ph = state.coolPhase === 'run' ? 'চলছে' : 'বিরতি';
    $('coolInfo').textContent = `L${state.coolRelay}: ${ph} — বাকি ${fmtSec(state.coolRem - el)}`;
  } else {
    $('coolInfo').textContent = '';
  }
}
setInterval(tick, 1000);

/* ───────── ইভেন্ট ───────── */
function bind() {
  $('btnConnect').onclick = connect;
  $('btnDisconnect').onclick = disconnect;
  $('btnDismiss').onclick = () => send({ cmd: 'dismiss_alarm' });
  $('btnUpdate').onclick = () => {
    if (confirm('ফার্মওয়্যার আপডেট ইনস্টল করবে?')) send({ cmd: 'install_update' });
  };
  $('btnRefresh').onclick = () => send({ cmd: 'get_state' });

  $('btnSaveAuto').onclick = () => {
    const c = { cmd: 'set_auto' };
    for (let i = 1; i <= 4; i++) {
      c[`l${i}e`] = $('ae' + i).checked;
      const on = $('aon' + i).value, off = $('aoff' + i).value;
      if (!on || !off) return toast(`L${i}-এর সময় দাও`, true);
      c[`l${i}on`] = on;
      c[`l${i}off`] = off;
    }
    send(c);
    dirty.auto = false;
  };

  ['coolEn', 'coolRelay', 'coolRun', 'coolOff'].forEach((id) =>
    $(id).addEventListener('input', () => (dirty.cool = true)));
  $('btnSaveCool').onclick = () => {
    const run = +$('coolRun').value, off = +$('coolOff').value;
    if (!(run >= 1 && run <= 65535 && off >= 1 && off <= 65535)) return toast('সেকেন্ড ১–৬৫৫৩৫ হতে হবে', true);
    send({ cmd: 'set_cooldown', en: $('coolEn').checked, relay: +$('coolRelay').value, run, off });
    dirty.cool = false;
  };

  ['prEn', 'prStart', 'prEnd'].forEach((id) =>
    $(id).addEventListener('input', () => (dirty.pr = true)));
  $('btnSavePr').onclick = () => {
    if (!$('prStart').value || !$('prEnd').value) return toast('শুরু ও শেষ সময় দাও', true);
    send({ cmd: 'set_power_restore', en: $('prEn').checked, start: $('prStart').value, end: $('prEnd').value });
    dirty.pr = false;
  };

  $('beepEn').onchange = (e) => send({ cmd: 'set_beep', en: e.target.checked });
}

/* ───────── শুরু ───────── */
buildRelays();
buildAlarms();
buildAuto();
bind();
setDevice(false);

try {
  const saved = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
  if (saved) {
    $('inDevice').value = saved.dev || '';
    $('inUser').value = saved.user || '';
    $('inPass').value = saved.pass || '';
  }
} catch (_) {}
