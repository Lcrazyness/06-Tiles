// ============================================================================
// storage.js — "My Levels" (stored on this device), the API helper every
// online feature uses, and level save / publish / download / load.
//
// Changes: My Levels now live in one device-wide list (they used to be tied to
// whichever name you were using, so logging in made them "disappear"); the
// fake "local community library" is gone — Browse is the real server or an
// honest error; publishing needs an account; saving over a level you're
// editing updates it instead of duplicating it; prompt()/alert() are replaced
// by in-game dialogs.
// ============================================================================

const PROFILES_KEY = 'et_profiles';        // legacy (pre-account) storage, only read once for migration
const CURRENT_PROFILE_KEY = 'et_currentProfile';
const MY_LEVELS_KEY = 'et_myLevels';

let currentProfile = localStorage.getItem(CURRENT_PROFILE_KEY) || 'Guest';
let currentEditingId = null;
let currentEditingOnlineId = null;   // set while editing a level that is already published, so Publish UPDATES it

function loadMyLevels() {
  try {
    const stored = JSON.parse(localStorage.getItem(MY_LEVELS_KEY));
    if (Array.isArray(stored)) return stored;
  } catch (e) {}
  // one-time migration from the old per-profile storage
  const merged = [], seen = new Set();
  try {
    const old = JSON.parse(localStorage.getItem(PROFILES_KEY)) || {};
    Object.values(old).forEach(p => (p.customLevels || []).forEach(l => { if (l && !seen.has(l.id)) { seen.add(l.id); merged.push(l); } }));
  } catch (e) {}
  try { localStorage.setItem(MY_LEVELS_KEY, JSON.stringify(merged)); } catch (e) {}
  return merged;
}
let myLevels = loadMyLevels();

function getCustomLevels() { return myLevels; }
// My Levels live in IndexedDB (hundreds of MB) because levels with images / many objects outgrow localStorage's ~5 MB.
// A small localStorage copy is still kept as a fast fallback.
const MyLevelsDB = (() => {
  let db = null;
  const open = () => new Promise((res, rej) => { if (db) return res(db); if (!window.indexedDB) return rej(new Error('no idb')); const r = indexedDB.open('et_store', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => { db = r.result; res(db); }; r.onerror = () => rej(r.error); });
  const run = (mode, fn) => open().then(d => new Promise((res, rej) => { const tx = d.transaction('kv', mode); const rq = fn(tx.objectStore('kv')); tx.oncomplete = () => res(rq && rq.result); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); }));
  return { get: k => run('readonly', s => s.get(k)), set: (k, v) => run('readwrite', s => s.put(v, k)) };
})();
const IDB_FLAG = 'et_myLevels_idb';
let persistTimer = null, persistFailed = false;
function persistMyLevels() {
  const json = JSON.stringify(myLevels);
  if (json.length < 2500000) { try { localStorage.setItem(MY_LEVELS_KEY, json); } catch (e) {} }
  else { try { localStorage.removeItem(MY_LEVELS_KEY); } catch (e) {} }
  clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    MyLevelsDB.set('myLevels', JSON.parse(json)).then(() => { try { localStorage.setItem(IDB_FLAG, '1'); } catch (e) {} persistFailed = false; })
      .catch(() => { if (!persistFailed && json.length >= 2500000) { persistFailed = true; toast('Could not save your levels on this device (storage blocked or full).', 'bad'); } });
  }, 150);
  return true;
}
// after boot: pull the authoritative list from IndexedDB (or migrate the localStorage list into it)
MyLevelsDB.get('myLevels').then(arr => {
  if (localStorage.getItem(IDB_FLAG) === '1' && Array.isArray(arr)) { myLevels.splice(0, myLevels.length, ...arr); if (typeof onMyLevelsReloaded === 'function') onMyLevelsReloaded(); }
  else persistMyLevels();
}).catch(() => {});
function persistProfiles() { return persistMyLevels(); } // kept for older call sites

function refreshProfileButton() {
  const label = document.getElementById('profile-name-label');
  if (label) label.textContent = currentProfile;
  const avatar = document.getElementById('profile-chip-avatar');
  if (avatar) {
    const user = typeof getAuthUser === 'function' ? getAuthUser() : null;
    const icon = user ? user.profileIcon : localStorage.getItem('et_guestIcon');
    avatar.innerHTML = icon ? '<img src="' + escapeHtml(icon) + '" alt="">' : escapeHtml(currentProfile.slice(0, 1).toUpperCase());
    avatar.style.background = icon ? '' : artGradient(currentProfile);
    [...avatar.classList].filter(c => c === 'buddy' || c.startsWith('buddy-')).forEach(c => avatar.classList.remove(c));
    if (user && user.buddy && user.buddy !== 'none') avatar.classList.add('buddy', 'buddy-' + user.buddy);
  }
}

// ---------------------------------------------------------------------------
// Server access. One helper so every screen reports problems the same way.
// ---------------------------------------------------------------------------
// thumbnails etc. come from the server as relative paths
const mediaUrl = u => (typeof u === 'string' && u.startsWith('/') && typeof API_BASE_URL !== 'undefined') ? API_BASE_URL + u : u;
// Wake the free server as soon as the page opens, so it is ready by the time you click something.
try { if (typeof API_BASE_URL !== 'undefined' && API_BASE_URL) fetch(API_BASE_URL + '/api/health', { mode: 'no-cors', cache: 'no-store' }).catch(() => {}); } catch (e) {}

async function apiRequest(path, { method = 'GET', body, auth = false, timeout = 90000, retry = true } = {}) {
  if (!API_BASE_URL) throw new Error('The online server is not configured.');
  if (typeof OFFLINE_MODE !== 'undefined' && OFFLINE_MODE) throw new Error('Offline mode is on.');
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (auth) { const token = getAuthToken(); if (token) headers.Authorization = 'Bearer ' + token; }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  let res;
  try {
    // Render's free server sleeps and takes ~30-60 s to wake; during that time the browser just sees a network error. GETs retry quietly.
    for (let attempt = 0; ; attempt++) {
      try {
        res = await fetch(API_BASE_URL + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, signal: ctrl.signal, cache: (method === 'GET' && !auth) ? 'no-cache' : 'no-store' });
        if ((res.status === 502 || res.status === 503 || res.status === 504) && method === 'GET' && retry && attempt < 9) throw new Error('waking');
        break;
      } catch (e) {
        if (e.name === 'AbortError' || method !== 'GET' || !retry || attempt >= 9) throw e;
        if (attempt === 0 && typeof toast === 'function' && Date.now() - (window._wakeToastAt || 0) > 60000) { window._wakeToastAt = Date.now(); toast('Server is waking up… this can take up to a minute', 'good'); }
        await new Promise(r => setTimeout(r, [3000, 4000, 5000, 6000, 8000, 8000, 10000, 10000, 12000][attempt]));
      }
    }
  } catch (e) {
    throw new Error(e.name === 'AbortError'
      ? 'The server took too long to answer. It may be waking up - try again in a moment.'
      : 'Could not reach the 06-Tiles server.');
  } finally { clearTimeout(timer); }
  let data = null;
  try { data = await res.json(); } catch (e) {}
  if (!res.ok) {
    if (data && data.banned && auth && typeof handleBanned === 'function') handleBanned(data);
    const err = new Error((data && data.message) || ('Server error (' + res.status + ')'));
    err.status = res.status; err.banned = !!(data && data.banned);
    throw err;
  }
  return data;
}

async function getCommunityLevels(search = '', tab = 'recent') {
  const data = await apiRequest('/api/levels?search=' + encodeURIComponent(search) + '&tab=' + encodeURIComponent(tab));
  return Array.isArray(data) ? data : [];
}
async function getCommunityLevel(id) { return apiRequest('/api/levels/' + encodeURIComponent(id)); }
async function getMyPublishedLevels() { return apiRequest('/api/my/levels', { auth: true }); }

async function rateLevel(levelId, stars) {
  if (!getAuthToken()) throw new Error('Log in to rate levels.');
  return apiRequest('/api/levels/' + encodeURIComponent(levelId) + '/rate', { method: 'POST', body: { stars }, auth: true });
}

function registerPlay(levelId, fromCommunity) {
  if (fromCommunity) {
    if (API_BASE_URL) apiRequest('/api/levels/' + encodeURIComponent(levelId) + '/play', { method: 'POST', body: {} }).catch(() => {});
    return;
  }
  const lvl = myLevels.find(l => l.id === levelId);
  if (lvl) { lvl.plays = (lvl.plays || 0) + 1; persistMyLevels(); }
}

function getAvgRating(level) {
  if (!level.ratings || level.ratings.length === 0) return 0;
  return level.ratings.reduce((a, b) => a + b, 0) / level.ratings.length;
}

function estimateDifficulty(level) {
  if (level.difficulty) return level.difficulty;
  const tileCount = level.tileCount || (level.data || []).length;
  const duration = Math.max(1, (level.data || []).reduce((m, t) => Math.max(m, t.time), 1));
  const density = tileCount / duration;
  if (density < 1.2) return 'Easy';
  if (density < 2) return 'Normal';
  if (density < 2.8) return 'Hard';
  if (density < 3.5) return 'Harder';
  if (density < 4.4) return 'Insane';
  return 'Extreme';
}

function difficultyBadgeClass(diff) {
  return { Easy: 'diff-badge--easy', Normal: 'diff-badge--normal', Hard: 'diff-badge--hard', Harder: 'diff-badge--harder', Insane: 'diff-badge--insane', Extreme: 'diff-badge--extreme' }[diff] || 'diff-badge--normal';
}

function makeLevelId() { return 'lvl_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8); }

function prunedDecor() {
  const d = JSON.parse(JSON.stringify({ objects: decorData.objects, presets: decorData.presets }));
  const used = new Set(d.objects.filter(o => o.kind === 'image').map(o => o.img)), images = {};
  used.forEach(id => { if (decorData.images[id]) images[id] = decorData.images[id]; });
  d.images = images;
  return d;
}
// what makes a level "the same level" for verification: the notes + the effects that change how it plays
function isGameplayRandom(e) { return e && e.type === 'random' && (Number(e.gp) === 1 || e.mode === 'shuffle') && e.mode !== 'reset'; }
function levelHashOf(data, effects) {
  return hashString(JSON.stringify([(data || []).map(t => t.isHold && t.maxHold ? [t.lane, t.time, 1, t.holdDuration || 0, 1, 0, 'm'] : t.fake ? [t.lane, t.time, t.isHold ? 1 : 0, t.holdDuration || 0, t.taps || 1, t.fake] : (t.taps || 1) > 1 ? [t.lane, t.time, t.isHold ? 1 : 0, t.holdDuration || 0, t.taps] : [t.lane, t.time, t.isHold ? 1 : 0, t.holdDuration || 0]),
    (effects || []).filter(e => ['speed', 'hitbox', 'laneflip'].includes(e.type)).map(e => [e.type, e.time, e.target, e.on, e.transDuration, e.zoneOn, e.z0t, e.z0h, e.z1t, e.z1h, e.z2t, e.z2h, e.z3t, e.z3h])
      .concat((effects || []).filter(isGameplayRandom).map(e => ['random', e.time, e.target, e.each, e.seed, e.chance, e.mode, e.fixed]))
      .concat((effects || []).filter(e => e.type === 'tilefreeze').map(e => ['freeze', e.time, e.duration]))]));
}
function tileKey(t) { return [t.lane, t.time, t.isHold ? 1 : 0, t.isHold ? (t.holdDuration || 0) : 0, (t.taps || 1) > 1 ? t.taps : 1].concat(t.fake ? [t.fake] : []).concat(t.isHold && t.maxHold ? ['m'] : []).join('|'); }
function gameplayFx(effects) { return JSON.stringify((effects || []).filter(e => ['speed', 'hitbox', 'laneflip', 'tilefreeze'].includes(e.type) || isGameplayRandom(e)).map(e => [e.type, e.time, e.target, e.on, e.transDuration, e.zoneOn, e.z0t, e.z0h, e.z1t, e.z1h, e.z2t, e.z2h, e.z3t, e.z3h])); }
// true when the new version only REMOVES tiles (music/decor may change) compared with the last published version
function isNerfUpdate() {
  if (!currentEditingOnlineId) return false;
  const mine = myLevels.find(l => l.id === currentEditingId);
  if (!mine || !mine.pubTiles) return false;
  if ((recordedEffects || []).some(isGameplayRandom)) return false;   // removing a tile renumbers the tiles, which changes what a gameplay randomizer picks
  const have = new Set(mine.pubTiles);
  return recordedTiles.every(t => have.has(tileKey(t))) && gameplayFx(recordedEffects) === mine.pubFx;
}
function buildLevelObject(name) {
  return {
    id: currentEditingId || makeLevelId(),
    name,
    author: currentProfile,
    icon: currentLevelIcon || null,
    data: JSON.parse(JSON.stringify(recordedTiles)),
    effects: JSON.parse(JSON.stringify(recordedEffects)),
    decor: prunedDecor(),
    description: String((document.getElementById('edit-description') || {}).value || '').trim().slice(0, 400),
    songId: currentSongId || null,
    thumb: makeLevelThumb(recordedTiles, document.getElementById('edit-bg-color')?.value || '#202738'),
    lives: parseInt(document.getElementById('edit-lives').value) || 3,
    fps: parseInt(document.getElementById('edit-fps').value) || 60,
    audioOffset: parseInt(document.getElementById('edit-audio-offset').value) || 0,
    disableHolds: document.getElementById('edit-disable-holds').checked,
    strictMode: !!(document.getElementById('edit-strict') && document.getElementById('edit-strict').checked),
    lockCosmetics: !!(document.getElementById('edit-lock-cos') && document.getElementById('edit-lock-cos').checked),
    hideHitboxes: !!(document.getElementById('edit-hide-hb') && document.getElementById('edit-hide-hb').checked),
    showLetters: !!(document.getElementById('edit-show-letters') && document.getElementById('edit-show-letters').checked),
    startPositions: editorStartPositions.slice(),
    tags: String((document.getElementById('edit-tags') || {}).value || '').split(',').map(t => t.trim().toLowerCase()).filter(Boolean).slice(0, 5),
    difficulty: document.getElementById('edit-difficulty').value || 'Normal',
    backgroundColor: document.getElementById('edit-bg-color')?.value || '#202738',
    backgroundBrightness: Number(document.getElementById('edit-bg-brightness')?.value || 100),
    bpm: Math.round(editorBpm),
    gridOffset: editorGridOffset,
    plays: 0,
    createdAt: Date.now()
  };
}

async function saveCustomLevel() {
  if (recordedTiles.length === 0) { toast('Place some tiles first!'); return; }
  const name = await uiPrompt('Save level as:', currentEditingName || 'My Level');
  if (!name || !name.trim()) return;
  currentEditingName = name.trim().slice(0, 80);
  const level = buildLevelObject(currentEditingName);
  const idx = myLevels.findIndex(l => l.id === level.id);
  if (currentEditingOnlineId) { level.onlineId = currentEditingOnlineId; level.published = true; }
  if (idx !== -1) { level.plays = myLevels[idx].plays || 0; level.createdAt = myLevels[idx].createdAt || level.createdAt; if (myLevels[idx].pubTiles) { level.pubTiles = myLevels[idx].pubTiles; level.pubFx = myLevels[idx].pubFx; } if (myLevels[idx].verifiedHash) level.verifiedHash = myLevels[idx].verifiedHash; myLevels[idx] = level; }
  else myLevels.push(level);
  currentEditingId = level.id; persistLevelAudio(level.id);
  if (persistMyLevels()) { closeCreatorMenu(); toast(idx !== -1 ? 'Level updated.' : 'Saved to My Levels.', 'good'); if (typeof cloudSyncLevel === 'function') cloudSyncLevel(level); }
}

function startLevelVerification() {
  if (recordedTiles.length === 0) {
    toast('Place some tiles first!');
    pendingPublishAfterVerification = false;
    return;
  }
  levelVerified = false;
  isVerifying = true;
  verifyPartial = false; startPosArmed = false; editorStartPos = null;
  if (lsGet('et_verifyFromStart') === '1') {
    const sp = activeStartIdx >= 0 && editorStartPositions[activeStartIdx] !== undefined ? editorStartPositions[activeStartIdx] : (editorTimer > 0.05 ? editorTimer : null);
    if (sp !== null) { editorStartPos = Math.round(sp * 1000) / 1000; startPosArmed = true; verifyPartial = true; pendingPublishAfterVerification = false; }
  }
  closeCreatorMenu();
  startGame('verify', true, -1, recordedTiles, recordedEffects, false, null);
}

async function publishLevel() {
  if (recordedTiles.length === 0) { toast('Place some tiles first!'); return; }
  if (currentDraft && currentDraft.role === 'owner' && currentDraft.verifier) { closeCreatorMenu(); await draftPublishFlow(); return; }
  if (!getAuthToken()) {
    closeCreatorMenu();
    if (await uiConfirm('You need an account to publish levels (so they have an author and you can remove them later). Log in now? Your level stays in the editor.', 'Log in')) {
      stopEditorTransport();
      document.getElementById('editor-ui').classList.add('hidden');
      inEditor = false; stopLoop();
      returnToEditorAfterAccount = true;
      openProfileModal();
    }
    return;
  }
  if (!levelVerified) { const mine = myLevels.find(l => l.id === currentEditingId); if (mine && mine.verifiedHash && mine.verifiedHash === levelDataHash()) levelVerified = true; }
  if (!levelVerified && currentEditingOnlineId && typeof isAdminUser === 'function' && isAdminUser()) levelVerified = true;   // admins editing a public level don't have to beat it first
  if (!levelVerified && isNerfUpdate()) { levelVerified = true; nerfUpdate = true; toast('Only tiles removed / music changed - no need to beat it again.', 'good'); }
  if (!levelVerified) {
    pendingPublishAfterVerification = true;
    startLevelVerification();
    return;
  }
  await publishVerifiedLevel();
}
let returnToEditorAfterAccount = false;
let nerfUpdate = false;

async function publishVerifiedLevel() {
  const updating = !!currentEditingOnlineId;
  updating_note = false;
  const name = await uiPrompt(updating ? 'Update your published level as:' : 'Publish as:', currentEditingName || 'My Level', updating ? 'Update' : 'Publish');
  if (!name || !name.trim()) return;
  currentEditingName = name.trim().slice(0, 80);
  const level = buildLevelObject(currentEditingName);
  level.audio = await audioDataUrl();
  if (nerfUpdate && updating) level.nerfOnly = true;
  nerfUpdate = false;
  closeCreatorMenu();
  try {
    if ((level.decor.objects || []).some(o => o.kind === 'video')) {
      if (typeof uploadLevelVideos !== 'function') throw new Error('video.js is missing from your site files - upload js/video.js too.');
      await uploadLevelVideos(level.decor);
    }
    toast(updating ? 'Updating…' : 'Publishing…');
    let data;
    if (updating) {
      try { data = await apiRequest('/api/levels/' + encodeURIComponent(currentEditingOnlineId), { method: 'PUT', body: level, auth: true }); }
      catch (e) {
        if (e.status !== 404) throw e;
        currentEditingOnlineId = null;   // it was removed online - publish it as a new level instead
        data = await apiRequest('/api/levels', { method: 'POST', body: level, auth: true });
        updating_note = true;
      }
    } else {
      data = await apiRequest('/api/levels', { method: 'POST', body: level, auth: true });
    }
    level.published = true; level.onlineId = data.level && data.level.id;
    delete level.nerfOnly; level.pubTiles = recordedTiles.map(tileKey); level.pubFx = gameplayFx(recordedEffects);
    level.verifiedHash = levelHashOf(level.data, level.effects);
    currentEditingOnlineId = level.onlineId;
    // remember it locally too, so My Levels shows it as published
    const idx = myLevels.findIndex(l => l.id === level.id);
    if (idx !== -1) { level.plays = myLevels[idx].plays || 0; level.createdAt = myLevels[idx].createdAt || level.createdAt; myLevels[idx] = level; } else myLevels.push(level);
    currentEditingId = level.id; persistLevelAudio(level.id);
    persistMyLevels();
    await uiAlert(updating && !updating_note ? '"' + currentEditingName + '" was updated for everyone.' : '"' + currentEditingName + '" is live! Anyone can find it in Browse.', updating ? 'Updated' : 'Published');
  } catch (e) {
    await uiAlert(e.message || 'Could not publish the level.', 'Publish failed');
  }
}
let updating_note = false;

function downloadLevelData() {
  const name = currentEditingName || "My_Level";
  const lvlData = { ...buildLevelObject(name) };
  delete lvlData.id; delete lvlData.plays; delete lvlData.createdAt;
  const blob = new Blob([JSON.stringify(lvlData, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name.replace(/[^\w\- ]+/g, '_') + ".json";
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function loadCustomLevelFile(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function (e) {
    try {
      const levelData = JSON.parse(e.target.result);
      if (!levelData || !Array.isArray(levelData.data) || levelData.data.length === 0) throw new Error('no tiles');
      const clean = levelData.data.filter(t => t && Number.isInteger(t.lane) && t.lane >= 0 && t.lane <= 3 && Number.isFinite(Number(t.time)));
      if (!clean.length) throw new Error('no valid tiles');
      levelData.data = clean;
      tempLoadedLevel = levelData;
      startGame(levelData.name || 'Loaded Level', true, -1, levelData.data, levelData.effects || [], false, levelData);
    } catch (err) {
      toast("That doesn't look like a valid level file.", 'bad');
    }
    event.target.value = "";
  };
  reader.readAsText(file);
}

let currentAudioUrl = null;
// ---- level music: kept in IndexedDB per level (too big for localStorage), sent with the level when you publish / share it ----
const LevelAudio = (() => {
  let db = null;
  const open = () => new Promise((res, rej) => { if (db) return res(db); const r = indexedDB.open('et_levelaudio', 1); r.onupgradeneeded = () => r.result.createObjectStore('a'); r.onsuccess = () => { db = r.result; res(db); }; r.onerror = () => rej(r.error); });
  const run = async (mode, fn) => { const d = await open(); return new Promise((res, rej) => { const tx = d.transaction('a', mode); const rq = fn(tx.objectStore('a')); tx.oncomplete = () => res(rq && rq.result); tx.onerror = () => rej(tx.error); }); };
  return { put: (id, blob) => run('readwrite', s => s.put(blob, id)).catch(() => {}), del: id => run('readwrite', s => s.delete(id)).catch(() => {}), get: id => run('readonly', s => s.get(id)).catch(() => null) };
})();
function setEditorAudio(blob) {
  if (currentAudioUrl) URL.revokeObjectURL(currentAudioUrl);
  currentAudioBlob = blob; currentAudioUrl = URL.createObjectURL(blob);
  bgAudio.src = currentAudioUrl; bgAudio.load();
  bgAudio.onloadedmetadata = () => { if (typeof refreshEditorTimeline === 'function') refreshEditorTimeline(); };
}
function clearEditorAudio() {
  if (currentAudioUrl) URL.revokeObjectURL(currentAudioUrl);
  currentAudioUrl = null; currentAudioBlob = null;
  bgAudio.pause(); bgAudio.removeAttribute('src'); try { bgAudio.load(); } catch (e) {}
}
function dataUrlToBlob(url) {
  const [head, b64] = String(url).split(',');
  const mime = (head.match(/data:([^;]+)/) || [])[1] || 'audio/mpeg';
  const bin = atob(b64), arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime });
}
const blobToDataUrl = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
const MAX_SONG_BYTES = 4 * 1024 * 1024;
async function audioDataUrl(quiet) {
  if (!currentAudioBlob || currentSongId) return null;      // library songs are referenced by id, not uploaded
  if (currentAudioBlob.size > MAX_SONG_BYTES) { if (!quiet) toast('Your song is over 4 MB, so it is published without music. Shorten or compress it (an MP3 around 96 kbps) to keep it.', 'bad'); return null; }
  return blobToDataUrl(currentAudioBlob);
}
async function withAudio(level, quiet) { level.audio = await audioDataUrl(quiet); return level; }
function persistLevelAudio(id) { if (currentAudioBlob) LevelAudio.put(id, currentAudioBlob); else LevelAudio.del(id); }
async function attachLocalAudio(level) {
  if (level._audioUrl || !level.id) return;
  const b = await LevelAudio.get(level.id);
  if (b) Object.defineProperty(level, '_audioUrl', { value: URL.createObjectURL(b), enumerable: false, writable: true, configurable: true });
}
const levelDataHash = () => levelHashOf(recordedTiles, recordedEffects);

function loadAudioFile(event) {
  const file = event.target.files[0];
  if (!file) return;
  if (file.size > 10 * 1024 * 1024) { toast("That song is too large - pick one under 10MB.", 'bad'); event.target.value = ""; return; }
  setEditorAudio(file);
  toast('Song loaded: ' + file.name + (file.size > 6 * 1024 * 1024 ? ' (over 6 MB: saved with the level on this device, but it won\'t upload when publishing)' : ''), 'good');
  event.target.value = "";
}

function escapeHtml(str) {
  return String(str == null ? '' : str).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function updatePrimaryColor(val) {
  document.documentElement.style.setProperty('--blue', val);
  localStorage.setItem('et_primaryColor', val);
}

async function deleteCustomLevel(levelId) {
  const idx = myLevels.findIndex(level => level.id === levelId);
  if (idx === -1) return false;
  const level = myLevels[idx];
  if (!(await uiConfirm('Delete "' + level.name + '" from this device? This cannot be undone.' + (level.published ? ' (The published copy stays online; remove it from My Published.)' : ''), 'Delete', true))) return false;
  myLevels.splice(idx, 1);
  persistMyLevels();
  return true;
}


// ---------------------------------------------------------------------------
// Auto-save (used when you leave a verification run for the main menu)
// ---------------------------------------------------------------------------
function autosaveEditorLevel() {
  if (!recordedTiles.length) return;
  const level = buildLevelObject(currentEditingName || 'Untitled level');
  if (currentEditingOnlineId) { level.onlineId = currentEditingOnlineId; level.published = true; }
  const idx = myLevels.findIndex(l => l.id === level.id);
  if (idx !== -1) { level.plays = myLevels[idx].plays || 0; level.createdAt = myLevels[idx].createdAt || level.createdAt; myLevels[idx] = level; }
  else myLevels.push(level);
  currentEditingId = level.id; persistLevelAudio(level.id);
  persistMyLevels();
  if (typeof cloudSyncLevel === 'function') cloudSyncLevel(level);
  toast('Level auto-saved to My Levels.', 'good');
  if (currentDraft && currentDraft.role !== 'verifier') draftSave(true);
}

// ---------------------------------------------------------------------------
// Shared levels: collaborate on a level, give someone verification access
// ---------------------------------------------------------------------------
async function ensureDraft() {
  if (currentDraft) return currentDraft;
  if (!getAuthToken()) { toast('Log in to share a level.', 'bad'); return null; }
  if (!recordedTiles.length) { toast('Place some tiles first!'); return null; }
  const name = currentEditingName || (await uiPrompt('Name this shared level:', 'My Level', 'Share'));
  if (!name || !name.trim()) return null;
  currentEditingName = name.trim().slice(0, 80);
  const data = await apiRequest('/api/drafts', { method: 'POST', auth: true, body: await withAudio(buildLevelObject(currentEditingName), true) });
  currentDraft = { id: data.draft.id, rev: data.draft.rev, role: 'owner', verifier: null, verified: false };
  return currentDraft;
}

async function openShareLevel() {
  try {
    closeCreatorMenu();
    const d = await ensureDraft(); if (!d) return;
    if (d.role !== 'owner') { toast('Only the owner can change who has access.', 'bad'); return; }
    await draftSave(true);
    const r = await openFormDialog({
      title: 'Share "' + currentEditingName + '"', message: 'Editors can change the level. A verifier is the one who has to beat it before you can publish. Choose Remove to take someone off.',
      fields: [
        { id: 'username', label: 'Their username', type: 'text', value: '', maxlength: 20 },
        { id: 'role', label: 'Their role', type: 'select', value: 'editor', options: [{ value: 'editor', label: 'Editor (collaborator)' }, { value: 'verifier', label: 'Verifier' }, { value: 'remove', label: 'Remove access' }] }
      ], okText: 'Share'
    });
    if (!r || !r.username.trim()) return;
    await apiRequest('/api/drafts/' + d.id + '/share', { method: 'POST', auth: true, body: { username: r.username.trim(), role: r.role } });
    if (r.role === 'verifier') { d.verifier = r.username.trim(); d.verified = false; }
    toast(r.role === 'remove' ? 'Access removed.' : r.username.trim() + ' is now ' + (r.role === 'verifier' ? 'the verifier.' : 'an editor.') + ' Find it under Shared in My Levels.', 'good');
  } catch (e) { toast(e.message || 'Could not share the level.', 'bad'); }
}

async function draftSave(silent) {
  if (!currentDraft || currentDraft.role === 'verifier') { if (!silent) toast('Not a shared level (or you are only the verifier).'); return; }
  try {
    const data = await apiRequest('/api/drafts/' + currentDraft.id, { method: 'PUT', auth: true, body: { rev: currentDraft.rev, level: await withAudio(buildLevelObject(currentEditingName || 'My Level'), true) } });
    currentDraft.rev = data.draft.rev; currentDraft.verified = false;
    if (!silent) { closeCreatorMenu(); toast('Shared level saved.', 'good'); }
  } catch (e) {
    if (e.status === 409) await uiAlert(e.message, 'Not saved');
    else if (!silent) toast(e.message || 'Could not save.', 'bad');
  }
}

async function draftMarkVerified() {
  if (!currentDraft) return;
  try {
    await apiRequest('/api/drafts/' + currentDraft.id + '/verified', { method: 'POST', auth: true, body: { rev: currentDraft.rev } });
    currentDraft.verified = true;
    toast(currentDraft.role === 'verifier' ? 'Verified! The owner can publish it now.' : 'Verified! Ready to publish.', 'good');
  } catch (e) { toast(e.message || 'Could not record the verification.', 'bad'); }
}

async function draftPublishFlow() {
  try {
    await draftSave(true);
    const list = await apiRequest('/api/drafts', { auth: true });
    const me = (list.drafts || []).find(x => x.id === currentDraft.id);
    if (!me || !me.verified) { await uiAlert('Waiting for ' + (currentDraft.verifier || 'your verifier') + ' to verify the latest save. They can open it from Shared in My Levels and play it through.', 'Not verified yet'); return; }
    if (!(await uiConfirm('Publish "' + currentEditingName + '" for everyone?', 'Publish'))) return;
    if (decorData.objects.some(o => o.kind === 'video') && typeof uploadLevelVideos === 'function') await uploadLevelVideos(prunedDecor());
    const data = await apiRequest('/api/drafts/' + currentDraft.id + '/publish', { method: 'POST', auth: true, body: {} });
    currentEditingOnlineId = data.level.id;
    await uiAlert('"' + currentEditingName + '" is live!', 'Published');
  } catch (e) { await uiAlert(e.message || 'Could not publish.', 'Publish failed'); }
}
