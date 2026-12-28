import { TARIFE, STAND } from './tarife.js';
import { ort, spontanpreis, ohneDubletten, treffer, angebote, preistext, zaehle, meter, euro } from './core.js';

const API = 'https://api.mobidata-bw.de/ocpdb/api/public';
const SEITE = 400; // die API begrenzt ab 500
const MIN_ZOOM = 11;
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
const start = lies('ansicht', { lat: 48.7758, lon: 9.1829, z: 13 });
const map = L.map('karte', { zoomControl: false, minZoom: 6, maxZoom: 19 }).setView([start.lat, start.lon], start.z);
map.attributionControl.setPrefix('');
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19,
  attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, Ladedaten: <a href="https://www.mobidata-bw.de/">MobiData BW</a>' }).addTo(map);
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
    ? L.circleMarker(stelle, { renderer: flaeche, radius: 6.5, weight: 2.5, color: farbe('teal'), fillColor: farbe(lage(info.z)), fillOpacity: 1, info })
    : L.marker(stelle, { icon: icon(o, info), info, title: info.text, alt: info.text, zIndexOffset: aktiv ? 5000 : info.schild ? 1000 : 0 })
  ).on('click', () => zeigeOrt(o.id)).addTo(ebene));
}
function zeichne() {
  marker.clear(); ebene.clearLayers();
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
map.on('zoomend', () => { if (map.getZoom() >= MIN_ZOOM) zeichne(); });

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
const standorte = (b, q, signal) => hole(`/ocpi/3.0/locations?${rahmen(b)}&${q}=bnetza_api&limit=${SEITE}`, signal);
const QUELLEN = ['exclude_source_uid', 'source_uid']; // Live-Quellen, Register

/* Dichte Gebiete: Kacheln, die sich vierteln, bis alles hineinpasst. Fertige Kacheln bleiben gemerkt: Live-Daten 5 Minuten, Register bis zum Neuladen. */
const kacheln = new Map();
async function kachel(q, x, y, z, sicht, signal, fertig) {
  const b = L.latLngBounds(map.unproject([x * 256, y * 256], z), map.unproject([(x + 1) * 256, (y + 1) * 256], z));
  if (!b.intersects(sicht)) return;
  const k = [q, z, x, y].join(); let e = kacheln.get(k);
  if (!e || !e.teilen && q === QUELLEN[0] && Date.now() - e.t > 3e5) {
    const s = await standorte(b, q, signal), teilen = s.total_count > s.items.length && z < 17;
    kacheln.set(k, e = { t: Date.now(), teilen, orte: teilen ? [] : s.items.map(ort) });
  }
  if (!e.teilen) return fertig(q, e.orte);
  for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) await kachel(q, 2 * x + i, 2 * y + j, z + 1, sicht, signal, fertig);
}
async function alleKacheln(sicht, signal, fertig) {
  const z = 11, m = map.project(map.getCenter(), z).divideBy(256), a = map.project(sicht.getNorthWest(), z).divideBy(256).floor(), c = map.project(sicht.getSouthEast(), z).divideBy(256).floor(), l = [];
  for (let x = a.x; x <= c.x; x++) for (let y = a.y; y <= c.y; y++) l.push([x, y, Math.hypot(x + .5 - m.x, y + .5 - m.y)]);
  l.sort((p, q) => p[2] - q[2]);
  await Promise.all(QUELLEN.map(async q => { for (const [x, y] of l) await kachel(q, x, y, z, sicht, signal, fertig); }));
}
let abbruch, geladen, laeuft;
async function lade(erzwingen) {
  const b = map.getBounds();
  if (map.getZoom() < MIN_ZOOM) { abbruch?.abort(); geladen = null; orte = []; zeichne(); melde('Näher heranzoomen, um Ladesäulen zu sehen.'); return; }
  if (!erzwingen && !laeuft && geladen?.b.contains(b)) return;
  abbruch?.abort(); const { signal } = laeuft = abbruch = new AbortController();
  const w = b.pad(.15), je = [new Map(), new Map()];
  // Schon Geladenes bleibt stehen, bis das Gebiet vollständig neu da ist
  const alt = [0, 1].map(i => orte.filter(o => (o.quelle === 'bnetza_api') === !!i && w.contains([o.lat, o.lon])).map(o => [o.id, o]));
  const uebernimm = fertig => {
    const [l, r] = je.map((m, i) => [...(fertig ? m : new Map([...alt[i], ...m])).values()]);
    orte = [...l, ...ohneDubletten(l, r)].filter(o => o.evses.length);
    betreiberListe(); zeichne();
  };
  if (!erzwingen) melde('Ladesäulen werden geladen …');
  try {
    const erste = await Promise.all(QUELLEN.map(q => standorte(w, q, signal)));
    const zuViele = erste.some(s => s.total_count > s.items.length), merken = () => erste.forEach((s, i) => s.items.map(ort).forEach(o => je[i].set(o.id, o)));
    merken();
    if (!zuViele || !erzwingen) uebernimm(!zuViele);
    if (zuViele) {
      let zuletzt = Date.now();
      if (!erzwingen) melde(`${orte.length} Ladestandorte, weitere werden geladen …`);
      await alleKacheln(w, signal, (q, l) => {
        const m = je[QUELLEN.indexOf(q)]; for (const o of l) m.set(o.id, o);
        if (erzwingen || Date.now() - zuletzt < 1500) return;
        uebernimm(); zuletzt = Date.now(); melde(`${orte.length} Ladestandorte, weitere werden geladen …`);
      });
      merken(); uebernimm(true);
    }
    geladen = { b: w }; fehlende();
    if (!orte.length) melde('In diesem Ausschnitt sind keine Ladesäulen gemeldet.');
    else if (!marker.size) melde('Keine Säule passt zu Deinen Filtern.');
    else melde('');
  } catch (e) {
    if (e.name !== 'AbortError') melde(navigator.onLine ? 'Die Ladedaten sind gerade nicht erreichbar. Neuer Versuch in einer Minute.' : 'Keine Internetverbindung.');
  } finally { if (laeuft?.signal === signal) laeuft = null; }
}
// preise.json bringt die Preise mit. Neue Tarife (andere ID) kommen live dazu, höchstens alle 30 Minuten, weil die API stark drosselt.
let nachgeladen = 0;
async function ladePreise() {
  const mit = await fetch('preise.json').then(r => r.ok ? r.json() : {}).catch(() => ({}));
  preise = { ...mit, ...lies('preise', {}) }; preiseDa = true; zeichne(); fehlende();
}
async function fehlende() {
  if (!preiseDa || Date.now() - nachgeladen < 30 * 6e4 || !orte.some(o => o.evses.some(e => e.anschluesse.some(a => a.tarife.some(t => !(t in preise)))))) return;
  nachgeladen = Date.now();
  try {
    const neu = {};
    for (let von = 0, gesamt = 1; von < gesamt; von += SEITE) {
      const s = await hole(`/ocpi/3.0/tariffs?limit=${SEITE}&offset=${von}`);
      gesamt = s.total_count;
      for (const t of s.items) { const k = t.source + '|' + t.original_id; if (!(k in preise)) neu[k] = spontanpreis(t); }
      Object.assign(preise, neu);
    }
    merke('preise', { ...lies('preise', {}), ...neu });
  } catch { /* betroffene Säulen zeigen "kein Preis gemeldet", nächster Versuch in 30 Minuten */ }
  zeichne();
}
const ladeQuellen = () => hole('/v1/sources?limit=100').then(s => { quellen = Object.fromEntries(s.items.map(q => [q.uid, q])); if (offen?.art === 'ort') fuelleOrt(); }).catch(() => {});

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
  erneuere(id); $('#sheet-titel').focus({ preventScroll: true });
  const o = orte.find(o => o.id === id), p = map.latLngToContainerPoint([o.lat, o.lon]);
  // Säule in den freien Teil der Karte rücken: unter die Suche, über bzw. neben das Sheet
  const oben = $('#oben').offsetHeight, unten = breit.matches ? innerHeight : innerHeight - hoehe() + y, rechts = innerWidth - (breit.matches ? sheet.offsetWidth + 16 : 0);
  map.panBy([p.x < 70 || p.x > rechts - 70 ? p.x - rechts / 2 : 0, p.y < oben + 55 || p.y > unten - 15 ? p.y - (oben + unten) / 2 - 25 : 0]);
}
function erneuere(id) { const o = orte.find(o => o.id === id), m = marker.get(id); if (!o || !m) return; if (!m.setIcon) return setze(o, m.options.info); m.setIcon(icon(o, m.options.info)); m.setZIndexOffset(offen?.id === id ? 5000 : m.options.info.schild ? 1000 : 0); }
function fuelleOrt() {
  const o = orte.find(o => o.id === offen.id); if (!o) return;
  const z = zaehle(o.evses), alle = angeboteFuer(o, {}), q = quellen[o.quelle], live = o.quelle !== 'bnetza_api';
  const stand = q?.realtime_data_updated_at, alt = stand && Date.now() - new Date(stand) > 36e5;
  const typen = ['AC', 'DC'].filter(t => o.evses.some(e => e.anschluesse.some(a => a.typ === t)));
  const gruppen = new Map();
  for (const e of o.evses) for (const a of e.anschluesse) {
    const k = `${a.typ}, ${a.stecker}|${a.kw}`; if (!gruppen.has(k)) gruppen.set(k, { a, e: [] }); gruppen.get(k).e.push(e);
  }
  const meineOhne = meineKarten().filter(k => k.fremd && !alle.some(a => a.karte?.id === k.id));
  $('#sheet-titel').textContent = o.betreiber;
  inhalt.innerHTML = `
    <div class="held"><p>${esc(o.adresse)}${ich ? `<br><span class="leise">${km(meter(ich, o))} Luftlinie entfernt</span>` : ''}</p>
    ${z.unbekannt === o.evses.length ? '' : `<div class="stand"><strong>${z.frei} von ${o.evses.length} frei</strong>${stand && !alt ? `<span class="leise">Stand ${uhr(stand)} Uhr</span>` : ''}</div>`}
    <div class="balken" aria-hidden="true">${['frei', 'belegt', 'defekt', 'unbekannt'].map(k => `<i class="${k}"></i>`.repeat(Math.min(z[k], 40))).join('')}</div>
    <div class="lage">${lageText(z, o.evses.length)}</div>
    ${alt ? `<p class="warn">${svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>')}<span>Status evtl. veraltet, Stand ${uhr(stand)} Uhr</span></p>` : ''}
    <div class="start"><a class="haupt" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${o.lat},${o.lon}">${svg('<path d="M20.5 3.5L3.5 10.5l7 3 3 7z"/>')}Route starten</a>${alle[0] ? `<span><span class="preis ${alle[0].karte ? 'eigene' : ''}">${preistext(alle[0])} €</span><span class="leise">${esc(wer(alle[0]))}, pro kWh</span></span>` : ''}</div></div>
    ${typen.map(t => { const l = alle.filter(a => a.typ === t); return `<h3>Preise ${t} pro kWh</h3>${l.length ? `<ul class="zeilen">${l.map((a, i) => `<li class="${a.karte ? 'eigene' : ''} ${i ? '' : 'best'}">
      <strong>${a.karte ? esc(a.karte.name) : 'Spontan, ohne Vertrag'}</strong><span class="preis">${preistext(a)} €</span>
      <span class="leise">${[a.unklar && 'MwSt.-Angabe fehlt in der Quelle', a.ab && 'Mindestpreis, dieser Standort kann teurer sein', a.karte?.hinweis, a.karte?.gebuehr && `Grundgebühr ${euro(a.karte.gebuehr)} € im Monat`, ...(a.extras || []).map(x => 'zusätzlich ' + x)].filter(Boolean).map(esc).join('<br>')}</span></li>`).join('')}</ul>`
      : `<p class="leise">${preiseDa ? 'Für diese Säule ist kein Preis gemeldet.' : 'Preise werden geladen …'}</p>`}`; }).join('')}
    ${meineOhne.length ? `<h3>Deine übrigen Karten</h3><p class="leise">Ob diese Säule sie annimmt, steht nicht in den offenen Daten. Bitte in der App des Anbieters prüfen.</p><ul class="zeilen">${meineOhne.map(k => `<li><strong>${esc(k.name)}</strong><span class="leise">Bei anderen Betreibern: ${esc(k.fremd)}</span></li>`).join('')}</ul>` : ''}
    ${gewaehlt.size ? '' : '<p><button type="button" class="haupt" data-karten>Ladekarten wählen</button></p>'}
    <h3>Anschlüsse</h3><ul class="zeilen anschluesse">${[...gruppen.values()].sort((a, b) => b.a.kw - a.a.kw).map(({ a, e }) => `<li><span class="bild">${svg(a.typ === 'DC' ? '<path d="M13 3L6 13.5h5L10.5 21 18 10.5h-5z"/>' : '<path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4"/>')}</span><strong>${e.length} × ${esc(a.stecker)}</strong><span class="preis">${a.kw || '?'} <small>kW ${a.typ}</small></span><span class="leise lage">${lageText(zaehle(e), e.length)}</span></li>`).join('')}</ul>
    <h3>Gut zu wissen</h3><p>${[o.immerOffen === true && 'Rund um die Uhr geöffnet.', o.immerOffen === false && 'Eingeschränkte Öffnungszeiten.', o.karteZahlbar && 'Zahlung mit Bankkarte am Gerät möglich.'].filter(Boolean).join(' ') || 'Keine weiteren Angaben gemeldet.'}</p>
    <p class="leise">${live ? `Live-Daten${stand ? `, Stand ${uhr(stand)} Uhr` : ''}` : 'Eintrag aus dem Ladesäulenregister der Bundesnetzagentur, ohne Live-Status'}. Kartenpreise: Stand ${STAND}. Es gilt immer der Preis, den Säule oder App vor dem Start anzeigen.</p>`;
}

/* Liste */
function fuelleListe() {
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
function netzText(k) {
  const gleich = new Map(); // Netze mit demselben Preis zusammenfassen
  for (const alt of k.netz) {
    const n = alt.neu && heute() >= alt.neu.ab ? { ...alt, ...alt.neu, ab: false } : alt, ab = n.ab ? 'ab ' : '';
    const preis = n.ac && n.ac === n.dc && !n.dc50 && !n.hpc ? `AC und DC ${ab}${euro(n.ac)} €` : [n.ac && `AC ${ab}${euro(n.ac)} €`, n.dc && `DC ${ab}${n.dc50 ? euro(n.dc50) + '–' : ''}${euro(n.dc)}${n.hpc ? '–' + euro(n.hpc) : ''} €`].filter(Boolean).join(', ');
    gleich.set(preis, [...(gleich.get(preis) || []), n.op.netz || n.op]);
  }
  return [...gleich].map(([preis, netze]) => `${preis} bei ${netze.join(', ')}`).join('\n');
}
function wahl(k) {
  return `<label class="wahl"><input type="checkbox" value="${esc(k.id)}" ${gewaehlt.has(k.id) ? 'checked' : ''}><span><strong>${esc(k.name)}</strong><span class="leise">${esc(netzText(k))}${k.eigen ? '' : `<br>${k.gebuehr ? euro(k.gebuehr) + ' € im Monat' : 'Ohne Grundgebühr'}`}${k.hinweis ? '<br>' + esc(k.hinweis) : ''}</span></span>
    ${k.eigen ? `<button type="button" class="weg" data-weg="${esc(k.id)}" aria-label="${esc(k.name)} entfernen">Entfernen</button>` : ''}</label>`;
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
$('#liste').onclick = () => { oeffne({ art: 'liste' }, 'halb'); fuelleListe(); $('#sheet-titel').focus({ preventScroll: true }); };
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
  const namen = new Set(orte.map(o => o.betreiber)); if (f.betreiber) namen.add(f.betreiber);
  $('#betreiber').innerHTML = '<option value="">Alle Betreiber</option>' + [...namen].sort((a, b) => a.localeCompare(b, 'de')).map(b => `<option>${esc(b)}</option>`).join('');
  $('#betreiber').value = f.betreiber || '';
}
function filterStand() {
  document.querySelectorAll('[data-typ]').forEach(b => b.setAttribute('aria-pressed', f.typ === b.dataset.typ));
  $('#frei').setAttribute('aria-pressed', !!f.frei); $('#kw').value = f.kw || 0;
  $('#kw').classList.toggle('an', !!f.kw); $('#betreiber').classList.toggle('an', !!f.betreiber);
}
function filterNeu() { merke('filter', f); filterStand(); zeichne(); if (orte.length) melde(marker.size ? '' : 'Keine Säule passt zu Deinen Filtern.'); }
document.querySelectorAll('[data-typ]').forEach(b => { b.onclick = () => { f.typ = f.typ === b.dataset.typ ? '' : b.dataset.typ; filterNeu(); }; });
$('#frei').onclick = () => { f.frei = !f.frei; filterNeu(); };
$('#kw').onchange = e => { f.kw = +e.target.value; filterNeu(); };
$('#betreiber').onchange = e => { f.betreiber = e.target.value; filterNeu(); };
$('#suche').onsubmit = async e => {
  e.preventDefault(); const q = $('#ort').value.trim(); if (!q) return;
  try {
    const r = await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=de&accept-language=de&q=' + encodeURIComponent(q));
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const [t] = await r.json(); if (!t) { melde('Ort nicht gefunden. Versuche es mit Postleitzahl oder Straße und Stadt.', 6000); return; }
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
const auffrischen = () => { if (!document.hidden && !laeuft && map.getZoom() >= MIN_ZOOM) { lade(true); ladeQuellen(); } };
setInterval(auffrischen, 60000);
document.addEventListener('visibilitychange', auffrischen); addEventListener('online', auffrischen);

if (history.state?.sheet) history.replaceState(null, '');
filterStand(); knopf(); ladePreise(); lade(); ladeQuellen();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
