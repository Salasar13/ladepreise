import { TARIFE, STAND } from './tarife.js';
import { ort, spontanpreis, standorte, zusammen, quelleFrisch, nurAktuell, treffer, angebote, preistext, zaehle, meter, euro, kachelXY, entpackeOrt, entpackeUebersicht, trefferUebersicht, haufen } from './core.js';

const API = 'https://api.mobidata-bw.de/ocpdb/api/public';
const SEITE = 400; // die API begrenzt ab 500
const NAH = 14, MITTEL = 10; // ab NAH immer einzelne Säulen, ab MITTEL nur, wenn wenige im Bild sind (dann reicht eine Abfrage)
const FRISCH = 3 * 6e4;      // so lange gelten geladene Live-Daten als aktuell; die geöffnete Säule wird jede Minute einzeln erneuert
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const lies = (k, sonst) => { try { return JSON.parse(localStorage.getItem(k)) ?? sonst; } catch { return sonst; } };
const merke = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* Speicher voll oder gesperrt: App läuft ohne Merken weiter */ } };
const heute = () => new Date().toLocaleDateString('sv');
const warte = ms => new Promise(r => setTimeout(r, ms));

const f = lies('filter', {});
let gewaehlt = new Set(lies('karten', [])), eigene = lies('eigene', []);
let preise = {}, preiseDa = false, orte = [], quellen = {}, ich = null, offen = null, sortierung = 'preis';
const meineKarten = () => [...TARIFE, ...eigene].filter(k => gewaehlt.has(k.id));
const angeboteFuer = (o, filter = f) => angebote(o, meineKarten(), preise, filter, heute());

/* Karte */
const start = lies('ansicht', { lat: 48.7758, lon: 9.1829, z: 14 });
const map = L.map('karte', { zoomControl: false, minZoom: 6, maxZoom: 19 }).setView([start.lat, start.lon], start.z);
map.attributionControl.setPrefix('');
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19,
  attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, Ladedaten: <a href="https://www.mobidata-bw.de/">MobiData BW</a>, <a href="https://www.bundesnetzagentur.de/">BNetzA</a>' }).addTo(map);
const ebene = L.layerGroup().addTo(map);
const marker = new Map();
const wer = a => a.karte ? a.karte.name : 'Spontan';
const lage = z => z.frei ? 'frei' : z.belegt ? 'belegt' : z.unbekannt ? 'unbekannt' : 'defekt';

const zahl = z => ({ frei: z.frei, belegt: 0, defekt: '!', unbekannt: '?' })[lage(z)];
const svg = d => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
function icon(o, { best, z, schild }) {
  const s = lage(z), aktiv = offen?.id === o.id;
  return L.divIcon({ className: 'anker' + (aktiv ? ' gewaehlt' : ''), html: !schild && !aktiv ? `<div class="punkt ${s}"></div>` :
    `<div class="schild ${best ? best.karte ? 'eigene' : '' : 'ohne'}"><span class="${s}">${zahl(z)}</span>${best ? `<div><b>${preistext(best)}</b><small>${esc(wer(best))}</small></div>` : ''}</div>` });
}
// Tausende Punkte als HTML-Elemente machen die Karte zäh, darum bei vielen Säulen auf eine Zeichenfläche
const flaeche = L.canvas({ tolerance: 9 }), farbe = k => getComputedStyle(document.documentElement).getPropertyValue('--' + k).trim();
function setze(o, info) {
  marker.get(o.id)?.remove();
  const aktiv = offen?.id === o.id, stelle = [o.lat, o.lon];
  marker.set(o.id, (info.leicht && !info.schild && !aktiv
    ? L.circleMarker(stelle, { renderer: flaeche, radius: 6.5, weight: 2.5, color: farbe('rand'), fillColor: farbe(lage(info.z)), fillOpacity: 1, info })
    : L.marker(stelle, { icon: icon(o, info), info, title: info.text, alt: info.text, zIndexOffset: aktiv ? 5000 : info.schild ? 1000 : 0 })
  ).on('click', () => zeigeOrt(o.id)).addTo(ebene));
}
function zeichneUebersicht() {
  const z = map.getZoom();
  for (const h of haufen(punkte.filter(o => trefferUebersicht(o, f)), o => map.project([o.lat, o.lon], z))) {
    const text = h.n === 1 ? 'Eine Ladesäule, antippen zum Heranzoomen' : `${h.n} Ladesäulen, antippen zum Heranzoomen`, g = h.n === 1 ? 28 : h.n < 100 ? 40 : h.n < 1000 ? 48 : 56;
    marker.set(h, L.marker([h.lat, h.lon], { title: text, alt: text, icon: L.divIcon({ className: 'anker', html: h.n === 1 ? '<div class="punkt"></div>' : `<div class="haufen" style="--g:${g}px">${h.n < 1e4 ? h.n : Math.round(h.n / 1000) + 'k'}</div>` }) })
      .on('click', () => map.setView([h.lat, h.lon], h.n === 1 ? NAH : Math.min(z + 2, NAH))).addTo(ebene));
  }
}
function zeichne() {
  marker.clear(); ebene.clearLayers();
  if (uebersicht) { zeichneUebersicht(); if (offen?.art === 'liste') fuelleListe(); return; }
  const l = orte.map(o => ({ o, e: treffer(o, f) })).filter(x => x.e.length).map(x => ({ ...x, z: zaehle(x.e), best: angeboteFuer(x.o)[0] }))
    .sort((a, b) => (a.best?.v ?? 99) - (b.best?.v ?? 99) || !!b.z.frei - !!a.z.frei);
  // Schilder bekommen Platz, solange sie sich nicht überdecken, günstige zuerst. Alle anderen werden Punkte.
  const belegt = [];
  for (const { o, e, z, best } of l) {
    const p = map.project([o.lat, o.lon]), schild = !!best && !belegt.some(q => Math.abs(q.x - p.x) < 122 && Math.abs(q.y - p.y) < 54);
    if (schild) belegt.push(p);
    const text = `${o.betreiber}, ${best ? `${preistext(best)} Euro mit ${wer(best)}` : 'Preis unbekannt'}, ${z.frei} von ${e.length} frei`, info = { best, z, schild };
    setze(o, { ...info, text, leicht: l.length > 500 });
  }
  if (offen?.art === 'ort' && orte.some(o => o.id === offen.id)) fuelleOrt();
  if (offen?.art === 'liste') fuelleListe();
}
map.on('zoomend', zeichne);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', zeichne); // Zeichenfläche kennt keine CSS-Farben

/* Daten */
let anzeige;
function melde(text, dauer) {
  clearTimeout(anzeige); $('#meldung').textContent = text; $('#meldung').hidden = !text;
  if (dauer) anzeige = setTimeout(() => { $('#meldung').hidden = true; }, dauer);
}
async function hole(pfad, signal) {
  for (let versuch = 0; ; versuch++) {
    const r = await fetch(API + pfad, { signal });
    if (r.ok) return r.json();
    if (r.status !== 429 || versuch > 3) throw new Error('HTTP ' + r.status);
    await warte(2000 * 2 ** versuch); signal?.throwIfAborted();
  }
}
const rahmen = b => `lat_min=${b.getSouth().toFixed(5)}&lat_max=${b.getNorth().toFixed(5)}&lon_min=${b.getWest().toFixed(5)}&lon_max=${b.getEast().toFixed(5)}`;

/* Mitgelieferte Standorte: Übersicht und Säulenregister. Kosten keine Abfrage bei der Schnittstelle. */
let stand;
const dateien = new Map();
async function datei(art, nr, auspacken) {
  const k = `${art}/${nr}`;
  if (!dateien.has(k)) dateien.set(k, fetch(`daten/${k}.json?v=${stand.stand}`).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(auspacken).catch(e => { dateien.delete(k); throw e; }));
  return dateien.get(k);
}
async function mitgeliefert(art, z, b, auspacken) {
  stand ??= await fetch('daten/stand.json').then(r => r.json()).catch(() => null);
  if (!stand) return [];
  const [x0, y0] = kachelXY(b.getNorth(), b.getWest(), z), [x1, y1] = kachelXY(b.getSouth(), b.getEast(), z);
  const da = stand[art].filter(k => { const [x, y] = k.split('-'); return x >= x0 && x <= x1 && y >= y0 && y <= y1; });
  const [s, n, w, o] = [b.getSouth(), b.getNorth(), b.getWest(), b.getEast()];
  return (await Promise.all(da.map(k => datei(art, k, auspacken)))).flat().filter(p => p.lat >= s && p.lat <= n && p.lon >= w && p.lon <= o);
}

/* Live-Daten: geladene Gebiete merken und erst nach FRISCH erneut fragen. Volle Gebiete werden geviertelt. */
const live = new Map(); // id -> Standort mit t = Abrufzeit
const geprueft = o => nurAktuell(o, quellen[o.quelle]?.realtime_data_updated_at, o.t, Date.now());
let gebiete = [];
const frisch = b => gebiete.some(g => Date.now() - g.t < FRISCH && g.b.contains(b));
async function ladeLive(b, signal, zwischenstand, tiefe = 0) {
  if (frisch(b)) return;
  const t = Date.now(), s = await hole(`/ocpi/3.0/locations?${rahmen(b)}&exclude_source_uid=bnetza_api&limit=${SEITE}`, signal), neu = s.items.map(l => ({ ...ort(l), t }));
  const voll = s.total_count > SEITE && tiefe < 6;
  if (!voll) for (const [id, o] of live) if (b.contains([o.lat, o.lon])) live.delete(id);
  for (const o of neu) live.set(o.id, o);
  if (voll) {
    zwischenstand();
    const m = b.getCenter();
    for (const e of [b.getSouthWest(), b.getSouthEast(), b.getNorthWest(), b.getNorthEast()]) { await ladeLive(L.latLngBounds(m, e), signal, zwischenstand, tiefe + 1); zwischenstand(); }
  }
  gebiete = [...gebiete.filter(g => t - g.t < FRISCH && !b.contains(g.b)), { b, t }];
}

let baue, abbruch, laeuft, geladen, fehler = false, uebersicht = false, punkte = [];
async function lade(erzwingen) {
  const b = map.getBounds(), z = map.getZoom();
  if (!uebersicht && !laeuft && geladen?.contains(b) && z >= MITTEL && frisch(b)) return;
  abbruch?.abort(); const { signal } = laeuft = abbruch = new AbortController();
  const w = b.pad(.2);
  try {
    fehler = false;
    const nah = await mitgeliefert('u', 7, w, entpackeUebersicht); signal.throwIfAborted();
    const einzeln = stand ? z >= NAH || z >= MITTEL && (nah.length <= (uebersicht ? 400 : 550) || !uebersicht && !!offen) : z >= 13;
    if (!einzeln) {
      uebersicht = true; punkte = nah; orte = []; geladen = null; betreiberListe(); zeichne();
      melde(!stand ? 'Näher heranzoomen, um Ladesäulen zu sehen.' : f.frei ? 'Freie Säulen siehst Du, wenn Du näher heranzoomst.' : marker.size ? '' : 'Hier ist keine passende Säule bekannt.');
      return;
    }
    const register = await mitgeliefert('r', 10, w, l => l.map(entpackeOrt)).catch(() => []); signal.throwIfAborted();
    const uebernimm = baue = () => {
      const l = [...live.values()].filter(o => w.contains([o.lat, o.lon])).sort((a, b) => a.id - b.id); // feste Reihenfolge, damit die Kennung zusammengefasster Standorte gleich bleibt
      uebersicht = false; orte = standorte(l.filter(o => o.evses.length).map(geprueft), register); betreiberListe(); zeichne();
    };
    if (!erzwingen || uebersicht) uebernimm();
    if (!frisch(b)) {
      if (!erzwingen) melde('Live-Status wird geladen …');
      await Promise.all([ladeQuellen(), ladeLive(w, signal, () => { if (!erzwingen) uebernimm(); })]);
      uebernimm();
    }
    geladen = w; fehlende();
    melde(!orte.length ? 'In diesem Ausschnitt sind keine Ladesäulen gemeldet.' : !marker.size ? 'Keine Säule passt zu Deinen Filtern.' : '');
  } catch (e) {
    if (e.name === 'AbortError') return;
    fehler = true; if (!uebersicht) baue?.(); // zu alte Status ausblenden
    melde(navigator.onLine ? 'Der Live-Status ist gerade nicht erreichbar. Neuer Versuch in einer Minute.' : 'Keine Internetverbindung.');
  } finally { if (laeuft?.signal === signal) laeuft = null; }
}
/* Geöffnete Säule einzeln erneuern: rund 1 KB statt des ganzen Ausschnitts */
let ortZeit = {};
async function frischeOrt() {
  const o = offen?.art === 'ort' && orte.find(o => o.id === offen.id);
  if (!o || o.quelle === 'bnetza_api') return;
  if (ortZeit.id === o.id && Date.now() - ortZeit.t < 5e4 || gebiete.some(g => Date.now() - g.t < 3e4 && g.b.contains([o.lat, o.lon]))) return;
  const t = Date.now(); ortZeit = { id: o.id, t };
  try {
    const [s] = await Promise.all([hole(`/ocpi/3.0/locations?${rahmen(L.latLngBounds([o.lat - .0002, o.lon - .0002], [o.lat + .0002, o.lon + .0002]))}&exclude_source_uid=bnetza_api&limit=${SEITE}`), ladeQuellen()]);
    if (s.total_count > SEITE) return; // sehr großer Standort: kommt mit dem nächsten Ausschnitt
    const l = s.items.map(l => ({ ...ort(l), t })).filter(x => x.evses.length).sort((a, b) => a.id - b.id); for (const x of l) live.set(x.id, x);
    const neu = zusammen(l.map(geprueft)).find(x => x.id === o.id);
    if (!neu) return;
    orte = orte.map(x => x.id === neu.id ? neu : x); if (!uebersicht) zeichne();
  } catch { /* alter Stand bleibt sichtbar, nächster Versuch in einer Minute */ }
}
// preise.json bringt die Preise mit. Fehlt ein neuer Tarif, holt die App die Liste seiner Quelle (höchstens alle 30 Minuten).
const versucht = new Set();
let preisStand, preisZeit = 0;
async function ladePreise() {
  preisZeit = Date.now();
  const mit = await fetch('preise.json').then(r => r.ok ? r.json() : {}).catch(() => ({})), extra = Object.fromEntries(Object.entries(lies('preise', {})).filter(([k]) => !(k in mit)));
  preisStand = mit._stand; delete mit._stand; merke('preise', extra); preise = { ...mit, ...extra }; preiseDa = true; zeichne(); fehlende();
}
async function fehlende() {
  if (!preiseDa) return;
  const ids = [...new Set(orte.flatMap(o => o.evses.flatMap(e => e.anschluesse.flatMap(a => a.tarife))))].filter(t => !(t in preise) && !versucht.has(t));
  if (!ids.length) return;
  const zeiten = lies('tarifzeiten', {}), neu = {}; ids.forEach(t => versucht.add(t));
  try {
    // Die Schnittstelle kann nicht nach einzelnen Tarifen suchen, nur nach Quelle
    for (const q of new Set(ids.map(t => t.slice(0, t.indexOf('|'))))) {
      if (Date.now() - (zeiten[q] || 0) < 30 * 6e4) continue;
      zeiten[q] = Date.now(); merke('tarifzeiten', zeiten);
      for (let von = 0, gesamt = 1; von < gesamt; von += 1000) {
        const s = await hole(`/ocpi/3.0/tariffs?source_uid=${q}&limit=1000&offset=${von}`); gesamt = s.total_count;
        for (const t of s.items) { const k = t.source + '|' + t.original_id; if (!(k in preise)) preise[k] = neu[k] = spontanpreis(t); }
      }
    }
  } catch { /* betroffene Säulen zeigen keinen Spontanpreis */ }
  if (Object.keys(neu).length) { merke('preise', { ...lies('preise', {}), ...neu }); zeichne(); }
}
// Wann hat jede Quelle zuletzt Live-Daten geliefert? Ohne diese Angabe gilt kein Status als aktuell.
const ladeQuellen = () => hole('/v1/sources?limit=100').then(s => { quellen = Object.fromEntries(s.items.map(q => [q.uid, q])); }).catch(() => {});

/* Bottom-Sheet: halb, voll, zu */
const sheet = $('#sheet'), inhalt = $('#sheet-inhalt'), breit = matchMedia('(min-width: 800px), (orientation: landscape) and (max-height: 500px)');
let stufe = 'zu', y = 0, vorher;
const hoehe = () => sheet.offsetHeight;
// Halb offen reicht das Sheet mindestens bis unter Route und Preis, auch auf kleinen Handys
const halb = () => Math.max(innerHeight * .48, Math.min(innerHeight * .72, ($('.start')?.getBoundingClientRect().bottom ?? 0) - sheet.getBoundingClientRect().top + inhalt.scrollTop + 16));
const lageY = s => s === 'voll' || breit.matches && s !== 'zu' ? 0 : s === 'halb' ? Math.max(0, hoehe() - halb()) : hoehe();
function stelle(s) {
  stufe = s; y = Math.round(lageY(s) * devicePixelRatio) / devicePixelRatio; sheet.style.setProperty('--y', y + 'px');
  sheet.classList.toggle('halb', s === 'halb' && !breit.matches);
  if (s === 'halb') inhalt.scrollTop = 0;
  $('#griff').setAttribute('aria-expanded', s === 'voll');
}
function oeffne(neu, s) {
  if (!offen) { vorher = document.activeElement; history.pushState({ sheet: 1 }, ''); }
  offen = neu; document.body.classList.add('offen'); document.body.classList.toggle('detail', neu.art === 'ort');
  if (sheet.hidden) { sheet.hidden = false; sheet.style.setProperty('--y', hoehe() + 'px'); sheet.offsetHeight; }
  inhalt.scrollTop = 0; stelle(s);
}
const schliesse = () => history.state?.sheet ? history.back() : zu();
function zu() {
  if (!offen) return;
  offen = null; document.body.classList.remove('offen', 'detail'); stelle('zu'); zeichne();
  setTimeout(() => { if (!offen) sheet.hidden = true; }, 250);
  if (vorher?.isConnected) vorher.focus({ preventScroll: true });
}
addEventListener('popstate', zu);
addEventListener('resize', () => offen && stelle(stufe));
addEventListener('keydown', e => { if (e.key === 'Escape' && offen) schliesse(); });
$('#zu').onclick = schliesse;
let zug = null, gezogen = false;
sheet.addEventListener('pointerdown', e => {
  gezogen = false;
  if (breit.matches || e.button || !(e.target.closest('#sheet-kopf') || stufe === 'halb')) return;
  zug = { id: e.pointerId, y0: e.clientY, start: y, letzte: e.clientY, t: e.timeStamp, v: 0 };
});
addEventListener('pointermove', e => {
  if (zug?.id !== e.pointerId) return;
  const d = e.clientY - zug.y0;
  if (!gezogen && Math.abs(d) < 7) return;
  if (!gezogen) { gezogen = true; sheet.classList.add('zieht'); }
  zug.v = (e.clientY - zug.letzte) / Math.max(1, e.timeStamp - zug.t); zug.letzte = e.clientY; zug.t = e.timeStamp;
  y = Math.max(0, zug.start + d); sheet.style.setProperty('--y', y + 'px');
});
const losgelassen = e => {
  if (zug?.id !== e.pointerId) return;
  const { v } = zug; zug = null; sheet.classList.remove('zieht');
  if (!gezogen) return;
  const ziel = y + v * 180, s = ['voll', 'halb', 'zu'].sort((a, b) => Math.abs(lageY(a) - ziel) - Math.abs(lageY(b) - ziel))[0];
  s === 'zu' ? schliesse() : stelle(s);
};
addEventListener('pointerup', losgelassen); addEventListener('pointercancel', losgelassen);
// Nach dem Ziehen löst der Browser noch einen Klick aus
sheet.addEventListener('click', e => { if (gezogen) { e.preventDefault(); e.stopPropagation(); gezogen = false; } }, true);
$('#sheet-kopf').onclick = e => e.target.closest('#zu') || stelle(stufe === 'voll' ? 'halb' : 'voll');
sheet.addEventListener('wheel', e => { if (stufe === 'halb' && e.deltaY > 0) stelle('voll'); }, { passive: true });
inhalt.addEventListener('focusin', e => { if (stufe === 'halb' && e.target.matches(':focus-visible')) stelle('voll'); });

/* Standort */
const uhr = d => new Date(d).toLocaleString('de-DE', new Date(d).toDateString() === new Date().toDateString() ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
function lageText(z, n) {
  const t = [['frei', 'frei'], ['belegt', 'belegt'], ['defekt', 'außer Betrieb'], ['unbekannt', 'ohne Live-Status']];
  return t.filter(([k]) => z[k] || k === 'frei' && z.unbekannt < n).map(([k, w]) => `<span class="${z[k] ? k : 'unbekannt'}-t">${z[k]} ${w}</span>`).join('');
}
const km = m => m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toLocaleString('de-DE', { maximumFractionDigits: 1 })} km`;
function zeigeOrt(id) {
  const alt = offen; oeffne({ art: 'ort', id }, 'halb'); fuelleOrt(); stelle('halb');
  if (alt?.id) marker.get(alt.id) && erneuere(alt.id);
  erneuere(id); frischeOrt(); $('#sheet-titel').focus({ preventScroll: true });
  const o = orte.find(o => o.id === id), p = map.latLngToContainerPoint([o.lat, o.lon]);
  // Säule in den freien Teil der Karte rücken: unter die Suche, über bzw. neben das Sheet
  const oben = $('#oben').offsetHeight, unten = breit.matches ? innerHeight : innerHeight - hoehe() + y, rechts = innerWidth - (breit.matches ? sheet.offsetWidth + 16 : 0);
  map.panBy([p.x < 70 || p.x > rechts - 70 ? p.x - rechts / 2 : 0, p.y < oben + 55 || p.y > unten - 15 ? p.y - (oben + unten) / 2 - 25 : 0]);
}
function erneuere(id) { const o = orte.find(o => o.id === id), m = marker.get(id); if (!o || !m) return; if (!m.setIcon) return setze(o, m.options.info); m.setIcon(icon(o, m.options.info)); m.setZIndexOffset(offen?.id === id ? 5000 : m.options.info.schild ? 1000 : 0); }
// Mehrere Spontanpreise am selben Standort: sagen, an welchen Anschlüssen welcher gilt
function wofuer(a, alle) {
  const s = alle.filter(x => !x.karte); if (a.karte || s.length < 2) return '';
  const kw = x => [...x.kws].sort((m, n) => m - n).join(' und '), n = a.punkte.size;
  return s.every(x => x === a || ![...x.kws].some(k => a.kws.has(k))) ? `An Anschlüssen mit ${kw(a)} kW` : `An ${n} ${n === 1 ? 'Ladepunkt' : 'Ladepunkten'} mit ${kw(a)} kW. Welcher Preis wo gilt, zeigt die Säule`;
}
function fuelleOrt() {
  const o = orte.find(o => o.id === offen.id); if (!o) return;
  const z = zaehle(o.evses), alle = angeboteFuer(o, {}), q = quellen[o.quelle], live = o.quelle !== 'bnetza_api';
  const stand = q?.realtime_data_updated_at, alt = live && q && !quelleFrisch(stand, Date.now());
  const typen = ['AC', 'DC'].filter(t => o.evses.some(e => e.anschluesse.some(a => a.typ === t)));
  const gruppen = new Map();
  for (const e of o.evses) for (const a of e.anschluesse) {
    const k = `${a.typ}, ${a.stecker}|${a.kw}`; if (!gruppen.has(k)) gruppen.set(k, { a, e: [] }); gruppen.get(k).e.push(e);
  }
  const meineOhne = meineKarten().filter(k => k.fremd && !alle.some(a => a.karte?.id === k.id));
  $('#sheet-titel').textContent = o.betreiber;
  inhalt.innerHTML = `
    <div class="held"><p>${esc(o.adresse)}${ich ? `<br><span class="leise">${km(meter(ich, o))} Luftlinie entfernt</span>` : ''}</p>
    ${z.unbekannt === o.evses.length ? '' : `<div class="stand"><strong><b>${z.frei}</b> von ${o.evses.length} frei</strong>${!alt && stand ? `<span class="leise">Stand ${uhr(stand)} Uhr</span>` : ''}</div>`}
    <div class="balken" aria-hidden="true">${['frei', 'belegt', 'defekt', 'unbekannt'].map(k => `<i class="${k}"></i>`.repeat(Math.min(z[k], 40))).join('')}</div>
    <div class="lage">${lageText(z, o.evses.length)}</div>
    ${alt ? `<p class="warn">${svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>')}<span>Kein aktueller Live-Status. ${stand ? `Stand der Quelle: ${uhr(stand)} Uhr.` : 'Die Quelle nennt keinen Stand.'}</span></p>` : ''}
    <div class="start"><a class="haupt" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${o.lat},${o.lon}">${svg('<path d="M20.5 3.5L3.5 10.5l7 3 3 7z"/>')}Route starten</a>${alle[0] ? `<span><span class="preis ${alle[0].karte ? 'eigene' : ''}">${preistext(alle[0])} €</span><span class="leise">${esc(wer(alle[0]))}, ${typen.length > 1 ? alle[0].typ + ' ' : ''}pro kWh</span></span>` : ''}</div></div>
    ${typen.map(t => { const l = alle.filter(a => a.typ === t); return `<h3>Preise ${t} pro kWh</h3>${l.length ? `<ul class="zeilen">${l.map((a, i) => `<li class="${a.karte ? 'eigene' : ''} ${i ? '' : 'best'}">
      <strong>${a.karte ? esc(a.karte.name) : 'Spontan, ohne Vertrag'}</strong><span class="preis">${preistext(a)} €</span>
      <span class="leise">${[wofuer(a, l), a.paar && `Gemeldet sind ${euro(a.paar[0])} € und ${euro(a.paar[1])} € ohne Zuordnung. Üblich: AC niedriger, DC höher. Es gilt die Anzeige an der Säule`, a.unklar && 'MwSt.-Angabe fehlt in der Quelle', a.ab && 'Mindestpreis, dieser Standort kann teurer sein', a.karte?.hinweis, a.karte?.gebuehr && `Grundgebühr ${euro(a.karte.gebuehr)} € im Monat`, ...(a.extras || []).map(x => 'zusätzlich ' + x)].filter(Boolean).map(esc).join('<br>')}</span></li>`).join('')}</ul>`
      : `<p class="leise">${preiseDa ? 'Für diese Säule ist kein Preis gemeldet.' : 'Preise werden geladen …'}</p>`}`; }).join('')}
    ${meineOhne.length ? `<h3>Deine übrigen Karten</h3><p class="leise">Ob diese Säule sie annimmt, steht nicht in den offenen Daten. Bitte in der App des Anbieters prüfen.</p><ul class="zeilen">${meineOhne.map(k => `<li><strong>${esc(k.name)}</strong><span class="leise">Bei anderen Betreibern: ${esc(k.fremd)}</span></li>`).join('')}</ul>` : ''}
    ${gewaehlt.size ? '' : '<p><button type="button" class="haupt" data-karten>Ladekarten wählen</button></p>'}
    <h3>Anschlüsse</h3><ul class="zeilen anschluesse">${[...gruppen.values()].sort((a, b) => b.a.kw - a.a.kw).map(({ a, e }) => `<li><span class="bild">${svg(a.typ === 'DC' ? '<path d="M13 3L6 13.5h5L10.5 21 18 10.5h-5z"/>' : '<path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4"/>')}</span><strong>${e.length} × ${esc(a.stecker)}</strong><span class="preis">${a.kw || '?'} <small>kW ${a.typ}</small></span><span class="leise lage">${lageText(zaehle(e), e.length)}</span></li>`).join('')}</ul>
    <h3>Gut zu wissen</h3><p>${[o.immerOffen === true && 'Rund um die Uhr geöffnet.', o.immerOffen === false && 'Eingeschränkte Öffnungszeiten.', o.karteZahlbar && 'Zahlung mit Bankkarte am Gerät möglich.'].filter(Boolean).join(' ') || 'Keine weiteren Angaben gemeldet.'}</p>
    <p class="leise">${live ? alt ? 'Standort und Preise vom Betreiber, zurzeit ohne aktuellen Status' : `Live-Daten${stand ? `, Stand ${uhr(stand)} Uhr` : ''}` : 'Eintrag aus dem Ladesäulenregister der Bundesnetzagentur, ohne Live-Status'}. Spontanpreise: ${preisStand ? `Stand ${uhr(preisStand)} Uhr, neuere Preise lädt die App nach` : 'Stand unbekannt'}. Kartenpreise: Stand ${STAND}. Es gilt immer der Preis, den Säule oder App vor dem Start anzeigen.</p>`;
}

/* Liste */
function fuelleListe() {
  if (uebersicht) { $('#sheet-titel').textContent = 'Ladestandorte'; inhalt.innerHTML = '<div class="held"><p>Zoome näher heran, dann stehen hier die Säulen mit Preis und Status.</p></div>'; return; }
  const mitte = ich || { lat: map.getCenter().lat, lon: map.getCenter().lng }, b = map.getBounds();
  const l = orte.filter(o => b.contains([o.lat, o.lon])).map(o => ({ o, e: treffer(o, f), best: angeboteFuer(o)[0], m: meter(mitte, o) })).filter(x => x.e.length)
    .sort((a, c) => (sortierung === 'preis' ? (a.best?.v ?? 99) - (c.best?.v ?? 99) : 0) || a.m - c.m);
  $('#sheet-titel').textContent = `${l.length} ${l.length === 1 ? 'Ladestandort' : 'Ladestandorte'}`;
  inhalt.innerHTML = `<div class="held"><div class="sortieren" role="group" aria-label="Sortierung"><button type="button" data-sort="preis" aria-pressed="${sortierung === 'preis'}">Günstigste zuerst</button><button type="button" data-sort="naehe" aria-pressed="${sortierung === 'naehe'}">Nächste zuerst</button></div></div>
    ${l.slice(0, 60).map(({ o, e, best, m }) => `<button type="button" class="eintrag" data-ort="${esc(o.id)}"><span class="marke ${lage(zaehle(e))}" aria-hidden="true">${zahl(zaehle(e))}</span>
      <span><strong>${esc(o.betreiber)}</strong><span class="leise">${esc(o.adresse)}</span><span class="leise">${km(m)} ${ich ? 'entfernt' : 'von der Kartenmitte'}</span><span class="lage">${lageText(zaehle(e), e.length)}</span></span>
      <span class="rechts">${best ? `<span class="preis">${preistext(best)} €</span><span class="leise ${best.karte ? 'eigene' : ''}">${esc(wer(best))}</span>` : '<span class="leise">Preis unbekannt</span>'}</span></button>`).join('')}
    ${l.length > 60 ? '<p class="leise">Gezeigt werden die ersten 60. Näher heranzoomen grenzt die Liste ein.</p>' : ''}`;
}

/* Ladekarten */
const aktuell = n => n.neu && heute() >= n.neu.ab ? { ...n, ...n.neu, ab: false } : n;
/** Preistabelle einer Karte, je Zeile ein Anbieter */
function netzTabelle(k) {
  const z = k.netz.map(aktuell).map(n => [n.op.netz || n.op, n.ac && (n.ab ? 'ab ' : '') + euro(n.ac), n.dc && (n.ab ? 'ab ' : '') + (n.dc50 ? euro(n.dc50) + '–' : '') + euro(n.dc) + (n.hpc ? '–' + euro(n.hpc) : '')]);
  return `<table><thead><tr><th scope="col">€ pro kWh</th><th scope="col">AC</th><th scope="col">DC</th></tr></thead><tbody>${z.map(([name, ac, dc]) => `<tr><th scope="row">${esc(name)}</th><td>${ac || '–'}</td><td>${dc || '–'}</td></tr>`).join('')}</tbody></table>`;
}
/** Regulärer DC-Preis. Das Netz steht nur dabei, wenn der Name der Karte es nicht schon nennt. */
function hauptpreis(k) {
  if (k.dc) return `DC ${euro(k.dc)} €`;
  const n = aktuell(k.netz[0]), name = n.op.netz;
  return `${n.dc ? 'DC' : 'AC'} ${n.ab ? 'ab ' : ''}${euro(n.dc || n.ac)} €${name && !(k.anbieter + k.name).includes(name) ? ' bei ' + name : ''}`;
}
function wahl(k) {
  const mehr = [k.fremd && `An anderen Säulen: ${k.fremd}`, !k.eigen && (k.gebuehr ? euro(k.gebuehr) + ' € im Monat' : 'Ohne Grundgebühr'), k.hinweis].filter(Boolean).join('\n');
  return `<div class="wahl"><label><span><strong>${esc(k.name)}</strong><span class="leise">${esc(hauptpreis(k))}</span></span><input type="checkbox" value="${esc(k.id)}" ${gewaehlt.has(k.id) ? 'checked' : ''}></label>
    <details><summary>Details<span class="nur-vorlesen"> zu ${esc(k.name)}</span></summary>${netzTabelle(k)}${mehr ? `<p class="leise">${esc(mehr)}</p>` : ''}</details>
    ${k.eigen ? `<button type="button" class="weg" data-weg="${esc(k.id)}" aria-label="${esc(k.name)} entfernen">Entfernen</button>` : ''}</div>`;
}
function fuelleKarten() {
  $('#sheet-titel').textContent = 'Deine Ladekarten';
  const anbieter = [...new Set(TARIFE.map(k => k.anbieter))];
  inhalt.innerHTML = `<div class="held"><p>Neben jeder Säule steht dann der günstigste Deiner Tarife, verglichen pro kWh ohne Grundgebühr.</p></div>
    ${anbieter.map(a => `<fieldset><legend>${esc(a)}</legend>${TARIFE.filter(k => k.anbieter === a).map(wahl).join('')}</fieldset>`).join('')}
    <fieldset><legend>Selbst eingetragen</legend>${eigene.map(wahl).join('')}</fieldset>
    <form class="eigen" id="neu"><p class="breit leise">Dein Tarif fehlt, zum Beispiel vom Stadtwerk? Trage ihn mit dem Betreiber ein, wie er in der App steht.</p>
      <label class="breit">Name der Karte<input name="name" required maxlength="30" autocomplete="off"></label>
      <label class="breit">Gilt bei Betreiber<input name="op" required minlength="2" maxlength="60" list="ops" autocomplete="off"></label>
      <datalist id="ops">${[...new Set(orte.map(o => o.betreiber))].sort().map(b => `<option value="${esc(b)}">`).join('')}</datalist>
      <label>AC in €/kWh<input name="ac" inputmode="decimal" placeholder="0,45"></label><label>DC in €/kWh<input name="dc" inputmode="decimal" placeholder="0,55"></label>
      <p id="fehler" class="breit defekt-t" role="alert"></p><button class="haupt breit">Karte hinzufügen</button></form>
    <p class="leise fuss">Preise Stand ${STAND}, ohne Gewähr. Quellen: <a target="_blank" rel="noopener" href="https://www.adac.de/rund-ums-fahrzeug/elektromobilitaet/laden/elektroauto-ladesaeulen-strompreise/">ADAC</a>, <a target="_blank" rel="noopener" href="https://www.ionity.eu/de/abonnements">IONITY</a>, <a target="_blank" rel="noopener" href="https://www.ewe-go.de/ladetarif">EWE Go</a>. Säulendaten: MobiData BW mit Daten der Betreiber und der Bundesnetzagentur (CC BY 4.0). Deine Auswahl bleibt auf diesem Gerät. Suchbegriffe gehen an OpenStreetMap, der Kartenausschnitt an OpenStreetMap und MobiData BW.</p>`;
}
function kartenGeaendert() {
  merke('karten', [...gewaehlt]); merke('eigene', eigene); knopf(); zeichne();
}
const knopf = () => { const n = meineKarten().length; $('#meine span').textContent = n ? `${n} ${n === 1 ? 'Ladekarte' : 'Ladekarten'}` : 'Ladekarten wählen'; };
const zeigeKarten = () => { oeffne({ art: 'karten' }, 'voll'); fuelleKarten(); $('#sheet-titel').focus({ preventScroll: true }); };
$('#meine').onclick = zeigeKarten;
$('#liste').onclick = () => { if (uebersicht && map.getZoom() > MITTEL) map.setZoom(NAH); oeffne({ art: 'liste' }, 'halb'); fuelleListe(); $('#sheet-titel').focus({ preventScroll: true }); };
inhalt.addEventListener('change', e => {
  if (e.target.type !== 'checkbox') return;
  gewaehlt[e.target.checked ? 'add' : 'delete'](e.target.value); kartenGeaendert();
});
inhalt.addEventListener('submit', e => {
  e.preventDefault();
  const d = Object.fromEntries(new FormData(e.target)), n = { op: d.op.trim() };
  for (const t of ['ac', 'dc']) if (d[t].trim()) n[t] = Number(d[t].trim().replace(',', '.'));
  if (!(n.ac || n.dc) || [n.ac, n.dc].some(v => v !== undefined && !(v >= .01 && v <= 3))) { $('#fehler').textContent = 'Trage mindestens einen Preis zwischen 0,01 und 3,00 € ein.'; return; }
  const k = { id: 'eigen-' + Date.now(), name: d.name.trim(), eigen: true, netz: [n] };
  eigene.push(k); gewaehlt.add(k.id); kartenGeaendert(); fuelleKarten();
  inhalt.querySelector(`[value="${k.id}"]`).focus();
});
inhalt.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.karten !== undefined) zeigeKarten();
  if (b.dataset.sort) { sortierung = b.dataset.sort; fuelleListe(); }
  if (b.dataset.ort) zeigeOrt(b.dataset.ort);
  if (b.dataset.weg) { e.preventDefault(); eigene = eigene.filter(k => k.id !== b.dataset.weg); gewaehlt.delete(b.dataset.weg); kartenGeaendert(); fuelleKarten(); }
});

/* Filter, Suche, Standort */
function betreiberListe() {
  // In der Übersicht nur die häufigsten, sonst wird die Auswahl unbrauchbar lang
  const zahl = new Map(); for (const o of uebersicht ? punkte : orte) zahl.set(o.betreiber, (zahl.get(o.betreiber) || 0) + 1);
  const namen = new Set([...zahl].sort((a, b) => b[1] - a[1]).slice(0, 150).map(([n]) => n)); if (f.betreiber) namen.add(f.betreiber);
  $('#betreiber').innerHTML = '<option value="">Alle Betreiber</option>' + [...namen].sort((a, b) => a.localeCompare(b, 'de')).map(b => `<option>${esc(b)}</option>`).join('');
  $('#betreiber').value = f.betreiber || '';
}
function filterStand() {
  document.querySelectorAll('[data-typ]').forEach(b => b.setAttribute('aria-pressed', f.typ === b.dataset.typ));
  $('#frei').setAttribute('aria-pressed', !!f.frei); $('#kw').value = f.kw || 0;
  $('#kw').classList.toggle('an', !!f.kw); $('#betreiber').classList.toggle('an', !!f.betreiber);
}
function filterNeu() { merke('filter', f); filterStand(); zeichne(); if (uebersicht && f.frei) melde('Freie Säulen siehst Du, wenn Du näher heranzoomst.'); else if (uebersicht || orte.length) melde(marker.size ? '' : 'Keine Säule passt zu Deinen Filtern.'); }
document.querySelectorAll('[data-typ]').forEach(b => { b.onclick = () => { f.typ = f.typ === b.dataset.typ ? '' : b.dataset.typ; filterNeu(); }; });
$('#frei').onclick = () => { f.frei = !f.frei; filterNeu(); };
$('#kw').onchange = e => { f.kw = +e.target.value; filterNeu(); };
$('#betreiber').onchange = e => { f.betreiber = e.target.value; filterNeu(); };
const gesucht = new Map();
$('#suche').onsubmit = async e => {
  e.preventDefault(); const q = $('#ort').value.trim(); if (!q) return;
  try {
    if (!gesucht.has(q)) {
      const r = await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=de&accept-language=de&q=' + encodeURIComponent(q));
      if (!r.ok) throw new Error('HTTP ' + r.status);
      gesucht.set(q, await r.json());
    }
    const [t] = gesucht.get(q); if (!t) { melde('Ort nicht gefunden. Versuche es mit Postleitzahl oder Straße und Stadt.', 6000); return; }
    $('#ort').blur(); if (offen) schliesse(); map.setView([+t.lat, +t.lon], 14);
  } catch { melde('Die Ortssuche ist gerade nicht erreichbar.', 6000); }
};
let ichMarker;
$('#standort').onclick = () => {
  if (!isSecureContext) { melde('Den Standort gibt der Browser nur über HTTPS oder localhost frei. Suche stattdessen nach einem Ort.', 8000); return; }
  if (!navigator.geolocation) { melde('Dieser Browser kann den Standort nicht bestimmen.', 6000); return; }
  melde('Standort wird bestimmt …');
  navigator.geolocation.getCurrentPosition(p => {
    ich = { lat: p.coords.latitude, lon: p.coords.longitude }; melde('');
    ichMarker ??= L.marker([0, 0], { icon: L.divIcon({ className: '', html: '<div class="ich"></div>', iconSize: [18, 18] }), title: 'Dein Standort', interactive: false }).addTo(map);
    ichMarker.setLatLng([ich.lat, ich.lon]); map.setView([ich.lat, ich.lon], 14);
  }, e => melde(e.code === 1 ? 'Standortfreigabe fehlt. Erlaube sie in den Browser-Einstellungen oder suche nach einem Ort.' : 'Standort nicht verfügbar. Suche stattdessen nach einem Ort.', 8000), { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
};

let ruhe;
map.on('moveend', () => {
  const c = map.getCenter(); merke('ansicht', { lat: c.lat, lon: c.lng, z: map.getZoom() });
  clearTimeout(ruhe); ruhe = setTimeout(() => { lade(); if (offen?.art === 'liste') fuelleListe(); }, 350);
});
const auffrischen = () => { if (!document.hidden && Date.now() - preisZeit > 3 * 36e5) ladePreise(); // App lag im Hintergrund: Preise neu holen
  if (document.hidden || laeuft || uebersicht && !fehler) return; frischeOrt(); lade(true); };
setInterval(auffrischen, 60000);
document.addEventListener('visibilitychange', auffrischen); addEventListener('online', auffrischen);

if (history.state?.sheet) history.replaceState(null, '');
filterStand(); knopf(); ladePreise(); lade();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
