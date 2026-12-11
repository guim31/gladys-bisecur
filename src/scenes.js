// -----------------------------------------------------------------------------
// Scene action `door_command`: open, close or stop a door from a scene, only
// when "Allow commands" is on (an ActionFailure otherwise: the scene logs it
// and continues). The trigger `door_open_too_long` is fired by src/app.js.
// -----------------------------------------------------------------------------

export const SCENE_ACTION_KEYS = ['door_command'];

export function createSceneActions(app) {
  return {
    door_command: async (fields = {}) => {
      // `sent: false`: nothing was needed (already closed, not moving).
      const { sent } = await app.sendCommand(fields.device, fields.command, 'scene');
      return { sent };
    },
  };
}
