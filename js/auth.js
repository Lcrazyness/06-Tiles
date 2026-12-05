// ============================================================================
// auth.js — online account, stats, profile icon, admin button.
// ============================================================================
const AUTH_TOKEN_KEY = 'et_authToken';
const AUTH_USER_KEY = 'et_authUser';

function getAuthToken() { return localStorage.getItem(AUTH_TOKEN_KEY) || ''; }
function getAuthUser() { try { return JSON.parse(localStorage.getItem(AUTH_USER_KEY) || 'null'); } catch { return null; } }

function saveAuthSession(token, user) {
  localStorage.setItem(AUTH_TOKEN_KEY, token);
  localStorage.setItem(AUTH_USER_KEY, JSON.stringify(user));
  currentProfile = user.username;
  localStorage.setItem(CURRENT_PROFILE_KEY, currentProfile);
  cosmeticTile = (user.cosmetics && user.cosmetics.tile) || 'default';
  cosmeticFx = (user.cosmetics && user.cosmetics.fx) || 'default';
  if (typeof applyMenuTheme === 'function') applyMenuTheme(user);
  if (typeof chestUserChanged === 'function') chestUserChanged(user);
  if (typeof applyEvent === 'function' && typeof EVENT_INFO !== 'undefined' && EVENT_INFO) setTimeout(() => applyEvent(EVENT_INFO), 0);
  refreshProfileButton();
  updateAdminButton(user);
  if (typeof restoreLostLevels === 'function') setTimeout(() => restoreLostLevels(false), 2500);
  if (user && user.warning && !warningShown && !warningAckPending) showWarning(user.warning);
}
function clearAuthSession() {
  localStorage.removeItem(AUTH_TOKEN_KEY);
  localStorage.removeItem(AUTH_USER_KEY);
  currentProfile = 'Guest';
  localStorage.setItem(CURRENT_PROFILE_KEY, 'Guest');
  refreshProfileButton();
  updateAdminButton(null);
}

function setAccountStatus(message, bad) {
  const el = document.getElementById('account-status');
  if (el) { el.textContent = message || ''; el.classList.toggle('bad', !!bad); }
}

function renderAccountModal() {
  const modal = document.getElementById('profile-modal');
  const user = getAuthUser();
  const st = (user && user.statistics) || {};
  modal.innerHTML = user ? screenHtml('ACCOUNT', 'closeAccountModal()', `
      <div class="panel profile-hero">
        <div class="avatar big ${frameClass(user)}">${user.profileIcon ? '<img src="' + escapeHtml(user.profileIcon) + '" alt="">' : escapeHtml(user.username.slice(0, 1).toUpperCase())}</div>
        <div><div class="hero-name">${escapeHtml(user.username)}</div><div class="hero-sub">${escapeHtml(user.title || 'Online account')}${user.isAdmin ? ' · Admin' : ''}</div></div>
      </div>
      <label class="btn btn-ghost" for="profile-icon-upload">Change profile icon</label>
      <input type="file" id="profile-icon-upload" accept="image/*" style="display:none" onchange="uploadProfileIcon(event)">
      <div class="panel note">★ ${user.stars || 0} stars · ${user.creatorPoints || 0} creator points · Games ${st.gamesPlayed || 0} · Completed ${st.gamesCompleted || 0} · Best score ${st.bestScore || 0}</div>
      ${xpPanelHtml(user)}${achievementsHtml(user)}${cosmeticsHtml(user)}
      <button class="btn btn-ghost" onclick="changeUsername()">✎ Change username</button>
      <button class="btn btn-ghost" onclick="openFriends()">👥 Friends</button>
      <button class="btn btn-ghost" onclick="logoutAccount()">Log out</button>`)
  : screenHtml('ACCOUNT', 'closeAccountModal()', `
      <div class="panel note">Log in to publish levels, rate them, show up on leaderboards and battle under your own name.</div>
      <input type="text" id="account-username" placeholder="Username or email" maxlength="254" autocomplete="username">
      <input type="email" id="account-email" placeholder="Email (only needed to create an account)" maxlength="254" autocomplete="email">
      <input type="password" id="account-password" placeholder="Password (8+ characters)" maxlength="128" autocomplete="current-password" onkeydown="if(event.key==='Enter')loginAccount()">
      <button class="btn btn-play" onclick="loginAccount()">LOG IN</button>
      <button class="btn btn-ghost" onclick="registerAccount()">CREATE ACCOUNT</button>
      <button class="btn btn-ghost" onclick="useDeviceCode()">📱 I have a device code</button>
      <div id="account-status" class="status-line"></div>`);
}

function closeAccountModal() {
  if (returnToEditorAfterAccount) { returnToEditorAfterAccount = false; toggleMenu(null); enterEditorView(); return; }
  toggleMenu('main-menu');
}
function openProfileModal() { renderAccountModal(); toggleMenu('profile-modal'); }

async function authSubmit(path, body, busy) {
  setAccountStatus(busy);
  try {
    const data = await apiRequest(path, { method: 'POST', body });
    saveAuthSession(data.token, data.user);
    if (typeof disconnectBattle === 'function') disconnectBattle();
    if (returnToEditorAfterAccount) { toast('Logged in - hit Publish again.', 'good'); closeAccountModal(); return; }
    renderAccountModal();
  } catch (e) { setAccountStatus(e.message, true); }
}
function registerAccount() {
  const username = (document.getElementById('account-username')?.value || '').trim();
  const email = (document.getElementById('account-email')?.value || '').trim();
  const password = document.getElementById('account-password')?.value || '';
  if (!username || !email || !password) { setAccountStatus('Enter a username, email, and password.', true); return; }
  authSubmit('/api/auth/register', { username, email, password }, 'Creating account…');
}
function loginAccount() {
  const usernameOrEmail = (document.getElementById('account-username')?.value || '').trim();
  const password = document.getElementById('account-password')?.value || '';
  if (!usernameOrEmail || !password) { setAccountStatus('Enter your username/email and password.', true); return; }
  authSubmit('/api/auth/login', { usernameOrEmail, password }, 'Logging in… (the server may need a moment to wake up)');
}
// An admin can give you a one-time code (or a link) that logs this device into an account without a password.
async function redeemDeviceCode(code) {
  const data = await apiRequest('/api/auth/device-code', { method: 'POST', body: { code } });
  saveAuthSession(data.token, data.user);
  if (typeof disconnectBattle === 'function') disconnectBattle();
  return data;
}
async function useDeviceCode() {
  const r = await openFormDialog({ title: 'Device code', message: 'Type the code an admin gave you. This device will be logged in to that account.', fields: [{ id: 'code', label: 'Code', type: 'text', value: '', maxlength: 20 }], okText: 'Link this device' });
  if (!r || !r.code.trim()) return;
  setAccountStatus('Linking this device…');
  try { const d = await redeemDeviceCode(r.code.trim()); toast(d.message || 'Device linked.', 'good'); renderAccountModal(); }
  catch (e) { setAccountStatus(e.message, true); }
}
async function redeemDeviceLinkFromUrl() {
  const m = /[#&?]device=([A-Za-z0-9-]{8,24})/.exec(location.hash || '');
  if (!m) return false;
  try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}   // the code is single-use, but don't leave it in the address bar
  try { const d = await redeemDeviceCode(m[1]); toast(d.message || 'Device linked.', 'good'); return true; }
  catch (e) { toast(e.message || 'That device link did not work.', 'bad'); return false; }
}
function logoutAccount() { clearAuthSession(); if (typeof disconnectBattle === 'function') disconnectBattle(); renderAccountModal(); }

// If the server was reset, this device still remembers who you were. One question (a new password) and the account is back online.
// The password itself is never stored on the device.
let recoveryAsked = false;
async function offerAccountRecovery(old) {
  let name = old.username;
  for (let tries = 0; tries < 3; tries++) {
    const r = await openFormDialog({ title: 'Bring your account back online?', message: 'The server was reset and "' + name + '" is no longer online. Your levels and progress are still on this device. Choose a password to put the account back online (8+ characters).',
      fields: tries ? [{ id: 'name', label: 'Username', type: 'text', value: name, maxlength: 20 }, { id: 'pw', label: 'Password', type: 'password', value: '', maxlength: 128 }] : [{ id: 'pw', label: 'Password', type: 'password', value: '', maxlength: 128 }], okText: 'Bring it back' });
    if (!r) { toast('You can do this later from the account menu: just sign up with the same name.'); return; }
    if (r.name) name = String(r.name).trim();
    try {
      const data = await apiRequest('/api/auth/register', { method: 'POST', body: { username: name, email: old.email, password: r.pw } });
      saveAuthSession(data.token, data.user);
      if (typeof disconnectBattle === 'function') disconnectBattle();
      const st = old.statistics || {};
      try {
        await apiRequest('/api/me/claim-stats', { method: 'POST', auth: true, body: { stats: { stars: old.stars, extreme_points: old.extremePoints, creator_points: old.creatorPoints, games_completed: st.gamesCompleted, games_played: st.gamesPlayed, total_score: st.totalScore, best_score: st.bestScore, total_notes_hit: st.totalNotesHit, battle_wins: st.battleWins, battle_losses: st.battleLosses, elo: old.elo, rank_rp: old.rankedRp } } });
      } catch (e2) { /* the admin can still give the stats by hand */ }
      try { if (typeof syncHashes !== 'undefined') syncHashes.clear(); (myLevels || []).forEach(l => { if (l.published) { l.published = false; l.onlineId = null; } if (typeof cloudSyncLevel === 'function') cloudSyncLevel(l); }); persistMyLevels(); } catch (e3) {}
      toast('Your account is back online. Your old stats were sent to the admins to approve. Republish your levels when you are ready.', 'good');
      return;
    } catch (e) {
      if (e.status === 409 || /taken|already/i.test(e.message || '')) { await uiAlert('That name or email is already in use on the server. If it is your account, log in with your old password from the account menu. Otherwise pick a different username.', 'Already taken'); continue; }
      await uiAlert(e.message || 'Could not create the account.', 'Not yet'); if (/8-128|Password/i.test(e.message || '')) continue; return;
    }
  }
}
async function restoreAuthSession() {
  if (await redeemDeviceLinkFromUrl()) return;
  const token = getAuthToken();
  if (!token || !API_BASE_URL) { refreshProfileButton(); return; }
  try {
    const data = await apiRequest('/api/auth/me', { auth: true });
    if (data.success && data.user) saveAuthSession(token, data.user);
  } catch (e) {
    if (e.status === 401 || e.status === 404) {   // only drop the session if the server actually rejected it
      const old = getAuthUser();
      clearAuthSession();
      if (old && old.username && old.email && !recoveryAsked) { recoveryAsked = true; setTimeout(() => offerAccountRecovery(old), 1200); }
    }
    else { refreshProfileButton(); updateAdminButton(getAuthUser()); }
  }
}

function authFetch(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  const token = getAuthToken();
  if (token) headers.Authorization = 'Bearer ' + token;
  return fetch(url, { ...options, headers });
}

function beginStatsGame() { statsGameFinalized = false; }
async function finishStatsGame(completed) {
  replaySave(!!completed);
  if (replayPlay) return;
  if (statsGameFinalized || !getAuthToken() || !API_BASE_URL || isPlaytesting || isVerifying || isBattleMode || practiceMode) return;
  // Only levels played from Browse > Levels count - not the endless modes, loaded files or your own levels
  // (the server also refuses your own published levels).
  const a = lastStartArgs;
  const lvl = a && a[5] ? a[6] : null;
  if (!lvl || !lvl.id) return;
  statsGameFinalized = true;
  const before = getAuthUser();
  try {
    const data = await apiRequest('/api/stats/game', { method: 'POST', auth: true, body: { levelId: lvl.id, started: true, completed: !!completed, score: Math.floor(score), notesHit: notesHitThisGame,
      pct: Math.max(0, Math.min(100, Math.floor(customPlayTime / Math.max(1, levelLastNoteTime) * 100))), elapsed: (performance.now() - runStartedAt) / 1000, flawless: !!completed && currentLives === maxLives } });
    (data.newBadges || []).forEach(b => ACH_INFO[b] && toast('🍂 New badge: ' + ACH_INFO[b][0] + '!', 'good'));
    if (data.dailyBonus) toast('Daily level bonus: +' + data.dailyBonus + ' ★', 'good');
    if (typeof loadMyProgress === 'function') loadMyProgress();
    if (data.user) {
      saveAuthSession(getAuthToken(), data.user);
      const gained = Number(data.user.stars || 0) - Number((before && before.stars) || 0);
      if (completed && gained > 0) toast('+' + gained + ' ★ star' + (gained === 1 ? '' : 's') + ' earned!', 'good');
      const gainedEP = Number(data.user.extremePoints || 0) - Number((before && before.extremePoints) || 0);
      if (completed && gainedEP > 0) {
        setTimeout(() => toast('+' + gainedEP + ' EP earned!', 'good'), gained > 0 ? 1600 : 0);
        const di = document.getElementById('death-info'); if (di) di.textContent += '  ·  +' + gainedEP + ' EP';
      }
    }
  } catch (e) { console.warn('Could not save game statistics.', e); }
}

function formatBattleWinRate(s) {
  const w = Number(s.battleWins || 0), l = Number(s.battleLosses || 0);
  return w + l ? Math.round((w / (w + l)) * 100) + '%' : '—';
}

function difficultyBeatenHtml(u) {
  const counts = (u && u.difficultyCounts) || {};
  return '<div class="panel"><div class="section-title">DIFFICULTY BEATEN</div><div class="diff-chips">' +
    ['Easy', 'Normal', 'Hard', 'Harder', 'Insane', 'Extreme'].map(d => '<div class="diff-chip ' + (counts[d] ? 'on' : '') + '"><span class="diff-badge ' + difficultyBadgeClass(d) + '">' + d + '</span><b>' + Number(counts[d] || 0) + '</b></div>').join('') +
    '</div><div class="note center">Beat rated levels to earn stars and climb the difficulty ladder.</div></div>';
}

function statsGridHtml(st, u) {
  st = st || {}; u = u || {};
  const n = v => Number(v || 0).toLocaleString();
  const hardest = u.hardestDifficulty ? '<span class="diff-badge ' + difficultyBadgeClass(u.hardestDifficulty) + '">' + u.hardestDifficulty + '</span>' : '—';
  return `<div class="stats-grid">
    <div class="stat-card gold"><span>STARS</span><b>★ ${n(u.stars)}</b></div>
    <div class="stat-card"><span>CREATOR POINTS</span><b>${n(u.creatorPoints)}</b></div>
    <div class="stat-card"><span>HARDEST BEATEN</span><b>${hardest}</b></div>
    <div class="stat-card"><span>GAMES PLAYED</span><b>${n(st.gamesPlayed)}</b></div>
    <div class="stat-card"><span>COMPLETED</span><b>${n(st.gamesCompleted)}</b></div>
    <div class="stat-card"><span>BEST SCORE</span><b>${n(st.bestScore)}</b></div>
    <div class="stat-card"><span>TOTAL SCORE</span><b>${n(st.totalScore)}</b></div>
    <div class="stat-card"><span>NOTES HIT</span><b>${n(st.totalNotesHit)}</b></div>
    <div class="stat-card"><span>CHESTS OPENED</span><b>${n(st.chestsOpened)}</b></div>
    <div class="stat-card"><span>BATTLE WIN RATE</span><b>${formatBattleWinRate(st)}</b></div></div>` + difficultyBeatenHtml(u) +
    xpPanelHtml(u) + achievementsHtml(u) + '<div class="note center">Games, score and notes only count levels played from Browse (not your own levels).</div>';
}

async function openStatsModal() {
  const modal = document.getElementById('stats-modal');
  const user = getAuthUser();
  if (!user) {
    modal.innerHTML = screenHtml('PLAYER STATS', null, '<div class="panel note">Log in to track your online statistics.</div><button class="btn btn-play" onclick="openProfileModal()">LOG IN / CREATE ACCOUNT</button>');
    toggleMenu('stats-modal');
    return;
  }
  const draw = u => screenHtml('PLAYER STATS', null, `<div class="panel profile-hero"><div class="avatar big ${buddyClass(u)}">${u.profileIcon ? '<img src="' + escapeHtml(u.profileIcon) + '" alt="">' : escapeHtml(u.username.slice(0, 1).toUpperCase())}</div><div><div class="hero-name">${escapeHtml(u.username)}</div><div class="hero-sub">Online account</div></div></div>` + statsGridHtml(u.statistics || {}, u));
  modal.innerHTML = draw(user);
  toggleMenu('stats-modal');
  try {
    const data = await apiRequest('/api/auth/me', { auth: true });
    if (data.user) { saveAuthSession(getAuthToken(), data.user); if (!modal.classList.contains('hidden')) modal.innerHTML = draw(data.user); }
  } catch (e) {}
}

async function uploadProfileIcon(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  if (!file.type.startsWith('image/')) { toast('Please choose an image.'); return; }
  try {
    const icon = await downscaleImage(file, 192);
    const data = await apiRequest('/api/profile', { method: 'PATCH', auth: true, body: { profileIcon: icon } });
    saveAuthSession(getAuthToken(), data.user);
    renderAccountModal();
    toast('Profile icon updated.', 'good');
  } catch (e) { toast(e.message || 'Could not update the icon.', 'bad'); }
}

// The admin button is driven by what the SERVER says, not by a hard-coded name in the browser.
// For admins it also shows how many new alerts (e.g. 5-star ratings) are waiting.
async function updateAdminButton(user) {
  const button = document.getElementById('admin-btn');
  if (!button) return;
  const isAdmin = !!(user && user.isAdmin);
  button.classList.toggle('hidden', !isAdmin);
  if (!isAdmin || !getAuthToken() || !API_BASE_URL) { button.textContent = '🛡 ADMIN PANEL'; button.classList.remove('alert'); return; }
  try {
    const o = await apiRequest('/api/admin/overview', { auth: true });
    button.textContent = '🛡 ADMIN PANEL' + (o.unreadNotifications ? ' (' + o.unreadNotifications + ' new)' : '');
    button.classList.toggle('alert', !!o.unreadNotifications);
    if (typeof bkAutoMaybe === 'function') setTimeout(bkAutoMaybe, 8000);
  } catch (e) {}
}

// ---------------------------------------------------------------------------
// Warnings + bans (sent by an admin)
// ---------------------------------------------------------------------------
let warningShown = false, warningAckPending = false, banShown = false;

function showWarning(text) {
  const el = document.getElementById('warning-screen');
  if (!el || !text) return;
  if (gameActive && !isBattleMode && !isDead && typeof pauseGame === 'function') { try { pauseGame(); } catch (e) {} }
  warningShown = true;
  el.innerHTML = '<div class="warning-card"><div class="warning-icon">⚠</div><h2>WARNING</h2><p id="warning-text"></p><button class="btn btn-play" id="warning-ok">I UNDERSTAND</button></div>';
  el.querySelector('#warning-text').textContent = text;
  el.classList.remove('hidden');
  el.querySelector('#warning-ok').onclick = async () => {
    el.classList.add('hidden');
    warningAckPending = true;
    try {
      await apiRequest('/api/auth/warning/ack', { method: 'POST', auth: true, body: {} });
      const u = getAuthUser();
      if (u) { u.warning = null; localStorage.setItem(AUTH_USER_KEY, JSON.stringify(u)); }
    } catch (e) {}
    warningAckPending = false; warningShown = false;
  };
}

function handleBanned(data) {
  if (banShown) return;
  banShown = true;
  clearAuthSession();
  if (typeof disconnectBattle === 'function') disconnectBattle();
  if (gameActive || inEditor) { try { quitPlaytestOrGame(); } catch (e) {} }
  const el = document.getElementById('warning-screen');
  if (!el) { banShown = false; return; }
  el.innerHTML = '<div class="warning-card ban"><div class="warning-icon">🚫</div><h2>YOU\'RE BANNED</h2><p id="warning-text"></p><button class="btn btn-ghost" id="warning-ok">OK</button></div>';
  el.querySelector('#warning-text').textContent = (data && data.message ? data.message : 'Your account has been banned.') + (data && data.reason ? '\n\nReason: ' + data.reason : '');
  el.classList.remove('hidden');
  el.querySelector('#warning-ok').onclick = () => { el.classList.add('hidden'); banShown = false; toggleMenu('main-menu'); };
}

// Pick up new warnings / bans / star changes while the game is open.
setInterval(() => {
  if (document.hidden || !getAuthToken() || !API_BASE_URL) return;
  apiRequest('/api/auth/me', { auth: true })
    .then(d => { if (d && d.user) saveAuthSession(getAuthToken(), d.user); })
    .catch(e => { if (e && e.status === 401) clearAuthSession(); });
}, 30000);


// ---------------------------------------------------------------------------
// XP / achievements / cosmetics
// ---------------------------------------------------------------------------
const ACH_INFO = {
  first_clear: ['First Clear', 'Complete a level'], rated_clear: ['Rated!', 'Beat a rated level'], insane: ['Insane', 'Beat an Insane rated level'], extreme: ['Extreme', 'Beat an Extreme rated level'],
  notes_1k: ['1,000 Notes', 'Hit 1,000 notes'], notes_10k: ['10,000 Notes', 'Hit 10,000 notes'], win_1: ['First Blood', 'Win a battle'], win_10: ['Duelist', 'Win 10 battles'],
  creator_1: ['Creator', 'Have a level rated'], list_1: ['On the List', 'Beat a List level'], stars_25: ['25 Stars', 'Earn 25 stars'], stars_100: ['100 Stars', 'Earn 100 stars'],
  ep_500: ['500 EP', 'Earn 500 Extreme Points'], level_10: ['Level 10', 'Reach player level 10'], elo_1200: ['Rated 1200', 'Reach 1200 battle rating'],
  xm_first: ['First Door', 'Open an advent calendar door (Christmas event)'], xm_advent15: ['Halfway to Christmas', 'Open 15 advent doors'], xm_advent30: ['Advent Complete', 'Open all 30 advent doors'], xm_complete: ['Christmas Spirit', 'Collect 85% of the Christmas items'],
  tg_feast: ['Feast Starter', 'Beat a Thanksgiving level (event)'], tg_banquet: ['Full Banquet', 'Beat every Thanksgiving level (event)'], tg_thankful: ['Thankful', 'Play on 3 different days during Thanksgiving'], tg_gratitude: ['Gratitude', 'Beat a level without losing a heart (Thanksgiving)']
};
const COSMETIC_INFO = {
  tile: { glacier: ['Glacier Tiles', 'Arctic Chest drop'], adminglow: ['06-Token Rainbow Tiles ✨', '06-Token Pack (0.03–0.08%)'], default: ['Classic', ''], ice: ['Ice', '5 stars'], gold: ['Gold', '25 stars'], neon: ['Neon', '100 Extreme Points'], royal: ['Royal', 'Have a level rated'], candycane: ['Candy Cane', 'Shop · 120 coins'], snowflake: ['Snowflake', 'Shop · 180 coins'], ornament: ['Ornament', 'Advent door 5'], holly: ['Holly Berry', 'Advent door 17'] },
  fx: { icicle: ['Icicle Spark', 'Arctic Chest drop'], default: ['Cyan', ''], sparkle: ['Sparkle', '10 stars'], fire: ['Fire', '250 Extreme Points'], confetti: ['Confetti', '5 battle wins'], flurry: ['Flurry', 'Shop · 100 coins'], mistletoe: ['Mistletoe', 'Advent door 11'], stardust: ['Stardust', 'Shop · 160 coins'] },
  frame: { cryocore: ['Cryo Core ❄ (animated)', 'Arctic Chest drop'], adminhalo: ['06-Token Halo ✨ (animated)', '06-Token Pack (0.03–0.08%)'], none: ['None', ''], bronze: ['Bronze', 'Level 5'], silver: ['Silver', 'Level 15'], gold: ['Gold', 'Level 30'], creator: ['Creator', 'Have a level rated'], list: ['List', 'Beat a List level'], harvest: ['Harvest', 'Play 3 days of the Thanksgiving event'], garland: ['Twinkle Garland', 'Advent door 3'], frostbite: ['Frostbite Ring', 'Shop · 200 coins'], inferno: ['Inferno Flames', 'Shop · 300 coins'], northern: ['Northern Lights', 'Shop · 350 coins'], starlit: ['Starlit Halo', 'Advent door 19'], yuletide: ['Yuletide Crown ✨', 'Collect 85% of the Christmas items'] },
  buddy: { penguin: ['Penguin 🐧', 'Arctic Chest drop'], adminchest: ['06-Token Chest 🧰', '06-Token Pack (0.03–0.08%)'], none: ['Nothing', ''], turkey: ['Turkey 🦃', 'Beat every Thanksgiving level'], snowman: ['Snowman ⛄', 'Advent door 7'], tree: ['Little Tree 🎄', 'Shop · 220 coins'], reindeer: ['Reindeer 🦌', 'Advent door 14'], elf: ['Elf 🧝', 'Shop · 140 coins'], gingerbread: ['Gingerbread 🍪', 'Advent door 26'] }
  ,
  theme: { polarnight: ['Polar Night Menu', 'Arctic Chest drop'], adminnight: ['06-Token Night Menu ✨ (animated)', '06-Token Pack (0.03–0.08%)'], default: ['Classic', ''], frost: ['Frostbite Menu', 'Shop · 150 coins'], candy: ['Candy Cane Menu', 'Shop · 200 coins'], cabin: ['Cozy Cabin Menu', 'Advent door 8'], aurora: ['Aurora Menu', 'Advent door 22'] },
  death: { avalanche: ['Avalanche', 'Arctic Chest drop'], banhammer: ['Ban Hammer 🔨 (animated)', '06-Token Pack (0.03–0.08%)'], default: ['Classic', ''], snowpoof: ['Snow Poof', 'Shop · 100 coins'], shatter: ['Ice Shatter', 'Shop · 150 coins'], ashes: ['Ember Ashes', 'Advent door 10'], baubles: ['Bauble Pop', 'Advent door 20'] },
  win: { auroraburst: ['Aurora Burst', 'Arctic Chest drop'], unban: ['Unban ✅ (animated)', '06-Token Pack (0.03–0.08%)'], default: ['Classic', ''], fireworks: ['Midnight Fireworks', 'Shop · 200 coins'], giftburst: ['Gift Burst', 'Shop · 120 coins'], snowstorm: ['Snowstorm', 'Advent door 13'], lightshow: ['Light Show', 'Advent door 28'] }
};
const COSMETIC_TITLES = { tile: 'TILE', fx: 'FX', frame: 'FRAME', buddy: 'SIDE BUDDY', theme: 'MENU THEME', death: 'DEATH FX', win: 'WIN FX' };
// the side buddy (turkey, ...) shown next to a profile picture: the server sends `buddy` for every player
const buddyClass = u => (u && u.buddy && u.buddy !== 'none') ? ' buddy buddy-' + u.buddy : '';
const frameClass = u => 'frame-' + ((u && ((u.cosmetics && u.cosmetics.frame) || u.frame)) || 'none') + buddyClass(u);

function xpPanelHtml(u) {
  if (!u || u.level === undefined) return '';
  const base = 100 * (u.level - 1) * (u.level - 1), span = Math.max(1, u.xpNext - base);
  const pct = Math.max(0, Math.min(100, Math.round((u.xp - base) / span * 100)));
  return `<div class="panel"><div class="xp-line"><b>Lv ${u.level} · ${escapeHtml(u.title || '')}</b><span>${Number(u.xp).toLocaleString()} XP</span></div><div class="xp-bar"><i style="width:${pct}%"></i></div>
    <div class="note center">Battle rating <b>${u.elo || 1000}</b></div></div>`;
}
function achievementsHtml(u) {
  const have = new Set((u && u.achievements) || []);
  return '<div class="panel"><div class="section-title">ACHIEVEMENTS ' + have.size + '/' + Object.keys(ACH_INFO).length + '</div><div class="ach-grid">' +
    Object.keys(ACH_INFO).map(id => `<div class="ach ${have.has(id) ? 'on' : ''}" title="${escapeHtml(ACH_INFO[id][1])}"><b>${have.has(id) ? '★' : '🔒'}</b><span>${escapeHtml(ACH_INFO[id][0])}</span></div>`).join('') + '</div></div>';
}
function cosmeticsHtml(u) {
  if (!u || !u.unlocked) return '';
  const row = kind => '<div class="cos-row"><span class="cos-kind">' + (COSMETIC_TITLES[kind] || kind.toUpperCase()) + '</span>' + Object.keys(COSMETIC_INFO[kind]).map(id => {
    const ok = u.unlocked[kind].includes(id), on = (u.cosmetics || {})[kind] === id;
    return `<button class="cos ${on ? 'on' : ''}" ${ok ? '' : 'disabled'} onclick="equipCosmetic('${kind}','${id}')" title="${ok ? '' : 'Unlock: ' + escapeHtml(COSMETIC_INFO[kind][id][1])}">${escapeHtml(COSMETIC_INFO[kind][id][0])}${ok ? '' : ' 🔒'}</button>`;
  }).join('') + '</div>';
  return '<div class="panel"><div class="section-title">COSMETICS</div>' + row('tile') + row('fx') + row('frame') + row('buddy') + ((typeof lockerOn === 'function' && lockerOn()) ? '<button class="btn btn-ghost" style="margin-top:8px;width:100%" onclick="closeAccountToLocker()">🔒 Open the Locker (themes, death & win FX, shop)</button>' : '') + '</div>';
}
async function equipCosmetic(kind, id) {
  const u = getAuthUser(); if (!u) return;
  try {
    const data = await apiRequest('/api/profile/cosmetics', { method: 'PATCH', auth: true, body: Object.assign({}, u.cosmetics, { [kind]: id }) });
    saveAuthSession(getAuthToken(), data.user); renderAccountModal();
  } catch (e) { toast(e.message, 'bad'); }
}

async function changeUsername() {
  const u = getAuthUser(); if (!u) return;
  const v = await uiPrompt('New username (letters, numbers, underscores). You can change it once every 24 hours.', u.username, 'Change');
  if (!v || v.trim() === u.username) return;
  try {
    const d = await apiRequest('/api/profile/username', { method: 'PATCH', auth: true, body: { username: v.trim() } });
    saveAuthSession(d.token, d.user); toast('You are now ' + d.user.username + '.', 'good'); renderAccountModal();
  } catch (e) { toast(e.message, 'bad'); }
}
