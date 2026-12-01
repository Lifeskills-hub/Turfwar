'use strict';
/* ===== TURF WARS – Phase 1.2 (solo vs AI, GPS, OneMap, exploration, pickups, survivors return) ===== */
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
const PICK = { food:{ icon:'🍖', label:'Food' }, gold:{ icon:'🪙', label:'Gold' }, chest:{ icon:'🎁', label:'Supply chest' } };
const STAR_MULT = [0, 1, 1.15, 1.3, 1.5];
const STAR_COST = [0, 0, 20, 50, 100];
const ZUP = [null, null, { gold:30, food:20 }, { gold:80, food:50 }, { gold:150, food:0 }];
const COLORS = { blue:'#3D8BFF', red:'#FF4D5E', neutral:'#8a94a8' };
const KEYS = Object.keys(TROOPS);
const NAMES = ['Alpha','Bravo','Cobalt','Delta','Ember','Falcon','Granite','Harbor','Ivory','Jade','Kestrel','Lotus','Maple','Nova','Orchid','Pine','Quartz','Raven','Summit','Tiger','Umber','Vista','Willow','Xenon','Yarrow','Zenith'];
const SAVE = 'turfwars_save_v2', PROFILE = 'turfwars_profile_v1';

const $ = id => document.getElementById(id);
let S = null, P = null, map, meMarker, accCircle, layers = {}, pkLayers = {}, demo = false;
let selZone = null, sendSel = new Set(), lastGood = null, battleTimers = [], following = true;
let pendingFinish = null, lastBattle = null, lastAuto = null;

/* ---------- helpers ---------- */
const now = () => Date.now();
const emptyArmy = () => ({ sword:0, archer:0, cav:0, guard:0 });
const total = a => KEYS.reduce((s,k) => s + (a[k]||0), 0);
const rnd = (a,b) => a + Math.random()*(b-a);
const clamp = (v,a,b) => Math.max(a, Math.min(b, v));
const fmt = ms => { const s = Math.max(0, Math.ceil(ms/1000)); return String(Math.floor(s/60)).padStart(2,'0') + ':' + String(s%60).padStart(2,'0'); };
const armyText = a => KEYS.filter(k => a[k] > 0).map(k => a[k] + ' ' + TROOPS[k].icon).join('  ') || '0';
function dist(a, b) {
  const R = 6371000, r = Math.PI/180;
  const dLat = (b.lat-a.lat)*r, dLng = (b.lng-a.lng)*r;
  const h = Math.sin(dLat/2)**2 + Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dLng/2)**2;
  return 2*R*Math.asin(Math.sqrt(h));
}
function offset(lat, lng, dx, dy) { return { lat: lat + dy/111320, lng: lng + dx/(111320*Math.cos(lat*Math.PI/180)) }; }
function toXY(p) { const o = S.origin; return { x: (p.lng-o.lng)*111320*Math.cos(o.lat*Math.PI/180), y: (p.lat-o.lat)*111320 }; }
function seeded(seed) { let t = seed >>> 0; return () => { t += 0x6D2B79F5; let r = Math.imul(t ^ t>>>15, 1|t); r ^= r + Math.imul(r ^ r>>>7, 61|r); return ((r ^ r>>>14) >>> 0) / 4294967296; }; }
function hash(a, b, c) { let h = 2166136261 ^ a; h = Math.imul(h ^ b, 16777619); h = Math.imul(h ^ c, 16777619); return h >>> 0; }
let toastT;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 3000); }
function vib(ms) { if (navigator.vibrate) navigator.vibrate(ms); }
function pop(id) { const el = $(id).parentElement; el.classList.add('pop'); setTimeout(() => el.classList.remove('pop'), 250); }

/* ---------- profile ---------- */
function loadProfile() {
  try { P = JSON.parse(localStorage.getItem(PROFILE)); } catch(e) {}
  if (!P) P = { name:'Commander', xp:0, level:1, distance:0, captures:0, defences:0, matches:0, discovered:0 };
  P.discovered = P.discovered || 0;
}
function saveProfile() { localStorage.setItem(PROFILE, JSON.stringify(P)); }
const xpNeed = L => Math.round(100 * Math.pow(L, 1.3));
function addXP(n) {
  P.xp += n;
  while (P.xp >= xpNeed(P.level)) { P.xp -= xpNeed(P.level); P.level++; toast('⭐ Level up! You are now Level ' + P.level); vib(200); }
  saveProfile();
}

/* ---------- match setup ---------- */
function newMatch(lat, lng) {
  S = {
    started: now(), endsAt: now() + CFG.matchMinutes*60000, over: false,
    food: CFG.start.food, gold: CFG.start.gold, lastAttack: 0,
    troops: Object.assign(emptyArmy(), CFG.start.troops), stars: { sword:1, archer:1, cav:1, guard:1 },
    queue: [], zones: [], cells: {}, pickups: [], pkSeq: 0,
    score: { blue:0, red:0 }, lastMinute: now(), lastAI: now(), kitAt: 0,
    me: { lat, lng }, origin: { lat, lng }, seed: Math.floor(Math.random()*1e9), walked: 0, demo
  };
  (CFG.zones || []).forEach((z,i) => S.zones.push(makeZone('f'+i, z.name, z.type, z.lat, z.lng, z.owner || 'neutral', 0)));
  const home = offset(lat, lng, 20, 20);
  S.zones.push(makeZone('home', 'Blue Base', 'hq', home.lat, home.lng, 'blue', 0));
  S.cells[cellKey(home)] = 1;
  P.matches++; saveProfile();
  if (CFG.dynamicZones) explore(true);
  save();
}
function makeZone(id, name, type, lat, lng, owner, tier) {
  const g = emptyArmy(), t = 1 + tier;
  if (owner === 'red') { g.sword = Math.round(rnd(2,5)*t); g.guard = Math.round(rnd(1,2)*t); g.archer = Math.round(rnd(0,2)*t); }
  if (owner === 'neutral') g.guard = Math.round(rnd(1,3)*t);
  if (owner === 'blue') g.guard = 3;
  if (type === 'hq' && owner === 'red') g.guard += 4;
  return { id, name: name || ZT[type].name, type, lat, lng, owner, level:1, garrison:g, shieldUntil:0 };
}
function save() { if (S) localStorage.setItem(SAVE, JSON.stringify(S)); }
function loadSave() { try { const s = JSON.parse(localStorage.getItem(SAVE)); return s && !s.over ? s : null; } catch(e) { return null; } }

/* ---------- exploration ---------- */
function cellKey(p) { const q = toXY(p), c = CFG.cellSize; return Math.floor(q.x/c) + ',' + Math.floor(q.y/c); }
function explore(silent) {
  if (!CFG.dynamicZones) return;
  const c = CFG.cellSize, me = toXY(S.me), R = CFG.spawnRadius;
  const cx0 = Math.floor((me.x-R)/c), cx1 = Math.floor((me.x+R)/c), cy0 = Math.floor((me.y-R)/c), cy1 = Math.floor((me.y+R)/c);
  const fresh = [];
  for (let cx = cx0; cx <= cx1; cx++) for (let cy = cy0; cy <= cy1; cy++) {
    const key = cx + ',' + cy; if (S.cells[key]) continue;
    const centre = { x:(cx+.5)*c, y:(cy+.5)*c };
    if (Math.hypot(centre.x-me.x, centre.y-me.y) > R) continue;
    S.cells[key] = 1;
    const r = seeded(hash(S.seed, cx+50000, cy+50000));
    if (r() > CFG.zoneChance) continue;
    const pos = offset(S.origin.lat, S.origin.lng, (cx + .2 + r()*.6)*c, (cy + .2 + r()*.6)*c);
    if (S.zones.some(z => dist(z, pos) < CFG.zoneRadius*2.2)) continue;
    const dFromStart = Math.hypot(centre.x, centre.y);
    const tr = r(), type = tr < .35 ? 'farm' : tr < .65 ? 'mine' : tr < .85 ? 'fort' : 'hq';
    const owner = r() < Math.min(.75, .25 + dFromStart/1500) ? 'red' : 'neutral';
    const name = ZT[type].name + ' ' + NAMES[Math.floor(r()*NAMES.length)];
    const z = makeZone('c' + key, name, type, pos.lat, pos.lng, owner, Math.min(3, dFromStart/600));
    z.isNew = !silent; S.zones.push(z); fresh.push(z);
  }
  fresh.forEach(drawZone);
  if (fresh.length && !silent) { P.discovered += fresh.length; addXP(2*fresh.length); toast('🗺️ ' + fresh.length + ' new turf discovered!'); vib(40); }
}

/* ---------- pickups ---------- */
function spawnPickups() {
  const t = now();
  S.pickups = S.pickups.filter(p => { const keep = p.expires > t && dist(S.me, p) < CFG.pickupSpread*2.5; if (!keep) removePickup(p.id); return keep; });
  const near = S.pickups.filter(p => dist(S.me, p) < CFG.pickupSpread).length;
  for (let i = near; i < CFG.pickupsNearby; i++) {
    const ang = Math.random()*Math.PI*2, d = rnd(40, CFG.pickupSpread);
    const pos = offset(S.me.lat, S.me.lng, Math.cos(ang)*d, Math.sin(ang)*d);
    const r = Math.random(), type = r < .55 ? 'food' : r < .9 ? 'gold' : 'chest';
    const amt = type === 'food' ? Math.round(rnd(15,30)) : type === 'gold' ? Math.round(rnd(8,18)) : 0;
    const p = { id: 'p' + (++S.pkSeq), type, amt, lat: pos.lat, lng: pos.lng, expires: t + CFG.pickupLifeSec*1000*rnd(.7,1.3) };
    S.pickups.push(p); drawPickup(p);
  }
}
function drawPickup(p) {
  if (pkLayers[p.id] || !map) return;
  const mk = L.marker([p.lat, p.lng], { icon: L.divIcon({ className:'', html:`<div class="pk">${PICK[p.type].icon}</div>`, iconSize:[30,30], iconAnchor:[15,15] }) }).addTo(map);
  mk.on('click', () => { const d = dist(S.me, p); if (d <= CFG.pickupRadius) collect(p); else toast(PICK[p.type].icon + ' ' + PICK[p.type].label + ' – walk ' + Math.round(d - CFG.pickupRadius) + ' m closer'); });
  pkLayers[p.id] = mk;
}
function removePickup(id) { if (pkLayers[id]) { map.removeLayer(pkLayers[id]); delete pkLayers[id]; } }
function collect(p) {
  S.pickups = S.pickups.filter(x => x.id !== p.id); removePickup(p.id);
  if (p.type === 'food') { S.food += p.amt; pop('rFood'); toast('🍖 +' + p.amt + ' Food'); }
  if (p.type === 'gold') { S.gold += p.amt; pop('rGold'); toast('🪙 +' + p.amt + ' Gold'); }
  if (p.type === 'chest') { const k = KEYS[Math.floor(Math.random()*3)], n = Math.round(rnd(2,4)); S.troops[k] += n; S.food += 10; S.gold += 10; toast('🎁 Supply chest! +' + n + ' ' + TROOPS[k].icon + ' +10 🍖 +10 🪙'); }
  addXP(3); vib(50); renderTop();
}
function checkPickups() { S.pickups.slice().forEach(p => { if (dist(S.me, p) <= CFG.pickupRadius) collect(p); }); }

/* ---------- map (Singapore OneMap) ---------- */
function initMap() {
  const sw = L.latLng(1.144, 103.535), ne = L.latLng(1.494, 104.502);
  map = L.map('map', { zoomControl:false, attributionControl:true, minZoom:11, maxZoom:19, maxBounds: L.latLngBounds(sw, ne), maxBoundsViscosity: 1 }).setView([S.me.lat, S.me.lng], 18);
  L.tileLayer('https://www.onemap.gov.sg/maps/tiles/' + (CFG.mapStyle || 'Night') + '/{z}/{x}/{y}.png', {
    detectRetina: true, minZoom: 11, maxZoom: 19,
    /** DO NOT REMOVE the OneMap attribution below (OneMap Terms of Use) **/
    attribution: '<img src="https://www.onemap.gov.sg/web-assets/images/logo/om_logo.png" style="height:20px;width:20px;"/>&nbsp;<a href="https://www.onemap.gov.sg/" target="_blank" rel="noopener noreferrer">OneMap</a>&nbsp;&copy;&nbsp;contributors&nbsp;&#124;&nbsp;<a href="https://www.sla.gov.sg/" target="_blank" rel="noopener noreferrer">Singapore Land Authority</a>'
  }).addTo(map);
  accCircle = L.circle([S.me.lat, S.me.lng], { radius: 10, color:'#3D8BFF', weight:1, fillOpacity:.08 }).addTo(map);
  meMarker = L.marker([S.me.lat, S.me.lng], { icon: L.divIcon({ className:'', html:'<div class="me"></div>', iconSize:[26,26], iconAnchor:[13,13] }), zIndexOffset:1000 }).addTo(map);
  S.zones.forEach(drawZone); S.pickups.forEach(drawPickup);
  map.on('click', e => { if (demo) moveMe(e.latlng.lat, e.latlng.lng, 5); });
  map.on('dragstart', () => following = false);
}
function drawZone(z) {
  if (!map) return;
  const c = COLORS[z.owner], shield = z.shieldUntil > now();
  const html = `<div class="zm ${shield?'shield':''} ${z.isNew?'new':''}"><div class="e">${ZT[z.type].icon}</div><div class="l" style="border-color:${c};color:${c}">${z.name}${z.level>1?' ★'+z.level:''}</div></div>`;
  z.isNew = false;
  const icon = L.divIcon({ className:'', html, iconSize:[110,50], iconAnchor:[55,25] });
  if (!layers[z.id]) {
    const circle = L.circle([z.lat, z.lng], { radius: CFG.zoneRadius, color:c, weight:2, fillOpacity:.15, dashArray: z.owner==='neutral'?'6 6':null }).addTo(map);
    const mk = L.marker([z.lat, z.lng], { icon }).addTo(map);
    circle.on('click', () => openZone(z.id)); mk.on('click', () => openZone(z.id));
    layers[z.id] = { circle, mk };
  } else { layers[z.id].circle.setStyle({ color:c, dashArray: z.owner==='neutral'?'6 6':null }); layers[z.id].mk.setIcon(icon); }
}

/* ---------- GPS ---------- */
function startGPS() {
  if (!('geolocation' in navigator)) { toast('GPS not supported – switching to demo mode'); demo = true; return; }
  navigator.geolocation.watchPosition(p => {
    const { latitude:lat, longitude:lng, accuracy } = p.coords;
    $('gpsInfo').textContent = 'GPS ±' + Math.round(accuracy) + ' m' + (accuracy > CFG.maxAccuracy ? ' (weak)' : '');
    S.accuracy = accuracy; moveMe(lat, lng, accuracy);
  }, err => { $('gpsInfo').textContent = 'GPS error: ' + err.message; }, { enableHighAccuracy:true, maximumAge:2000, timeout:15000 });
}
function moveMe(lat, lng, acc) {
  const p = { lat, lng, t: now() };
  if (demo) S.accuracy = 5;
  const good = demo || acc <= CFG.maxAccuracy;
  if (lastGood && good) {
    const d = dist(lastGood, p), secs = Math.max(1, (p.t - lastGood.t)/1000);
    if ((demo || d/secs <= CFG.maxSpeed) && d > 3) {
      const before = Math.floor(S.walked/50), beforeXP = Math.floor(S.walked/100);
      S.walked += d; P.distance += d;
      const gF = Math.floor(S.walked/50) - before; if (gF > 0) S.food += gF;
      const gX = Math.floor(S.walked/100) - beforeXP; if (gX > 0) addXP(5*gX);
    }
  }
  if (good) lastGood = p;
  S.me = { lat, lng };
  meMarker.setLatLng([lat, lng]); accCircle.setLatLng([lat, lng]).setRadius(Math.min(acc||5, 100));
  if (following) map.panTo([lat, lng], { animate:true });
  if (good) { explore(false); spawnPickups(); checkPickups(); }
  autoOpenNearby();
  if (selZone) renderZone();
  renderTop();
}
function autoOpenNearby() {
  const inside = S.zones.find(z => dist(S.me, z) <= CFG.zoneRadius);
  if (inside && inside.id !== lastAuto) { lastAuto = inside.id; openZone(inside.id); vib(60); }
  if (!inside) lastAuto = null;
}

/* ---------- loop ---------- */
function tick() {
  if (!S || S.over) return;
  const t = now();
  S.queue = S.queue.filter(q => { if (t >= q.endsAt) { S.troops[q.type] += q.qty; toast('✅ ' + q.qty + ' ' + TROOPS[q.type].name + ' ready'); return false; } return true; });
  while (t - S.lastMinute >= 60000) {
    S.lastMinute += 60000;
    S.zones.forEach(z => {
      const m = 1 + 0.25*(z.level-1);
      if (z.owner === 'blue') { S.food += Math.round(ZT[z.type].food*m); S.gold += Math.round(ZT[z.type].gold*m); S.score.blue += ZT[z.type].pts; if (z.level >= 4) z.garrison.guard++; }
    });
    S.zones.filter(z => z.owner === 'red' && dist(S.me, z) < 800).forEach(z => S.score.red += ZT[z.type].pts);
    const mine = S.zones.filter(z => z.owner==='blue').length, inPlay = S.zones.filter(z => dist(S.me, z) < 800).length;
    if (mine < inPlay*0.25) { S.food += 5; S.gold += 3; }
  }
  if (t - S.lastAI >= CFG.aiEverySec*1000) { S.lastAI = t; aiTurn(); }
  if (S.pickups.some(p => p.expires < t)) spawnPickups();
  if (t >= S.endsAt) return endMatch();
  renderTop();
  if ($('troopPanel').classList.contains('on')) renderTroops();
  if (selZone) renderZone();
}
setInterval(tick, 1000);
setInterval(save, 5000);

/* ---------- red AI ---------- */
function aiTurn() {
  const elapsed = (now() - S.started)/60000;
  const local = S.zones.filter(z => dist(S.me, z) < 800);
  local.filter(z => z.owner==='red').forEach(z => { z.garrison[Math.random()<.5?'sword':'guard'] += 1; });
  if (Math.random() < 0.45) {
    const targets = local.filter(z => z.owner !== 'red' && z.shieldUntil < now());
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
    let m = 1; if (T.strong) m += 0.5*fv[T.strong]; if (T.weak) m -= 0.25*fv[T.weak];
    p += n * (mode==='atk'?T.atk:T.def) * STAR_MULT[stars[k]||1] * m;
  });
  return p;
}
// Remove `rate` of each troop type (rounded fairly), returns {kept, lost}
function casualties(army, rate) {
  const kept = emptyArmy(), lost = emptyArmy();
  KEYS.forEach(k => { const n = army[k]||0; const l = Math.min(n, Math.round(n*rate)); lost[k] = l; kept[k] = n - l; });
  return { kept, lost };
}
function resolve(army, z, stars) {
  const ap = power(army, z.garrison, 'atk', stars) * rnd(.9,1.1);
  const dp = power(z.garrison, army, 'def', { sword:1, archer:1, cav:1, guard:1 }) * ZT[z.type].def * (1 + 0.1*(z.level-1)) * rnd(.9,1.1);
  const win = ap > dp;
  if (win) {
    // closer fight = more losses (10%–80%)
    const rate = clamp(dp/ap, CFG.minLossWin, CFG.maxLossWin);
    const c = casualties(army, rate);
    if (!total(c.kept)) { const k = KEYS.find(k => army[k] > 0); c.kept[k] = 1; c.lost[k]--; }
    return { win, ap, dp, survivors: c.kept, lost: c.lost, defLeft: emptyArmy() };
  }
  // loss: some attackers retreat, defenders take damage
  const c = casualties(army, 1 - CFG.retreatShare);
  const defRate = clamp(ap/dp, 0.1, 0.7);
  return { win, ap, dp, survivors: c.kept, lost: c.lost, defLeft: casualties(z.garrison, defRate).kept };
}
// split survivors: a share stays to guard the captured zone, the rest return to the player
function splitGarrison(surv) {
  const stay = emptyArmy(), back = emptyArmy();
  KEYS.forEach(k => { const n = surv[k]||0; stay[k] = Math.floor(n*CFG.garrisonShare); back[k] = n - stay[k]; });
  if (!total(stay)) { const k = KEYS.find(k => back[k] > 0); if (k) { stay[k] = 1; back[k]--; } }
  return { stay, back };
}

/* ---------- zone sheet ---------- */
function openZone(id) { selZone = id; sendSel.clear(); closePanels(); $('zoneSheet').classList.add('on'); renderZone(); }
function closeZone() { selZone = null; $('zoneSheet').classList.remove('on'); }
function renderZone() {
  const z = S.zones.find(x => x.id === selZone); if (!z) return;
  const T = ZT[z.type];
  $('zIcon').textContent = T.icon; $('zName').textContent = z.name;
  const b = $('zBadge'); b.className = 'badge ' + z.owner; b.textContent = z.owner==='blue'?'YOURS':z.owner==='red'?'ENEMY':'NEUTRAL';
  const archersOnly = sendSel.size===1 && sendSel.has('archer');
  const d = dist(S.me, z), inRange = d <= (archersOnly ? CFG.archerRange : CFG.zoneRadius);
  const accOK = demo || (S.accuracy||999) <= CFG.maxAccuracy;
  $('zDist').textContent = inRange ? 'Within range · ' + Math.round(d) + ' m' : Math.round(d) + ' m away – walk closer';
  $('zGar').textContent = z.owner==='blue' ? armyText(z.garrison) : (P.level>=3 ? total(z.garrison) : '?');
  $('zLvl').textContent = z.level;
  $('zProd').textContent = [T.food?'🍖'+T.food:'', T.gold?'🪙'+T.gold:'', z.type==='fort'?'+25% def':''].filter(Boolean).join(' ') || '-';
  const sh = z.shieldUntil - now();
  $('zShield').classList.toggle('hidden', sh <= 0); if (sh > 0) $('zShield').textContent = '🛡️ Shielded for ' + fmt(sh);
  const box = $('zTroops'); box.innerHTML = '';
  KEYS.forEach(k => {
    if (z.owner !== 'blue' && k === 'guard') return;
    const n = S.troops[k], c = document.createElement('button');
    c.type = 'button'; c.className = 'chip' + (sendSel.has(k)?' sel':''); c.disabled = !n;
    c.textContent = TROOPS[k].icon + ' ×' + n;
    c.addEventListener('click', () => { sendSel.has(k) ? sendSel.delete(k) : sendSel.add(k); renderZone(); });
    box.appendChild(c);
  });
  const btn = $('zAction'), up = $('zUpgrade'), wd = $('zWithdraw');
  const army = emptyArmy(); sendSel.forEach(k => army[k] = S.troops[k]);
  if (z.owner === 'blue') {
    $('zHint').textContent = 'Station troops here to defend';
    btn.className = 'btn'; btn.textContent = '🛡️ Reinforce';
    btn.disabled = !inRange || !accOK || !total(army);
    wd.classList.remove('hidden'); wd.disabled = !inRange || total(z.garrison) <= 1;
    up.classList.remove('hidden');
    const c = ZUP[z.level+1];
    if (c) { up.textContent = `⬆ Upgrade to Lv ${z.level+1} (🪙${c.gold}${c.food?' 🍖'+c.food:''})`; up.disabled = !inRange || S.gold < c.gold || S.food < c.food; }
    else { up.textContent = 'Max level'; up.disabled = true; }
  } else {
    $('zHint').textContent = 'Choose troops to send · survivors come back to you';
    up.classList.add('hidden'); wd.classList.add('hidden'); btn.className = 'btn atk';
    const cd = S.lastAttack + CFG.actionCooldownSec*1000 - now();
    let label = '⚔️ Attack';
    if (sh > 0) label = '🛡️ Shielded'; else if (!inRange) label = 'Walk closer (' + Math.round(d) + ' m)';
    else if (!accOK) label = 'GPS too weak'; else if (cd > 0) label = 'Regrouping… ' + Math.ceil(cd/1000) + 's';
    btn.textContent = label;
    btn.disabled = sh > 0 || !inRange || !accOK || cd > 0 || !total(army);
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
  if (S.lastAttack + CFG.actionCooldownSec*1000 > now()) return;
  S.lastAttack = now();
  KEYS.forEach(k => S.troops[k] -= army[k]);   // troops march out (they come back after the battle)
  const defBefore = Object.assign({}, z.garrison);
  playBattle(army, defBefore, resolve(army, z, S.stars), z);
});
// take troops back out of your own zone (leaves 1 guard)
$('zWithdraw').addEventListener('click', () => {
  const z = S.zones.find(x => x.id === selZone); if (!z || z.owner !== 'blue' || total(z.garrison) <= 1) return;
  const keepK = KEYS.slice().sort((a,b) => TROOPS[b].def - TROOPS[a].def).find(k => z.garrison[k] > 0);
  const back = Object.assign({}, z.garrison); back[keepK]--;
  KEYS.forEach(k => { S.troops[k] += back[k]; z.garrison[k] -= back[k]; });
  toast('↩ ' + armyText(back) + ' rejoined your army'); renderZone(); renderTop();
});
$('zUpgrade').addEventListener('click', () => {
  const z = S.zones.find(x => x.id === selZone); const c = z && ZUP[z.level+1]; if (!c) return;
  if (S.gold < c.gold || S.food < c.food) return;
  if (z.level+1 === 4 && S.zones.some(o => o.owner==='blue' && o.level>=4)) return toast('Only one Stronghold per team');
  S.gold -= c.gold; S.food -= c.food; z.level++; drawZone(z); renderZone(); renderTop(); toast('⬆ ' + z.name + ' is now Lv ' + z.level);
});

/* ---------- battle animation ---------- */
function icons(army) { let s = ''; KEYS.forEach(k => { s += TROOPS[k].icon.repeat(Math.min(army[k]||0, 3)); }); return s || '·'; }
function T(f, ms) { battleTimers.push(setTimeout(f, ms)); }
function playBattle(army, def, res, z) {
  lastBattle = [army, res, z]; pendingFinish = null;
  const ov = $('battle'), A = $('sideA'), D = $('sideD'), r = $('result'), tag = $('tag');
  closeZone();
  A.textContent = icons(army); D.textContent = icons(def);
  A.style.transform = 'translateX(-130%)'; D.style.transform = 'translateX(130%)';
  $('barA').style.width = '100%'; $('barD').style.width = '100%';
  r.className = 'result'; r.innerHTML = ''; $('report').className = 'report'; $('report').innerHTML = '';
  tag.style.opacity = 0; $('btnSkip').textContent = 'Skip';
  ov.classList.add('show');
  const fd = frac(def); let call = '⚔️ Even fight';
  for (const k of KEYS) { const s = TROOPS[k].strong; if (army[k] && s && fd[s] > .3) { call = TROOPS[k].icon + ' vs ' + TROOPS[s].icon + ' ×1.5'; break; } }
  if (z.type === 'fort') call = '🏰 Fort defence +25%';
  T(() => { A.style.transform = 'none'; D.style.transform = 'none'; }, 60);
  T(() => { tag.textContent = call; tag.style.opacity = 1; }, 900);
  T(() => { tag.style.opacity = 0; A.style.transform = 'translateX(45%)'; D.style.transform = 'translateX(-45%)'; }, 1700);
  T(() => {
    const fl = $('flash'); fl.style.transition = 'none'; fl.style.opacity = .8; ov.classList.add('shake'); vib(120);
    requestAnimationFrame(() => { fl.style.transition = 'opacity .4s'; fl.style.opacity = 0; });
    const lostPct = total(res.lost) / Math.max(1, total(army));
    $('barA').style.width = Math.round((1 - lostPct)*100) + '%';
    $('barD').style.width = res.win ? '0%' : Math.round(100*total(res.defLeft)/Math.max(1,total(def))) + '%';
  }, 2300);
  T(() => finishBattle(army, res, z), 3100);
}
function finishBattle(army, res, z) {
  if (pendingFinish === z) return; pendingFinish = z;
  battleTimers.forEach(clearTimeout); battleTimers = [];
  const r = $('result'), rep = $('report');
  $('battle').classList.remove('shake'); $('sideA').style.transform = 'none'; $('sideD').style.transform = 'none';
  let rows = `<div class="kv"><span>Sent</span><b>${armyText(army)}</b></div>
              <div class="kv"><span>Lost</span><b class="l">${armyText(res.lost)}</b></div>`;
  if (res.win) {
    const { stay, back } = splitGarrison(res.survivors);
    KEYS.forEach(k => S.troops[k] += back[k]);           // survivors return to your army
    const loot = 15 + z.level*10, xp = 20 + (z.type==='hq'?30:0);
    z.owner = 'blue'; z.garrison = stay; z.level = Math.max(1, z.level-1); z.shieldUntil = now() + CFG.shieldSec*1000;
    S.gold += loot; S.food += 10; S.score.blue += 10 + (z.type==='hq'?40:0);
    P.captures++; addXP(xp);
    $('sideD').textContent = ''; $('sideA').textContent = icons(res.survivors);
    r.innerHTML = '🚩 ZONE CAPTURED!<small>+' + loot + ' 🪙 · +10 🍖 · +' + xp + ' XP</small>';
    rows += `<div class="kv"><span>Guarding zone</span><b class="g">${armyText(stay)}</b></div>
             <div class="kv"><span>Returned to army</span><b class="r">${armyText(back)}</b></div>`;
    drawZone(z);
  } else {
    KEYS.forEach(k => S.troops[k] += res.survivors[k]);  // retreating troops return
    const killed = total(z.garrison) - total(res.defLeft);
    z.garrison = res.defLeft;
    $('sideA').textContent = icons(res.survivors) === '·' ? '' : icons(res.survivors);
    r.innerHTML = '🛡️ DEFENDED<small>Enemy lost ' + killed + ' troops. Try a counter unit!</small>';
    rows += `<div class="kv"><span>Retreated to army</span><b class="r">${armyText(res.survivors)}</b></div>`;
  }
  rep.innerHTML = rows; rep.classList.add('on');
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
    const t = TROOPS[k], st = S.stars[k];
    const row = document.createElement('div'); row.className = 'trow';
    const cost = '🍖' + (t.food*5) + (t.gold ? ' 🪙' + (t.gold*5) : '');
    const nextStar = STAR_COST[st+1];
    const stationed = S.zones.filter(z => z.owner==='blue').reduce((s,z) => s + (z.garrison[k]||0), 0);
    row.innerHTML = `<div class="ic">${t.icon}</div><div class="info"><b>${t.name}</b> <span class="stars">${'★'.repeat(st)}</span>
      <div class="mu small">×${S.troops[k]} with you${stationed ? ' · ' + stationed + ' guarding' : ''} · ${t.strong ? 'Strong vs ' + TROOPS[t.strong].icon : 'Defence only'}</div></div>`;
    const train = document.createElement('button'); train.type = 'button'; train.className = 'mini';
    train.textContent = 'Train 5 · ' + cost;
    train.disabled = S.food < t.food*5 || S.gold < t.gold*5 || S.queue.length >= 3;
    train.addEventListener('click', () => trainTroop(k, 5));
    const upg = document.createElement('button'); upg.type = 'button'; upg.className = 'mini';
    const needMine = st+1 === 3 && !S.zones.some(z => z.owner==='blue' && z.type==='mine');
    upg.textContent = nextStar ? (needMine ? '★3 needs a Mine' : '★' + (st+1) + ' · 🪙' + nextStar) : 'MAX';
    upg.disabled = !nextStar || S.gold < nextStar || needMine;
    upg.addEventListener('click', () => { if (upg.disabled) return; S.gold -= nextStar; S.stars[k]++; toast(t.icon + ' ' + t.name + ' upgraded to ★' + S.stars[k]); renderTroops(); renderTop(); });
    const col = document.createElement('div'); col.style.cssText = 'display:flex;flex-direction:column;gap:6px';
    col.append(train, upg); row.appendChild(col); list.appendChild(row);
  });
  const q = $('queueBox'); q.innerHTML = S.queue.length ? '<div class="mu small" style="margin-top:10px">Training queue (max 3)</div>' : '';
  S.queue.forEach(x => {
    const pct = 100 * (1 - (x.endsAt - now()) / x.dur);
    q.innerHTML += `<div class="q"><span>${TROOPS[x.type].icon} ${x.qty} ${TROOPS[x.type].name}</span><span>${fmt(x.endsAt-now())}</span></div><div class="prog"><i style="width:${clamp(pct,0,100)}%"></i></div>`;
  });
  $('btnKit').classList.toggle('hidden', !!(total(S.troops) || S.queue.length));
  $('btnKit').disabled = now() - S.kitAt < 60000;
}
function trainTroop(k, n) {
  const t = TROOPS[k]; if (S.food < t.food*n || S.gold < t.gold*n || S.queue.length >= 3) return;
  S.food -= t.food*n; S.gold -= t.gold*n;
  const dur = t.time*1000*(S.stars[k] >= 3 ? 0.8 : 1)*(n/5)*2;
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
    <div class="kv"><span>🔵 Your zones</span><b>${mine}</b></div>
    <div class="kv"><span>🔴 Red zones found</span><b>${red}</b></div>
    <div class="kv"><span>🗺️ Turf discovered</span><b>${S.zones.length}</b></div>
    <div class="kv"><span>Walked this match</span><b>${Math.round(S.walked)} m</b></div>
    <div class="kv"><span>Total captures / defences</span><b>${P.captures} / ${P.defences}</b></div>
    <div class="kv"><span>Score</span><span><b style="color:#3D8BFF">${S.score.blue}</b> vs <b style="color:#FF4D5E">${S.score.red}</b></span></div>`;
}

/* ---------- top / nav ---------- */
function renderTop() {
  if (!S) return;
  $('rFood').textContent = S.food; $('rGold').textContent = S.gold;
  $('rZones').textContent = S.zones.filter(z => z.owner==='blue').length;
  $('rTime').textContent = fmt(S.endsAt - now());
  $('sBlue').textContent = S.score.blue; $('sRed').textContent = S.score.red;
}
function closePanels() { document.querySelectorAll('.panel').forEach(p => p.classList.remove('on')); }
document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => setTab('map')));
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
    <div class="kv"><span>Turf discovered</span><b>${S.zones.length}</b></div>
    <div class="kv"><span>Distance walked</span><b>${Math.round(S.walked)} m</b></div>
    <div class="kv"><span>XP bonus</span><b>+${win?40:20}</b></div>`;
  $('endScreen').classList.add('show');
}
$('btnEnd').addEventListener('click', () => { if (confirm('End this match now?')) endMatch(); });
$('btnNew').addEventListener('click', () => { localStorage.removeItem(SAVE); location.reload(); });

/* ---------- start ---------- */
const inSG = (lat, lng) => lat > 1.144 && lat < 1.494 && lng > 103.535 && lng < 104.502;
function afterMapReady() { renderTop(); spawnPickups(); if (demo) $('gpsInfo').textContent = 'DEMO: tap the map to move'; else startGPS(); }
function begin(useDemo, resume) {
  demo = useDemo;
  const nm = $('nameIn').value.trim(); if (nm) { P.name = nm.slice(0,16); saveProfile(); }
  $('start').classList.remove('show');
  if (resume) { S = resume; demo = !!S.demo; initMap(); afterMapReady(); return; }
  const go = (lat, lng) => {
    if (!inSG(lat, lng)) { toast('Outside Singapore – using default campus point'); lat = CFG.defaultPoint.lat; lng = CFG.defaultPoint.lng; }
    newMatch(lat, lng); initMap(); afterMapReady();
    setTimeout(() => toast('Walk around to discover turf and collect 🍖 🪙 🎁'), 600);
  };
  if (demo) {
    const fallback = () => go(CFG.defaultPoint.lat, CFG.defaultPoint.lng);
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
