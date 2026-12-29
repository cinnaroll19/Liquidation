# LIQUIDATION / 清算

[![CI](https://github.com/cinnaroll19/Liquidation/actions/workflows/ci.yml/badge.svg)](https://github.com/cinnaroll19/Liquidation/actions/workflows/ci.yml)

**English** · [繁體中文](README.zh-TW.md)

A 3D isometric 1v1 duel for the browser, built around debt. Borrow a longbow or a shield before you have earned it, then reach the original contract to settle. If your opponent destroys the contract first, you have been shorted, and you are liquidated.

**Play it: <https://cinnaroll19.github.io/Liquidation/>** (desktop or phone, nothing to install; English and Traditional Chinese, chosen from your browser's language and switchable in the settings)

![A duel in Vault Zero: both players are in debt](docs/images/en/battle.webp)

| Lobby | Phone, landscape | Map editor |
|---|---|---|
| ![Lobby](docs/images/en/lobby.webp) | ![Touch controls](docs/images/en/phone.webp) | ![Map editor](docs/images/en/editor.webp) |

## Features

- **Debt as the core mechanic.** Every advance starts a countdown and gives your opponent a way to kill you that does not depend on your health.
- **13 heroes** with two skills each, from smoke and tow hooks to freezing a contract.
- **11 built-in maps** with three height levels, tides, blackouts, trains, zip lines and one-way teleporters, plus a **map editor** whose maps can be shared as text.
- **Three AI levels** that play under the same fog of war as you.
- **Online 1v1**, peer to peer over WebRTC: quick match pairs you with whoever is waiting while you fight the AI, or invite a friend with a five-digit room code.
- **Training ground and a guided tutorial.**
- **Mouse and keyboard or dual-stick touch**, with a layout you can rearrange.
- **English and Traditional Chinese.** Two players can use different languages in one match.
- **No build step.** Plain HTML, CSS and JavaScript; textures and sounds are generated in code.

## How a round works

1. For the first 5 seconds both contracts are sealed. Shoot, dodge, take position. Tap for 1 damage, hold half a second for 1.5. You have 7 health.
2. The contracts appear. Now you can **borrow**: a longbow with 2 arrows (12 s to repay) or a shield (10 s).
3. **Settle** by touching the matching contract. You keep the item.
4. **Default** if the time runs out: you lose 3 health and the item.
5. **Short** your opponent by destroying the contract they owe. They are liquidated 2.5 seconds later at any health.
6. **Go long** when you are hurt: hold Use at a contract nobody owes and guard it for 4 seconds to heal 1.5. Your opponent breaks the bet by standing there for a second, and you lose 1.

First to 5 rounds wins.

## Controls

| Action | Keyboard and mouse | Touch |
|---|---|---|
| Move | WASD or arrow keys | Left half of the screen |
| Quick shot / charged shot | Click / hold left button for 0.5 s | Tap / hold the large button, then flick to aim |
| Settle, short, climb, pick up | Space | The button that lights up |
| Skills | R, T | Blue and purple buttons |
| Borrow longbow / shield | 1 / 2 | Red buttons |
| Chop, lift or push | C, F | Axe and barrel buttons |
| Rotate, zoom | Q/E, wheel | Buttons at the top right |
| Mute, menu | M, Esc | Buttons at the top right |

These are the defaults. Every key can be changed under Settings, Key bindings; mouse buttons work too.

## Run it locally

Double-click `index.html`, or serve the folder, which also lets phones on the same network open it:

```bash
git clone https://github.com/cinnaroll19/Liquidation.git
cd Liquidation
python3 -m http.server 8000      # then open http://localhost:8000
```

The first visit needs an internet connection, because Three.js and PeerJS come from a CDN. To host your own copy, publish the repository root with any static host. `.nojekyll` is there for GitHub Pages.

### Quick match

Press **Quick match**. You fight the AI until another player turns up, then both of you switch over after a three second countdown. The map is a random small one, and strangers see your hero but not your name. There are no ranks. The two devices connect directly, so a technical rival might find your IP address; the game tells you this the first time.

### Online play across networks（跨網連線）

Two devices connect directly where possible and fall back to a relay (TURN) otherwise. The default relay is PeerJS's shared server, without any guarantee. `tools/turn-worker.js` is an optional Cloudflare Worker for running your own; the steps are in the [Chinese README](README.zh-TW.md#跨網連線手機-4g5g公司網路).

## How it is built

| Part | File | Details |
|---|---|---|
| Rules, 3D view, HUD, input | `js/game.js` | [Architecture](docs/ARCHITECTURE.md) |
| Computer opponent | `js/ai.js` | [AI](docs/AI.md) |
| Pace and balance figures | `tools/duel-metrics.mjs` | [Balance](docs/BALANCE.md) |
| Map format and built-in maps, editor | `js/map_data.js`, `js/editor.js` | [Maps and editor](docs/MAPS.md) |
| Rooms, WebRTC, snapshots | `js/network.js` | [Network](docs/NETWORK.md) |
| Sounds, textures, icons | `js/audio.js`, `js/textures.js` | [Reusable parts](docs/REUSE.md) |
| All text shown to players | `js/text.js` (Chinese), `js/text_en.js` (English) | [Architecture](docs/ARCHITECTURE.md#text-and-languages) |

The simulation does not know about the screen: it takes commands, advances in time steps and reports events. The local player, the AI and the remote player all use the same commands, so the whole rule set also runs in Node, and that is how it is tested.

## Tests and examples

Node 22 or later. The first group needs no `npm install`.

```bash
npm test                         # syntax, rules, maps, save and protocol compatibility, AI matches
npm run match -- --games 10 --map 殘潮碼頭 --heroes 0,3 --seed 7
npm run check-map -- my-map.json # check a map exported from the editor

npm ci && npx playwright install chromium
npm run test:browser             # the real page in a real browser
```

[`examples/room-chat.html`](examples/room-chat.html) and [`examples/sound-board.html`](examples/sound-board.html) use the network and audio modules without the game.

## Status

A young hobby project: the first public version is from 25 December 2026. It is maintained by [cinnaroll19](https://github.com/cinnaroll19), and most of the code was written with an AI coding assistant under the maintainer's direction. Changes are listed in the [changelog](CHANGELOG.md).

Known limits: both players need the same version of the page; there is no game server, so a modified page could cheat (the host decides the rules, and the guest receives the full state).

## Contributing

Bug reports, maps and small fixes are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

The project's own work is under the [MIT License](LICENSE): code, maps, sounds, textures, models, text, documentation and screenshots. Three things are not covered: the logo and app icon in `icons/`, the calligraphy pictures in `img/titles/`, and other people's work listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). [docs/LICENSING.md](docs/LICENSING.md) says where every kind of file came from.
