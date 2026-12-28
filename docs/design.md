# Design, 28.12.2026

**Ziel:** Autofahrer sehen auf der Karte sofort, wo sie mit ihren eigenen Ladekarten am günstigsten laden und ob etwas frei ist.

**Entscheidungen**
- Web-App ohne Server: Alle Quellen erlauben Zugriff aus dem Browser. Verworfen: eigener Server (Betrieb, Kosten), native App (zwei Codebasen).
- Start mit Spontanpreisen und fest veröffentlichten Kartentarifen. Verworfen für jetzt: Chargeprice (Vertrag und Server nötig).
- Unsicheres wird benannt (`ca.`, `ab`, „kein Preis gemeldet“), nie geschätzt. Ausnahme: Meldet eine Quelle „ohne MwSt.“ ohne Satz, rechnet die App mit 19 %.
- Bei mehreren kWh-Preisen eines Tarifs zählt im Vergleich der höchste.
- `preise.json` wird mitgeliefert, weil die API große Abfragen drosselt. Tarif-IDs sind Fingerabdrücke des Inhalts, ein alter Eintrag wird daher nicht falsch.

**Nicht enthalten:** Routenplanung, Konten, Bezahlen, Fahrzeugprofile.

## Gestaltung (ab 28.12.2026)

- Mobile-first: Das Handy im Hochformat ist der Maßstab (ab 320 px). Route und Preis müssen im halb offenen Sheet sichtbar sein. Seitenleiste nur auf großen Bildschirmen und im Querformat.
- Farben: Flux Lime `#c8f247`, Deep Teal `#0e1f1e`, Stone `#2b3535`, Steel `#7a8686`, Mist `#e8eceb`, Sand `#f3f1ec`.
- Status: frei Salbeigrün, belegt Ocker, defekt Terrakotta, unbekannt Grau. Immer zusätzlich Zahl oder Zeichen, nie nur Farbe.
- Playfair Display für Titel, Inter für alles andere.
- Bedienelemente über der Karte sind aus Glas (halbtransparent, Hintergrund weichgezeichnet). Preisschilder sind nur leicht durchscheinend und ohne Weichzeichnung, damit die Karte flüssig bleibt.
- Glasränder nur mit echter Pixeldichte beurteilen (`--force-device-scale-factor`): Playwrights `deviceScaleFactor` zeigt den Hintergrund dort fälschlich scharf.
