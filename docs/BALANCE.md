# Balance measurements

> 中文摘要：以下數字全部來自 AI 互打，不是真人對戰。每組 156 場（13 位英雄所有配對各一次），改前改後用同一組種子。原契從第 8 秒提早到第 5 秒解封，困難難度下「還沒解封就打完」的回合從 19.7% 降到 0。借債變得更看時機：亂借會輸，確定自己先走得到原契才借就划算。保管費每回合最多領 3 次，扛著原契躲的打法不再把回合拖過 40 秒。

Everything here was measured with `tools/duel-metrics.mjs`: two AI players, no browser, 156 matches per column (every ordered pair of the 13 heroes once), and the same seeds before and after. **No people were measured.** The AI aims, borrows and chases differently from a person, so read the figures as a comparison between two rule sets, not as a forecast.

```sh
node tools/duel-metrics.mjs --map 零號清算所 --games 156 --level 1                          # the current rules
node tools/duel-metrics.mjs --map 零號清算所 --games 156 --level 1 --set open=8 --set cap=0  # the rules before
```

To play the old rules, add `?open=8&cap=0&back=0&hv=2&cut=1&long=0&bow=0` to the address. In an online match the host's values count.

## Contracts open after 5 seconds instead of 8

The first shot falls after about 1.5 seconds. With 8 seconds of waiting, many rounds were nearly over when borrowing became possible.

| Vault Zero | Normal, before | Normal, after | Hard, before | Hard, after |
|---|---|---|---|---|
| Round length, median (10% to 90%) | 13.0 s (8.8 to 19.7) | 13.1 s (9.3 to 20.5) | 9.6 s (7.4 to 14.0) | 10.6 s (7.7 to 16.9) |
| Over before the contracts opened | 3.9% | 0% | 19.7% | 0% |
| Somebody at 3 health or less when they opened | 53.3% | 10.1% | 76.3% | 24.2% |
| First loan, median | 8.7 s | 5.6 s | 8.5 s | 5.6 s |
| Rounds with a loan | 79.1% | 77.2% | 55.6% | 80.1% |
| Rounds in which a contract was used | 87.7% | 100% | 60.1% | 99.4% |
| Loans settled | 48.8% | 65.8% | 33.7% | 52.6% |
| Loans defaulted | 2.2% | 2.6% | 1.9% | 3.3% |
| Owed contract destroyed | 28.6% | 22.6% | 28.7% | 24.9% |
| … and that killed the debtor | 65.9% | 79.0% | 34.0% | 48.9% |
| Rounds decided by a debt | 27.1% | 22.8% | 9.1% | 15.8% |
| From loan to death, median | 4.4 s | 6.1 s | 3.5 s | 4.8 s |
| The only borrower wins | 52.0% | 46.8% | 69.7% | 58.7% |
| Player 1 wins | 50.0% | 50.9% | 48.9% | 46.2% |

About 1,170 rounds per column: a share near 50% is uncertain by ±3 points. The columns "after" also include the limit on the storage fee and the slower camera flash.

**6 seconds** gave nearly the same as 5, except that on hard somebody was already at 3 health or less in 41.7% of the rounds.

**Other maps** (78 matches each, normal, only the opening time changed):

| | Decided by a debt | Somebody at 3 or less at opening | The only borrower wins |
|---|---|---|---|
| 殘潮碼頭 | 17.3% → 24.5% | 54.6% → 15.7% | 50.2% → 37.2% |
| 熄燈暗市 | 28.1% → 47.1% | 62.4% → 18.7% | 56.6% → 28.9% |
| 雙月深林 | 41.8% → 48.9% | 38.9% → 6.2% | 38.6% → 24.9% |
| 裂谷王座 | 44.7% → 31.1% | 21.3% → 0.3% | 30.1% → 36.0% |

### What it costs

Borrowing early is riskier, because the rival is still healthy enough to come and destroy the contract. One side was forbidden to borrow (78 matches each, normal, ±4 points):

| Wins of the side that never borrows | Vault Zero | 熄燈暗市 |
|---|---|---|
| 8 seconds | 47.4% | 46.7% |
| 5 seconds | 51.0% | 54.9% |
| 5 seconds, the other side borrows only when it can reach the contract first | 48.6% | 47.9% |

So a careless loan is now a mistake, and a loan next to the contract still pays, if only just: these last two are within the margin of error. We prefer that to 8 seconds, where the decision often came too late to matter. The normal AI still borrows carelessly on purpose, to give the player something to punish.

## The teleporters of Vault Zero

The entrances used to stand 5.8 tiles from the contracts and the exits 2.8 tiles from the other one. Whoever won the first contract reached the second in 1.45 s, while walking takes 2.10 s, so one fight often decided both. The entrances now stand in the corners on the players' own side and the exits where the entrances were: 2.80 s from one contract to the other. From the spawn, a teleporter is still as fast as walking (2.17 s).

About 760 to 813 rounds per column, the same AI on both sides:

| | Hard, before | Hard, after | Awake, before | Awake, after |
|---|---|---|---|---|
| Both contracts used by one player | 11.5% | 8.3% | 6.8% | 3.8% |
| The first to use a contract wins | 67.4% | 60.5% | 63.0% | 56.5% |
| Teleports per round | 0.51 | 0.16 | 0.58 | 0.15 |

A share near 60% is uncertain by ±3.5 points. The length of a round did not change. `tests/maps.test.mjs` keeps every built-in map from getting such a short cut again.

## Going long

A round that is lost early gives the player behind nothing to do but shoot. Now a hurt player can hold Use at a contract nobody owes and bet that it holds for 4 seconds: +1.5 health if it does, −1 if the rival breaks it by standing next to it for a second.

The first version let the rival simply take the contract, and asked for 6 seconds. The AI tried it 41 times and never won. With 4 seconds, and the rival having to stay for a second, 14 matches each on Hard and Awake:

| Rival has to stay | Bet lasts | Held | Broken |
|---|---|---|---|
| 1 s | 4 s | 20 | 13 |
| 1 s | 5 s | 8 | 24 |
| 1.5 s | 4 s | almost all | hardly any |
| 2 s | 4 s | all | 0 |

Vault Zero, 156 matches per level and column, about 1,170 rounds, AI on both sides, the new Lawyer in both columns:

| | Normal, off | Normal, on | Hard, off | Hard, on | Awake, off | Awake, on |
|---|---|---|---|---|---|---|
| Median round | 15.2 s | 14.8 s | 13.2 s | 12.8 s | 15.0 s | 14.6 s |
| Rounds won by the first player to fall 2 behind | 35.4% | 35.0% | 33.9% | 34.9% | 35.8% | 37.6% |
| Bets per round | – | 0.19 | – | 0.27 | – | 0.25 |
| Held / broken / round ended first | – | 81 / 69 / 69 | – | 95 / 93 / 132 | – | 175 / 64 / 56 |

The uncertainty of the shares is about ±3 points, so going long does not turn more rounds around, and it does not make them longer. What it adds is a decision: the player behind has something to defend, the player ahead has a reason to come closer. Whether people enjoy it has not been tested.

## The Lawyer

Stay of Execution moved from 5 to 7 seconds, Contempt of Court from 2.5 to 4, and both recharge 4 seconds sooner. The Lawyer against the other twelve, each pairing on both sides, about 720 rounds per level:

| Rounds won | Normal | Hard | Awake | Together |
|---|---|---|---|---|
| Before | 47.9% | 43.7% | 46.0% | 45.9% ±2 |
| After | 43.7% | 46.5% | 47.8% | 46.0% ±2 |

Between AI players nothing changed. A round is over in about 15 seconds, so each skill is used about 1.1 times whatever its cooldown. A person who times the silence may get more out of it; that has not been measured.

## Longbow on a phone

A player reported being hit by the AI's longbow without being able to hit back. The AI does not cheat: in 441 longbow hits it could see its target in all but one. But the phone put the player at a disadvantage. The positions of real AI shots, replayed with a phone screen (844 × 390) from the target's side:

| | Before | After |
|---|---|---|
| Shooter below you is on the screen | 43% | 93% |
| Tapping back hits a target that stands still, 7–9 tiles | 60% | 95% |
| … 9–11 tiles | 33% | 70% |
| … farther | 17% | 75% (12 shots) |

The hard AI hits a moving target with 75%, 52% and 36% at those distances. An AI that had been blinded kept its aim, and in 5 of 16 cases shot within a tenth of a second after its sight came back; it now has to find its target again.

## Charged shots deal 1.5, wounding skills 0.5

A player found rounds too short and asked for weaker charged shots (2 to 1.5) and for half the damage of every skill that wounds: Forced Tow, Bulldoze, Forced Entry, No One Home and the bolts Sent Back returns (1 to 0.5). With that alone a charged shot and a tap add up to 2.5 and no longer set off the circuit breaker, which then came 11 to 47% less often, so its threshold went from 3 to 2.5. Both together, the same AI on both sides, 774 to 1,986 rounds per column:

| Vault Zero | Normal, before | Normal, after | Hard, before | Hard, after | Awake, before | Awake, after |
|---|---|---|---|---|---|---|
| Round length, median | 14.1 s | 14.9 s | 11.8 s | 13.2 s | 13.1 s | 14.9 s |
| Round length, 90% | 22.1 s | 24.8 s | 17.6 s | 20.9 s | 19.8 s | 22.8 s |
| From 4 or more health to 0 in 2.5 s | 36.2% | 30.7% | 33.4% | 30.0% | 41.0% | 31.1% |
| 2 health behind, still wins | 42.1% | 35.2% | 34.8% | 35.5% | 42.1% | 37.2% |
| Decided by a debt | 32.0% | 38.8% | 24.2% | 31.8% | 26.6% | 23.5% |
| Both contracts used by one player | 22.4% | 27.3% | 14.6% | 21.4% | 15.0% | 17.4% |
| Circuit breakers per round | 0.81 | 0.92 | 1.00 | 1.14 | 1.10 | 1.25 |

| Other maps, hard, about 290 rounds each | Ebb Pier | Half-Built | Blackout Market | Last Train Station |
|---|---|---|---|---|
| Round length, median | 12.2 s → 14.7 s | 11.1 s → 12.5 s | 10.5 s → 11.4 s | 11.7 s → 12.5 s |
| From 4 or more health to 0 in 2.5 s | 25.5% → 19.6% | 43.0% → 40.1% | 36.2% → 39.3% | 34.2% → 38.4% |
| 2 health behind, still wins | 41.6% → 33.8% | 39.2% → 33.8% | 35.3% → 39.2% | 40.8% → 34.2% |
| Decided by a debt | 14.9% → 25.3% | 48.5% → 49.1% | 36.8% → 49.5% | 32.9% → 47.0% |

On Vault Zero rounds are 6 to 14% longer, on the other maps 7 to 20%. Shares are uncertain by about ±3.5 points on Vault Zero and ±6 on the others, so fewer players finished in one go is certain only for normal and Awake on Vault Zero. The price: on normal, and by less on Awake, who is 2 health behind wins less often, because the charged shot was also the quickest way back. Between AI players 25 to 38% of the rounds end with a charged shot; how much a person notices depends on how often they charge.

Share of rounds won, all three levels together, Vault Zero, about 540 rounds per hero before and 420 after, ±5 points each:

| | Ranger | Tow | Seer | Lawyer | Builder | Magician | Fireman | Surgeon | Accountant | Courier | Photographer | Lineman | Cook |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Before | 51.3 | 50.1 | 46.2 | 48.3 | 52.9 | 47.4 | 55.6 | 47.3 | 54.2 | 50.4 | 49.3 | 52.2 | 45.2 |
| After | 49.3 | 48.4 | 49.1 | 40.0 | 55.2 | 47.9 | 55.2 | 52.2 | 57.9 | 46.2 | 50.7 | 48.7 | 49.3 |

The heroes whose skills lost half their damage stayed within the uncertainty. The Lawyer did not: 38 to 41% on each of the three levels, from 47 to 51%. That was a small sample; [measured again](#the-lawyer) it was 45.9%.

What would lengthen rounds more, 370 to 400 rounds per level. Neither is in the game:

| Vault Zero, median round | Normal | Hard | Awake |
|---|---|---|---|
| Now | 14.9 s | 13.2 s | 14.9 s |
| 9 health instead of 7 | 19.3 s | 16.8 s | 18.3 s |
| Longbow 1.5 instead of 2, measured with the breaker still at 3 health (14.0 s, 12.5 s and 14.1 s without it) | 16.3 s | 13.6 s | 15.4 s |

## A weaker longbow

A player found the longbow too strong: too many arrows, no time limit on them, and a shield that hardly helps. The figures agree from hard upwards, more so since the circuit breaker is gone. Three things changed:

- **Arrows.** Settling adds 1 arrow, 2 at most. It used to refill to 2, so one debt was worth up to 4 arrows. Now one contract gives 3 at most, borrowed or equipped.
- **Time.** Arrows of your own last 10 seconds. A new arrow starts the time over. Owed arrows last as long as the debt.
- **Shield.** One layer stops one arrow. An arrow used to break both layers.

Vault Zero, 156 matches per level and column, about 1,180 rounds, the same seeds:

| | Normal, before | Normal, after | Hard, before | Hard, after | Awake, before | Awake, after |
|---|---|---|---|---|---|---|
| One uses the bow, the other the shield: the bow wins | 43.8% | 38.0% | 52.9% | 42.1% | 58.8% | 46.5% |
| Only the bow is used: its user wins | 67.6% | 60.4% | 68.9% | 54.3% | 74.8% | 64.6% |
| Only the shield is used: its user wins | 71.1% | 78.8% | 47.9% | 53.3% | 65.9% | 61.6% |
| Rounds ended by an arrow | 16% | 12% | 34% | 25% | 33% | 25% |
| 2 health behind, still wins | 33.3% | 37.1% | 32.8% | 33.7% | 33.4% | 38.5% |
| Round length, median | 13.1 s | 14.2 s | 11.4 s | 12.0 s | 12.0 s | 12.8 s |

The first three rows rest on 104 to 374 rounds each and are uncertain by 5 to 10 points. Normal AI players miss more, so there the bow was the weaker one already.

One change at a time, bow against shield, hard and Awake: fewer arrows 50.6% and 57.0%, the time limit 52.2% and 58.1%, the shield 45.8% and 47.2%. So the shield does most of it. The time limit changes next to nothing between AI players, who shoot at once. It is there for people, who can keep arrows and wait. Equipping 2 arrows instead of 3 on top of all this took the bow to 38.7% on hard, which is too far.

`--set bow=0` measures the game without the time limit.

## Circuit breaker (removed)

The circuit breaker was taken out again because a player who tried it asked for that. Vault Zero, 156 matches per level and column, about 1,180 rounds, with the new Lawyer and going long in both columns:

| | Normal, with | Normal, without | Hard, with | Hard, without | Awake, with | Awake, without |
|---|---|---|---|---|---|---|
| Round length, median | 14.8 s | 13.1 s | 12.8 s | 11.4 s | 14.6 s | 12.0 s |
| 2 health behind, still wins | 35.0% | 33.3% | 34.9% | 32.8% | 37.6% | 33.4% |
| From 4 or more health to 0 in 2.5 s | 31.8% | 29.8% | 29.9% | 27.4% | 32.6% | 37.6% |

So rounds are 1.4 to 2.6 seconds shorter without it. The rest is within or just past the uncertainty of ±3 points. What follows is from the day it was added. `--set halt=0` no longer exists.

> The threshold here was still 3 health, and charged shots dealt 2.


A player said that whoever falls behind is often finished in one go. Counted, that is true: in 42% of the rounds between hard AI players and 51% between Awake ones, the loser still had 4 or more health 2.5 seconds before the end. Now 3 health lost within 1.5 seconds halts all fire for 2 seconds. `--set halt=0` measures the game without it. About 755 to 805 rounds per column, the same AI on both sides:

| Vault Zero | Normal, without | Normal, with | Hard, without | Hard, with | Awake, without | Awake, with |
|---|---|---|---|---|---|---|
| From 4 or more health to 0 in 2.5 s | 35.9% | 36.7% | 41.6% | 34.2% | 50.6% | 40.9% |
| 2 health behind, still wins | 39.2% | 43.2% | 37.9% | 35.8% | 34.0% | 42.5% |
| Decided by a debt | 33.1% | 32.9% | 18.9% | 24.4% | 17.8% | 26.9% |
| Only one borrows: that player wins | 34.9% | 33.3% | 61.2% | 45.7% | 74.0% | 59.7% |
| Both contracts used by one player | 19.5% | 22.9% | 10.1% | 15.9% | 7.2% | 15.1% |
| Round length, median | 12.7 s | 14.2 s | 10.3 s | 11.9 s | 11.1 s | 13.0 s |
| Circuit breakers per round | 0 | 0.83 | 0 | 1.02 | 0 | 1.12 |

| Other maps | Ebb Pier, hard | Ebb Pier, Awake | Half-Built, hard | Half-Built, Awake |
|---|---|---|---|---|
| From 4 or more health to 0 in 2.5 s | 32.3% → 24.5% | 43.8% → 34.3% | 42.9% → 41.8% | 55.0% → 49.2% |
| 2 health behind, still wins | 32.5% → 36.3% | 39.4% → 40.4% | 37.4% → 38.6% | 44.0% → 48.5% |
| Decided by a debt | 14.1% → 18.1% | 15.3% → 20.5% | 35.3% → 47.5% | 35.6% → 41.6% |

Shares are uncertain by ±3.5 points, so for comebacks only the gain between Awake players on Vault Zero is certain. From hard upwards fewer players are finished in one go, except between hard players on Half-Built, where nothing changes, and debts decide more. On normal it changes little. The price: one player takes both contracts more often, because the halt also protects the way to the second one. How it feels to be stopped in the middle of an attack cannot be measured with AI players.

An AI that settles its debts during the halt instead of only taking cover makes debts matter less (Awake 26.9% → 15.8%, normal 32.9% → 25.4%), so the AI does not do that.

Supplies were later kept clear of the other contract. Measured again on Vault Zero with 776 to 1,986 rounds a level, every figure above stayed within its uncertainty.

## Supplies for the player who was beaten to a contract

Whoever is beaten to a contract, and has used none this round, finds 1 arrow and 1 layer of shield a few steps away. `--set back=0` measures the game without it. Vault Zero, about 770 rounds per column on normal and 1,170 on hard and Awake:

| | Normal, without | Normal, with | Hard, without | Hard, with | Awake, without | Awake, with |
|---|---|---|---|---|---|---|
| The first to use a contract wins | 66.1% | 53.6% | 61.2% | 56.9% | 57.6% | 58.1% |
| Both contracts used by one player | 14.0% | 19.5% | 8.1% | 9.3% | 4.3% | 8.0% |
| Supplies picked up per round | 0 | 0.64 | 0 | 0.49 | 0 | 0.61 |
| Round length, median | 12.2 s | 12.7 s | 10.4 s | 10.2 s | 11.0 s | 11.2 s |

Shares near 60% are uncertain by ±3.5 points on normal and ±3 on hard and Awake. So the supplies help on normal, a little on hard, and make no difference on Awake. Fetching them costs about a second, and the winner of the first contract takes the second one slightly more often.

What did not work:

- **Trading a skill** for one arrow or one layer: 61.2% → 61.9% on hard, 57.6% → 59.5% on Awake. It also takes something from the player who is behind.
- **Supplies as far from the rival as possible**: they lured the player away, and one player got both contracts in about 19% of the rounds on hard instead of 8%. They now land on the way to the other contract.
- **Two arrows instead of one**: 55.3% and 55.7%, not measurably better than one.

## The storage fee is paid three times a round at most

Carrying a contract heals 1 every 2 seconds. A special AI picked one up whenever it could, ran, and healed to full before it fought. It met the ordinary AI of the same difficulty, every hero pair from both sides (78 to 156 matches each).

| Hides and heals, then fights | Round wins | Median | 90% | Longer than 40 s |
|---|---|---|---|---|
| Normal, no limit | 48.5% ±2.9 | 20.6 s | 50.5 s | 19.4% |
| Normal, every 3 s instead of 2 | 27.5% ±3.9 | 21.2 s | 47.5 s | 15.9% |
| **Normal, three times** | 49.0% ±4.0 | 18.5 s | 24.8 s | 0% |
| Normal, four times | 49.9% ±4.0 | 19.4 s | 25.7 s | 0.2% |
| Hard, no limit | 32.3% ±2.8 | 15.8 s | 44.8 s | 12.8% |
| **Hard, three times** | 42.2% ±4.0 | 14.7 s | 20.2 s | 0% |

Hiding was never the better way to win. It only made rounds long. One that never stops running (40 matches without a limit, 26 with it) won 30.7% of its rounds and took more than 40 seconds in 51.5% of them; with the limit, 14.2% and 4.1%. A longer interval made carrying worthless and did not stop the stalling. In ordinary AI matches the limit is hardly ever reached: about 0.3 payments a round before and after.

## The builder's wall

More than 7,000 random pushes on all eleven maps, with the rival standing, walking away, sideways or towards the wall: nobody ended up inside a wall, outside the map or unable to move, and no contract was buried. `tests/push.test.mjs` repeats a part of it.

| Rival 2 to 5 tiles away (about 150 pushes a row, 430 for standing still) | Hit | Pinned | Health lost |
|---|---|---|---|
| Short wall, sidestep at once | 10% | 3% | 0 |
| Short wall, sidestep after 0.2 s | 54% | 9% | 0 |
| Poured wall, stands still | 67% | 20% | 0.67 |
| Poured wall, sidestep after 0.2 s | 58% | 19% | 0.58 |

The poured wall is three tiles wide, so stepping aside late seldom helps; shooting it is the counter, two shots per tile. It has to be placed first, where the rival can see it.

## Runes and the hourglass

A round that got past the opening often had nothing left to go for but the opponent. Runes now appear after 6 seconds instead of 9, and 5 seconds after the last one was taken instead of 14. Whoever is 2 health behind sees the next one early; the leader sees it only once it is there.

Awake against Awake, three maps, about 840 rounds each (± is the 95 % interval):

| | Before | After |
|---|---|---|
| Time after 9 s with no rune, contract or debt to play for | 55 % | 10 % |
| Runes per round | 0.70 | 1.19 |
| Of the runes taken at 2 health apart, share taken by the player behind | 55 % ±5 | 75 % ±4 |
| Rounds won by the first player to fall 2 behind | 32 % ±3 | 34 % ±3 |
| Median round | 12.5 s | 10.7 s |

So there is more to fight over, and the player behind gets there first more often, but this does not turn more rounds around. Rounds also end sooner. These are AI matches; no human matches have been measured.

The hourglass altar did nothing unless somebody had borrowed. Standing on it for 2 seconds now readies both of your skills. With Hard on both sides it was turned in 4 % of rounds before and in 13 % after.

## Heroes

Share of rounds won, normal and hard together, Vault Zero, ±5 points each:

| | Ranger | Tow | Seer | Lawyer | Builder | Magician | Fireman | Surgeon | Accountant | Courier | Photographer | Lineman | Cook |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Before | 48.5 | 48.2 | 51.8 | 52.2 | 51.9 | 52.0 | 52.7 | 41.6 | 55.4 | 48.9 | 49.6 | 49.5 | 47.5 |
| After | 48.8 | 48.6 | 43.3 | 48.1 | 54.4 | 48.6 | 51.5 | 50.7 | 57.2 | 49.3 | 48.6 | 48.8 | 52.1 |

The Accountant (57.2%) and the Seer (43.3%) are the ones to watch. No hero was changed because of this table; the camera flash was slowed because its counter did not work, and the Photographer stayed at the same level.
