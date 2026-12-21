(() => {
'use strict';

const KEY = 'bm.v1';
const root = document.getElementById('app');

let cfg = { title: 'iSawIt', spots: [], taxa: {}, taxaFull: {}, allGroups: [] };
let db = loadDb();
let view = { taxon: null, q: '', seenOnly: false, edit: '', picked: [], sessOpen: false };   // edit: '', 'hide', 'delete' or 'rename'; picked: [{tx, n}] to delete
let timerId = null;
let wakeLock = null;
let installPrompt = null;
let moveClosed = false;   // move banner closed; not stored, so it returns when the app is next opened

// ---------- storage ----------
function loadDb() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if (d && Array.isArray(d.sessions)) {
      d.custom = d.custom || {}; d.myList = d.myList || {}; d.hidden = d.hidden || {};
      if (d.added === undefined) {
        // Species added to Quick/Full and their hidden flags belonged to the one built-in list (Barro Colorado Island); they now belong to a location.
        // The old keys (custom, hidden.quick/full) stay untouched as a backup and are no longer read.
        d.added = Object.keys(d.custom).length ? { bci: JSON.parse(JSON.stringify(d.custom)) } : {};
        for (const t of ['quick', 'full']) if (d.hidden[t]) d.hidden['bci:' + t] = JSON.parse(JSON.stringify(d.hidden[t]));
      }
      if (d.packs === undefined) d.packs = null;   // saved before place packs existed: migrated at the next start (see migratePacks)
      return d;
    }
  } catch (e) {}
  return { spots: [], custom: {}, myList: {}, hidden: {}, added: {}, packs: { active: '', have: {} }, sessions: [], active: null, observer: '', lastSpot: '', lastListType: 'quick' };
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); }
  catch (e) { notify('Could not save (storage full or blocked). Export your data now.'); }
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

// The app's own pop-ups: the browser's alert/confirm/prompt put the site address on top.
// notify = message, ask = question (true/false), askText = text entry (string, '' if cancelled).
// check(value) returns null if the entry is fine, or { shown, fix }: the box stays open, shows "shown – Invalid entry." in red and puts fix in the field.
function dialogBox({ text, ok = 'OK', cancel, danger, input, numeric, alt, note, check }) {
  const open = [...document.querySelectorAll('.ask')];
  // A second question (double tap) is dropped, and the same message is not stacked.
  if (cancel ? open.length : open.some(o => o.dataset.text === text)) return Promise.resolve(null);
  return new Promise(done => {
    const born = Date.now();
    const field = input ? h('input', { type: 'text', 'aria-label': text, autocomplete: 'off', enterkeyhint: 'done', inputmode: numeric ? 'numeric' : null }) : null;
    const close = value => { ov.remove(); done(value); };
    let err = null;
    const submit = ev => {
      ev.preventDefault();
      if (cancel && Date.now() - born < 350) return;   // the second tap of a double tap must not confirm
      if (field && check) {
        const bad = check(field.value);
        if (bad) {
          if (!err) { err = h('p', { class: 'err', role: 'alert', style: 'color:var(--red);font-weight:700' }); field.before(err); }
          err.textContent = `${bad.shown} – Invalid entry.`;
          field.value = bad.fix;
          field.focus();
          return;
        }
      }
      close(field ? field.value : true);
    };
    const box = h('form', { class: 'dialog', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': text, tabindex: '-1', onsubmit: submit },
      h('p', {}, text), note ? h('p', { class: 'note' }, note) : null, field,
      h('button', { class: danger ? 'primary danger' : 'primary', type: 'submit' }, ok),
      alt ? h('button', { class: 'link del', type: 'button', onclick: () => { if (Date.now() - born >= 350) close('alt'); } }, alt) : null,
      cancel ? h('button', { class: 'link', type: 'button', onclick: () => close(null) }, 'Cancel') : null);
    const ov = h('div', { class: input ? 'overlay top ask' : 'overlay ask' }, box);
    ov.dataset.text = text;
    document.body.append(ov);
    (field || box).focus();   // also takes the focus away from the button behind
  });
}
const notify = text => dialogBox({ text });
const ask = (text, ok, danger) => dialogBox({ text, ok, danger, cancel: true }).then(v => !!v);
const askText = (text, ok, opts = {}) => dialogBox({ text, ok, input: true, cancel: true, ...opts }).then(v => v || '');
const pad = n => String(n).padStart(2, '0');
// "18 Dec 07:10" for lists on screen; the year only if it is not the current one. Files keep the full date.
function shortStamp(iso) {
  const d = new Date(iso), year = d.getFullYear() === new Date().getFullYear() ? '' : ` ${d.getFullYear()}`;
  return `${d.getDate()} ${'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[d.getMonth()]}${year} ${localStamp(iso).slice(11, 16)}`;
}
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
// n is the identity of a species. Without a Latin name, n holds the common name too (n === c).
const sameText = (a, b) => (a || '').toLowerCase() === (b || '').toLowerCase();
const noLatin = it => !!it.c && sameText(it.n, it.c);
// Element showing a species name: Latin names are italic, so an upright name in Latin mode means "no Latin name yet".
const nameEl = (tag, it, mode) => h(tag, { class: !noLatin(it) && labelOf(it, mode) === it.n ? 'latin' : null }, labelOf(it, mode));

// ---------- place packs ----------
// A pack is the species list of one place (packs/<id>.json, made by build_config.py). Quick and Full always come from the active pack.
// My list (db.myList) belongs to the user and never changes with the pack. Packs are kept in IndexedDB, because the service worker cache is
// emptied on every app update. db.packs = { active: id or '', have: { id: {name, country, version, bytes} } }; null = saved before packs existed.
let packDb = null;
function packStore(mode, fn) {   // like clipStore: runs fn(store) in one transaction
  packDb = packDb || new Promise((ok, no) => {
    const r = indexedDB.open('isawit-packs', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('packs', { keyPath: 'id' });
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { packDb = null; no(r.error); };
  });
  return packDb.then(d => new Promise((ok, no) => {
    const t = d.transaction('packs', mode), r = fn(t.objectStore('packs'));
    t.oncomplete = () => ok(r && r.result);
    t.onabort = t.onerror = () => no(t.error);
  }));
}
const legacyLists = () => db.packs === null;                      // no pack could be fetched yet: the list inside config.json is used
// Where the user's own additions and hidden flags for the active location live. Before a pack is fetched, the list in config.json is Barro Colorado Island.
const packId = () => db.packs === null ? 'bci' : (db.packs.active || '');
const added = () => (db.added[packId()] = db.added[packId()] || {});            // species the user added to this location: {group: [{n, c?}]}
const hkey = list => list === 'custom' ? 'custom' : packId() + ':' + list;       // key of db.hidden
const packInfo = () => (db.packs && db.packs.active && db.packs.have[db.packs.active]) || null;
const hasPlaceList = () => legacyLists() || !!packInfo();
// Makes a pack's lists the ones Quick and Full show (null = none).
function applyPack(p) {
  cfg.taxa = {}; cfg.taxaFull = {};
  if (p) for (const [tx, g] of Object.entries(p.groups || {})) { cfg.taxa[tx] = g.quick || []; cfg.taxaFull[tx] = g.full || g.quick || []; }
}
async function fetchPackIndex() {
  const r = await fetch('packs/index.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error('index');
  return ((await r.json()).packs || []);
}
// Downloads one pack, keeps it on the phone and (unless activate is false) makes it the active one.
async function downloadPack(entry, activate = true) {
  const r = await fetch(entry.file, { cache: 'no-cache' });
  if (!r.ok) throw new Error('pack');
  const p = await r.json();
  if (!p || p.schema !== 1 || p.id !== entry.id || !p.groups) throw new Error('format');
  await packStore('readwrite', st => st.put(p));
  db.packs.have[p.id] = { name: p.name, country: entry.country || '', version: p.version, bytes: entry.bytes || 0, source: entry.source || '' };
  if (activate) { db.packs.active = p.id; applyPack(p); }
  save();
}
// Switches to a pack that is already on the phone.
async function usePack(id) {
  const p = await packStore('readonly', st => st.get(id));
  if (!p) { delete db.packs.have[id]; save(); throw new Error('missing'); }
  db.packs.active = id; save(); applyPack(p);
}
async function removePack(id) {
  await packStore('readwrite', st => st.delete(id));
  delete db.packs.have[id];
  if (db.packs.active === id) { db.packs.active = ''; applyPack(null); }
  save();
}
// Deletes the species the user added to a location, and its hidden flags.
function dropAdditions(id) {
  delete db.added[id];
  delete db.hidden[id + ':quick']; delete db.hidden[id + ':full'];
  save();
}
// At start: loads the active pack. A stored copy that the browser lost is forgotten, so that it can be downloaded again.
async function loadActivePack() {
  const id = db.packs.active;
  if (!id) return applyPack(null);
  try { const p = await packStore('readonly', st => st.get(id)); if (p) return applyPack(p); } catch (e) {}
  delete db.packs.have[id]; db.packs.active = ''; save(); applyPack(null);
}
// Phones that saved data before packs existed get Barro Colorado Island once, so that nothing changes for them.
// Offline or failing: db.packs stays null, config.json's own list keeps working, and the next start tries again.
async function migratePacks() {
  if (!window.indexedDB) return;
  db.packs = { active: '', have: {} };
  try {
    const entry = (await fetchPackIndex()).find(p => p.id === 'bci');
    if (!entry) throw new Error('index');
    await downloadPack(entry);
  } catch (e) { db.packs = null; }
}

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
  for (const [tx, list] of Object.entries(added())) {
    if (!list.length) continue;
    out[tx] = out[tx] || [];
    for (const it of list) if (!out[tx].some(x => x.n.toLowerCase() === it.n.toLowerCase())) out[tx].push(it);
  }
  return out;
}
// Looks up a species by name across both the quick and full lists for a taxon (ignoring which is active),
// so picking a name that exists in the "other" tier reuses its scientific name instead of duplicating it.
function knownSpecies(tx, name) {
  const lower = name.toLowerCase();
  const pools = [(cfg.taxa || {})[tx] || [], (cfg.taxaFull || {})[tx] || [], added()[tx] || [], db.myList[tx] || []];
  for (const pool of pools) {
    const hit = pool.map(norm).find(x => x.n.toLowerCase() === lower);
    if (hit) return hit;
  }
  return null;
}

// Built-in species of a group (quick + full), without anything the user added.
const builtIn = tx => [...((cfg.taxa || {})[tx] || []), ...((cfg.taxaFull || {})[tx] || [])].map(norm)
  .filter((x, i, all) => all.findIndex(y => sameText(y.n, x.n)) === i);
// Finds the species meant by a typed common and/or Latin name, or null if it is new.
// A common name shared by several species (e.g. "Stink bug") never picks one of them.
function matchSpecies(list, c, l) {
  if (l) return list.find(x => sameText(x.n, l)) || null;
  const exact = list.find(x => sameText(x.n, c));
  if (exact) return exact;
  const hits = list.filter(x => sameText(x.c, c));
  return hits.length === 1 ? hits[0] : null;
}
// For searching: "red lored" finds "Red-lored", and "thomas's" typed with either apostrophe (or none) finds "Thomas's".
const fold = s => s.toLowerCase().replace(/['’]/g, '').replace(/[-\s]+/g, ' ');
// Species of a sighting. The common name is stored with it (e.c); older sightings look it up.
const eventSpecies = e => ({ n: e.sp, c: e.c ?? (knownSpecies(e.tx, e.sp) || {}).c ?? '' });
// A name without a Latin one is only unique within its group ("Unknown" can be a bird and an insect).
const speciesKey = e => (e.c && sameText(e.sp, e.c) ? e.tx + '|' : '') + e.sp;
const countSpecies = s => new Set(s.events.map(speciesKey)).size;

// ---------- changing the user's own species ----------
// list: 'custom' (db.myList) or anything else (the species added to the active location, shared by its Quick and Full). Hidden flags are kept per list type and location.
const hiddenTypes = list => (list === 'custom' ? ['custom'] : [hkey('quick'), hkey('full')]);
// Older sightings have no common name of their own: store it before the species changes, so past sessions stay as they are.
function freezeCommon(tx, n) {
  for (const s of db.sessions) for (const e of s.events) if (e.c === undefined && e.tx === tx && e.sp === n) e.c = eventSpecies(e).c;
}
// Renames a species, with its sightings in the running session. Finished sessions keep the old name.
function renameOwn(list, tx, it, n, c) {
  const old = it.n, s = activeSession();
  freezeCommon(tx, old);
  it.n = n;
  if (c) it.c = c; else delete it.c;
  if (s) for (const e of s.events) if (e.tx === tx && e.sp === old) { e.sp = n; e.c = c || (knownSpecies(tx, n) || {}).c || ''; }
  for (const t of hiddenTypes(list)) {
    const names = (db.hidden[t] || {})[tx];
    if (names) db.hidden[t][tx] = names.map(x => sameText(x, old) ? n : x);
  }
}
function deleteOwn(list, tx, n) {
  const store = list === 'custom' ? db.myList : added();
  freezeCommon(tx, n);
  store[tx] = (store[tx] || []).filter(x => !sameText(x.n, n));
  if (!store[tx].length) delete store[tx];   // an empty Custom group loses its tab
  for (const t of hiddenTypes(list)) {
    const names = (db.hidden[t] || {})[tx];
    if (!names) continue;
    db.hidden[t][tx] = names.filter(x => !sameText(x, n));
    if (!db.hidden[t][tx].length) delete db.hidden[t][tx];
  }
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
// Raise only when a column is added, removed or changes meaning (see README "CSV columns"). Files without the column are version 1.
const CSV_SCHEMA = 1;
function buildCsv(sessions) {
  const head = ['session_id', 'observer', 'spot', 'list_type', 'lat', 'lng', 'session_start', 'session_end',
    'taxon', 'species', 'common_name', 'name_mode', 'count', 'species_source', 'timestamp_utc', 'timestamp_local',
    'accuracy_m', 'gps_age_s', 'session_lat', 'session_lng', 'observation_id', 'audio_file', 'schema_version'];
  const rows = [head];
  for (const s of sessions) {
    const listType = s.listType || 'quick';
    for (const e of s.events) {
      rows.push([s.id, s.observer, s.spot, listType, e.lat ?? '', e.lng ?? '', s.start, s.end || '', e.tx, e.sp, eventSpecies(e).c, e.m || s.nameMode || 'latin', 1,
        e.src || speciesSource(e.tx, e.sp, listType), e.t, localStamp(e.t),
        e.acc ?? '', e.age ?? '', s.lat ?? '', s.lng ?? '',
        obsId(s, e), e.note ? noteFile(e) : '', CSV_SCHEMA]);
    }
  }
  return '﻿' + rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
function saveFile(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
function stampName(prefix, ext = 'csv') {
  const d = new Date();
  return `${prefix}_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}.${ext}`;
}
const sessionFile = s => `isawit_${s.id}`;   // unique per session; used for CSV, ZIP and the CSV inside the ZIP

// ---------- map file (KML): one pin per tap that has a position, and a line joining them ----------
// Opens in Organic Maps, Google Earth, My Maps, QGIS. Pins keep the tap time; a pin with an old GPS fix is tinted red.
const KML_MIME = 'application/vnd.google-earth.kml+xml';
const xmlEsc = v => String(v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function kmlText(s) {
  const taps = s.events.filter(e => e.lat != null && e.lng != null);
  if (!taps.length) return '';
  const pins = taps.map(e => {
    const old = (e.age || 0) > GPS_FRESH / 1000;
    const text = `${localStamp(e.t)} · ±${e.acc ?? '?'} m · GPS fix ${e.age ?? '?'} s old${old ? ' (old fix)' : ''}`;
    return `<Placemark><name>${xmlEsc(labelOf(eventSpecies(e), e.m || s.nameMode))}</name><description>${xmlEsc(text)}</description>`
      + `<TimeStamp><when>${e.t}</when></TimeStamp>${old ? '<styleUrl>#old</styleUrl>' : ''}<Point><coordinates>${e.lng},${e.lat},0</coordinates></Point></Placemark>`;
  });
  const line = taps.length > 1
    ? `<Placemark><name>Path of taps</name><styleUrl>#path</styleUrl><LineString><tessellate>1</tessellate><coordinates>${taps.map(e => `${e.lng},${e.lat},0`).join(' ')}</coordinates></LineString></Placemark>` : '';
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${xmlEsc(`${s.spot} · ${localStamp(s.start).slice(0, 16)}`)}</name>`
    + `<Style id="path"><LineStyle><color>ff4a6f1f</color><width>3</width></LineStyle></Style><Style id="old"><IconStyle><color>ff2026b3</color></IconStyle></Style>`
    + `${pins.join('')}${line}</Document></kml>\n`;
}
// ---------- custom list import / export ----------
// Group (tab) names come from config.json, so a region can add or drop groups without code changes.
// groupNames: groups that have built-in species data (tabs in Quick/Full).
// allowedGroups: every name a user can add species to = cfg.allGroups (never depends on the location), plus any other group of the location.
const groupNames = () => [...new Set([...Object.keys(cfg.taxa || {}), ...Object.keys(cfg.taxaFull || {})])];
const allowedGroups = () => [...new Set([...(cfg.allGroups || []), ...groupNames()])];
const joinOr = a => a.length > 1 ? a.slice(0, -1).join(', ') + ' or ' + a[a.length - 1] : a.join('');
// Orders group names like allowedGroups(); anything unknown goes last.
const sortGroups = names => {
  const order = allowedGroups(), pos = x => { const k = order.indexOf(x); return k < 0 ? order.length : k; };
  return [...names].sort((a, b) => pos(a) - pos(b));
};
// Custom list groups that actually hold species (a group with no species has no tab).
// target: 'custom' = My list (db.myList), 'place' = the species the user added to the active location.
const storeOf = target => target === 'place' ? added() : db.myList;
const groupsOf = store => sortGroups(Object.keys(store).filter(k => (store[k] || []).length));
const customGroups = () => groupsOf(db.myList);
const placeName = () => packInfo() ? packInfo().name : 'STRI Panama (BCI)';
const LIST_HEADER = 'group,common name,latin name';
// One example per group for the template and the paste box. A group without one here gets its first built-in species.
const EXAMPLES = {
  Bats: ['Vampire Bat', 'Desmodus rotundus'], Birds: ['Keel-billed Toucan', 'Ramphastos sulfuratus'],
  Mammals: ['Mantled Howler', 'Alouatta palliata'], Insects: ['Leafcutter Ant', 'Atta colombica'],
  Butterflies: ['Blue Morpho', 'Morpho helenor'], Plants: ['Kapok Tree', 'Ceiba pentandra'], Fish: ['Guppy', 'Poecilia reticulata'],
  Amphibians: ['Cane Toad', 'Rhinella marina'], Reptiles: ['Green Iguana', 'Iguana iguana'] };
const exampleOf = g => {
  const it = builtIn(g).find(x => x.c);
  return EXAMPLES[g] || (it ? [it.c, it.n] : ['Common name', 'Genus species']);
};
const exampleLines = () => allowedGroups().map(g => [g, ...exampleOf(g)].map(csvCell).join(','));
const listTemplate = () => [LIST_HEADER, ...exampleLines()].join('\r\n') + '\r\n';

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

// A file needs the header row: it tells which column is which, so lists in the older column order still import correctly.
// Text typed or pasted into the box may leave it out; the columns are then in the order of LIST_HEADER.
const headerCells = r => r.cells.map(x => x.toLowerCase().replace(/[\s_]+/g, ' ').replace(/^taxon$/, 'group'));   // "taxon" (older files) is accepted too
// "Bat" means Bats, "Butterfly" means Butterflies.
const singular = x => x.toLowerCase().replace(/ies$/, 'y').replace(/(sh)es$/, '$1').replace(/s$/, '');
const isHeader = r => !!r && headerCells(r).includes('group');
// Validates everything first. Returns { error } or { items: [{tx, c, l}] }.
function parseListText(text, isFile) {
  const rows = parseDelimited(text), names = LIST_HEADER.split(',');
  const hasHeader = isHeader(rows[0]);
  const cols = hasHeader ? headerCells(rows[0]) : isFile ? [] : names;
  const [ct, cc, cl] = names.map(x => cols.indexOf(x));
  if (ct < 0 || cc < 0 || cl < 0) return { noHeader: true, error: `The first line ${isFile ? 'of the file ' : ''}must be: ${LIST_HEADER}. Nothing was imported. Download the template for an example.` };
  if (hasHeader) rows.shift();
  if (!rows.length) return { error: 'No species found. Nothing was imported.' };
  const items = [];
  for (const r of rows) {
    const t = r.cells[ct] || '', c = r.cells[cc] || '', l = r.cells[cl] || '';
    const tx = allowedGroups().find(x => singular(x) === singular(t));
    if (!tx) return { error: `Line ${r.line}: group "${t}" must be one of ${allowedGroups().join(', ')}. Nothing was imported.` };
    if (!c && !l) return { error: `Line ${r.line}: a common name or a Latin name is needed. Nothing was imported.` };
    items.push({ tx, c, l: sameText(c, l) ? '' : l });
  }
  return { items };
}

function importListItems(items, target = 'custom') {
  const place = target === 'place', store = storeOf(target);
  let added = 0, updated = 0, skipped = 0;
  const before = {};   // species that were in the list before this import, by group
  for (const it of items) before[it.tx] = before[it.tx] || [...(store[it.tx] || [])];
  for (const { tx, c, l } of items) {
    if (place && matchSpecies(builtIn(tx), c, l)) { skipped++; continue; }   // the location's own list already has it
    const pool = store[tx] || [];
    const hit = pool.find(x => sameText(x.n, l || c));
    if (hit) { skipped++; if (c && !hit.c && l) hit.c = c; continue; }
    if (l && c) {
      // Already known by its common name only: add the Latin name, unless the file gives several for that common name.
      const known = before[tx].find(x => sameText(x.n, c));
      const latins = new Set(items.filter(x => x.tx === tx && x.l && sameText(x.c, c)).map(x => x.l.toLowerCase()));
      if (known && latins.size === 1) { renameOwn(place ? 'quick' : 'custom', tx, known, l, known.c || c); updated++; continue; }
    } else if (c && matchSpecies(before[tx], c, '')) { skipped++; continue; }
    pool.push(c ? { n: l || c, c } : { n: l });
    store[tx] = pool;
    added++;
  }
  save();
  return { added, updated, skipped };
}

function buildListCsv(target = 'custom') {
  const store = storeOf(target), rows = [LIST_HEADER.split(',')];
  for (const tx of groupsOf(store)) for (const it of store[tx]) rows.push([tx, it.c || '', noLatin(it) ? '' : it.n]);
  return '﻿' + rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
function exportMyList() {
  if (!customGroups().length) return notify('My list is empty. Nothing to export.');
  saveFile(new Blob([buildListCsv('custom')], { type: 'text/csv' }), stampName('isawit_mylist'));
}
// The species the user added to the active location (never the location's own list).
function exportPlaceList() {
  if (!groupsOf(added()).length) return notify(`You have not added any species to ${placeName()}. Nothing to export.`);
  saveFile(new Blob([buildListCsv('place')], { type: 'text/csv' }), stampName('isawit_' + slugify(placeName())));
}

function openImportDialog(onDone, target = 'custom') {
  const g = allowedGroups();
  if (!g.length) return notify('No species groups are available in this app.');
  const ta = h('textarea', { rows: Math.min(g.length, 10), placeholder: g.map(x => [x, ...exampleOf(x)]).map(r => r.map(csvCell).join(', ')).join('\n'), spellcheck: 'false', 'aria-label': 'Type or paste species' });
  const msg = h('p', { class: 'note', role: 'status' });
  const say = (text, err) => { msg.className = err ? 'note err' : 'note'; msg.textContent = text; };
  const close = () => ov.remove();
  const file = h('input', { type: 'file', 'aria-label': 'Import from a file', accept: '.csv,.txt,text/csv,text/plain', onchange: async e => {
    const f = e.target.files[0]; if (!f) return;
    let text;
    try { text = await f.text(); } catch (err) { return say('Could not read that file.', true); }
    e.target.value = '';   // so that the same file can be chosen again after correcting it
    const r = parseListText(text, true);
    if (r.noHeader) return say(r.error, true);
    ta.value = text;       // other mistakes can be corrected in the box
    if (r.error) say(r.error, true); else say(`Loaded ${f.name}. Tap Import.`);
  } });
  const doImport = () => {
    const r = parseListText(ta.value);
    if (r.error) return say(r.error, true);
    const { added, updated, skipped } = importListItems(r.items, target);
    close(); notify(`Added ${added} species${updated ? ` and the Latin name for ${updated}` : ''}. Skipped ${skipped} duplicate${skipped === 1 ? '' : 's'}.`);
    onDone && onDone();
  };
  const ov = h('div', { class: 'overlay' },
    h('div', { class: 'dialog' },
      h('h2', {}, target === 'place' ? `Import to ${placeName()}` : 'Import my list'),
      target === 'place' ? h('p', { class: 'note' }, 'Adds species to this region only. Species already in its built-in list are skipped.') : null,
      h('div', { class: 'importhead' }, h('b', {}, 'From a file'),
        h('button', { class: 'link', onclick: () => { saveFile(new Blob([listTemplate()], { type: 'text/csv' }), 'isawit_list_template.csv'); say('Downloading isawit_list_template.csv. Replace the examples with your own species.'); } }, 'Download template')),
      h('label', {}, file),
      h('label', {}, 'Or type or paste, one species per line:', h('br'), 'group, common name, Latin name', ta),
      h('p', { class: 'note' }, 'One name is enough. Latin only? Leave the middle empty: ', h('b', {}, `${g[0]},,${exampleOf(g[0])[1]}`)),
      msg,
      h('div', { class: 'tools' },
        h('button', { class: 'primary', onclick: doImport }, 'Import'),
        h('button', { class: 'link', onclick: close }, 'Cancel'))));
  document.body.append(ov);
}

// ---------- species form (add and rename) ----------
// onSave(group, common, latin) may return an error text to keep the form open. One of the two names is enough.
// pickGroup: let the user choose the group; tx is then only the preselected one.
function openSpeciesForm({ title, button, tx, pickGroup, common: c0, latin: l0, note, onSave }) {
  const groupSel = pickGroup ? h('select', { 'aria-label': 'Group' }, tx ? null : h('option', { value: '' }, 'Select group…'),
    [...new Set([...allowedGroups(), ...(tx ? [tx] : [])])].map(g => h('option', { value: g }, g))) : null;
  if (groupSel) groupSel.value = tx || '';
  const group = () => groupSel ? groupSel.value : tx;
  const field = value => h('input', { type: 'text', autocomplete: 'off', autocapitalize: 'sentences', spellcheck: 'false', value });
  const common = field(c0), latin = field(l0);
  latin.className = 'latin';
  const msg = h('p', { class: 'note', role: 'status' });
  const clean = el => el.value.trim().replace(/\s+/g, ' ');
  // Fills in the Latin name from the built-in list, as long as the user has not typed one.
  let auto = !latin.value;
  const suggest = () => {
    const c = clean(common), hits = c ? builtIn(group()).filter(x => sameText(x.c, c)) : [];
    if (auto) latin.value = hits.length === 1 ? hits[0].n : '';
    msg.className = 'note';
    msg.textContent = auto && hits.length === 1 ? 'Latin name filled in from the built-in list. You can change it.'
      : auto && hits.length > 1 ? `${hits.length} built-in species share this common name. Add the Latin name if you know it.` : '';
  };
  // While a common name is typed: matching built-in species of the group (the active region's). A tap fills in both names.
  const matches = h('div', { class: 'matches' });
  const offer = () => {
    const q = fold(clean(common));
    const hits = q.length < 2 ? [] : builtIn(group()).filter(x => x.c && fold(x.c).includes(q));
    hits.sort((a, b) => fold(b.c).startsWith(q) - fold(a.c).startsWith(q) || a.c.localeCompare(b.c));
    // Nothing left to choose once the fields hold the only match.
    const done = hits.length === 1 && sameText(hits[0].c, clean(common)) && sameText(hits[0].n, clean(latin));
    matches.replaceChildren(...(done ? [] : hits.slice(0, 5)).map(x => h('button', { type: 'button',
      onpointerdown: e => e.preventDefault(),   // the keyboard stays open
      onclick: () => {
        common.value = x.c; latin.value = sameText(x.n, x.c) ? '' : x.n; auto = true;
        matches.replaceChildren(); msg.className = 'note'; msg.textContent = '';
      } }, x.c, sameText(x.n, x.c) ? null : h('small', { class: 'latin' }, x.n))));
  };
  common.addEventListener('input', () => { suggest(); offer(); });
  if (groupSel) groupSel.addEventListener('change', () => { suggest(); offer(); });
  latin.addEventListener('input', () => { auto = !latin.value.trim(); msg.textContent = ''; });
  const fail = (text, el) => { msg.className = 'note err'; msg.textContent = text; el.focus(); };
  const submit = ev => {
    ev.preventDefault();
    const c = clean(common), l = clean(latin);
    if (!group()) return fail('Select a group.', groupSel);
    if (!c && !l) return fail('Enter a common name or a Latin name.', common);
    const err = onSave(group(), c, sameText(c, l) ? '' : l);
    if (err) fail(err, l ? latin : common); else ov.remove();
  };
  // At the top of the screen and compact, so that the button stays above the phone's keyboard.
  const ov = h('div', { class: 'overlay top' },
    h('form', { class: 'dialog species', onsubmit: submit },
      h('div', { class: 'dlghead' }, h('h2', {}, groupSel ? title : `${title} · ${tx}`), groupSel,
        h('button', { class: 'link', type: 'button', onclick: () => ov.remove() }, 'Cancel')),
      h('label', {}, 'Common name', common),
      matches,
      h('label', {}, 'Latin name (optional)', latin),
      msg,
      h('button', { class: 'primary', type: 'submit' }, button),
      note ? h('p', { class: 'note' }, note) : null));
  document.body.append(ov);
  if (common.value) { suggest(); offer(); }
  (!group() ? groupSel : l0 && !c0 ? latin : common).focus();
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
  else { if (rec && rec.mr) stopRec(); stopPlay(); gpsPause(); if (gps.fix) { s.lastFix = gps.fix; save(); } }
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
function newEvent(s, it, tx) {
  s.seq = (s.seq || s.events.length) + 1;   // k: number of the sighting within its session, never reused
  const e = { k: s.seq, t: new Date().toISOString(), sp: it.n, c: it.c || (knownSpecies(tx, it.n) || {}).c || '', tx,
    src: speciesSource(tx, it.n, s.listType || 'quick') };   // saved now: the location chosen at export may be another one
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

// ---------- voice notes (one optional clip per sighting) ----------
// The clip is a Blob in IndexedDB under obsId; the event only keeps e.note = {d: seconds, x: file extension, b: bytes}.
const NOTE_LENGTHS = [15, 30, 60];
const noteSec = () => NOTE_LENGTHS.includes(db.noteSec) ? db.noteSec : 30;
const canRecord = () => !!(window.MediaRecorder && window.indexedDB && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
const obsId = (s, e) => e.k ? `${s.id}_${String(e.k).padStart(3, '0')}` : '';
const noteEvents = s => s.events.filter(e => e.note);
const fmtSec = n => `${pad(Math.floor(n / 60))}:${pad(Math.floor(n % 60))}`;
const fmtSize = b => b < 1e6 ? `${Math.max(1, Math.round(b / 1000))} KB` : `${(b / 1e6).toFixed(1)} MB`;
function noteFile(e) {
  const sp = e.sp.normalize('NFKD').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'species';
  return `${String(e.k).padStart(3, '0')}_${sp}_${localStamp(e.t).slice(11).replace(/:/g, '')}.${e.note.x}`;
}

let clipDb = null;
function clipStore(mode, fn) {   // runs fn(store) in one transaction; resolves with the request's result once it is committed
  clipDb = clipDb || new Promise((ok, no) => {
    const r = indexedDB.open('isawit-audio', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('clips');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { clipDb = null; no(r.error); };
  });
  return clipDb.then(d => new Promise((ok, no) => {
    const t = d.transaction('clips', mode), r = fn(t.objectStore('clips'));
    t.oncomplete = () => ok(r && r.result);
    t.onabort = t.onerror = () => no(t.error);
  }));
}
const getClip = id => clipStore('readonly', st => st.get(id)).catch(() => null);
const deleteClips = ids => ids.length ? clipStore('readwrite', st => { ids.forEach(id => st.delete(id)); }).catch(() => {}) : null;

let noteEv = null;             // sighting shown in the note bar (the latest tap)
let groupedEv = null;          // sighting whose group size was already set (the × button then hides)
const FULL_SHOWN = 30;          // most Full-list matches shown under a Quick search
const BAR_MS = 120000;         // the bar (voice note, ×N) goes this long after the tap
let rec = null;                // recording in progress
let saving = null;             // promise while a stopped recording is being written
let refreshBar = () => {};     // set by renderSession

async function startRec(s, e) {
  stopPlay();
  const r = rec = { e, max: noteSec(), t0: 0, cancelled: false, discard: false, mr: null };
  refreshBar();
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } });
    if (r.cancelled || document.visibilityState === 'hidden') {   // the user moved on while the permission was being asked
      stream.getTracks().forEach(t => t.stop());
      if (rec === r) rec = null;
      return refreshBar();
    }
    const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find(t => MediaRecorder.isTypeSupported(t));
    const mr = r.mr = new MediaRecorder(stream, Object.assign({ audioBitsPerSecond: 64000 }, type ? { mimeType: type } : {}));
    const chunks = [];
    let timer = null;
    mr.ondataavailable = ev => { if (ev.data && ev.data.size) chunks.push(ev.data); };
    mr.onstart = () => {
      r.t0 = Date.now();
      timer = setTimeout(() => { if (rec === r) stopRec(); }, r.max * 1000);
      try { navigator.vibrate && navigator.vibrate(40); } catch (err) {}
      refreshBar();
    };
    const finished = new Promise(done => {
      mr.onstop = async () => {            // also fires by itself if the system takes the microphone (phone call)
        clearTimeout(timer);
        stream.getTracks().forEach(t => t.stop());
        if (rec === r) { rec = null; saving = finished; }
        const secs = r.t0 ? Math.min(r.max, ((r.t1 || Date.now()) - r.t0) / 1000) : 0;
        if (!r.discard && chunks.length && secs >= 0.5) {
          const mime = (mr.mimeType || type || 'audio/webm').split(';')[0];
          const blob = new Blob(chunks, { type: mime });
          try {
            await clipStore('readwrite', st => st.put(blob, obsId(s, e)));
            e.note = { d: Math.max(1, Math.round(secs)), x: mime === 'audio/mp4' ? 'm4a' : mime.split('/')[1], b: blob.size };
            save();
          } catch (err) { notify('The sighting is counted, but its voice note could not be saved (storage full or blocked).'); }
        }
        if (saving === finished) saving = null;
        done(); refreshBar();
      };
    });
    r.finished = finished;
    mr.start();
  } catch (err) {
    if (stream) stream.getTracks().forEach(t => t.stop());
    if (rec === r) rec = null;
    refreshBar();
    if (!r.cancelled) notify(err && err.name === 'NotAllowedError'
      ? 'The microphone is blocked. Sightings are still counted. To record voice notes, allow the microphone in your browser settings.'
      : 'Could not start the microphone. Sightings are still counted.');
  }
}
function stopRec() {
  const r = rec;
  if (!r) return;
  rec = null; r.cancelled = true; r.t1 = Date.now();
  if (r.mr && r.mr.state !== 'inactive') { saving = r.finished; r.mr.stop(); }
  refreshBar();
}
// Wait for a note that is still being written (never block the app for more than 3 s).
const noteSaved = () => Promise.race([saving, new Promise(ok => setTimeout(ok, 3000))]);

let playing = null;            // {id, audio, url, done}
function stopPlay() {
  const p = playing;
  if (!p) return;
  playing = null; p.audio.pause(); URL.revokeObjectURL(p.url); p.done();
}
async function togglePlay(id, done) {
  if (playing && playing.id === id) return stopPlay();
  stopPlay();
  const blob = await getClip(id);
  if (!blob) return notify('This voice note could not be read.');
  stopPlay();
  const url = URL.createObjectURL(blob), audio = new Audio(url);
  playing = { id, audio, url, done };
  audio.onended = () => { if (playing && playing.audio === audio) stopPlay(); };
  done();
  audio.play().catch(() => { if (playing && playing.audio === audio) { stopPlay(); notify('This voice note could not be played.'); } });
}

// Doing anything else in the app ends (and saves) a recording; only scrolling does not.
for (const type of ['click', 'input']) document.addEventListener(type, ev => {
  if (ev.target.closest && ev.target.closest('.notebar')) return;
  if (type === 'click' && !(ev.target.closest && ev.target.closest('button,input,label'))) return;
  stopRec();
  if (!ev.target.closest('.play')) stopPlay();
}, true);

function icon(name) {
  const paths = {
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
    export: '<path d="M12 15V3M8 7l4-4 4 4M5 12v8h14v-8"/>',
    import: '<path d="M12 3v12M8 11l4 4 4-4M5 12v8h14v-8"/>',
  };
  const el = h('span', { class: 'ico', 'aria-hidden': 'true' });
  el.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`;
  return el;
}

function openNotes(s) {
  const body = h('div', {});
  const close = () => { stopPlay(); ov.remove(); render(); };
  const draw = () => {
    const list = noteEvents(s);
    if (!list.length) return close();
    body.replaceChildren(...list.map(e => {
      const id = obsId(s, e), on = playing && playing.id === id;
      const it = eventSpecies(e), label = labelOf(it, s.nameMode);
      return h('div', { class: 'row' },
        h('div', {}, nameEl('b', it, s.nameMode), h('small', {}, `${localStamp(e.t).slice(11, 16)} · ${fmtSec(e.note.d)}`)),
        h('div', { class: 'acts' },
          h('button', { class: 'play', 'aria-label': `${on ? 'Stop' : 'Play'} note for ${label}`, onclick: () => togglePlay(id, draw) }, on ? '■' : '▶'),
          h('button', { class: 'del', onclick: async () => {
            if (!await ask(`Delete this voice note for ${label}? The sighting stays.`, 'Delete', true)) return;
            delete e.note; save(); await deleteClips([id]); draw();
          } }, 'Delete')));
    }));
  };
  const ov = h('div', { class: 'overlay' }, h('div', { class: 'dialog' },
    h('div', { class: 'dlghead' }, h('h2', {}, `Notes · ${s.spot}`), h('button', { class: 'link', onclick: close }, 'Close')), body));
  document.body.append(ov);
  draw();
}

// ---------- download to the phone (CSV, or a ZIP when the session has voice notes) ----------
const CRC = Array.from({ length: 256 }, (_, n) => { for (let i = 0; i < 8; i++) n = n & 1 ? (n >>> 1) ^ 0xEDB88320 : n >>> 1; return n >>> 0; });
function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (const x of bytes) c = CRC[(c ^ x) & 255] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
// Minimal ZIP writer without compression (audio is already compressed). files: [{name, blob, date}]
async function zipBlob(files) {
  const parts = [], central = [];
  let offset = 0, centralSize = 0;
  const le = (...f) => {   // [size in bytes, value] pairs, little endian
    const out = new Uint8Array(f.reduce((n, [size]) => n + size, 0));
    let i = 0;
    for (const [size, v] of f) for (let b = 0; b < size; b++) out[i++] = Math.floor(v / 2 ** (8 * b)) & 255;
    return out;
  };
  for (const { name, blob, date } of files) {
    const nm = new TextEncoder().encode(name);
    const crc = crc32(new Uint8Array(await blob.arrayBuffer()));
    const time = date.getHours() * 2048 + date.getMinutes() * 32 + (date.getSeconds() >> 1);
    const day = (date.getFullYear() - 1980) * 512 + (date.getMonth() + 1) * 32 + date.getDate();
    const common = [[2, 20], [2, 0x0800], [2, 0], [2, time], [2, day], [4, crc], [4, blob.size], [4, blob.size], [2, nm.length], [2, 0]];
    const local = le([4, 0x04034b50], ...common);
    const entry = le([4, 0x02014b50], [2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]);
    parts.push(local, nm, blob);
    central.push(entry, nm);
    offset += local.length + nm.length + blob.size;
    centralSize += entry.length + nm.length;
  }
  const end = le([4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, centralSize], [4, offset], [2, 0]);
  return new Blob([...parts, ...central, end], { type: 'application/zip' });
}
// ---------- export: one card for a single session and for "Export all" ----------
// kind: 'csv', 'map' (KML; none without positions) or 'all' (CSV, map and voice notes in audio/).
async function sessionFiles(s, kind) {
  const base = sessionFile(s), files = [], date = new Date();
  let missing = 0;
  if (kind !== 'map') files.push({ name: `${base}.csv`, blob: new Blob([buildCsv([s])], { type: 'text/csv' }), date });
  const kml = kind === 'csv' ? '' : kmlText(s);
  if (kml) files.push({ name: `${base}.kml`, blob: new Blob([kml], { type: KML_MIME }), date });
  if (kind === 'all') for (const e of noteEvents(s)) {
    const blob = await getClip(obsId(s, e));
    if (blob) files.push({ name: 'audio/' + noteFile(e), blob, date: new Date(e.t) }); else missing++;
  }
  return { files, missing };
}
// The one file to save or share. A single session: the CSV or KML as it is, 'all' as a ZIP.
// All sessions (s = null): always a ZIP; with 'all' each session gets a folder, so voice file names cannot clash.
async function exportFile(s, done, kind) {
  const files = [];
  let missing = 0;
  for (const x of s ? [s] : done) {
    const r = await sessionFiles(x, kind);
    missing += r.missing;
    files.push(...(!s && kind === 'all' ? r.files.map(f => ({ ...f, name: `${sessionFile(x)}/${f.name}` })) : r.files));
  }
  if (s && kind !== 'all') return { file: new File([files[0].blob], files[0].name, { type: files[0].blob.type }), missing };
  const name = s ? `${sessionFile(s)}.zip` : stampName('isawit_all', 'zip');
  return { file: new File([await zipBlob(files)], name, { type: 'application/zip' }), missing };
}
// Browsers built on Chrome refuse to share KML and ZIP files, and canShare() alone does not tell. iPhone Chrome ("CriOS") is not one of them.
const canSend = (name, type) => !!(navigator.canShare && navigator.canShare({ files: [new File(['x'], name, { type })] }))
  && (name.endsWith('.csv') || !/Chrome\//.test(navigator.userAgent));

function openExport(s) {   // s = a finished session, or null for all of them (no Share there)
  if (document.querySelector('.ask')) return;
  const done = db.sessions.filter(x => x.end), list = s ? [s] : done;
  const hasMap = list.some(x => kmlText(x));
  const notes = list.flatMap(noteEvents);
  const size = fmtSize(list.reduce((n, x) => n + new Blob([buildCsv([x]), kmlText(x)]).size, 0) + notes.reduce((n, e) => n + e.note.b, 0));
  const inside = ['CSV', hasMap ? 'map' : '', notes.length ? 'voice notes' : ''].filter(Boolean).join(', ');
  const types = { csv: ['x.csv', 'text/csv'], map: ['x.kml', KML_MIME], all: ['x.zip', 'application/zip'] };
  const born = Date.now();
  let kind = 'csv', ready = null, turn = 0, busy = false, closed = false;

  const close = () => { closed = true; ov.remove(); };
  const failed = () => { close(); notify('Could not create the download. Please try again.'); };
  const finish = missing => {
    close();
    if (missing) notify(`${missing} voice note${missing === 1 ? '' : 's'} could not be read and ${missing === 1 ? 'is' : 'are'} not in the export.`);
  };
  const update = () => {
    saveBtn.disabled = busy;   // not while the file is being made: that made the button flicker (doExport makes it if needed)
    saveBtn.textContent = busy ? 'Preparing…' : 'Export';
    if (shareBtn) shareBtn.disabled = busy || !canSend(...types[kind]);   // a tap before the file is ready does nothing
  };
  // One session: the file is made as soon as it is chosen, because a phone only shares straight after a tap.
  const prepare = async () => {
    const mine = ++turn;
    ready = null; update();
    try { const r = await exportFile(s, done, kind); if (mine === turn) ready = r; }
    catch (e) { if (mine === turn && !closed) failed(); return; }
    update();
  };
  const doExport = async () => {
    if (busy || Date.now() - born < 350) return;   // the second tap of a double tap must not export
    busy = true; update();
    let r;
    try { r = ready || await exportFile(s, done, kind); }
    catch (e) { if (!closed) failed(); return; }
    if (closed) return;   // cancelled while a large ZIP was being made
    saveFile(r.file, r.file.name);
    finish(r.missing);
  };
  const share = async () => {
    if (!ready || Date.now() - born < 350) return;
    const { file, missing } = ready;
    try { await navigator.share({ files: [file], title: file.name }); }
    catch (e) {
      if (e && e.name === 'AbortError') return;   // share sheet closed: the card stays
      saveFile(file, file.name);
      close();
      return notify('Sharing did not work, so the file was saved on this device instead.');
    }
    finish(missing);
  };

  const option = (value, title, text, off) => h('label', { class: off ? 'opt off' : 'opt' },
    h('input', { type: 'radio', name: 'exportkind', checked: value === kind, disabled: off, onchange: () => { kind = value; if (s) prepare(); } }),
    h('span', {}, h('b', {}, title), h('small', {}, text)));
  const saveBtn = h('button', { class: 'primary', type: 'button', onclick: doExport }, 'Export');
  const shareBtn = s ? h('button', { class: 'primary', type: 'button', onclick: share }, 'Share') : null;
  const title = s ? `Export: ${s.spot}` : `Export all ${done.length} session${done.length === 1 ? '' : 's'}`;
  const box = h('div', { class: 'dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': title, tabindex: '-1' },
    h('p', {}, h('b', {}, title), s ? null : '\nSaved as one ZIP file.'),
    option('csv', 'CSV', s ? 'Table of sightings' : 'A table per session'),
    option('map', 'Map file', !hasMap ? 'No positions recorded' : s ? 'Open in Organic Maps (free, offline) or Google Earth' : 'A map per session, for Organic Maps or Google Earth', !hasMap),
    option('all', 'All', s ? `ZIP: ${inside} (${size})` : `A folder per session: ${inside} (${size})`),
    h('div', { class: 'exportbtns' }, saveBtn, shareBtn, h('button', { class: 'link', type: 'button', onclick: close }, 'Cancel')));
  const ov = h('div', { class: 'overlay ask' }, box);
  ov.dataset.text = title;
  document.body.append(ov);
  box.focus();
  if (s) prepare();
}

// ---------- how to use: three cards ----------
// **bold** and _italic_ marks; the same text is shown in the cards and saved by "Download all steps".
const GUIDE = [
  { title: 'Get started in 3 steps', blocks: [
    { ol: ['Enter the **observer** name.',
      'Pick or add a **spot** (a place name), then pick a **species list**.',
      'Tap **Start session** and wait for a GPS fix (for example **GPS ±6 m**).'] },
    { p: '**Logging tip:** Tap a species name to log sightings. Press the **microphone** to leave a voice note, or **×N** to add several individuals at once (both for 2 minutes after a tap). Tap **−** to undo a count, or press and hold **−** to remove several. Tap **End** when you are done.' },
    { h: 'Install the app' },
    { ul: ['Android: tap **Install app**. iPhone: Share, then **Add to Home Screen**.',
      'Once installed, the app works offline.'] }] },
  { title: 'Species lists', blocks: [
    { ul: ['**Regions** are downloadable species lists. Each has a **Quick** list (shorter, where offered) and a **Full** list. **Import** and **Export** manage the species you add to a region.',
      '**My list** is your own list, for animals you cannot name yet, for example "red monkey 1". **Download template** helps with batch import.',
      '**Download PDF** has a tip for managing several of your own lists.'] },
    { h: 'Add and change' },
    { ul: ['**+ Add species** during a session. **Search**, **Observed** and tabs help you find species.',
      '**Edit list** (floating button): **+ Add species**, **Hide**, **Delete**, **Rename** and **Common names / Latin names**. Delete and Rename only for species you added.'] }] },
  { title: 'Logging and storing', blocks: [
    { ul: ['**Voice notes:** for each sighting (tap), press the microphone to record a voice note linked to it, then press **■** to save.',
      '**GPS logging:** each sighting (tap) gets the phone\'s location and accuracy. **Tip:** lock the phone between sightings to save battery.',
      '**Export:** once a session ends, tap **Export** beside it on the start screen. Choose **CSV** (the data), **Map file** (opens in **Organic Maps**) or **All** (ZIP, with voice notes), then **Export** or **Share**.',
      '**Export all** saves every session in one ZIP file.',
      '**Export regularly.** Clearing browser data erases everything.'] }] }];

function markText(str) {   // **bold** and _italic_ to elements
  return str.split(/(\*\*.+?\*\*|_.+?_)/).map(t =>
    t.startsWith('**') ? h('b', {}, t.slice(2, -2)) : /^_.+_$/.test(t) ? h('i', {}, t.slice(1, -1)) : t);
}
// "Using iSawIt? Tell us": the last card. Opens the user's own mail app with a prepared message; the app itself sends nothing.
// The address is put together here so that simple spam crawlers do not find it in the source.
function tellNodes() {
  const mailTo = ['hello', 'isawit.app'].join('@');
  const choices = ['I am using iSawIt regularly.', 'I can share data for science.', 'I want a custom version.'];
  const boxes = choices.map(value => h('input', { type: 'checkbox', value, onchange: () => { send.disabled = !boxes.some(x => x.checked); } }));
  const send = h('button', { class: 'primary', disabled: true, onclick: () => {
    const body = ['Hello,', ...boxes.filter(x => x.checked).map(x => '- ' + x.value), '', 'Anything to add:', ''].join('\r\n');
    location.href = `mailto:${mailTo}?subject=iSawIt&body=${encodeURIComponent(body)}`;
  } }, 'Send email');
  return [...boxes.map(box => h('label', { class: 'chk' }, box, box.value.replace(' iSawIt', ' it'))),
    h('p', {}, 'This opens your mail app with a message ready. Nothing is sent until you press Send there.'), send];
}

async function downloadGuide() {
  try {
    const r = await fetch('isawit-how-to-use.pdf');
    if (!r.ok) throw new Error(r.status);
    saveFile(await r.blob(), 'isawit-how-to-use.pdf');
  } catch (e) { notify('The PDF could not be loaded. Open the app once with internet and try again.'); }
}
function openAbout() {
  if (document.querySelector('.aboutbox')) return;
  const close = () => ov.remove();
  const mail = ['hello', 'isawit.app'].join('@');
  const a = (href, text, ext) => h('a', ext ? { href, target: '_blank', rel: 'noopener' } : { href }, text);
  const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) close(); } },
    h('div', { class: 'dialog aboutbox', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'About iSawIt' },
      h('div', { class: 'dlghead' }, h('h2', {}, 'About iSawIt'), h('button', { class: 'link', onclick: close }, 'Close')),
      h('p', {}, 'Made for recording wildlife sightings in the field. Saves species name, GPS, timestamp and an optional voice note. Works fully offline after the first open.'),
      h('p', {}, 'Made by Dr. Hemal Naik (', a('https://www.hemalnaik.com', 'www.hemalnaik.com', true), '). Test version: check your data and export it after every session.'),
      h('p', {}, 'Free for noncommercial use, including research, education, conservation and personal use. Commercial use needs a licence.'),
      h('p', {}, 'Feature requests and problems: ', a('mailto:' + mail, mail)),
      h('p', { class: 'small' }, 'Licence terms: ', a('License.txt', 'PolyForm Noncommercial 1.0.0', true))));
  document.body.append(ov);
}
// Shown on the start screen until agreed to, once per LICENCE number. Raise it only if the terms change.
// No Close, and tapping outside does nothing. The answer stays on the phone.
const LICENCE = 1;
function showLicence() {
  if (db.licenceOk === LICENCE || document.querySelector('.licencebox')) return;
  const mail = ['hello', 'isawit.app'].join('@');
  const agree = () => { db.licenceOk = LICENCE; save(); ov.remove(); showSetup(); };
  const box = h('div', { class: 'dialog aboutbox licencebox', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Free for noncommercial use', tabindex: '-1' },
    h('h2', {}, 'Free for noncommercial use'),
    h('p', {}, 'Including research, education, conservation and personal use. Commercial use needs a licence: ', h('a', { href: 'mailto:' + mail }, mail)),
    h('p', {}, 'iSawIt comes without warranty. Export your data regularly.'),
    h('p', {}, h('a', { href: 'License.txt', target: '_blank', rel: 'noopener' }, 'Read the full licence')),
    h('button', { class: 'primary', onclick: agree }, 'I agree'));
  const ov = h('div', { class: 'overlay' }, box);
  document.body.append(ov);
  box.focus();
}
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);   // iPadOS calls itself a Mac
const isInstalled = () => !!navigator.standalone || matchMedia('(display-mode: standalone)').matches;
// First-run setup, only for someone without sessions: install or skip (phones), then name, spot and species list.
// Everything it asks for can be changed on the start screen.
function showSetup() {
  if (db.tourDone || document.querySelector('.tourbox')) return;
  if (db.sessions.length) { db.tourDone = true; save(); return; }
  // Android can only offer the button if the browser has said that installing is possible.
  const offerInstall = !isInstalled() && (isIos() || (/android/i.test(navigator.userAgent) && !!installPrompt));
  const steps = [...(offerInstall ? ['install'] : []), 'name', 'spot', 'list'];
  let at = 0, born = 0, mine = db.lastListType === 'custom';
  const ov = h('div', {});
  const finish = () => { db.tourDone = true; save(); ov.remove(); render(); };
  const go = n => { at = n; draw(); };
  const tapped = fn => () => { if (Date.now() - born >= 350) fn(); };   // the second tap of a double tap must not act on the next step
  function draw() {
    born = Date.now();
    const step = steps[at], num = at - (offerInstall ? 1 : 0) + 1;
    let title, body, next = 'Next', keep = () => {}, field = null;
    if (step === 'install') {
      title = 'Install iSawIt';
      body = isIos()
        ? [h('p', {}, 'Tap ', h('b', {}, 'Share'), ', then ', h('b', {}, 'Add to Home Screen'), '. Then open iSawIt from the new icon.'),
           h('p', { class: 'note' }, 'Do this before you start recording: the installed app keeps its own data, separate from Safari.')]
        : [h('p', {}, 'Put iSawIt on your home screen and open it like any other app.')];
      next = isIos() ? '' : 'Install app';
      keep = async () => {
        if (!installPrompt) return go(at + 1);
        installPrompt.prompt();
        const choice = await installPrompt.userChoice;
        installPrompt = null;
        if (choice && choice.outcome === 'accepted') go(at + 1); else draw();
      };
    } else if (step === 'name') {
      title = 'Observer: enter your name';
      field = h('input', { type: 'text', 'aria-label': title, placeholder: 'Your name', autocomplete: 'name', value: db.observer || '' });
      body = [field, h('p', { class: 'note' }, 'It is saved with your sightings, on this phone.')];
      keep = () => { db.observer = field.value.trim(); save(); go(at + 1); };
    } else if (step === 'spot') {
      title = 'Where is your observation today?';
      field = h('input', { type: 'text', 'aria-label': title, placeholder: 'Spot name, for example Pond', autocomplete: 'off', value: db.lastSpot || '' });
      body = [field, h('p', { class: 'note' }, 'A spot is your own name for a place. You can add more later.')];
      keep = () => {
        const name = field.value.trim();
        if (name) {
          if (!allSpots().some(x => x.toLowerCase() === name.toLowerCase())) db.spots.push(name);
          db.lastSpot = allSpots().find(x => x.toLowerCase() === name.toLowerCase());
          save();
        }
        go(at + 1);
      };
    } else {
      title = 'What do you want to log?';
      const radio = (value, label, note) => h('label', { class: 'opt' },
        h('input', { type: 'radio', name: 'tourlist', checked: mine === value, onchange: () => { mine = value; draw(); } }),
        h('span', {}, h('b', {}, label), h('small', {}, note)));
      body = [
        radio(false, 'Regional species pack', hasPlaceList() ? `On this phone: ${legacyLists() ? 'Built-in list' : packInfo().name}` : 'A list of species in the selected region. Internet required.'),
        mine || legacyLists() ? null : h('button', { type: 'button', class: 'placebtn', onclick: tapped(() => openPlaces(draw)) }, hasPlaceList() ? 'Manage regions' : 'Download a region'),
        radio(true, 'My list', 'Your customised list, added as you go or imported.')];
      next = 'Go to start screen';
      keep = () => {
        db.lastListType = mine ? 'custom' : db.lastListType === 'full' ? 'full' : 'quick';
        finish();
        // Everything is filled in: point at Start session, which is often below the edge of the screen.
        const start = root.querySelector('main > .primary');
        if (start && db.observer && db.lastSpot && (mine || hasPlaceList())) {
          start.scrollIntoView({ block: 'center' });
          start.classList.add('nudge');
        }
      };
    }
    ov.className = field ? 'overlay top' : 'overlay';
    const box = h('form', { class: 'dialog aboutbox tourbox', role: 'dialog', 'aria-modal': 'true', 'aria-label': title, tabindex: '-1',
        onsubmit: e => { e.preventDefault(); tapped(keep)(); } },
      step === 'install' ? null : h('small', {}, `${num} of 3`),
      h('h2', {}, title), ...body.filter(Boolean),
      next ? h('button', { class: 'primary', type: 'submit' }, next) : null,
      h('div', { class: 'tournav' },
        at ? h('button', { class: 'link', type: 'button', onclick: tapped(() => go(at - 1)) }, '‹ Back') : h('span', {}),
        h('button', { class: 'link', type: 'button', onclick: tapped(step === 'install' ? () => go(at + 1) : finish) }, step === 'install' ? 'Skip' : 'Skip setup')));
    ov.replaceChildren(box);
    (field || box).focus();
  }
  document.body.append(ov);
  draw();
}
function openPrivacy() {
  if (document.querySelector('.privacybox')) return;
  const close = () => ov.remove();
  const b = t => h('b', {}, t), p = (...x) => h('p', {}, ...x);
  const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) close(); } },
    h('div', { class: 'dialog aboutbox privacybox', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Privacy & data' },
      h('div', { class: 'dlghead' }, h('h2', {}, 'Privacy & data'), h('button', { class: 'link', onclick: close }, 'Close')),
        p(b('Everything is saved on your phone, not on a website. '), 'iSawIt opens from a web address, but it runs on your phone (or computer). Your name, spots, species, times, positions and voice notes are saved only there. The app does not upload them, and we cannot see them.'),
        p(b('Location and microphone '), 'are used only by the app on your phone. Your position is saved with your sightings, on the phone, and only during a session. The microphone is on only while you record a voice note. Counting works without either.'),
        p(b('No tracking. '), 'There is no account, no advertising and no counting of visitors. We do not store your IP address. The company that hosts the app files can see it when your phone loads or updates the app, as with any website. It does not get your sightings.'),
        p(b('Sharing is your choice. '), 'Exported files can contain your name, exact locations and voices, so check them first. Ask people before recording them, and take care with the locations of sensitive species.'),
        p(b('Contributing data is voluntary. '), 'Contact us first, and we will explain how it would be used.'),
        p(b('If you email us, '), 'we receive your email address and what you write. We use them only to reply or to send what you asked for.'),
        p(b('Deleting: '), 'delete sessions in the app, or clear the site data in your browser to remove everything. Files you already exported are not affected.'),
        p(b('Please note: '), 'the data on your phone is not encrypted by the app. This test version comes without any guarantee.')));
  document.body.append(ov);
}
function openTell() {
  if (document.querySelector('.tellbox')) return;
  const close = () => ov.remove();
  const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) close(); } },
    h('div', { class: 'dialog tellbox', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Using iSawIt? Contact us' },
      h('div', { class: 'dlghead' }, h('h2', {}, 'Using iSawIt? Contact us'), h('button', { class: 'link', onclick: close }, 'Close')),
      ...tellNodes()));
  document.body.append(ov);
}
function openGuide() {
  if (document.querySelector('.guidebox')) return;
  let at = 0, x0 = null;
  const body = h('div', { class: 'cardbody' });
  const dots = h('span', { class: 'dots' });
  const back = h('button', { class: 'link', onclick: () => go(at - 1) }, '‹ Back');
  const next = h('button', { class: 'link', onclick: () => go(at + 1) }, 'Next ›');
  const close = () => { ov.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = e => { if (e.key === 'Escape') close(); else if (e.key === 'ArrowRight') go(at + 1); else if (e.key === 'ArrowLeft') go(at - 1); };
  const go = n => {
    at = Math.max(0, Math.min(GUIDE.length - 1, n));
    const c = GUIDE[at];
    body.replaceChildren(h('h2', {}, c.title), ...c.blocks.flatMap(bl => [
      bl.h ? h('h3', {}, bl.h) : null,
      bl.p ? h('p', {}, ...markText(bl.p)) : null,
      bl.ol ? h('ol', {}, ...bl.ol.map(t => h('li', {}, ...markText(t)))) : null,
      bl.ul ? h('ul', {}, ...bl.ul.map(t => h('li', {}, ...markText(t)))) : null]).filter(Boolean));
    body.scrollTop = 0;
    dots.replaceChildren(...GUIDE.map((_, i) => h('span', { class: i === at ? 'dot on' : 'dot' })));
    back.style.visibility = at ? 'visible' : 'hidden';
    next.style.visibility = at < GUIDE.length - 1 ? 'visible' : 'hidden';
  };
  const box = h('div', { class: 'dialog guidebox', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'How to use iSawIt', tabindex: '-1',
      ontouchstart: e => { x0 = e.touches[0].clientX; },
      ontouchend: e => { if (x0 === null) return; const d = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(d) > 60) go(at + (d < 0 ? 1 : -1)); } },
    h('div', { class: 'dlghead' }, h('span', { class: 'count' }, 'How to use'),
      h('span', { class: 'headbtns' }, h('button', { class: 'link', onclick: downloadGuide }, 'Download PDF'), h('button', { class: 'link', onclick: close }, 'Close'))),
    body,
    h('div', { class: 'cardnav' }, back, dots, next));
  const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) close(); } }, box);
  document.body.append(ov);
  document.addEventListener('keydown', onKey);
  go(0);
  box.focus();
}

// ---------- place card: download, use, update and remove locations ----------
function openPlaces(onClose) {
  if (document.querySelector('.placesbox')) return;
  let index = null, status = 'Looking for regions…', busy = '';
  const body = h('div', { class: 'placelist' });
  const close = () => { ov.remove(); onClose && onClose(); };
  const fail = text => notify(text);
  const run = async (id, work, errText) => {
    if (busy) return;
    busy = id; draw();
    try { await work(); } catch (e) { busy = ''; draw(); return fail(errText); }
    busy = ''; draw();
  };
  const rows = () => {
    const have = db.packs.have, byId = new Map();
    for (const p of index || []) byId.set(p.id, { ...p });
    for (const [id, p] of Object.entries(have)) byId.set(id, { id, name: p.name, country: p.country, bytes: p.bytes, source: p.source, ...(byId.get(id) || {}) });
    const all = [...byId.values()];
    const countries = [...new Set(all.map(p => p.country || 'Other'))].sort((a, b) => a.localeCompare(b));
    return countries.map(c => ({ c, list: all.filter(p => (p.country || 'Other') === c).sort((a, b) => a.name.localeCompare(b.name)) }));
  };
  const rowFor = p => {
    const mine = db.packs.have[p.id], on = db.packs.active === p.id, here = busy === p.id;
    const newer = !!(mine && index && p.version > mine.version && p.file);
    const act = (label, fn, cls) => h('button', { class: cls || 'link', disabled: !!busy, onclick: fn }, here ? 'Please wait…' : label);
    const buttons = !mine
      ? [act('Download', () => run(p.id, async () => { await downloadPack(p); }, 'Could not download this region. Check your connection and try again.'), 'link dl')]
      : [on ? h('span', { class: 'inuse' }, '✓ In use') : act('Use', () => run(p.id, () => usePack(p.id), 'This region could not be opened. Download it again.')),
        newer ? act('Update', () => run(p.id, () => downloadPack(p, db.packs.active === p.id), 'Could not update this region. Check your connection and try again.')) : null,
        act('Remove', async () => {
          const mine = Object.values(db.added[p.id] || {}).reduce((n, l) => n + l.length, 0);
          const text = `Remove ${p.name} from this phone? Your sessions are not affected, and you can download it again later.`;
          // With additions there are two ways to remove: keep them (they come back with the location) or delete them too.
          const how = mine
            ? await dialogBox({ text: `${text}\n\nYou added ${mine} species to it. Keep them, or delete them too?`, ok: 'Remove, keep my additions', alt: 'Remove and delete my additions', cancel: true })
            : (await ask(text, 'Remove', true)) ? true : null;
          if (!how) return;
          run(p.id, async () => { await removePack(p.id); if (how === 'alt') dropAdditions(p.id); }, 'Could not remove this region.');
        }, 'link del')];
    return h('div', { class: 'row place' },
      h('div', {}, h('b', {}, p.name),
        h('small', {}, [mine ? 'On this phone' : 'Not on this phone', p.bytes ? fmtSize(p.bytes) : '', newer ? 'Update available' : '', p.source ? `Source: ${p.source}` : ''].filter(Boolean).join(' · '))),
      h('div', { class: 'acts' }, ...buttons.filter(Boolean)));
  };
  function draw() {
    const groups = rows();
    body.replaceChildren(...[
      status ? h('p', { class: 'note' }, status) : null,
      ...groups.flatMap(g => [h('h3', {}, g.c), ...g.list.map(rowFor)]),
      !groups.length && !status ? h('p', { class: 'note' }, 'No regions to show.') : null].filter(Boolean));
  }
  const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov && !busy) close(); } },
    h('div', { class: 'dialog placesbox', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Regions' },
      h('div', { class: 'dlghead' }, h('h2', {}, 'Regions'), h('button', { class: 'link', onclick: () => !busy && close() }, 'Close')),
      h('p', { class: 'note' }, 'A region gives you the Quick and Full lists for one area. It is saved on this phone and works offline. The species you add are kept for each region. My list is separate and never changes.'),
      body));
  document.body.append(ov);
  draw();
  fetchPackIndex().then(list => { index = list; status = ''; draw(); },
    () => { status = 'Cannot reach the list of regions. Showing what is on this phone.'; draw(); });
}

// ---------- views ----------
function render() {
  clearInterval(timerId);
  refreshBar = () => {};
  const s = activeSession();
  if (!s) db.active = null;
  s ? renderSession(s) : renderHome();
}

function renderHome() {
  noteEv = null;
  unlockScreen();
  gpsStop();
  const obs = h('input', { type: 'text', placeholder: 'Your name', autocomplete: 'name', value: db.observer || '' });
  const spotSel = h('select', {},
    h('option', { value: '' }, 'Select spot…'),
    allSpots().map(sp => h('option', { value: sp }, sp)));
  spotSel.value = allSpots().includes(db.lastSpot) ? db.lastSpot : '';

  const nameMode = db.lastNameMode === 'latin' ? 'latin' : 'common';
  const nameRadioCommon = h('input', { type: 'radio', name: 'namemode', value: 'common', checked: nameMode === 'common' });
  const nameRadioLatin = h('input', { type: 'radio', name: 'namemode', value: 'latin', checked: nameMode === 'latin' });
  const namePicker = h('div', { class: 'tools' },
    h('label', { class: 'chk' }, nameRadioCommon, 'Common names'),
    h('label', { class: 'chk' }, nameRadioLatin, 'Latin names'));

  const notePicker = h('div', { class: 'tools' }, NOTE_LENGTHS.map(n =>
    h('label', { class: 'chk' }, h('input', { type: 'radio', name: 'notesec', value: n, checked: n === noteSec(), onchange: () => { db.noteSec = n; save(); syncAdvanced(); } }), `${n} s`)));
  // Rarely changed choices. The current values stay visible while the section is closed.
  const advSummary = h('summary', {});
  const syncAdvanced = () => {
    advSummary.textContent = `Advanced settings · ${nameRadioCommon.checked ? 'Common' : 'Latin'} names${canRecord() ? ` · ${noteSec()}\u00a0s` : ''}`;
  };
  namePicker.addEventListener('change', () => { db.lastNameMode = nameRadioCommon.checked ? 'common' : 'latin'; save(); syncAdvanced(); });
  syncAdvanced();
  const advanced = h('details', { class: 'guide adv' }, advSummary,
    h('div', { class: 'field' }, h('span', { class: 'fieldlabel' }, 'Species names'), namePicker),
    canRecord() ? h('div', { class: 'field' }, h('span', { class: 'fieldlabel' }, 'Voice note length (maximum)'), notePicker) : null);

  // One card, two separate lists: the location list (Quick and Full, from a downloaded pack) and My list (the user's own, for anywhere).
  // Only the chosen side's controls are shown. A new user starts on Location, so that the download button is in view.
  const hasPlace = hasPlaceList();
  const mine = db.lastListType === 'custom';
  const packList = (mine ? db.lastPackList : db.lastListType) === 'full' ? 'full' : 'quick';
  const listRadioPlace = h('input', { type: 'radio', name: 'listside', value: 'place', checked: !mine });
  const listRadioCustom = h('input', { type: 'radio', name: 'listside', value: 'custom', checked: mine });
  const listRadioQuick = h('input', { type: 'radio', name: 'listtype', value: 'quick', checked: packList === 'quick' });
  const listRadioFull = h('input', { type: 'radio', name: 'listtype', value: 'full', checked: packList === 'full' });
  const redraw = () => { keep(); render(); };
  const placeBtn = legacyLists() ? null
    : h('button', { class: 'placebtn', onclick: () => openPlaces(redraw) }, hasPlace ? 'Manage regions' : 'Download a region');
  if (placeBtn && hasPlace) placeBtn.setAttribute('aria-label', 'Manage regions');
  const placePanel = h('div', { class: 'listpanel' }, hasPlace ? [
    h('b', {}, legacyLists() ? 'Built-in list' : packInfo().name),
    h('div', { class: 'placerow' },
      h('label', { class: 'chk' }, listRadioQuick, 'Quick list'),
      h('label', { class: 'chk' }, listRadioFull, 'Full list')),
    // Import and export cover only the species the user added to this location; its own list comes with the download.
    h('div', { class: 'locrow' }, placeBtn,
      h('div', { class: 'ends' },
        h('button', { class: 'link', onclick: () => openImportDialog(redraw, 'place') }, icon('import'), ' Import'),
        h('button', { class: 'link', onclick: exportPlaceList }, icon('export'), ' Export'))),
    h('small', {}, 'Import and export cover only the species you added to this region.')
  ] : [
    h('p', { class: 'note' }, 'Download the species list for your region. It works offline afterwards.'),
    placeBtn
  ]);
  const myPanel = h('div', { class: 'listpanel' },
    h('small', {}, 'Your own species, for anywhere. Build it as you go or import a file.'),
    h('div', { class: 'locrow' },
      h('div', { class: 'ends' },
        h('button', { class: 'link', onclick: () => openImportDialog(redraw) }, icon('import'), ' Import'),
        h('button', { class: 'link', onclick: exportMyList }, icon('export'), ' Export'))));
  const listPicker = h('div', { class: 'listbox' },
    h('div', { class: 'sides' },
      h('label', { class: 'chk' }, listRadioPlace, 'Region'),
      h('label', { class: 'chk' }, listRadioCustom, 'My list')),
    placePanel, myPanel);
  const syncLists = () => {
    placePanel.style.display = listRadioCustom.checked ? 'none' : '';
    myPanel.style.display = listRadioCustom.checked ? '' : 'none';
  };
  listPicker.addEventListener('change', syncLists);
  syncLists();
  const chosenList = () => listRadioCustom.checked ? 'custom' : (listRadioFull.checked ? 'full' : 'quick');

  // Keeps what is already filled in when the screen is drawn again.
  const keep = () => {
    db.observer = obs.value.trim();
    db.lastListType = chosenList();
    if (hasPlace) db.lastPackList = listRadioFull.checked ? 'full' : 'quick';
    db.lastSpot = spotSel.value;
    save();
  };
  const addSpot = async () => {
    const name = (await askText('New spot name', 'Add spot')).trim();
    if (!name) return;
    keep();
    if (!allSpots().some(x => x.toLowerCase() === name.toLowerCase())) db.spots.push(name);
    db.lastSpot = allSpots().find(x => x.toLowerCase() === name.toLowerCase());
    save(); render();
  };
  // Only spots the user added can be removed. Sessions store the spot name themselves, so they keep it.
  const removeSpot = async () => {
    const name = spotSel.value;
    if (!db.spots.includes(name) || !await ask(`Remove ${name} from your spots? Past sessions keep it.`, 'Remove', true)) return;
    keep();
    db.spots = db.spots.filter(x => x !== name);
    db.lastSpot = '';
    save(); render();
  };
  const removeSpotBtn = h('button', { class: 'link', onclick: removeSpot }, 'Remove spot');
  const syncSpot = () => { removeSpotBtn.style.display = db.spots.includes(spotSel.value) ? '' : 'none'; };
  spotSel.addEventListener('change', syncSpot);
  syncSpot();

  const start = () => {
    const observer = obs.value.trim();
    if (!observer) { obs.focus(); return notify('Enter an observer name.').then(() => obs.focus()); }
    if (!spotSel.value) return notify('Select a spot.');
    const chosenListType = chosenList();
    if (chosenListType !== 'custom' && !hasPlace) return notify('Download a region first, or choose My list.');
    const chosenNameMode = nameRadioCommon.checked ? 'common' : 'latin';
    const existingIds = new Set(db.sessions.map(x => x.id));
    const s = { id: sessionId(observer, existingIds), observer, spot: spotSel.value, listType: chosenListType, nameMode: chosenNameMode,
      lat: null, lng: null, start: new Date().toISOString(), end: null, events: [] };
    // Which location list the session used (id and name at the start, so it stays right if the location is removed later).
    if (chosenListType !== 'custom') s.pack = { id: packId(), name: legacyLists() ? 'STRI Panama (BCI)' : (packInfo() || {}).name || '' };
    db.sessions.push(s);
    db.active = s.id; db.observer = observer; db.lastSpot = spotSel.value; db.lastListType = chosenListType; db.lastNameMode = chosenNameMode;
    if (hasPlace) db.lastPackList = listRadioFull.checked ? 'full' : 'quick';
    save();
    try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) {}
    view.q = ''; view.seenOnly = false; view.edit = '';
    render();
  };

  const done = db.sessions.filter(s => s.end).slice().reverse();
  const history = done.length
    ? done.map(s => {
        const spp = countSpecies(s);
        const notes = noteEvents(s);
        return h('div', { class: 'row sess' },
          h('div', { class: 'sesshead' },
            h('b', {}, s.spot),
            h('small', {}, `${shortStamp(s.start)} · ${fmtDur(new Date(s.end) - new Date(s.start))} · ${s.observer}`),
            h('small', {}, [`${s.events.length} ${s.events.length === 1 ? 'individual' : 'individuals'}`, `${spp} species`, s.listType === 'custom' ? 'My list' : s.pack && s.pack.name].filter(Boolean).join(' · '))),
          // Top right corner, well away from Export, against mis-taps.
          h('button', { class: 'del', 'aria-label': `Delete session at ${s.spot}`, onclick: async () => {
            if (await ask(`Delete session at ${s.spot}${notes.length ? ' and its voice notes' : ''}? Export first if you want to keep it. Files already exported stay on your device.`, 'Delete session', true)) {
              deleteClips(notes.map(e => obsId(s, e)));
              db.sessions = db.sessions.filter(x => x.id !== s.id); save(); render();
            }
          } }, '✕'),
          h('div', { class: 'acts' },
            h('button', { onclick: () => openExport(s) }, icon('export'), ' Export'),
            notes.length ? h('button', { onclick: () => openNotes(s) }, 'Notes') : null,
            notes.length ? h('small', {}, `${notes.length} note${notes.length === 1 ? '' : 's'} · ${fmtSize(notes.reduce((n, e) => n + e.note.b, 0))}`) : null));
      })
    : h('p', { class: 'note' }, 'No finished sessions yet.');

  const deleteAll = async () => {
    const all = db.sessions.filter(s => s.end), n = all.length;
    const clips = all.flatMap(s => noteEvents(s).map(e => obsId(s, e)));
    const what = `${n === 1 ? 'the finished session' : `all ${n} finished sessions`}${clips.length ? ` and ${clips.length} voice note${clips.length === 1 ? '' : 's'}` : ''}`;
    if (!await ask(`Delete ${what}? Export first if you want to keep them. This cannot be undone.`, 'Delete all', true)) return;
    deleteClips(clips);
    db.sessions = db.sessions.filter(s => !s.end);
    save(); render();
  };

  // Install help, only in the browser, below Start session.
  // iPhone and iPad have no install window, so we show the steps.
  const ios = isIos(), installed = isInstalled();
  const install = async () => { installPrompt.prompt(); await installPrompt.userChoice; installPrompt = null; render(); };
  const installRow = installed ? null
    : installPrompt ? h('button', { class: 'primary install', onclick: install }, 'Install app')
      : ios ? h('div', { class: 'install iosinstall' },
        h('b', {}, 'Install app'),
        h('p', {}, 'Tap ', h('b', {}, 'Share'), ', then ', h('b', {}, 'Add to Home Screen'), '.'),
        h('p', { class: 'note' }, 'Install before you start recording. The installed app keeps its own data, separate from Safari. Already recorded something here? Export it first.'))
        : null;

  // Move to isawit.app: shown only at the old address.
  const moving = !moveClosed && location.hostname === 'hmnaik.github.io';
  const moveBanner = !moving ? null : h('div', { class: 'move', role: 'status' },
    h('div', {},
      h('b', {}, 'iSawIt has moved to '), h('a', { href: 'https://isawit.app', rel: 'noopener' }, 'isawit.app'), '.',
      ' Export your data here first; data saved at this address will not carry over.'),
    h('button', { 'aria-label': 'Close', onclick: e => { moveClosed = true; e.currentTarget.parentNode.remove(); } }, '✕'));

  const b = t => h('b', {}, t);
  root.replaceChildren(
    h('header', { class: 'home' }, h('img', { src: 'icon.svg', alt: '', width: 36, height: 36 }), h('h1', {}, cfg.title || 'iSawIt'),
      h('button', { class: 'helpbtn', onclick: openGuide }, 'How to use')),
    h('main', {},
      moveBanner,
      h('label', {}, 'Observer', obs),
      h('label', {}, 'Spot', spotSel),
      h('p', {}, h('button', { class: 'link', onclick: addSpot }, '+ Add spot'), ' ', removeSpotBtn),
      h('div', { class: 'field' }, h('span', { class: 'fieldlabel' }, 'Species list'), listPicker),
      advanced,
      h('button', { class: 'primary', onclick: start }, 'Start session'),
      installRow,
      // Folded like the sections below it, but open after ending a session, so that the export buttons are in view.
      h('details', { class: 'guide done', open: view.sessOpen, ontoggle: e => { view.sessOpen = e.target.open; } },
        h('summary', {}, `Finished sessions${done.length ? ` · ${done.length}` : ''}`),
        history,
        done.length ? h('div', { class: 'allrow' },
          h('button', { class: 'link', onclick: () => openExport(null) }, 'Export all'),
          h('button', { class: 'link del', onclick: deleteAll }, 'Delete all')) : null),
      h('div', { class: 'pills' },
        h('button', { onclick: openTell }, 'Contact us'),
        h('button', { onclick: openAbout }, 'About'),
        h('button', { onclick: openPrivacy }, 'Privacy')),
      h('p', { class: 'promise' }, b('🔒 Private: your data stays on this device unless you share it.'), h('br'), 'Export your data after each session.')));
  db.licenceOk === LICENCE ? showSetup() : showLicence();
}

function renderSession(s) {
  lockScreen();
  gpsStart(s);
  const data = speciesByTaxon(s.listType, s.nameMode);
  const mode = s.nameMode || 'latin';
  const taxa = Object.keys(data);
  if (!view.taxon || !taxa.includes(view.taxon)) view.taxon = taxa[0];

  const isSighting = (e, name, tx = view.taxon) => e.sp === name && (e.tx === tx || !sameText(e.sp, e.c));   // see speciesKey
  const countOf = name => s.events.filter(e => isSighting(e, name)).length;
  const cards = {};

  const stats = h('small', {});
  const clock = h('span', {});
  const gpsInfo = h('small', {});
  const updateGps = () => { gpsTick(); gpsInfo.textContent = gpsLabel(); };
  const updateStats = () => {
    stats.replaceChildren(`${s.events.length} ${s.events.length === 1 ? 'individual' : 'individuals'} · ${countSpecies(s)} species · `, clock);
    clock.textContent = fmtDur(Date.now() - new Date(s.start));
  };
  timerId = setInterval(() => { clock.textContent = fmtDur(Date.now() - new Date(s.start)); updateGps(); tickBar(); }, 1000);

  const updateCard = name => {
    const r = cards[name]; if (!r) return;
    const c = countOf(name);
    r.count.textContent = c || '';
    r.card.classList.toggle('hit', c > 0);
    r.minus.disabled = c === 0;
  };

  const record = async (it, tx, delta) => {
    const name = it.n;
    if (delta > 0) {
      noteEv = newEvent(s, it, tx);
      s.events.push(noteEv);
      try { navigator.vibrate && navigator.vibrate(15); } catch (e) {}
    } else {
      if (saving) await noteSaved();
      let i = s.events.length - 1;
      while (i >= 0 && !isSighting(s.events[i], name)) i--;
      if (i < 0) return;
      const e = s.events[i];
      if (e.note) {
        if (!await ask('Remove this sighting and its voice note?', 'Remove both', true)) return;
        deleteClips([obsId(s, e)]);
      }
      s.events.splice(i, 1);
      if (noteEv === e) noteEv = null;
    }
    save(); updateCard(name); updateStats(); refreshBar();
  };

  // Long press on − : remove several of the newest sightings of one species, in one confirmation.
  const removeSightings = async (it, want) => {
    if (saving) await noteSaved();
    const name = it.n;
    const idx = [];   // indexes, newest first
    for (let i = s.events.length - 1; i >= 0 && idx.length < want; i--) if (isSighting(s.events[i], name)) idx.push(i);
    if (!idx.length) return;
    const k = idx.length, withNote = idx.filter(i => s.events[i].note).length;
    const all = k === countOf(name) ? 'all ' : '';
    const audio = withNote ? `\n\n${withNote} voice note${withNote === 1 ? '' : 's'} will be deleted.` : '';
    if (!await ask(`Remove ${all}${k} ${k === 1 ? 'sighting' : 'sightings'} of ${labelOf(it, mode)}?${audio}`, 'Remove', true)) return;
    for (const i of idx) {
      const e = s.events[i];
      if (e.note) deleteClips([obsId(s, e)]);
      if (noteEv === e) noteEv = null;
    }
    for (const i of idx) s.events.splice(i, 1);   // newest first, so the other indexes stay valid
    save(); updateCard(name); updateStats(); refreshBar();
  };
  const removeAsk = async it => {
    const have = countOf(it.n);
    const v = (await askText('How many to remove?', 'Remove', {
      numeric: true,
      note: `Current count: ${have}. Newest entries are removed first.`,
      check: t => {
        const txt = t.trim(), n = Number(txt);
        if (/^\d+$/.test(txt) && n >= 1 && n <= have) return null;
        if (/^\d+$/.test(txt) && n > have) return { shown: txt, fix: String(have) };
        return { shown: txt || 'Blank', fix: '' };
      } })).trim();
    if (!v) return;
    await removeSightings(it, Number(v));
  };

  // Group size: the typed number is the whole group, and the tap just made counts as its first member.
  const addGroup = async e => {
    const v = (await askText('How many in this group?', 'Set group size', {
      numeric: true,
      note: 'The one you just counted is included.',
      check: t => {
        const txt = t.trim(), n = Number(txt);
        if (/^\d+$/.test(txt) && n >= 1 && n <= 999) return null;
        if (/^\d+$/.test(txt) && n > 999) return { shown: txt, fix: '999' };
        return { shown: txt || 'Blank', fix: '' };
      } })).trim();
    if (!v) return;
    const n = Number(v);
    // The others were seen with the first: they take its time and position, not those of typing the number.
    const waiting = gps.waiting.includes(e);   // no fresh fix yet: the copies get it together with the first
    for (let i = 1; i < n; i++) {
      s.seq = (s.seq || s.events.length) + 1;
      const copy = { ...e, k: s.seq };
      delete copy.note;                        // the voice note stays with the first
      s.events.push(copy);
      if (waiting) gps.waiting.push(copy);
    }
    groupedEv = e;
    save(); updateCard(e.sp); updateStats(); refreshBar();
  };

  // Hidden species are stored per list type: db.hidden[listType][taxon] = [latin names].
  const isCustom = s.listType === 'custom';
  const hiddenOf = tx => ((db.hidden[hkey(s.listType)] || {})[tx] || []);
  const isHidden = (tx, name) => hiddenOf(tx).some(x => x.toLowerCase() === name.toLowerCase());
  // Hidden species of the open group only: the counts and Restore all work on this group.
  const hiddenTotal = () => hiddenOf(view.taxon).length;
  const setHidden = (tx, name, hide) => {
    const store = (db.hidden[hkey(s.listType)] = db.hidden[hkey(s.listType)] || {});
    const rest = (store[tx] || []).filter(x => x.toLowerCase() !== name.toLowerCase());
    store[tx] = hide ? [...rest, name] : rest;
    if (!store[tx].length) delete store[tx];
  };
  const toggleHide = (tx, name) => {
    setHidden(tx, name, !isHidden(tx, name));
    save(); drawList(); updateEditUi();
  };
  // Only the user's own species can be deleted: the whole Custom list, or hand-added species in Quick/Full.
  const isOwn = (tx, name) => {
    const lower = name.toLowerCase();
    if (isCustom) return (db.myList[tx] || []).some(x => x.n.toLowerCase() === lower);
    return (added()[tx] || []).some(x => x.n.toLowerCase() === lower)
      && !['quick', 'full'].some(t => baseListFor(tx, t).map(norm).some(x => x.n.toLowerCase() === lower));
  };
  const anyOwn = tx => (data[tx] || []).some(it => isOwn(tx, it.n));
  const pickedAt = (tx, n) => view.picked.findIndex(p => p.tx === tx && p.n === n);
  const togglePick = (tx, n) => {
    const i = pickedAt(tx, n);
    if (i < 0) view.picked.push({ tx, n }); else view.picked.splice(i, 1);
    drawList(); updateEditUi();
  };
  const deletePicked = async () => {
    const n = view.picked.length;
    if (!n) return;
    const names = view.picked.map(p => labelOf(data[p.tx].find(x => x.n === p.n), mode));
    const what = n <= 5 ? names.join(', ') : `${names.slice(0, 4).join(', ')} and ${n - 4} more`;
    if (!await ask(`Delete ${n} species from ${isCustom ? 'My list' : 'the species you added to this region'}?\n\n${what}\n\nPast sessions keep their records.`, 'Delete', true)) return;
    for (const p of view.picked) deleteOwn(s.listType, p.tx, p.n);
    save(); setEdit('');
  };
  const deleteAllOwn = async () => {
    const tx = view.taxon;   // only the open tab: the other groups are never touched
    const own = (data[tx] || []).filter(it => isOwn(tx, it.n)).map(it => ({ tx, n: it.n }));
    if (!own.length) return;
    // As with a single Delete, a species with records in this session stays.
    const all = own.filter(p => !s.events.some(e => isSighting(e, p.n, p.tx))), kept = own.length - all.length;
    if (!all.length) return notify(`Nothing to delete: all your species in ${tx} have records in this session. Tap Cancel, then − to remove their records.`);
    if (!await ask(`Delete ${kept || all.length === 1 ? '' : 'all '}${all.length} species in ${tx} from ${isCustom ? 'My list' : 'the species you added to this region'}? ${kept ? `${kept} with records in this session will be kept. ` : ''}Built-in species are not affected. Past sessions keep their records. This cannot be undone.`, 'Delete all', true)) return;
    for (const p of all) deleteOwn(s.listType, p.tx, p.n);
    save(); setEdit('');
  };
  const renameSpecies = (tx, it) => openSpeciesForm({
    title: 'Rename species', button: 'Save', tx, common: it.c || '', latin: noLatin(it) ? '' : it.n,
    note: 'Also updates this session. Past sessions keep the old name.',
    onSave: (_, c, l) => {
      const n = l || c, all = isCustom ? db.myList[tx] : [...builtIn(tx), ...(added()[tx] || [])];
      if (all.some(x => x !== it && sameText(x.n, n))) return `"${n}" is already in this list.`;
      renameOwn(s.listType, tx, it, n, c);
      save(); render();
    } });
  const restoreAll = () => {
    if (!hiddenTotal()) return;
    delete db.hidden[hkey(s.listType)][view.taxon]; save(); drawList(); updateEditUi();
  };

  // Bar for the latest sighting: offers a voice note; nothing is recorded until the microphone button is pressed.
  const bar = h('div', { class: 'notebar' });
  const recTime = h('span', {});
  const tickBar = () => {
    if (rec && rec.t0) recTime.textContent = `● ${fmtSec((Date.now() - rec.t0) / 1000)} / ${fmtSec(rec.max)}`;
    if (noteEv && bar.style.display !== 'none' && !barAlive(noteEv)) refreshBar();
  };
  // Recording or playing keeps the bar until it is finished.
  const barAlive = e => Date.now() - new Date(e.t) < BAR_MS || !!(rec && rec.e === e) || !!(playing && playing.id === obsId(s, e));
  refreshBar = () => {
    const e = noteEv;
    const show = !!e && !view.edit && barAlive(e);
    bar.style.display = show ? '' : 'none';
    updateFab();
    if (!show) return;
    const id = obsId(s, e), on = rec && rec.e === e, play = playing && playing.id === id;
    const btn = (cls, aria, fn, kid) => h('button', { class: cls, 'aria-label': aria, onclick: fn }, kid);
    const drop = () => {
      if (on) { if (rec) rec.discard = true; return stopRec(); }
      stopPlay(); delete e.note; save(); deleteClips([id]); refreshBar();
    };
    recTime.textContent = on ? 'starting…' : '';
    tickBar();
    bar.classList.toggle('rec', !!(on && rec.t0));
    // The main button keeps its place in every state, so pressing the same spot twice starts and saves; ✕ is on the far side.
    bar.replaceChildren(...[
      on ? btn('', 'Discard voice note', drop, '✕') : e.note ? btn('', 'Delete voice note', drop, '✕') : null,
      h('div', {}, nameEl('b', eventSpecies(e), mode),
        h('small', {}, on ? recTime : e.note ? `✓ Voice note ${fmtSec(e.note.d)}` : `Time: ${localStamp(e.t).slice(11, 16)}`)),
      !on && groupedEv !== e ? btn('mult', 'Set group size', () => addGroup(e), '×N') : null,
      on ? btn('main stop', 'Stop and save voice note', stopRec, '■')
        : e.note ? btn('main play', play ? 'Stop playing' : 'Play voice note', () => togglePlay(id, () => refreshBar()), play ? '■' : '▶')
          : canRecord() ? btn('main mic', 'Record voice note', () => { if (!rec) startRec(s, e); }, icon('mic')) : null].filter(Boolean));
  };

  const list = h('div', { id: 'list' });
  const drawList = () => {
    for (const k of Object.keys(cards)) delete cards[k];
    if (isCustom && !taxa.length) {
      list.replaceChildren(
        h('p', { class: 'empty' }, 'My list is empty. Group tabs appear when you add species. You can also import a list on the start screen.'),
        h('button', { class: 'addnew', onclick: addSpecies }, '+ Add species to my list'));
      return;
    }
    const q = fold(view.q.trim());
    const items = (data[view.taxon] || []).filter(it =>
      (view.edit ? view.edit === 'hide' || isOwn(view.taxon, it.n) : !isHidden(view.taxon, it.n)) &&
      (!q || fold(labelOf(it, mode)).includes(q)) &&   // only the name on screen: a hit on a hidden name looks wrong
      (!view.seenOnly || countOf(it.n) > 0));
    const nodes = items.map(it => {
      if (view.edit) {
        const tx = view.taxon, hid = isHidden(tx, it.n), picked = pickedAt(tx, it.n) >= 0;
        // A species counted in this session can be renamed, but not hidden or deleted.
        const locked = countOf(it.n) > 0 && (view.edit === 'delete' || (view.edit === 'hide' && !hid));
        const [text, fn] = view.edit === 'hide' ? [hid ? 'Hidden' : 'Hide', () => toggleHide(tx, it.n)]
          : view.edit === 'delete' ? [picked ? '✓' : '', () => togglePick(tx, it.n)]
            : ['Rename', () => renameSpecies(tx, it)];
        return h('div', { class: 'sp edit' + (locked || (view.edit === 'hide' && hid) ? ' dim' : '') + (picked ? ' picked' : '') },
          h('button', { class: 'tap', disabled: locked, 'aria-pressed': view.edit === 'delete' ? String(picked) : null, onclick: fn },
            nameEl('span', it, mode), h('b', {}, locked ? 'Observed' : text)));
      }
      const count = h('b', {});
      // Tap undoes one; press and hold (about 0.6 s) asks how many to remove.
      let held = false, timer = 0;
      const cancelHold = () => clearTimeout(timer);
      const minus = h('button', { class: 'minus', 'aria-label': 'Undo one ' + labelOf(it, mode),
        onpointerdown: () => { held = false; cancelHold(); timer = setTimeout(() => { held = true; removeAsk(it); }, 600); },
        onpointerup: cancelHold, onpointerleave: cancelHold, onpointercancel: cancelHold,
        onclick: () => { if (held) { held = false; return; } record(it, view.taxon, -1); } }, '−');
      const card = h('div', { class: 'sp' },
        h('button', { class: 'tap', onclick: () => record(it, view.taxon, +1) }, nameEl('span', it, mode), count),
        minus);
      cards[it.n] = { card, count, minus };
      return card;
    });
    // While searching a Quick list, the other matches from the Full list follow the Quick ones. A tap counts it and gives it a card in Quick from then on (see saveSpecies).
    const tx = view.taxon;
    const more = !q || isCustom || s.listType === 'full' || view.edit || view.seenOnly ? []
      : baseListFor(tx, 'full').map(norm).filter(it => fold(labelOf(it, mode)).includes(q) && !(data[tx] || []).some(x => sameText(x.n, it.n)))
        .sort((a, b) => labelOf(a, mode).localeCompare(labelOf(b, mode)));
    if (more.length) {
      nodes.push(h('p', { class: 'empty' }, items.length ? 'More from the full list:' : 'Not in the Quick list. From the full list:'),
        ...more.slice(0, FULL_SHOWN).map(it => h('div', { class: 'sp' },
          h('button', { class: 'tap', onclick: () => saveSpecies(tx, it.c || '', it.n) }, nameEl('span', it, mode)))));
      if (more.length > FULL_SHOWN) nodes.push(h('p', { class: 'empty' }, `${more.length - FULL_SHOWN} more. Type more letters to narrow the search.`));
    }
    if (!nodes.length) {
      nodes.push(h('p', { class: 'empty' }, view.edit && !q && !view.seenOnly ? 'You have not added any species to this group.' : view.seenOnly ? 'Nothing recorded in this group yet.'
        : (isCustom && !q ? 'My list is empty for this group. Add your first species below.' : 'No match.')));
    }
    if (!view.edit) nodes.push(h('button', { class: 'addnew', onclick: addSpecies }, isCustom ? '+ Add species to my list' : '+ Add species not in list'));
    list.replaceChildren(...nodes);
    for (const it of items) updateCard(it.n);
  };

  // Custom uses only db.myList. Quick/Full use the built-in lists plus the species added to this location. The two are never mixed.
  const saveSpecies = (tx, c, l) => {
    const store = isCustom ? db.myList : added();
    const own = (store[tx] = store[tx] || []);
    let it = matchSpecies(isCustom ? own : [...builtIn(tx), ...own], c, l);
    if (!it && l && c) {
      it = own.find(x => sameText(x.n, c));   // known by its common name only, until now
      if (it) renameOwn(s.listType, tx, it, l, it.c || c);
    }
    if (!it) { it = { n: l || c }; if (c) it.c = c; own.push(it); }
    else if (own.includes(it)) {
      if (c && !it.c && !sameText(it.n, c)) it.c = c;
    } else if (!(data[tx] || []).some(x => sameText(x.n, it.n))) own.push({ ...it });   // on the Full list only: give it a card in Quick too
    // Sightings of this session made before the common name was known.
    if (it.c) for (const e of s.events) if (e.tx === tx && e.sp === it.n && !e.c) e.c = it.c;
    if (isHidden(tx, it.n)) setHidden(tx, it.n, false);
    noteEv = newEvent(s, it, tx);
    s.events.push(noteEv);
    save(); view.q = ''; view.taxon = tx; render();
  };
  const addSpecies = () => {
    const q = view.q.trim();
    // Any group can be chosen in every list (the current tab is preselected), so an unexpected animal can start a new tab.
    openSpeciesForm({ title: 'Add species', button: 'Add and count 1', tx: view.taxon, pickGroup: true,
      common: mode === 'common' ? q : '', latin: mode === 'latin' ? q : '', onSave: saveSpecies });
  };

  // Changes this session only; the start screen choice stays as it was. Earlier sightings keep the mode they were made in (e.m).
  const switchNames = () => {
    for (const e of s.events) if (!e.m) e.m = mode;
    s.nameMode = mode === 'common' ? 'latin' : 'common';
    save(); render();
  };
  const setEdit = to => {
    view.edit = to; view.picked = [];
    if (to) { view.q = ''; view.seenOnly = false; }
    render();
    if (to) window.scrollTo(0, 0);
  };
  // Bar at the bottom of the screen while hiding, deleting or renaming (takes the place of the voice note bar).
  const editBar = h('div', { class: 'editbar' });
  const updateEditUi = () => {
    editBar.style.display = view.edit ? '' : 'none';
    updateFab();
    if (!view.edit) return;
    const n = hiddenTotal(), p = view.picked.length;
    const text = { hide: `Tap a species to hide it or show it again. Species observed in this session can't be hidden.${n ? ` ${n} hidden.` : ''}`,
      delete: 'Tap the species you want to delete.' + ((data[view.taxon] || []).some(it => isOwn(view.taxon, it.n) && countOf(it.n) > 0) ? ' Observed species can\'t be deleted. Tap Cancel, then − to remove their records.' : ''),
      rename: 'Tap a species to rename it. Past sessions keep the old name.' }[view.edit];
    editBar.replaceChildren(...[
      h('small', {}, text),
      view.edit === 'hide' && n ? h('button', { class: 'link ok', onclick: restoreAll }, 'Restore all') : null,
      view.edit === 'delete' && p ? h('button', { class: 'link danger', onclick: deletePicked }, `Delete ${p}`) : null,
      view.edit === 'delete' && !p && anyOwn(view.taxon) ? h('button', { class: 'link danger', onclick: deleteAllOwn }, 'Delete all') : null,
      h('button', { class: 'link', onclick: () => setEdit('') }, view.edit === 'delete' ? 'Cancel' : 'Done')].filter(Boolean));
  };

  const tabs = h('div', { class: 'tabs' }, taxa.map(tx =>
    h('button', { class: tx === view.taxon ? 'on' : '', disabled: !!view.edit && tx !== view.taxon, onclick: () => {
      const x = tabs.scrollLeft;
      view.taxon = tx; noteEv = null; render();   // changing group clears the voice-note bar
      document.querySelector('.tabs').scrollLeft = x;   // the new tab row stays where it was swiped to
      window.scrollTo(0, 0);                            // and the new group starts at its first species
    } }, tx)));

  const search = h('input', { type: 'search', placeholder: 'Search species', enterkeyhint: 'search', value: view.q,
    oninput: e => { view.q = e.target.value; drawList(); window.scrollTo(0, 0); } });   // results start at the top; the search bar does not move
  // The Observed chip: shows only species with a sighting in this session.
  const seen = h('button', { class: 'chip', type: 'button', onclick: () => { view.seenOnly = !view.seenOnly; syncSeen(); drawList(); } }, 'Observed');
  const syncSeen = () => { seen.classList.toggle('on', view.seenOnly); seen.setAttribute('aria-pressed', String(view.seenOnly)); };
  syncSeen();

  const end = async () => {
    if (saving) await noteSaved();
    if (!s.events.length) {   // nothing recorded: a walk with no sightings can still be worth keeping (it shows the effort), so ask
      const how = await dialogBox({ text: `No individuals recorded at ${s.spot}.\n\nIf you save the session, its start and stop times are kept, as proof of effort.`, ok: 'Save session', alt: 'Discard session', cancel: true });
      if (!how) return;
      if (how === 'alt') { db.sessions = db.sessions.filter(x => x.id !== s.id); db.active = null; view.edit = ''; save(); render(); return; }
    } else if (!await ask(`End session at ${s.spot}?\n${s.events.length} individual${s.events.length === 1 ? '' : 's'} recorded`, 'End session')) return;
    s.end = new Date().toISOString(); delete s.lastFix; db.active = null; view.edit = ''; view.sessOpen = true; save(); render();
  };

  // Floating "Edit list" button: one tap opens Hide, Delete, Rename and Switch. Above the voice-note bar while that shows; hidden while the edit bar is showing.
  const fab = h('button', { class: 'fab', onclick: openEditMenu }, 'Edit list');
  function updateFab() { fab.hidden = !!view.edit; fab.classList.toggle('raised', !!noteEv && bar.style.display !== 'none'); }
  function openEditMenu() {
    if (document.querySelector('.editmenu')) return;
    const close = () => ov.remove();
    const pick = fn => () => { close(); fn(); };
    const n = hiddenTotal(), mine = anyOwn(view.taxon);
    const above = fab.classList.contains('raised') ? 164 : 84;   // just above the Edit list button
    const names = (label, on) => h('button', { class: on ? 'on' : '', 'aria-pressed': String(on), onclick: on ? close : pick(switchNames) }, label);
    const ov = h('div', { class: 'menuveil', onclick: e => { if (e.target === ov) close(); } },
      h('div', { class: 'editmenu', role: 'dialog', 'aria-label': `Edit list: ${view.taxon}`, style: `bottom:calc(${above}px + env(safe-area-inset-bottom))` },
        h('small', {}, view.taxon),
        h('button', { onclick: pick(addSpecies) }, '+ Add species'),
        h('button', { onclick: pick(() => setEdit('hide')) }, n ? `Hide · ${n} hidden` : 'Hide'),
        h('button', { disabled: !mine, onclick: pick(() => setEdit('delete')) }, 'Delete'),
        h('button', { disabled: !mine, onclick: pick(() => setEdit('rename')) }, 'Rename'),
        h('div', { class: 'seg' }, names('Common names', mode === 'common'), names('Latin names', mode === 'latin'))));
    document.body.append(ov);
  }

  root.replaceChildren(
    // Header, search and group tabs stay on screen while a long list scrolls.
    h('div', { class: 'topbar' },
      h('header', { class: 'sticky' },
        h('div', {}, h('b', {}, s.spot), h('small', {}, s.observer), stats, gpsInfo),
        h('button', { class: 'end', onclick: end }, 'End')),
      h('div', { class: 'tools' }, search,
        view.edit ? null : h('button', { class: 'plus', 'aria-label': 'Add species', title: 'Add species', onclick: addSpecies }, '+'),
        seen),
      tabs),
    list,
    editBar,
    bar,
    fab);
  refreshBar();
  updateStats();
  updateGps();
  updateEditUi();
  drawList();
}

// ---------- boot ----------
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; if (!db.active) render(); });
window.addEventListener('appinstalled', () => { installPrompt = null; if (!db.active) render(); });

async function boot() {
  try {
    const r = await fetch('config.json', { cache: 'no-cache' });
    if (r.ok) cfg = Object.assign(cfg, await r.json());
  } catch (e) {
    try { const r = await fetch('config.json'); if (r.ok) cfg = Object.assign(cfg, await r.json()); } catch (e2) {}
  }
  if (db.packs === null) await migratePacks();
  if (db.packs) await loadActivePack();
  document.title = cfg.title || 'iSawIt';
  render();
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}
boot();
})();
