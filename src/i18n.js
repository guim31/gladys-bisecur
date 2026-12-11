// -----------------------------------------------------------------------------
// Every text the container produces, in the four languages of the Gladys
// interface. German says "du", Spanish "usted". Brand names stay as they are.
// -----------------------------------------------------------------------------

/** Feature names (frozen at the device creation in Gladys). */
export const NAMES = {
  en: {
    door: 'Door',
    state: 'Door state',
    open: 'Open',
    close: 'Close',
    stop: 'Stop',
    impulse: 'Impulse',
    light: 'Light',
    partial: 'Partial opening',
    pedestrian: 'Pedestrian opening',
  },
  fr: {
    door: 'Porte',
    state: 'État de la porte',
    open: 'Ouvrir',
    close: 'Fermer',
    stop: 'Arrêter',
    impulse: 'Impulsion',
    light: 'Éclairage',
    partial: 'Ouverture partielle',
    pedestrian: 'Ouverture piéton',
  },
  de: {
    door: 'Tor',
    state: 'Torzustand',
    open: 'Öffnen',
    close: 'Schließen',
    stop: 'Stopp',
    impulse: 'Impuls',
    light: 'Licht',
    partial: 'Teilöffnung',
    pedestrian: 'Fußgängeröffnung',
  },
  es: {
    door: 'Puerta',
    state: 'Estado de la puerta',
    open: 'Abrir',
    close: 'Cerrar',
    stop: 'Detener',
    impulse: 'Impulso',
    light: 'Luz',
    partial: 'Apertura parcial',
    pedestrian: 'Apertura peatonal',
  },
};

/** The door states, as shown in the `state` feature and the widget. */
export const STATES = {
  en: {
    open: 'Open',
    closed: 'Closed',
    opening: 'Opening',
    closing: 'Closing',
    stopped: 'Stopped part way',
    fault: 'Drive fault',
    noFeedback: 'No position feedback',
    offline: 'Gateway unreachable',
  },
  fr: {
    open: 'Ouverte',
    closed: 'Fermée',
    opening: 'En ouverture',
    closing: 'En fermeture',
    stopped: 'Arrêtée à mi-course',
    fault: 'Défaut de la motorisation',
    noFeedback: "Pas de retour d'état",
    offline: 'Passerelle injoignable',
  },
  de: {
    open: 'Offen',
    closed: 'Geschlossen',
    opening: 'Öffnet',
    closing: 'Schließt',
    stopped: 'Auf halbem Weg gestoppt',
    fault: 'Antriebsfehler',
    noFeedback: 'Keine Rückmeldung',
    offline: 'Gateway nicht erreichbar',
  },
  es: {
    open: 'Abierta',
    closed: 'Cerrada',
    opening: 'Abriéndose',
    closing: 'Cerrándose',
    stopped: 'Detenida a medio camino',
    fault: 'Fallo del motor',
    noFeedback: 'Sin información de estado',
    offline: 'Pasarela inaccesible',
  },
};

/** Connection status of the configuration screen (whole multi-language objects). */
export const STATUS = {
  host: {
    en: 'Enter the address of the BiSecur gateway (IP address or host name).',
    fr: 'Saisissez l’adresse de la passerelle BiSecur (adresse IP ou nom d’hôte).',
    de: 'Gib die Adresse des BiSecur-Gateways ein (IP-Adresse oder Hostname).',
    es: 'Introduzca la dirección de la pasarela BiSecur (dirección IP o nombre de host).',
  },
  mac: {
    en: 'The MAC address is not valid: 12 hexadecimal digits, e.g. 54:10:EC:12:34:56.',
    fr: 'L’adresse MAC n’est pas valide : 12 chiffres hexadécimaux, ex. 54:10:EC:12:34:56.',
    de: 'Die MAC-Adresse ist ungültig: 12 Hexadezimalziffern, z. B. 54:10:EC:12:34:56.',
    es: 'La dirección MAC no es válida: 12 dígitos hexadecimales, p. ej. 54:10:EC:12:34:56.',
  },
  credentials: {
    en: 'Enter the user name and password of a gateway user (as in the BiSecur app).',
    fr: 'Saisissez le nom et le mot de passe d’un utilisateur de la passerelle (comme dans l’application BiSecur).',
    de: 'Gib Benutzername und Passwort eines Gateway-Benutzers ein (wie in der BiSecur-App).',
    es: 'Introduzca el nombre y la contraseña de un usuario de la pasarela (como en la aplicación BiSecur).',
  },
  auth: {
    en: 'The gateway refused the user name or password: check them in the configuration.',
    fr: 'La passerelle refuse le nom ou le mot de passe : vérifiez-les dans la configuration.',
    de: 'Das Gateway lehnt Benutzername oder Passwort ab: prüfe sie in der Konfiguration.',
    es: 'La pasarela rechaza el nombre o la contraseña: compruébelos en la configuración.',
  },
  unreachable: {
    en: 'The BiSecur gateway does not answer: check its address, its MAC address and that it is on.',
    fr: 'La passerelle BiSecur ne répond pas : vérifiez son adresse, son adresse MAC et qu’elle est allumée.',
    de: 'Das BiSecur-Gateway antwortet nicht: prüfe Adresse, MAC-Adresse und ob es eingeschaltet ist.',
    es: 'La pasarela BiSecur no responde: compruebe su dirección, su dirección MAC y que esté encendida.',
  },
  noDoor: {
    en: 'Connected, but this gateway user has no door: give it access in the BiSecur app.',
    fr: 'Connecté, mais cet utilisateur de la passerelle n’a aucune porte : donnez-lui accès dans l’application BiSecur.',
    de: 'Verbunden, aber dieser Gateway-Benutzer hat kein Tor: gib ihm Zugriff in der BiSecur-App.',
    es: 'Conectado, pero este usuario de la pasarela no tiene ninguna puerta: dele acceso en la aplicación BiSecur.',
  },
};

/** Messages of the actions (configuration screen, scenes, widget). */
export const MESSAGES = {
  commandsDisabled: {
    en: 'Commands are disabled: enable "Allow commands" in the configuration first.',
    fr: 'Les commandes sont désactivées : activez d’abord « Autoriser les commandes » dans la configuration.',
    de: 'Befehle sind deaktiviert: aktiviere zuerst „Befehle erlauben“ in der Konfiguration.',
    es: 'Los comandos están desactivados: active primero «Permitir comandos» en la configuración.',
  },
  unknownDoor: {
    en: 'This door is unknown: search the doors again in the Discovery tab.',
    fr: 'Porte inconnue : relancez la recherche dans l’onglet Découverte.',
    de: 'Unbekanntes Tor: suche im Tab Erkennung erneut.',
    es: 'Puerta desconocida: vuelva a buscar en la pestaña Descubrimiento.',
  },
  unknownCommand: {
    en: 'Unknown command for this door.',
    fr: 'Commande inconnue pour cette porte.',
    de: 'Unbekannter Befehl für dieses Tor.',
    es: 'Comando desconocido para esta puerta.',
  },
  stateUnknown: {
    en: 'The position of the door is not known: nothing was sent. Use Impulse, like the remote.',
    fr: 'La position de la porte est inconnue : rien n’a été envoyé. Utilisez Impulsion, comme la télécommande.',
    de: 'Die Position des Tors ist unbekannt: nichts wurde gesendet. Nutze Impuls, wie die Fernbedienung.',
    es: 'La posición de la puerta es desconocida: no se envió nada. Use Impulso, como el mando.',
  },
  stopped: {
    en: 'The door stopped part way: its next direction is not known. Use Impulse, like the remote.',
    fr: 'La porte est arrêtée à mi-course : son prochain sens est inconnu. Utilisez Impulsion, comme la télécommande.',
    de: 'Das Tor steht auf halbem Weg: die nächste Richtung ist unbekannt. Nutze Impuls, wie die Fernbedienung.',
    es: 'La puerta está detenida a medio camino: su próximo sentido es desconocido. Use Impulso, como el mando.',
  },
  moving: {
    en: 'The door is moving: stop it first, then send the command again.',
    fr: 'La porte est en mouvement : arrêtez-la d’abord, puis renvoyez la commande.',
    de: 'Das Tor fährt gerade: stoppe es zuerst, dann sende den Befehl erneut.',
    es: 'La puerta está en movimiento: deténgala primero y luego vuelva a enviar el comando.',
  },
  fault: {
    en: 'The drive reports a fault: nothing was sent. Check the door on site.',
    fr: 'La motorisation signale un défaut : rien n’a été envoyé. Vérifiez la porte sur place.',
    de: 'Der Antrieb meldet einen Fehler: nichts wurde gesendet. Prüfe das Tor vor Ort.',
    es: 'El motor indica un fallo: no se envió nada. Compruebe la puerta en el lugar.',
  },
  alreadyOpen: {
    en: 'The door is already open.',
    fr: 'La porte est déjà ouverte.',
    de: 'Das Tor ist bereits offen.',
    es: 'La puerta ya está abierta.',
  },
  alreadyClosed: {
    en: 'The door is already closed.',
    fr: 'La porte est déjà fermée.',
    de: 'Das Tor ist bereits geschlossen.',
    es: 'La puerta ya está cerrada.',
  },
  notMoving: {
    en: 'The door is not moving.',
    fr: 'La porte n’est pas en mouvement.',
    de: 'Das Tor fährt gerade nicht.',
    es: 'La puerta no está en movimiento.',
  },
  failed: {
    en: 'The gateway did not take the command: try again in a moment.',
    fr: 'La passerelle n’a pas pris la commande : réessayez dans un instant.',
    de: 'Das Gateway hat den Befehl nicht angenommen: versuche es gleich erneut.',
    es: 'La pasarela no aceptó el comando: inténtelo de nuevo en un momento.',
  },
  open: {
    en: 'Opening command sent.',
    fr: 'Commande d’ouverture envoyée.',
    de: 'Öffnen-Befehl gesendet.',
    es: 'Orden de apertura enviada.',
  },
  close: {
    en: 'Closing command sent.',
    fr: 'Commande de fermeture envoyée.',
    de: 'Schließen-Befehl gesendet.',
    es: 'Orden de cierre enviada.',
  },
  stop: {
    en: 'Stop command sent.',
    fr: 'Commande d’arrêt envoyée.',
    de: 'Stopp-Befehl gesendet.',
    es: 'Orden de parada enviada.',
  },
  impulse: {
    en: 'Impulse sent, like a press on the remote.',
    fr: 'Impulsion envoyée, comme un appui sur la télécommande.',
    de: 'Impuls gesendet, wie ein Druck auf die Fernbedienung.',
    es: 'Impulso enviado, como una pulsación en el mando.',
  },
  light: {
    en: 'Light command sent.',
    fr: 'Commande d’éclairage envoyée.',
    de: 'Licht-Befehl gesendet.',
    es: 'Orden de luz enviada.',
  },
  partial: {
    en: 'Partial opening command sent.',
    fr: 'Commande d’ouverture partielle envoyée.',
    de: 'Befehl für Teilöffnung gesendet.',
    es: 'Orden de apertura parcial enviada.',
  },
  pedestrian: {
    en: 'Pedestrian opening command sent.',
    fr: 'Commande d’ouverture piéton envoyée.',
    de: 'Befehl für Fußgängeröffnung gesendet.',
    es: 'Orden de apertura peatonal enviada.',
  },
};

/** Report of the "Test the connection" action: one line per door. */
export const REPORT = {
  en: { found: (n) => `Gateway reached, ${n} door(s):`, colon: ': ' },
  fr: { found: (n) => `Passerelle jointe, ${n} porte(s) :`, colon: ' : ' },
  de: { found: (n) => `Gateway erreicht, ${n} Tor(e):`, colon: ': ' },
  es: { found: (n) => `Pasarela alcanzada, ${n} puerta(s):`, colon: ': ' },
};

/** Widget texts. */
export const WIDGET_TEXT = {
  en: {
    state: 'State',
    since: 'Since',
    position: 'Position',
    open: 'Open',
    close: 'Close',
    stop: 'Stop',
    pick: 'Choose a door in the widget settings.',
    noData: 'No reading yet',
  },
  fr: {
    state: 'État',
    since: 'Depuis',
    position: 'Position',
    open: 'Ouvrir',
    close: 'Fermer',
    stop: 'Arrêter',
    pick: 'Choisissez une porte dans les réglages du widget.',
    noData: 'Pas encore de lecture',
  },
  de: {
    state: 'Zustand',
    since: 'Seit',
    position: 'Position',
    open: 'Öffnen',
    close: 'Schließen',
    stop: 'Stopp',
    pick: 'Wähle ein Tor in den Widget-Einstellungen.',
    noData: 'Noch keine Messung',
  },
  es: {
    state: 'Estado',
    since: 'Desde hace',
    position: 'Posición',
    open: 'Abrir',
    close: 'Cerrar',
    stop: 'Detener',
    pick: 'Elija una puerta en los ajustes del widget.',
    noData: 'Aún sin lectura',
  },
};

const DAY = { en: 'd', fr: 'j', de: 'T', es: 'd' };

/** `95` (minutes) -> `'1 h 35 min'`; days past 48 hours (`'3 j'` in French). */
export function formatMinutes(minutes, language = 'en') {
  if (minutes < 60) {
    return `${minutes} min`;
  }
  if (minutes < 48 * 60) {
    const rest = minutes % 60;
    return rest ? `${Math.floor(minutes / 60)} h ${rest} min` : `${minutes / 60} h`;
  }
  return `${Math.floor(minutes / 1440)} ${DAY[language] ?? DAY.en}`;
}

/** Thrown by an action that failed: Gladys shows the message in red. */
export class ActionFailure extends Error {
  constructor(text) {
    super(text.en);
    this.message = text;
  }
}
