# Recherche: letzter Stand

**28.12.2026**

## Übernommen
| Tarif | Änderung | Quelle |
|---|---|---|
| Aral Klassik, Extra | ab 1.1.2027 je 3 ct günstiger | [electrive](https://www.electrive.net/2026/12/16/aral-pulse-senkt-preise-in-allen-tarifen-um-3-cent-pro-kilowattstunde/) |
| Lidl Plus | neu: 0,29/0,44/0,47, ab 1.1.2027 0,27/0,42/0,45 | [Lidl](https://unternehmen.lidl.de/pressemitteilungen/2026/261218_ladetarife) |
| Kaufland-App | neu: wie Lidl | [Kaufland](https://filiale.kaufland.de/service/e-ladestationen.html) |
| Vattenfall InCharge | neu: AC 0,47, DC 0,44 oder 0,49 (gezeigt wird 0,49) | [Vattenfall](https://incharge.vattenfall.de/unser-netzwerk/ladepreis) |
| Maingau, mit und ohne Energievertrag | neu, samt Preisstufen für fremde Netze | [Maingau](https://www.maingau-energie.de/e-mobilitaet/autostrom), [Mitteilung zu Aral](https://www.maingau-energie.de/pressemitteilungen/maingau-autostrom-aktualisiert-e-mobilitaetsangebot) |

Übrige Tarife: unverändert laut [ADAC, 15.12.2026](https://www.adac.de/rund-ums-fahrzeug/elektromobilitaet/laden/elektroauto-ladesaeulen-strompreise/).

## Offen
- Lidl: DC-Aktion im Dezember 2026 (0,27) nur aus Blogs, nicht übernommen.
- Maingau: Ladeverbund+, TankE, EDEKA (niedrig), LichtBlick, Vaylens (hoch) fehlen, Betreibernamen in der API ungeprüft.
- Electra+ (Quellen von Mai/Juni 2026), MB.CHARGE im Mercedes-Netz (Verkauf an Electra), BMW Active ohne IONITY (Partnerliste widersprüchlich), Tesla-Mitgliedschaft (9,99/11,99/12,99): erst klären.

## Datenquellen
- **Genutzt:** MobiData BW / OCPDB, 28.12.2026: 53.710 Live- und 57.349 Register-Standorte (mit Überschneidungen).
- **Mitgeliefert:** `daten/` (Übersicht, Register), sonntags per GitHub-Aktion. Rund 82.400 Standorte, nachdem einzeln gemeldete Ladepunkte zusammengefasst sind. Die Schnittstelle drosselt den Gesamtabruf auf rund 30 Minuten, nicht parallelisieren.
- **Beobachten:** `/v1/sources`. OCPDB nimmt laufend Mobilithek-Quellen auf, neue erscheinen ohne Codeänderung.
- **Fehlt dort als eigene Quelle:** u. a. vaylens, Monta, eRound, Volkswagen Group Charging, eliso, Virta, Qwello ([Mobilithek](https://mobilithek.info/offers)). Direktabruf braucht Organisation, Zertifikat und Freigabe je Angebot.
- **Chargeprice:** einzige gefundene API mit Kartenpreisen je Säule. Vertrag, geheimer Schlüssel, Preis nur auf Anfrage.
- **GoingElectric:** Schlüssel nötig, max. 24 h speichern, Bedingungen für eine Browser-App unklar.
- **Evium-Blog:** Tarifbeitrag rund 4,5 Jahre alt, nicht verwenden.
