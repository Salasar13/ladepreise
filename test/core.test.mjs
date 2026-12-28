import test from 'node:test';
import assert from 'node:assert/strict';
import { spontanpreis, ort, ohneDubletten, treffer, kartenpreis, angebote, preistext, zaehle, meter } from '../core.js';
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
