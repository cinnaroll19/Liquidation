# The computer opponent (`js/ai.js`)

> 中文摘要：AI 和玩家用同一套指令，也受同一套迷霧限制，不會偷看。每 0.1 秒想一次「現在要做什麼」，每一步處理走位和瞄準。難度只改反應、準度、轉身速度和用技能的積極度；第四級「覺悟」另外會左右晃、閃子彈、算準才借弓，也記得對手愛不愛借弓。

```js
sim.bots[1] = new CD.Bot(sim, 1, false, 2);   // simulation, player, show warnings?, level 0–3
```

`Sim.step()` calls `bot.update(dt)` before it moves the players. A bot writes its movement to `me.in` and uses `sim.cmd()` for everything else, as a person would.

## What it is allowed to know

`perceive()` asks `CD.seesFoe()`, the same function that decides what you see. When the opponent is hidden, the bot only has the last known position, noises the game also shows to people (ripples, radar pings), and `S.know[i]` for the contracts. A test puts a wall between the two players and checks that the bot does not know where the other one is.

If you add a sense, base it on something a player could notice too.

## One update

| Step | Function | How often |
|---|---|---|
| See, remember, estimate the opponent's speed | `perceive` | Every step |
| Choose a goal: borrow, settle, short, steal, hide, fight, pick up | `think`, then `fight`, `search`, `hideout`… | Every 0.1 s |
| Avoid smoke, trains, seals, water; leave a losing fight | `danger`, `flee`, `hazard` | Every 0.1 s |
| Use skills: each has a method with the skill's name that returns `[urge, target]` or nothing | `useSkill` | Every 0.1 s |
| Follow the path | `steer` | Every step |
| Awake only: strafe in a gunfight, step out of the way of a bullet | `weave`, `evade` | Every step |
| Turn, lead the target, charge, shoot | `aim` | Every step |

## Levels

`LV` at the top of the file holds one object per level: `see` reaction time, `err` aiming error, `gap` extra pause between shots, `owe` hesitation before borrowing, `turn` turning speed, `skill` eagerness to use skills, `fool` chance to fall for a decoy, `chg` use of charged shots, `jk` sidestepping. A higher level gets no extra information, health or damage.

The levels are Easy, Normal, Hard and Awake (簡單、普通、困難、覺悟). Awake has the eyes, aim and reactions of Hard and three more values. `dodge` is how often it tries to avoid a bullet it sees, `react` the seconds before it starts to move, and `pro` turns on the rest:

- `weave`: it strafes during a gunfight and changes sides at irregular moments.
- `lend`: it borrows the bow when two arrows would finish the round or when it is ahead, hardly ever when it is far behind, and answers a borrowed bow with the shield.
- It keeps out of sight of an opponent who holds arrows, unless it is protected.
- `altar`: with both skills spent and nobody around, it turns the hourglass.
- `nook`: when it is 2 health behind, it sees the next rune early, as a player does, and waits for it in the trees or behind cover.
- `recall`: it counts how often you borrowed the bow in this match. If you did in half of the rounds, it goes for the contracts first. Nothing is stored after the match.

How much each part is worth, against a scripted opponent that strafes, shoots fast and borrows on sight (share of rounds won; 130 to 400 rounds each, about ±5 to 8 points): Hard 45–55 %, Awake 72–78 % on five maps. Against Hard, Awake wins about 72 %. In an earlier round of tests with everything on at 72 %, switching off `lend` gave 60 %, the dodge 61 %, the shorter pause between shots 63 %, the memory 67 % and keeping out of sight 68 %. Without the strafing it fell from 75 % to 68 %. Learning how far to lead a target and hiding right after a shot were tried too. Neither helped, so they are not in the game. These are AI matches: how hard it feels to a person has not been measured.

## Measuring a change

```bash
npm run match -- --games 20 --heroes 0,3 --level 1 --seed 1
npm run match -- --games 20 --heroes 3,0 --level 1 --seed 1   # swap sides
```

The same seed gives the same matches. A change to the AI also changes how random numbers are used, so compare averages over many games, not single matches.
