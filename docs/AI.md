# The computer opponent (`js/ai.js`)

> 中文摘要：AI 和玩家用同一套指令，也受同一套迷霧限制，不會偷看。每 0.1 秒想一次「現在要做什麼」，每一步處理走位和瞄準。難度只改反應、準度、轉身速度和用技能的積極度。

```js
sim.bots[1] = new CD.Bot(sim, 1, false, 2);   // simulation, player, show warnings?, level 0–2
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
| Follow the path, dodge, strafe | `steer` | Every step |
| Turn, lead the target, charge, shoot | `aim` | Every step |

## Levels

`LV` at the top of the file holds one object per level: `see` reaction time, `err` aiming error, `gap` extra pause between shots, `owe` hesitation before borrowing, `turn` turning speed, `skill` eagerness to use skills, `fool` chance to fall for a decoy, `chg` use of charged shots, `jk` sidestepping. A higher level gets no extra information, health or damage.

## Measuring a change

```bash
npm run match -- --games 20 --heroes 0,3 --level 1 --seed 1
npm run match -- --games 20 --heroes 3,0 --level 1 --seed 1   # swap sides
```

The same seed gives the same matches. A change to the AI also changes how random numbers are used, so compare averages over many games, not single matches.
