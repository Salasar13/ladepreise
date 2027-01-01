# Recherche: letzter Stand

**1.1.2027**

## Übernommen
| Tarif | Änderung | Quelle |
|---|---|---|
| IONITY Motion 365, Power 365 | neu: 0,53 bei 59,99 €/Jahr, 0,42 bei 119,99 €/Jahr | [IONITY](https://www.ionity.eu/de/abonnements) |
| Electra App, Electra+ Essential, Smart | neu: 0,54 ohne Gebühr, 0,44 bei 1,99 €, 0,34 bei 4,99 € (in Deutschland feste Preise) | [Electra](https://www.go-electra.com/de/electra-plus/) |
| MB.CHARGE M, L | zusätzlich bei Electra: 0,49 und 0,44, wie IONITY | [Mercedes-Benz](https://eu.charge.mercedes-benz.com/web/de/mb-de/tariffs) |
| Fastned Gold | Hinweis: 5,99 € Grundgebühr nur bis 31.1.2027 | [Fastned](https://www.fastnedcharging.com/de/laden/tarife) |

Unverändert, beim Anbieter selbst geprüft: [Aral samt ADAC e-Charge](https://www.aral.de/de/global/retail/pulse/tarife-bezahlmethoden.html) (Preise ab 1.1.2027 bestätigt), [Allego](https://www.allego.eu/de/), [BMW](https://bmw-public-charging.com/web/de/bmw-de/tariffs), [Elli](https://www.elli.eco/de/mobilitaet/oeffentliches-laden), [Entega](https://www.entega.de/elektromobilitaet/ladekarte/), [EWE Go](https://www.ewe-go.de/ladetarif), IONITY Go/Motion/Power, [Kaufland](https://filiale.kaufland.de/service/e-ladestationen.html), [Lidl](https://unternehmen.lidl.de/pressemitteilungen/2026/261218_ladetarife), [Maingau](https://www.maingau-energie.de/e-mobilitaet/autostrom), [Shell](https://www.shell.de/laden/ladetarife-fuer-ihr-elektroauto.html), [Vattenfall](https://incharge.vattenfall.de/unser-netzwerk/ladepreis).
Nicht beim Anbieter prüfbar: EnBW ([ADAC, 15.12.2026](https://www.adac.de/rund-ums-fahrzeug/elektromobilitaet/laden/elektroauto-ladesaeulen-strompreise/) und [GoingElectric, 15.12.2026](https://www.goingelectric.de/2026/12/15/news/ladepreise-maingau-aktion-bei-ionity-enbw-ad-hoc-guenstiger/) stimmen überein), E.ON (Seite blockt, nur ADAC).

## Offen
- **Fastned:** kündigt neue Preise ab 5.1.2027 und neue Rabatte ab Februar an, ohne Zahlen. Nächster Lauf: prüfen.
- **Mercedes-Ladeparks** (gehören jetzt zu Electra, in der API „Mercedes-Benz High-Power Charging“): ADAC nennt 0,39 für MB.CHARGE M und L, die Mercedes-Seite nennt sie nicht gesondert. Nicht übernommen.
- **Plugsurfing** Lite und Max (5,99/11,99 €, bei IONITY 0,54/0,43): nur GoingElectric, 15.12.2026.
- **Allego:** AC 0,48–0,60 je nach Standort, fehlt in der App.
- **Maingau:** Ladeverbund+, TankE, EDEKA (niedrig), LichtBlick, Vaylens (hoch) fehlen, Betreibernamen in der API ungeprüft.
- **BMW Active ohne IONITY** (Partnerliste unklar), **Tesla-Mitgliedschaft** (Seite blockt): erst klären.

## Hinweise zum Abruf
- IONITY: Seite im Browser laden und „Monatlich zahlen“ anklicken, im Quelltext stehen Platzhalter (0,39).
- Fastned, Electra: Land auf Deutschland stellen, voreingestellt ist ein anderes.
- electrive, E.ON und tesla.com antworten mit 403.

## Datenquellen
- **Genutzt:** MobiData BW / OCPDB, 28.12.2026: 53.710 Live- und 57.349 Register-Standorte (mit Überschneidungen).
- **Zwei Spontanpreise je Anschluss (1.1.2027):** `datex2_e_clearing_net` (Ladenetz, Stadtwerke) meldet an fast jedem Anschluss zwei Ad-hoc-Tarife ohne Zuordnung. Die App nimmt AC = niedriger, DC = höher. Belegt bei [SWM](https://www.swm.de/elektromobilitaet/oeffentliche-ladestationen) (0,49/0,69 €) und [SWU](https://www.swu.de/fileadmin/content/mobilitaet/elektromobilitaet/Dateien/SWU_Preisblatt_SWU_LadeStrom_classic_ab_01.01.2026.pdf) (0,64/0,74 €). `/ocpi/3.0/tariff-associations` nennt nur die Zielgruppe, überall „Ad-hoc“.
- Der Tarif-Endpunkt ignoriert `original_id`; filtern geht nur nach `source_uid`.
- **EnBW-Live-Daten hängen (1.1.2027):** `realtime_data_updated_at` von `datex2_enbw` lag 37,7 Stunden zurück und rückte in 218 s nur um 55 s vor, der Rückstand wächst. Am 28.12. waren es rund 5 Stunden. Vermutlich ein Rückstau beim Import von MobiData BW. Jeden Lauf prüfen und melden. Die App zeigt solange keinen Status.
- **Mitgeliefert:** `daten/` (Übersicht, Register), sonntags per GitHub-Aktion. Rund 82.400 Standorte, nachdem einzeln gemeldete Ladepunkte zusammengefasst sind. Die Schnittstelle drosselt den Gesamtabruf auf rund 30 Minuten, nicht parallelisieren.
- **Beobachten:** `/v1/sources`. OCPDB nimmt laufend Mobilithek-Quellen auf, neue erscheinen ohne Codeänderung.
- **Fehlt dort als eigene Quelle:** u. a. vaylens, Monta, eRound, Volkswagen Group Charging, eliso, Virta, Qwello ([Mobilithek](https://mobilithek.info/offers)). Direktabruf braucht Organisation, Zertifikat und Freigabe je Angebot.
- **Chargeprice:** einzige gefundene API mit Kartenpreisen je Säule. Vertrag, geheimer Schlüssel, Preis nur auf Anfrage.
- **GoingElectric:** Schlüssel nötig, max. 24 h speichern, Bedingungen für eine Browser-App unklar.
- **Evium-Blog:** Tarifbeitrag rund 4,5 Jahre alt, nicht verwenden.
