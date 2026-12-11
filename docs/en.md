# Hörmann BiSecur

Follow and control your Hörmann garage doors and gates from Gladys, through
the [BiSecur](https://www.hormann.com/) gateway, **locally**: the integration
talks to the gateway on your network, without the Hörmann cloud.

> Developed without the hardware: feedback welcome. The integration follows
> the gateway protocol documented by the community (pysecur3, bisdk,
> halacs/BiSecur), and it is tested against a simulated gateway and frames
> captured on real gateways.

## What you get

One device per door (a "group" of the BiSecur app), with:

- **Door**: opening sensor, open or closed (stopped part way or moving counts
  as open);
- **Door state**: open, closed, opening, closing, stopped part way (with its
  position), drive fault, no position feedback, gateway unreachable;
- **Open**, **Close**, **Stop** and **Impulse** buttons, plus **Light**,
  **Partial opening** or **Pedestrian opening** when the door has these
  channels in the gateway.

A scene trigger, a scene action and a dashboard widget come with it (Gladys
5.1 or later).

## Configuration

1. Install the integration: **Integrations → Install from GitHub**, address
   `https://github.com/guim31/gladys-bisecur`.
2. **Gateway address**: its IP address (give it a fixed address in your
   router).
3. **Gateway MAC address**: optional. Left empty, the integration reads it
   from the answers of the gateway; if the gateway does not answer, enter it
   (shown in your router and on the label).
4. **User** and **password** of a gateway user, created in the BiSecur app
   (the "admin" user works; a user dedicated to Gladys is cleaner). The
   integration only sees the doors this user may use.
5. **Refresh interval**: 15 seconds by default (5 to 3600). While a door moves,
   and for two minutes after a command, the doors are read every 3 seconds.
6. **Allow commands**: off by default. A garage door can hurt someone or let
   someone in: only turn it on if you want Gladys to control it.
7. In **Discovery**, add your doors to Gladys. Only the added doors are read.

Feature names follow the **Language** setting (French by default) and are set
when a door is added.

## Commands

The gateway only sends an **impulse**, like a press on the remote: the door
goes open, stop, close, stop. So that **Open** never ends in a closing, the
integration reads the door right before sending, and:

- **Open** only sends the impulse to a closed door (already open or opening:
  nothing is sent);
- **Close** only sends the impulse to an open door;
- **Stop** only sends the impulse to a moving door;
- on a door stopped part way, without position feedback or with a fault, Open
  and Close are refused: use **Impulse**, which always acts like the remote;
- a door with dedicated "up" and "down" channels uses them directly.

Nothing is ever sent without an explicit action (button, widget, scene
action), and nothing while **Allow commands** is off.

## Actions

- **Test the connection**: connects to the gateway, shows its MAC address and
  lists the doors of the user with their state, then refreshes the Discovery
  tab. A refused password or a user without doors shows in red.

## Scenes

- Trigger **Garage door open too long**: fires once per opening when the door
  has been open (or stopped part way) for 5, 10, 15, 30 minutes, 1, 2 or
  4 hours, the chosen time. The scene can read the door name and the minutes.
  The time counts from the first reading where the integration sees the door
  open.
- Action **Open, close or stop a garage door**: same rules as the buttons. It
  fails (and the scene goes on) when the command is refused.

The door state is also a regular device state: "door closed" scenes use the
**Door** opening sensor.

## Dashboard

**Garage door** widget: the state of a door and since when, its position, and
**Open** / **Stop** / **Close** buttons with a confirmation when commands are
allowed. Settings hide the position or the buttons.

## Limits

- The gateway must be reachable from Gladys (TCP port 4000). Never expose it
  to the Internet.
- No automatic search: the gateway is found by UDP broadcast, which the
  isolated container does not see. Enter its address.
- Doors paired by copying a remote often give no position: the state shows "No
  position feedback" and only the impulse is sent. Pairing through the gateway
  ("transmit") gives the position.
- The gateway copes badly with fast requests: the integration spaces them and
  keeps a single connection.

## Troubleshooting

- **The gateway does not answer**: check its address, enter its MAC address,
  and check that the BiSecur app sees it on the same network.
- **User name or password refused**: check the user in the BiSecur app, then
  save the configuration again (a refusal is never retried in a loop).
- **No door**: give the user access to the doors in the BiSecur app.
- The logs of the integration say when the gateway goes away or comes back,
  and why a command was refused.

Not affiliated with Hörmann.
