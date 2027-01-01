// Tarife von Ladekarten: Preise in €/kWh inkl. MwSt., nur was die Quellen als festen Preis oder "ab"-Preis nennen.
// Quellen: Anbieterseiten (abgerufen 1.1.2027), für E.ON und EnBW die ADAC-Marktübersicht (15.12.2026). Einzeln: docs/recherche.md. Pflege: Werte hier ändern, STAND anpassen.
// netz: Preise an Säulen dieser Betreiber. dc50 = DC bis 50 kW, hpc = DC ab 150 kW. neu = angekündigter Preis ab Datum. ab = Mindestpreis, einzelne Standorte können teurer sein.
// dc am Tarif: regulärer DC-Preis für die Kartenauswahl, wenn nicht der erste Netzpreis der reguläre ist.
// fremd: Angabe für andere Säulen. Ob eine Säule die Karte annimmt, steht in keiner offenen Quelle.
export const STAND = '01.01.2027';

const netz = (name, muster) => Object.assign(muster, { netz: name });
const ENBW = netz('EnBW', /^EnBW( mobility\+.*| AG.*)?$/i), ARAL = netz('Aral pulse', /^Aral\b/i), ALLEGO = netz('Allego', /^Allego\b/i), EON = netz('E.ON Drive', /^E\.ON Drive\b/i),
  ENTEGA = netz('Entega', /^ENTEGA\b/i), EWE = netz('EWE Go', /^(DE\*EWE|EWE Go\b)/i), FASTNED = netz('Fastned', /^Fastned\b/i), IONITY = netz('IONITY', /^IONITY\b/i), SHELL = netz('Shell', /^Shell\b/i),
  LIDL = netz('Lidl', /^Lidl\b/i), KAUFLAND = netz('Kaufland', /^Kaufland\b/i), VATTENFALL = netz('Vattenfall', /^Vattenfall\b/i), JET = netz('JET', /^JET Tankstellen\b/i),
  ELECTRA = netz('Electra', /^Electra$/i), BERLIN = netz('Berliner Stadtwerke', /^Berliner Stadtwerke\b/i);
const MAINGAU_HOCH = [ALLEGO, ENBW, EON, EWE, FASTNED].map(op => ({ op, ac: .82, dc: .82 }));
const MAINGAU_NIEDRIG = [BERLIN, JET, KAUFLAND, LIDL, VATTENFALL];
const MAINGAU_STAND = 'Bei langem Stehen 0,10 €/Min. zusätzlich (AC ab 180, DC ab 45 Min.)';

export const TARIFE = [
  { id: 'adac', anbieter: 'ADAC', name: 'ADAC e-Charge', gebuehr: 0, hinweis: 'Nur für ADAC-Mitglieder',
    netz: [{ op: ARAL, ac: .55, dc: .55, neu: { ab: '2027-01-01', ac: .52, dc: .52 } }], fremd: '0,75 €' },
  { id: 'allego-smart', anbieter: 'Allego', name: 'Allego Smart', gebuehr: 0, netz: [{ op: ALLEGO, dc: .59 }] },
  { id: 'allego-plus', anbieter: 'Allego', name: 'Allego Plus', gebuehr: 9.99, netz: [{ op: ALLEGO, dc: .39 }] },
  { id: 'aral-klassik', anbieter: 'Aral pulse', name: 'Aral Klassik', gebuehr: 0,
    netz: [{ op: ARAL, ac: .47, dc50: .52, dc: .62, neu: { ab: '2027-01-01', ac: .44, dc50: .49, dc: .59 } }], fremd: 'AC 0,59 €, DC 0,79 €' },
  { id: 'aral-extra', anbieter: 'Aral pulse', name: 'Aral Extra', gebuehr: 2.99,
    netz: [{ op: ARAL, ac: .41, dc50: .46, dc: .54, neu: { ab: '2027-01-01', ac: .38, dc50: .43, dc: .51 } }], fremd: 'AC 0,59 €, DC 0,79 €' },
  { id: 'bmw-flex-ionity', anbieter: 'BMW Charging', name: 'BMW Flex + IONITY Plus', gebuehr: 5.99, netz: [{ op: IONITY, dc: .45 }], fremd: 'variabel' },
  { id: 'bmw-active-ionity', anbieter: 'BMW Charging', name: 'BMW Active + IONITY Plus', gebuehr: 10.98, netz: [{ op: IONITY, dc: .45 }],
    fremd: 'Partnernetz AC 0,39 €, DC 0,49 €, sonst variabel' },
  { id: 'electra-app', anbieter: 'Electra', name: 'Electra App', gebuehr: 0, netz: [{ op: ELECTRA, dc: .54 }] },
  { id: 'electra-essential', anbieter: 'Electra', name: 'Electra+ Essential', gebuehr: 1.99, netz: [{ op: ELECTRA, dc: .44 }] },
  { id: 'electra-smart', anbieter: 'Electra', name: 'Electra+ Smart', gebuehr: 4.99, netz: [{ op: ELECTRA, dc: .34 }], fremd: 'Atlante, Fastned, IONITY 10 % unter Standardpreis' },
  { id: 'elli-enbw', anbieter: 'Elli', name: 'Elli EnBW Boost', gebuehr: 3.99, netz: [{ op: ENBW, ac: .54, dc: .54 }], fremd: 'variabel' },
  { id: 'elli-ionity', anbieter: 'Elli', name: 'Elli IONITY Ultra', gebuehr: 11.99, netz: [{ op: IONITY, dc: .42 }], fremd: 'variabel' },
  { id: 'elli-premium', anbieter: 'Elli', name: 'Elli Premium', gebuehr: 17.99, netz: [{ op: IONITY, dc: .48 }],
    fremd: 'Partnernetz 0,55 €, sonst AC 0,52 €, DC 0,69 €' },
  ...[['S', 0, .54, .48], ['M', 5.99, .44, .39], ['L', 11.99, .37, .33]].flatMap(([t, gebuehr, p, v]) => [
    { id: 'enbw-' + t.toLowerCase(), anbieter: 'EnBW mobility+', name: 'EnBW ' + t, gebuehr, netz: [{ op: ENBW, ac: p, dc: p }], fremd: '0,54–0,89 €' },
    { id: 'enbw-' + t.toLowerCase() + '-vorteil', anbieter: 'EnBW mobility+', name: `EnBW ${t} Vorteil`, gebuehr, hinweis: 'Nur mit EnBW-Strom- oder Gasvertrag',
      netz: [{ op: ENBW, ac: v, dc: v }], fremd: '0,54–0,89 €' }]),
  { id: 'entega', anbieter: 'Entega', name: 'Entega', gebuehr: 0, netz: [{ op: ENTEGA, ac: .49, dc50: .52, dc: .55 }], fremd: 'variabel' },
  { id: 'eon-more', anbieter: 'E.ON', name: 'E.ON Drive More', gebuehr: 4.99, netz: [{ op: EON, ac: .50, dc: .55 }], fremd: 'variabel' },
  { id: 'ewe', anbieter: 'EWE Go', name: 'EWE Go', gebuehr: 0, netz: [{ op: EWE, ac: .52, dc: .52 }], fremd: 'Partnersäulen 0,62 €' },
  { id: 'fastned-gold', anbieter: 'Fastned', name: 'Fastned Gold', gebuehr: 5.99, hinweis: 'Grundgebühr bis 31.1.2027 halbiert', netz: [{ op: FASTNED, dc: .49 }] },
  { id: 'ionity-go', anbieter: 'IONITY', name: 'IONITY Go', gebuehr: 0, netz: [{ op: IONITY, dc: .68, ab: true }] },
  { id: 'ionity-motion', anbieter: 'IONITY', name: 'IONITY Motion', gebuehr: 5.99, netz: [{ op: IONITY, dc: .51, ab: true }] },
  { id: 'ionity-power', anbieter: 'IONITY', name: 'IONITY Power', gebuehr: 11.99, netz: [{ op: IONITY, dc: .41, ab: true }] },
  { id: 'ionity-motion-365', anbieter: 'IONITY', name: 'IONITY Motion 365', gebuehr: 5, hinweis: 'Zahlung für ein Jahr im Voraus: 59,99 €', netz: [{ op: IONITY, dc: .53 }] },
  { id: 'ionity-power-365', anbieter: 'IONITY', name: 'IONITY Power 365', gebuehr: 10, hinweis: 'Zahlung für ein Jahr im Voraus: 119,99 €', netz: [{ op: IONITY, dc: .42 }] },
  { id: 'kaufland', anbieter: 'Kaufland', name: 'Kaufland-App', gebuehr: 0, hinweis: 'Nur mit Kaufland Pay in der App',
    netz: [{ op: KAUFLAND, ac: .29, dc: .44, hpc: .47, neu: { ab: '2027-01-01', ac: .27, dc: .42, hpc: .45 } }] },
  { id: 'lidl', anbieter: 'Lidl', name: 'Lidl Plus', gebuehr: 0, hinweis: 'Nur mit Lidl Pay in der App',
    netz: [{ op: LIDL, ac: .29, dc: .44, hpc: .47, neu: { ab: '2027-01-01', ac: .27, dc: .42, hpc: .45 } }] },
  { id: 'maingau', anbieter: 'Maingau', name: 'Maingau Autostrom', gebuehr: 0, hinweis: MAINGAU_STAND, dc: .72, fremd: '0,72 €',
    netz: [{ op: IONITY, dc: .59, neu: { ab: '2027-01-15', dc: .62 } }, ...MAINGAU_NIEDRIG.map(op => ({ op, ac: .52, dc: .62 })), { op: ARAL, ac: .72, dc: .72 }, ...MAINGAU_HOCH] },
  { id: 'maingau-vorteil', anbieter: 'Maingau', name: 'Maingau Vorteil', gebuehr: 0, hinweis: 'Nur mit Maingau-Energievertrag. ' + MAINGAU_STAND, dc: .62, fremd: '0,62 €',
    netz: [{ op: IONITY, dc: .49, neu: { ab: '2027-01-15', dc: .52 } }, ...MAINGAU_NIEDRIG.map(op => ({ op, ac: .42, dc: .52 })), { op: ARAL, ac: .62, dc: .62 }, ...MAINGAU_HOCH] },
  { id: 'mb-m', anbieter: 'Mercedes-Benz', name: 'MB.CHARGE M', gebuehr: 4.9, netz: [IONITY, ELECTRA].map(op => ({ op, dc: .49 })), fremd: 'Partner 0,55 €, sonst variabel' },
  { id: 'mb-l', anbieter: 'Mercedes-Benz', name: 'MB.CHARGE L', gebuehr: 9.9, netz: [IONITY, ELECTRA].map(op => ({ op, dc: .44 })), fremd: 'Partner 0,49 €, sonst variabel' },
  { id: 'shell-basic', anbieter: 'Shell Recharge', name: 'Shell Basic', gebuehr: 0, hinweis: 'Zusätzlich 0,35 € je Ladevorgang',
    netz: [{ op: SHELL, ac: .52, dc: .52, ab: true, plus: true }], fremd: 'AC ab 0,54 €, DC ab 0,74 €' },
  { id: 'shell-edeal', anbieter: 'Shell Recharge', name: 'Shell e-Deal', gebuehr: 5.99,
    netz: [{ op: SHELL, ac: .39, dc: .39, ab: true }], fremd: 'AC ab 0,54 €, DC ab 0,74 €' },
  { id: 'vattenfall', anbieter: 'Vattenfall', name: 'Vattenfall InCharge', gebuehr: 0, hinweis: 'DC je nach Standort 0,44 oder 0,49 €', netz: [{ op: VATTENFALL, ac: .47, dc: .49 }] },
];
