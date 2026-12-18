# Coup — Court of Ashes

A bilingual local browser prototype of Coup with an illustrated palace skyline and felt tabletop, five full-bleed WebP role portraits, a silver circuit-pattern deck back, silver octagonal coin markers, restrained holographic foil, solo bots, and server-hosted private rooms.

## Run locally

Requires Bun 1.4 or newer.

```sh
bun install
bun run dev
```

Open `http://localhost:3211`. Set `PORT=4173` to use another port. Online rooms and room signaling are served over WebSockets from the same process.

## Room voice and camera

Voice and camera are optional and start off. Each player opts in with separate microphone and camera buttons in the room. Media travels directly between connected players with WebRTC; the server relays only room-scoped offer, answer, and ICE messages. Self preview is muted, and leaving the room or closing the page stops local tracks.

Camera and microphone access requires `localhost` or a secure HTTPS origin. Deployments must serve the page over HTTPS and use WSS for signaling. The app uses a public STUN server by default. For networks that need a relay, set TURN values on the Bun server:

```sh
WEBRTC_TURN_URLS='turn:turn.example.com:3478,turns:turn.example.com:5349' \
WEBRTC_TURN_USERNAME='your-turn-username' \
WEBRTC_TURN_CREDENTIAL='your-turn-credential' \
bun run dev
```

Use short-lived TURN credentials in a public deployment. The current mesh is intended for rooms of 3–6 players; each participant connects to the other participants, so network use grows with room size. Media can fail on restrictive networks without a reachable TURN service. Game play remains available when media is denied or unavailable.

## Build and verify

```sh
bun run build
bun run start
bun test
```

`bun run start` serves the built `dist/` output. `bun test` exercises 3–6 seat games, public/private card views, challenge proof and decline, challengeable blocks, forced Coup, Ambassador exchange, and eliminated targets during a challenge.

## Prototype limits

- Rooms support 3–6 human players. Room state and hidden hands stay in server memory and disappear when the process stops. A session ID in `sessionStorage` lets a browser reconnect while the same server process is running.
- Rooms have no account system, persistence, moderation, reconnection grace period, or deployment hardening. Use a trusted network for play.
- Room voice/video is peer-to-peer mesh with room-scoped signaling, not a media server. Real-world camera/microphone and restricted-network behavior depends on browser permissions and STUN/TURN reachability.
- The browser prototype does not connect to Board Game Arena. The included rule PDF is for local reference; the palace and table images are `assets/court.webp` and `assets/table.webp`, and role portraits are in `assets/cards/`.
- Reduced-motion and mute settings are local preferences. No hand or room state is saved to browser storage.
