# Hörmann BiSecur

Verfolge und steuere deine Hörmann-Garagentore und Tore aus Gladys, über das
[BiSecur](https://www.hormann.de/)-Gateway, **lokal**: die Integration spricht
direkt mit dem Gateway in deinem Netzwerk, ohne die Hörmann-Cloud.

> Ohne die Hardware entwickelt: Rückmeldungen willkommen. Die Integration folgt
> dem von der Community dokumentierten Protokoll des Gateways (pysecur3, bisdk,
> halacs/BiSecur) und ist gegen ein simuliertes Gateway und auf echten Gateways
> mitgeschnittene Frames getestet.

## Was du bekommst

Ein Gerät pro Tor (eine „Gruppe“ der BiSecur-App), mit:

- **Tor**: Öffnungssensor, offen oder geschlossen (auf halbem Weg gestoppt
  oder in Bewegung zählt als offen);
- **Torzustand**: offen, geschlossen, öffnet, schließt, auf halbem Weg
  gestoppt (mit Position), Antriebsfehler, keine Rückmeldung, Gateway nicht
  erreichbar;
- Tasten **Öffnen**, **Schließen**, **Stopp** und **Impuls**, dazu **Licht**,
  **Teilöffnung** oder **Fußgängeröffnung**, wenn das Tor diese Kanäle im
  Gateway hat.

Dazu kommen ein Szenenauslöser, eine Szenenaktion und ein Dashboard-Widget
(Gladys 5.1 oder neuer).

## Konfiguration

1. Installiere die Integration: **Integrationen → Von GitHub installieren**,
   Adresse `https://github.com/guim31/gladys-bisecur`.
2. **Adresse des Gateways**: seine IP-Adresse (gib ihm eine feste Adresse in
   deinem Router).
3. **MAC-Adresse des Gateways**: optional. Leer gelassen, liest die
   Integration sie aus den Antworten des Gateways; antwortet das Gateway
   nicht, gib sie ein (im Router und auf dem Etikett zu sehen).
4. **Benutzer** und **Passwort** eines Gateway-Benutzers, angelegt in der
   BiSecur-App (der Benutzer „admin“ geht; ein eigener Benutzer für Gladys ist
   sauberer). Die Integration sieht nur die Tore, die dieser Benutzer nutzen
   darf.
5. **Aktualisierungsintervall**: standardmäßig 15 Sekunden (5 bis 3600).
   Solange ein Tor fährt, und zwei Minuten nach einem Befehl, werden die Tore
   alle 3 Sekunden gelesen.
6. **Befehle erlauben**: standardmäßig aus. Ein Garagentor kann jemanden
   verletzen oder hereinlassen: schalte es nur ein, wenn Gladys es steuern
   soll.
7. Füge deine Tore unter **Erkennung** zu Gladys hinzu. Nur hinzugefügte Tore
   werden gelesen.

Die Namen der Funktionen folgen der Einstellung **Sprache** (standardmäßig
Französisch) und werden beim Hinzufügen eines Tors festgelegt.

## Befehle

Das Gateway sendet nur einen **Impuls**, wie ein Druck auf die Fernbedienung:
das Tor fährt auf, stoppt, fährt zu, stoppt. Damit **Öffnen** nie mit einem
Schließen endet, liest die Integration das Tor direkt vor dem Senden, und:

- **Öffnen** sendet den Impuls nur an ein geschlossenes Tor (schon offen oder
  öffnet: nichts wird gesendet);
- **Schließen** sendet den Impuls nur an ein offenes Tor;
- **Stopp** sendet den Impuls nur an ein fahrendes Tor;
- bei einem auf halbem Weg gestoppten Tor, ohne Rückmeldung oder mit Fehler
  werden Öffnen und Schließen abgelehnt: nutze **Impuls**, der immer wie die
  Fernbedienung wirkt;
- ein Tor mit eigenen Kanälen „Auf“ und „Zu“ nutzt sie direkt.

Nichts wird je ohne ausdrückliche Aktion gesendet (Taste, Widget,
Szenenaktion), und nichts, solange **Befehle erlauben** aus ist.

## Aktionen

- **Verbindung testen**: verbindet sich mit dem Gateway, zeigt seine
  MAC-Adresse, listet die Tore des Benutzers mit ihrem Zustand und
  aktualisiert den Tab Erkennung. Ein abgelehntes Passwort oder ein Benutzer
  ohne Tor erscheint rot.

## Szenen

- Auslöser **Garagentor zu lange offen**: löst einmal pro Öffnung aus, wenn
  das Tor seit 5, 10, 15, 30 Minuten, 1, 2 oder 4 Stunden offen (oder auf
  halbem Weg gestoppt) ist, je nach Wahl. Die Szene kann den Namen des Tors und
  die Minuten lesen. Die Zeit zählt ab der ersten Messung, in der die
  Integration das Tor offen sieht.
- Aktion **Ein Garagentor öffnen, schließen oder stoppen**: dieselben Regeln
  wie die Tasten. Wird der Befehl abgelehnt, schlägt sie fehl (und die Szene läuft weiter).

Der Torzustand ist auch ein normaler Gerätezustand: Szenen „Tor geschlossen“
nutzen den Öffnungssensor **Tor**.

## Dashboard

Widget **Garagentor**: der Zustand eines Tors und seit wann, seine Position,
und Tasten **Öffnen** / **Stopp** / **Schließen** mit Bestätigung, wenn
Befehle erlaubt sind. Einstellungen blenden Position oder Tasten aus.

## Grenzen

- Das Gateway muss von Gladys aus erreichbar sein (TCP-Port 4000). Mach es nie
  aus dem Internet erreichbar.
- Keine automatische Suche: das Gateway wird per UDP-Broadcast gefunden, den
  der isolierte Container nicht sieht. Gib seine Adresse ein.
- Tore, die durch Kopieren einer Fernbedienung angelernt wurden, liefern oft
  keine Position: der Zustand zeigt „Keine Rückmeldung“, und nur der Impuls
  wird gesendet. Anlernen über das Gateway („übertragen“) liefert die
  Position.
- Das Gateway verträgt schnelle Anfragen schlecht: die Integration verteilt
  sie und hält eine einzige Verbindung.

## Fehlerbehebung

- **Das Gateway antwortet nicht**: prüfe seine Adresse, gib seine MAC-Adresse
  ein und prüfe, ob die BiSecur-App es im selben Netzwerk sieht.
- **Benutzername oder Passwort abgelehnt**: prüfe den Benutzer in der
  BiSecur-App und speichere die Konfiguration erneut (eine Ablehnung wird nie
  in einer Schleife wiederholt).
- **Kein Tor**: gib dem Benutzer in der BiSecur-App Zugriff auf die Tore.
- Die Protokolle der Integration sagen, wann das Gateway weg ist oder
  zurückkommt und warum ein Befehl abgelehnt wurde.

Keine Verbindung zu Hörmann.
