// Reine Rechenlogik ohne DOM, getestet in test/core.test.mjs
export const euro = v => v.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const rund = v => Math.round(v * 100) / 100;
const STECKER = { IEC_62196_T2: 'Typ 2', IEC_62196_T2_COMBO: 'CCS', CHADEMO: 'CHAdeMO', DOMESTIC_F: 'Schuko', IEC_62196_T1: 'Typ 1',
  TESLA_S: 'Tesla', TESLA_R: 'Tesla' };
const STATUS = { AVAILABLE: 'frei', CHARGING: 'belegt', BLOCKED: 'belegt', RESERVED: 'belegt', OUTOFORDER: 'defekt', INOPERATIVE: 'defekt' };
const BETREIBER = { ENBW: 'EnBW', 'DE*EWE': 'EWE Go' };

function brutto(p) {
  if (p.tax_included !== false) return p.price;
  const satz = (p.taxes || []).reduce((s, t) => s + Number(t.percentage || 0), 0);
  // Die Quellen liefern 19 oder 0.19; ohne Angabe gilt in Deutschland der Regelsatz
  const pct = p.taxes?.length ? (satz < 1 ? satz * 100 : satz) : 19;
  return p.price * (1 + pct / 100);
}

/** OCPI-Tarif → Spontanpreis inkl. MwSt. oder null, wenn kein plausibler kWh-Preis gemeldet ist */
export function spontanpreis(tarif) {
  if (tarif.currency !== 'EUR') return null;
  const kwh = [], extras = new Set(); let plus = false, unklar = false;
  for (const e of tarif.elements || []) for (const p of e.price_components || []) {
    const v = brutto(p), min = Math.round((e.restrictions?.min_duration || 0) / 60);
    if (p.type === 'ENERGY') { kwh.push(rund(v)); unklar ||= p.tax_included == null; }
    else if (!(v > 0)) continue;
    else if (p.type === 'FLAT') { extras.add(`${euro(v)} € je Ladevorgang`); plus = true; }
    else if (p.type === 'TIME' || p.type === 'PARKING_TIME') {
      extras.add(`${euro(v / 60)} € pro Minute${min ? ` ab ${min} Minuten` : p.type === 'PARKING_TIME' ? ' nach dem Laden' : ''}`);
      if (!min && p.type === 'TIME') plus = true;
    }
  }
  const min = Math.min(...kwh), max = Math.max(...kwh);
  // Einzelne Betreiber melden 0,00 oder 0,01 €: als Preis nicht glaubwürdig
  if (!kwh.length || min < .05 || max > 3) return null;
  return { min, v: max, plus, unklar, extras: [...extras] };
}

export function ort(l) {
  const op = l.operator?.name || '';
  const evses = (l.charging_pool || []).flatMap(s => (s.evses || []).filter(e => e.status !== 'REMOVED' && e.status !== 'PLANNED').map(e => ({
    status: STATUS[e.status] || 'unbekannt', seit: Date.parse(e.status_last_updated) || 0,
    anschluesse: (e.connectors || []).map(c => ({
      typ: c.power_type === 'DC' ? 'DC' : 'AC', kw: Math.round((c.max_electric_power || 0) / 1000),
      stecker: STECKER[c.standard] || c.standard || 'Unbekannt', tarife: (c.tariff_ids || []).map(t => l.source + '|' + t),
    })),
  })));
  return { id: l.id, betreiber: BETREIBER[op] || op || 'Unbekannter Betreiber', op, name: l.name || '', quelle: l.source,
    adresse: [l.address, [l.postal_code, l.city].filter(Boolean).join(' ')].filter(Boolean).join(', '),
    lat: +l.coordinates.lat, lon: +l.coordinates.lon, immerOffen: l.opening_times?.twentyfourseven,
    karteZahlbar: (l.charging_pool || []).some(s => (s.capabilities || []).some(c => /CARD_PAYABLE|CONTACTLESS|PED_TERMINAL/.test(c))), evses };
}

const MIN = 6e4, TAG = 1440 * MIN;
/** Liefert die Quelle gerade Live-Daten? zeit = letzte Meldung der Quelle */
export const quelleFrisch = (zeit, jetzt) => !!zeit && jetzt - Date.parse(zeit) < 30 * MIN;
/**
 * Nur nachweislich aktuelle Status zeigen, alles andere wird 'unbekannt'. geladen = wann die App den Status geholt hat.
 * seit ist der letzte Statuswechsel, nicht das Alter der Meldung: eine freie Säule darf lange frei sein.
 * Annahme: länger als einen Tag belegt oder 30 Tage ohne jeden Wechsel frei heißt, die Säule meldet sich nicht mehr.
 */
export function nurAktuell(o, quellzeit, geladen, jetzt) {
  const ok = quelleFrisch(quellzeit, jetzt) && jetzt - geladen < 10 * MIN;
  const tot = e => !ok || e.seit && (e.status === 'belegt' && jetzt - e.seit > TAG || e.status === 'frei' && jetzt - e.seit > 30 * TAG);
  return o.evses.some(tot) ? { ...o, evses: o.evses.map(e => tot(e) ? { ...e, status: 'unbekannt' } : e) } : o;
}

export function meter(a, b) {
  const r = Math.PI / 180, x = (b.lon - a.lon) * r * Math.cos((a.lat + b.lat) / 2 * r), y = (b.lat - a.lat) * r;
  return Math.hypot(x, y) * 6371000;
}

/** Registereinträge weglassen, die dieselbe Säule wie ein Live-Eintrag beschreiben */
export const ohneDubletten = (live, register) =>
  register.filter(r => !live.some(l => l.evses.length === r.evses.length && Math.abs(l.lat - r.lat) < .001 && meter(l, r) < 30));

/** Manche Betreiber melden jeden Ladepunkt als eigenen Standort: gleiche Stelle und gleicher Betreiber werden ein Standort */
export function zusammen(orte) {
  const g = new Map();
  for (const o of orte) {
    const k = `${o.betreiber}|${o.lat.toFixed(4)}|${o.lon.toFixed(4)}`, da = g.get(k);
    g.set(k, da ? { ...da, evses: [...da.evses, ...o.evses], karteZahlbar: da.karteZahlbar || o.karteZahlbar } : o);
  }
  return [...g.values()];
}
/** Live-Standorte und dazu die Registereinträge, die live nicht vorkommen */
export function standorte(live, register) {
  const l = zusammen(live);
  return [...l, ...ohneDubletten(l, zusammen(ohneDubletten(live, register)))];
}

const passt = (a, f) => (!f.typ || a.typ === f.typ) && a.kw >= (f.kw || 0);

/** Ladepunkte des Standorts, die zum Filter passen */
export const treffer = (o, f) => f.betreiber && !o.betreiber.toLowerCase().includes(f.betreiber.toLowerCase()) ? [] :
  o.evses.filter(e => (!f.frei || e.status === 'frei') && e.anschluesse.some(a => passt(a, f)));

export function kartenpreis(karte, op, typ, kw, heute) {
  const n = karte.netz.find(n => typeof n.op === 'string' ? n.op && op.toLowerCase().includes(n.op.toLowerCase()) : n.op.test(op));
  if (!n) return null;
  const p = n.neu && heute >= n.neu.ab ? { ...n, ...n.neu, ab: false } : n;
  const v = typ === 'AC' ? p.ac : kw >= 150 && p.hpc ? p.hpc : kw <= 50 && p.dc50 ? p.dc50 : p.dc;
  return v ? { v, min: v, ab: n.ab, plus: n.plus } : null;
}

/**
 * Spontanpreise eines Anschlusses. e-clearing.net meldet je Betreiber zwei Preise an jedem Anschluss, ohne zu sagen, welcher wofür gilt.
 * Annahme: AC der niedrigere, DC der höhere. Bei SWM und SWU stimmt das genau mit den veröffentlichten Ad-hoc-Preisen überein.
 */
function spontan(a, preise) {
  const paar = a.tarife.length === 2 && a.tarife[0].startsWith('datex2_e_clearing_net|');
  if (paar && a.tarife.some(t => preise[t] === undefined)) return []; // erst zuordnen, wenn beide bekannt sind
  const p = a.tarife.map(t => preise[t]).filter(Boolean).sort((x, y) => x.v - y.v);
  return paar && p.length === 2 && p[0].v < p[1].v ? [{ ...p[a.typ === 'AC' ? 0 : 1], paar: [p[0].v, p[1].v] }] : p;
}

/** Alle Preise des Standorts, günstigster zuerst. Bei Gleichstand gewinnt die eigene Karte. */
export function angebote(o, karten, preise, f, heute) {
  const liste = new Map();
  const add = (key, a) => { const alt = liste.get(key); if (!alt || a.v < alt.v) liste.set(key, a); };
  for (const e of treffer(o, f)) for (const a of e.anschluesse) {
    if (!passt(a, f)) continue;
    for (const k of karten) {
      const p = kartenpreis(k, o.op, a.typ, a.kw, heute) || (o.op !== o.betreiber && kartenpreis(k, o.betreiber, a.typ, a.kw, heute));
      if (p) add(`${k.id}|${a.typ}|${p.v}`, { ...p, karte: k, typ: a.typ, kw: a.kw });
    }
    // Gleiche Preise unter verschiedenen Kennungen sind für Kunden ein Angebot. punkte und kws zeigen, wo es gilt
    for (const p of spontan(a, preise)) {
      const key = `|${a.typ}|${JSON.stringify(p)}`;
      if (!liste.has(key)) liste.set(key, { ...p, typ: a.typ, kw: a.kw, punkte: new Set(), kws: new Set() });
      liste.get(key).punkte.add(e); liste.get(key).kws.add(a.kw);
    }
  }
  return [...liste.values()].sort((a, b) => a.v - b.v || !!b.karte - !!a.karte);
}

export const preistext = p => (p.ab ? 'ab ' : p.unklar ? 'ca. ' : '') + (p.min < p.v ? euro(p.min) + '–' : '') + euro(p.v) + (p.plus ? '+' : '');

export function zaehle(evses) {
  const z = { frei: 0, belegt: 0, defekt: 0, unbekannt: 0 };
  for (const e of evses) z[e.status]++;
  return z;
}

/* Mitgelieferte Standorte (daten/, erzeugt von scripts/standorte.mjs) */
/** Kachelnummer im üblichen Karten-Raster (Web Mercator) */
export function kachelXY(lat, lon, z) {
  const n = 2 ** z, r = lat * Math.PI / 180;
  return [Math.floor((lon + 180) / 360 * n), Math.floor((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2 * n)];
}
export const kachelNr = (o, z) => kachelXY(o.lat, o.lon, z).join('-');

/** Grobes Rechteck um Deutschland, sortiert falsch gemeldete Koordinaten aus */
export const imLand = o => o.lat > 47.2 && o.lat < 55.1 && o.lon > 5.8 && o.lon < 15.1;

/** Registereintrag kompakt: gleiche Ladepunkte zusammengefasst, Adresse und Betreiber im Klartext */
export function packeOrt(o) {
  const g = new Map();
  for (const e of o.evses) { const k = JSON.stringify(e.anschluesse.map(a => [a.typ === 'DC' ? 1 : 0, a.stecker, a.kw])); g.set(k, (g.get(k) || 0) + 1); }
  return [o.id, o.op, o.adresse, +o.lat.toFixed(5), +o.lon.toFixed(5), (o.immerOffen ? 1 : 0) + (o.karteZahlbar ? 2 : 0), [...g].map(([k, n]) => [n, JSON.parse(k)])];
}
export const entpackeOrt = ([id, op, adresse, lat, lon, merkmale, punkte]) => ({
  id, op, betreiber: BETREIBER[op] || op || 'Unbekannter Betreiber', name: '', quelle: 'bnetza_api', adresse, lat, lon, immerOffen: !!(merkmale & 1), karteZahlbar: !!(merkmale & 2),
  evses: punkte.flatMap(([n, a]) => Array.from({ length: n }, () => ({ status: 'unbekannt', seit: 0, anschluesse: a.map(([dc, stecker, kw]) => ({ typ: dc ? 'DC' : 'AC', kw, stecker, tarife: [] })) }))),
});

/** Übersicht: je Standort fünf Zahlen, Koordinaten als Abstand zum Vorgänger (rund 10 m genau) */
export function packeUebersicht(orte) {
  const op = [], nr = new Map(), d = []; let x = 0, y = 0;
  const zeilen = orte.map(o => {
    if (!nr.has(o.betreiber)) { nr.set(o.betreiber, op.length); op.push(o.betreiber); }
    const kw = t => Math.max(0, ...o.evses.flatMap(e => e.anschluesse.filter(a => a.typ === t).map(a => a.kw || 1)));
    return [Math.round(o.lat * 1e4), Math.round(o.lon * 1e4), nr.get(o.betreiber), kw('AC'), kw('DC')];
  }).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  for (const [a, b, ...rest] of zeilen) { d.push(a - x, b - y, ...rest); x = a; y = b; }
  return { op, d };
}
export function entpackeUebersicht({ op, d }) {
  const l = []; let x = 0, y = 0;
  for (let i = 0; i < d.length; i += 5) { x += d[i]; y += d[i + 1]; l.push({ lat: x / 1e4, lon: y / 1e4, betreiber: op[d[i + 2]], ac: d[i + 3], dc: d[i + 4] }); }
  return l;
}
export const trefferUebersicht = (o, f) => (!f.betreiber || o.betreiber.toLowerCase().includes(f.betreiber.toLowerCase())) &&
  (f.typ === 'AC' ? o.ac : f.typ === 'DC' ? o.dc : Math.max(o.ac, o.dc)) >= Math.max(1, f.kw || 0);

/** Fasst Punkte zusammen, die in dasselbe Feld fallen. pos liefert Bildschirmkoordinaten. */
export function haufen(orte, pos, feld = 76) {
  const g = new Map();
  for (const o of orte) {
    const p = pos(o), k = `${Math.floor(p.x / feld)},${Math.floor(p.y / feld)}`, h = g.get(k) || { n: 0, lat: 0, lon: 0, x: 0, y: 0 };
    h.n++; h.lat += o.lat; h.lon += o.lon; h.x += p.x; h.y += p.y; g.set(k, h);
  }
  // Der größere Haufen schluckt Nachbarn, die er sonst überdecken würde
  const l = [];
  for (const h of [...g.values()].map(h => ({ n: h.n, lat: h.lat / h.n, lon: h.lon / h.n, x: h.x / h.n, y: h.y / h.n })).sort((a, b) => b.n - a.n)) {
    const nah = l.find(q => Math.hypot(q.x - h.x, q.y - h.y) < 60);
    if (nah) nah.n += h.n; else l.push(h);
  }
  return l.map(({ n, lat, lon }) => ({ n, lat, lon }));
}
