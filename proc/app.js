/* Ascend Node Pro v10.00 — MQTT কন্ট্রোল পেজ
 * টপিক: qvx/AscendNodePro-<MAC>/{status,state,cmd,ack}
 * ব্রাউজার থেকে EMQX Cloud-এ WebSocket TLS (8084) দিয়ে কানেক্ট হয়।
 * Device name + MQTT password are read from the Supabase `linked_devices` table. */

const MQTT_HOST = 'q6f1fda8.ala.asia-southeast1.emqxsl.com';
const WSS_URL   = `wss://${MQTT_HOST}:8084/mqtt`;
const PATTERNS  = ['Classic Beep', 'Heavy Sleeper', 'Escalating Pulse', 'Rapid Burst', 'Gentle Wake'];
const DAY_LABELS = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহ', 'শুক্র', 'শনি']; // bit0 = Sun
const NUM_RELAYS = 2;
const RELAY_NAMES = ['লাইট', 'ফ্যান'];   // L1 = লাইট, L2 = ফ্যান (কুলডাউন শুধু L2-তে)
const LS_LAST = 'qvx_pro_last_device'; // শুধু ডিভাইস আইডি মনে রাখি, পাসওয়ার্ড নয়

/* Supabase (Main site) — anon key পাবলিক, সুরক্ষা RLS দিয়ে */
const SUPABASE_URL = 'https://ydiqmuwusriwjhgmvrpi.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlkaXFtdXd1c3Jpd2poZ212cnBpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODEzNDA1MDgsImV4cCI6MjA5NjkxNjUwOH0.uRVR42S9ugEQk5W4ivIZODFDa9lXp3j5rKnwvMhehkk';
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

/* Device source table (previously owned_items) */
const DEVICE_TABLE = 'linked_devices';

const $ = (id) => document.getElementById(id);
let client = null;
let base = '';
let state = null;
let stateAt = 0;
let devOnline = false;
let devices = [];
let currentUserId; // undefined = সেশন এখনো চেক হয়নি
let selectedItemId = null;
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
  if (/^AscendNodePro-/i.test(v)) return 'AscendNodePro-' + v.split('-').pop().toUpperCase();
  return 'AscendNodePro-' + v.toUpperCase();
}

/* ───────── কানেক্ট ───────── */
function connectDevice(item) {
  const id = normalizeId(item.device_name);  // ডিভাইস আইডি = MQTT ইউজারনেম (একই মান)
  const user = id;
  const pass = item.pass;
  if (!pass) return toast('এই ডিভাইসের পাসওয়ার্ড সেট করা নেই', true);

  if (client) { client.removeAllListeners(); client.end(true); client = null; }
  state = null;
  dirty.auto = dirty.cool = dirty.pr = false;
  dirty.alarms = {};
  setDevice(false);

  base = `qvx/${id}`;
  selectedItemId = item.id;
  try { localStorage.setItem(LS_LAST, item.id); } catch (_) {}
  markSelected();
  setConn('সংযোগ হচ্ছে…', false);

  const c = client = mqtt.connect(WSS_URL, {
    clientId: 'qvx-web-' + Math.random().toString(16).slice(2, 10),
    username: user,
    password: pass,
    clean: true,
    reconnectPeriod: 4000,
    connectTimeout: 10000,
  });

  c.on('connect', () => {
    if (c !== client) return;
    setConn('ব্রোকার: যুক্ত', true);
    $('btnDisconnect').hidden = false;
    c.subscribe([`${base}/status`, `${base}/state`, `${base}/ack`], { qos: 1 }, (err, granted) => {
      if (err) return toast('সাবস্ক্রাইব ব্যর্থ: ' + err.message, true);
      if ((granted || []).some((g) => g.qos === 128)) {
        toast('সাবস্ক্রাইব অনুমতি নেই (EMQX ACL চেক করো)', true);
      }
    });
  });
  c.on('reconnect', () => { if (c === client) setConn('পুনরায় সংযোগ…', false); });
  c.on('close', () => { if (c === client) { setConn('ব্রোকার: বিচ্ছিন্ন', false); setDevice(false); } });
  c.on('error', (e) => { if (c === client) toast('MQTT ত্রুটি: ' + (e.message || e), true); });

  c.on('message', (topic, payload) => {
    if (c !== client) return;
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
  if (client) { client.removeAllListeners(); client.end(true); }
  client = null; state = null; selectedItemId = null;
  markSelected();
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
  for (let i = 1; i <= NUM_RELAYS; i++) {
    const d = document.createElement('div');
    d.className = 'relay';
    d.id = 'relay' + i;
    d.innerHTML = `
      <div class="relay-head">
        <div><div class="relay-name">L${i} (${RELAY_NAMES[i - 1]})</div><div class="relay-state" id="rs${i}">বন্ধ</div></div>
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
  for (let i = 1; i <= NUM_RELAYS; i++) {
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
  for (let i = 1; i <= NUM_RELAYS; i++) {
    const on = !!s['r' + i];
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
    for (let i = 1; i <= NUM_RELAYS; i++) {
      $('ae' + i).checked = !!s['l' + i + 'Auto'];
      $('aon' + i).value = s['l' + i + 'On'];
      $('aoff' + i).value = s['l' + i + 'Off'];
    }
  }

  // কুলডাউন
  if (!dirty.cool) {
    $('coolEn').checked = !!s.l2CoolEn;
    $('coolRun').value = s.l2CoolRun;
    $('coolOff').value = s.l2CoolOff;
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
  for (let i = 1; i <= NUM_RELAYS; i++) {
    const t = state['t' + i];
    const line = $('rtl' + i);
    if (t > 0 && state['r' + i]) line.innerHTML = `বাকি: <b>${fmtSec(t - el)}</b>`;
    else line.textContent = '';
  }
  if (state.l2CoolEn) {
    const ph = state.l2CoolPhase === 'run' ? 'চলছে' : 'বিরতি';
    $('coolInfo').textContent = `L2 (ফ্যান): ${ph} — বাকি ${fmtSec(state.l2CoolRem - el)}`;
  } else {
    $('coolInfo').textContent = '';
  }
}
setInterval(tick, 1000);

/* ───────── ইভেন্ট ───────── */
function bind() {
  $('btnDisconnect').onclick = disconnect;
  $('btnGoogle').onclick = signInGoogle;
  $('btnSignOut').onclick = signOut;
  $('btnReload').onclick = loadDevices;
  $('btnDismiss').onclick = () => send({ cmd: 'dismiss_alarm' });
  $('btnUpdate').onclick = () => {
    if (confirm('ফার্মওয়্যার আপডেট ইনস্টল করবে?')) send({ cmd: 'install_update' });
  };
  $('btnRefresh').onclick = () => send({ cmd: 'get_state' });

  $('btnSaveAuto').onclick = () => {
    const c = { cmd: 'set_auto' };
    for (let i = 1; i <= NUM_RELAYS; i++) {
      c[`l${i}e`] = $('ae' + i).checked;
      const on = $('aon' + i).value, off = $('aoff' + i).value;
      if (!on || !off) return toast(`L${i}-এর সময় দাও`, true);
      c[`l${i}on`] = on;
      c[`l${i}off`] = off;
    }
    send(c);
    dirty.auto = false;
  };

  ['coolEn', 'coolRun', 'coolOff'].forEach((id) =>
    $(id).addEventListener('input', () => (dirty.cool = true)));
  $('btnSaveCool').onclick = () => {
    const run = +$('coolRun').value, off = +$('coolOff').value;
    if (!(run >= 1 && run <= 65535 && off >= 1 && off <= 65535)) return toast('সেকেন্ড ১–৬৫৫৩৫ হতে হবে', true);
    send({ cmd: 'set_cooldown', en: $('coolEn').checked, run, off });   // Pro-তে কুলডাউন শুধু L2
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

/* ───────── Google সাইন ইন ও ডিভাইস তালিকা ───────── */
async function signInGoogle() {
  const { error } = await sb.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: location.origin + location.pathname },
  });
  if (error) toast('সাইন ইন ব্যর্থ: ' + error.message, true);
}
async function signOut() {
  disconnect();
  await sb.auth.signOut();
}

// Pro ডিভাইস চেনা: "AscendNodePro-<MAC>" নাম, অথবা শুধু MAC হলে পণ্যের নামে "Pro" থাকতে হবে
// (শুধু MAC দেখে Quad/Pro আলাদা করা যায় না, তাই Quad ডিভাইস যাতে এই পেজে না আসে)
function isProDevice(d) {
  const n = d.device_name || '';
  if (/^AscendNodePro-/i.test(n)) return true;
  return /^[0-9A-F:]{12,17}$/i.test(n) && /pro/i.test(d.product_name || '');
}

/* Map a linked_devices row to the shape the rest of the page uses.
 * Fallback column names are accepted so a naming difference does not break the page. */
function mapLinkedRow(r) {
  return {
    id: r.id,
    device_name: r.device_name ?? r.device_id ?? null,
    pass: r.pass ?? r.password ?? null,
    product_name: r.product_name ?? r.device_type ?? '',
    status: r.status,
    sortAt: r.linked_at || r.created_at || '',
  };
}

async function loadDevices() {
  if (!currentUserId) return;
  $('devHint').textContent = 'ডিভাইস লোড হচ্ছে…';
  const { data, error } = await sb
    .from(DEVICE_TABLE)
    .select('*')
    .eq('user_id', currentUserId);     // only this user's linked devices (even for admins)
  if (error) {
    $('devHint').textContent = '';
    return toast('ডিভাইস লোড ব্যর্থ: ' + error.message, true);
  }
  devices = (data || [])
    .map(mapLinkedRow)
    .filter((d) => d.device_name && (d.status == null || d.status === 'active'))
    .filter(isProDevice)
    .sort((a, b) => String(b.sortAt).localeCompare(String(a.sortAt)));   // newest first
  renderDevices();

  // একটাই ডিভাইস থাকলে (বা আগেরবার যেটা ব্যবহার করেছিলে) অটো কানেক্ট
  if (!client && devices.length) {
    let last = null;
    try { last = localStorage.getItem(LS_LAST); } catch (_) {}
    const pick = devices.length === 1 ? devices[0] : devices.find((d) => String(d.id) === last);
    if (pick) connectDevice(pick);
  }
}

function renderDevices() {
  const box = $('devList');
  box.textContent = '';
  devices.forEach((d) => {
    const b = document.createElement('button');
    b.className = 'dev-item';
    b.dataset.id = d.id;
    b.disabled = !d.pass;
    const t = document.createElement('b');
    t.textContent = d.product_name || 'Ascend Node Pro';
    const s = document.createElement('small');
    s.textContent = d.device_name + (d.pass ? '' : ' — পাসওয়ার্ড সেট নেই');
    b.append(t, s);
    b.onclick = () => connectDevice(d);
    box.appendChild(b);
  });
  $('devHint').textContent = devices.length ? '' : 'এই অ্যাকাউন্টে কোনো Node Pro ডিভাইস পাওয়া যায়নি।';
  markSelected();
}
function markSelected() {
  document.querySelectorAll('.dev-item').forEach((el) =>
    el.classList.toggle('sel', el.dataset.id === String(selectedItemId)));
}

function onSession(session) {
  const uid = session ? session.user.id : null;
  if (uid === currentUserId && (uid === null || devices.length || $('devHint').textContent)) return; // একই ইউজার, আবার লোড লাগবে না
  currentUserId = uid;
  $('loginCard').hidden = !!uid;
  $('devCard').hidden = !uid;
  if (uid) {
    $('userEmail').textContent = session.user.email || '';
    setTimeout(loadDevices, 0);   // কলব্যাকের ভেতরে সরাসরি await করা যাবে না
  } else {
    devices = [];
    $('devList').textContent = '';
    disconnect();
  }
}
sb.auth.onAuthStateChange((_ev, session) => onSession(session));
