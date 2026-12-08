// Where the live coop feed comes from. Nothing here is secret: the broker
// address and topic names are public, and anyone who connects still needs a
// username and password, which the keeper types in on the "Connect" screen.
// Never put a password in this file (it is published on GitHub Pages).

export const config = {
  // The broker's secure WebSocket address, for example EMQX Cloud Serverless:
  //   wss://<deployment>.emqxsl.com:8084/mqtt
  // Any MQTT broker with WebSockets over TLS works.
  // Leave as '' to make the keeper paste it on the Connect screen the first time.
  brokerUrl: '',
  // All topics start with this. One coop = one base topic.
  baseTopic: 'chickengate/coop1',
  // The board publishes status at least this often; older than this = "not heard from".
  staleAfterSec: 180,
};
