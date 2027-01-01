# Ladepreise

Karte mit Ladesäulen in Deutschland: Live-Status und an jeder Säule der günstigste Preis Deiner Ladekarten. Installierbare Web-App (PWA) ohne eigenen Server und ohne Konto.

## Bedienung
- **Ladekarten wählen:** eigene Tarife ankreuzen oder selbst eintragen. Dunkles Schild mit Preis in Lime = Deine Karte ist am günstigsten, helles Schild = Spontanpreis.
- **Schild lesen:** links die freien Ladepunkte (Salbeigrün), `0` = belegt (Ocker), `!` = außer Betrieb (Terrakotta), `?` = kein Live-Status (Grau). Rechts Preis pro kWh inkl. MwSt. und Karte. `ca.` = MwSt.-Angabe fehlt in der Quelle, `ab` = Mindestpreis, `+` = zusätzliche Start- oder Zeitgebühr.
- **Punkte** sind Säulen, deren Schild keinen Platz hat. Antippen oder heranzoomen.
- **Kreise mit Zahl** fassen in der Übersicht nahe Ladestandorte zusammen, passend zu den Filtern. Antippen zoomt hinein. Preis und Live-Status erscheinen, sobald einzelne Säulen zu sehen sind.
- **Antippen** öffnet Details: alle Preise, Anschlüsse, Status, Route.

## Lokal starten
`python3 -m http.server` im Projektordner, dann http://localhost:8000 öffnen. Tests: `npm test`.

## Auf dem Handy testen
Computer und Handy im selben WLAN, Server wie oben starten, dann am Handy `http://<IP-Adresse des Computers>:8000` öffnen. Standort, Offline-Modus und Installation gehen so nicht, weil Browser dafür HTTPS oder localhost verlangen.

Mit allen Funktionen (Android, Chrome): Handy mit USB-Debugging anschließen, am Computer `chrome://inspect/#devices` öffnen, unter „Port forwarding“ `8000` → `localhost:8000` eintragen und am Handy `http://localhost:8000` öffnen.

## Daten
| Was | Quelle | Aktualität |
|---|---|---|
| Standorte, Status | [MobiData BW / OCPDB](https://github.com/binary-butterfly/ocpdb) (Mobilithek, Bundesnetzagentur) | Ausschnitt alle 3 Minuten, geöffnete Säule jede Minute. Liefert ein Betreiber seit 30 Minuten nichts, zeigt die App `?` statt eines alten Status |
| Übersicht, Register der Bundesnetzagentur (CC BY 4.0) | dieselbe Quelle, mitgeliefert in `daten/` | wöchentlich per GitHub-Aktion (`scripts/standorte.mjs`) |
| Spontanpreise | dieselbe Quelle, mitgeliefert in `preise.json` | täglich nach 3 Uhr per GitHub-Aktion (Start kann sich verzögern), neue Tarife lädt die App live nach |
| Ladekarten | `tarife.js`, gepflegt durch den wöchentlichen Recherchelauf (Regeln: `.claude/agents/ladetarif-recherche.md`, Stand: `docs/recherche.md`) | Stand steht in der Datei und in der App |
| Karte, Ortssuche | OpenStreetMap, Nominatim | live |

## Bekannte Grenzen
- Nicht jeder Betreiber liefert Live-Daten. Diese Säulen kommen aus dem Register und zeigen `?`.
- Kartenpreise gelten nur in den Netzen, die der Anbieter mit Preis nennt (Maingau auch für fremde Netze). Preise jeder Karte an jeder Säule bietet nur Chargeprice, mit Vertrag und Schlüssel.
- Säulen aus Quellen ohne offene Lizenz fehlen in der Übersicht und erscheinen erst beim Heranzoomen.
- `tarife.js` muss bei Preisänderungen angepasst werden.
- Die öffentlichen Server von OpenStreetMap und Nominatim sind für kleine Nutzerzahlen gedacht. Vor einer breiten Veröffentlichung einen Kartenanbieter einbinden.

## Enthaltene Bibliotheken
Leaflet (BSD-2-Clause), Schriften Inter und Playfair Display (SIL OFL 1.1). Lizenztexte in `lib/`.
