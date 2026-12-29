# Changelog

Written from the commit history. There are no numbered releases yet, so entries are grouped by day. **Protocol** is the number in `js/network.js`: two players can only connect when it is the same.

## Unreleased

### Added
- The game opens without a network once it has been visited online: AI matches, training and the map editor work, online play does not. Online, every file is still asked from the server first, so nobody is kept on an old version. `sw.js` does this
- A start-up screen that is there before the scripts have loaded, with a reload button if loading takes longer than 20 seconds
- A phone that opens the game for the first time is told how to put it on the home screen, and how to switch off portrait lock. On Android there is an install button when the browser offers one. Inside Threads, Instagram, LINE and other apps, which have no full screen, the card first leads to the real browser, with a button that copies the link
- Key bindings: every action can move to another key or mouse button, in the settings. A key that is already in use is swapped, the hints and labels follow, and the defaults can be restored
- A fourth AI level, Awake (覺悟). It strafes, steps out of the way of bullets, borrows the bow when two arrows finish the round, keeps away from an opponent who holds arrows, and remembers within a match whether you like to borrow. It sees no more than you do, and has no extra health or damage. The other three levels play exactly as before
- Result page: a review of every round. How it ended (combat, default or short), the moment that mattered, and when contracts were borrowed, settled or destroyed. Everything comes from what was recorded in the match. Enter starts a rematch, and the button stays in view
- `tools/duel-metrics.mjs` also counts comebacks from 2 health behind and players who go from 4 or more health to none within 2.5 seconds
- `tools/duel-metrics.mjs` measures how rounds play out, with paired seeds; the figures behind the changes below are in `docs/BALANCE.md`. `?open=8`, `?pay=3` and `?cap=0` in the address change the opening time, the storage fee interval and its limit for your own matches
- A warning when the connection is weak, and warnings for the moving wall, the frying pan and the loaded dose
- Cancel a charged shot with the right mouse button, and an aimed skill on the phone by dragging back to the centre
- Quick match: pairs you with another waiting player. You fight the AI meanwhile and switch over after a three second countdown. No server of our own, no ranks, and strangers do not see your name
- English interface. New visitors get their browser's language, everyone can switch in the settings, and existing players keep Chinese until they do
- Two players can use different languages in the same online match
- The map mechanics cards have a second set of pictures with English labels
- Automated tests for syntax, rules, maps, save and protocol compatibility, AI matches and the real page in a browser, with a GitHub Actions workflow
- Examples: headless AI matches, a map checker, and pages that use the network and audio modules on their own
- English README, contribution guide, architecture and module documentation, issue and pull request templates
- MIT License for the project's own work, a licensing inventory and third-party notices

### Removed
- The circuit breaker that halted all fire for 2 seconds after a fast loss of health (added with protocol 30, below). `?halt=` in the address does nothing any more

### Changed
- Bow fights are fairer on a phone. The camera now moves far enough to keep a rival you can see on the screen; before, one shooting from below you was off the screen more than half of the time. Tapping with the longbow locks on up to 9 tiles instead of 7 and drifts less beyond, about as much as the hard AI
- An AI blinded by Out of Focus has to find you again afterwards. It used to keep its aim and shoot the moment the effect ended
- A shot tapped during the cooldown is kept and fired as soon as it can be. Earlier taps were dropped, up to 0.7 seconds of them with the longbow
- A finger whose release never reached the page no longer blocks the shoot button or the joystick. Every finger is checked against the ones really on the screen, so a second finger or a palm cannot take the joystick away from the thumb
- The joystick has a fixed place at the lower left and no longer moves under the thumb. Anywhere on the left half still works. In the custom layout it can be moved, or set to float as before
- The joystick follows your thumb more evenly. It only snaps to straight lines within 4 degrees instead of 11, and reaches full speed a little sooner
- The minimap moved to the top left, with your own debts below it
- **Protocol 32.** Going long, the opposite of a short: when you are hurt, hold Use at a contract nobody owes and bet that it will hold for 4 seconds. If it does you heal 1.5 and can still equip it. Your rival cannot take it meanwhile, only break the bet by staying next to it for 1 second; shooting, leaving or being hit starts that over. A broken bet costs 1 health, and so does moving the contract yourself, but never the last of it. Once per player and round. A tap still equips, on release while you could go long. The AI uses it from normal upwards. `?long=0` in the address switches it off
- The longbow is weaker, still protocol 32. Settling adds 1 arrow (2 at most) instead of refilling to 2, so one contract gives 3 arrows at most. Arrows of your own last 10 seconds, shown on the shoot button and on both name plates. One layer of shield stops one arrow; an arrow used to break both. `?bow=0` in the address removes the time limit
- The Lawyer is stronger: Stay of Execution moves debts by 7 seconds instead of 5 (still 2.5 under liquidation), Contempt of Court lasts 4 seconds instead of 2.5, and both are ready 4 seconds sooner (19 and 18 seconds)
- **Protocol 31.** Charged shots deal 1.5 instead of 2, and every skill that wounds deals 0.5 instead of 1: Forced Tow, Bulldoze, Forced Entry, No One Home, and the bolts Sent Back returns. The circuit breaker now needs 2.5 health within 1.5 seconds instead of 3, so that a charged shot followed by a tap still sets it off. Health bars show half a point. A shield still loses whole layers, so a charged shot breaks two, and healing stops at the maximum. `?hv=2&cut=1` in the address brings the old numbers back for your own matches
- On a phone every skill with a direction or a landing spot is aimed by dragging its button: Leap, Wall, Bulldoze, Stand-in, the hose, the axe and the fuse box used to go wherever you were looking. The thumb travels the same distance for every skill, full range is at the ring around the button, and near the edge of the screen the way gets shorter. The preview on the ground is computed by the rules themselves, so what it shows is what happens. These skills now go off when the button is let go
- A skill pressed up to 0.35 seconds before it is ready is kept and goes off as soon as it can
- A throw past its range or over the edge of the map stays on the line it was aimed along. It used to slide sideways along the edge
- On phones all touches on the arena and the controls are kept from the browser, and the back gesture no longer leaves the page during a match: against the AI it pauses, online it is ignored. Gestures of an app around the page, such as pulling a sheet down to close it, never reach the game and cannot be stopped from inside
- The lobby no longer waits until all 13 hero portraits are drawn; they are filled in one by one, the chosen hero first. Effects are also prepared a little at a time after the lobby is up, or all at once when a match starts earlier
- Tablets held sideways and small windows (900 to 1100 pixels wide) use the wide lobby, so the button that starts a match is on the first screen
- **Protocol 30.** Circuit breaker: whoever loses 3 health within 1.5 seconds and survives halts all fire for 2 seconds. Neither shots nor skills hurt anybody, while moving, picking things up, settling, grabbing and destroying contracts go on and debts keep running. Once per player and round at most. The AI takes cover meanwhile. `?halt=0` in the address switches it off
- **Protocol 29.** Beaten to a contract, you get supplies: 1 arrow and 1 layer of shield land a few steps away, on your way to the other contract if it is still there, but not right beside it, where the box would hide it. Only you can take them, once a round, without a debt. All AI levels fetch them. `?back=0` in the address switches it off
- Messages in a match stay long enough to be read. One in four of the large ones used to be replaced within 0.7 seconds, among them the explanations that appear only once; now it is one in ten, most of them just under that time. Alarms still come at once, and an explanation that was cut off is shown again next time
- The teleporters of Vault Zero no longer lead from one contract to the other. The entrances moved to the corners and the exits to where the entrances were, so the winner of the first contract does not reach the second one sooner than the loser. Between AI players of the same strength, the first to use a contract wins 60% of the rounds instead of 67% (hard) and 56% instead of 63% (Awake)
- New map names: 退潮港口 is now 殘潮碼頭 (Ebb Pier), 爛尾樓工地 is 未竟高樓 (Half-Built), 打烊的夜市 is 熄燈暗市 (Blackout Market), 雙月深林・小 is 弦月淺林 (Crescent Woods), and 零號清算所 is called Vault Zero in English. Layouts and rules are the same. Saved, exported and received maps with an old name get the new one when they are opened
- New logo in the lobby and new app icon. Home screens that already have the game keep the old one until it is added again
- Shorting a contract, a liquidation, the last hit of a round and the end of a match are staged: a short freeze, a push of the camera, and drained colours in which only red and gold survive. The moment of the short itself stays readable, because both players are still fighting: a dry red stroke across the screen and a few hairline cracks, no glow and no flash. Being shorted closes in on you with a heartbeat that gets faster until the 2.5 seconds are over. The match closes with 1.6 seconds of widescreen before the result; Enter, a click or a tap skips it. New synthesised sounds go with it, and everything else is quieter for 120 ms. Only the picture and the sound changed, not the rules. With reduced motion only the words fade in
- A liquidation looks different from the two sides. Whoever is liquidated sees the light fade, a row of candles climb until one long needle comes straight down, the whole screen crack like a sheet of glass and fall away piece by piece, and a red heartbeat line run from left to right and go flat. The arena stays visible, the camera hardly shakes and the phone only ticks. The winner sees none of that: a gold and a white cut cross over the rival, a gold wave and slow gold dust spread from the spot, and threads of light come back to the winner, with a sound of its own
- Everyday play is a step brighter, with warmer lights and inkier shadows, and the players have a thin rim of light that lifts them off the ground
- An ordinary kill shows 一筆勾銷 or 血本無歸 for a little over a second, at half the size and without hiding the controls
- In Chinese, six of the eight big words are calligraphy pictures laid over the scene. The other two (違約清算, 血本無歸) can be added by putting a file into `img/titles`
- Words without a picture are set in a brush typeface, each character with its own size, height and angle, over a dry brush stroke instead of a box. English uses Cinzel. Both fonts are embedded, 17 kB together, and work offline
- The 3D parts of these scenes are built once when the page loads and nothing is created while they play. The one to two seconds they last are not counted by the automatic picture quality
- **Protocol 28.** A teleporter takes you when you stop on it, not when you run across. The entrances of Vault Zero stand in passages one tile wide, so whoever ran along the edge of the map was sent away without wanting to. Stopping for 0.08 s is enough, pushing against the wall counts, and the label says so
- **Protocol 27.** Runes appear after 6 seconds instead of 9, and 5 seconds after the last one was taken instead of 14. A player who is 2 health behind sees the next one early, with its place and kind; the leader sees it only once it is there. Before, more than half of the time after the first 9 seconds passed with nothing on the map to go for
- **Protocol 26.** The hourglass altar works in every round: stand on it for 2 seconds instead of 3 and both your skills are ready at once. Open debts still move by 3 seconds. Before, it did nothing unless somebody had borrowed, yet the game said that debts had changed. A label now says what it does, and the message only names what happened
- **Protocol 25.** Both contracts open after 5 seconds instead of 8. Before, somebody was already down to 3 health in every second round when borrowing became possible, and on hard one round in five was over
- The storage fee is paid at most three times a round. Hiding with a contract did not win more rounds, but one in five of them took longer than 40 seconds
- The camera flash charges for 0.35 s first. Turning away was always meant to be the counter, but nobody could do it in time
- Quick match: when a rival leaves in the middle of a match, the search goes on by itself, as the README said. When they leave after the match, the result stays on the screen, also in rooms
- **Protocol 24.** Builder: Scaffolding is replaced by Bulldoze, which works with the poured wall. Push the wall 5 tiles: a hit deals 1 and shoves the rival along, pinning them stuns for 0.6 s, and the wall stays as cover. Without a wall a single block pushes them back. The AI avoids standing in front of a wall
- Storage fee: carrying a contract heals 1 every 2 seconds, or gives 1 shield at full health. Carrying one away used to be worse than equipping or destroying it on the spot. The AI carries more often when it is hurt
- The spawn points in the map editor are now called 甲方 and 乙方
- Heroes no longer have spoken lines in the lobby and on the result screen
- The result screen no longer shows a closing line after a win
- Three weaker heroes got stronger, nobody got weaker. Tow man: both cooldowns 9 → 7.5 s, and a towed rival is slowed for 1.2 s. Firefighter: cooldowns 8 → 6.5 s and 10 → 8 s, and a rival hit by the hose cannot shoot for 0.8 s. Courier: cooldowns 12 → 10 s and 5.5 → 4.8 s

### Fixed
- Every change to a map with another theme left a few 3D shapes behind in graphics memory
- A skill pressed during a short pause was lost when the picture froze for longer than the pause, as it can on a slow phone. It now waits in game time
- In the lobby of a phone held sideways, the name plate of the hero showed only “N.”
- In the browser inside some apps, dragging the stick could pull the whole page up and down. The page no longer hands these drags to the browser
- On very narrow phones the English names of the AI levels ran into each other
- Visitors from those apps were told to tap Safari's Share button, which is not there
- The kill that won a fourth round showed its effects without the words: the score had already counted it, and it was taken for the end of the match
- Walking out of a teleporter with a contract holds you for a quarter of a second, and a skill pressed in that moment was lost without a word. It now fires as soon as you can move, longer holds say so, and the notice mentions the pause
- The scene behind 清算成立 was too bright and competed with the words
- While you were being liquidated, the seconds stuck out of the debt card on phones and in English
- Labels in the arena keep clear of the health bars, the buttons, the minimap and the cards. They move the shortest way out, and where that is too far an arrow at the edge shows the direction instead
- While you carry a contract, the hint at the bottom says what the keys do now (equip, put down, hide) instead of offering to carry it
- English: the buttons of the training panel are no longer cut off, and the name of the hero on the stand stays on one line and away from "Drag to turn"
- Tutorial and training ground: the task card is smaller and no longer covers the dummy on a phone held upright
- Phone layout: in a browser that paints transparent gradients black, a black ellipse covered the arena and the round buttons lost their icons. The vignette, the warning arc and the button rings no longer use such gradients; they look the same as before
- Messages that have faded out are now hidden, so screen readers and tools that read the page do not take "the round has not started" or "contracts open" for the current state. The first one also disappears when the round starts, and an outdated notice no longer waits in the queue
- On devices that draw fewer than about six pictures a second, matches ran up to 1.5 times too fast, and notices such as "contracts open" stayed on the screen long after the fact. Both now keep real time
- When the browser takes the 3D view away, the game says so and pauses matches against the AI. It used to go on with nothing to see
- Phone: short messages no longer cover the active effect label
- The light around a player who settled a debt covered them for about a second
- "No such room" now also mentions that both sides need the same version
- Being hit by the train could leave you wedged against cover or a barricade. You now fly over low cover and always land on free ground beside the track

## 2026-12-27 · protocol 23

### Changed
- Redrew the four city maps (退潮港口, 爛尾樓工地, 打烊的夜市, 末班地鐵站) with fewer obstacles and longer lines of fire
- Moved the camera further out on every screen size
- New screenshots for the map mechanics cards

### Fixed
- The whole picture turned blurry on touch devices
- The debt countdown above a player overlapped the contract label

## 2026-12-26

### Added
- Seven more heroes: firefighter, surgeon, accountant, courier, photographer, electrician, cook
- Maps 四野荒城 (63×45), five maps with moving terrain, and 零號清算所 with one-way teleporters
- Charged shots, flick shots, contracts sealed for the first 8 seconds, rotating contracts and corner shards on the largest map
- Guided tutorial, map mechanics cards, 3D showcase in the lobby, home screen icon
- Automatic update of open pages; separate graphics profiles for desktop and phones
- Bug report section in the README; optional TURN worker for difficult networks

### Changed
- Matches are longer: 7 health, a default costs 3, first to 5 rounds
- New lobby, HUD and world text; the first three heroes became a ranger, a tow truck operator and a fortune teller
- Wider stairs that keep players from slipping off
- Balance changes for several heroes

### Removed
- The blink, one of the three things that could be borrowed; and frosted glass panels on touch devices

## 2026-12-25

### Added
- First public version: 1v1 against the AI or online with a room code, three height levels, fog of war, borrowing, settling and shorting, map editor, training ground, touch controls
- Six heroes: three fantasy characters, then a lawyer, a builder and a magician

### Changed
- The camera faces the map squarely; full-screen help on iPhone
