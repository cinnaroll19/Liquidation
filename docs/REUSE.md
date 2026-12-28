# Parts you can reuse

> 中文摘要：這頁只列實際能拆出去用的東西，並寫清楚各自還依賴什麼。程式採 MIT 授權，複製時請保留 [LICENSE](../LICENSE) 的聲明。

Everything on this page is under the [MIT License](../LICENSE): keep the copyright notice when you copy a file. These are files from a game, not published packages. There are no npm releases and no promise that their interfaces stay the same.

## Works on its own today

| Part | What it gives you | Needs | See it work |
|---|---|---|---|
| `js/network.js` | Two-player rooms with a five-digit code over WebRTC, with CDN fallbacks, relay support, and a same-browser mode for testing offline | An object with status texts at `CD.TX.net`; PeerJS for real networks. `pack` and `unpack` are specific to this game: ignore them | `examples/room-chat.html` |
| `js/audio.js` | More than 60 game sounds made with Web Audio, and the `tone()` and `noise()` functions they are made of. Handles the "first tap" rule and interruptions on iOS | Nothing | `examples/sound-board.html` |
| `tools/turn-worker.js` | A Cloudflare Worker that gives out short-lived TURN credentials without exposing the key | A Cloudflare account; change `ALLOW` to your own address | [Network](NETWORK.md#relay-servers) |
| `tools/serve.mjs` | A static file server in one small file for tests | Node | `npm start` |

## Useful as a whole

| Part | What it gives you | See it work |
|---|---|---|
| Rules + AI without a browser (`tests/helpers/engine.mjs`) | Seeded, repeatable matches in Node: for balance statistics, for trying out your own bot, or as an example of testing a classic-script game without changing it | `examples/headless-match.mjs` |
| `js/map_data.js` + `tools/map-metrics.mjs` | A text format for tile maps with heights, version conversion, a reachability check, and numbers for how open an arena is | `examples/validate-map.mjs`, [Maps](MAPS.md) |

## Worth reading rather than copying

- `js/textures.js`: tileable textures painted on a canvas with a fixed seed. Its `Brush` class draws across the edges so that the result repeats without seams.
- `js/update.js`: how a static page added to the home screen notices a new version. `sw.js`: opening without a network, without getting stuck on an old version. It knows this game's element IDs.
- `drive`, `flood3D` and `raycast` in `js/game.js`: movement on ramps and ladders, path finding across heights, shots over cover. They depend on the compiled map.

If you use one of these and an interface gets in your way, open an issue. Separating a module further is only worth it if somebody needs it.
