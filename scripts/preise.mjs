// Holt alle Spontantarife und schreibt preise.json. Tarif-IDs sind Fingerabdrücke des Inhalts, alte Einträge werden daher nie falsch.
import { readFile, writeFile } from 'node:fs/promises';
import { spontanpreis } from '../core.js';

// GitHub startet geplante Läufe oft Stunden zu spät. Darum gibt es viele Termine, und der erste nach 3 Uhr erledigt den Tag.
const berlin = d => new Date(d).toLocaleString('sv', { timeZone: 'Europe/Berlin' }), datei = new URL('../preise.json', import.meta.url);
if (process.argv[2] === 'geplant') {
  const jetzt = berlin(Date.now()), alt = JSON.parse(await readFile(datei))._stand;
  if (jetzt.slice(11, 13) < '03' || alt && berlin(alt).slice(0, 10) === jetzt.slice(0, 10)) { console.log('Heute nichts zu tun'); process.exit(); }
}
const API = 'https://api.mobidata-bw.de/ocpdb/api/public/ocpi/3.0/tariffs', preise = {};
for (let von = 0, gesamt = 1, versuch = 0; von < gesamt;) {
  const r = await fetch(`${API}?limit=400&offset=${von}`);
  if (r.status === 429 && versuch++ < 20) { await new Promise(f => setTimeout(f, 15000)); continue; }
  if (!r.ok) throw new Error(`HTTP ${r.status} bei offset ${von}`);
  const s = await r.json(); gesamt = s.total_count; von += 400; versuch = 0;
  for (const t of s.items) preise[t.source + '|' + t.original_id] = spontanpreis(t);
}
const n = Object.values(preise).filter(Boolean).length;
if (n < 500) throw new Error(`Nur ${n} Preise erhalten, preise.json bleibt unverändert`);
await writeFile(datei, `{\n"_stand":"${new Date().toISOString().slice(0, 16)}Z",\n` + Object.entries(preise).sort(([a], [b]) => a < b ? -1 : 1).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n') + '\n}\n');
console.log(`${n} Preise, ${Object.keys(preise).length} Tarife`);
