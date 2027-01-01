# Design, 28.12.2026

**Ziel:** Autofahrer sehen auf der Karte sofort, wo sie mit ihren eigenen Ladekarten am günstigsten laden und ob etwas frei ist.

**Entscheidungen**
- Web-App ohne Server: Alle Quellen erlauben Zugriff aus dem Browser. Verworfen: eigener Server (Betrieb, Kosten), native App (zwei Codebasen).
- Start mit Spontanpreisen und fest veröffentlichten Kartentarifen. Verworfen für jetzt: Chargeprice (Vertrag und Server nötig).
- Unsicheres wird benannt (`ca.`, `ab`, „kein Preis gemeldet“), nie geschätzt. Ausnahme: Meldet eine Quelle „ohne MwSt.“ ohne Satz, rechnet die App mit 19 %.
- Bei mehreren kWh-Preisen eines Tarifs zählt im Vergleich der höchste.
- `preise.json` wird mitgeliefert, weil die API große Abfragen drosselt. Tarif-IDs sind Fingerabdrücke des Inhalts, ein alter Eintrag wird daher nicht falsch.

**Nicht enthalten:** Routenplanung, Konten, Bezahlen, Fahrzeugprofile.

## Gestaltung (ab 1.1.2027)

- Mobile-first: Das Handy im Hochformat ist der Maßstab (ab 320 px). Route und Preis müssen im halb offenen Sheet sichtbar sein. Seitenleiste nur auf großen Bildschirmen und im Querformat.
- Plastischer Neon-Look: erhabene Glasflächen, Mulden, Leuchtröhren. **Was leuchtet, ist aktiv, gehört der Person oder zeigt Live-Status.** Alles andere bleibt aus.
- Hell und Dunkel folgen der Einstellung des Geräts. Farben stehen als Variablen oben in `style.css`.
- Marke: Pink `#ff2d8a` nach Orange `#ff8a1e`. Gefüllt nur für Hauptaktionen, als Rand für „eingeschaltet“. Preisschilder bekommen den Rand nur, wenn die Säule ausgewählt ist; eigene Karten erkennt man am Preis in Pink.
- Status: frei Grün, belegt Gelborange, defekt Rot, unbekannt Grau ohne Leuchten. Immer zusätzlich Zahl oder Zeichen, nie nur Farbe.
- Eine Schrift: Host Grotesk. Große Zahlen leicht und eng, Einheit klein daneben.
- Schilder und Kreise auf der Karte ohne Weichzeichnung, damit sie flüssig bleibt.
- Glasränder nur mit echter Pixeldichte beurteilen (`--force-device-scale-factor`).
