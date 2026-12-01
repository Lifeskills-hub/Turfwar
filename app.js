'use strict';
/* ================= TURF WARS – Phase 1 (single player vs AI, real GPS) ================= */
const TROOPS = {
  sword:  { name:'Swordsman', icon:'⚔️', food:10, gold:0, atk:10, def:10, strong:'archer', weak:'cav',    time:30 },
  archer: { name:'Archer',    icon:'🏹', food:12, gold:0, atk:9,  def:8,  strong:'cav',    weak:'sword',  time:40 },
  cav:    { name:'Cavalry',   icon:'🐎', food:15, gold:5, atk:13, def:8,  strong:'sword',  weak:'archer', time:50 },
  guard:  { name:'Guardian',  icon:'🛡️', food:20, gold:0, atk:4,  def:20, strong:null,     weak:null,     time:60 }
};
const ZT = {
  farm: { icon:'🌾', name:'Farm',      food:5, gold:0, pts:1, def:1 },
  mine: { icon:'⛏️', name:'Gold Mine', food:0, gold:4, pts:1, def:1 },
  fort: { icon:'🏰', name:'Fort',      food:0, gold:0, pts:1, def:1.25 },
  hq:   { icon:'🚩', name:'Flag HQ',   food:2, gold:2, pts:3, def:1.1 }
};
const STAR_MULT = [0, 1, 1.15, 1.3, 1.5];
const STAR_COST = [0, 0, 20, 50, 100];
const ZUP = [null, null, { gold:30, food:20 }, { gold:80, food:50 }, { gold:150, food:0 }];
const COLORS = { blue:'#3D8BFF', red:'#FF4D5E', neutral:'#8a94a8' };
const KEYS = Object.keys(TROOPS);
const SAVE = 'turfwars_save_v1', PROFILE = 'turfwars_profile_v1';

const $ = id => document.getElementById(id);
let S = null, P = null, map, meMarker, accCircle, layers = {}, demo = false;
let selZone = null, sendSel = new Set(), lastGood = null, watchId = null, battleTimers = [], following = true;

/* ---------- helpers ---------- */
const now = () => Date.now();
const emptyArmy = () => ({ sword:0, archer:0, cav:0, guard:0 });
const total = a => KEYS.reduce((s,k) => s + (a[k]||0), 0);
const rnd = (a,b) => a + Math.random()*(b-a);
const fmt = ms => { const s = Math.max(0, Math.ceil(ms/1000)); return String(Math.floor(s/60)).padStart(2,'0') + ':' + String(s%60).padStart(2,'0'); };
function dist(a, b) {
  const R = 6371000, r = Math.PI/180;
  const dLat = (b.lat-a.lat)*r, dLng = (b.lng-a.lng)*r;
  const h = Math.sin(dLat/2)**2 + Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dLng/2)**2;
  return 2*R*Math.asin(Math.sqrt(h));
}
function offset(lat, lng, dx, dy) {
  return { lat: lat + dy/111320, lng: lng + dx/(111320*Math.cos(lat*Math.PI/180)) };
}
let toastT;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 3000); }
function vib(ms) { if (navigator.vibrate) navigator.vibrate(ms); }

/* ---------- profile (persistent XP) ---------- */
function loadProfile() {
  try { P = JSON.parse(localStorage.getItem(PROFILE)); } catch(e) {}
  if (!P) P = { name:'Commander', xp:0, level:1, distance:0, captures:0, defences:0, matches:0 };
}
function saveProfile() { localStorage.setItem(PROFILE, JSON.stringify(P)); }
const xpNeed = L => Math.round(100 * Math.pow(L, 1.3));
function addXP(n) {
  P.xp += n;
  while (P.xp >= xpNeed(P.level)) { P.xp -= xpNeed(P.level); P.level++; toast('⭐ Level up! You are now Level ' + P.level); vib(200); }
  saveProfile();
}

/* ---------- new match ---------- */
function newMatch(lat, lng) {
  const zones = [];
  if (CFG.zones && CFG.zones.length) {
    CFG.zones.forEach((z,i) => zones.push(makeZone(i, z.name, z.type, z.lat, z.lng, z.owner || 'neutral')));
  } else {
    const types = ['hq','farm','mine','fort','farm','mine','hq','farm','mine','fort','farm','mine'];
    const n = Math.max(4, CFG.autoZoneCount), sp = CFG.autoZoneSpread;
    for (let i = 0; i < n; i++) {
      let p;
      if (i === 0) p = offset(lat, lng, 25, 25);                 // blue HQ near you
      else if (i === 6 || (i === n-1 && n < 7)) p = offset(lat, lng, -sp*0.9, -sp*0.9); // red HQ far away
      else { const ang = (i/n)*Math.PI*2 + rnd(-.3,.3), r = rnd(sp*0.35, sp); p = offset(lat, lng, Math.cos(ang)*r, Math.sin(ang)*r); }
      const type = (i === 6 || (i === n-1 && n < 7)) ? 'hq' : types[i % types.length];
      const owner = i === 0 ? 'blue' : (type === 'hq' ? 'red' : (Math.random() < .3 ? 'red' : 'neutral'));
      zones.push(makeZone(i, null, type, p.lat, p.lng, owner));
    }
  }
  S = {
    started: now(), endsAt: now() + CFG.matchMinutes*60000, over: false,
    food: CFG.start.food, gold: CFG.start.gold, energy: CFG.energyMax, energyAt: now(),
    troops: Object.assign(emptyArmy(), CFG.start.troops), stars: { sword:1, archer:1, cav:1, guard:1 },
    queue: [], zones, score: { blue:0, red:0 }, lastMinute: now(), lastAI: now(), kitAt: 0,
    me: { lat, lng }, walked: 0, demo
  };
  P.matches++; saveProfile(); save();
}
function makeZone(i, name, type, lat, lng, owner) {
  const g = emptyArmy();
  if (owner === 'red') { g.sword = Math.round(rnd(3,7)); g.guard = Math.round(rnd(1,3)); g.archer = Math.round(rnd(0,3)); }
  if (owner === 'neutral') { g.guard = Math.round(rnd(1,4)); }
  if (owner === 'blue') { g.guard = 3; }
  if (type === 'hq' && owner === 'red') g.guard += 4;
  return { id:'z'+i, name: name || (ZT[type].name + ' ' + String.fromCharCode(65+i)), type, lat, lng, owner, level:1, garrison:g, shieldUntil:0 };
}
function save() { if (S) localStorage.setItem(SAVE, JSON.stringify(S)); }
function loadSave() { try { const s = JSON.parse(localStorage.getItem(SAVE)); return s && !s.over ? s : null; } catch(e) { return null; } }

/* ---------- map ---------- */
function initMap() {
  // Singapore OneMap (SLA) basemap – free, no API key. Attribution is REQUIRED by OneMap terms.
  const sw = L.latLng(1.144, 103.535), ne = L.latLng(1.494, 104.502);
  map = L.map('map', { zoomControl:false, attributionControl:true, minZoom:11, maxZoom:19,
    maxBounds: L.latLngBounds(sw, ne), maxBoundsViscosity: 1 }).setView([S.me.lat, S.me.lng], 18);
  L.tileLayer('https://www.onemap.gov.sg/maps/tiles/' + (CFG.mapStyle || 'Night') + '/{z}/{x}/{y}.png', {
    detectRetina: true, minZoom: 11, maxZoom: 19,
    /** DO NOT REMOVE the OneMap attribution below **/
    attribution: '<img src="https://www.onemap.gov.sg/web-assets/images/logo/om_logo.png" style="height:20px;width:20px;"/>&nbsp;<a href="https://www.onemap.gov.sg/" target="_blank" rel="noopener noreferrer">OneMap</a>&nbsp;&copy;&nbsp;contributors&nbsp;&#124;&nbsp;<a href="https://www.sla.gov.sg/" target="_blank" rel="noopener noreferrer">Singapore Land Authority</a>'
  }).addTo(map);
  accCircle = L.circle([S.me.lat, S.me.lng], { radius: 10, color:'#3D8BFF', weight:1, fillOpacity:.08 }).addTo(map);
  meMarker = L.marker([S.me.lat, S.me.lng], { icon: L.divIcon({ className:'', html:'<div class="me"></div>', iconSize:[26,26], iconAnchor:[13,13] }), zIndexOffset:1000 }).addTo(map);
  S.zones.forEach(drawZone);
  map.on('click', e => { if (demo) { moveMe(e.latlng.lat, e.latlng.lng, 5); } });
  map.on('dragstart', () => following = false);
}
function drawZone(z) {
  const c = COLORS[z.owner], shield = z.shieldUntil > now();
  const html = `<div class="zm ${shield?'shield':''}"><div class="e">${ZT[z.type].icon}</div><div class="l" style="border-color:${c};color:${c}">${z.name}${z.level>1?' ★'+z.level:''}</div></div>`;
  const icon = L.divIcon({ className:'', html, iconSize:[100,50], iconAnchor:[50,25] });
  if (!layers[z.id]) {
    const circle = L.circle([z.lat, z.lng], { radius: CFG.zoneRadius, color:c, weight:2, fillOpacity:.15, dashArray: z.owner==='neutral'?'6 6':null }).addTo(map);
    const mk = L.marker([z.lat, z.lng], { icon }).addTo(map);
    circle.on('click', () => openZone(z.id)); mk.on('click', () => openZone(z.id));
    layers[z.id] = { circle, mk };
  } else {
    layers[z.id].circle.setStyle({ color:c, dashArray: z.owner==='neutral'?'6 6':null });
    layers[z.id].mk.setIcon(icon);
  }
}

/* ---------- GPS ---------- */
function startGPS() {
  if (!('geolocation' in navigator)) { toast('GPS not supported – switching to demo mode'); demo = true; return; }
  watchId = navigator.geolocation.watchPosition(p => {
    const { latitude:lat, longitude:lng, accuracy } = p.coords;
    $('gpsInfo').textContent = 'GPS ±' + Math.round(accuracy) + ' m' + (accuracy > CFG.maxAccuracy ? ' (weak)' : '');
    S.accuracy = accuracy;
    moveMe(lat, lng, accuracy);
  }, err => {
    $('gpsInfo').textContent = 'GPS error: ' + err.message;
  }, { enableHighAccuracy:true, maximumAge:2000, timeout:15000 });
}
function moveMe(lat, lng, acc) {
  const p = { lat, lng, t: now() };
  if (demo) S.accuracy = 5;
  if (lastGood && (demo || acc <= CFG.maxAccuracy)) {
    const d = dist(lastGood, p), secs = Math.max(1, (p.t - lastGood.t)/1000);
    if (demo || d/secs <= CFG.maxSpeed) {
      if (d > 3) {
        const before = Math.floor(S.walked/50), beforeXP = Math.floor(S.walked/100);
        S.walked += d; P.distance += d;
        const gainF = Math.floor(S.walked/50) - before; if (gainF > 0) S.food += gainF;
        const gainX = Math.floor(S.walked/100) - beforeXP; if (gainX > 0) addXP(5*gainX);
      }
    }
  }
  if (demo || acc <= CFG.maxAccuracy) lastGood = p;
  S.me = { lat, lng };
  meMarker.setLatLng([lat, lng]); accCircle.setLatLng([lat, lng]).setRadius(Math.min(acc||5, 100));
  if (following) map.panTo([lat, lng], { animate:true });
  autoOpenNearby();
  if (selZone) renderZone();
  renderTop();
}
let lastAuto = null;
function autoOpenNearby() {
  const inside = S.zones.find(z => dist(S.me, z) <= CFG.zoneRadius);
  if (inside && inside.id !== lastAuto) { lastAuto = inside.id; openZone(inside.id); vib(60); }
  if (!inside) lastAuto = null;
}

/* ---------- game loop ---------- */
function tick() {
  if (!S || S.over) return;
  const t = now();
  // energy regen
  while (S.energy < CFG.energyMax && t - S.energyAt >= CFG.energyRegenSec*1000) { S.energy++; S.energyAt += CFG.energyRegenSec*1000; }
  if (S.energy >= CFG.energyMax) S.energyAt = t;
  // training queue
  S.queue = S.queue.filter(q => { if (t >= q.endsAt) { S.troops[q.type] += q.qty; toast('✅ ' + q.qty + ' ' + TROOPS[q.type].name + ' ready'); return false; } return true; });
  // per-minute income & score
  while (t - S.lastMinute >= 60000) {
    S.lastMinute += 60000;
    S.zones.forEach(z => {
      const m = 1 + 0.25*(z.level-1);
      if (z.owner === 'blue') { S.food += Math.round(ZT[z.type].food*m); S.gold += Math.round(ZT[z.type].gold*m); S.score.blue += ZT[z.type].pts; if (z.level >= 4) z.garrison.guard++; }
      if (z.owner === 'red') S.score.red += ZT[z.type].pts;
    });
    // underdog bonus
    const mine = S.zones.filter(z => z.owner==='blue').length;
    if (mine < S.zones.length*0.25) { S.food += 5; S.gold += 3; }
  }
  if (t - S.lastAI >= CFG.aiEverySec*1000) { S.lastAI = t; aiTurn(); }
  if (t >= S.endsAt) return endMatch();
  renderTop();
  if ($('troopPanel').classList.contains('on')) renderTroops();
  if (selZone) renderZone();
}
setInterval(tick, 1000);
setInterval(save, 5000);

/* ---------- simple red-team AI ---------- */
function aiTurn() {
  const elapsed = (now() - S.started)/60000;
  S.zones.filter(z => z.owner==='red').forEach(z => { z.garrison[Math.random()<.5?'sword':'guard'] += 1; });
  if (Math.random() < 0.45) {
    const targets = S.zones.filter(z => z.owner !== 'red' && z.shieldUntil < now());
    if (!targets.length) return;
    const z = targets[Math.floor(Math.random()*targets.length)];
    const army = { sword: Math.round(rnd(3,6)+elapsed/4), archer: Math.round(rnd(0,4)), cav: Math.round(rnd(0,3)+elapsed/8), guard:0 };
    const res = resolve(army, z, { sword:1, archer:1, cav:1, guard:1 });
    if (res.win) {
      const wasMine = z.owner === 'blue';
      z.owner = 'red'; z.garrison = res.survivors; z.level = Math.max(1, z.level-1); z.shieldUntil = now() + CFG.shieldSec*1000;
      S.score.red += 10;
      toast((wasMine ? '🚨 Red captured your ' : '🔴 Red took ') + z.name + '!'); if (wasMine) vib([100,50,100]);
    } else {
      z.garrison = res.defLeft;
      if (z.owner === 'blue') { P.defences++; addXP(15); toast('🛡️ ' + z.name + ' held off a red attack!'); }
    }
    drawZone(z);
  }
}

/* ---------- combat ---------- */
function frac(army) { const t = total(army) || 1; const f = {}; KEYS.forEach(k => f[k] = (army[k]||0)/t); return f; }
function power(army, vs, mode, stars) {
  const fv = frac(vs); let p = 0;
  KEYS.forEach(k => {
    const T = TROOPS[k], n = army[k]||0; if (!n) return;
    let m = 1;
    if (T.strong) m += 0.5*fv[T.strong];
    if (T.weak) m -= 0.25*fv[T.weak];
    p += n * (mode==='atk'?T.atk:T.def) * (STAR_MULT[stars[k]||1]) * m;
  });
  return p;
}
function scale(army, r) { const a = emptyArmy(); KEYS.forEach(k => a[k] = Math.floor((army[k]||0)*r)); return a; }
function resolve(army, z, stars) {
  const ap = power(army, z.garrison, 'atk', stars) * rnd(.9,1.1);
  const dp = power(z.garrison, army, 'def', { sword:1, archer:1, cav:1, guard:1 }) * ZT[z.type].def * (1 + 0.1*(z.level-1)) * rnd(.9,1.1);
  const win = ap > dp;
  let survivors = emptyArmy();
  if (win) { survivors = scale(army, Math.max(0.2, 1 - dp/ap)); if (!total(survivors)) { const k = KEYS.find(k => army[k]>0); survivors[k] = 1; } }
  return { win, ap, dp, survivors, defLeft: win ? emptyArmy() : scale(z.garrison, 0.7) };
}

/* ---------- zone sheet ---------- */
function openZone(id) {
  selZone = id; sendSel.clear(); closePanels();
  $('zoneSheet').classList.add('on'); renderZone();
}
function closeZone() { selZone = null; $('zoneSheet').classList.remove('on'); }
function canAct(z, archersOnly) {
  const d = dist(S.me, z), range = archersOnly ? CFG.archerRange : CFG.zoneRadius;
  const accOK = demo || (S.accuracy||999) <= CFG.maxAccuracy;
  return { d, inRange: d <= range, accOK };
}
function renderZone() {
  const z = S.zones.find(x => x.id === selZone); if (!z) return;
  const T = ZT[z.type];
  $('zIcon').textContent = T.icon; $('zName').textContent = z.name;
  const b = $('zBadge'); b.className = 'badge ' + z.owner; b.textContent = z.owner==='blue'?'YOURS':z.owner==='red'?'ENEMY':'NEUTRAL';
  const archersOnly = sendSel.size===1 && sendSel.has('archer');
  const st = canAct(z, archersOnly);
  $('zDist').textContent = st.inRange ? 'Within range · ' + Math.round(st.d) + ' m' : Math.round(st.d) + ' m away – walk closer';
  $('zGar').textContent = (z.owner==='blue' || P.level>=3) ? total(z.garrison) : '?';
  $('zLvl').textContent = z.level;
  $('zProd').textContent = [T.food?'🍖'+T.food:'', T.gold?'🪙'+T.gold:'', z.type==='fort'?'+25% def':''].filter(Boolean).join(' ') || '-';
  const sh = z.shieldUntil - now();
  $('zShield').classList.toggle('hidden', sh <= 0); if (sh > 0) $('zShield').textContent = '🛡️ Shielded for ' + fmt(sh);
  // troop chips
  const box = $('zTroops'); box.innerHTML = '';
  KEYS.forEach(k => {
    if (z.owner !== 'blue' && k === 'guard') return; // guardians defend only
    const n = S.troops[k]; const c = document.createElement('button');
    c.type = 'button'; c.className = 'chip' + (sendSel.has(k)?' sel':''); c.disabled = !n;
    c.textContent = TROOPS[k].icon + ' ×' + n;
    c.addEventListener('click', () => { sendSel.has(k) ? sendSel.delete(k) : sendSel.add(k); renderZone(); });
    box.appendChild(c);
  });
  const btn = $('zAction'), up = $('zUpgrade');
  const army = emptyArmy(); sendSel.forEach(k => army[k] = S.troops[k]);
  if (z.owner === 'blue') {
    $('zHint').textContent = 'Station troops here to defend';
    btn.className = 'btn'; btn.textContent = '🛡️ Reinforce';
    btn.disabled = !st.inRange || !st.accOK || !total(army);
    up.classList.remove('hidden');
    const c = ZUP[z.level+1];
    if (c) { up.textContent = `⬆ Upgrade to Lv ${z.level+1} (🪙${c.gold}${c.food?' 🍖'+c.food:''})`; up.disabled = !st.inRange || S.gold < c.gold || S.food < c.food; }
    else { up.textContent = 'Max level'; up.disabled = true; }
  } else {
    $('zHint').textContent = 'Choose troops to send (costs ' + CFG.attackCost + ' ⚡)';
    up.classList.add('hidden'); btn.className = 'btn atk';
    let label = '⚔️ Attack';
    if (sh > 0) label = '🛡️ Shielded'; else if (!st.inRange) label = 'Walk closer (' + Math.round(st.d) + ' m)';
    else if (!st.accOK) label = 'GPS too weak'; else if (S.energy < CFG.attackCost) label = 'Not enough energy';
    btn.textContent = label;
    btn.disabled = sh > 0 || !st.inRange || !st.accOK || S.energy < CFG.attackCost || !total(army);
  }
}
$('zClose').addEventListener('click', closeZone);
$('zAction').addEventListener('click', () => {
  const z = S.zones.find(x => x.id === selZone); if (!z) return;
  const army = emptyArmy(); sendSel.forEach(k => { army[k] = S.troops[k]; });
  if (!total(army)) return;
  if (z.owner === 'blue') {
    KEYS.forEach(k => { z.garrison[k] += army[k]; S.troops[k] -= army[k]; });
    addXP(10); toast('🛡️ Reinforced ' + z.name); sendSel.clear(); renderZone(); drawZone(z); return;
  }
  if (S.energy < CFG.attackCost) return;
  S.energy -= CFG.attackCost;
  KEYS.forEach(k => S.troops[k] -= army[k]);
  const defBefore = Object.assign({}, z.garrison);
  const res = resolve(army, z, S.stars);
  playBattle(army, defBefore, res, z);
});
$('zUpgrade').addEventListener('click', () => {
  const z = S.zones.find(x => x.id === selZone); const c = z && ZUP[z.level+1]; if (!c) return;
  if (S.gold < c.gold || S.food < c.food) return;
  if (z.level+1 === 4 && S.zones.some(o => o.owner==='blue' && o.level>=4)) return toast('Only one Stronghold per team');
  S.gold -= c.gold; S.food -= c.food; z.level++; drawZone(z); renderZone(); renderTop(); toast('⬆ ' + z.name + ' is now Lv ' + z.level);
});

/* ---------- battle animation ---------- */
function icons(army, max) { let s = ''; KEYS.forEach(k => { const n = Math.min(army[k]||0, 3); s += TROOPS[k].icon.repeat(n); }); return s || '·'; }
function T(f, ms) { battleTimers.push(setTimeout(f, ms)); }
function playBattle(army, def, res, z) {
  lastBattle = [army, res, z]; pendingFinish = null;
  const ov = $('battle'), A = $('sideA'), D = $('sideD'), r = $('result'), tag = $('tag');
  closeZone();
  A.textContent = icons(army); D.textContent = icons(def);
  A.style.transform = 'translateX(-130%)'; D.style.transform = 'translateX(130%)';
  $('barA').style.width = '100%'; $('barD').style.width = '100%';
  r.className = 'result'; r.innerHTML = ''; tag.style.opacity = 0; $('btnSkip').textContent = 'Skip';
  ov.classList.add('show');
  // counter callout
  const fd = frac(def); let call = '⚔️ Even fight';
  for (const k of KEYS) { const s = TROOPS[k].strong; if (army[k] && s && fd[s] > .3) { call = TROOPS[k].icon + ' vs ' + TROOPS[s].icon + ' ×1.5'; break; } }
  if (z.type === 'fort') call = '🏰 Fort defence +25%';
  T(() => { A.style.transform = 'none'; D.style.transform = 'none'; }, 60);
  T(() => { tag.textContent = call; tag.style.opacity = 1; }, 900);
  T(() => { tag.style.opacity = 0; A.style.transform = 'translateX(45%)'; D.style.transform = 'translateX(-45%)'; }, 1700);
  T(() => {
    const fl = $('flash'); fl.style.transition = 'none'; fl.style.opacity = .8; ov.classList.add('shake'); vib(120);
    requestAnimationFrame(() => { fl.style.transition = 'opacity .4s'; fl.style.opacity = 0; });
    const ratio = Math.min(res.ap, res.dp) / Math.max(res.ap, res.dp);
    $(res.win ? 'barD' : 'barA').style.width = '0%';
    $(res.win ? 'barA' : 'barD').style.width = Math.round((1-ratio)*100 + 10) + '%';
  }, 2300);
  T(() => finishBattle(army, res, z), 3100);
}
let pendingFinish = null, lastBattle = null;
function finishBattle(army, res, z) {
  if (pendingFinish === z) return; pendingFinish = z;
  battleTimers.forEach(clearTimeout); battleTimers = [];
  const ov = $('battle'), r = $('result');
  ov.classList.remove('shake'); $('sideA').style.transform = 'none'; $('sideD').style.transform = 'none';
  if (res.win) {
    const loot = 15 + z.level*10;
    z.owner = 'blue'; z.garrison = res.survivors; z.level = Math.max(1, z.level-1); z.shieldUntil = now() + CFG.shieldSec*1000;
    S.gold += loot; S.food += 10; S.score.blue += 10 + (z.type==='hq'?40:0);
    P.captures++; addXP(20 + (z.type==='hq'?30:0));
    $('sideD').textContent = ''; $('barD').style.width = '0%';
    r.innerHTML = '🚩 ZONE CAPTURED!<small>+' + loot + ' 🪙 · +10 🍖 · +' + (20 + (z.type==='hq'?30:0)) + ' XP</small>';
    drawZone(z);
  } else {
    z.garrison = res.defLeft;
    $('sideA').textContent = ''; $('barA').style.width = '0%';
    r.innerHTML = '🛡️ DEFENDED<small>Your troops fell. Train more or try a counter unit!</small>';
  }
  r.classList.add('on'); $('btnSkip').textContent = 'Continue'; renderTop(); save();
}
$('btnSkip').addEventListener('click', () => {
  if (!$('result').classList.contains('on') && lastBattle) { finishBattle(...lastBattle); return; }
  $('battle').classList.remove('show'); pendingFinish = null; lastBattle = null;
});

/* ---------- troops panel ---------- */
function renderTroops() {
  const list = $('troopList'); list.innerHTML = '';
  KEYS.forEach(k => {
    const t = TROOPS[k], st = S.stars[k], locked = false;
    const row = document.createElement('div'); row.className = 'trow';
    const cost = '🍖' + (t.food*5) + (t.gold ? ' 🪙' + (t.gold*5) : '');
    const nextStar = STAR_COST[st+1];
    row.innerHTML = `<div class="ic">${t.icon}</div><div class="info"><b>${t.name}</b> <span class="stars">${'★'.repeat(st)}</span>
      <div class="mu small">×${S.troops[k]} · ${t.strong ? 'Strong vs ' + TROOPS[t.strong].icon : 'Defence only, 2× def'}</div></div>`;
    const train = document.createElement('button'); train.type = 'button'; train.className = 'mini';
    train.textContent = 'Train 5 · ' + cost;
    train.disabled = locked || S.food < t.food*5 || S.gold < t.gold*5 || S.queue.length >= 3;
    train.addEventListener('click', () => trainTroop(k, 5));
    const upg = document.createElement('button'); upg.type = 'button'; upg.className = 'mini';
    upg.textContent = nextStar ? '★' + (st+1) + ' · 🪙' + nextStar : 'MAX';
    upg.disabled = !nextStar || S.gold < nextStar || (st+1 === 3 && !S.zones.some(z => z.owner==='blue' && z.type==='mine'));
    upg.title = st+1 === 3 ? 'Needs a Gold Mine' : '';
    upg.addEventListener('click', () => { if (!nextStar || S.gold < nextStar) return; S.gold -= nextStar; S.stars[k]++; toast(t.icon + ' ' + t.name + ' upgraded to ★' + S.stars[k]); renderTroops(); renderTop(); });
    const col = document.createElement('div'); col.style.cssText = 'display:flex;flex-direction:column;gap:6px';
    col.append(train, upg); row.appendChild(col); list.appendChild(row);
  });
  const q = $('queueBox'); q.innerHTML = S.queue.length ? '<div class="mu small" style="margin-top:10px">Training queue (max 3)</div>' : '';
  S.queue.forEach(x => {
    const pct = 100 * (1 - (x.endsAt - now()) / (x.dur));
    q.innerHTML += `<div class="q"><span>${TROOPS[x.type].icon} ${x.qty} ${TROOPS[x.type].name}</span><span>${fmt(x.endsAt-now())}</span></div><div class="prog"><i style="width:${Math.max(0,Math.min(100,pct))}%"></i></div>`;
  });
  const noArmy = !total(S.troops) && !S.queue.length;
  $('btnKit').classList.toggle('hidden', !noArmy);
  $('btnKit').disabled = now() - S.kitAt < 60000;
}
function trainTroop(k, n) {
  const t = TROOPS[k]; if (S.food < t.food*n || S.gold < t.gold*n || S.queue.length >= 3) return;
  S.food -= t.food*n; S.gold -= t.gold*n;
  const speed = S.stars[k] >= 3 ? 0.8 : 1;
  const dur = t.time*1000*speed*(n/5)*2; // 5 units ≈ 1–2 min
  const startAt = S.queue.length ? S.queue[S.queue.length-1].endsAt : now();
  S.queue.push({ type:k, qty:n, endsAt: startAt + dur, dur: (startAt + dur) - now() });
  toast('⏳ Training ' + n + ' ' + t.name); renderTroops(); renderTop();
}
$('btnKit').addEventListener('click', () => { S.troops.sword += 5; S.kitAt = now(); toast('🎁 5 Swordsmen joined you'); renderTroops(); });

/* ---------- team panel ---------- */
function renderTeam() {
  const mine = S.zones.filter(z => z.owner==='blue').length, red = S.zones.filter(z => z.owner==='red').length;
  $('teamBox').innerHTML = `
    <div class="kv"><span>Commander</span><b>${P.name} · Lv ${P.level}</b></div>
    <div class="kv"><span>XP</span><b>${P.xp} / ${xpNeed(P.level)}</b></div>
    <div class="kv"><span>🔵 Blue zones</span><b>${mine} / ${S.zones.length}</b></div>
    <div class="kv"><span>🔴 Red zones</span><b>${red}</b></div>
    <div class="kv"><span>Walked this match</span><b>${Math.round(S.walked)} m</b></div>
    <div class="kv"><span>Total captures / defences</span><b>${P.captures} / ${P.defences}</b></div>
    <div class="kv"><span>Score</span><b style="color:#3D8BFF">${S.score.blue}</b> vs <b style="color:#FF4D5E">${S.score.red}</b></div>`;
}

/* ---------- top / nav ---------- */
function renderTop() {
  if (!S) return;
  $('rFood').textContent = S.food; $('rGold').textContent = S.gold;
  $('rEnergy').textContent = S.energy + '/' + CFG.energyMax; $('rTime').textContent = fmt(S.endsAt - now());
  $('sBlue').textContent = S.score.blue; $('sRed').textContent = S.score.red;
}
function closePanels() { document.querySelectorAll('.panel').forEach(p => p.classList.remove('on')); }
document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => { closePanels(); setTab('map'); }));
function setTab(t) {
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  closePanels();
  if (t === 'troops') { closeZone(); renderTroops(); $('troopPanel').classList.add('on'); }
  if (t === 'team') { closeZone(); renderTeam(); $('teamPanel').classList.add('on'); }
}
document.querySelectorAll('#nav button').forEach(b => b.addEventListener('click', () => setTab(b.dataset.tab)));
$('btnCenter').addEventListener('click', () => { following = true; map.panTo([S.me.lat, S.me.lng]); });

/* ---------- end ---------- */
function endMatch() {
  if (S.over) return; S.over = true; save();
  const win = S.score.blue >= S.score.red;
  addXP(win ? 40 : 20);
  $('endTitle').textContent = win ? '🏆 VICTORY!' : '💪 Good fight!';
  $('endStats').innerHTML = `<p class="mu">Blue ${S.score.blue} – Red ${S.score.red}</p>
    <div class="kv"><span>Zones held</span><b>${S.zones.filter(z=>z.owner==='blue').length}</b></div>
    <div class="kv"><span>Distance walked</span><b>${Math.round(S.walked)} m</b></div>
    <div class="kv"><span>XP bonus</span><b>+${win?40:20}</b></div>`;
  $('endScreen').classList.add('show');
}
$('btnEnd').addEventListener('click', () => { if (confirm('End this match now?')) endMatch(); });
$('btnNew').addEventListener('click', () => { localStorage.removeItem(SAVE); location.reload(); });

/* ---------- start ---------- */
function begin(useDemo, resume) {
  demo = useDemo;
  const nm = $('nameIn').value.trim(); if (nm) { P.name = nm.slice(0,16); saveProfile(); }
  $('start').classList.remove('show');
  if (resume) { S = resume; demo = !!S.demo; initMap(); if (!demo) startGPS(); else $('gpsInfo').textContent = 'DEMO: tap map to move'; renderTop(); return; }
  const inSG = (lat,lng) => lat>1.144 && lat<1.494 && lng>103.535 && lng<104.502;
  const go = (lat, lng) => { if (!inSG(lat,lng)) { toast('Outside Singapore – using default campus point'); lat = 1.3796; lng = 103.6957; } newMatch(lat, lng); initMap(); renderTop(); if (!demo) startGPS(); else $('gpsInfo').textContent = 'DEMO: tap map to move'; toast('Walk to a zone to capture it!'); };
  if (demo) {
    const fallback = () => go(1.3796, 103.6957); // default point – change to your campus
    if (navigator.geolocation) navigator.geolocation.getCurrentPosition(p => go(p.coords.latitude, p.coords.longitude), fallback, { timeout:5000 });
    else fallback();
  } else {
    $('gpsInfo').textContent = 'Getting your location…';
    navigator.geolocation.getCurrentPosition(p => go(p.coords.latitude, p.coords.longitude),
      e => { alert('Location needed: ' + e.message + '\nAllow location access, or use Demo mode.'); $('start').classList.add('show'); },
      { enableHighAccuracy:true, timeout:15000 });
  }
}
loadProfile();
$('nameIn').value = P.name === 'Commander' ? '' : P.name;
const saved = loadSave(); if (saved) $('btnResume').classList.remove('hidden');
$('btnStart').addEventListener('click', () => begin(false));
$('btnDemo').addEventListener('click', () => begin(true));
$('btnResume').addEventListener('click', () => begin(!!saved.demo, saved));
