"""Builds the two title fonts embedded in style.css ("QS Brush", "QS Roman").

    pip install fonttools brotli skia-pathops
    python tools/title_font.py YujiMai-Regular.ttf "Cinzel[wght].ttf" style.css

Both sources come from https://github.com/google/fonts (ofl/yujimai, ofl/cinzel) under the SIL OFL 1.1.
Yuji Mai has no glyph for the traditional character 產, so it is assembled here from the font's own
brush strokes: the roof and the lower half of 産 plus the crossed strokes of 希.
"""
import base64, io, re, sys
import pathops
from fontTools import subset
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

TEXT = '清算成立做空爆倉違約宣告破產得手一筆勾銷血本無歸功'


def chan(font):
    gs, cmap = font.getGlyphSet(), font.getBestCmap()

    def part(ch, m, cut):
        p, k = pathops.Path(), pathops.Path()
        gs[cmap[ord(ch)]].draw(TransformPen(p.getPen(glyphSet=gs), m)); p.simplify(fix_winding=True)
        w = TransformPen(k.getPen(), m); w.moveTo(cut[0]); [w.lineTo(q) for q in cut[1:]]; w.closePath()
        return pathops.op(p, k, pathops.PathOp.INTERSECTION)

    roof = part('産', (1, 0, 0, 1, 0, 30), [(0, 560), (270, 590), (330, 612), (372, 616), (500, 627), (616, 631), (700, 633), (1000, 600), (1000, 1000), (0, 1000)])
    low = part('産', (1, 0, 0, .90, 0, -7), [(0, -100), (1000, -100), (1000, 540), (700, 540), (668, 508), (600, 504), (420, 494), (345, 490), (300, 540), (0, 540)])
    cross = part('希', (1.02, 0, 0, .80, -12, -2), [(230, 550), (400, 556), (447, 592), (462, 610), (485, 622), (520, 628), (560, 560), (760, 530), (760, 900), (230, 900)])
    u = pathops.PathOp.UNION
    out = pathops.op(pathops.op(roof, low, u), cross, u); pen = TTGlyphPen(None); out.draw(pen)
    return pen.glyph()


def pack(font, chars, name):
    o = subset.Options(); o.layout_features = ['kern']; o.hinting = False; o.name_IDs = [0, 13, 14]; o.notdef_outline = True
    s = subset.Subsetter(o); s.populate(text=chars); s.subset(font)
    for i in (1, 4, 6): font['name'].setName(name.replace(' ', '') if i == 6 else name, i, 3, 1, 0x409)
    font.flavor = 'woff2'; b = io.BytesIO(); font.save(b); print(name, len(b.getvalue()), 'bytes'); return base64.b64encode(b.getvalue()).decode()


brush = TTFont(sys.argv[1]); g = chan(brush); old = brush.getBestCmap()[ord('産')]
brush['glyf'][old] = g; g.recalcBounds(brush['glyf']); brush['hmtx'][old] = (brush['hmtx'][old][0], g.xMin)
for t in brush['cmap'].tables:
    if t.isUnicode(): t.cmap[ord('產')] = old
roman = instancer.instantiateVariableFont(TTFont(sys.argv[2]), {'wght': 560})
css = open(sys.argv[3], encoding='utf8').read(); css = re.sub(r'@font-face \{ font-family: "QS (Brush|Roman)";.*?\}\n', '', css)
face = '@font-face { font-family: "%s"; font-weight: 400 900; font-display: block; src: url(data:font/woff2;base64,%s) format("woff2"); }\n'
at = css.index('@font-face { font-family: "QS Title"')
css = css[:at] + face % ('QS Brush', pack(brush, TEXT, 'QS Brush')) + face % ('QS Roman', pack(roman, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'QS Roman')) + css[at:]
open(sys.argv[3], 'w', encoding='utf8').write(css)
