(() => {
'use strict';

const KEY = 'bm.v1';
const root = document.getElementById('app');

let cfg = { title: 'iSawIt', spots: [], taxa: {}, taxaFull: {}, extraGroups: [] };
let db = loadDb();
let view = { taxon: null, q: '', seenOnly: false, edit: false };
let timerId = null;
let wakeLock = null;
let installPrompt = null;

// ---------- storage ----------
function loadDb() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if (d && Array.isArray(d.sessions)) {
      d.custom = d.custom || {}; d.myList = d.myList || {}; d.hidden = d.hidden || {};
      return d;
    }
  } catch (e) {}
  return { spots: [], custom: {}, myList: {}, hidden: {}, sessions: [], active: null, observer: '', lastSpot: '', lastListType: 'quick' };
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); }
  catch (e) { alert('Could not save (storage full or blocked). Export your data now.'); }
}

// ---------- helpers ----------
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const c of kids.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}
const pad = n => String(n).padStart(2, '0');
function localStamp(iso) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
const slugify = s => (s || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'observer';
function sessionId(observer, existingIds) {
  const d = new Date();
  const base = `${slugify(observer)}_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  if (!existingIds.has(base)) return base;
  return base + '-' + Math.random().toString(36).slice(2, 4);
}
function fmtDur(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
  return hh ? `${hh}:${pad(mm)}:${pad(ss)}` : `${pad(mm)}:${pad(ss)}`;
}
const activeSession = () => db.sessions.find(s => s.id === db.active) || null;
const allSpots = () => [...new Set([...(cfg.spots || []), ...db.spots])];
const labelOf = (it, mode) => (mode === 'common' && it.c) ? it.c : it.n;
const norm = x => (typeof x === 'string' ? { n: x } : x);

function baseListFor(tx, listType) {
  const full = cfg.taxaFull && cfg.taxaFull[tx];
  return (listType === 'full' && full) ? full : ((cfg.taxa || {})[tx] || []);
}
function speciesByTaxon(listType, mode) {
  const out = {};
  const taxa = new Set([...Object.keys(cfg.taxa || {}), ...Object.keys(cfg.taxaFull || {})]);
  if (listType === 'custom') {
    // Custom list: only what the user has entered (db.myList); never mixed with Quick/Full.
    // A group shows as a tab only while it holds at least one species.
    for (const tx of customGroups()) {
      out[tx] = (db.myList[tx] || []).map(norm).sort((a, b) => labelOf(a, mode).localeCompare(labelOf(b, mode)));
    }
    return out;
  }
  for (const tx of taxa) {
    out[tx] = baseListFor(tx, listType).map(norm).sort((a, b) => labelOf(a, mode).localeCompare(labelOf(b, mode)));
  }
  for (const [tx, list] of Object.entries(db.custom)) {
    out[tx] = out[tx] || [];
    for (const it of list) if (!out[tx].some(x => x.n.toLowerCase() === it.n.toLowerCase())) out[tx].push(it);
  }
  return out;
}
// Looks up a species by name across both the quick and full lists for a taxon (ignoring which is active),
// so picking a name that exists in the "other" tier reuses its scientific name instead of duplicating it.
function knownSpecies(tx, name) {
  const lower = name.toLowerCase();
  const pools = [(cfg.taxa || {})[tx] || [], (cfg.taxaFull || {})[tx] || [], db.custom[tx] || [], db.myList[tx] || []];
  for (const pool of pools) {
    const hit = pool.map(norm).find(x => x.n.toLowerCase() === lower);
    if (hit) return hit;
  }
  return null;
}

// ---------- export ----------
function csvCell(v) {
  if (typeof v === 'number') return String(v);      // keep negative coordinates numeric
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;          // avoid spreadsheet formula injection
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function speciesSource(tx, name, listType) {
  const lower = name.toLowerCase();
  if (listType === 'custom') return 'custom';
  const otherType = listType === 'full' ? 'quick' : 'full';
  if (baseListFor(tx, listType).map(norm).some(x => x.n.toLowerCase() === lower)) return listType;
  if (baseListFor(tx, otherType).map(norm).some(x => x.n.toLowerCase() === lower)) return otherType;
  return 'new';
}
function buildCsv(sessions) {
  const head = ['session_id', 'observer', 'spot', 'list_type', 'lat', 'lng', 'session_start', 'session_end',
    'taxon', 'species', 'common_name', 'name_mode', 'count', 'species_source', 'timestamp_utc', 'timestamp_local',
    'accuracy_m', 'gps_age_s', 'session_lat', 'session_lng'];
  const rows = [head];
  for (const s of sessions) {
    const listType = s.listType || 'quick';
    for (const e of s.events) {
      rows.push([s.id, s.observer, s.spot, listType, e.lat ?? '', e.lng ?? '', s.start, s.end || '', e.tx, e.sp, (knownSpecies(e.tx, e.sp) || {}).c || '', s.nameMode || 'latin', 1,
        speciesSource(e.tx, e.sp, listType), e.t, localStamp(e.t),
        e.acc ?? '', e.age ?? '', s.lat ?? '', s.lng ?? '']);
    }
  }
  return '﻿' + rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
async function shareFile(text, name, mime) {
  const file = new File([text], name, { type: mime || 'text/csv' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: name });
      return;
    }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  const url = URL.createObjectURL(file);
  const a = h('a', { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
function stampName(prefix) {
  const d = new Date();
  return `${prefix}_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}.csv`;
}
function exportCsv(sessions, label) { return shareFile(buildCsv(sessions), stampName(`isawit_${label}`)); }

// ---------- custom list import / export ----------
// Group (tab) names come from config.json, so a region can add or drop groups without code changes.
// groupNames: groups that have built-in species data (tabs in Quick/Full).
// allowedGroups: those plus cfg.extraGroups = every name the Custom list import accepts.
const groupNames = () => [...new Set([...Object.keys(cfg.taxa || {}), ...Object.keys(cfg.taxaFull || {})])];
const allowedGroups = () => [...new Set([...groupNames(), ...(cfg.extraGroups || [])])];
const joinOr = a => a.length > 1 ? a.slice(0, -1).join(', ') + ' or ' + a[a.length - 1] : a.join('');
// Orders group names like allowedGroups(); anything unknown goes last.
const sortGroups = names => {
  const order = allowedGroups(), pos = x => { const k = order.indexOf(x); return k < 0 ? order.length : k; };
  return [...names].sort((a, b) => pos(a) - pos(b));
};
// Custom list groups that actually hold species (a group with no species has no tab).
const customGroups = () => sortGroups(Object.keys(db.myList).filter(k => (db.myList[k] || []).length));
const LIST_HEADER = 'taxon,latin name,common name';
const listTemplate = () => {
  const g = allowedGroups();
  return LIST_HEADER + '\r\n' + (g.length ? g : ['Group']).map((x, i) => `${x},Genus species${i ? '' : ',Common name (optional)'}`).join('\r\n') + '\r\n';
};

// Returns { rows: [{line, cells}] }; handles quotes, BOM, CRLF, and , ; or tab separators.
function parseDelimited(text) {
  text = text.replace(/^\uFEFF/, '');
  const firstLine = (text.split(/\r\n|\n|\r/).find(l => l.trim()) || '').replace(/"[^"]*"/g, '');
  const count = c => firstLine.split(c).length - 1;
  const delim = count('\t') ? '\t' : (count(';') > count(',') ? ';' : ',');
  const rows = [];
  let cells = [], cur = '', q = false, line = 1, rowLine = 1, any = false;
  const endCell = () => { cells.push(cur.trim()); cur = ''; };
  const endRow = () => {
    endCell();
    if (any || cells.some(c => c)) rows.push({ line: rowLine, cells });
    cells = []; any = false;
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; }
      else { if (ch === '\n') line++; cur += ch; }
    } else if (ch === '"') { q = true; any = true; }
    else if (ch === delim) endCell();
    else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      endRow(); line++; rowLine = line;
    } else cur += ch;
  }
  endRow();
  return rows.filter(r => r.cells.some(c => c));
}

// Validates everything first. Returns { error } or { items: [{tx, n, c}] }.
function parseListText(text) {
  const rows = parseDelimited(text);
  if (rows.length && /^taxon$/i.test(rows[0].cells[0])) rows.shift();
  if (!rows.length) return { error: 'No species found. Each line needs: taxon, latin name, common name (optional).' };
  const items = [];
  for (const r of rows) {
    const [t, n, c] = r.cells;
    const tx = allowedGroups().find(x => x.toLowerCase() === (t || '').toLowerCase());
    if (!tx) return { error: `Line ${r.line}: taxon "${t || ''}" must be one of ${allowedGroups().join(', ')}. Nothing was imported.` };
    if (!n) return { error: `Line ${r.line}: latin name is missing. Nothing was imported.` };
    items.push({ tx, n, c: c || '' });
  }
  return { items };
}

function importListItems(items) {
  let added = 0, skipped = 0;
  for (const it of items) {
    const pool = (db.myList[it.tx] = db.myList[it.tx] || []);
    const hit = pool.find(x => x.n.toLowerCase() === it.n.toLowerCase());
    if (hit) { skipped++; if (it.c && !hit.c) hit.c = it.c; }
    else { pool.push(it.c ? { n: it.n, c: it.c } : { n: it.n }); added++; }
  }
  save();
  return { added, skipped };
}

function buildListCsv() {
  const rows = [LIST_HEADER.split(',')];
  for (const tx of customGroups()) for (const it of (db.myList[tx] || [])) rows.push([tx, it.n, it.c || '']);
  return '\uFEFF' + rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
function exportMyList() {
  if (!customGroups().length) return alert('Your custom list is empty. Nothing to export.');
  return shareFile(buildListCsv(), stampName('isawit_mylist'));
}

function openImportDialog(onDone) {
  const g = allowedGroups();
  const ta = h('textarea', { rows: 8, placeholder: (g.length ? g : ['Group']).map((x, i) => `${x}, Genus species${i ? '' : ', Common name'}`).join('\n'), 'aria-label': 'Paste species list' });
  const msg = h('p', { class: 'note' });
  const close = () => ov.remove();
  const file = h('input', { type: 'file', accept: '.csv,.txt,text/csv,text/plain', onchange: async e => {
    const f = e.target.files[0]; if (!f) return;
    try { ta.value = await f.text(); msg.textContent = `Loaded ${f.name}. Tap Import.`; } catch (err) { msg.textContent = 'Could not read that file.'; }
  } });
  const doImport = () => {
    const r = parseListText(ta.value);
    if (r.error) { msg.textContent = r.error; msg.className = 'note err'; return; }
    const { added, skipped } = importListItems(r.items);
    close(); alert(`Added ${added}, skipped ${skipped} duplicate${skipped === 1 ? '' : 's'}.`);
    onDone && onDone();
  };
  const ov = h('div', { class: 'overlay' },
    h('div', { class: 'dialog' },
      h('h2', {}, 'Import custom list'),
      h('p', { class: 'note' }, 'One species per line: taxon, latin name, common name (optional). Taxon must be ' + joinOr(g) + '.'),
      file, ta, msg,
      h('div', { class: 'tools' },
        h('button', { class: 'primary', onclick: doImport }, 'Import'),
        h('button', { class: 'link', onclick: close }, 'Cancel'),
        h('button', { class: 'link', onclick: () => shareFile(listTemplate(), 'isawit_list_template.csv') }, 'Download template'))));
  document.body.append(ov);
}

// ---------- wake lock (keep screen on during a session) ----------
async function lockScreen() {
  try {
    if ('wakeLock' in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    }
  } catch (e) {}
}
function unlockScreen() { try { wakeLock && wakeLock.release(); } catch (e) {} wakeLock = null; }
document.addEventListener('visibilitychange', () => {
  const s = activeSession();
  if (!s) return;
  if (document.visibilityState === 'visible') { lockScreen(); gpsPause(); gpsStart(s); }
  else { gpsPause(); if (gps.fix) { s.lastFix = gps.fix; save(); } }
});

// ---------- GPS (runs during a session; every tap gets its own position) ----------
// A fix is {lat, lng, acc (m), at (ms)}. An event stores lat, lng, acc and age (seconds between fix and tap).
const GPS_FRESH = 10000;   // a fix this recent is used as is
const GPS_WAIT = 30000;    // otherwise the first fix arriving this soon after the tap replaces the placeholder
const gps = { watch: null, fix: null, denied: false, asking: false, waiting: [] };

function stampEvent(e, fix) {
  e.lat = fix.lat; e.lng = fix.lng; e.acc = fix.acc;
  e.age = Math.round(Math.abs(fix.at - new Date(e.t)) / 1000);
}
function newEvent(sp, tx) {
  const e = { t: new Date().toISOString(), sp, tx };
  if (gps.fix) stampEvent(e, gps.fix);
  if (!gps.fix || Date.now() - gps.fix.at > GPS_FRESH) gps.waiting.push(e);
  return e;
}
function onFix(pos) {
  const s = activeSession();
  if (!s) return;
  const now = Date.now(), c = pos.coords;
  // Some browsers report a bogus timestamp: use the arrival time if it is in the future or over a day old.
  const at = (pos.timestamp > now || !(pos.timestamp > now - 864e5)) ? now : pos.timestamp;
  if (gps.fix && at < gps.fix.at) return;
  gps.denied = false;
  gps.fix = { lat: +c.latitude.toFixed(6), lng: +c.longitude.toFixed(6), acc: Math.round(c.accuracy), at };
  let changed = false;
  if (s.lat == null && Math.abs(at - new Date(s.start)) <= 60000) { s.lat = gps.fix.lat; s.lng = gps.fix.lng; changed = true; }
  gps.waiting = gps.waiting.filter(e => {
    const diff = at - new Date(e.t);
    if (diff < -GPS_FRESH) return true;                       // fix is older than the tap: keep waiting
    if (diff <= GPS_WAIT) { stampEvent(e, gps.fix); changed = true; }
    return false;
  });
  if (changed) save();
}
function onGpsError(err) { if (err && err.code === 1) gps.denied = true; }
function gpsStart(s) {
  if (gps.watch !== null || !navigator.geolocation) return;
  gps.fix = gps.fix || s.lastFix || null;   // survives a page reload during a session
  gps.denied = false; gps.asking = false;
  try { gps.watch = navigator.geolocation.watchPosition(onFix, onGpsError, { enableHighAccuracy: true, maximumAge: 0 }); } catch (e) {}
}
function gpsPause() {
  if (gps.watch !== null) navigator.geolocation.clearWatch(gps.watch);
  gps.watch = null;
}
function gpsStop() { gpsPause(); gps.fix = null; gps.waiting = []; }
// Called every second. Some phones stop reporting while you stand still, so ask again when the fix gets old.
function gpsTick() {
  if (gps.watch === null || gps.denied || gps.asking || !gps.fix || Date.now() - gps.fix.at <= GPS_FRESH) return;
  gps.asking = true;
  navigator.geolocation.getCurrentPosition(
    p => { gps.asking = false; onFix(p); },
    e => { gps.asking = false; onGpsError(e); },
    { enableHighAccuracy: true, maximumAge: 0, timeout: GPS_WAIT });
}
function gpsLabel() {
  if (!navigator.geolocation || gps.denied) return 'GPS off';
  if (!gps.fix) return 'GPS searching…';
  const age = Date.now() - gps.fix.at;
  return age <= GPS_FRESH ? `GPS ±${gps.fix.acc} m` : `GPS searching… (last ${fmtAge(age)} ago)`;
}
function fmtAge(ms) { const sec = Math.round(ms / 1000); return sec < 60 ? `${sec} s` : `${Math.round(sec / 60)} min`; }

// ---------- views ----------
function render() {
  clearInterval(timerId);
  const s = activeSession();
  if (!s) db.active = null;
  s ? renderSession(s) : renderHome();
}

function renderHome() {
  unlockScreen();
  gpsStop();
  const obs = h('input', { type: 'text', placeholder: 'Your name', autocomplete: 'name', value: db.observer || '' });
  const spotSel = h('select', {},
    h('option', { value: '' }, 'Select spot…'),
    allSpots().map(sp => h('option', { value: sp }, sp)));
  spotSel.value = allSpots().includes(db.lastSpot) ? db.lastSpot : '';

  const nameMode = db.lastNameMode === 'common' ? 'common' : 'latin';
  const nameRadioCommon = h('input', { type: 'radio', name: 'namemode', value: 'common', checked: nameMode === 'common' });
  const nameRadioLatin = h('input', { type: 'radio', name: 'namemode', value: 'latin', checked: nameMode === 'latin' });
  const namePicker = h('div', { class: 'tools' },
    h('label', { class: 'chk' }, nameRadioCommon, 'Common names'),
    h('label', { class: 'chk' }, nameRadioLatin, 'Latin names'));

  const listType = ['full', 'custom'].includes(db.lastListType) ? db.lastListType : 'quick';
  const listRadioQuick = h('input', { type: 'radio', name: 'listtype', value: 'quick', checked: listType === 'quick' });
  const listRadioFull = h('input', { type: 'radio', name: 'listtype', value: 'full', checked: listType === 'full' });
  const listRadioCustom = h('input', { type: 'radio', name: 'listtype', value: 'custom', checked: listType === 'custom' });
  const listPicker = h('div', { class: 'tools' },
    h('label', { class: 'chk' }, listRadioQuick, 'Quick list'),
    h('label', { class: 'chk' }, listRadioFull, 'Full checklist'),
    h('label', { class: 'chk' }, listRadioCustom, 'Custom list (build your own)'));

  const customRow = h('p', {},
    h('button', { class: 'link', onclick: () => openImportDialog(render) }, 'Import custom list'), ' ',
    h('button', { class: 'link', onclick: exportMyList }, 'Export my list'));
  const syncCustomRow = () => { customRow.style.display = listRadioCustom.checked ? '' : 'none'; };
  listPicker.addEventListener('change', syncCustomRow);
  syncCustomRow();

  const addSpot = () => {
    const name = (prompt('New spot name:') || '').trim();
    if (!name) return;
    if (!allSpots().some(x => x.toLowerCase() === name.toLowerCase())) { db.spots.push(name); save(); }
    db.lastSpot = allSpots().find(x => x.toLowerCase() === name.toLowerCase());
    render();
  };

  const start = () => {
    const observer = obs.value.trim();
    if (!observer) { obs.focus(); return alert('Enter your name.'); }
    if (!spotSel.value) return alert('Select a spot.');
    const chosenListType = listRadioCustom.checked ? 'custom' : (listRadioFull.checked ? 'full' : 'quick');
    const chosenNameMode = nameRadioCommon.checked ? 'common' : 'latin';
    const existingIds = new Set(db.sessions.map(x => x.id));
    const s = { id: sessionId(observer, existingIds), observer, spot: spotSel.value, listType: chosenListType, nameMode: chosenNameMode,
      lat: null, lng: null, start: new Date().toISOString(), end: null, events: [] };
    db.sessions.push(s);
    db.active = s.id; db.observer = observer; db.lastSpot = spotSel.value; db.lastListType = chosenListType; db.lastNameMode = chosenNameMode;
    save();
    try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) {}
    view.q = ''; view.seenOnly = false; view.edit = false;
    render();
  };

  const done = db.sessions.filter(s => s.end).slice().reverse();
  const history = done.length
    ? done.map(s => {
        const spp = new Set(s.events.map(e => e.sp)).size;
        return h('div', { class: 'row' },
          h('div', {},
            h('b', {}, s.spot),
            h('small', {}, `${localStamp(s.start).slice(0, 16)} · ${s.observer}`),
            h('small', {}, `${s.events.length} ind · ${spp} spp · ${fmtDur(new Date(s.end) - new Date(s.start))}`)),
          h('div', {},
            h('button', { onclick: () => exportCsv([s], 'session') }, 'CSV'), ' ',
            h('button', { class: 'del', onclick: () => {
              if (confirm(`Delete session at ${s.spot}? This cannot be undone.`)) {
                db.sessions = db.sessions.filter(x => x.id !== s.id); save(); render();
              }
            } }, '✕')));
      })
    : h('p', { class: 'note' }, 'No finished sessions yet.');

  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const installRow = installPrompt
    ? h('button', { class: 'link', onclick: async () => { installPrompt.prompt(); await installPrompt.userChoice; installPrompt = null; render(); } }, 'Install app')
    : (ios && !navigator.standalone ? h('p', { class: 'note' }, 'To install: tap Share, then “Add to Home Screen”.') : null);

  const b = t => h('b', {}, t);
  const guide = h('details', { class: 'guide' },
    h('summary', {}, 'How to use iSawIt'),
    h('h3', {}, 'Before you go'),
    h('ol', {},
      h('li', {}, 'Enter your name and pick your spot (', b('+ Add spot'), ' to create it).'),
      h('li', {}, 'Choose a species list: ', b('Quick'), ' (short list of common species), ', b('Full checklist'),
        ' (every species in the Panama (BCI) example checklists) or ', b('Custom'), ' (starts empty; you add only what you want and it is remembered for next time).'),
      h('li', {}, 'Choose ', b('Common'), ' or ', b('Latin'), ' names. This only changes what you see; the CSV always records the Latin name.'),
      h('li', {}, 'Tap ', b('Start session'), '. Allow location (precise) if asked, so every tap gets its own GPS position.')),
    h('h3', {}, 'In the field'),
    h('ul', {},
      h('li', {}, 'Pick a group tab (the built-in lists have ' + joinOr(groupNames()) + '; a Custom list shows only the groups you have filled) and ', b('tap a species once per individual'), '.'),
      h('li', {}, 'The header shows the GPS status. Wait for something like ', b('GPS ±6 m'), ' before the first tap, and again after the phone was locked. With ',
        b('GPS searching'), ' taps still count, but the position may be old or missing.'),
      h('li', {}, 'Tapped by mistake? Press ', b('−'), ' on that card.'),
      h('li', {}, 'Use ', b('Search'), ' to find a species. Tick ', b('Seen'), ' to see what you have recorded.'),
      h('li', {}, 'Not in the list? Tap ', b('+ Add species'), ' at the bottom of the list.')),
    h('h3', {}, 'Tidy the list'),
    h('ul', {},
      h('li', {}, 'At the bottom of the list tap ', b('Edit list'), '. Tap a species to hide it, or tap a dimmed one to show it again. ',
        b('Restore all'), ' undoes everything; ', b('Done'), ' returns to recording.'),
      h('li', {}, 'Species you added yourself (all of a Custom list, or hand-added ones in Quick/Full) also show ', b('Delete'), ', which removes them for good. Built-in species can only be hidden.'),
      h('li', {}, 'A species already recorded in this session cannot be hidden. Undo its count first.')),
    h('h3', {}, 'Custom list: import and export'),
    h('ul', {},
      h('li', {}, b('Import list'), ' (start screen with Custom selected, or the bottom of a Custom list) takes a file or pasted text, one species per line: ',
        b('taxon, latin name, common name'), ' (common name optional; taxon is ' + joinOr(allowedGroups()) + '). A group tab appears once it has a species and disappears when you delete its last one. If any line is wrong, nothing is imported and the message names the line.'),
      h('li', {}, b('Export my list'), ' saves the same format, to back up or share with other devices.')),
    h('h3', {}, 'When you finish'),
    h('ol', {},
      h('li', {}, 'Tap ', b('End'), ' and confirm.'),
      h('li', {}, 'Tap ', b('CSV'), ' next to the session, or ', b('Export all sessions'), '. On a phone, choose where to send it (email, Drive, etc.).'),
      h('li', {}, b('Export after every visit.'), ' Your data is stored only on this device; clearing browser data or uninstalling the app erases it.')),
    h('h3', {}, 'Tips'),
    h('ul', {},
      h('li', {}, 'Install it to your home screen (Chrome: ', b('Install app'), '; iPhone: Share, then ', b('Add to Home Screen'), ') so it opens like an app and works offline.'),
      h('li', {}, 'The screen and GPS stay on during a session, which uses battery. Lock the phone during long breaks: GPS pauses, and restarts when you return to the app.')));

  root.replaceChildren(
    h('header', {}, h('h1', {}, cfg.title || 'iSawIt')),
    h('main', {},
      h('label', {}, 'Observer', obs),
      h('label', {}, 'Spot', spotSel),
      h('p', {}, h('button', { class: 'link', onclick: addSpot }, '+ Add spot')),
      h('div', { class: 'field' }, h('span', { class: 'fieldlabel' }, 'Species list'), listPicker),
      h('div', { class: 'field' }, h('span', { class: 'fieldlabel' }, 'Species names'), namePicker),
      customRow,
      h('button', { class: 'primary', onclick: start }, 'Start session'),
      guide,
      h('h2', {}, 'Finished sessions'),
      history,
      done.length ? h('p', {}, h('button', { class: 'link', onclick: () => exportCsv(db.sessions.filter(s => s.end), 'all') }, 'Export all sessions (CSV)')) : null,
      installRow,
      h('p', { class: 'note' }, 'Data is stored on this device only. Export the CSV after each visit.')));
}

function renderSession(s) {
  lockScreen();
  gpsStart(s);
  const data = speciesByTaxon(s.listType, s.nameMode);
  const mode = s.nameMode || 'latin';
  const taxa = Object.keys(data);
  if (!view.taxon || !taxa.includes(view.taxon)) view.taxon = taxa[0];

  const countOf = name => { let c = 0; for (const e of s.events) if (e.sp === name) c++; return c; };
  const cards = {};

  const stats = h('small', {});
  const clock = h('span', {});
  const gpsInfo = h('small', {});
  const updateGps = () => { gpsTick(); gpsInfo.textContent = gpsLabel(); };
  const updateStats = () => {
    stats.replaceChildren(`${s.events.length} ind · ${new Set(s.events.map(e => e.sp)).size} spp · `, clock);
    clock.textContent = fmtDur(Date.now() - new Date(s.start));
  };
  timerId = setInterval(() => { clock.textContent = fmtDur(Date.now() - new Date(s.start)); updateGps(); }, 1000);

  const updateCard = name => {
    const r = cards[name]; if (!r) return;
    const c = countOf(name);
    r.count.textContent = c || '';
    r.card.classList.toggle('hit', c > 0);
    r.minus.disabled = c === 0;
  };

  const record = (name, tx, delta) => {
    if (delta > 0) {
      s.events.push(newEvent(name, tx));
      try { navigator.vibrate && navigator.vibrate(15); } catch (e) {}
    } else {
      for (let i = s.events.length - 1; i >= 0; i--) if (s.events[i].sp === name) { s.events.splice(i, 1); break; }
    }
    save(); updateCard(name); updateStats();
  };

  // Hidden species are stored per list type: db.hidden[listType][taxon] = [latin names].
  const isCustom = s.listType === 'custom';
  const hiddenOf = tx => ((db.hidden[s.listType] || {})[tx] || []);
  const isHidden = (tx, name) => hiddenOf(tx).some(x => x.toLowerCase() === name.toLowerCase());
  // Count only species that still exist in this list (ignores stale entries left by a deleted species).
  const hiddenTotal = () => Object.entries(db.hidden[s.listType] || {}).reduce((n, [tx, names]) =>
    n + names.filter(nm => (data[tx] || []).some(x => x.n.toLowerCase() === nm.toLowerCase())).length, 0);
  const setHidden = (tx, name, hide) => {
    const store = (db.hidden[s.listType] = db.hidden[s.listType] || {});
    const rest = (store[tx] || []).filter(x => x.toLowerCase() !== name.toLowerCase());
    store[tx] = hide ? [...rest, name] : rest;
    if (!store[tx].length) delete store[tx];
  };
  const toggleHide = (tx, name) => {
    if (isHidden(tx, name)) setHidden(tx, name, false);
    else if (countOf(name) > 0) return alert('This species has records in the current session. Undo them (−) before hiding it.');
    else setHidden(tx, name, true);
    save(); drawList(); updateEditUi();
  };
  // Only the user's own species can be deleted: the whole Custom list, or hand-added species in Quick/Full.
  const isOwn = (tx, name) => {
    const lower = name.toLowerCase();
    if (isCustom) return (db.myList[tx] || []).some(x => x.n.toLowerCase() === lower);
    return (db.custom[tx] || []).some(x => x.n.toLowerCase() === lower)
      && !['quick', 'full'].some(t => baseListFor(tx, t).map(norm).some(x => x.n.toLowerCase() === lower));
  };
  const deleteSpecies = (tx, name) => {
    if (countOf(name) > 0) return alert('This species has records in the current session. Undo them (−) before deleting it.');
    const where = isCustom ? 'your Custom list' : 'your added species (Quick and Full lists)';
    if (!confirm(`Delete ${name} from ${where}? Past sessions keep their records.`)) return;
    const store = isCustom ? db.myList : db.custom;
    store[tx] = (store[tx] || []).filter(x => x.n.toLowerCase() !== name.toLowerCase());
    if (isCustom && !store[tx].length) delete store[tx];   // an empty Custom group loses its tab
    data[tx] = (data[tx] || []).filter(x => x.n.toLowerCase() !== name.toLowerCase());   // 'data' was built at render time; drop it so it vanishes now
    // db.custom is shared by Quick and Full, but hidden flags are per list type: clear both so no stale 'hidden' remains.
    for (const t of (isCustom ? ['custom'] : ['quick', 'full'])) {
      const hs = db.hidden[t] && db.hidden[t][tx];
      if (!hs) continue;
      db.hidden[t][tx] = hs.filter(x => x.toLowerCase() !== name.toLowerCase());
      if (!db.hidden[t][tx].length) delete db.hidden[t][tx];
    }
    save();
    if (isCustom && !store[tx]) { if (!customGroups().length) view.edit = false; return render(); }
    drawList(); updateEditUi();
  };
  const restoreAll = () => {
    if (!hiddenTotal() || !confirm(`Restore all ${hiddenTotal()} hidden species?`)) return;
    delete db.hidden[s.listType]; save(); drawList(); updateEditUi();
  };

  const list = h('div', { id: 'list' });
  const drawList = () => {
    for (const k of Object.keys(cards)) delete cards[k];
    if (isCustom && !taxa.length) {
      list.replaceChildren(
        h('p', { class: 'empty' }, 'Your custom list is empty. Group tabs appear when you add species.'),
        h('button', { class: 'addnew', onclick: addSpecies }, '+ Add species to my list'),
        h('div', { class: 'listfoot' }, h('button', { class: 'link', onclick: () => openImportDialog(render) }, 'Import list')));
      return;
    }
    const q = view.q.trim().toLowerCase();
    const items = (data[view.taxon] || []).filter(it =>
      (view.edit || !isHidden(view.taxon, it.n)) &&
      (!q || it.n.toLowerCase().includes(q) || (it.c || '').toLowerCase().includes(q)) &&
      (!view.seenOnly || countOf(it.n) > 0));
    const nodes = items.map(it => {
      if (view.edit) {
        const hid = isHidden(view.taxon, it.n);
        return h('div', { class: 'sp edit' + (hid ? ' dim' : '') },
          h('button', { class: 'tap', onclick: () => toggleHide(view.taxon, it.n) },
            h('span', {}, labelOf(it, mode)), h('b', {}, hid ? 'Hidden' : 'Hide')),
          isOwn(view.taxon, it.n) ? h('button', { class: 'rm', 'aria-label': 'Delete ' + labelOf(it, mode), onclick: () => deleteSpecies(view.taxon, it.n) }, 'Delete') : null);
      }
      const count = h('b', {});
      const minus = h('button', { class: 'minus', 'aria-label': 'Undo one ' + labelOf(it, mode), onclick: () => record(it.n, view.taxon, -1) }, '−');
      const card = h('div', { class: 'sp' },
        h('button', { class: 'tap', onclick: () => record(it.n, view.taxon, +1) }, h('span', {}, labelOf(it, mode)), count),
        minus);
      cards[it.n] = { card, count, minus };
      return card;
    });
    if (!nodes.length) {
      nodes.push(h('p', { class: 'empty' }, view.seenOnly ? 'Nothing recorded in this group yet.'
        : (isCustom && !q ? 'Your custom list is empty for this group. Add your first species below.' : 'No match.')));
    }
    if (!view.edit) nodes.push(h('button', { class: 'addnew', onclick: addSpecies }, isCustom ? '+ Add species to my list' : '+ Add species not in list'));
    if (!view.edit) {
      const n = hiddenTotal();
      nodes.push(h('div', { class: 'listfoot' },
        h('button', { class: 'link', onclick: () => setEdit(true) }, n ? `Edit list · ${n} hidden` : 'Edit list'),
        isCustom ? [' ', h('button', { class: 'link', onclick: () => openImportDialog(render) }, 'Import list'), ' ',
          h('button', { class: 'link', onclick: exportMyList }, 'Export my list')] : null));
    }
    list.replaceChildren(...nodes);
    for (const it of items) updateCard(it.n);
  };

  const addSpecies = () => {
    let tx = view.taxon;
    if (!tx) {   // Custom list with no groups yet: ask which group the species belongs to
      const g = allowedGroups();
      const ans = (prompt(`Which group? ${g.join(', ')}`) || '').trim();
      if (!ans) return;
      tx = g.find(x => x.toLowerCase() === ans.toLowerCase());
      if (!tx) return alert(`"${ans}" is not a known group. Use one of: ${g.join(', ')}.`);
    }
    const name = (prompt(`New ${tx} species name (counted once):`, view.q.trim()) || '').trim();
    if (!name) return;
    let finalName;
    if (isCustom) {
      const common = (prompt('Common name (optional):') || '').trim();
      const pool = (db.myList[tx] = db.myList[tx] || []);
      const hit = pool.find(x => x.n.toLowerCase() === name.toLowerCase());
      if (hit) { if (common && !hit.c) hit.c = common; finalName = hit.n; }
      else { pool.push(common ? { n: name, c: common } : { n: name }); finalName = name; }
    } else {
      const known = knownSpecies(tx, name);
      finalName = known ? known.n : name;
      if (!known) { (db.custom[tx] = db.custom[tx] || []).push({ n: name }); }
    }
    if (isHidden(tx, finalName)) setHidden(tx, finalName, false);
    s.events.push(newEvent(finalName, tx));
    save(); view.q = ''; view.taxon = tx; render();
  };

  const setEdit = on => { view.edit = on; render(); };
  // Edit-mode banner above the list (Done stays reachable without scrolling a long list).
  const editBar = h('div', { class: 'editbar' });
  const updateEditUi = () => {
    const n = hiddenTotal();
    editBar.style.display = view.edit ? '' : 'none';
    editBar.replaceChildren(...(view.edit ? [
      h('small', {}, `Tap a species to hide or unhide it. ${n} hidden. Your own species also have Delete.`),
      n ? h('button', { class: 'link', onclick: restoreAll }, 'Restore all') : null,
      h('button', { class: 'link', onclick: () => setEdit(false) }, 'Done')] : []).filter(Boolean));
  };

  const tabs = h('div', { class: 'tabs' }, taxa.map(tx =>
    h('button', { class: tx === view.taxon ? 'on' : '', onclick: () => { view.taxon = tx; render(); } }, tx)));

  const search = h('input', { type: 'search', placeholder: 'Search species', enterkeyhint: 'search', value: view.q,
    oninput: e => { view.q = e.target.value; drawList(); } });
  const seen = h('input', { type: 'checkbox', onchange: e => { view.seenOnly = e.target.checked; drawList(); } });
  seen.checked = view.seenOnly;

  const end = () => {
    if (!confirm(`End session at ${s.spot}? (${s.events.length} individuals recorded)`)) return;
    s.end = new Date().toISOString(); delete s.lastFix; db.active = null; view.edit = false; save(); render();
  };

  root.replaceChildren(
    h('header', { class: 'sticky' },
      h('div', {}, h('b', {}, s.spot), h('small', {}, s.observer), stats, gpsInfo),
      h('button', { class: 'end', onclick: end }, 'End')),
    tabs,
    h('div', { class: 'tools' }, search, h('label', { class: 'chk' }, seen, 'Seen')),
    editBar,
    list);
  updateStats();
  updateGps();
  updateEditUi();
  drawList();
}

// ---------- boot ----------
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; if (!db.active) render(); });

async function boot() {
  try {
    const r = await fetch('config.json', { cache: 'no-cache' });
    if (r.ok) cfg = Object.assign(cfg, await r.json());
  } catch (e) {
    try { const r = await fetch('config.json'); if (r.ok) cfg = Object.assign(cfg, await r.json()); } catch (e2) {}
  }
  document.title = cfg.title || 'iSawIt';
  render();
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}
boot();
})();
