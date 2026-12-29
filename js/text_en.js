/* ════════════════════════════════════════════════════════════════
   text_en.js — English text

   Same shape as `zh` in text.js: the same keys, the same kind of value, functions with the same arguments.
   tests/text.test.mjs compares the two, so a key added to one language and forgotten in the other is caught.

   Voice: a cold contract. Short, exact, no exclamation marks unless something is flying at you.
   Terms: contract = the real longbow or shield on the field (原契); borrow / debt / settle / default / short / liquidated.
   Default is not liquidation: a default costs 3 health, and liquidates only at 3 health or less.
   Buttons on the phone are small: keep the words in `hud.use`, `hud.grab`, `hud.bor` and `sk.*.m` to about 7 letters.
   ════════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  const CD = root.CD = root.CD || {};

  const x2 = n => n + (n === 1 ? ' time' : ' times');
  const mid = w => w === 'You' ? 'you' : w, was = w => w + (w === 'You' ? ' were' : ' was');   // who did it, in the middle of a sentence and before a passive
  const low = s => s ? s.charAt(0).toLowerCase() + s.slice(1) : '';   // a name in the middle of a sentence. The HUD may build a line before it has a name

  const en = {
    end: '. ', you: 'You', foe: 'Rival', dummy: 'Dummy', awake: 'Awake AI', sec: ' s',
    nm: n => n, dot: ' · ', of: '/', col: ': ', img: 'en/', fit: 480,
    debt: { gun: 'Bow debt', shield: 'Shield debt' },
    goods: { gun: 'Arcane Longbow', shield: 'Undying Shield' },
    orig: { gun: 'Longbow contract', shield: 'Shield contract' },
    thing: { gun: 'longbow', shield: 'shield' },
    rune: { haste: 'Rune of Haste', ext: 'Rune of Extension', veil: 'Rune of Shadow', sight: 'Rune of Insight' },

    lore: {
      start: 'The contract stands. The price is yours.',
      first: 'You have borrowed the future.',
      due: 'Payment is due.',
      short: 'You have erased their future.',
      broke: 'You have nothing left to pay with.',
      lose: 'You overdrew your own future.'
    },
    fin: { win: ['LIQUIDATION', 'The claim stands'], lose: ['BANKRUPT', 'Account closed'] },
    en: { adv: '', debt: '', ok: '', short: '', late: '', dead: '', win: '', lose: '' },

    sk: {
      dash: { n: 'Over the Ridge', m: 'Vault', d: 'Dash 3 tiles. Nothing hits you on the way' },
      smoke: { n: 'Mountain Mist', m: 'Mist', d: 'Fog for 6 s. At your own feet it heals 1' },
      trap: { n: 'Wheel Clamp', m: 'Clamp', d: 'Whoever steps in is slowed, revealed and held' },
      hook: { n: 'Forced Tow', m: 'Tow', d: 'Deals 0.5, drags your rival to you, slows 1.2 s' },
      surge: { n: 'Lucky Direction', m: 'Omen', d: 'Move 10% faster for 5 s' },
      rewind: { n: 'Redraw the Chart', m: 'Redraw', d: 'Return to 3 s ago. Your rival sees where' },
      stay: { n: 'Stay of Execution', m: 'Stay', d: 'Debts +7 s. With no debt, heal 1' },
      mute: { n: 'Contempt of Court', m: 'Silence', d: 'Within 7 tiles: no borrowing or shorting for 4 s' },
      wall: { n: 'Poured Wall', m: 'Pour', d: 'A 3-tile wall for 5 s. Your helmet stops 1 shot' },
      bull: { n: 'Bulldoze', m: 'Shove', d: 'Push your poured wall 5 tiles. A hit deals 0.5' },
      decoy: { n: 'Stand-in', m: 'Double', d: 'A double walks on for 3 s. If it is hit, heal 1' },
      swap: { n: 'Up the Sleeve', m: 'Swap', d: 'Trade places with your double or a crate within 8' },
      surf: { n: 'Pressure Line', m: 'Hose', d: 'Pushes back within 5 tiles, no shots for 0.8 s' },
      breach: { n: 'Forced Entry', m: 'Breach', d: 'Split trees, crates and walls. Up close, deals 0.5' },
      suture: { n: 'Hold Still', m: 'Suture', d: 'Stand for 0.7 s to heal 1. A hit breaks it' },
      numb: { n: 'Light Dose', m: 'Numb', d: 'Next hit: slowed, no skills for 2.5 s' },
      audit: { n: 'Open the Books', m: 'Audit', d: 'See your rival and the contracts for 4 s. Heal 1' },
      freeze: { n: 'Frozen Balance', m: 'Freeze', d: 'Seal one contract from your rival for 2.5 s' },
      ontime: { n: 'On Schedule', m: 'On time', d: '4 s: +10% speed, never slowed, even carrying' },
      parcel: { n: 'No One Home', m: 'Parcel', d: 'Throw a box: deals 0.5, then stays as cover' },
      blur: { n: 'Out of Focus', m: 'Flash', d: 'If they face you, they see only 2 tiles for 1.8 s' },
      zoom: { n: 'Deep Focus', m: 'Zoom', d: 'Range +5 tiles for 3 s' },
      trip: { n: 'Tripped Breaker', m: 'Trip', d: 'Up close: your rival is held for 0.8 s' },
      fuse: { n: 'Short Circuit', m: 'Fuse', d: 'No rival skills within 3 tiles. 1 shot breaks it' },
      parry: { n: 'Sent Back', m: 'Return', d: 'For 0.8 s, bolts from the front bounce back' },
      oil: { n: 'Grease Floor', m: 'Grease', d: 'Your rival slips on it. Lasts 5 s' }
    },
    hero: [
      { n: 'The One-Path Ranger', s: 'Ranger', r: 'Assault' },
      { n: 'The Red-Line Tow Man', s: 'Tow', r: 'Control' },
      { n: 'The Arcade Fortune Teller', s: 'Seer', r: 'Mobility' },
      { n: 'The Silent Advocate', s: 'Lawyer', r: 'Debt' },
      { n: 'The Builder of Unsafe Floors', s: 'Builder', r: 'Terrain' },
      { n: 'The Last-Bow Magician', s: 'Magician', r: 'Deceit' },
      { n: 'The Thin-Smoke Fireman', s: 'Fireman', r: 'Breach' },
      { n: 'The Midnight Surgeon', s: 'Surgeon', r: 'Sustain' },
      { n: 'The Bookkeeper in the Fog', s: 'Clerk', r: 'Intel' },
      { n: 'The Last-Run Courier', s: 'Courier', r: 'Hauling' },
      { n: 'The Silver-Salt Traveller', s: 'Photog', r: 'Vision' },
      { n: 'The One-Lamp Lineman', s: 'Lineman', r: 'Lockout' },
      { n: 'The Cold-Stove Cook', s: 'Cook', r: 'Counter' }
    ],

    no: {
      wait: 'The round has not started', done: 'This round is already over', stun: 'Stunned: you cannot borrow', owe: d => d + ' is still open', mute: s => 'Silenced for ' + s + ' s', full: 'You already have 2 debts, the limit',

      early: (g, s) => g + ' opens in ' + s + ' s', reforge: (g, s) => g + ' reforges in ' + s + ' s',
      iced: s => 'Contract frozen for ' + s + ' s', muteShort: 'Silenced: you cannot short', myIce: 'You froze this contract. Wait for it to thaw',
      altar: s => 'Altar dormant for ' + s + ' s', carryIced: 'The contract you carry is frozen', putFirst: 'Put the contract down before destroying it',
      undo: 'Cancelled', carry: { dash: 'You cannot vault while carrying a contract', hook: 'You cannot tow while carrying a contract', rewind: 'You cannot redraw while carrying a contract', swap: 'You cannot swap while carrying a contract', parcel: 'You cannot throw while carrying a contract', fire: 'You cannot shoot while carrying a contract' },
      longOnce: 'You already went long this round', longFull: 'Your health is full. Go long after you are hurt', longPut: 'Put down what you carry first', backBlocked: 'Your old position is blocked', nothingToStay: 'No debt and no wounds: nothing to stay', needSight: 'You must see your rival first', far7: 'Too far: 7 tiles at most',
      noWall: 'No free ground ahead for a wall', noBull: 'The wall cannot move that way', noSwap: 'No double, and no crate within 8 tiles', noDecoy: 'You have no double on the field', noBreach: 'Nothing ahead to break',
      fullHp: 'Full health: nothing to suture', noFreeze: 'No contract to freeze', far2: 'Too far: 2 tiles at most', drowsy: 'Numbed: you cannot use skills', fused: 'A fuse box blocks your skills. Shoot it first',
      rootMove: 'Clamped: you cannot leap', topBlocked: 'The top of the ladder is blocked', gate: 'Something is in the gateway', hasPawn: 'You already hold a free advance', hpLow: 'Not enough health left to pawn',
      held: 'You cannot act right now', tele: 'The exit is blocked', axe: s => 'Axe ready in ' + s + ' s', push: 'No room behind the barricade',
      skill: (n, s) => n + ' ready in ' + s + ' s'
    },

    hud: {
      runeOnly: (n, s) => 'Only you can see this: ' + n + ' in ' + s + ' s',
      liqTag: ' · LIQUIDATION',
      myS: { liq: 'Kill them first', iced: 'Frozen', gone: 'Track the echo', me: 'Settle now', foe: 'Settle up close', at: 'Touch contract' },
      hisS: { liq: 'Going under', iced: 'Frozen', gone: 'Track the echo', me: 'Take it away', foe: 'Stop them', at: 'Short it!' },
      my: { liq: () => 'Kill your rival first and you still win', iced: o => o + ' is frozen: you cannot settle', gone: o => o + ' is lost. Follow the echo', me: o => 'You carry the ' + low(o) + '. Interact to settle', foe: o => 'Your rival carries the ' + low(o) + '. Get close to settle', at: o => 'Touch the ' + low(o) + ' to settle' },
      his: { liq: () => 'Your rival is about to be liquidated', iced: o => o + ' is frozen: they cannot settle', gone: o => o + ' is lost. Follow the echo', me: o => 'Take the ' + low(o) + ' away, or put it down and destroy it', foe: () => 'Your rival is settling. Stop them!', at: o => 'Short it: ' + low(o) },
      gun: { stun: s => 'Stunned ' + s, carry: o => 'Carrying the ' + low(o), loan: n => 'Loan ×' + n, bow: (n, s) => 'Bow ×' + n + (s ? ' · ' + s + ' s' : ''), frag: (n, m) => 'Shard ' + n + '/' + m, bolt: 'Arcane bolt' },
      use: { settle: 'Settle', short: 'Short', climb: 'Climb', gun: 'Equip', shield: 'Equip', none: 'Drop it', cold: 'Dormant', zip: 'Slide', cut: 'Cut', gate: 'Gate', pawn: 'Pawn 1', idle: 'Use', long: 'Long', break: 'Break', quit: n => 'Equip −' + n },
      grab: { idle: 'Carry', hide: 'Hide', veil: 'Hide', drop: 'Drop', lift: 'Carry', push: 'Push' }, chop: 'Chop',
      fire: { carry: 'Carrying', release: 'Let go', heavy: 'Heavy', charge: 'Charging', cancel: 'Cancel', bow: (n, s) => s ? 'Bow ' + n + '·' + s + 's' : 'Bow ×' + n, drag: 'Drag to aim', idle: 'Shoot' },
      bor: ['Bow', 'Shield'], borT: { gun: s => 'Bow ' + s, shield: s => 'Shield ' + s }, borTip: d => 'Borrow: ' + d,
      tip: { long: '   hold {use}: go long', break: '{use}: break your rival’s long (stand still for 1 s)',
        settle: o => '{use}: touch the ' + low(o) + ' and settle', short: o => '{use}: destroy the ' + low(o) + ' and short your rival',
        climb: '{use}: climb the ladder', take: o => '{use}: equip the ' + low(o) + '   {grab}: carry it', held: (o, b) => '{use}: equip the ' + low(o) + '   {grab}: ' + (b ? 'hide it here' : 'put it down'), put: b => '{grab}: ' + (b ? 'hide it here' : 'put it down') + ' (no shooting while you carry)', cold: 'The altar is dormant', none: '{grab}: put the contract down, then {use} to destroy it', zip: '{use}: slide down (one way)', cut: '{use}: cut the line. Whoever is on it falls', gateB: '{use}: put the gates back', gate: '{use}: switch the gates', pawn: '{use}: pay 1 health for a free advance (revealed for 4 s)'
      },
      round: n => 'Round ' + n, weak: 'Weak signal', train: 'Training', hits: (h, s, r) => 'Hits ' + h + '/' + s + ' · streak ' + r, noShot: 'Shoot to see your accuracy',
      seen: 'Seen', smoke: 'Hidden in mist', hidden: 'Hidden',
      bad: { stun: s => 'Stunned: ' + s + ' s', blur: s => 'Out of focus: 2 tiles for ' + s + ' s', drow: s => 'Numbed: no skills for ' + s + ' s', jam: 'Fuse box: no skills. Shoot the box', oil: 'Grease: hard to turn', mute: s => 'Silenced: no borrowing or shorting for ' + s + ' s', root: s => 'Held: no leaping for ' + s + ' s', slow: 'Held: half speed' },
      buff: { cast: 'Suturing. Stand still', par: 'Pan up', sure: 'On schedule', audit: 'Auditing', zoom: 'Range +5', dose: 'Next hit numbs', surge: 'Lucky direction', boost: 'Settled: faster', ext: 'Next debt +5 s', haste: 'Haste', veil: 'Hidden', sight: 'Insight' },
      tag: { longGo: (s, n) => 'Hold Use to go long: ' + s + ' s, +' + n + ' health', longMe: s => 'Long: guard it ' + s, longOp: s => 'Rival is long: break it ' + s, longBrk: s => 'Being broken! Hit them ' + s, longCut: s => 'Breaking, stay ' + s, sup: 'Supplies: walk over', rune: s => 'Rune ' + s, unseal: (o, s) => o + ' ' + s, reforge: (o, s) => o + ' reforging ' + s, icedMe: s => 'Frozen ' + s, iced: s => 'Frozen, cannot settle ' + s, repay: o => 'Settle: ' + low(o), shortable: o => 'Short: ' + low(o), frag: { gun: (a, b) => 'Bow shard ' + a + '/' + b, shield: (a, b) => 'Shield shard ' + a + '/' + b }, back: 'Redraw point', chop: 'Chop this', tele: 'Teleporter: stop on it', teleCd: s => 'Teleporter ' + s, glass: { go: s => 'Stand ' + s + ' s: skills ready at once', hold: s => 'Hold ' + s, foe: 'Rival is turning it', cd: s => 'Hourglass ' + s }, dist: n => n + ' tiles', debt: s => ' · debt ' + s, mute: s => ' · silenced ' + s, drow: s => ' · numbed ' + s, blur: s => ' · blurred ' + s, fused: ' · fused', cast: ' · suturing', decoy: 'Double', liq: s => 'Liquidation ' + s },
      guard: 'Blocked'
    },

    ev: {
      go: ['Begin', ''], goAt: s => 'The contracts open in ' + s + ' s. Until then, bolts only', goMap: s => 'The contracts open in ' + s + ' s. See the minimap',
      omen: s => ['The contracts are opening', 'Longbow and shield appear together in ' + s + ' s'], open: ['The contracts are open', 'Longbow and shield are on the field. You can borrow now'],
      forge: o => [o + ' is reforging', 'Back on its shrine in 4 s'], stock: o => [o + ' is back', 'On its shrine, free to equip'],
      echo: o => 'Echo: the ' + low(o) + ' is near the ripple', home: o => o + ' was seized and returned to its shrine',
      adv: { gun: 'borrowed the Arcane Longbow', shield: 'borrowed the Undying Shield' }, advBy: (w, a) => w + ' ' + a,
      advMe: { gun: (s, n) => 'Touch the longbow contract within ' + s + ' s, or lose ' + n + ' health', shield: (s, n) => 'Touch the shield contract within ' + s + ' s, or lose ' + n + ' health' },
      advOp: { gun: 'Destroy the longbow contract, or carry it off', shield: 'Destroy the shield contract, or carry it off' },
      free: (w, g) => [w + ' used a pawned advance', g + ', free of debt'],
      settle: { gunPlus: s => ['Settled · 1 more arrow', s ? 'Your arrows last ' + s + ' s' : 'The longbow is yours to keep'], gun: s => ['Settled', s ? 'Your arrows last ' + s + ' s' : 'The longbow is yours to keep'], shield: () => ['Settled · faster for 2.5 s', 'The shield is yours to keep'] }, settleOp: w => w + ' settled',
      shortBy: (o, w) => ['Shorted', o + ' destroyed. ' + w + ' will be liquidated in 2.5 s'], shorted: o => ['Forced liquidation in 2.5 s', o + ' destroyed. Kill your rival first and you still win'],
      take: (w, o) => w + ' equipped the ' + low(o), takeGun: (n, s) => n + ' arrows' + (s ? ' for ' + s + ' s' : '') + ', no debt', takeShield: 'Blocks 2 arrows, no debt', rust: 'Your longbow ran out of time. The arrows are gone', rustOp: w => w + ' ran out of time with the longbow',
      liftMe: (o, v) => 'Carrying the ' + low(o) + ': heal 1 every 2 s, but slower and no shooting', lift: (w, o) => w + ' took the ' + low(o), liftOwe: 'You can still settle up close', liftHide: 'Don’t let it be hidden', dropBush: o => o + ' hidden in the trees. Seen only up close', drop: o => o + ' put down',

      lapse: (w, t, n) => [w + ' defaulted', 'The ' + low(t) + ' is gone, −' + n + ' health. The round goes on'],
      due: { gun: (s, n) => 'Settle the longbow within ' + s + ' s, or lose ' + n + ' health', shield: (s, n) => 'Settle the shield within ' + s + ' s, or lose ' + n + ' health' },
      draw: ['Both liquidated', 'Nobody scores this round'], won: 'Liquidation successful', lost: 'You are liquidated',
      why: {
        sniper: w => was(w) + ' run through by the longbow', pistol: w => was(w) + ' shot down by an arcane bolt', heavy: w => was(w) + ' shot down by a heavy shot', hook: w => was(w) + ' finished by the tow hook', breach: w => was(w) + ' finished by the axe', bull: w => was(w) + ' run down by a wall', parcel: w => was(w) + ' finished by a parcel',
        short: (w, o) => 'Shorted: the ' + low(o) + ' owed by ' + (w === 'You' ? 'you' : w) + ' was destroyed', late: (w, t) => 'Defaulted: ' + (w === 'You' ? 'you' : w) + ' did not settle the ' + low(t) + ' and had too little health left'
      },
      stamp: { short: 'SHORTED', late: 'DEFAULTED' },
      reap: { short: ['SHORT EXECUTED', 'Position collected'], late: ['DEFAULT CLAIMED', 'Debt collected'] },
      clear: ['WRITTEN OFF', 'WIPED OUT'],
      warn: { steal: (w, o) => [w + ' is taking the ' + low(o), 'Touch it first, or settle up close'], short: (w, g, o) => [w + ' is about to short your ' + g, 'Touch the ' + low(o) + ' first, or stop them'] },
      snareMe: ['Clamp shut', 'Your rival is slowed, held and revealed'], snare: ['You stepped on a clamp', 'No leaping for 1.2 s, half speed'], tgt: d => 'Hit at ' + d + ' tiles', run: n => n + ' in a row',
      hook: 'Tow hook! Step aside', bullW: 'Moving wall! Step aside', lens: 'Flash coming! Turn away', parryW: 'The pan is up. Hold your fire', numbW: 'Their next shot is dosed', mend: 'The mist heals 1', keep: 'Storage fee: healed 1', keepSh: 'Storage fee: 1 shield', keepEnd: '. That was the last one this round', hookMe: ['Towed', 'Deals 0.5. Your rival is right in front of you'], hookMeG: ['Towed', 'The shield took the damage. Your rival is right in front of you'], hooked: ['You were towed', 'Shoot back or get away'],
      rewindOp: w => w + ' redrew the chart. They land at the ripple', rewindHeal: 'Back to 3 s ago, healed 1', rewind: 'Back to where you were 3 s ago',
      stayHeal: 'Stay of execution: healed 1', stay: 'Stay of execution: debts +7 s (+2.5 s under liquidation)', stayOp: w => [w + ' got a stay of execution', 'Their debts +7 s. Don’t rush the finish'],
      muteMe: ['Silenced', 'Your rival cannot borrow or short for 4 s'], mute: ['You are silenced', 'No borrowing or shorting for 4 s'],
      tideUp: ['High tide in 4 s', 'Leave deep water. Stones and bridges stay open'], tideDown: ['Low tide in 4 s', 'You will be able to wade through deep water'], tideHi: 'High tide: deep water is closed', tideLo: 'Low tide: the river is open', wash: ['Washed ashore', ''],
      dark: ['Blackout for 5 s', 'You see clearly only near the signs'], light: 'Power is back', train: ['Train in 3 s', 'Get off the centre track'], crashMe: ['Hit by the train', 'Stunned for 1 s'], crash: w => [w + ' was hit by the train', 'Stunned for 1 s'],
      seal1: 'The seizure begins', seal: 'The seizure closes in', sealEnd: 'As small as it gets. The grey zone keeps you revealed', sealOn: 'The grey zone keeps you revealed. One ring every 8 s',
      glass: (my, his) => ['Hourglass turned', 'Your skills are ready' + (my ? ' · your debts +3 s' : '') + (his ? ' · rival’s debts −3 s' : '')], glassOp: (w, my, his) => [w + ' turned the hourglass', 'Rival’s skills are ready' + (my ? ' · your debts −3 s' : '') + (his ? ' · rival’s debts +3 s' : '')],
      snap: 'The bridge is down. Wade across for the rest of the round', hack: 'One more cut and the bridge breaks', cutMe: 'Line cut', cut: 'Someone cut the line', gateMe: 'Gates switched', gate: 'A gate moved somewhere',
      teleMe: 'Teleported. Your rival heard where', teleCarry: 'Teleported. The contract holds you a moment and reveals you', tele: w => w + ' took a teleporter. The exit is at the ring of light',
      pawnMe: ['Pawned', '−1 health. Your next bow or shield is free'], pawn: w => [w + ' pawned at an altar', 'They are at the red light, and hold a free advance'],
      decoy: 'Your double walks on. You are hidden for 0.8 s', popMe: 'They fell for it', popHeal: 'They fell for it. Healed 1', popEnd: 'The double is gone', popped: ['That was a double', 'The real one is close'], poppedHeal: ['That was a double', 'Your rival healed 1 and is close'],
      surfMe: 'Rival pushed back', surf: ['Pushed back by the hose', 'No shooting for 0.8 s'], guarded: 'Blocked by the shield', bullMe: 'The wall hit your rival', cut: n => 'Deals ' + n, bullPin: 'Pinned! Rival stunned for 0.6 s', bullAway: 'Rival pushed back', awayBy: 'Pushed back by a block', bull: ['Hit by the wall', 'Never stand right in front of it'], pinned: ['Pinned by the wall', 'Stunned for 0.6 s'], breachMe: 'Axe hit', breach: ['Hit by the axe', 'Keep the Fireman away'],
      suture: 'The Surgeon is suturing. Hit them now!', sewn: 'Sutured. Healed 1', rippedMe: 'Suture broken. Half cooldown', ripped: 'Suture broken',
      numb: 'Dose loaded for 6 s', numbMe: ['Numbed', 'Your rival is slowed, no skills for 2.5 s'], numbed: ['You are numbed', 'Slowed, no skills for 2.5 s'], auditMe: 'Books open: rival and contracts visible for 4 s', audit: ['You are being audited', 'Nowhere to hide for 4 s'],
      freezeMe: o => [o + ' frozen', 'Your rival cannot touch it for 2.5 s'], freezeOwe: o => [o + ' frozen', 'You cannot settle for 2.5 s. The clock runs at half speed'], freeze: o => [o + ' frozen', 'You cannot touch it for 2.5 s'],
      parcel: 'Incoming parcel! Move', landMe: 'Delivered', land: ['Hit by a parcel', 'Leave the circle on the ground'],
      blurMe: 'Your rival sees only 2 tiles for 1.8 s', blurMiss: 'They weren’t looking. The flash missed', blur: ['Out of focus', 'You see only 2 tiles for 1.8 s'], tripMe: ['Tripped', 'Your rival cannot move. Shoot now'], trip: ['Shocked', 'You cannot act for a moment'],
      fuse: 'Fuse box: no skills within 3 tiles. 1 shot breaks it', fuseMe: 'Your fuse box was destroyed', fuseOp: 'Fuse box destroyed', parryMe: ['Sent back', 'The bolt is on its way home'], parry: ['Your bolt came back', 'Hold your fire while the pan is up'], oil: 'Grease on the floor. Go around',
      rune: r => r + ' appeared', runeD: ['Faster for 6 s', 'All your countdowns +5 s', 'Hidden for 6 s, even from radar. Shooting reveals you', 'See through the fog for 6 s'], runeExt: 'Your next debt +5 s',
      got: r => 'You took the ' + r, gotOp: (w, r) => w + ' took the ' + r, gotOpD: ['They are faster. Don’t chase in a straight line', 'Their debts +5 s', 'They are hidden. Seen only up close', 'They can see you for 6 s'], gotOpExt: 'Their next debt +5 s',
     
      longMe: (s, n) => ['You went long', 'Guard this contract for ' + s + ' s: +' + n + ' health. Don’t take it yourself'], longOp: (w, s, n) => [w + ' went long', 'Use that contract and stay 1 s to break it: they lose ' + n], breaking: w => [w + ' is breaking your long', 'Hit them and they start over'], held: 'Interrupted. Shooting, leaving or being hit starts it over',
      longWin: n => ['Your long paid off', n ? 'The contract held: +' + n + ' health' : 'The contract held. Your health is full'], longWinOp: (w, n) => 'The long of ' + w + ' paid off' + (n ? ': +' + n + ' health' : ''), longLose: (own, n) => ['Your long failed', (own ? 'You moved the contract yourself' : 'Your rival broke it') + (n ? ': −' + n + ' health' : '')], longLoseOp: (w, n) => ['You broke their long', n ? w + ' loses ' + n + ' health' : w + ' has no health to lose'],
      aid: 'Supplies for you: 1 arrow and 1 shield layer', aidMe: ['Supplies taken', '+1 arrow · +1 shield layer'], aidOp: w => w + ' took supplies: 1 arrow and 1 shield layer',
      frag: { gun: 'Shards traded for 1 arrow', shield: 'Shards traded for 1 shield' }, fragDue: n => 'Debts +' + n + ' s as well', fragFree: 'Free of debt', frag1: (n, s) => 'Shard 1/' + n + (s ? ' · debts +' + s + ' s' : '') + ' · 1 more to trade', fragOp: { gun: w => w + ' traded shards for 1 arrow', shield: w => w + ' traded shards for 1 shield' }
    },

    first: 'A “contract” is the real longbow or shield on the field. To repay what you borrowed, touch its contract.',

    tr: {
      acts: ['Still', 'Walk', 'Easy', 'Normal', 'Hard', 'Awake'], spots: ['Open', 'Trees', 'High', 'Wall'], tip: 'Top left: change heroes, set up the dummy, switch off cooldowns or damage',
      godFoe: 'Your rival is invincible, so nothing happened', god: n => 'Invincible. In a real match a default costs ' + n + ' health, and being shorted liquidates you',
      T: [['Borrow and settle', 'Press <b>{bow}</b> to borrow a longbow, then touch the <b>longbow contract</b> (the real one on the field) to settle', 'Tap <b>Bow</b>, then touch the <b>longbow contract</b> (the real one on the field) to settle'], ['Short your rival', 'While the dummy is in debt, go to the contract it owes and press <b>{use}</b>', 'While the dummy is in debt, go to the contract it owes and tap <b>Short</b>']],
      done: 'Both exercises done', next: (a, b) => 'Done: ' + a + '. Next: ' + b, fold: 'Fold', unfold: 'Open', skip: 'Skipped. You can bring it back in the training settings', stock: 'The contract is reforging. Try again soon', reset: 'Field reset'
    },

    gd: {
      name: 'Tutorial', cards: 'Open the cards', skip: 'Skip', quit: 'Leave', ok: 'Got it', here: 'Walk here', target: 'Target', re: 'Start over', goOn: 'Continue', hits: (a, b) => a + '/' + b,
      S: [
        ['Move', 'Walk to the light with <b>{move}</b>', 'Hold and drag on the <b>left half</b> of the screen. Walk to the light'],
        ['Quick shot', 'Point at the dummy and press <b>{fire}</b>. Hit it 3 times', 'Tap <b>Shoot</b>. It locks on within 7 tiles. Hit the dummy 3 times'],
        ['Heavy shot', 'Hold <b>{fire}</b> on the dummy for half a second, then let go. One and a half times the damage', 'Hold <b>Shoot</b> for half a second, flick towards the dummy and let go. One and a half times the damage'],
        ['Borrow', 'Press <b>{bow}</b> to borrow a longbow. You have it at once, and the clock starts at once', 'Tap <b>Bow</b> to borrow a longbow. You have it at once, and the clock starts at once'],
        ['Contract and settling', 'Your bow is on loan. The real one on the field is the <b>longbow contract</b>. Touch it before time runs out and you have settled', 'Your bow is on loan. The real one on the field is the <b>longbow contract</b>. Touch it before time runs out and you have settled'],
        ['Default', 'Too late is a default: you lose 3 health and the item, and <b>the round goes on</b>. Only at 3 health or less does it liquidate you', 'Too late is a default: you lose 3 health and the item, and <b>the round goes on</b>. Only at 3 health or less does it liquidate you'],
        ['Short', 'Now the dummy is in debt. Get to the contract it owes and destroy it with <b>{use}</b>. It is liquidated 2.5 s later', 'Now the dummy is in debt. Get to the contract it owes and destroy it with <b>Short</b>. It is liquidated 2.5 s later'],
        ['High ground', 'Take the ramp to the lit platform, or press <b>{use}</b> at the ladder marked <b>H</b>. You see far from up there, and those below cannot see you', 'Take the ramp to the lit platform, or tap <b>Climb</b> at the ladder marked <b>H</b>. You see far from up there, and those below cannot see you'],
        ['Trees', 'Walk off the edge to jump down. In the lit trees you are <b>hidden</b>: a rival sees you only up close. Shooting gives you away', 'Walk off the edge to jump down. In the lit trees you are <b>hidden</b>: a rival sees you only up close. Shooting gives you away'],
        ['Map mechanics', 'Every map has its own. Have a look at each', 'Every map has its own. Have a look at each'],
        ['Real fight', 'Beat the easy AI. Borrow, settle, short: anything goes. Skills are on <b>{sk0}</b> and <b>{sk1}</b>', 'Beat the easy AI. Borrow, settle, short: anything goes. The skill buttons are on too']
      ],
      only: 'Borrow a longbow in this step', notyet: 'No borrowing in this step', late: n => 'Too late. In a real match you lose ' + n + ' health and the longbow, and the round goes on. Try again'
    },

    rc: {
      tab: n => 'Round ' + n, kind: { fight: 'Combat', late: 'Default', short: 'Short', draw: 'Draw' }, mark: { fight: 'C', late: 'D', short: 'S', draw: '–' }, win: 'Won', lose: 'Lost', sec: t => t + ' s',
      hits: (a, x, b, y) => 'You hit ' + x2(a) + ' for ' + x + ', your rival ' + x2(b) + ' for ' + y, none: 'Nobody touched a contract this round',
      log: { longWin: (w, g) => w + ' went long on the ' + g + ': paid off', longLose: (w, g) => w + ' went long on the ' + g + ': failed', aidGet: w => w + ' picked up supplies', borrow: (w, g) => w + ' borrowed the ' + g, free: (w, g) => w + ' borrowed the ' + g + ' (nothing owed)', settle: (w, g) => w + ' settled the ' + g, take: (w, g) => w + ' equipped the real ' + g, short: (w, g) => w + ' destroyed the ' + g + ' contract', lapse: (w, g, n) => w + ' defaulted on the ' + g + ', −' + n },
      key: {
        short: (w, f, g, a, b) => w + ' borrowed the ' + g + ' at ' + a + ' s. At ' + b + ' s ' + mid(f) + ' destroyed the contract', race: (w, f, g, a, b) => 'Both owed the ' + g + '. ' + f + ' settled first at ' + b + ' s, which shorted ' + mid(w),
        late: (w, f, g, a, b) => w + ' borrowed the ' + g + ' at ' + a + ' s and had not settled by ' + b + ' s', due: (w, f, g, a) => w + ' had already lost health by defaulting on the ' + g + ' at ' + a + ' s',
        bow: (w, f, how, a, n, s) => w + ' ' + { borrow: 'borrowed', free: 'borrowed', settle: 'settled', take: 'equipped' }[how] + ' the longbow at ' + a + ' s, then dealt ' + s + ' with ' + n + (n > 1 ? ' arrows' : ' arrow'),
        early: () => 'It was over before the contracts opened', behind: (w, f, a, b) => 'When the contracts opened, ' + mid(w) + ' had ' + a + ' health and ' + mid(f) + ' had ' + b, block: (w, f, n) => (w === 'You' ? 'Your' : 'Your rival’s') + ' shield stopped ' + n + ' shots', owed: (w, f, g, a) => w + ' went down still owing the ' + g + ' borrowed at ' + a + ' s'
      }
    },
    menu: {
      home: {
        ios: { t: 'Add to home screen, play full screen', p: 'Opened from there, the game has no address bar:', l: () => ['Tap Share (the box with an arrow). If you cannot see it, tap ⋯ first', 'Choose Add to Home Screen. If it offers Open as Web App, switch it on', 'Open the game from its new icon there', 'If the picture will not turn sideways, switch off portrait lock in Control Center'] },
        and: { t: 'Add to home screen, play full screen', p: 'Opened from there, the game has no address bar and turns sideways by itself:', l: () => ['Tap ⋮ at the top right of the browser', 'Choose Add to Home screen or Install app', 'Open the game from its new icon there'] },
        app: { t: 'Add to home screen, play full screen', p: 'This is the browser inside another app. It has no full screen and may not turn sideways.', l: (ap, th) => ['Tap ⋯ ' + (th ? 'at the top right' : 'in a corner') + ' and choose Open in browser. If you cannot find it, copy the link and paste it into ' + (ap ? 'Safari' : 'Chrome'), ap ? 'In Safari, tap Share and choose Add to Home Screen' : 'In Chrome, tap ⋮ at the top right and choose Add to Home screen', 'Open the game from its new icon and it fills the screen'] }
      },
      lv: ['Easy', 'Normal', 'Hard', 'Awake'], next: 'Takes effect next round', ori: v => 'Phone held：' + v, land: 'Landscape', port: 'Portrait', on: 'On', off: 'Off', auto: 'Auto', touch: v => 'Touch buttons：' + v, gfx: v => 'Graphics：' + v, gfxs: { auto: 'Auto', hi: 'High', mid: 'Balanced', lo: 'Low' }, mute: v => 'Sound：' + v, lang: v => 'Language 語言：' + v, sndOn: 'Sound on', sndOff: 'Sound off',
      tpl: 'Built-in', draft: 'Editor draft', mine: 'My map', bad: e => 'Cannot start: ' + e, count: (t, w, h, i, n) => t + ' · ' + w + '×' + h + ' (' + i + '/' + n + ')',
      turn: 'Turn your phone sideways to see more', touchTip: 'Left half: move · tap lower right: quick shot · hold half a second, flick, let go: heavy shot · hold a skill button and drag to aim', stay: 'Back gesture ignored. To leave, open the menu at the top right', hostMap: n => 'Map: ' + n + ' (sent to your rival at the start)',
      goOn: 'Resume', goTrain: 'Resume', pause: 'Paused', online: 'Online match', noPause: 'The match does not pause. Hurry back.', askHost: 'Ask host to restart', reset: 'Reset field', again: 'Restart',
      win: 'Final victory', lose: 'Bankrupt', tally: ['Borrowed', 'Settled', 'Kills by shorting', 'Hits (accuracy)', 'Best streak', 'Longbow hits'], pct: (h, s, p) => h + '/' + s + ' (' + p + '%)', rematch: 'Your rival wants a rematch',
      joined: k => 'Rival joined (' + k + ')', linked: 'Connected to the host. Getting the map…', ask: 'Your rival asks to restart: open the menu and choose Restart', ver: 'You and your rival have different versions. Please reload the page.', badMap: e => 'The map received is broken: ' + e, synced: n => 'Map received: ' + n, ended: w => 'Online match over: ' + w,
      qSeek: t => 'Finding rival ' + t, qBad: 'Reconnecting', qTip: 'Looking for a rival. Fight the AI meanwhile; you switch over after a 3 second countdown', qHit: 'Rival found', qFoe: n => 'Rival: ' + n, qNext: 'They left. Looking for the next one', qGone: w => w + ' Looking for the next one, fight the AI meanwhile', qIdle: 'No input for a while, so the search has stopped', qStop: 'Search stopped', qLeft: ' Press Quick match again to find someone else.',
      manual: 'Copy it by hand', copied: 'Copied', copy: 'Copy room code', copiedL: 'Link copied', link: 'Send invite link', share: 'LIQUIDATION 清算', waitCode: 'Waiting for a room code.', waitAgain: 'Waiting for your rival…', asked: 'Asked the host to restart', noFull: 'Full screen is not available', timeout: 'Timed out. Your rival did not answer.',
      no3: 'Three.js did not load. The first visit needs a connection to fetch the 3D library. Check it and reload.', noGL: 'This browser cannot use WebGL right now. Turn on hardware acceleration, or use a recent Chrome, Safari, Edge or Firefox.',
      glxSolo: 'The browser took the 3D view away for a moment. The match is paused and continues once it is back.', glxNet: 'The browser took the 3D view away for a moment. The online match is still running. Restoring it now.', glxLong: 'It has not come back. Reload the page and start a new match.'
    },
    bind: {
      groups: ['Movement', 'Combat', 'Camera and more'], hint: 'Pick an action, then press its new key or mouse button.', wait: 'Press a key…', stop: 'Esc cancels', none: 'Not set',
      acts: { up: 'Up', left: 'Left', down: 'Down', right: 'Right', fire: 'Shoot', undo: 'Cancel a charge', bow: 'Borrow bow', shield: 'Borrow shield', sk0: 'Skill 1', sk1: 'Skill 2', use: 'Use (settle, short, equip)', grab: 'Carry / put down', chop: 'Cut a tree', camL: 'Turn camera left', camR: 'Turn camera right', zin: 'Zoom in', zout: 'Zoom out', mute: 'Mute', tr: 'Training settings' },
      set: (a, k) => a + ' is now ' + k, swap: (a, k, b, o) => a + ' is now ' + k + ', ' + b + ' moved to ' + o, reset: 'Default keys restored', bad: k => k + ' belongs to the browser or the menus. Pick another key', other: 'That key',
      mouse: [['Left click', 'LMB'], ['Middle click', 'MMB'], ['Right click', 'RMB'], ['Mouse 4', 'M4'], ['Mouse 5', 'M5']], shiftR: 'Right Shift'
    },
    lay: { keys: { b2: 'Bow', b3: 'Shield', bChop: 'Chop', bSk0: 'Skill 1', bSk1: 'Skill 2', bGrab: 'Carry', bUse: 'Use', bFire: 'Shoot', mm: 'Minimap', sys: 'Camera and menu', stick: 'Stick' }, saved: 'Layout saved', same: 'Layout unchanged', hint: 'Drag to move, pinch to resize', stick: v => 'Stick: ' + v, fix: 'Fixed', float: 'Floating' },
    net: {
      left: 'Your rival left the room.', full: 'The room is full.', noRoom: 'No such room. Check that the host is still waiting and that both of you have the same version (reload to update).', noRtc: 'This browser does not support WebRTC.', rtc: 'WebRTC failed. A firewall or VPN may be blocking it.', noServer: 'Cannot reach the PeerJS server.', tab: 'two tabs, one device', connecting: 'Connecting to the PeerJS server…',
      tabOnly: w => w + ' For now only another tab of this browser can join. Solo play and the map editor still work.', off: w => w + ' Online play is not available right now. Solo play and the map editor still work.', noPeer: 'PeerJS did not load (offline or a restricted network).', noStart: 'PeerJS could not start.', silent: 'The PeerJS server does not answer.', open: 'The room is open. Waiting for your rival…',
      gone: 'Your rival disconnected.', broken: 'Connection lost.', code: 'A room code has 5 digits, for example 48291.', find: c => 'Looking for room ' + c + '…', noPeerJoin: 'PeerJS did not load (offline or a restricted network), and no other tab has this room. Solo play still works.', slow: 'Timed out. Check the code, or ask the host for a new room.', hostGone: 'The host disconnected.', rtcFail: 'The room exists, but the two networks cannot reach each other. One of you should try Wi-Fi or another network.'
    },
    upd: { going: 'New version. Updating…', latest: 'You have the latest version', offline: 'No connection right now. Try again later', check: 'Check for updates', ver: v => 'Version ' + v + ' · check for updates' },

    map: {
      seal: 'SEIZED', noname: 'Untitled map', train: 'Training ground', edited: ' (edited)', rows: (l, h) => l + ' must have ' + h + ' rows', cols: (l, w) => l + ': every row needs ' + w + ' characters', f1: 'Ground floor', f2: 'Upper floor', json: 'This is not valid JSON', form: 'This is not a map code', size: s => 'Supported map sizes: ' + s, lh: 'Height layer', lg: 'Object layer',
      names: { 零號清算所: 'Vault Zero', 殘潮碼頭: 'Ebb Pier', 未竟高樓: 'Half-Built', 熄燈暗市: 'Blackout Market', 末班地鐵站: 'Last Train Station', 弦月淺林: 'Crescent Woods', 雙月深林: 'Twin Moon Forest', 裂谷王座: 'Rift Throne', 沉淵針葉林: 'Sunken Pines', 斷橋沼林: 'Broken Bridge Marsh', 四野荒城: 'Ruined City' },
      marks: { p1: 'P1 spawn', p2: 'P2 spawn', gun: 'Longbow contract', shield: 'Shield contract' }, miss: n => 'Missing: ' + n, sameP: 'P1 and P2 cannot share a tile', sameG: 'The two contracts cannot share a tile', cutOff: 'The two spawns are not connected', cant: (i, n) => 'P' + i + ' cannot reach: ' + n, tideCut: 'High tide cuts the map in two. Leave stones or a bridge', tideNo: 'Tides are on, but there is no deep water', gateNo: 'There are gates but no switch', zipNo: 'A zip line has no end', teleNo: 'A teleporter entrance has no exit', teleIdle: 'A teleporter exit has no entrance', ramp: 'A ramp does not lead one level up', lad: 'A ladder is not at a ledge'
    },
    ed: {
      br: { L2: '2 High', L1: '1 Ground', L0: '0 River', ramp: 'Ramp', ladder: 'Ladder', wall: 'Pillar wall', cover: 'Low cover', tree: 'Big tree', bush: 'Trees (hide)', crate: 'Barricade', s: 'Stones', fr: 'Current →', fl: 'Current ←', fd: 'Current ↓', fu: 'Current ↑', w: 'Deep water', br: 'Bridge', p: 'Boards', G: 'Closed gate', O: 'Open gate', S: 'Gate switch', Z: 'Zip start', z: 'Zip end', P: 'Pawn altar', X: 'Hourglass', n: 'Neon sign', t: 'Rails', M: 'Teleport in', m: 'Teleport out', gun: 'Longbow', shield: 'Shield', p1: 'P1 Party A', p2: 'P2 Party B', erase: 'Eraser' },
      th: { '': 'Wild', harbor: 'Harbour', site: 'Site', market: 'Market', metro: 'Station', vault: 'Vault' }, look: v => 'Look: ' + v,
      tide: ['Tides on. They turn every 25 s, and deep water closes at high tide', 'Tides off'], dark: ['Blackouts on. 5 s of dark every 30 s, light only near the signs', 'Blackouts off'], dry: ['Low ground is now a dry trench', 'Low ground is now a river that slows you'], mirOn: 'Mirror drawing on', mirOff: 'Mirror drawing off',
      saved: n => 'Saved: ' + n, noSave: 'This browser does not allow saving. Copy the map code instead', copied: 'Map code copied. Paste it to a friend', hold: 'Hold the text below to copy it by hand', paste: 'Paste a map code into the box, then press Use map code', applied: n => 'Loaded: ' + n, kept: n => 'Your last draft was saved as: ' + n, pickTpl: 'Pick a built-in map and press Load to restore it', isPure: n => n + ' is already in its original state', restored: n => 'Restored: ' + n + '. ↶ undoes it', size: (s, cut) => 'Map is now ' + s + (cut ? '. What stuck out was cut off. ↶ undoes it' : ', with the old content in the middle'),
      ok: '✔ Ready to play', noErase: 'Spawns and contracts can be moved, not erased', overP: 'The spawns cannot overlap', overG: 'The other contract is already here', fixed: 'The contracts now stay in place every round', onMark: 'Move the spawn or contract off this tile first', zipA: 'A zip line starts on high ground', zipB: 'A zip line ends on ground or low level', pad: 'Teleporters need dry ground', padTo: 'An entrance leads to the exit farthest from it', ramp: 'Draw a ramp on the lower tile, next to higher ground', lad: 'Draw a ladder at a ledge, next to lower ground',
      load: 'Load', loaded: n => 'Loaded: ' + n + '. ↶ undoes it', del: 'Delete', sure: 'Sure?', tpl: 'Built-in', mine: 'My map'
    },

    ui: {
      title: 'LIQUIDATION', sub: '清算', r1: 'Round 1', zoomIn: 'Zoom in', zoomOut: 'Zoom out', rotL: 'Turn camera left', rotR: 'Turn camera right', mute: 'Mute', menu: 'Menu',
      trSet: 'Training<kbd>{tr}</kbd>', trCd: 'No cooldown', trGod: 'Invincible', me: 'You', op: 'Rival', act: 'Mode', spot: 'Place', trHeroMe: 'Your hero, changes at once', trHeroOp: 'Rival hero', trAct: 'What the rival does: stand, walk, or fight as an AI', trActNote: 'Easy, Normal, Hard, Awake: the AI fights back', trSpot: 'Where the rival stands', trFgod: 'Invincible rival', trReset: 'Reset field', trLoan: 'Make rival borrow', trGuide: 'Show exercises',
      gdA: 'Two contract exercises', gdT: 'Contract exercises', skip: 'Skip', gdLoan: 'Make the dummy borrow', ledger: 'Your debts', expose: 'Rival debts', opts: 'Settings', idSet: 'Name', spin: '↻ Drag to turn',
      glx: '3D view interrupted', glxB: 'Reload',
      legend: '<kbd>{move}</kbd>Move <kbd>{fire}</kbd>Shoot (hold to charge) <kbd>Wheel</kbd>Zoom', b2: 'Borrow the Arcane Longbow', b3: 'Borrow the Undying Shield', fire: 'Shoot: tap for a quick shot, hold half a second, flick and let go for a heavy shot',
      keys: 'Edit buttons', binds: 'Key bindings', bindsR: 'Restore defaults', smaller: 'Smaller', bigger: 'Bigger', size: 'Size', reset: 'Reset', cancel: 'Cancel', done: 'Done',
      back: 'Main menu', mapName: 'Map name', undo: 'Undo', redo: 'Redo', file: 'Save / load', brush: 'Brush', mapSize: 'Map size', mirror: 'Mirror', tide: 'Tides', dark: 'Blackout', dry: 'Dry', restore: 'Restore', fit: 'Reset zoom', viewL: 'Turn view left', viewR: 'Turn view right', edTest: 'Test against AI', edHost: 'Host this map',
      sheet: 'Saves and map codes', close: 'Close', save: 'Save on this device', blank: 'New blank map', loadT: 'Load a map (built-in = original state)', json: 'JSON map code', copy: 'Copy', paste: 'Paste', apply: 'Use map code',
      id: 'Name', id8: 'Up to 8 letters', prevMap: 'Previous map', nextMap: 'Next map', hero: 'Hero', pickHero: 'Choose a hero', lv: 'AI level', solo: 'Play against AI', quick: 'Quick match', qP: 'We pair you with another player who is waiting too. You fight the AI meanwhile, then switch over after a 3 second countdown.', qN: 'The two devices connect directly. A technical rival might find your network address (IP) and guess your city and carrier from it. They do not see the ID you chose.', qGo: 'Find a rival', qNext: 'Next rival', qStop: 'Stop searching', host: 'Host a room', join: 'Join a room', train: 'Training', edit: 'Map editor', how: 'The rules', full: 'Full screen',
      mapI: 'Map mechanics', mcHap: 'What happens', mcDo: 'What to do', mcPrev: 'Previous', mcNext: 'Next', mcFight: 'To the fight', mcSkip: 'Skip to the fight', tut: 'Tutorial', askT: 'First contract', askP: 'The tutorial takes about three minutes and teaches one thing at a time. You can replay it from the main menu.', askGo: 'Start the tutorial', askNo: 'Skip and fight', tutT: 'Tutorial complete', tutP: 'You know the price now. The ledger starts here.', tutN: 'Not covered: each hero’s skills. Try them in Training. Map mechanics can be read again next to the map picker.', tutSolo: 'Fight the easy AI',
      copyCode: 'Copy room code', link: 'Send invite link', newCode: 'New room code', ret: 'Back', joinNote: 'Enter the 5-digit code from the host. The map is sent to you.', code: 'Room code', waitCode: 'Waiting for a room code.', connect: 'Connect',
      turnA: 'It will not turn', turnT: 'Turn your phone sideways', turnP: 'The match starts once you turn it. If nothing happens, switch off portrait lock.', portrait: 'Stay in portrait', pause: 'Paused', goOn: 'Resume', again: 'Restart', toEd: 'Back to the editor', toMenu: 'Main menu',
      tally: 'The ledger', rounds: 'Round by round', rematch: 'Rematch', fullI: 'Install on home screen', fullC: 'Copy the link', fullB: 'Got it, play like this for now', no3d: 'The 3D scene could not start', reload: 'Reload'
    },

    mech: {
      high: ['High ground', 'Every map', 'There are three levels: river, ground and high. From the ground you cannot see what is above. From above you see far, even into the trees.', 'Take a ramp or a ladder to win the view. To get down, push over the edge.'],
      bush: ['Trees', 'Every map', 'You are hidden inside. A rival sees you only up close, from above, or within 3 tiles in the same trees. Shooting gives you away.', 'Hide before you borrow, or wait beside a path. Walls stop bolts. Trees do not.'],
      river: ['River', 'Maps with a river', 'Wading is 15% slower and leaves ripples your rival can see. The current pushes people, and carries contracts downstream.', 'Bridges and stones are quiet. A wooden bridge breaks after one longbow arrow or two cuts.'],
      altar: ['Altars', 'Blackout Market · Ebb Pier · Vault Zero', 'Pawn altar, left: pay 1 health and be revealed for 4 s, and your next advance is free. Hourglass, right: stand for 2 s and both your skills are ready at once. Debts change too: yours get 3 s, your rival’s lose 3 s.', 'Pawn while you have health to spare. When both skills are spent, turn the hourglass.'],
      rune: ['Runes', 'Every map', 'The first appears at 6 s. Once taken, the next comes 5 s later at the other point. Haste: faster. Extension: countdowns +5 s. Shadow: hidden. Insight: see through the fog.', 'Touch one to take it. If you are 2 health behind, you see the next one early. The leader has to wait for it.'],
      seal: ['Seizure', 'Every map', 'After 60 s the outermost ring is sealed off, and another every 8 s. Inside it you stay revealed, and contracts are sent back to their shrines.', 'Late in the round, move to the middle.'],
      tide: ['Tides', 'Ebb Pier', 'First high tide at 12 s, then a change every 25 s, with a bell 4 s ahead. Deep water closes: anyone in it is washed ashore and stunned for half a second.', 'When the bell rings, leave deep water. Use the stones or the bridge.'],
      train: ['Train', 'Last Train Station', 'First train at 10 s, then every 20 s, announced 3 s ahead. A hit throws you onto the platform, stuns you for 1 s and makes you drop a contract.', 'Get off the centre track when it is announced. A passing train blocks sight and bolts: use it to move.'],
      dark: ['Blackout', 'Blackout Market', 'First at 12 s, then every 30 s, for 5 s each. You see only 3 tiles, except near the signs.', 'Stay in the dark and close in. Don’t stand under a sign.'],
      zip: ['Zip lines and boards', 'Half-Built', 'A zip line runs one way, from a platform to the ground. Board walls fall to one cut or two shots.', 'Slide away when they surround your platform. Cut the line while your rival is on it and they fall.'],
      tele: ['Teleporters', 'Vault Zero', 'Stop on an entrance with arrows and you are at once at the exit on the far flank; running across does nothing. One way, 5 s cooldown. Both players hear it and see the ring of light at the exit.', 'Get behind them, or get out. When you hear one, aim at the exit.'],
      shard: ['Shards and moving contracts', 'Ruined City', 'Both contracts change place every round. The four corners hold shards: 1 gives your debts 3 s, 2 are traded for an arrow or a shield point.', 'Look at the minimap first: diamonds are contracts, triangles are shards.']
    },

    how: [
      ['Contract', 'The real longbow and the real shield, one of each on the field. Three uses: in debt, touch it to settle. Free of debt, equip it. While your rival owes it, destroy it to short them.'],
      ['Borrow', 'Take an Arcane Longbow or an Undying Shield at once. The clock starts at once too. Touch the matching contract in time to settle: the longbow gains 1 arrow (2 at most), the shield makes you faster for 2.5 s. 2 debts at most.'],
      ['Longbow and shield', 'An arrow deals 2 damage. Once arrows are yours they last 10 s, and what you have not shot by then is gone. Every new arrow starts the 10 s over. Arrows you still owe last as long as the debt. A shield has 2 layers. One layer stops one arrow or one quick shot; a heavy shot breaks both.'],
      ['Default', 'Too late: you lose 3 health and the item, and the round goes on. Only at 3 health or less does a default liquidate you.'],
      ['Short', 'While your rival is in debt, reach the contract they owe and destroy it. After a 2.5 s countdown they are liquidated, however much health they have.'],
      ['Quick and heavy shots', 'A tap is a quick shot: 1 damage, locks on within 7 tiles (9 with the longbow), unlikely to hit farther out. Hold for half a second, flick towards your rival and let go for a heavy shot (on a computer, hold {fire} and let go on the target): 1.5 damage, half again as fast. The yellow frame is the predicted point. Letting go without a flick aims at where they are now, which mostly misses someone who moves. Charging slows you, your glowing hand can be seen, and a hit resets the charge. Drag back to the centre to cancel.'],
      ['Carry and hide', 'Take a contract with you and hide it in the trees before you borrow, or carry it off and let your rival chase you. Carrying pays a storage fee: heal 1 every 2 s, or gain 1 shield at full health, up to 3 times a round. While a contract is away from its shrine and someone is in debt, an echo shows roughly where it is every 3 s.'],
      ['Opening and reforging', 'The first 5 s of each round are a plain fight: no contracts, no borrowing. Beams mark the shrines for the last 3 s, then both open at once. A used contract is reforged on its shrine after 20 s, with a beam for the last 4 s.'],
      ['Going long', 'Bet that a contract will hold. When you are hurt, stand at a contract nobody owes and hold Use for 0.4 seconds. After 4 seconds you heal 1.5, and the contract is still there to equip. Meanwhile your rival cannot take it, only break your bet: Use it and stay for 1 second. Shooting, leaving or being hit starts that over. If they break it you lose 1 health, and moving the contract yourself counts too, but this never kills you. Both players see the countdown. Once per player and round. A tap still equips it.'],
      ['Beaten to a contract', 'If your rival uses a contract first and you have used none this round, supplies land nearby: walk over them for 1 arrow and 1 layer of shield. Only you can take them, once a round, without a debt. If the other contract is still there, they land on your way to it.'],
      ['Trees', 'You are hidden inside. A rival sees you only up close, from above, or within 3 tiles in the same trees. Shooting reveals you. Walls block sight and bolts, trees do not. They look different on each map: in Vault Zero they are curtains of light, with the same rules.'],
      ['High ground', 'Three levels: river, ground and high. From above you see far and into the trees. From below you cannot see who is above unless they shoot or are in debt. Go up by ramp or ladder. You will not slip off an edge, only push over it.'],
      ['Field of view', 'You see only the half circle you face. Turn round to see behind you. Very close rivals and shooters are exceptions. If someone shoots from behind, a red arc at the edge of the screen shows the direction.'],
      ['River', 'Wading is 15% slower and leaves ripples that show even in the fog. Stones do neither. The current pushes people and carries contracts downstream. A longbow arrow or two cuts break a bridge.'],
      ['Moving maps', 'Ebb Pier has tides that wash people away. In Last Train Station a train runs down the centre track. In Blackout Market the power fails and you see less. Half-Built has zip lines and boards that fall to one cut. All are announced a few seconds ahead.'],
      ['Teleporters', 'Vault Zero has one-way teleporters on its north and south sides. Stop on an entrance with arrows and you arrive at the far flank; running across does nothing. The entrance and the way back both cool down for 5 s, so you cannot return at once. Both players hear it and see the ring at the exit, so your rival can aim there. You can bring a contract, but you stop for 0.25 s and are revealed for 0.8 s.'],
      ['Altars', 'Pawn altar: pay 1 health and be revealed for 4 s, and your next advance is free. Hourglass: stand for 2 s and both your skills are ready at once. Debts change too: yours get 3 s, your rival’s lose 3 s.'],
      ['Seizure', 'After 60 s one ring is sealed off every 8 s, from the outside in. Inside it you stay revealed, and contracts are sent back to their shrines.'],
      ['Runes', 'The first appears at 6 s. Once taken, the next comes 5 s later at the other point. If you are 2 health behind, you see the next one early; the leader does not. Haste: faster. Extension: countdowns +5 s. Shadow: hidden until you shoot. Insight: see through the fog.'],
      ['The big map: Ruined City', 'Both contracts change place every round. Look for the diamonds on the minimap first. The four corners hold shards (triangles): 1 gives your debts 3 s. With 2 you trade: a bow shard last gives 1 arrow, a shield shard last gives 1 shield point. They grow back after 12 s.'],
      ['Heroes', 'Choose one of thirteen (swipe sideways). Each has two skills, on {sk0} and {sk1} or the two skill buttons. On a phone, hold a skill button and drag to aim where it goes: the outer ring is full range. Let go to use it, or drag back to the centre to cancel. A tap goes where you are aiming.' + [
        ['Ranger', 'Over the Ridge: nothing hits you while you dash. Mountain Mist: at your own feet it heals 1. Shooting reveals you for 0.45 s.'],
        ['Tow', 'Wheel Clamp: no leaping for 1.2 s. Forced Tow: deals 0.5, drags your rival to you and slows them for 1.2 s, even from one level up.'],
        ['Seer', 'Lucky Direction: +10% speed for 5 s. Redraw the Chart: back to 3 s ago. Your rival sees where.'],
        ['Lawyer', 'Stay of Execution: your debts +7 s, or +2.5 s under liquidation. With no debt, heals 1. Contempt of Court: a rival you can see within 7 tiles cannot borrow or short for 4 s.'],
        ['Builder', 'Poured Wall: 3 tiles for 5 s, 2 shots break a tile, and your helmet stops 1 shot. Bulldoze: push that wall 5 tiles. It deals 0.5, shoves your rival along, and stuns for 0.6 s if it pins them; trees and crates in the way go down, and the wall stays as cover. With no wall up, a single block pushes them back without damage.'],
        ['Magician', 'Stand-in: a double walks for 3 s, and if it is hit you heal 1. You are hidden for 0.8 s. Up the Sleeve: trade places with the double, or a crate within 8 tiles.'],
        ['Fireman', 'Pressure Line: 5 tiles ahead, pushes 2 tiles, stops your rival shooting for 0.8 s, clears mist and grease. Forced Entry: splits trees, crates and walls. Up close, deals 0.5.'],
        ['Surgeon', 'Hold Still: stand for 0.7 s to heal 1. A hit breaks it. Light Dose: the next hit slows your rival and blocks skills for 2.5 s.'],
        ['Clerk', 'Open the Books: see your rival and the contracts for 4 s. Heals 1 if hurt. Frozen Balance: your rival cannot touch one contract for 2.5 s, and that debt runs at half speed.'],
        ['Courier', 'On Schedule: +10% speed for 4 s and never slowed, not even by grease or clamps. No One Home: throw a box that deals 0.5, then stands as cover for 6 s.'],
        ['Photog', 'Out of Focus: a rival who faces you sees only 2 tiles for 1.8 s. Deep Focus: range +5 tiles for 3 s.'],
        ['Lineman', 'Tripped Breaker: holds a rival within 2 tiles for 0.8 s. Short Circuit: a box that blocks rival skills within 3 tiles. 1 shot breaks it.'],
        ['Cook', 'Sent Back: for 0.8 s bolts from the front bounce back and deal 0.5. Grease Floor: your rival slips on it for 5 s.']
      ].map(q => '<br><u>' + q[0] + '</u>' + q[1]).join('')],
      ['Tutorial and training', 'The tutorial takes about three minutes, from moving and shorting to the mechanics of each map, and ends with a fight against the easy AI. In Training you can shoot targets and try heroes and skills with nothing at stake. At the top left you switch off cooldowns or damage, place your rival, or have an AI fight you.'],
      ['Your own buttons', 'Every button, the minimap and the stick can be moved and resized: choose Edit buttons in the settings.']
    ]
  };

  CD.addLang('en', en);
})(typeof window !== 'undefined' ? window : globalThis);
