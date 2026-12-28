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
    status: STATUS[e.status] || 'unbekannt',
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

export function meter(a, b) {
  const r = Math.PI / 180, x = (b.lon - a.lon) * r * Math.cos((a.lat + b.lat) / 2 * r), y = (b.lat - a.lat) * r;
  return Math.hypot(x, y) * 6371000;
}

/** Registereinträge weglassen, die dieselbe Säule wie ein Live-Eintrag beschreiben */
export const ohneDubletten = (live, register) =>
  register.filter(r => !live.some(l => l.evses.length === r.evses.length && Math.abs(l.lat - r.lat) < .001 && meter(l, r) < 30));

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
    for (const t of a.tarife) if (preise[t]) add(`|${a.typ}|${t}`, { ...preise[t], typ: a.typ, kw: a.kw });
  }
  return [...liste.values()].sort((a, b) => a.v - b.v || !!b.karte - !!a.karte);
}

export const preistext = p => (p.ab ? 'ab ' : p.unklar ? 'ca. ' : '') + (p.min < p.v ? euro(p.min) + '–' : '') + euro(p.v) + (p.plus ? '+' : '');

export function zaehle(evses) {
  const z = { frei: 0, belegt: 0, defekt: 0, unbekannt: 0 };
  for (const e of evses) z[e.status]++;
  return z;
}
