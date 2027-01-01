import test from 'node:test';
import assert from 'node:assert/strict';
import { spontanpreis, ort, ohneDubletten, standorte, nurAktuell, treffer, kartenpreis, angebote, preistext, zaehle, meter, kachelNr, packeOrt, entpackeOrt, packeUebersicht, entpackeUebersicht, trefferUebersicht, haufen } from '../core.js';
import { TARIFE, STAND } from '../tarife.js';

const T = (...pc) => ({ currency: 'EUR', elements: pc.map(([type, price, o = {}, restrictions]) => ({ price_components: [{ type, price, ...o }], restrictions })) });
const netto = { tax_included: false, taxes: [{ name: 'VAT', percentage: '19' }] };
const karte = id => TARIFE.find(t => t.id === id);
const loc = (source, op, evses, lat = 50) => ort({ id: '1', source, operator: { name: op }, coordinates: { lat, lon: 9 }, charging_pool: [{ evses }] });
const evse = (status, power_type, kw, tariff_ids) => ({ status, connectors: [{ power_type, max_electric_power: kw * 1000, standard: 'IEC_62196_T2', tariff_ids }] });

test('Spontanpreis: MwSt. als 19, 0.19, inklusive, ohne Satz und ohne Angabe', () => {
  assert.equal(spontanpreis(T(['ENERGY', .64705882, netto])).v, .77);
  assert.equal(spontanpreis(T(['ENERGY', .6639, { tax_included: false, taxes: [{ percentage: '0.190000000000000002' }] }])).v, .79);
  assert.equal(spontanpreis(T(['ENERGY', .5, { tax_included: true, taxes: [{ percentage: '19' }] }])).v, .5);
  assert.equal(spontanpreis(T(['ENERGY', .5, { tax_included: false }])).v, .6);
  const p = spontanpreis(T(['ENERGY', .5]));
  assert.equal(p.v, .5); assert.equal(p.unklar, true); assert.equal(preistext(p), 'ca. 0,50');
});
test('Spontanpreis: Zeit- und Startgebühren', () => {
  const p = spontanpreis(T(['ENERGY', .64705882, netto], ['TIME', 12.10084034, netto, { min_duration: 1800 }]));
  assert.deepEqual(p.extras, ['0,24 € pro Minute ab 30 Minuten']); assert.equal(p.plus, false);
  assert.equal(preistext(spontanpreis(T(['ENERGY', .4, netto], ['FLAT', 1, netto]))), '0,48+');
  assert.deepEqual(spontanpreis(T(['ENERGY', .4, netto], ['TIME', 0, netto])).extras, []);
});
test('Spontanpreis: mehrere kWh-Preise als Spanne, verglichen wird der höchste', () => {
  const p = spontanpreis(T(['ENERGY', .5, { tax_included: true }], ['ENERGY', .3, { tax_included: true }]));
  assert.equal(p.v, .5); assert.equal(preistext(p), '0,30–0,50');
});
test('Spontanpreis: unplausible oder fehlende Werte ergeben null', () => {
  for (const t of [T(['ENERGY', 0, netto]), T(['FLAT', 0, netto]), T(['ENERGY', 79]), { currency: 'CHF', elements: [] },
    { currency: 'EUR', elements: [{ price_components: [{ price: 0 }] }] }]) assert.equal(spontanpreis(t), null);
});
test('Kartenpreis: nur im passenden Netz, nach Leistung und Datum', () => {
  assert.equal(kartenpreis(karte('enbw-l'), 'ENBW', 'DC', 300, '2026-12-28').v, .37);
  assert.equal(kartenpreis(karte('enbw-l'), 'EnBW Ostwürttemberg DonauRies AG', 'DC', 300, '2026-12-28'), null);
  assert.equal(kartenpreis(karte('enbw-l'), 'IONITY', 'DC', 300, '2026-12-28'), null);
  assert.equal(kartenpreis(karte('aral-extra'), 'Aral pulse', 'DC', 50, '2026-12-28').v, .46);
  assert.equal(kartenpreis(karte('aral-extra'), 'Aral pulse', 'DC', 300, '2026-12-28').v, .54);
  assert.equal(kartenpreis(karte('adac'), 'Aral pulse', 'DC', 300, '2026-12-31').v, .55);
  assert.equal(kartenpreis(karte('adac'), 'Aral pulse', 'DC', 300, '2027-01-01').v, .52);
  assert.equal(preistext(kartenpreis(karte('adac'), 'Aral pulse', 'DC', 300, '2027-01-01')), '0,52');
  assert.equal(kartenpreis(karte('aral-extra'), 'Aral pulse', 'DC', 50, '2027-01-01').v, .43);
  assert.deepEqual([50, 149, 150, 300].map(kw => kartenpreis(karte('lidl'), 'Lidl', 'DC', kw, '2026-12-31').v), [.44, .44, .47, .47]);
  assert.equal(kartenpreis(karte('kaufland'), 'Kaufland', 'DC', 150, '2027-01-01').v, .45);
  assert.deepEqual(['IONITY', 'Berliner Stadtwerke GmbH', 'EnBW', 'Unbekannt'].map(op => kartenpreis(karte('maingau'), op, 'DC', 300, '2027-01-15')?.v), [.62, .62, .82, undefined]);
  assert.equal(preistext(kartenpreis(karte('ionity-power'), 'IONITY', 'DC', 350, '2026-12-28')), 'ab 0,41');
  assert.equal(kartenpreis(karte('ionity-power'), 'IONITY', 'AC', 22, '2026-12-28'), null);
  assert.equal(kartenpreis({ netz: [{ op: 'stadtwerke', ac: .4 }] }, 'Stadtwerke Stuttgart GmbH', 'AC', 22, '').v, .4);
  assert.equal(kartenpreis({ netz: [{ op: '', ac: .4 }] }, 'X', 'AC', 22, ''), null);
});
test('Angebote: günstigste Karte zuerst, Spontanpreis bleibt dabei, Gleichstand an die Karte', () => {
  const o = loc('q', 'ENBW', [evse('AVAILABLE', 'DC', 300, ['a'])]);
  const a = angebote(o, [karte('enbw-s'), karte('enbw-l'), karte('ionity-power')], { 'q|a': { v: .37, min: .37, extras: [] } }, {}, '2026-12-28');
  assert.deepEqual(a.map(x => x.karte?.name), ['EnBW L', undefined, 'EnBW S']);
  assert.deepEqual(angebote(o, [], {}, {}, ''), []);
});
test('Eigene Karte passt auch auf den angezeigten Betreibernamen', () => {
  const o = loc('q', 'DE*EWE', [evse('AVAILABLE', 'AC', 22)]);
  assert.equal(o.betreiber, 'EWE Go');
  assert.equal(angebote(o, [{ id: 'x', netz: [{ op: 'ewe go', ac: .3 }] }], {}, {}, '')[0].v, .3);
});
test('Filter: AC/DC, Leistung, frei, Betreiber', () => {
  const o = loc('q', 'ENBW', [evse('AVAILABLE', 'AC', 22), evse('CHARGING', 'DC', 300)]);
  assert.equal(treffer(o, {}).length, 2);
  assert.equal(treffer(o, { typ: 'DC' }).length, 1);
  assert.equal(treffer(o, { typ: 'DC', frei: true }).length, 0);
  assert.equal(treffer(o, { kw: 150 }).length, 1);
  assert.equal(treffer(o, { betreiber: 'enbw' }).length, 2);
  assert.equal(treffer(o, { betreiber: 'ionity' }).length, 0);
});
test('Status: Register ohne Live-Status ist unbekannt, Dubletten entfallen', () => {
  const live = loc('datex2_x', 'A', [evse('OUTOFORDER', 'AC', 22)]), reg = loc('bnetza_api', 'B', [evse('STATIC', 'AC', 22)]);
  assert.deepEqual(zaehle(reg.evses), { frei: 0, belegt: 0, defekt: 0, unbekannt: 1 });
  assert.equal(zaehle(live.evses).defekt, 1);
  assert.equal(ohneDubletten([live], [reg]).length, 0);
  assert.equal(ohneDubletten([live], [loc('bnetza_api', 'B', [evse('STATIC', 'AC', 22)], 50.01)]).length, 1);
  assert.ok(Math.abs(meter({ lat: 50, lon: 9 }, { lat: 50.01, lon: 9 }) - 1112) < 2);
});
test('Tarife: eindeutige IDs, plausible Preise und Gebühren', () => {
  assert.equal(new Set(TARIFE.map(k => k.id)).size, TARIFE.length);
  assert.match(STAND, /^\d{2}\.\d{2}\.\d{4}$/);
  for (const k of TARIFE) {
    assert.ok(k.anbieter && k.name && k.gebuehr >= 0 && k.gebuehr < 40 && k.netz.length, k.id);
    for (const n of k.netz) for (const p of [n, ...(n.neu ? [n.neu] : [])]) {
      assert.ok(p.ac || p.dc, k.id);
      for (const v of [p.ac, p.dc, p.dc50, p.hpc]) assert.ok(v === undefined || v >= .15 && v <= 1.2, `${k.id}: ${v}`);
      if (p.ab && p !== n) assert.match(p.ab, /^\d{4}-\d{2}-\d{2}$/, k.id);
    }
  }
});

test('Mitgelieferte Register-Säule: packen und entpacken verliert nichts', () => {
  const o = { ...loc('bnetza_api', 'EnBW', [evse('UNKNOWN', 'AC_3_PHASE', 22, []), evse('UNKNOWN', 'AC_3_PHASE', 22, []), evse('UNKNOWN', 'DC', 300, [])], 48.12345), adresse: 'Straße 1, 70182 Stuttgart' };
  const z = entpackeOrt(JSON.parse(JSON.stringify(packeOrt(o))));
  assert.deepEqual(z.evses, o.evses);
  assert.deepEqual([z.id, z.op, z.betreiber, z.adresse, z.lat, z.lon, z.quelle], [o.id, o.op, o.betreiber, o.adresse, o.lat, o.lon, o.quelle]);
});

test('Übersicht: Koordinaten, Betreiber und Filter bleiben erhalten', () => {
  const l = [loc('a', 'IONITY', [evse('AVAILABLE', 'DC', 350, [])], 52.5), loc('a', 'EnBW', [evse('AVAILABLE', 'AC_3_PHASE', 22, [])], 47.6001), loc('a', 'EnBW', [evse('AVAILABLE', 'DC', 0, [])], 50)];
  const z = entpackeUebersicht(JSON.parse(JSON.stringify(packeUebersicht(l))));
  assert.deepEqual(z.map(o => [o.lat, o.lon, o.ac, o.dc]), [[47.6001, 9, 22, 0], [50, 9, 0, 1], [52.5, 9, 0, 350]]);
  const n = f => z.filter(o => trefferUebersicht(o, f)).length;
  assert.deepEqual([n({}), n({ typ: 'AC' }), n({ typ: 'DC' }), n({ kw: 150 }), n({ betreiber: 'IONITY' }), n({ typ: 'AC', kw: 50 })], [3, 1, 2, 1, 1, 0]);
});

test('Haufen: nahe Punkte werden gezählt zusammengefasst, keiner geht verloren', () => {
  const h = haufen([{ lat: 1, lon: 1 }, { lat: 3, lon: 3 }, { lat: 500, lon: 1 }], o => ({ x: o.lon, y: o.lat }));
  assert.deepEqual(h, [{ n: 2, lat: 2, lon: 2 }, { n: 1, lat: 500, lon: 1 }]);
  // 74 und 78 liegen in verschiedenen Feldern, aber zu dicht für zwei Kreise
  assert.deepEqual(haufen([{ lat: 1, lon: 74 }, { lat: 1, lon: 78 }], o => ({ x: o.lon, y: o.lat })).map(h => h.n), [2]);
});

test('Kachelnummer im üblichen Kartenraster', () => assert.equal(kachelNr({ lat: 52.52, lon: 13.405 }, 10), '550-335'));

test('Einzeln gemeldete Ladepunkte werden ein Standort, Register-Doppel fällt weg', () => {
  const p = id => ({ ...loc('live', 'Ladenetz', [evse(id === '2' ? 'CHARGING' : 'AVAILABLE', 'AC', 22, [])]), id });
  const s = standorte([p('1'), p('2'), { ...p('3'), betreiber: 'Andere' }], [loc('bnetza_api', 'Stadtwerke', [evse('STATIC', 'AC', 22), evse('STATIC', 'AC', 22)])]);
  assert.deepEqual(s.map(o => [o.id, o.evses.length]), [['1', 2], ['3', 1]]);
});

test('Status nur, wenn er nachweislich aktuell ist', () => {
  const jetzt = Date.parse('2027-01-01T12:00:00Z'), vor = min => new Date(jetzt - min * 6e4).toISOString();
  const o = (s, min) => loc('x', 'X', [{ ...evse(s, 'AC', 22, []), status_last_updated: vor(min) }]);
  const s = (o, quelle, geladen = 1) => nurAktuell(o, quelle, jetzt - geladen * 6e4, jetzt).evses[0].status;
  assert.equal(s(o('AVAILABLE', 5), vor(1)), 'frei');
  assert.equal(s(o('AVAILABLE', 3 * 1440), vor(1)), 'frei'); // lange frei ist kein veralteter Status
  assert.equal(s(o('AVAILABLE', 5), vor(31)), 'unbekannt'); // Quelle steht
  assert.equal(s(o('AVAILABLE', 5), undefined), 'unbekannt');
  assert.equal(s(o('AVAILABLE', 5), vor(1), 11), 'unbekannt'); // App hat lange nichts geladen
  assert.equal(s(o('CHARGING', 1500), vor(1)), 'unbekannt');
  assert.equal(s(o('CHARGING', 300), vor(1)), 'belegt');
  assert.equal(s(o('AVAILABLE', 31 * 1440), vor(1)), 'unbekannt');
  assert.equal(s(o('OUTOFORDER', 90 * 1440), vor(1)), 'defekt');
});

test('Zwei Spontanpreise: AC und DC zuordnen, gleiche zusammenfassen, Leistung nennen', () => {
  const p = v => ({ v, min: v, extras: [] }), e = 'datex2_e_clearing_net', preise = { [e + '|a']: p(.69), [e + '|b']: p(.49) };
  const o = loc(e, 'SWM', [evse('AVAILABLE', 'AC_3_PHASE', 22, ['a', 'b']), evse('AVAILABLE', 'DC', 150, ['a', 'b'])]);
  const a = angebote(o, [], preise, {}, '');
  assert.deepEqual(a.map(x => [x.typ, x.v]), [['AC', .49], ['DC', .69]]); assert.deepEqual(a[0].paar, [.49, .69]);
  assert.deepEqual(angebote(o, [], { [e + '|a']: p(.69) }, {}, ''), []); // zweiter Preis noch nicht geladen
  const q = loc('q', 'X', [evse('AVAILABLE', 'DC', 50, ['a']), evse('AVAILABLE', 'DC', 150, ['b']), evse('AVAILABLE', 'DC', 300, ['c'])]);
  const b = angebote(q, [], { 'q|a': p(.65), 'q|b': p(.79), 'q|c': p(.79) }, {}, '');
  assert.deepEqual(b.map(x => [x.v, [...x.kws], x.punkte.size]), [[.65, [50], 1], [.79, [150, 300], 2]]);
});
