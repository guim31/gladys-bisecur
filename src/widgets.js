// -----------------------------------------------------------------------------
// Dashboard widget `garage_door`: one door, its state and since when, its
// position, and Open / Close / Stop buttons (with a confirmation) when
// commands are allowed. The device name is the one given in Gladys.
// -----------------------------------------------------------------------------

import { WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { stateText } from './devices.js';
import { WIDGET_TEXT, formatMinutes } from './i18n.js';

const COLORS = {
  closed: WIDGET_COLORS.SUCCESS,
  open: WIDGET_COLORS.WARNING,
  stopped: WIDGET_COLORS.WARNING,
  opening: WIDGET_COLORS.INFO,
  closing: WIDGET_COLORS.INFO,
};

const LANGS = Object.keys(WIDGET_TEXT);

const flag = (value, fallback) => (typeof value === 'boolean' ? value : fallback);

function colorOf(door) {
  if (!door.online || door.feedback === false) return WIDGET_COLORS.NEUTRAL;
  if (door.fault) return WIDGET_COLORS.DANGER;
  return COLORS[door.status] ?? WIDGET_COLORS.NEUTRAL;
}

/** The content of the widget. */
export function widgetContent(app, { settings = {}, language }) {
  const lang = LANGS.includes(language) ? language : 'en';
  const text = WIDGET_TEXT[lang];
  const id = app.groupIdOf(settings.device);
  const name = id === undefined ? undefined : app.gladysName(id);
  if (id === undefined || !name) {
    return { ttl_seconds: 300, components: [{ type: 'text', variant: 'body', text: text.pick }] };
  }
  const door = app.doors.get(id);
  const components = [{ type: 'text', variant: 'heading', text: name.slice(0, 40) }];
  const items = [];
  const state = door ? stateText(door, lang) : undefined;
  if (!state) {
    items.push({ label: text.state, value: text.noData, color: WIDGET_COLORS.NEUTRAL });
  } else {
    items.push({ label: text.state, value: state.slice(0, 40), color: colorOf(door) });
    const known = door.online && door.feedback !== false && door.status;
    if (known && door.changedAt !== undefined) {
      const minutes = Math.max(0, Math.floor((app.now() - door.changedAt) / 60000));
      items.push({ label: text.since, value: formatMinutes(minutes, lang), icon: 'clock' });
    }
    if (known && door.position !== undefined && flag(settings.show_position, true)) {
      items.push({ label: text.position, value: `${door.position} %`, icon: 'sliders' });
    }
  }
  components.push({ type: 'status', items });
  if (app.config.allowCommands && flag(settings.show_buttons, true)) {
    components.push(
      {
        type: 'button',
        label: text.open,
        icon: 'arrow-up',
        style: 'secondary',
        action: { key: 'open', confirm: true },
      },
      {
        type: 'button',
        label: text.stop,
        icon: 'square',
        style: 'secondary',
        action: { key: 'stop', confirm: true },
      },
      {
        type: 'button',
        label: text.close,
        icon: 'arrow-down',
        style: 'secondary',
        action: { key: 'close', confirm: true },
      },
    );
  }
  return { ttl_seconds: 60, components };
}

/** The widget handlers, keyed as in the manifest. */
export function createWidgets(app) {
  return {
    garage_door: {
      get: (request) => widgetContent(app, request),
      action: async (actionKey, _params, { settings = {} } = {}) => {
        if (!['open', 'close', 'stop'].includes(actionKey)) {
          return app.command(settings.device, '', 'widget');
        }
        return app.command(settings.device, actionKey, 'widget');
      },
    },
  };
}

export const WIDGET_KEYS = ['garage_door'];
