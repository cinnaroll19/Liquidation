/* ════════════════════════════════════════════════════════════════
   map_data.js — 3 層高低差地圖格式、內建範本、存檔與匯入匯出

   地圖 JSON（v2）：
   {
     v: 2, name: '名稱', w: 25, h: 19,      尺寸只能是 SIZES 裡的五種
     t: [h 列 × w 字]  高度  0 河道低谷   1 主樹林平地   2 狙擊高地
     g: [h 列 × w 字]  物件  . 空地  # 實心牆  c 低掩體  T 擋路大樹（可砍）  b 躲人樹林
                             x 可推箱  R 斜坡（畫在低的那格，自動朝向高一階的鄰格）
                             H 梯口（畫在高地邊緣，自動往低的鄰格掛梯子）
                             s 踏石淺灘  = 斷橋（畫在河道）  < > ^ v 水流（往箭頭推）  w 深水（漲潮不能走）
                             p 臨時牆（砍 1 次或打 2 槍就拆）  G 關著的閘門  O 開著的閘門  S 閘門開關
                             Z 滑索起點（高地）  z 滑索終點  P 抵押祭壇  X 沙漏祭壇  n 招牌燈  t 列車軌道
                             M 傳送艙入口  m 傳送艙出口（單向；每個入口連到離它最遠的出口，只能放在乾燥的平地）
     theme, dry, tide, dark                 可省略。主題名、0 階是乾地不是河、漲退潮、每 30 秒跳電
     p1, p2, gun, shield: [x, z]            出生點、真長弓、真神盾
     alts: [[弓x, 弓z, 盾x, 盾z], …]        可省略。真貨每回合照順序換一組位置
     shards: [[x, z], …]                    可省略。碎片點，單數個是弓片、雙數個是盾片
   }
   舊版 v1（15 × 11 雙層：g ＋ d）會自動換成新格式並置中到 25 × 19。
   ════════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  const CD = root.CD = root.CD || {}, MX = CD.TX.map;
  const LH = 1.15;                                   // 一階的高度（一格 = 1）
  const SIZES = [[15, 11], [21, 15], [25, 19], [37, 27], [63, 45]], DEF = 2;
  const OBJ = '.#cTbxRHs=<>^vwpGOSZzPXntMm', NOMARK = '#cTxRpwGOSPX=Mm', THEMES = ['harbor', 'site', 'market', 'metro', 'vault'], FLOW = '><v^', MARKS = ['p1', 'p2', 'gun', 'shield'];
  const DIR4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const KEY_MAPS = 'cdj-maps', KEY_DRAFT = 'cdj-draft';

  /* 範本左右、上下都對稱：只寫左半邊＋中線（63 寬 32 字、37 寬 19 字、25 寬 13 字、21 寬 11 字），右半邊自動鏡射。
     中央開闊好對槍；四個角落是上不去的崖壁（沒有梯口的 2 階），不留用不到的空地 */
  const mir = rows => rows.map(r => r + Array.from(r.slice(0, -1)).reverse().join(''));
  const TEMPLATES = [
    {
      v: 2, name: '零號清算所', w: 25, h: 19, theme: 'vault', dry: 1, // 招牌：單向傳送艙。家門角落進、對面門廊出。入口要離原契夠遠：從一件原契搭到另一件，不能比用走的快。數值門檻見 README「地圖規格」
      t: mir([
        '1111111111111',
        '1111111111111',
        '1111111111111',
        '1111111111111',
        '1111111111111',
        '1111111111111',
        '1111111111111',
        '1111111111111',
        '1111222111111',
        '1111222111111',
        '1111222111111',
        '1111111111111',
        '1111111111111',
        '1111111111111',
        '1111111111111',
        '1111111111111',
        '1111111111111',
        '1111111111111',
        '1111111111111']),
      g: mir([
        '.M.....m.....',
        '.......#.....',
        '.......#.....',
        '....bb.......',
        '..........b..',
        '.............',
        '.cc......c...',
        '.............',
        '...R.........',
        '...R..H.....X',
        '...R.........',
        '.............',
        '.cc......c...',
        '.............',
        '..........b..',
        '....bb.......',
        '.......#.....',
        '.......#.....',
        '.M.....m.....']),
      p1: [1, 9], p2: [23, 9], gun: [12, 2], shield: [12, 16]
    },
    {
      v: 2, name: '殘潮碼頭', w: 25, h: 19, theme: 'harbor', tide: 1, // 招牌：漲退潮。兩座木橋會斷，中間踏石永遠能走
      t: mir([
        '1111111111011',
        '1111222111011',
        '1111222111011',
        '1111222111011',
        '1111111111000',
        '1111111111000',
        '1111111111000',
        '1111111111000',
        '1111111111000',
        '1111111111000',
        '1111111111000',
        '1111111111000',
        '1111111111000',
        '1111111111000',
        '1111111111000',
        '1111222111011',
        '1111222111011',
        '1111222111011',
        '1111111111011']),
      g: mir([
        'bb........=.c',
        'b..R....#.=..',
        '...R....#.=..',
        '...R.H....=..',
        '..........vRR',
        '.cc.......vww',
        '.......cb.vww',
        '..........Rvw',
        '..........Rvw',
        '.........bRsX',
        '..........Rvw',
        '..........Rvw',
        '.......cb.vww',
        '.cc.......vww',
        '..........vRR',
        '...R.H....=..',
        '...R....#.=..',
        'b..R....#.=..',
        'bb........=.c']),
      p1: [1, 9], p2: [23, 9], gun: [12, 2], shield: [12, 16]
    },
    {
      v: 2, name: '未竟高樓', w: 25, h: 19, theme: 'site', dry: 1, // 招牌：滑索。滿地的臨時牆可以拆
      t: mir([
        '1111111111111',
        '1122221111111',
        '1122221111111',
        '1122221111111',
        '1111111111111',
        '1111111111111',
        '1111111111111',
        '1111111110000',
        '1111111110000',
        '1111111110000',
        '1111111110000',
        '1111111110000',
        '1111111111111',
        '1111111111111',
        '1111111111111',
        '1122221111111',
        '1122221111111',
        '1122221111111',
        '1111111111111']),
      g: mir([
        'b............',
        'b........pp..',
        '..H..Z.......',
        '..........z..',
        '..RRR........',
        '.b...........',
        '..c...pp.....',
        '...........RR',
        '.........R...',
        '........bR..x',
        '.........R...',
        '...........RR',
        '..c...pp.....',
        '.b...........',
        '..RRR........',
        '..........z..',
        '..H..Z.......',
        'b........pp..',
        'b............']),
      p1: [1, 9], p2: [23, 9], gun: [12, 2], shield: [12, 16]
    },
    {
      v: 2, name: '熄燈暗市', w: 25, h: 19, theme: 'market', dark: 1, // 招牌：每 30 秒全場跳電 5 秒，只剩招牌燈
      t: mir([
        '1111222111111',
        '1111222111111',
        '1111222111111',
        '1111111111111',
        '1111111111111',
        '1111111111111',
        '1111111111111',
        '1111111111111',
        '1111111111111',
        '1111111111111',
        '1111111111111',
        '1111111111111',
        '1111111111111',
        '1111111111111',
        '1111111111111',
        '1111111111111',
        '1111222111111',
        '1111222111111',
        '1111222111111']),
      g: mir([
        'bb.R.........',
        'b..R.........',
        '...R.H...#.n.',
        '.c...........',
        '.............',
        '..n..........',
        '.....b#...c..',
        '..cb.........',
        '........n....',
        '...b........P',
        '........n....',
        '..cb.........',
        '.....b#...c..',
        '..n..........',
        '.............',
        '.c...........',
        '...R.H...#.n.',
        'b..R.........',
        'bb.R.........']),
      p1: [1, 9], p2: [23, 9], gun: [12, 2], shield: [12, 16]
    },
    {
      v: 2, name: '末班地鐵站', w: 25, h: 19, theme: 'metro', // 招牌：每 20 秒有列車從中央軌道衝過去
      t: mir([
        '1111111111111',
        '1112221111111',
        '1112221111111',
        '1112221111111',
        '1111111111111',
        '1111111111111',
        '1111111111111',
        '1111111111111',
        '1111111111111',
        '1111111111111',
        '1111111111111',
        '1111111111111',
        '1111111111111',
        '1111111111111',
        '1111111111111',
        '1112221111111',
        '1112221111111',
        '1112221111111',
        '1111111111111']),
      g: mir([
        'bb....#....tt',
        'b.R........tt',
        '..R.......ctt',
        '..R.H......tt',
        '.cb...#....tt',
        '...........tt',
        '...........tt',
        '...........tt',
        '......G....tt',
        '......G.S..tt',
        '......G....tt',
        '...........tt',
        '...........tt',
        '...........tt',
        '.cb...#....tt',
        '..R.H......tt',
        '..R.......ctt',
        'b.R........tt',
        'bb....#....tt']),
      p1: [1, 9], p2: [23, 9], gun: [12, 2], shield: [12, 16]
    },
    {
      v: 2, name: '弦月淺林', w: 25, h: 19, // 原版縮小，拿掉外圍的厚樹林和崖壁
      t: mir([
        '1111111100000',
        '1111111100000',
        '1112221100000',
        '1112221100000',
        '1112221100000',
        '1111111100000',
        '1111111111111',
        '1111111111111',
        '1111111111111',
        '1111111111111',
        '1111111111111',
        '1111111111111',
        '1111111111111',
        '1111111100000',
        '1112221100000',
        '1112221100000',
        '1112221100000',
        '1111111100000',
        '1111111100000']),
      g: mir([
        'bb...b.......',
        'b......b.....',
        '..R....bRR...',
        '..R.....RR.c.',
        '..R.H...RR...',
        '...b......RRR',
        '......#......',
        '..b.........c',
        '......bb.....',
        '........x....',
        '......bb.....',
        '..b.........c',
        '......#......',
        '...b......RRR',
        '..R.H...RR...',
        '..R.....RR.c.',
        '..R....bRR...',
        'b......b.....',
        'bb...b.......']),
      p1: [1, 9], p2: [23, 9], gun: [12, 2], shield: [12, 16]
    },
    /* ── 以下是之前的經典地圖，原封不動 ── */
    {
      v: 2, name: '雙月深林', w: 37, h: 27,
      t: mir([
        '2222222211110000000',
        '2222222111110000000',
        '2222221111110000000',
        '2222211111110000000',
        '2222112222110000000',
        '2221112222110000000',
        '2211112222110000000',
        '2111112222110000000',
        '1111111111110000000',
        '1111111111111111111',
        '1111111111111111111',
        '1111111111111111111',
        '1111111111111111111',
        '1111111111111111111',
        '1111111111111111111',
        '1111111111111111111',
        '1111111111111111111',
        '1111111111111111111',
        '1111111111110000000',
        '2111112222110000000',
        '2211112222110000000',
        '2221112222110000000',
        '2222112222110000000',
        '2222211111110000000',
        '2222221111110000000',
        '2222222111110000000',
        '2222222211110000000']),
      g: mir([
        'bbbbb......b..bb...',
        'bbbb.....bbb..b....',
        'bbb.......b.RR.....',
        'bb..........RR.....',
        'b......c....RR..c..',
        '.........H..RR.....',
        '...................',
        '....b..........RRRR',
        '....bbRRRR.....RRRR',
        '...bb.....bb#......',
        '.........c.b.......',
        '.....#.bb......c...',
        '........b...x......',
        '...................',
        '........b...x......',
        '.....#.bb......c...',
        '.........c.b.......',
        '...bb.....bb#......',
        '....bbRRRR.....RRRR',
        '....b..........RRRR',
        '...................',
        '.........H..RR.....',
        'b......c....RR..c..',
        'bb..........RR.....',
        'bbb.......b.RR.....',
        'bbbb.....bbb..b....',
        'bbbbb......b..bb...']),
      p1: [2, 13], p2: [34, 13], gun: [18, 3], shield: [18, 23]
    },
    {
      v: 2, name: '裂谷王座', w: 37, h: 27,
      t: mir([
        '2222222211112222222',
        '2222222111112222222',
        '2222221111112222222',
        '2222211111112222222',
        '2222111111112222222',
        '2221111111112222222',
        '2211111111111111111',
        '2111111111111111111',
        '1111111111111111111',
        '1111110000000000000',
        '1111110000000000000',
        '1111110000000000000',
        '1111110000000000000',
        '1111110000000000000',
        '1111110000000000000',
        '1111110000000000000',
        '1111110000000000000',
        '1111110000000000000',
        '1111111111111111111',
        '2111111111111111111',
        '2211111111111111111',
        '2221111111112222222',
        '2222111111112222222',
        '2222211111112222222',
        '2222221111112222222',
        '2222222111112222222',
        '2222222211112222222']),
      g: mir([
        'bbbbb...bb...bb....',
        'bbbb.....bbR.......',
        'bbb......bbR.......',
        'bb.........R.......',
        'b...........H.c....',
        '........#..........',
        '.....bb..b.....RRRR',
        '....bb..bb.....RRRR',
        '..............#....',
        '..bb.....RRRR..b.RR',
        '....x....RRRR..b...',
        '......RR.....c.....',
        '......RR........x..',
        '......RR...........',
        '......RR........x..',
        '......RR.....c.....',
        '....x....RRRR..b...',
        '..bb.....RRRR..b.RR',
        '..............#....',
        '....bb..bb.....RRRR',
        '.....bb..b.....RRRR',
        '........#..........',
        'b...........H.c....',
        'bb.........R.......',
        'bbb......bbR.......',
        'bbbb.....bbR.......',
        'bbbbb...bb...bb....']),
      p1: [2, 13], p2: [34, 13], gun: [18, 2], shield: [18, 13]
    },
    {
      v: 2, name: '沉淵針葉林', w: 25, h: 19,
      t: mir([
        '2222211111111',
        '2222111111111',
        '2221222111111',
        '2211222111111',
        '2111222111111',
        '1111111000000',
        '1111111000000',
        '1111111000000',
        '1111111000000',
        '1111111000000',
        '1111111000000',
        '1111111000000',
        '1111111000000',
        '1111111000000',
        '2111222111111',
        '2211222111111',
        '2221222111111',
        '2222111111111',
        '2222211111111']),
      g: mir([
        'bbb....#bb...',
        'bb......b....',
        'b......R.....',
        '....H..R.c...',
        '.......R.....',
        '....RRR.b.RRR',
        '.bb.bb..b....',
        '..bT...R.c...',
        '.......R.....',
        '.......R.....',
        '.......R.....',
        '..bT...R.c...',
        '.bb.bb..b....',
        '....RRR.b.RRR',
        '.......R.....',
        '....H..R.c...',
        'b......R.....',
        'bb......b....',
        'bbb....#bb...']),
      p1: [1, 9], p2: [23, 9], gun: [12, 2], shield: [12, 16]
    },
    {
      v: 2, name: '斷橋沼林', w: 25, h: 19,
      t: mir([
        '2222211122222',
        '2222111122222',
        '2221111122222',
        '2211111122222',
        '2111111111111',
        '1111111111111',
        '1111111111111',
        '1111100001111',
        '1111100001111',
        '1111100001111',
        '1111100001111',
        '1111100001111',
        '1111111111111',
        '1111111111111',
        '2111111111111',
        '2211111122222',
        '2221111122222',
        '2222111122222',
        '2222211122222']),
      g: mir([
        'bbb...bR.....',
        'bb...bbR.c...',
        'b.....bR.....',
        '........H....',
        '.....#....RRR',
        '..b....b..RRR',
        '.bb....b.....',
        '...x..bb.....',
        '.....R..R.c..',
        '.....R..R....',
        '.....R..R.c..',
        '...x..bb.....',
        '.bb....b.....',
        '..b....b..RRR',
        '.....#....RRR',
        '........H....',
        'b.....bR.....',
        'bb...bbR.c...',
        'bbb...bR.....']),
      p1: [1, 9], p2: [23, 9], gun: [12, 1], shield: [12, 17]
    },
    {
      v: 2, name: '四野荒城', w: 63, h: 45,
      t: mir([
        '11111111111111111111111111111111',
        '11111111111111111111111111111111',
        '11111111111111111111111111111111',
        '11111111111111111111111111000000',
        '11111111111111111111111111000000',
        '11111111111111111111111111000000',
        '11111111111111111111111111000000',
        '11111111111111111111111111000000',
        '11111111111111111111111111000000',
        '11111111122221111111111111000000',
        '11111111122221111111111111111111',
        '11111111122221111112222211111111',
        '11111111122221111112222211111111',
        '11111111111111111112222211111111',
        '11111111111111111111111111111111',
        '11111111111111111111111111111111',
        '11111111111111111111111000000000',
        '11111111111111111111111000000000',
        '11111111111111111111111000000000',
        '11111111111111111111111000000000',
        '11111111111111111111111000000000',
        '11111111111111111111111000000000',
        '11111111111111111111111000000000',
        '11111111111111111111111000000000',
        '11111111111111111111111000000000',
        '11111111111111111111111000000000',
        '11111111111111111111111000000000',
        '11111111111111111111111000000000',
        '11111111111111111111111000000000',
        '11111111111111111111111111111111',
        '11111111111111111111111111111111',
        '11111111111111111112222211111111',
        '11111111122221111112222211111111',
        '11111111122221111112222211111111',
        '11111111122221111111111111111111',
        '11111111122221111111111111000000',
        '11111111111111111111111111000000',
        '11111111111111111111111111000000',
        '11111111111111111111111111000000',
        '11111111111111111111111111000000',
        '11111111111111111111111111000000',
        '11111111111111111111111111000000',
        '11111111111111111111111111111111',
        '11111111111111111111111111111111',
        '11111111111111111111111111111111']),
      g: mir([
        'bbb.......bb....bbbb............',
        'bb.........b...bbb.....b........',
        'b............#........bbb.......',
        'b..x.........#.........b.....RRR',
        '.........c............#.....c...',
        '......................#...R.....',
        '..............c...........R.....',
        '....c.....................R.....',
        '......##.RRRR.......c.....R.c...',
        '.............................RRR',
        'bb..........H....c..RRR.........',
        'bbb......H......................',
        '..............bb...H...H........',
        '.........RRRR..bb...............',
        '...bb...............RRR.........',
        'bb..b......b....................',
        'b......##..bb.......b.......RRRR',
        '..............c.....bb...x......',
        '................................',
        '.........c........#....R...c....',
        '..................#....R.......c',
        '............T..bb......R........',
        '...............b.......R........',
        '............T..bb......R........',
        '..................#....R.......c',
        '.........c........#....R...c....',
        '................................',
        '..............c.....bb...x......',
        'b......##..bb.......b.......RRRR',
        'bb..b......b....................',
        '...bb...............RRR.........',
        '.........RRRR..bb...............',
        '..............bb...H...H........',
        'bbb......H......................',
        'bb..........H....c..RRR.........',
        '.............................RRR',
        '......##.RRRR.......c.....R.c...',
        '....c.....................R.....',
        '..............c...........R.....',
        '......................#...R.....',
        '.........c............#.....c...',
        'b..x.........#.........b.....RRR',
        'b............#........bbb.......',
        'bb.........b...bbb.....b........',
        'bbb.......bb....bbbb............']),
      p1: [3, 22], p2: [59, 22], gun: [17, 7], shield: [45, 37],
      alts: [[17, 7, 45, 37], [45, 37, 17, 7], [31, 6, 31, 38], [17, 37, 45, 7], [45, 7, 17, 37], [31, 38, 31, 6]],
      shards: [[6, 5], [56, 5], [56, 39], [6, 39]]
    }
  ];

  const clone = o => JSON.parse(JSON.stringify(o));
  const at = (rows, x, z) => (z < 0 || z >= rows.length || x < 0 || x >= rows[0].length) ? '#' : rows[z][x];
  const put = (rows, x, z, c) => { rows[z] = rows[z].slice(0, x) + c + rows[z].slice(x + 1); };
  const fill = (w, h, c) => Array.from({ length: h }, () => c.repeat(w));
  const blank = (w = SIZES[DEF][0], h = SIZES[DEF][1]) => {
    const m = h >> 1, c = w >> 1;
    return { v: 2, name: MX.noname, w, h, t: fill(w, h, '1'), g: fill(w, h, '.'), p1: [1, m], p2: [w - 2, m], gun: [c, 1], shield: [c, m] };
  };

  /* 訓練場：不放進地圖清單。左上靶道、中間空地、右邊高地、下面石牆＋樹林＋河道 */
  const TRAIN = (() => {
    const m = blank(25, 19), box = (rows, x0, x1, z0, z1, c) => { for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) put(rows, x, z, c); };
    m.name = MX.train; box(m.t, 19, 23, 5, 10, '2'); box(m.g, 17, 18, 7, 9, 'R'); box(m.g, 20, 22, 4, 4, 'R'); put(m.g, 21, 10, 'H');
    box(m.t, 19, 23, 13, 17, '0'); box(m.g, 19, 19, 14, 16, 'R');
    box(m.g, 12, 16, 13, 17, 'b'); box(m.g, 7, 7, 13, 17, '#'); box(m.g, 3, 5, 0, 0, 'b');
    put(m.g, 14, 7, 'c'); put(m.g, 11, 12, 'c'); put(m.g, 15, 11, 'x'); put(m.g, 4, 12, 'x');
    m.p1 = [3, 9]; m.p2 = [8, 9]; m.gun = [4, 15]; m.shield = [2, 5]; return m;
  })();

  const flags = (a, b) => { if (THEMES.includes(a.theme)) b.theme = a.theme; for (const k of ['dry', 'tide', 'dark']) if (a[k]) b[k] = 1; return b; };
  /* 換尺寸：內容置中，超出範圍的裁掉，標記點拉回場內 */
  function resize(map, w, h) {
    const m = { v: 2, name: map.name, w, h, t: fill(w, h, '1'), g: fill(w, h, '.') };
    const ox = (w - map.w) >> 1, oz = (h - map.h) >> 1;
    for (let z = 0; z < h; z++) for (let x = 0; x < w; x++) {
      const a = x - ox, b = z - oz; if (a < 0 || b < 0 || a >= map.w || b >= map.h) continue;
      put(m.t, x, z, map.t[b][a]); put(m.g, x, z, map.g[b][a]);
    }
    flags(map, m); const c = (v, n) => Math.max(0, Math.min(n - 1, v)), used = new Set();
    for (const k of MARKS) {
      m[k] = null; if (!map[k]) continue;
      let x = c(map[k][0] + ox, w), z = c(map[k][1] + oz, h);
      while (used.has(x + ',' + z)) z = (z + 1) % h;
      used.add(x + ',' + z); m[k] = [x, z];
    }
    return m;
  }

  const COPY = /^(（改）)?( \d+)?$/; // 內建地圖的名字後面接這些，就是改過或另存的那一張
  /* 改過名的內建地圖。存檔、匯出檔、舊版對手傳來的地圖還是舊名字，讀進來時換成新的，才認得出是哪一張、才能還原預設。玩家自己取的名字不動 */
  const RENAMED = { 退潮港口: '殘潮碼頭', 爛尾樓工地: '未竟高樓', 打烊的夜市: '熄燈暗市', '雙月深林・小': '弦月淺林' };
  const renew = s => { const k = Object.keys(RENAMED).find(k => s.startsWith(k) && COPY.test(s.slice(k.length))); return k ? RENAMED[k] + s.slice(k.length) : s; };
  const padOK = (m, L) => L === '1' || (L === '0' && !!m.dry); // 傳送艙放得下的地方
  function rows(src, set, w, h, label) {
    if (!Array.isArray(src) || src.length !== h) throw new Error(MX.rows(label, h));
    return src.map(r => {
      if (typeof r !== 'string' || r.length !== w) throw new Error(MX.cols(label, w));
      return Array.from(r, c => set.includes(c) ? c : set[0]).join('');
    });
  }
  /* v1 → v2：1 樓 = 平地（1 階），2 樓高台 = 高地（2 階），再置中到 25 × 19 */
  function migrate(raw) {
    const g = rows(raw.g, '.#cTbx', 15, 11, MX.f1), d = rows(raw.d, '.PH', 15, 11, MX.f2);
    const m = { v: 2, name: raw.name, w: 15, h: 11, t: fill(15, 11, '1'), g };
    for (let z = 0; z < 11; z++) for (let x = 0; x < 15; x++) if (d[z][x] !== '.') { put(m.t, x, z, '2'); put(m.g, x, z, d[z][x] === 'H' ? 'H' : '.'); }
    for (const k of MARKS) m[k] = Array.isArray(raw[k]) ? raw[k].slice(0, 2) : null;
    return resize(m, SIZES[DEF][0], SIZES[DEF][1]);
  }

  /* 把任何來源（貼上、連線、localStorage）的資料洗成合法地圖；洗不動就丟出看得懂的錯誤 */
  function normalize(raw) {
    if (typeof raw === 'string') {
      try { raw = JSON.parse(raw); } catch (e) { throw new Error(MX.json); }
    }
    if (!raw || typeof raw !== 'object') throw new Error(MX.form);
    if (raw.d && !raw.t) raw = migrate(raw);
    const w = raw.w, h = raw.h;
    if (!SIZES.some(s => s[0] === w && s[1] === h)) throw new Error(MX.size(SIZES.map(s => s.join('×')).join('、')));
    const m = {
      v: 2, name: renew(String(raw.name || MX.noname).replace(/[<>&"'\\]/g, '').slice(0, 20)) || MX.noname, w, h,
      t: rows(raw.t, '102', w, h, MX.lh), g: rows(Array.isArray(raw.g) ? raw.g.map(r => typeof r === 'string' ? r.replace(/~/g, 'v') : r) : raw.g, OBJ, w, h, MX.lg)
    }; flags(raw, m);
    for (let z = 0; z < h; z++) for (let x = 0; x < w; x++) { const c = m.g[z][x], L = m.t[z][x]; if (('s=<>^vw'.includes(c) && L !== '0') || (c === 'Z' && L !== '2') || (c === 'z' && L === '2') || ('Mm'.includes(c) && !padOK(m, L))) put(m.g, x, z, '.'); } // 河道的東西只能放在河道，滑索要從高往低，傳送艙要在乾燥平地
    for (const k of MARKS) {
      const v = raw[k], ok = Array.isArray(v) && Number.isInteger(v[0]) && Number.isInteger(v[1]) && v[0] >= 0 && v[1] >= 0 && v[0] < w && v[1] < h;
      m[k] = ok ? [v[0], v[1]] : null;
      if (ok && NOMARK.includes(m.g[v[1]][v[0]])) put(m.g, v[0], v[1], '.'); // 標記點一定要能站人
    }
    /* 換位點和碎片點：不合法的那一個直接略過 */
    const spot = (x, z) => Number.isInteger(x) && Number.isInteger(z) && x >= 0 && z >= 0 && x < w && z < h && !(NOMARK + 'H').includes(m.g[z][x]);
    const A = (Array.isArray(raw.alts) ? raw.alts : []).slice(0, 12).filter(a => Array.isArray(a) && spot(a[0], a[1]) && spot(a[2], a[3]) && !(a[0] === a[2] && a[1] === a[3])).map(a => a.slice(0, 4)); if (A.length > 1 && m.gun && m.shield) m.alts = A;
    const F = (Array.isArray(raw.shards) ? raw.shards : []).slice(0, 8).filter(a => Array.isArray(a) && spot(a[0], a[1])).map(a => a.slice(0, 2)); if (F.length) m.shards = F;
    return m;
  }

  /* 斜坡朝哪：往高的方向一路是斜坡、盡頭高一階，反方向盡頭是同階空地。連續多格斜坡會攤平坡度 */
  function rampAt(m, x, z) {
    const L = +at(m.t, x, z), R = (a, b) => at(m.g, a, b) === 'R' && +at(m.t, a, b) === L; let best = null;
    DIR4.forEach(([a, b], d) => {
      let i = 1, j = 1;
      while (R(x + a * i, z + b * i)) i++;
      while (R(x - a * j, z - b * j)) j++;
      const hi = [x + a * i, z + b * i], lo = [x - a * j, z - b * j];
      if (hi[0] < 0 || hi[1] < 0 || hi[0] >= m.w || hi[1] >= m.h || lo[0] < 0 || lo[1] < 0 || lo[0] >= m.w || lo[1] >= m.h) return;
      if (+m.t[hi[1]][hi[0]] !== L + 1 || +m.t[lo[1]][lo[0]] !== L || '#c'.includes(m.g[lo[1]][lo[0]]) || '#c'.includes(m.g[hi[1]][hi[0]])) return;
      if (!best || i + j < best.n) best = { d, n: i + j - 1, i: j - 1 };
    });
    return best;
  }

  /* 編譯成遊戲用的唯讀結構 */
  function compile(map) {
    const W = map.w, D = map.h, N = W * D, g = map.g.join('').split(''), lv = Int8Array.from(map.t.join(''), Number);
    const fy = new Float32Array(N), rd = new Int8Array(N).fill(-1), r0 = new Float32Array(N), r1 = new Float32Array(N), eye = new Int8Array(N), badR = [];
    const lv0 = lv.slice(), wet = new Uint8Array(N), fl = new Int8Array(N).fill(-1), brg = new Int16Array(N).fill(-1), brs = [];
    for (let k = 0; k < N; k++) { if (!lv[k] && !map.dry && '.=<>^vwbz'.includes(g[k])) wet[k] = 1; fl[k] = FLOW.indexOf(g[k]); if (g[k] === '=') lv[k] = 1; } // 橋面和岸邊一樣高
    for (let k = 0; k < N; k++) if (g[k] === '=' && brg[k] < 0) { const q = [k], c = []; brg[k] = brs.length; while (q.length) { const u = q.pop(); c.push(u); for (const [a, b] of DIR4) { const x = u % W + a, z = ((u / W) | 0) + b, v = z * W + x; if (x >= 0 && z >= 0 && x < W && z < D && g[v] === '=' && brg[v] < 0) { brg[v] = brs.length; q.push(v); } } } brs.push(c); }
    const list = c => g.reduce((a, q, i) => (q === c && a.push({ x: i % W, y: lv[i], z: (i / W) | 0 }), a), []), ends = list('z'), rail = list('t').map(c => c.x);
    const zips = list('Z').map(a => { const b = ends.slice().sort((p, q) => Math.hypot(p.x - a.x, p.z - a.z) - Math.hypot(q.x - a.x, q.z - a.z))[0]; return b ? { a, b, len: Math.hypot(b.x - a.x, b.z - a.z) } : null; }).filter(Boolean);
    /* 傳送艙：每個入口配離它最遠的出口。左右、上下對稱的地圖，配出來也一定對稱 */
    const outs = list('m'), tpAt = new Int16Array(N).fill(-1), tps = list('M').map(a => { let b = null, d = -1; for (const o of outs) { const l = Math.hypot(o.x - a.x, o.z - a.z); if (l > d + 1e-6) { d = l; b = o; } } return b ? { a, b } : null; }).filter(Boolean); tps.forEach((q, i) => { tpAt[q.a.z * W + q.a.x] = i; q.by = tps.map((r, j) => j).filter(j => j !== i && Math.hypot(tps[j].a.x - q.b.x, tps[j].a.z - q.b.z) < 8); }); // by：出口附近的回程入口，跟著一起冷卻，免得一出來又被送回去
    for (let k = 0; k < N; k++) {
      fy[k] = lv[k] * LH; eye[k] = lv[k];
      if (g[k] !== 'R') continue;
      const r = rampAt(map, k % W, (k / W) | 0); if (!r) { badR.push(k); continue; }
      rd[k] = r.d; r0[k] = (lv[k] + r.i / r.n) * LH; r1[k] = (lv[k] + (r.i + 1) / r.n) * LH; fy[k] = (r0[k] + r1[k]) / 2;
      if ((r.i + .5) / r.n >= .5) eye[k]++;          // 走到坡的上半段就看得到上面
    }
    // 高地分塊：同一塊共用梯子
    const plat = new Int16Array(N).fill(-1), lads = [], badH = []; let id = 0;
    for (let i = 0; i < N; i++) {
      if (!lv[i] || plat[i] >= 0) continue;
      const q = [i]; plat[i] = id;
      while (q.length) {
        const c = q.pop(), x = c % W, z = (c / W) | 0;
        for (const [a, b] of DIR4) { const u = x + a, v = z + b, k = v * W + u; if (u >= 0 && v >= 0 && u < W && v < D && lv[k] === lv[c] && plat[k] < 0) { plat[k] = id; q.push(k); } }
      }
      id++;
    }
    for (let k = 0; k < N; k++) if (g[k] === 'H') {
      const x = k % W, z = (k / W) | 0, foot = ([a, b]) => { const u = x + a, v = z + b, i = v * W + u; return u >= 0 && v >= 0 && u < W && v < D && lv[i] < lv[k] ? '.bxTstnz'.indexOf(g[i]) : -1; };
      // 梯腳優先選空地；四面都沒有空地，才退回樹林、箱子、大樹那一格
      const dir = [[0, 1], [1, 0], [-1, 0], [0, -1]].map(d => ({ d, r: foot(d) })).filter(o => o.r >= 0).sort((a, b) => a.r - b.r).map(o => o.d)[0];
      if (!dir) { badH.push(k); continue; }
      const u = x + dir[0], v = z + dir[1]; 
      lads.push({ x, z, dir, plat: plat[k], top: { x, y: lv[k], z }, foot: { x: u, y: lv[v * W + u], z: v } });
    }
    const P = p => p ? { x: p[0], y: lv[p[1] * W + p[0]], z: p[1] } : null;
    return {
      map, W, D, N, g, lv, lv0, wet, fl, brg, brs, zips, tps, tpAt, outs, fy, theme: map.theme || '', dry: !!map.dry, tide: !!map.tide && g.includes('w'), dark: !!map.dark, train: rail.length ? { x0: Math.min(...rail), x1: Math.max(...rail) } : null,
      gates: g.reduce((a, c, i) => ('GO'.includes(c) && a.push(i), a), []), sw: list('S'), pawn: list('P'), glass: list('X')[0] || null, signs: list('n'), water: wet.includes(1), rd, r0, r1, eye, plat, lads, badR, badH,
      crates: g.reduce((a, c, i) => (c === 'x' && a.push({ x: i % W, z: (i / W) | 0 }), a), []),
      spawn: [P(map.p1), P(map.p2)], items: { gun: P(map.gun), shield: P(map.shield) },
      alts: map.alts ? map.alts.map(a => ({ gun: P([a[0], a[1]]), shield: P([a[2], a[3]]) })) : null, // 有這項時，items 每回合會換成其中一組
      shards: (map.shards || []).map((a, i) => ({ ...P(a), k: i & 1 ? 'shield' : 'gun' }))
    };
  }

  /* 開局前檢查：errors 不能開打，warns 只是提醒 */
  function validate(map) {
    const errors = [], warns = [], names = MX.marks;
    for (const k in names) if (!map[k]) errors.push(MX.miss(names[k]));
    if (errors.length) return { errors, warns };
    if (map.p1.join() === map.p2.join()) errors.push(MX.sameP);
    if (map.gun.join() === map.shield.join()) errors.push(MX.sameG);
    const M = compile(map), S = CD.newState(M), c = k => ({ x: map[k][0], y: M.lv[map[k][1] * M.W + map[k][0]], z: map[k][1] });
    CD.setTerrain(S, [], []);                        // 樹可以砍、箱子可以推，先當作沒有箱子
    const f = [0, 1].map(i => CD.flood3D(S, M.spawn[i], null, { chop: 1 }).dist), id = p => p.z * M.W + p.x;
    if (f[0][id(c('p2'))] > 1e8 && f[1][id(c('p1'))] > 1e8) errors.push(MX.cutOff);
    for (const k of ['gun', 'shield']) for (const i of [0, 1]) if (f[i][id(c(k))] > 1e8) { warns.push(MX.cant(i + 1, names[k])); break; }
    if (M.tide) { S.hi = true; CD.setTerrain(S, [], []); if (CD.flood3D(S, M.spawn[0], null, { chop: 1 }).dist[id(c('p2'))] > 1e8) warns.push(MX.tideCut); S.hi = false; }
    if (map.tide && !M.tide) warns.push(MX.tideNo); if (M.gates.length && !M.sw.length) warns.push(MX.gateNo);
    if (M.g.filter(c => c === 'Z').length !== M.zips.length) warns.push(MX.zipNo);
    { const n = M.g.filter(c => c === 'M').length; if (n && !M.outs.length) errors.push(MX.teleNo); if (!n && M.outs.length) warns.push(MX.teleIdle); }
    if (M.badR.length) warns.push(MX.ramp);
    if (M.badH.length) warns.push(MX.lad);
    return { errors, warns };
  }

  /* ── localStorage（無痕模式或沙盒可能不給用，一律容錯） ── */
  const read = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
  const safe = m => { try { return normalize(m); } catch (e) { return null; } };
  const saved = () => { const a = read(KEY_MAPS, []); return (Array.isArray(a) ? a : []).map(safe).filter(Boolean); };
  function save(map) {
    const m = normalize(map), a = saved().filter(o => o.name !== m.name);
    a.unshift(m); return write(KEY_MAPS, a.slice(0, 30));
  }
  const remove = name => write(KEY_MAPS, saved().filter(o => o.name !== name));

  /* 草稿和內建地圖同名時改叫「（改）」，清單上才分得出來。存檔裡的名字不分語言，都用這個記號 */
  const EDIT = '（改）';
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), base = m => m && TEMPLATES.find(t => t.name === m.name.replace(EDIT, '')), pure = m => { const t = base(m); return !!t && same({ ...normalize(t), name: '' }, { ...normalize(m), name: '' }); };
  const label = m => { if (m && TEMPLATES.some(t => t.name === m.name) && !pure(m)) m.name += EDIT; return m; };
  /* 畫面上顯示的名字：內建地圖換成目前語言的說法，玩家自己取的名字照原樣 */
  const title = m => { const t = TEMPLATES.filter(q => m.name.startsWith(q.name)).sort((a, b) => b.name.length - a.name.length)[0], k = t && COPY.exec(m.name.slice(t.name.length)); return k ? (MX.names[t.name] || t.name) + (k[1] ? MX.edited : '') + (k[2] || '') : m.name; };
  /* 另存一份，不蓋掉同名的舊存檔；存滿 30 張就不動，免得擠掉別人 */
  function keep(map) {
    const m = normalize(map), a = saved(); if (pure(m) || a.some(o => same(o, m))) return ''; if (a.length >= 30) return ''; const n = m.name.slice(0, 17); let i = 2; while (a.some(o => o.name === m.name)) m.name = n + ' ' + i++;
    return save(m) ? m.name : '';
  }

  CD.Maps = {
    padOK, LH, SIZES, DIR4, MARKS, NOMARK, FLOW, THEMES, TEMPLATES, TRAIN, clone, at, put, blank, resize, normalize, compile, validate, rampAt, saved, save, remove,
    base, pure, label, title, keep, draft: () => label(safe(read(KEY_DRAFT, null))), setDraft: m => write(KEY_DRAFT, m),
    read, write, encode: m => JSON.stringify(normalize(m))
  };
})(typeof window !== 'undefined' ? window : globalThis);
