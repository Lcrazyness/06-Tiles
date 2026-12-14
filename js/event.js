// event.js - THANKSGIVING EVENT (client side): autumn theme, falling leaves, main-menu banner. Pure CSS/canvas, no downloads.
// The server decides the real dates (settings.event); if it can't be reached the same dates are used here so the look still switches on.
let EVENT_INFO = null;
const TG_FALLBACK = { active: Date.now() >= Date.UTC(2026, 10, 20, 8) && Date.now() < Date.UTC(2026, 10, 30, 22, 30), endsAt: Date.UTC(2026, 10, 30, 22, 30), doubleRp: Date.now() >= Date.UTC(2026, 10, 27, 8) && Date.now() < Date.UTC(2026, 10, 30, 8), doubleEndsAt: Date.UTC(2026, 10, 30, 8) };
const leavesOn = () => { try { return localStorage.getItem('et_leaves') !== '0'; } catch (e) { return true; } };
function setLeaves(on) { try { localStorage.setItem('et_leaves', on ? '1' : '0'); } catch (e) {} renderEventBanner(); leavesTick(true); }

const XM_FALLBACK = { active: Date.now() >= Date.UTC(2026, 10, 30, 22, 30) && Date.now() < Date.UTC(2027, 0, 6, 8), start: Date.UTC(2026, 10, 30, 22, 30), endsAt: Date.UTC(2027, 0, 6, 8), adventDay: 0 };
const xmasActive = () => !!(EVENT_INFO && EVENT_INFO.xmas && EVENT_INFO.xmas.active) || (typeof isAdminUser === 'function' && isAdminUser() && Date.now() < Date.UTC(2027, 0, 6, 8));   // admins see Christmas early
const XM_LIVE = Date.UTC(2026, 10, 30, 22, 30);
const lockerOn = () => xmasActive() || Date.now() >= XM_LIVE;   // the Locker stays after Christmas (chests live there)
function applyEvent(ev) {
  EVENT_INFO = ev || TG_FALLBACK;
  if (!EVENT_INFO.xmas) EVENT_INFO = Object.assign({}, EVENT_INFO, { xmas: XM_FALLBACK });
  if (xmasActive()) EVENT_INFO = Object.assign({}, EVENT_INFO, { active: false });   // Christmas replaces Thanksgiving
  document.body.classList.toggle('tg-theme', !!EVENT_INFO.active);
  document.body.classList.toggle('xm-theme', xmasActive());
  try { applyMenuTheme(getAuthUser()); } catch (e) {}
  const xb = document.getElementById('xmas-btn'); if (xb) xb.classList.toggle('hidden', !xmasActive());
  const lb = document.getElementById('locker-btn'); if (lb) lb.classList.toggle('hidden', !lockerOn());   // Locker appears with the Christmas update (admins early)
  renderEventBanner(); leavesStart(); lightsStart();
}
function eventLeft(ts) { const m = Math.max(0, Math.round((ts - Date.now()) / 60000)); return m >= 1440 ? Math.ceil(m / 1440) + ' days' : m >= 60 ? Math.round(m / 60) + ' hours' : m + ' min'; }
function renderEventBanner() {
  const col = document.querySelector('#main-menu .home-col'); if (!col) return;
  let el = document.getElementById('event-banner');
  if (xmasActive()) {
    if (!el) { el = document.createElement('div'); el.id = 'event-banner'; const logo = col.querySelector('.logo'); logo ? logo.after(el) : col.prepend(el); }
    const d = EVENT_INFO.xmas.adventDay;
    el.className = 'xm-banner';
    el.innerHTML = `<div class="tg-title">🎄 CHRISTMAS UPDATE <small>ends in ${eventLeft(EVENT_INFO.xmas.endsAt)}</small></div>
      <ul><li>🎁 Advent calendar: ${d >= 1 && d <= 30 ? 'door <b>' + d + '</b> is open today' : d > 30 ? 'finished' : 'opens December 1st'}</li><li>🛍 Spend coins in the <b>shop</b> · 🔒 organise it all in the <b>locker</b></li><li>👑 Collect 85% for the animated <b>Yuletide Crown</b></li></ul>
      <button class="tg-leaf-btn" onclick="openXmas('advent')">🎁 Open the Christmas hub</button> <button class="tg-leaf-btn" onclick="setLeaves(${leavesOn() ? 'false' : 'true'})">❄ Falling snow: ${leavesOn() ? 'on' : 'off'}</button>`;
    return;
  }
  if (el) el.className = '';
  if (!EVENT_INFO || !EVENT_INFO.active) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'event-banner'; const logo = col.querySelector('.logo'); logo ? logo.after(el) : col.prepend(el); }
  el.innerHTML = `<div class="tg-title">🦃 THANKSGIVING EVENT <small>ends in ${eventLeft(EVENT_INFO.endsAt)}</small></div>
    ${EVENT_INFO.doubleRp ? `<div class="tg-hot">🔥 DOUBLE RP on ranked wins - ${eventLeft(EVENT_INFO.doubleEndsAt)} left</div>` : ''}
    <ul><li>🥧 Beat the <b>Thanksgiving levels</b> for the Feast badges</li><li>🍂 Play on <b>3 different days</b> to unlock the Harvest profile frame</li><li>💛 Beat any level without losing a heart for the Gratitude badge</li></ul>
    <button class="tg-leaf-btn" onclick="setLeaves(${leavesOn() ? 'false' : 'true'})">🍂 Falling leaves: ${leavesOn() ? 'on' : 'off'}</button>`;
}
// small emoji shown next to Thanksgiving-tagged levels (picked from the level id so it stays the same)
function tgIcon(level) {
  if (!level || !Array.isArray(level.tags) || !level.tags.includes('thanksgiving')) return '';
  const set = ['🦃', '🎃', '🥧']; let h = 0; const id = String(level.id || level.name || ''); for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return '<span class="tg-ico" title="Thanksgiving level">' + set[h % 3] + '</span> ';
}

// ---- falling leaves: one small canvas, ~30 fps, paused when hidden / reduced-motion / switched off ----
let leaves = [], leafCv = null, leafCx = null, leafLast = 0, leafRaf = 0;
const LEAF_COLORS = ['#e8742a', '#d4492b', '#f0a830', '#b5532a', '#c98a2b', '#8f3b1b'];
function leavesStart() {
  if (!EVENT_INFO || !(EVENT_INFO.active || xmasActive())) { if (leafCv) { leafCv.remove(); leafCv = null; } cancelAnimationFrame(leafRaf); leafRaf = 0; return; }
  if (!leafCv) { leafCv = document.createElement('canvas'); leafCv.id = 'leaf-canvas'; document.body.appendChild(leafCv); leafCx = leafCv.getContext('2d'); window.addEventListener('resize', leafSize); leafSize(); }
  if (!leafRaf) leafRaf = requestAnimationFrame(leafLoop);
}
function leafSize() { if (leafCv) { leafCv.width = innerWidth; leafCv.height = innerHeight; } }
function leafNew(top) { return { x: Math.random() * innerWidth, y: top ? -20 : Math.random() * innerHeight, s: 7 + Math.random() * 9, vy: 25 + Math.random() * 35, vx: -10 + Math.random() * 20, a: Math.random() * 6.28, va: -1.5 + Math.random() * 3, sw: Math.random() * 6.28, c: LEAF_COLORS[(Math.random() * LEAF_COLORS.length) | 0] }; }
function leavesTick(clear) { if (clear && leafCx) leafCx.clearRect(0, 0, leafCv.width, leafCv.height); }
function leafLoop(t) {
  leafRaf = requestAnimationFrame(leafLoop);
  if (!leafCv) return;
  if (t - leafLast < 33) return;
  const dt = Math.min(0.1, (t - leafLast) / 1000); leafLast = t;
  const inPlay = (typeof gameActive !== 'undefined' && gameActive) || (typeof inEditor !== 'undefined' && inEditor);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (document.hidden || !leavesOn() || calm) { if (leaves.length) { leaves = []; leafCx.clearRect(0, 0, leafCv.width, leafCv.height); } return; }
  if (xmasActive()) {   // Christmas: snow in the MENUS only (levels get snow only if their creator adds a Weather effect)
    leafCv.style.zIndex = 90;
    if (inPlay) { if (leaves.length) { leaves = []; leafCx.clearRect(0, 0, leafCv.width, leafCv.height); } return; }
    while (leaves.length < 70) leaves.push({ x: Math.random() * innerWidth, y: leaves.length ? Math.random() * innerHeight : -10, r: 1.4 + Math.random() * 3.2, vy: 28 + Math.random() * 42, sw: Math.random() * 6.28, dr: 10 + Math.random() * 22 });
    if (leaves.length > 70) leaves.length = 70;
    leafCx.clearRect(0, 0, leafCv.width, leafCv.height); leafCx.fillStyle = '#fff'; leafCx.globalAlpha = 0.85;
    for (const f of leaves) {
      f.y += f.vy * dt; f.sw += dt * 1.3; f.x += Math.sin(f.sw) * f.dr * dt;
      if (f.y > innerHeight + 8) { f.y = -8; f.x = Math.random() * innerWidth; }
      leafCx.beginPath(); leafCx.arc(f.x, f.y, f.r, 0, 6.2832); leafCx.fill();
    }
    return;
  }
  leafCv.style.zIndex = inPlay ? 7 : 90;                 // behind the game canvas while playing, over the menu background otherwise
  const want = inPlay ? 10 : 28;
  while (leaves.length < want) leaves.push(leafNew(leaves.length > 0));
  if (leaves.length > want) leaves.length = want;
  leafCx.clearRect(0, 0, leafCv.width, leafCv.height);
  leafCx.globalAlpha = inPlay ? 0.35 : 0.6;
  for (const l of leaves) {
    l.y += l.vy * dt; l.sw += dt * 1.6; l.x += (l.vx + Math.sin(l.sw) * 22) * dt; l.a += l.va * dt;
    if (l.y > innerHeight + 20 || l.x < -30 || l.x > innerWidth + 30) Object.assign(l, leafNew(true));
    leafCx.save(); leafCx.translate(l.x, l.y); leafCx.rotate(l.a); leafCx.fillStyle = l.c;
    leafCx.beginPath(); leafCx.moveTo(0, -l.s); leafCx.quadraticCurveTo(l.s * 0.9, -l.s * 0.2, 0, l.s); leafCx.quadraticCurveTo(-l.s * 0.9, -l.s * 0.2, 0, -l.s); leafCx.fill();
    leafCx.strokeStyle = 'rgba(60,20,5,.55)'; leafCx.lineWidth = 1; leafCx.beginPath(); leafCx.moveTo(0, -l.s * 0.8); leafCx.lineTo(0, l.s); leafCx.stroke();
    leafCx.restore();
  }
}


// ============================================================================
// CHRISTMAS UPDATE (client): string lights, menu themes, Locker / Shop / Advent calendar, weather + phone-frame
// level effects, death & win effects. All drawn with CSS/canvas - nothing is downloaded.
// ============================================================================
let lightsEl = null;
function lightsStart() {
  if (!xmasActive()) { if (lightsEl) { lightsEl.remove(); lightsEl = null; } return; }
  if (!lightsEl) { lightsEl = document.createElement('div'); lightsEl.id = 'xm-lights'; document.body.appendChild(lightsEl); window.addEventListener('resize', lightsBuild); }
  lightsBuild();
}
function lightsBuild() {
  if (!lightsEl) return;
  const W = innerWidth, seg = 110, cols = ['#ff3b4e', '#ffd76a', '#37d67a', '#4aa8ff', '#ff8ad8'];
  let path = 'M0,3', bulbs = '', n = 0;
  for (let x = 0; x < W + seg; x += seg) {
    path += ` Q${x + seg / 2},${3 + 34} ${x + seg},3`;
    for (let k = 1; k <= 3; k++) { const t = k / 4, bx = x + seg * t, by = 3 + 36 * t * (1 - t) * 1; bulbs += `<g class="xl l${n % 4}" style="color:${cols[n % 5]}"><rect x="${bx - 2}" y="${by - 1}" width="4" height="5" fill="#222"/><ellipse cx="${bx}" cy="${by + 9}" rx="4.5" ry="6.5" fill="currentColor"/></g>`; n++; }
  }
  lightsEl.innerHTML = `<svg width="${W}" height="40" viewBox="0 0 ${W} 40"><path d="${path}" fill="none" stroke="#1b1b1b" stroke-width="2"/>${bulbs}</svg>`;
}
setInterval(() => { if (!lightsEl) return; const inPlay = (typeof gameActive !== 'undefined' && gameActive) || (typeof inEditor !== 'undefined' && inEditor); lightsEl.style.display = inPlay ? 'none' : ''; }, 500);

// ---- menu themes (a Locker item): body class mt-<id> ----
function applyMenuTheme(u) {
  const id = (u && u.cosmetics && u.cosmetics.theme) || 'default';
  [...document.body.classList].filter(c => c.startsWith('mt-')).forEach(c => document.body.classList.remove(c));
  if (id !== 'default') document.body.classList.add('mt-' + id);
}
function closeAccountToLocker() { try { toggleMenu(null); } catch (e) {} openXmas('locker'); }

// ---- Locker / Shop / Advent hub ----
const XM = { tab: 'advent', kind: 'theme', data: null, busy: false };
const LOCKER_KINDS = [['theme', '🎨 Menu themes'], ['tile', '▦ Tiles'], ['fx', '✨ Hit FX'], ['frame', '🖼 Frames'], ['buddy', '🐾 Buddies'], ['death', '💀 Death FX'], ['win', '🏆 Win FX']];
const THEME_SW = { polarnight: 'linear-gradient(135deg,#050b1c,#1d4a8a)', adminnight: 'linear-gradient(135deg,#1a0004,#c8102e,#ffd76a)', default: 'linear-gradient(135deg,#2b0f6b,#4a1fa8)', frost: 'linear-gradient(135deg,#0b2a4a,#4fb6e8)', candy: 'linear-gradient(135deg,#8c1230,#ff8aa0)', cabin: 'linear-gradient(135deg,#3b2312,#b9772f)', aurora: 'linear-gradient(135deg,#0a2a3a,#2fe6a8 55%,#8a5cff)' };
const TILE_SW = { glacier: 'linear-gradient(135deg,#d9f2ff,#6fb8e8)', adminglow: 'linear-gradient(90deg,#f33,#fc3,#3f6,#3cf,#93f,#f3c)', default: '#111', ice: '#7fdcff', gold: '#ffcf40', neon: '#39ff88', royal: '#9b5cff', candycane: 'repeating-linear-gradient(45deg,#ff3b4e 0 6px,#fff 6px 12px)', snowflake: '#cfeaff', ornament: 'radial-gradient(circle at 35% 30%,#fff3,#d4a017 45%,#7a5a00)', holly: 'linear-gradient(135deg,#1f8f4e,#e63950)' };
const FX_SW = { icicle: ['#eaf8ff', '#9fd8ff', '#5fb4f0'], default: ['#00f0ff'], sparkle: ['#fff2a8', '#fff'], fire: ['#ff7a18', '#ffd23f', '#ff3d00'], confetti: ['#ff4f81', '#4fd1ff', '#ffd23f', '#7cff6b'], flurry: ['#fff', '#cfeaff', '#9fd8ff'], mistletoe: ['#2fbf71', '#e63950', '#fff'], stardust: ['#ffd76a', '#fff6c8', '#c9a8ff'] };
const END_ICON = { avalanche: '🏔', banhammer: '🔨', unban: '✅', auroraburst: '🌌', default: '·', snowpoof: '☁', shatter: '🧊', ashes: '🔥', baubles: '🔴', fireworks: '🎆', giftburst: '🎁', snowstorm: '🌨', lightshow: '💡' };
const xmCoinsLeft = () => XM.data ? XM.data.coins : 0;
async function openXmas(tab) {
  if (!lockerOn()) return;
  XM.tab = tab || XM.tab; if ((XM.tab === 'advent' || XM.tab === 'shop') && !xmasActive()) XM.tab = 'chests'; ensureOverlay('xmas-menu'); levelDetailReturnTo = 'main-menu'; toggleMenu('xmas-menu');
  const host = document.getElementById('xmas-menu');
  if (!getAuthUser()) { host.innerHTML = '<div class="xm-wrap"><div class="xm-bar"><b>🎄 Locker</b><button class="off-btn" onclick="toggleMenu(\'main-menu\')">✕ Close</button></div><div class="empty">Log in to use the Locker, the shop and the advent calendar.<br><button class="btn" onclick="toggleMenu(\'main-menu\');document.getElementById(\'profile-btn\')&&document.getElementById(\'profile-btn\').click()">Log in</button></div></div>'; return; }
  if (typeof OFFLINE_MODE !== 'undefined' && OFFLINE_MODE) { host.innerHTML = '<div class="xm-wrap"><div class="empty">The Locker needs the internet.</div></div>'; return; }
  host.innerHTML = '<div class="xm-wrap"><div class="empty">Loading…</div></div>';
  try { XM.data = await apiRequest('/api/xmas/state', { auth: true }); renderXmas(); }
  catch (e) { host.innerHTML = '<div class="xm-wrap"><div class="xm-bar"><b>🎄 Locker</b><button class="off-btn" onclick="toggleMenu(\'main-menu\')">✕ Close</button></div><div class="empty">Could not load: ' + esc2(e.message) + '</div></div>'; }
}
function xmAvatar(frame, buddy) {
  const u = getAuthUser() || {}; const ini = esc2((u.username || '?')[0].toUpperCase());
  return `<span class="avatar big lk-av ${frame ? 'frame-' + frame : ''}${buddy ? ' buddy buddy-' + buddy : ''}">${u.profileIcon ? '<img src="' + esc2(mediaUrl ? mediaUrl(u.profileIcon) : u.profileIcon) + '" alt="">' : ini}</span>`;
}
function renderXmas() {
  const host = document.getElementById('xmas-menu'), d = XM.data, u = getAuthUser() || {}; if (!host || !d) return;
  const pct = Math.min(100, Math.round(d.have / d.need * 100)), got = d.reward.owned;
  const tabs = (xmasActive() ? [['advent', '🎁 Advent'], ['shop', '🛍 Shop']] : []).concat([['locker', '🔒 Locker'], ['chests', '📦 Chests']]).map(t => `<button class="${XM.tab === t[0] ? 'on' : ''}" onclick="XM.tab='${t[0]}';renderXmas()">${t[1]}</button>`).join('');
  const head = `<div class="xm-bar"><b>${XM.tab === 'locker' ? '🔒 LOCKER' : XM.tab === 'chests' ? '📦 CHESTS' : '🎄 CHRISTMAS'}</b><span class="xm-coins">🪙 ${d.coins}</span><button class="off-btn" onclick="toggleMenu('main-menu')">✕ Close</button></div>
    <div class="xm-prog"><div class="xm-prog-top">${xmAvatar('yuletide', '')}<div><b>Yuletide Crown</b> <small>${got ? 'UNLOCKED ✨ equip it in the Locker' : 'animated profile frame · collect ' + d.need + ' of ' + d.total + ' items'}</small>
      <div class="xp-bar"><i style="width:${got ? 100 : pct}%"></i></div><small>${d.have}/${d.total} items · ${got ? 'Christmas Spirit badge earned' : pct + '% of the way (need 85%)'}</small></div></div></div>
    <div class="off-tabs xm-tabs">${tabs}</div>`;
  host.innerHTML = '<div class="xm-wrap">' + head + (XM.tab === 'advent' ? xmAdventHtml(d) : XM.tab === 'shop' ? xmShopHtml(d) : XM.tab === 'chests' ? xmChestsHtml(d, u) : xmLockerHtml(d, u)) + '</div>';
}
function xmAdventHtml(d) {
  const a = d.advent, cl = new Set(a.claimed.map(Number));
  const note = a.today < 1 ? 'The calendar opens on <b>December 1st</b> (California time).' : a.today > 30 ? 'The advent calendar has ended - thanks for playing!' : `Today is door <b>${a.today}</b>. Missed a door? You can still open it until December 30th.`;
  return `<div class="note center">${note}</div><div class="adv-grid">` + a.days.map(r => {
    const open = cl.has(r.day), can = !open && r.day <= a.today && a.today <= 30, it = r.item ? d.items.find(i => i.key === r.item) : null;
    const lbl = it ? esc2((COSMETIC_INFO[it.kind] && COSMETIC_INFO[it.kind][it.id] || [it.name])[0]) : '';
    return `<button class="adv-door ${open ? 'open' : can ? 'can' : 'lock'}" ${can ? `onclick="xmClaim(${r.day})"` : 'disabled'}><i>${r.day}</i><span>${open ? '✓ ' : ''}🪙${r.coins}</span>${it ? '<em>🎁 ' + lbl + '</em>' : ''}</button>`;
  }).join('') + '</div>';
}
function xmShopHtml(d) {
  const rows = d.items.filter(i => i.price > 0);
  return `<div class="note center">Earn coins from the advent calendar and by beating levels for the first time (+15 rated, +5 other).</div><div class="lk-grid">` + rows.map(i => {
    const info = COSMETIC_INFO[i.kind][i.id] || [i.name, ''];
    return `<div class="lk-card ${i.owned ? 'own' : ''}">${xmPreview(i.kind, i.id)}<b>${esc2(info[0])}</b><small>${esc2((LOCKER_KINDS.find(k => k[0] === i.kind) || [0, i.kind])[1])}</small>${i.owned ? '<button class="btn" disabled>Owned ✓</button>' : `<button class="btn ${d.coins >= i.price ? 'pink' : ''}" ${d.coins >= i.price ? '' : 'disabled'} onclick="xmBuy('${i.key}')">🪙 ${i.price}</button>`}</div>`;
  }).join('') + '</div>';
}
function xmPreview(kind, id) {
  if (kind === 'theme') return `<span class="lk-sw" style="background:${THEME_SW[id] || '#444'}"></span>`;
  if (kind === 'tile') return `<span class="lk-sw tile" style="background:${TILE_SW[id] || '#111'}"></span>`;
  if (kind === 'fx') return `<span class="lk-sw dots">${(FX_SW[id] || ['#fff']).map(c => `<i style="background:${c}"></i>`).join('')}</span>`;
  if (kind === 'frame') return xmAvatar(id, '');
  if (kind === 'buddy') return xmAvatar('', id);
  return `<span class="lk-sw end"><button class="lk-play" onclick="playEndFx('${kind}','${id}',true)">▶</button><i>${END_ICON[id] || '·'}</i></span>`;
}
function xmLockerHtml(d, u) {
  const k = XM.kind, own = new Set((u.unlocked && u.unlocked[k]) || []), eq = (u.cosmetics || {})[k];
  const chips = LOCKER_KINDS.map(x => `<button class="${k === x[0] ? 'on' : ''}" onclick="XM.kind='${x[0]}';renderXmas()">${x[1]}</button>`).join('');
  const ids = Object.keys(COSMETIC_INFO[k] || {});
  if (k === 'frame' && !ids.includes('yuletide')) ids.push('yuletide');
  const cards = ids.map(id => {
    const info = COSMETIC_INFO[k][id] || [id, ''], ok = own.has(id), on = eq === id;
    const sp = ok && !on ? lkSell(k, id) : 0;
    return `<div class="lk-card ${on ? 'on' : ''} ${ok ? '' : 'locked'}">${xmPreview(k, id)}<b>${esc2(info[0])}</b><small>${ok ? (on ? 'Equipped' : '') : '🔒 ' + esc2(info[1])}</small>${ok ? `<button class="btn ${on ? '' : 'pink'}" ${on ? 'disabled' : ''} onclick="xmEquip('${k}','${id}')">${on ? 'Equipped ✓' : 'Equip'}</button>` : '<button class="btn" disabled>Locked</button>'}${sp ? `<button class="btn btn-ghost lk-sell" onclick="xmSell('${k}','${id}')">Sell 🪙${sp}</button>` : ''}</div>`;
  }).join('');
  return `<div class="lk-chips">${chips}</div><div class="lk-grid">${cards}</div>`;
}
async function xmEquip(kind, id) {
  const u = getAuthUser(); if (!u || XM.busy) return; XM.busy = true;
  try { const data = await apiRequest('/api/profile/cosmetics', { method: 'PATCH', auth: true, body: Object.assign({}, u.cosmetics, { [kind]: id }) }); saveAuthSession(getAuthToken(), data.user); applyMenuTheme(data.user); }
  catch (e) { toast(e.message, 'bad'); } XM.busy = false; renderXmas();
}
async function xmBuy(key) {
  if (XM.busy) return; XM.busy = true;
  try { const d = await apiRequest('/api/xmas/shop/buy', { method: 'POST', auth: true, body: { item: key } }); XM.data = d; saveAuthSession(getAuthToken(), d.user); toast('Bought! Equip it in the Locker.', 'good'); if (d.completed) toast('👑 You earned the animated Yuletide Crown!', 'good'); }
  catch (e) { toast(e.message, 'bad'); } XM.busy = false; renderXmas();
}
async function xmClaim(day) {
  if (XM.busy) return; XM.busy = true;
  try {
    const d = await apiRequest('/api/xmas/advent/claim', { method: 'POST', auth: true, body: { day } }); XM.data = d; saveAuthSession(getAuthToken(), d.user);
    const it = d.got.item ? d.items.find(i => i.key === d.got.item) : null;
    toast('🎁 Door ' + day + ': +' + d.got.coins + ' coins' + (it ? ' and ' + ((COSMETIC_INFO[it.kind][it.id] || [it.name])[0]) + '!' : '!'), 'good');
    (d.newBadges || []).forEach(b => toast('🏅 Badge: ' + ((ACH_INFO[b] || [b])[0]), 'good'));
    if (d.completed) toast('👑 You earned the animated Yuletide Crown!', 'good');
  } catch (e) { toast(e.message, 'bad'); } XM.busy = false; renderXmas();
}

// ---- level effects: Weather + Phone frame (editor effects) ----
let bezelPx = 0, bezelEl = null, wxCv = null, wxCx = null, wxRaf = 0, wxLast = 0, wx = null, wxRect = null;
function lvlFxReset() { wx = null; setBezel(null); if (wxCx) wxCx.clearRect(0, 0, wxCv.width, wxCv.height); }
function lvlFx(fx) { if (fx.type === 'weather') setWeather(fx); else if (fx.type === 'bezel') setBezel(fx); }
function setBezel(fx) {
  if (!fx || Number(fx.on) === 0) { if (bezelEl) { bezelEl.remove(); bezelEl = null; } if (bezelPx) { bezelPx = 0; if (typeof layoutCanvas === 'function') layoutCanvas(); } return; }
  if (!bezelEl) { bezelEl = document.createElement('div'); bezelEl.id = 'phone-bezel'; document.body.appendChild(bezelEl); }
  const st = ['lights', 'candy', 'neon', 'rainbow', 'gradient', 'chrome', 'solid'].includes(fx.style) ? fx.style : 'lights';
  const w = Math.max(4, Math.min(40, Number(fx.width) || 16));
  bezelEl.className = 'bz-' + st;
  bezelEl.style.cssText = `--c1:${/^#[0-9a-f]{3,8}$/i.test(fx.c1) ? fx.c1 : '#ff3b4e'};--c2:${/^#[0-9a-f]{3,8}$/i.test(fx.c2) ? fx.c2 : '#ffd76a'};--bw:${w}px;--rad:${Math.max(0, Math.min(60, Number(fx.radius) || 0))}px;--glow:${Math.max(0, Math.min(40, Number(fx.glow) || 0))}px;--spd:${Number(fx.speed) === 0 ? 0 : (2.5 / Math.max(0.1, Math.min(4, Number(fx.speed) || 1))).toFixed(2)}s`;
  bezelEl.innerHTML = '<u class="bz-ring"></u>' + (Number(fx.notch) !== 0 ? '<b class="bz-notch"></b>' : '') + (Number(fx.buttons) !== 0 ? '<b class="bz-btn b1"></b><b class="bz-btn b2"></b><b class="bz-btn b3"></b>' : '');
  if (bezelPx !== w) { bezelPx = w; if (typeof layoutCanvas === 'function') layoutCanvas(); } else if (wxRect) placeLevelFx(...wxRect);
}
function placeLevelFx(left, y, w, h) {
  wxRect = [left, y, w, h]; const b = bezelPx || 0;
  if (bezelEl) { bezelEl.style.left = (left - b) + 'px'; bezelEl.style.top = (y - b) + 'px'; bezelEl.style.width = (w + 2 * b) + 'px'; bezelEl.style.height = (h + 2 * b) + 'px'; }
  if (wxCv) { wxCv.style.left = left + 'px'; wxCv.style.top = y + 'px'; wxCv.style.width = w + 'px'; wxCv.style.height = h + 'px'; wxCv.width = Math.round(w); wxCv.height = Math.round(h); }
}
function setWeather(fx) {
  if (Number(fx.on) === 0) { wx = null; if (wxCx) wxCx.clearRect(0, 0, wxCv.width, wxCv.height); return; }
  if (!wxCv) { wxCv = document.createElement('canvas'); wxCv.id = 'lvl-weather'; document.body.appendChild(wxCv); wxCx = wxCv.getContext('2d'); if (wxRect) placeLevelFx(...wxRect); else if (typeof layoutCanvas === 'function') layoutCanvas(); }
  wx = { kind: fx.kind || 'snow', n: Math.max(1, Math.min(100, Number(fx.density) || 40)), sp: Math.max(0.2, Math.min(4, Number(fx.speed) || 1)), wind: Math.max(-3, Math.min(3, Number(fx.wind) || 0)), col: /^#[0-9a-f]{3,8}$/i.test(fx.color) ? fx.color : '#ffffff', p: [] };
  if (!wxRaf) wxRaf = requestAnimationFrame(wxLoop);
}
function wxNew(top) {
  const W = wxCv.width, H = wxCv.height, k = wx.kind, r = Math.random;
  const p = { x: r() * W, y: top ? (k === 'embers' ? H + 10 : -10) : r() * H, s: 1.5 + r() * 3, sw: r() * 6.28, a: r() * 6.28, va: r() * 4 - 2, c: wx.col };
  if (k === 'leaves') { p.s = 5 + r() * 6; p.c = ['#e8742a', '#d4492b', '#f0a830', '#b5532a'][Math.floor(r() * 4)]; }
  if (k === 'petals') { p.s = 4 + r() * 4; }
  if (k === 'embers') { p.s = 1.2 + r() * 2.4; p.c = ['#ff7a18', '#ffd23f', '#ff3d00'][Math.floor(r() * 3)]; }
  if (k === 'confetti') { p.s = 3 + r() * 4; p.c = ['#ff4f81', '#4fd1ff', '#ffd23f', '#7cff6b', '#b36bff'][Math.floor(r() * 5)]; }
  if (k === 'rain') { p.s = 8 + r() * 10; }
  return p;
}
function wxLoop(t) {
  wxRaf = requestAnimationFrame(wxLoop);
  if (!wx || !wxCv) { if (!wx) { cancelAnimationFrame(wxRaf); wxRaf = 0; } return; }
  if (t - wxLast < 33) return; const dt = Math.min(0.1, (t - wxLast) / 1000); wxLast = t;
  if (document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const W = wxCv.width, H = wxCv.height, k = wx.kind, want = Math.round(wx.n * 1.6), c = wxCx, sc = W / 360;
  while (wx.p.length < want) wx.p.push(wxNew(wx.p.length > 0));
  if (wx.p.length > want) wx.p.length = want;
  c.clearRect(0, 0, W, H);
  for (const p of wx.p) {
    const up = k === 'embers', vy = (k === 'rain' ? 420 : k === 'snow' ? 40 : k === 'embers' ? -45 : k === 'confetti' ? 70 : 38) * wx.sp * sc;
    p.sw += dt * 1.4; p.a += p.va * dt; p.y += vy * dt;
    p.x += (wx.wind * 28 + (k === 'rain' ? 0 : Math.sin(p.sw) * 16)) * wx.sp * sc * dt;
    if (p.y > H + 14 || p.y < -14 || p.x < -20 || p.x > W + 20) { Object.assign(p, wxNew(true)); if (wx.wind) p.x = wx.wind > 0 ? Math.random() * W * 0.9 : W * 0.1 + Math.random() * W * 0.9; if (up) p.y = H + 8; }
    c.save(); c.translate(p.x, p.y); c.fillStyle = p.c; c.strokeStyle = p.c;
    const s = p.s * sc;
    if (k === 'snow') { c.globalAlpha = 0.85; c.beginPath(); c.arc(0, 0, s, 0, 6.2832); c.fill(); }
    else if (k === 'rain') { c.globalAlpha = 0.5; c.lineWidth = Math.max(1, sc); c.beginPath(); c.moveTo(0, 0); c.lineTo(wx.wind * 2 * sc, s); c.stroke(); }
    else if (k === 'embers') { c.globalAlpha = 0.5 + 0.5 * Math.sin(p.sw * 3); c.shadowColor = p.c; c.shadowBlur = 6; c.beginPath(); c.arc(0, 0, s, 0, 6.2832); c.fill(); }
    else if (k === 'confetti') { c.rotate(p.a); c.globalAlpha = 0.9; c.fillRect(-s, -s / 2, s * 2, s); }
    else if (k === 'petals') { c.rotate(p.a); c.globalAlpha = 0.8; c.fillStyle = wx.col === '#ffffff' ? '#ffb7d5' : wx.col; c.beginPath(); c.ellipse(0, 0, s, s * 0.55, 0, 0, 6.2832); c.fill(); }
    else { c.rotate(p.a); c.globalAlpha = 0.85; c.beginPath(); c.moveTo(0, -s); c.quadraticCurveTo(s * 0.9, -s * 0.2, 0, s); c.quadraticCurveTo(-s * 0.9, -s * 0.2, 0, -s); c.fill(); }
    c.restore();
  }
}
// leaving the level (back to a menu) removes the frame + weather
setInterval(() => { const mm = document.getElementById('main-menu'); if ((bezelEl || wx) && mm && !mm.classList.contains('hidden')) lvlFxReset(); }, 700);

// ---- death & win effects (Locker items), drawn on a full-screen canvas for ~2 s ----
let endCv = null, endRaf = 0;
function playEndFx(kind, forceId, preview) {
  const u = getAuthUser(); const id = forceId || (u && u.cosmetics && u.cosmetics[kind]) || 'default';
  if (id === 'default' || id === 'none') return;
  if (!preview && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (!endCv) { endCv = document.createElement('canvas'); endCv.id = 'end-fx'; document.body.appendChild(endCv); }
  endCv.width = innerWidth; endCv.height = innerHeight; endCv.style.display = 'block';
  const W = endCv.width, H = endCv.height, cx = W / 2, cy = kind === 'win' ? H * 0.55 : H * 0.5, r = Math.random, P = [], c = endCv.getContext('2d');
  const add = (n, f) => { for (let i = 0; i < n; i++) P.push(Object.assign({ x: cx, y: cy, vx: 0, vy: 0, g: 0, life: 1.6, age: 0, s: 4, c: '#fff', shape: 'c', rot: 0, vr: 0, delay: 0 }, f(i))); };
  const burst = (x, y, n, cols, sp, delay) => add(n, () => { const a = r() * 6.283, v = sp * (0.3 + r() * 0.7); return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 140, s: 2 + r() * 2.2, c: cols[Math.floor(r() * cols.length)], life: 1 + r() * 0.8, delay }; });
  const xc = ['#ff3b4e', '#ffd76a', '#37d67a', '#4aa8ff', '#ff8ad8', '#fff'];
  if (id === 'snowpoof') add(46, () => ({ x: cx + (r() - 0.5) * 60, y: cy + (r() - 0.5) * 40, vx: (r() - 0.5) * 220, vy: -r() * 160, g: 60, s: 10 + r() * 22, c: 'rgba(255,255,255,.75)', life: 1.1 + r() * 0.6, grow: 1.6 }));
  else if (id === 'shatter') add(36, () => { const a = r() * 6.283, v = 140 + r() * 380; return { vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120, g: 700, s: 6 + r() * 10, c: ['#cfeaff', '#7fdcff', '#fff', '#a9defa'][Math.floor(r() * 4)], shape: 't', rot: r() * 6, vr: r() * 14 - 7, life: 1.4 }; });
  else if (id === 'ashes') add(60, () => ({ x: r() * W, y: H * (0.6 + r() * 0.4), vx: (r() - 0.5) * 40, vy: -40 - r() * 120, g: -10, s: 1.5 + r() * 3, c: r() < 0.4 ? '#ff7a18' : '#777', life: 1.5 + r() * 0.5, flick: 1 }));
  else if (id === 'baubles') add(26, i => ({ x: cx + (r() - 0.5) * W * 0.7, y: cy + (r() - 0.5) * 120, vx: (r() - 0.5) * 60, vy: -80 - r() * 140, g: 40, s: 10 + r() * 10, c: xc[i % 6], shape: 'b', life: 0.9 + r() * 0.5, pop: 1 }));
  else if (id === 'fireworks') for (let i = 0; i < 6; i++) burst(W * (0.15 + r() * 0.7), H * (0.15 + r() * 0.4), 46, [xc[i % 6], '#fff', xc[(i + 2) % 6]], 280, i * 0.28);
  else if (id === 'giftburst') add(34, i => ({ vx: (r() - 0.5) * 520, vy: -300 - r() * 420, g: 800, s: 8 + r() * 8, c: xc[i % 5], shape: 'g', rot: r() * 6, vr: r() * 10 - 5, life: 1.8 }));
  else if (id === 'snowstorm') add(140, () => ({ x: -20 - r() * 200, y: r() * H, vx: 380 + r() * 520, vy: 40 + r() * 120, g: 0, s: 1.5 + r() * 3.5, c: '#fff', life: 2 + r() * 0.2 }));
  else if (id === 'avalanche') { document.body.classList.add('fx-shake'); setTimeout(() => document.body.classList.remove('fx-shake'), 700); add(110, () => ({ x: r() * W, y: -r() * H * 0.5, vx: (r() - 0.5) * 90, vy: 380 + r() * 520, g: 500, s: 9 + r() * 28, c: 'rgba(238,247,255,.92)', life: 1.7, grow: 0.3 })); add(1, () => ({ x: 0, y: 0, shape: 'flash', c: 'rgba(235,245,255,.55)', life: 0.9, delay: 0.5 })); }
  else if (id === 'banhammer') { document.body.classList.remove('fx-shake'); setTimeout(() => document.body.classList.add('fx-shake'), 380); setTimeout(() => document.body.classList.remove('fx-shake'), 1100);
    add(1, () => ({ x: cx, y: cy, shape: 'ham', life: 2.4, s: 150 })); add(1, () => ({ x: cx, y: cy, shape: 'flash', c: 'rgba(255,30,30,.5)', life: 0.7, delay: 0.38 })); add(3, i => ({ x: cx, y: cy + 40, shape: 'ring', c: '#ff3b3b', life: 0.9, delay: 0.38 + i * 0.12, grow: 700 }));
    add(1, () => ({ x: cx, y: cy + H * 0.2, shape: 'stamp', txt: 'BANNED', c: '#ff3b3b', life: 1.9, delay: 0.55, s: 64 })); burst(cx, cy + 20, 50, ['#ff3b3b', '#ffb02e', '#fff'], 520, 0.38); }
  else if (id === 'unban') { add(1, () => ({ x: 0, y: 0, shape: 'flash', c: 'rgba(60,255,140,.35)', life: 0.8 })); add(3, i => ({ x: cx, y: cy, shape: 'ring', c: '#39ff88', life: 1.1, delay: i * 0.16, grow: 620 }));
    add(1, () => ({ x: cx, y: cy - 20, shape: 'txt', txt: '🛡', life: 2, s: 120, delay: 0.1 })); add(1, () => ({ x: cx, y: cy + H * 0.16, shape: 'stamp', txt: 'UNBANNED ✔', c: '#39ff88', life: 2, delay: 0.35, s: 54 }));
    add(60, () => ({ x: cx + (r() - 0.5) * W * 0.8, y: cy + 80 + r() * 60, vx: (r() - 0.5) * 80, vy: -120 - r() * 260, g: 40, s: 2 + r() * 3, c: ['#39ff88', '#b6ffd2', '#fff', '#ffd76a'][Math.floor(r() * 4)], life: 1.6, delay: 0.2 })); }
  else if (id === 'auroraburst') { for (let i = 0; i < 6; i++) add(1, () => ({ x: 0, y: H * (0.18 + i * 0.1), shape: 'rib', c: ['#39ff88', '#4aa8ff', '#b36bff', '#6ff0ff', '#39ff88', '#ff8ad8'][i], life: 2.4, delay: i * 0.12, ph: i * 1.1 })); add(70, () => ({ x: r() * W, y: r() * H * 0.7, vx: 0, vy: 20, s: 1.5 + r() * 2.5, c: '#fff', life: 1.2 + r(), delay: r() * 1.2, flick: 1 })); }
  else if (id === 'lightshow') { for (let i = 0; i < 18; i++) add(1, () => ({ x: (i + 0.5) / 18 * W, y: H * 0.96, c: xc[i % 6], shape: 'L', life: 2.2, s: 9, ph: i })); add(5, i => ({ x: cx, y: H, shape: 'beam', c: xc[(i * 2) % 6], life: 2.2, rot: -0.6 + i * 0.3, vr: (i % 2 ? 1 : -1) * 0.8 })); }
  else return;
  let last = performance.now(), t0 = last; cancelAnimationFrame(endRaf);
  const step = now => {
    const dt = Math.min(0.05, (now - last) / 1000); last = now; const T = (now - t0) / 1000; c.clearRect(0, 0, W, H); let alive = 0;
    for (const p of P) {
      p.age += dt; if (p.age < p.delay) { alive++; continue; } const a = p.age - p.delay; if (a > p.life) continue; alive++;
      p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt; const f = 1 - a / p.life; c.save(); c.globalAlpha = Math.max(0, p.flick ? f * (0.5 + 0.5 * Math.sin(a * 22)) : f); c.fillStyle = p.c; c.translate(p.x, p.y);
      const s = p.s * (p.grow ? 1 + a * p.grow : 1);
      if (p.shape === 't') { c.rotate(p.rot); c.beginPath(); c.moveTo(0, -s); c.lineTo(s * 0.7, s * 0.6); c.lineTo(-s * 0.7, s * 0.6); c.fill(); }
      else if (p.shape === 'g') { c.rotate(p.rot); c.fillRect(-s, -s, s * 2, s * 2); c.fillStyle = '#fff'; c.fillRect(-s, -1.5, s * 2, 3); c.fillRect(-1.5, -s, 3, s * 2); }
      else if (p.shape === 'b') { if (p.pop && a > p.life * 0.7) { c.globalAlpha = f; c.strokeStyle = p.c; c.lineWidth = 3; c.beginPath(); c.arc(0, 0, s * (1 + (a / p.life - 0.7) * 6), 0, 6.2832); c.stroke(); } else { c.beginPath(); c.arc(0, 0, s, 0, 6.2832); c.fill(); c.fillStyle = 'rgba(255,255,255,.7)'; c.beginPath(); c.arc(-s * 0.3, -s * 0.3, s * 0.28, 0, 6.2832); c.fill(); } }
      else if (p.shape === 'flash') { c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = p.c; c.globalAlpha = f * f; c.fillRect(0, 0, W, H); }
      else if (p.shape === 'ring') { c.setTransform(1, 0, 0, 1, 0, 0); c.strokeStyle = p.c; c.lineWidth = 8 * f + 1; c.globalAlpha = f; c.beginPath(); c.arc(p.x, p.y, a * p.grow, 0, 6.2832); c.stroke(); }
      else if (p.shape === 'txt') { c.setTransform(1, 0, 0, 1, 0, 0); const k = Math.min(1, a / 0.18); c.globalAlpha = Math.min(1, f * 3); c.font = (p.s * (0.4 + 0.6 * k)) + 'px serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(p.txt, p.x, p.y); }
      else if (p.shape === 'stamp') { c.setTransform(1, 0, 0, 1, 0, 0); const k = Math.min(1, a / 0.16), sc = 3 - 2 * k; c.globalAlpha = Math.min(1, f * 2.5) * (0.3 + 0.7 * k); c.translate(p.x, p.y); c.rotate(-0.12); c.scale(sc, sc); c.font = '900 ' + p.s + 'px system-ui,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 8; c.strokeStyle = 'rgba(0,0,0,.65)'; c.strokeText(p.txt, 0, 0); c.fillStyle = p.c; c.fillText(p.txt, 0, 0); }
      else if (p.shape === 'ham') { c.setTransform(1, 0, 0, 1, 0, 0); const k = Math.min(1, a / 0.38), e = k * k * k; const hy = -160 + (p.y + 10 + 160) * e, rot = -0.9 + 1.0 * e; c.globalAlpha = Math.min(1, f * 4); c.translate(p.x, hy); c.rotate(rot); c.font = p.s + 'px serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('🔨', 0, 0); }
      else if (p.shape === 'rib') { c.setTransform(1, 0, 0, 1, 0, 0); const k = Math.min(1, a / 0.5); c.globalAlpha = Math.min(1, f * 2) * 0.42 * k; c.fillStyle = p.c; c.shadowColor = p.c; c.shadowBlur = 24; c.beginPath(); for (let x = 0; x <= W; x += 14) { const y = p.y + Math.sin(x / 70 + T * 2.2 + p.ph) * 34; x ? c.lineTo(x, y) : c.moveTo(x, y); } for (let x = W; x >= 0; x -= 14) c.lineTo(x, p.y + 52 + Math.sin(x / 70 + T * 2.2 + p.ph + 0.6) * 34); c.closePath(); c.fill(); }
      else if (p.shape === 'L') { c.globalAlpha = (0.35 + 0.65 * Math.abs(Math.sin(T * 6 + p.ph))) * Math.min(1, f * 2); c.shadowColor = p.c; c.shadowBlur = 16; c.beginPath(); c.arc(0, 0, p.s, 0, 6.2832); c.fill(); }
      else if (p.shape === 'beam') { c.globalAlpha = 0.18 * Math.min(1, f * 2); c.rotate(p.rot + Math.sin(T * 2 + p.rot) * 0.5); const g = c.createLinearGradient(0, 0, 0, -H); g.addColorStop(0, p.c); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.beginPath(); c.moveTo(-6, 0); c.lineTo(6, 0); c.lineTo(110, -H); c.lineTo(-110, -H); c.fill(); }
      else { c.beginPath(); c.arc(0, 0, s, 0, 6.2832); c.fill(); }
      c.restore();
    }
    if (alive && T < 3.4) endRaf = requestAnimationFrame(step); else { c.clearRect(0, 0, W, H); endCv.style.display = 'none'; }
  };
  endRaf = requestAnimationFrame(step);
}
document.addEventListener('DOMContentLoaded', () => { applyEvent(TG_FALLBACK); setInterval(renderEventBanner, 60000); });

// ============================================================================
// ARCTIC CHESTS (client). The server decides which levels carry chests every 3 minutes and which tiles hold them.
// ============================================================================
let chestTiles = null, chestGot = new Set(), chestType = 'n', chestSlot = 0, chestLevel = '', chestFetchedAt = 0;
const CHEST = { state: null, me: null, offset: 0, feedSeen: -1, timer: 0, busy: false, odds: null, hist: null, showOdds: false, showHist: false };
const CHEST_NAMES = { n: 'Arctic Chest', p: 'Premium Arctic Chest' };
const CH_SELL = { 'tile:glacier': 2, 'fx:icicle': 5, 'theme:polarnight': 12, 'death:avalanche': 30, 'buddy:penguin': 70, 'win:auroraburst': 150, 'frame:cryocore': 350 };
const CH_TIER_COL = ['#9aa7b4', '#4fd18a', '#4aa8ff', '#b36bff', '#ffb02e', '#ff4f81', '#6ff0ff', '#ff3b3b'];
const chOnline = () => !!getAuthUser() && !(typeof OFFLINE_MODE !== 'undefined' && OFFLINE_MODE) && !!API_BASE_URL;
const chAnnounceOn = () => { try { return localStorage.getItem('et_chest_announce') !== '0'; } catch (e) { return true; } };
function chestSetAnnounce(on) { try { localStorage.setItem('et_chest_announce', on ? '1' : '0'); } catch (e) {} }
const chNow = () => Date.now() + CHEST.offset;
const fmtMMSS = ms => { ms = Math.max(0, Math.round(ms / 1000)); return Math.floor(ms / 60) + ':' + String(ms % 60).padStart(2, '0'); };
const pctTxt = p => String(+Number(p).toFixed(4));
function chestUserChanged(u) {
  const b = document.getElementById('mini-admin-btn'); if (b) b.classList.toggle('hidden', !(u && ((u.unlocked && (u.unlocked.death || []).includes('banhammer')))));
  if (u && u.chests) { CHEST.me = Object.assign({}, CHEST.me, { chestN: u.chests.n, chestP: u.chests.p, opened: u.chests.opened, potions: (u.potions || {}).luck || 0, luckUntil: u.luckUntil || 0, coins: u.coins || 0, chestUp: u.chests.up || 0 }); CHEST.me.tileChance = 20 + 5 * Math.min(6, CHEST.me.chestUp); CHEST.me.nextUpCost = [40, 80, 150, 250, 400, 600][CHEST.me.chestUp] || 0; chestHud(); }
}

// ---- in-game: icons on chest tiles + picking them up ----
async function chestPrepare(level) {
  const id = level && level.id ? String(level.id) : '';
  const blocked = !id || !chOnline() || (typeof isBattleMode !== 'undefined' && isBattleMode) || (typeof isPlaytesting !== 'undefined' && isPlaytesting) || (typeof replayPlay !== 'undefined' && replayPlay);
  if (blocked) { chestTiles = null; chestLevel = ''; return; }
  if (id === chestLevel && chestTiles && Date.now() - chestFetchedAt < 60000) return;
  chestLevel = id; chestTiles = null;
  try {
    const d = await apiRequest('/api/chest/level/' + id, { retry: false, timeout: 10000, auth: !!getAuthUser() });
    CHEST.offset = (d.now || Date.now()) - Date.now();
    if (chestLevel !== id) return;
    chestFetchedAt = Date.now(); chestSlot = d.slot; chestType = d.type || 'n';
    chestTiles = d.tiles && d.tiles.length ? new Set(d.tiles) : null; chestGot = new Set();
  } catch (e) { chestTiles = null; }
}
function chestOnHit(t) {
  if (!chestTiles || t.noteIdx === undefined || !chestTiles.has(t.noteIdx) || chestGot.has(t.noteIdx)) return;
  if ((typeof isBattleMode !== 'undefined' && isBattleMode) || (typeof replayPlay !== 'undefined' && replayPlay)) return;
  chestGot.add(t.noteIdx);
  const id = chestLevel, slot = chestSlot, type = chestType;
  apiRequest('/api/chest/pickup', { method: 'POST', auth: true, body: { levelId: id, slot, tile: t.noteIdx } }).then(d => {
    if (d.already) return;
    if (d.full) { chestFullNote(d.type || type, d.cap); return; }
    chestPop(CHEST_NAMES[d.type || type]);
    CHEST.me = Object.assign({}, CHEST.me, { chestN: d.chestN, chestP: d.chestP });
    if (d.nowFull) chestFullNote(d.type || type, d.cap, true);
  }).catch(e => { if (e && e.message) toast(e.message, 'bad'); });
}
let chestFullAt = 0;
function chestFullNote(type, cap, justNow) {   // storage holds 50 of each chest: tell the player (not more than every 15 s)
  if (Date.now() - chestFullAt < 15000) return; chestFullAt = Date.now();
  toast('📦 ' + (justNow ? 'Your ' : 'Your ') + CHEST_NAMES[type] + ' storage is ' + (justNow ? 'now ' : '') + 'FULL (' + (cap || 50) + '/' + (cap || 50) + ')! ' + (justNow ? 'Open some to keep collecting.' : 'That chest was not collected - open some first.'), 'bad');
}
function chestPop(name) {
  const el = document.createElement('div'); el.className = 'chest-pop'; el.textContent = '📦 ' + name + ' found!'; document.body.appendChild(el);
  setTimeout(() => el.remove(), 1800);
  for (let i = 0; i < 14; i++) particles.push(new Particle(Math.random() * 360, 560));
}
function drawChestIcon(c, x, y, prem, alpha) {
  const bob = Math.sin(performance.now() / 260 + x) * 2.5, w = 52, h = 34; c.save(); c.globalAlpha = Math.max(0.4, alpha); c.translate(x, y + bob);
  c.shadowColor = prem ? '#d99bff' : '#9fe8ff'; c.shadowBlur = prem ? 20 + 8 * Math.sin(performance.now() / 180) : 12;
  const body = prem ? '#e2a91c' : '#8fd3ff', lid = prem ? '#a87a0a' : '#3b8fc4', trim = prem ? '#fff3b0' : '#ffffff';
  c.lineWidth = 3; c.strokeStyle = '#08121f'; c.lineJoin = 'round';
  c.fillStyle = body; c.beginPath(); c.roundRect(-w / 2, -h / 2 + 8, w, h - 8, 5); c.fill(); c.shadowBlur = 0; c.stroke();
  c.fillStyle = lid; c.beginPath(); c.moveTo(-w / 2, -h / 2 + 10); c.quadraticCurveTo(0, -h / 2 - 14, w / 2, -h / 2 + 10); c.closePath(); c.fill(); c.stroke();
  c.shadowBlur = 0; c.fillStyle = trim; c.fillRect(-w / 2, -h / 2 + 9, w, 3); c.beginPath(); c.roundRect(-5, -h / 2 + 6, 10, 13, 2); c.fill();
  c.fillStyle = '#222'; c.beginPath(); c.arc(0, -h / 2 + 13, 2, 0, 6.2832); c.fill();
  if (prem) { c.fillStyle = '#fff'; c.globalAlpha *= 0.5 + 0.5 * Math.sin(performance.now() / 150); c.fillRect(w / 2 - 6, -h / 2 - 2, 3, 9); c.fillRect(w / 2 - 9, -h / 2 + 1, 9, 3); }
  c.restore();
}

// ---- polling: countdown, rainbow levels, luck, announcements ----
async function chestPoll() {
  if (!API_BASE_URL || (typeof OFFLINE_MODE !== 'undefined' && OFFLINE_MODE) || document.hidden) return;
  const inPlay = (typeof gameActive !== 'undefined' && gameActive); if (inPlay) return;
  try {
    const d = await apiRequest('/api/chest/state?since=' + Math.max(0, CHEST.feedSeen), { auth: !!getAuthUser(), retry: false, timeout: 15000 });
    CHEST.state = d; CHEST.offset = d.now - Date.now(); if (d.me) CHEST.me = d.me;
    if (CHEST.feedSeen < 0) CHEST.feedSeen = d.feedSeq;   // first load: don't replay old announcements
    else for (const ev of d.feed) { if (ev.id > CHEST.feedSeen) { CHEST.feedSeen = ev.id; chestBanner(ev); } }
    chestMark(); chestHud();
    if (d.rain && d.rain.id !== CHEST.rainSeen && d.rain.until - Date.now() - CHEST.offset > 12000) { CHEST.rainSeen = d.rain.id; chestRain(d.rain); }
    if (CHEST.lastSlot !== undefined && CHEST.lastSlot !== d.slot) { chestMark(); } CHEST.lastSlot = d.slot;
  } catch (e) {}
}
function chestBanner(ev) {
  if (!chAnnounceOn()) return;
  const el = document.createElement('div'); el.className = 'chest-banner'; el.innerHTML = `🎉 <b>${esc2(ev.user)}</b> pulled <b>${esc2(ev.item)}</b> <small>(${esc2(ev.tier)} · ${pctTxt(ev.pct)}%)</small> from a ${esc2(ev.chest)}!`;
  document.body.appendChild(el); setTimeout(() => el.remove(), 7000);
}
function chestMark() {
  const rows = document.querySelectorAll('#browse-levels-menu .song-row[data-level-id]'), sp = (CHEST.state && CHEST.state.spawns) || [];
  rows.forEach(r => {
    const hit = sp.find(x => x.id === r.dataset.levelId), has = r.classList.contains('chest-rainbow');
    if (hit && !has) { r.classList.add('chest-rainbow'); const t = r.querySelector('.song-title'); if (t && !t.querySelector('.chest-tag')) t.insertAdjacentHTML('beforeend', ` <span class="chest-tag ${hit.type === 'p' ? 'prem' : ''}">${hit.type === 'p' ? '💎 PREMIUM CHEST' : '📦 CHEST'}</span>`); }
    else if (!hit && has) { r.classList.remove('chest-rainbow'); r.querySelectorAll('.chest-tag').forEach(x => x.remove()); }
  });
  const hdr = document.querySelector('#browse-levels-menu .header-right');
  if (hdr && !document.getElementById('chest-timer')) { const s = document.createElement('span'); s.id = 'chest-timer'; hdr.prepend(s); }
}
function chestTick() {
  const st = CHEST.state, tm = document.getElementById('chest-timer');
  if (st && tm) { const left = st.nextAt - chNow(); tm.textContent = '📦 ' + fmtMMSS(left); tm.title = 'New chest levels in ' + fmtMMSS(left) + ' (they change every 3 minutes) - tap to skip the wait for 50 coins'; tm.onclick = chestSkip; if (left <= 0 && Date.now() - (CHEST.lastPoll || 0) > 4000) { CHEST.lastPoll = Date.now(); chestPoll(); } }
  chestHud();
  document.querySelectorAll('[data-luck]').forEach(e => { const l = (CHEST.me && CHEST.me.luckUntil || 0) - chNow(); e.textContent = l > 0 ? fmtMMSS(l) : 'off'; });
}
function chestHud() {
  let el = document.getElementById('luck-hud'); const left = (CHEST.me && CHEST.me.luckUntil || 0) - chNow(), inPlay = (typeof gameActive !== 'undefined' && gameActive);
  if (left > 0 && !inPlay) { if (!el) { el = document.createElement('div'); el.id = 'luck-hud'; document.body.appendChild(el); } el.innerHTML = '🍀 <b>Luck</b> ' + fmtMMSS(left); }
  else if (el) el.remove();
}
setInterval(chestTick, 1000);
setInterval(chestPoll, 30000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) chestPoll(); });
document.addEventListener('DOMContentLoaded', () => {
  const cb = document.getElementById('setting-chest-announce'); if (cb) cb.checked = chAnnounceOn(); const tf = document.getElementById('setting-token-fx'); if (tf) tf.checked = tkFxOn();
  setTimeout(chestPoll, 1500);
  const mo = new MutationObserver(() => { clearTimeout(chestMark._t); chestMark._t = setTimeout(chestMark, 120); });
  const bm = document.getElementById('browse-levels-menu'); if (bm) mo.observe(bm, { childList: true, subtree: true });
});

// ---- Locker: Chests tab ----
const lkSell = (kind, id) => { const k = kind + ':' + id; if (CH_SELL[k]) return CH_SELL[k]; const it = XM.data && XM.data.items.find(i => i.key === k); return it ? (it.price ? Math.max(1, Math.round(it.price / 2)) : 20) : 0; };
function xmChestsHtml(d) {
  const me = CHEST.me || { chestN: 0, chestP: 0, potions: 0, luckUntil: 0, coins: d.coins, opened: 0 }, luck = me.luckUntil - chNow() > 0;
  const openRow = (type, have) => [1, 3, 5, 10].map(n => `<button class="btn ${have >= n ? 'pink' : ''}" ${have >= n ? '' : 'disabled'} onclick="chestOpen('${type}',${n})">${n}×</button>`).join('');
  return `<div class="note center">Chests appear on levels every 3 minutes (look for the <b>rainbow</b> levels in Browse). Hit a 📦 tile to collect it. Duplicates refund 🪙1.</div>
  <div class="ch-grid">
    <div class="ch-card"><div class="ch-ico">📦</div><b>Arctic Chest</b><small>You have <b>${me.chestN}</b> / ${me.cap || 50}</small><div class="ch-open">${openRow('n', me.chestN)}</div></div>
    <div class="ch-card prem"><div class="ch-ico">💎</div><b>Premium Arctic Chest</b><small>You have <b>${me.chestP}</b> / ${me.cap || 50}</small><div class="ch-open">${openRow('p', me.chestP)}</div></div>
  </div>
  <div class="ch-card wide"><div class="ch-ico">🧪</div><div style="flex:1;text-align:left"><b>Luck Potion</b> <small>boosts the rare tiers by +25% for 15 min (never the 06-Token tier)</small><br><small>You have <b>${me.potions}</b> · Luck: <b data-luck>${luck ? fmtMMSS(me.luckUntil - chNow()) : 'off'}</b></small></div>
    <div class="ch-open"><button class="btn pink" ${me.potions > 0 && !luck ? '' : 'disabled'} onclick="chestPotion('use')">Use</button><button class="btn" ${d.coins >= 15 ? '' : 'disabled'} onclick="chestPotion('buy')">Buy 🪙15</button></div></div>
  <div class="ch-card wide"><div class="ch-ico">🎯</div><div style="flex:1;text-align:left"><b>Tile Odds</b> <small>chance that each tile in a chest level holds a chest (no limit per level, always at least 1)</small><br><small>Now <b>${me.tileChance || 20}%</b>${me.nextUpCost ? ' → next <b>' + ((me.tileChance || 20) + 5) + '%</b>' : ' · <b>MAX</b>'}</small></div>
    <div class="ch-open"><button class="btn pink" ${me.nextUpCost && d.coins >= me.nextUpCost ? '' : 'disabled'} onclick="chestUpgrade()">${me.nextUpCost ? 'Upgrade 🪙' + me.nextUpCost : 'Maxed'}</button></div></div>
  <div class="ch-card wide"><div class="ch-ico">⏩</div><div style="flex:1;text-align:left"><b>Skip the wait</b> <small>everyone gets the next set of chest levels right now</small></div>
    <div class="ch-open"><button class="btn pink" ${d.coins >= 50 ? '' : 'disabled'} onclick="chestSkip()">Skip 🪙50</button></div></div>
  <div class="lk-chips"><button class="${CHEST.showOdds ? 'on' : ''}" onclick="chestToggle('odds')">📊 Odds</button><button class="${CHEST.showHist ? 'on' : ''}" onclick="chestToggle('hist')">🕘 My rolls</button></div>
  ${CHEST.showOdds ? chestOddsHtml(luck) : ''}${CHEST.showHist ? chestHistHtml() : ''}
  <div class="note center">Opened so far: <b>${me.opened}</b> · Tip: sell spare items from the 🔒 Locker tab.</div>${(getAuthUser() || {}).isAdmin ? `<div class="panel"><div class="section-title">🛠 ADMIN CHEST TOOLS <small>(real admins only)</small></div>
      <div class="ch-open" style="flex-wrap:wrap"><input id="ca-user" placeholder="Player name" maxlength="20" style="width:130px"><select id="ca-type"><option value="n">Arctic</option><option value="p">Premium</option></select><input id="ca-amt" type="number" value="1" style="width:70px"><button class="btn pink" onclick="chAdminGive(1)">Give</button><button class="btn" onclick="chAdminGive(-1)">Remove</button></div>
      <div class="ch-open" style="flex-wrap:wrap;margin-top:8px"><input id="ca-level" placeholder="Level name" maxlength="60" style="width:150px"><select id="ca-stype"><option value="n">Arctic</option><option value="p">Premium</option></select><input id="ca-scount" type="number" value="5" min="1" max="100" style="width:60px"><button class="btn pink" onclick="chAdminSpawn()">Spawn chests on level</button></div>
      <div class="ch-open" style="flex-wrap:wrap;margin-top:8px"><select id="ca-rtype"><option value="n">Arctic</option><option value="p">Premium</option></select><input id="ca-rcount" type="number" value="10" min="1" max="30" style="width:60px"><button class="btn pink" onclick="chAdminRain()">🌧 Chest rain on every screen</button></div>
      <div class="ch-open" style="flex-wrap:wrap;margin-top:8px"><input id="ca-revoke" placeholder="Player name" maxlength="20" style="width:130px"><button class="btn" onclick="chAdminRevoke()">Remove their 06-Token Pack</button></div>
      <small>Spawned chests stay for 10 minutes. Rain: everybody online sees chests fall (within ~30 s) and can tap each one once.</small></div>` : ''}`;
}
async function chestUpgrade() {
  if (CHEST.busy) return; CHEST.busy = true;
  try { const d = await apiRequest('/api/chest/upgrade', { method: 'POST', auth: true, body: {} }); CHEST.me = d.me; saveAuthSession(getAuthToken(), d.user); if (XM.data) XM.data.coins = d.me.coins; chestFetchedAt = 0; toast('🎯 Tile odds are now ' + d.me.tileChance + '%', 'good'); }
  catch (e) { toast(e.message, 'bad'); } CHEST.busy = false; if (XM.data) renderXmas();
}
async function chestSkip() {
  if (CHEST.busy || !getAuthUser()) { if (!getAuthUser()) toast('Log in to skip.', 'bad'); return; }
  if (!confirm('Skip the wait for everybody? It costs 50 coins.')) return;
  CHEST.busy = true;
  try { const d = await apiRequest('/api/chest/skip', { method: 'POST', auth: true, body: {} }); CHEST.me = d.me; saveAuthSession(getAuthToken(), d.user); if (XM.data) XM.data.coins = d.me.coins; chestFetchedAt = 0; toast('⏩ New chest levels!', 'good'); await chestPoll(); }
  catch (e) { toast(e.message, 'bad'); } CHEST.busy = false; if (XM.data) renderXmas();
}
// ---- chest rain (an admin made chests fall on every screen: tap them) ----
const rainImg = {};
function chestRainImg(prem) {
  if (rainImg[prem]) return rainImg[prem];
  const c = document.createElement('canvas'); c.width = 96; c.height = 72; const x = c.getContext('2d'); drawChestIcon(x, 48, 38, prem, 1);
  return (rainImg[prem] = c.toDataURL());
}
function chestRain(ev) {
  if (typeof OFFLINE_MODE !== 'undefined' && OFFLINE_MODE) return;
  const left = Math.max(5000, ev.until - chNow() - 6000), prem = ev.type === 'p', host = document.createElement('div'); host.className = 'chest-rain-host'; document.body.appendChild(host);
  const banner = document.createElement('div'); banner.className = 'chest-banner'; banner.textContent = (prem ? '💎 Premium chests' : '📦 Chests') + ' are falling! Tap them!'; document.body.appendChild(banner); setTimeout(() => banner.remove(), 5000);
  for (let i = 0; i < ev.n; i++) {
    const fall = 5000 + Math.random() * 3000, delay = Math.random() * Math.max(0, left - fall - 500);
    setTimeout(() => {
      const im = document.createElement('img'); im.className = 'chest-rain'; im.src = chestRainImg(prem); im.style.left = (4 + Math.random() * 84) + 'vw'; im.style.transitionDuration = (fall / 1000) + 's'; im.draggable = false;
      host.appendChild(im);
      requestAnimationFrame(() => requestAnimationFrame(() => { im.style.top = '110vh'; }));
      let done = false;
      const fin = () => { done = true; im.remove(); };
      im.addEventListener('pointerdown', e => {
        e.preventDefault(); if (done) return; fin();
        apiRequest('/api/chest/rain/claim', { method: 'POST', auth: true, body: { id: ev.id, i } }).then(d => { if (d.already) return; if (d.full) { chestFullNote(d.type || ev.type, d.cap); return; } if (d.nowFull) chestFullNote(d.type || ev.type, d.cap, true); chestPop(CHEST_NAMES[d.type || ev.type]); CHEST.me = Object.assign({}, CHEST.me, { chestN: d.chestN, chestP: d.chestP }); }).catch(e2 => { if (e2 && e2.message) toast(e2.message, 'bad'); });
      });
      setTimeout(() => { if (!done) fin(); }, fall + 400);
    }, delay);
  }
  setTimeout(() => host.remove(), left + 2000);
}
async function chestToggle(w) {
  if (w === 'odds') { CHEST.showOdds = !CHEST.showOdds; if (CHEST.showOdds && !CHEST.odds) { try { CHEST.odds = await apiRequest('/api/chest/odds'); } catch (e) { toast(e.message, 'bad'); } } }
  else { CHEST.showHist = !CHEST.showHist; if (CHEST.showHist) { try { CHEST.hist = (await apiRequest('/api/chest/history', { auth: true })).rolls; } catch (e) { toast(e.message, 'bad'); } } }
  renderXmas();
}
function chestOddsHtml(luck) {
  const o = CHEST.odds; if (!o) return '<div class="empty">Loading odds…</div>';
  const v = (t, i) => { const base = o[t].base[i], l = o[t].lucky[i]; return luck && Math.abs(l - base) > 1e-9 ? `<b>${pctTxt(l)}%</b> 🍀` : pctTxt(base) + '%'; };
  return `<div class="ch-odds"><table><tr><th>Tier</th><th>Item</th><th>Arctic</th><th>Premium</th></tr>` + o.items.map(it => `<tr style="color:${CH_TIER_COL[it.tier]}"><td>${esc2(o.tiers[it.tier])}</td><td>${esc2(it.name)}</td><td>${v('n', it.tier)}</td><td>${v('p', it.tier)}</td></tr>`).join('') + `</table><small>Each opening is one roll from 0 to 100. Pulls under ${o.announceUnder}% are announced to everyone (turn off in Settings).${luck ? ' Showing your 🍀 Luck odds.' : ''} The 06-Token Pack contains: Ban Hammer death FX, Unban win FX, 06-Token Rainbow tiles, Halo frame, Chest buddy and an animated Night menu, plus the 06-Token button (play effects on other players' screens and send short messages).</small></div>`;
}
function chestHistHtml() {
  const h = CHEST.hist; if (!h) return '<div class="empty">Loading…</div>'; if (!h.length) return '<div class="empty">No rolls yet - open a chest!</div>';
  return '<div class="ch-hist">' + h.map(r => `<div class="ch-h" style="border-left-color:${CH_TIER_COL[r.tier]}"><b style="color:${CH_TIER_COL[r.tier]}">${esc2(r.item)}</b> <small>${esc2(r.tierName)} · ${r.chest === 'p' ? 'Premium' : 'Arctic'}${r.lucky ? ' · 🍀' : ''}${r.dupe ? ' · dupe +🪙1' : ''}</small><br><small>rolled <b>${r.roll.toFixed(4)}</b>${r.need === null ? ' — the top tier!' : ` · next tier needed under ${r.need.toFixed(2)} (missed by ${(r.missedBy).toFixed(2)})`}</small></div>`).join('') + '</div>';
}
async function chestPotion(act) {
  if (CHEST.busy) return; CHEST.busy = true;
  try { const d = await apiRequest('/api/potion/' + act, { method: 'POST', auth: true, body: { kind: 'luck', qty: 1 } }); CHEST.me = d.me; saveAuthSession(getAuthToken(), d.user); if (XM.data) XM.data.coins = d.me.coins; toast(act === 'buy' ? '🧪 Luck Potion bought' : '🍀 Luck is active for 15 minutes!', 'good'); chestHud(); }
  catch (e) { toast(e.message, 'bad'); } CHEST.busy = false; renderXmas();
}
async function chestOpen(type, count) {
  if (CHEST.busy) return; CHEST.busy = true;
  try {
    const d = await apiRequest('/api/chest/open', { method: 'POST', auth: true, body: { type, count } });
    CHEST.me = d.me; saveAuthSession(getAuthToken(), d.user); if (XM.data) XM.data.coins = d.me.coins;
    await chestReveal(d);
  } catch (e) { toast(e.message, 'bad'); }
  CHEST.busy = false; if (XM.tab === 'chests' || XM.tab === 'locker') { try { XM.data = await apiRequest('/api/xmas/state', { auth: true }); } catch (e) {} renderXmas(); }
}
async function chestReveal(d) {
  const wait = ms => new Promise(r => setTimeout(r, ms)), single = d.results.length === 1;
  const ov = document.createElement('div'); ov.id = 'chest-open';
  ov.innerHTML = `<div class="co-wrap"><div class="co-title">${d.type === 'p' ? '💎' : '📦'} ${CHEST_NAMES[d.type]} ×${d.count} ${d.lucky ? '<small>🍀 Luck active</small>' : ''}</div><div class="co-list"></div><div class="co-foot"></div></div>`;
  document.body.appendChild(ov); const list = ov.querySelector('.co-list'); let skip = false; ov.onclick = () => { skip = true; };
  let best = -1;
  for (const r of d.results) {
    const row = document.createElement('div'); row.className = 'co-row spin' + (single ? ' big' : ''); row.style.setProperty('--tc', CH_TIER_COL[r.tier]);
    row.innerHTML = `<span class="co-roll">0.0000</span><div class="co-item"><b>…</b><small>rolling</small></div><div class="co-near"></div>`; list.appendChild(row); row.scrollIntoView({ block: 'nearest' });
    const el = row.querySelector('.co-roll'), dur = skip ? 0 : (single ? 1500 : 360), t0 = performance.now();
    while (!skip) { const k = Math.min(1, (performance.now() - t0) / dur); el.textContent = (100 * (1 - Math.pow(1 - k, 3)) * (k < 1 ? Math.random() * 0.4 + 0.6 : 1)).toFixed(4); if (k >= 1) break; await wait(45); }
    el.textContent = r.roll.toFixed(4); row.classList.remove('spin'); row.classList.add('t' + r.tier);
    row.querySelector('.co-item').innerHTML = `<b>${esc2(r.item.name)}</b><small>${esc2(r.tierName)} · ${pctTxt(r.pct)}% odds${r.dupe ? ' · duplicate → +🪙1' : ' · NEW!'}</small>`;
    row.querySelector('.co-near').innerHTML = r.need === null ? '👑 THE TOP TIER!' : (r.missedBy < 1 ? '<span class="close">SO CLOSE!</span> ' : '') + `next tier needed under <b>${r.need.toFixed(2)}</b> · missed by <b>${r.missedBy.toFixed(2)}</b>`;
    if (r.tier > best) best = r.tier;
    if (r.tier >= 5 && !skip) { try { playEndFx('win', r.tier === 7 ? 'fireworks' : 'giftburst', true); } catch (e) {} }
    if (!skip) await wait(single ? 500 : 110);
  }
  const foot = ov.querySelector('.co-foot'); foot.innerHTML = (d.refund ? `<div>Duplicates refunded <b>🪙${d.refund}</b></div>` : '') + '<button class="btn pink" id="co-done">Done</button>';
  if (best === 7) foot.insertAdjacentHTML('afterbegin', '<div class="co-admin">👑 06-TOKEN PACK UNLOCKED! A 🛡 06-Token button is now under your profile picture.</div>');
  ov.onclick = null; await new Promise(res => { document.getElementById('co-done').onclick = res; }); ov.remove();
}
async function xmSell(kind, id) {
  const price = lkSell(kind, id), info = (COSMETIC_INFO[kind] && COSMETIC_INFO[kind][id]) || [id];
  if (!price || !(await uiConfirm('Sell ' + info[0] + ' for 🪙' + price + '? You can\'t get it back except from chests/shop.', 'Sell', true))) return;
  try { const d = await apiRequest('/api/locker/sell', { method: 'POST', auth: true, body: { key: kind + ':' + id } }); CHEST.me = d.me; saveAuthSession(getAuthToken(), d.user); XM.data = await apiRequest('/api/xmas/state', { auth: true }); toast('Sold for 🪙' + price, 'good'); }
  catch (e) { toast(e.message, 'bad'); } renderXmas();
}

// ---- 06-Token (the Admin Pack toolkit): effects on other players' screens + short messages. It can NOT give stats, coins or chests. ----
const TK_FX = [['banhammer', '🔨', 'Ban Hammer'], ['unban', '✅', 'Unban'], ['avalanche', '🏔', 'Avalanche'], ['shatter', '🧊', 'Shatter'], ['snowpoof', '☁️', 'Snow Poof'], ['ashes', '🔥', 'Ashes'], ['baubles', '🎄', 'Baubles'], ['fireworks', '🎆', 'Fireworks'], ['giftburst', '🎁', 'Gift Burst'], ['snowstorm', '🌨', 'Snowstorm'], ['lightshow', '💡', 'Light Show'], ['auroraburst', '🌌', 'Aurora']];
const TK = { info: null };
const tkKind = id => ['banhammer', 'avalanche', 'shatter', 'ashes', 'snowpoof'].includes(id) ? 'death' : 'win';
function openMiniAdmin() {
  ensureOverlay('mini-admin-menu'); toggleMenu('mini-admin-menu');
  const u = getAuthUser() || {};
  document.getElementById('mini-admin-menu').innerHTML = `<div class="tk-wrap">
    <div class="tk-hero"><div class="tk-ring"></div><div class="tk-title">06-TOKEN</div><div class="tk-sub">Pack owner toolkit · ${esc2(u.username || '')}</div><button class="off-btn tk-x" onclick="toggleMenu('main-menu')">✕ Close</button></div>
    <div class="tk-note">Play effects on other players' screens and send short messages. <b>No stats, coins or chests</b> — just show.</div>
    <div class="tk-card"><div class="tk-h">🎯 TARGET PLAYER <span class="tk-badge" id="tk-left"></span></div>
      <div class="tk-row"><input id="tk-user" list="tk-online" placeholder="Pick or type a player (online)" maxlength="20" autocomplete="off"><button class="btn" onclick="tkRefresh()">↻</button></div><datalist id="tk-online"></datalist>
      <label class="tk-prev"><input type="checkbox" id="tk-prev"> 👁 Preview on my own screen (doesn't use up anything)</label>
      <div class="tk-grid">${TK_FX.map(([id, ic, nm]) => `<button class="tk-fx" onclick="tkFx('${id}')"><span>${ic}</span>${nm}</button>`).join('')}</div>
      <div class="tk-small">Max <b id="tk-per">10</b> actions per player per day (effects + messages together).</div></div>
    <div class="tk-card"><div class="tk-h">📣 MESSAGE <span class="tk-badge" id="tk-every"></span></div>
      <input id="tk-msg" placeholder="Short message (100 characters)" maxlength="100">
      <div class="tk-row"><button class="btn pink" onclick="tkSay(true)">📢 Announce to everyone</button><button class="btn" onclick="tkSay(false)">💬 Send to target</button></div>
      <div class="tk-small">Everyone: <b id="tk-emax">15</b> per day · Target player: counts toward their daily limit above.</div></div>
    <div class="tk-card"><div class="tk-h">✨ YOUR LOOK</div>
      <div class="tk-row"><button class="btn pink" onclick="miniAdminEquip(true)">Equip full 06-Token Pack</button><button class="btn" onclick="miniAdminEquip(false)">Unequip</button></div>
      <div class="tk-small">Ban Hammer · Unban · Rainbow tiles · Halo frame · Chest buddy · Night menu.</div></div>
  </div>`;
  tkRefresh();
}
async function tkRefresh() {
  try {
    const d = await apiRequest('/api/token/online', { auth: true, retry: false }); TK.info = d;
    const dl = document.getElementById('tk-online'); if (dl) dl.innerHTML = d.players.map(n => `<option value="${esc2(n)}">`).join('');
    const ev = document.getElementById('tk-every'); if (ev) ev.textContent = d.unlimited ? 'unlimited' : d.everyoneLeft + ' / ' + d.everyoneMax + ' left today';
    const lf = document.getElementById('tk-left'); if (lf) lf.textContent = d.players.length + ' online';
    const pp = document.getElementById('tk-per'); if (pp) pp.textContent = d.perPlayerMax; const em = document.getElementById('tk-emax'); if (em) em.textContent = d.everyoneMax;
  } catch (e) { toast(e.message, 'bad'); }
}
async function tkFx(id) {
  const kind = tkKind(id);
  if ((document.getElementById('tk-prev') || {}).checked) { playEndFx(kind, id, true); return; }
  const name = (caVal('tk-user') || '').trim(); if (!name) { toast('Pick a player first (or tick Preview).', 'bad'); return; }
  try { const d = await apiRequest('/api/token/fx', { method: 'POST', auth: true, body: { username: name, id } }); toast('Played on ' + d.player + (d.left === null ? '' : ' · ' + d.left + ' left today for them'), 'good'); }
  catch (e) { toast(e.message, 'bad'); }
}
async function tkSay(all) {
  const message = (caVal('tk-msg') || '').trim(); if (!message) { toast('Write a message first.', 'bad'); return; }
  const name = (caVal('tk-user') || '').trim(); if (!all && !name) { toast('Pick a player first.', 'bad'); return; }
  try {
    const d = await apiRequest('/api/token/say', { method: 'POST', auth: true, body: { message, username: all ? '' : name } });
    toast(all ? 'Announced to everyone' + (d.left === null ? '' : ' · ' + d.left + ' left today') : 'Sent to ' + d.player + (d.left === null ? '' : ' · ' + d.left + ' left today for them'), 'good');
    if (all) { const el = document.getElementById('tk-msg'); if (el) el.value = ''; tkRefresh(); }
  } catch (e) { toast(e.message, 'bad'); }
}
// receiving side (called from the live connection in battle.js)
const tkFxOn = () => { try { return localStorage.getItem('et_token_fx') !== '0'; } catch (e) { return true; } };
function tokenSetFx(on) { try { localStorage.setItem('et_token_fx', on ? '1' : '0'); } catch (e) {} }
function tokenBanner(text) { const el = document.createElement('div'); el.className = 'token-banner'; el.innerHTML = text; document.body.appendChild(el); setTimeout(() => el.remove(), 6500); }
function tokenOnSay(d) { tokenBanner('🛡 <b>' + esc2(d.from) + '</b> <small>06-Token' + (d.to ? ' · to you' : '') + '</small><br>' + esc2(d.message)); }
function tokenOnFx(d, tries) {
  if (!tkFxOn()) return;
  tries = tries || 0;
  if (typeof gameActive !== 'undefined' && gameActive && tries < 60) { setTimeout(() => tokenOnFx(d, tries + 1), 1000); return; }   // never in the middle of a run: wait until it is over
  if (typeof gameActive !== 'undefined' && gameActive) return;
  if (tries === 0 || true) tokenBanner('🛡 <b>' + esc2(d.from) + '</b> <small>06-Token</small> played an effect on you');
  playEndFx(d.kind === 'death' ? 'death' : 'win', d.id, true);
}
async function chAdminCall(path, body, okMsg) {
  try { const d = await apiRequest(path, { method: 'POST', auth: true, body }); toast(okMsg(d), 'good'); chestPoll(); return d; } catch (e) { toast(e.message, 'bad'); }
}
const caVal = id => (document.getElementById(id) || {}).value;
function chAdminGive(sign) { chAdminCall('/api/admin/chest/give', { username: caVal('ca-user'), type: caVal('ca-type'), amount: sign * Math.abs(Number(caVal('ca-amt')) || 0) }, d => d.username + ' now has ' + d.chestN + ' Arctic / ' + d.chestP + ' Premium'); }
function chAdminRevoke() { const n = (caVal('ca-revoke') || '').trim(); if (!n) { toast('Type a player name first.', 'bad'); return; } if (!confirm('Remove the 06-Token Pack from ' + n + '?')) return; chAdminCall('/api/admin/chest/revoke-token', { username: n }, d => d.username + ' no longer has the 06-Token Pack'); }
function chAdminSpawn() { chAdminCall('/api/admin/chest/spawn', { name: caVal('ca-level'), type: caVal('ca-stype'), count: Number(caVal('ca-scount')) || 5, minutes: 10 }, d => d.tiles + ' chests placed on ' + d.level); }
function chAdminRain() { chAdminCall('/api/admin/chest/rain', { type: caVal('ca-rtype'), count: Number(caVal('ca-rcount')) || 10 }, d => 'Chest rain started (' + d.n + ' chests)'); }
async function miniAdminEquip(on) {
  const u = getAuthUser(); if (!u) return;
  const set = on ? { death: 'banhammer', win: 'unban', tile: 'adminglow', frame: 'adminhalo', buddy: 'adminchest', theme: 'adminnight' } : { death: 'default', win: 'default', tile: 'default', frame: 'none', buddy: 'none', theme: 'default' };
  try { const d = await apiRequest('/api/profile/cosmetics', { method: 'PATCH', auth: true, body: Object.assign({}, u.cosmetics, set) }); saveAuthSession(getAuthToken(), d.user); applyMenuTheme(d.user); toast(on ? 'Admin Pack equipped 🛡' : 'Admin Pack unequipped', 'good'); }
  catch (e) { toast(e.message, 'bad'); }
}

// ---- secret code: type it anywhere (or into any text box) to open "Recover my data". Everything on that screen comes from THIS device only - it never asks the server for anything:
//   the admin backup saved in this browser, your own My Levels (with music), levels downloaded for Offline Mode, and a button to put a levels file back into My Levels.
const VAULT_CODE = 'abraham2019';
let vaultBuf = '', recBusy = false;
const recBlobToUrl = b => new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => res(null); r.readAsDataURL(b); });
const recDate = () => new Date().toISOString().slice(0, 10);
function recSave(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { a.remove(); URL.revokeObjectURL(a.href); }, 20000);
}
async function recScan() {
  const out = { vault: null, mine: [], off: [] };
  try { const sv = await BkDB.get('latest'); if (sv && sv.blob) out.vault = sv; } catch (e) {}
  try { out.mine = (typeof myLevels !== 'undefined' ? myLevels : []).filter(l => l && Array.isArray(l.data)); } catch (e) {}
  try { if (typeof OffDB !== 'undefined') out.off = (await OffDB.all('levels')) || []; } catch (e) {}
  return out;
}
async function openRecovery() {
  if (recBusy) return;
  const sc = await recScan(); window._rec = sc;
  let m = document.getElementById('recovery-modal'); if (m) m.remove();
  m = document.createElement('div'); m.id = 'recovery-modal'; m.className = 'rec-modal';
  const row = (ico, title, info, btn, fn, ok) => `<div class="rec-row${ok ? '' : ' none'}"><div class="rec-ico">${ico}</div><div class="rec-txt"><b>${title}</b><small>${info}</small></div>${ok ? `<button class="btn pink" onclick="${fn}">${btn}</button>` : '<span class="rec-none">none found</span>'}</div>`;
  const mb = n => (Math.round(n / 1048576 * 10) / 10) + ' MB';
  m.innerHTML = `<div class="rec-box"><div class="rec-h">♻ RECOVER MY DATA <button class="off-btn" onclick="document.getElementById('recovery-modal').remove()">✕</button></div>
    <div class="rec-note">Everything here is read from <b>this browser only</b> - no server is used. Download the files and keep them safe.</div>
    ${row('🛡', 'Admin backup copy', sc.vault ? 'Saved ' + esc2(new Date(sc.vault.at || Date.now()).toLocaleString()) + ' · ' + mb(sc.vault.size || sc.vault.blob.size) + ' · everything in the game incl. password hashes - keep private' : 'Made by the Admin → Backup tab on an admin device', 'Download', 'recGetVault()', !!sc.vault)}
    ${row('🎵', 'My Levels (with music)', sc.mine.length + ' level' + (sc.mine.length === 1 ? '' : 's') + ' saved on this device', 'Download', 'recGetLevels(\'mine\')', sc.mine.length > 0)}
    ${row('📥', 'Offline Mode levels', sc.off.length + ' level' + (sc.off.length === 1 ? '' : 's') + ' downloaded for offline play (with music)', 'Download', 'recGetLevels(\'off\')', sc.off.length > 0)}
    <div class="rec-row"><div class="rec-ico">⬆</div><div class="rec-txt"><b>Put levels back</b><small>Choose a levels file from above - they are added to My Levels, ready to publish again</small></div><label class="btn ghost" style="cursor:pointer">Choose file<input type="file" accept=".json" style="display:none" onchange="recImport(this)"></label></div>
    <div id="rec-status" class="rec-note">Ready.</div></div>`;
  document.body.appendChild(m);
}
const recStatus = t => { const e = document.getElementById('rec-status'); if (e) e.textContent = t; };
function recGetVault() { const sv = (window._rec || {}).vault; if (!sv) return; recSave(sv.blob, '06tiles-backup-' + new Date(sv.at || Date.now()).toISOString().slice(0, 10) + '.jsonl'); recStatus('Downloaded. Keep that file private - it contains password hashes.'); }
async function recGetLevels(which) {
  if (recBusy) return; recBusy = true;
  try {
    const list = which === 'mine' ? window._rec.mine : window._rec.off, parts = ['{"v":1,"kind":"' + (which === 'mine' ? 'my-levels' : 'offline-levels') + '","at":"' + new Date().toISOString() + '","levels":[\n'];
    for (let i = 0; i < list.length; i++) {
      recStatus('Packing ' + (i + 1) + ' / ' + list.length + '…');
      const lv = list[i]; let audio = null;
      try {
        let b = null;
        if (which === 'mine') b = await LevelAudio.get(lv.id);
        else b = await OffDB.get('blobs', offAudioKey(lv));
        if (b && b.size && !String(b.type || '').startsWith('video')) audio = await recBlobToUrl(b);
      } catch (e) {}
      const copy = Object.assign({}, lv); delete copy.audio;
      parts.push((i ? ',\n' : '') + JSON.stringify({ level: copy, audio }));
    }
    parts.push('\n]}');
    recSave(new Blob(parts, { type: 'application/json' }), '06tiles-' + (which === 'mine' ? 'my-levels-' : 'offline-levels-') + recDate() + '.json');
    recStatus('Done - ' + list.length + ' level' + (list.length === 1 ? '' : 's') + ' saved to a file.');
  } catch (e) { recStatus('Failed: ' + (e.message || e)); }
  recBusy = false;
}
async function recImport(inp) {
  const f = inp.files && inp.files[0]; if (!f || recBusy) return; recBusy = true;
  try {
    const d = JSON.parse(await f.text()); const items = Array.isArray(d.levels) ? d.levels : [];
    let ok = 0; const have = new Set(myLevels.map(l => l.id));
    for (const it of items) {
      const lv = it && it.level; if (!lv || !Array.isArray(lv.data) || !lv.data.length) continue;
      const c = JSON.parse(JSON.stringify(lv));
      if (d.kind !== 'my-levels' || !c.id || have.has(c.id)) c.id = makeLevelId();
      have.add(c.id);
      delete c.onlineId; delete c.published; delete c.pubTiles; delete c.pubFx; delete c.verifiedHash; c.createdAt = c.createdAt || Date.now(); c.plays = c.plays || 0;
      if (!c.name) c.name = 'Recovered level';
      if (it.audio) { try { await LevelAudio.put(c.id, await (await fetch(it.audio)).blob()); } catch (e) {} }
      myLevels.push(c); ok++;
      recStatus('Adding ' + ok + ' / ' + items.length + '…');
    }
    persistMyLevels();
    try { if (typeof renderMyLevels === 'function' && !document.getElementById('my-levels-menu').classList.contains('hidden')) renderMyLevels(); } catch (e) {}
    recStatus(ok ? 'Added ' + ok + ' level' + (ok === 1 ? '' : 's') + ' to My Levels. Open My Levels to play or publish them.' : 'No levels found in that file.');
  } catch (e) { recStatus('That is not a levels file: ' + (e.message || e)); }
  inp.value = ''; recBusy = false;
}
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || !e.key || e.key.length !== 1) return;
  const t = e.target; if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || '') || t.isContentEditable)) return;
  vaultBuf = (vaultBuf + e.key.toLowerCase()).slice(-VAULT_CODE.length);
  if (vaultBuf === VAULT_CODE) { vaultBuf = ''; openRecovery(); }
});
document.addEventListener('input', e => {
  const t = e.target; if (!t || typeof t.value !== 'string' || t.type === 'password') return;
  if (t.value.trim().toLowerCase() === VAULT_CODE) { t.value = ''; openRecovery(); }
});
