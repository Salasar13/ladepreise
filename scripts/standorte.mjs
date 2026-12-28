// Baut daten/: Übersicht aller Standorte (u, Kacheln Zoom 7) und das Säulenregister (r, Kacheln Zoom 10).
// So fragt die App die Schnittstelle nur noch nach Live-Daten sichtbarer Säulen. Läuft wöchentlich als GitHub-Aktion.
import { mkdir, rm, rename, writeFile } from 'node:fs/promises';
import { ort, ohneDubletten, zusammen, imLand, packeOrt, packeUebersicht, kachelNr } from '../core.js';

const API = 'https://api.mobidata-bw.de/ocpdb/api/public', warte = ms => new Promise(f => setTimeout(f, ms));
async function hole(pfad) {
  for (let versuch = 0; ; versuch++) {
    const r = await fetch(API + pfad, { signal: AbortSignal.timeout(60000) }).catch(e => ({ status: e.name }));
    if (r.ok) return r.json();
    if (versuch > 12) throw new Error(`${r.status} bei ${pfad}`);
    await warte(Math.min(60000, 3000 * 2 ** versuch));
  }
}
async function alle(filter) {
  const m = new Map();
  for (let von = 0, gesamt = 1; von < gesamt; von += 400) {
    const s = await hole(`/ocpi/3.0/locations?${filter}&limit=400&offset=${von}`); gesamt = s.total_count;
    for (const l of s.items) if (l.country === 'DEU' && l.coordinates) { const o = ort(l); if (o.evses.length && imLand(o)) m.set(o.id, o); }
    if (von % 8000 === 0) console.log(filter, von, '/', gesamt);
  }
  return [...m.values()];
}
// Weitergeben nur, was eine offene Lizenz hat. Alles andere zeigt die App live beim Heranzoomen.
const offen = (await hole('/v1/sources?limit=100')).items.filter(q => /^cc-(zero|by\/)/.test(q.attribution_license || '')).map(q => q.uid);
const [register, liveAlle] = await Promise.all([alle('source_uid=bnetza_api'), alle('exclude_source_uid=bnetza_api')]);
const live = liveAlle.filter(o => offen.includes(o.quelle));
if (register.length < 40000 || live.length < 30000) throw new Error(`Nur ${register.length} + ${live.length} Standorte, daten/ bleibt unverändert`);

const liveOrte = zusammen(live);
const fach = (la, lo) => `${la},${lo}`, nah = new Map();
for (const l of new Set([...live, ...liveOrte])) { const k = fach(Math.floor(l.lat * 1000), Math.floor(l.lon * 1000)); nah.set(k, [...(nah.get(k) || []), l]); }
const einmalig = register.filter(r => {
  const la = Math.floor(r.lat * 1000), lo = Math.floor(r.lon * 1000), l = [];
  for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) l.push(...(nah.get(fach(la + i, lo + j)) || []));
  return ohneDubletten(l, [r]).length;
});
const gruppen = (orte, z) => { const g = new Map(); for (const o of orte) { const k = kachelNr(o, z); g.set(k, [...(g.get(k) || []), o]); } return [...g].sort(([a], [b]) => a < b ? -1 : 1); };
const ziel = new URL('../daten/', import.meta.url), neu = new URL('../daten-neu/', import.meta.url);
await rm(neu, { recursive: true, force: true }); await mkdir(new URL('u/', neu), { recursive: true }); await mkdir(new URL('r/', neu), { recursive: true });
const uebersicht = [...liveOrte, ...zusammen(einmalig)], u = gruppen(uebersicht, 7), r = gruppen(register, 10);
for (const [k, l] of u) await writeFile(new URL(`u/${k}.json`, neu), JSON.stringify(packeUebersicht(l)));
for (const [k, l] of r) await writeFile(new URL(`r/${k}.json`, neu), '[\n' + l.sort((a, b) => a.id - b.id).map(o => JSON.stringify(packeOrt(o))).join(',\n') + '\n]\n');
await writeFile(new URL('stand.json', neu), JSON.stringify({ stand: new Date().toISOString().slice(0, 10), u: u.map(([k]) => k), r: r.map(([k]) => k) }));
await rm(ziel, { recursive: true, force: true }); await rename(neu, ziel);
console.log(`${register.length} Register, ${live.length} live, ${uebersicht.length} in der Übersicht, ${u.length} + ${r.length} Kacheln`);
