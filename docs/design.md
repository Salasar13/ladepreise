# Design, 28.12.2026

**Ziel:** Autofahrer sehen auf der Karte sofort, wo sie mit ihren eigenen Ladekarten am günstigsten laden und ob etwas frei ist.

**Entscheidungen**
- Web-App ohne Server: Alle Quellen erlauben Zugriff aus dem Browser. Verworfen: eigener Server (Betrieb, Kosten), native App (zwei Codebasen).
- Start mit Spontanpreisen und fest veröffentlichten Kartentarifen. Verworfen für jetzt: Chargeprice (Vertrag und Server nötig).
- Unsicheres wird benannt (`ca.`, `ab`, „kein Preis gemeldet“), nie geschätzt. Ausnahme: Meldet eine Quelle „ohne MwSt.“ ohne Satz, rechnet die App mit 19 %.
- Bei mehreren kWh-Preisen eines Tarifs zählt im Vergleich der höchste.
- `preise.json` wird mitgeliefert, weil die API große Abfragen drosselt. Tarif-IDs sind Fingerabdrücke des Inhalts, ein alter Eintrag wird daher nicht falsch.

**Nicht enthalten:** Routenplanung, Konten, Bezahlen, Fahrzeugprofile.
