# Architecture

> 中文摘要：規則模擬（`CD.Sim`）完全不碰畫面，只吃指令、推進時間、吐事件。玩家、AI、連線對手走同一套指令。沒有打包工具，每個檔案是一般 `<script>`，都掛在 `window.CD` 上。`js/game.js` 很長，用「════ 數字. 標題 ════」分節，搜尋標題就能跳過去。

Related pages: [Maps and editor](MAPS.md) · [AI](AI.md) · [Network](NETWORK.md) · [Reusable parts](REUSE.md)

## The idea in one picture

```text
 keyboard / touch ─┐
 AI  (js/ai.js) ───┼─ sim.cmd(player, command) ─► Sim.step(dt) ─► sim.out (events) ─► sounds, effects, banners
 network guest ────┘                                  │
                                                      └─► sim.S (state) ─► 3D view, HUD, minimap, snapshots
```

`Sim` never touches the DOM or Three.js. That is why it can run in Node for the tests, and why the host of an online match can use exactly the same code as a match against the AI.

## Files

Scripts are plain `<script>` files loaded in the order given in `index.html`. Each is a function that adds to one global object, `window.CD`. There are no modules and no bundler, so that the game also works by double-clicking `index.html`.

| File | Adds | Needs |
|---|---|---|
| `js/text.js` | `CD.TX`, `CD.LANG`, `CD.TONE`: Chinese text, text colours, choice of language | – |
| `js/text_en.js` | English text, same shape | – |
| `js/map_data.js` | `CD.Maps`: map format, built-in maps, conversion, storage | `TX`; `validate()` also needs `game.js` |
| `js/textures.js` | `CD.Tex`, `CD.icon`: painted textures and SVG icons | Three.js |
| `js/audio.js` | `CD.Audio`: synthesised sounds | – |
| `js/network.js` | `CD.Net`: rooms, messages, snapshots | `TX.net`, PeerJS |
| `js/ai.js` | `CD.Bot` | The rule helpers in `game.js`, at run time |
| `js/editor.js` | `CD.Editor` | `Maps`, `View`, `Game` |
| `js/stage.js` | `CD.Stage`: hero showcase in the lobby and on the result screen | Three.js, GLTFLoader |
| `js/game.js` | `CD.Sim`, `CD.View`, `CD.Game` and the rule helpers | All of the above |
| `js/update.js` | Reloads an open page when a new version is online, and installs `sw.js` | – |
| `sw.js` | Service worker. Asks the server first and uses the saved copy only when it cannot be reached. Three.js and PeerJS have the version in their address, so a saved copy is used right away | – |

Other folders: `img/mech` holds the pictures of the map mechanics cards, `img/titles` calligraphy for the big words of a liquidation and the end of a match, `blender` the scripts that generate the showcase model, `tools` things that are not part of the page, `tests` and `examples` what their names say.

### Pictures for the big words

White or coloured brush writing on pure black (`#000000`), about 1024 pixels wide, all four edges black. The page adds it to the scene with `mix-blend-mode: screen`, so black becomes see-through. Put a file with one of these names into `img/titles/` and the Chinese interface uses it instead of the typeface; no code has to change.

| File | Words | Who sees it |
|---|---|---|
| `win.webp` | 清算成立 | The winner of the match |
| `lose.webp` | 宣告破產 | The loser of the match |
| `short_boom.webp` | 做空爆倉 | Whose contract was shorted |
| `short_win.webp` | 做空得手 | Who shorted it |
| `late_boom.webp` | 違約爆倉 | Who ran out of time |
| `late_win.webp` | 違約清算 | The opponent |
| `clear_win.webp` | 一筆勾銷 | Whoever wins a round by an ordinary hit; half the size, under a second |
| `clear_lose.webp` | 血本無歸 | Whoever loses it |

## Finding your way in `js/game.js`

The file is long but ordered. Its sections are marked with `════ number. title ════`:

| Section | Contents |
|---|---|
| Top of the file | Every balance number: `WIN`, `MAXHP`, `RULE` (debt times), skill cooldowns in `SK` |
| 1 地形與視野 | Heights, terrain, line of sight, fog of war (`seesFoe`, `visionMap`) |
| 2 尋路 | `flood3D`, `findPath3D`, `pathCost` |
| 3 移動物理與彈道 | `drive` (movement), `raycast`, `traceShot` |
| 4 規則查詢 | Read-only questions: `useTarget` (what would the action button do now?), `borrowBlock`, `grabTarget` |
| 5 權威模擬 | `newState`, one function for each skill, `class Sim` |
| 訓練場, 新手引導 | `Train` and `Guide`, both subclasses of `Sim` |
| 6 3D 場景 | `CD.View`: building the arena, characters, effects, camera, graphics profiles |
| 7 HUD to 9 輸入 | Bars, banners, minimap, sounds and effects for each event, keyboard, mouse, touch |
| 10 主循環, 11 選單、啟動 | Frame loop, network ticks, menus, settings |

## The simulation

```js
const M = CD.Maps.compile(CD.Maps.normalize(map));   // read-only description of the map
const sim = new CD.Sim(M);
sim.cmd(0, { a: 'in', x: 1, z: 0, g: 0, p: 0 });      // move right, aim right
sim.step(1 / 60);                                     // advance by seconds
sim.out;                                              // events since you last emptied it, e.g. { e: 'shot', p: 0, … }
sim.S;                                                // the whole state
```

Commands, sent as `sim.cmd(player, command)`:

| `a` | Fields | Meaning |
|---|---|---|
| `in` | `x`, `z` (−1…1), `g` aim angle, `p` pitch, `h` charging | Input, held until the next one |
| `fire` | `g`, `p`, `h` | Shoot. `h` asks for a charged shot, granted only if it is charged |
| `use` | | Context action: settle, short, climb, take, throw a switch… |
| `long` | | Go long on the contract next to the player |
| `grab`, `chop` | | Lift, put down or push; use the axe |
| `skill` | `s` (0 or 1), `x`, `z` target for thrown skills, `g` direction in radians for directional ones (left out: where the player aims) | Hero skill |
| `b` | `k` (0 longbow, 1 shield) | Borrow |
| `pick` | `k` hero index | Hero for the next round |
| `mv` | `l`, a list of timed inputs | Only from the network guest, see [Network](NETWORK.md) |

Commands come from other people's browsers too, so `cmd()` must survive anything. `tests/rules.test.mjs` throws rubbish at it.

State worth knowing (`sim.S`): `phase` goes `ready` → `play` → `over` → … → `match`. `p[0]` and `p[1]` are the players, and they are **new objects in every round**, so do not keep references. `items.gun` and `items.shield` are the contracts. A player's `debts` hold `{ k, t, max, st }`, where `st` is `open` or `liq` (shorted). `know[i]` is what player `i` believes about the contracts, which can be out of date.

Time steps: a frame is cut into steps of at most about 1/60 s, so the game follows the refresh rate of the screen. The players take turns being updated first.

Randomness comes from `Math.random`. The tests replace it with a seeded generator, which makes whole matches repeatable.

## Text and languages

Every word a player can read is in `js/text.js` (Traditional Chinese) and `js/text_en.js` (English). The two objects have the same keys, and sentences with names or numbers are functions with the same arguments. `CD.TX` is the one in use. `index.html` refers to entries through `data-t`.

Never write the name of a key in a sentence. Write the action in braces, for example `{use}` or `{fire}`, and `{move}` for the four directions: players can change their keys (`Bind` in `js/game.js`), and the braces are replaced by the key they chose.

The language is chosen while the scripts load, because the other modules read `CD.TX` once. The order is `?lang=en` or `?lang=zh` in the address, the saved setting `cdj-lang`, then the browser. People who already had saved settings before there was an English version keep Chinese. The switch in the settings saves the choice and reloads the page.

Two things cross the network and are put into the reader's language there: the names of built-in maps (`Maps.title`; the stored name is always the Chinese one) and the reason the host gives for refusing an action (`CD.local`).

To add a language: write a file like `text_en.js` that ends with `CD.addLang(code, table)`, load it in `index.html` after `text.js`, add it to `LANGS` and to `norm` in `text.js`, and take the map mechanics pictures again with that language's labels (`img/mech/<folder>/`, named by `img`).

## Saved data

Settings, maps and the editor draft are in `localStorage` under names that start with `cdj-`. The prefix comes from an earlier name of the game. **Do not rename the keys**: players would lose their maps and settings. Old formats are converted when they are read, and `tests/compat.test.mjs` keeps an eye on both.

## Recipes

**Change a balance number.** Edit the constants at the top of `js/game.js`. Update the README and `tests/rules.test.mjs` if it is one of the published rules, and compare results with `npm run match`.

**Add a skill.** Add its cooldown to `SK`, with `aim: 'at'` and a range `r` if it is thrown to a spot, or `aim: 'dir'` if it only needs a direction; phones then let players drag to aim it, and `skillPlan` in the interface section draws the preview. Add a function with the same name to the skill object in section 5 (return `false` when it cannot be used, so that no cooldown starts), its text to `sk` in both text files, sounds and effects where events are handled, and a method of the same name in `js/ai.js`, or the AI will crash when it plays that hero. New state that the guest has to see goes into `pack` and `unpack`, which needs a new protocol number.

**Add a hero.** Add an entry to `HEROES`, text to `hero` in both text files, and a model in `heroGeo`. Heroes are referred to by index, so append new ones at the end.

**Add a map.** See [Maps](MAPS.md).
