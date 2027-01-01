"""The accented capitals Night Machine lacks, for French: public/fonts/unbounded-display-french.woff2.

Built from Unbounded's own letters (OFL), which the Cyrillic cut already has: А О С, and the dots of Ё.
The E, I and U are drawn here with the same stems, and the accents on top.

    pip install fonttools brotli && python scripts/i18n/french-capitals.py
"""
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

font = TTFont('public/fonts/unbounded-display-cyrillic.woff2')
glyphs, cmap = font.getGlyphSet(), font.getBestCmap()
STEM = 233


def outline(ch):
    pen = DecomposingRecordingPen(glyphs)
    glyphs[cmap[ord(ch)]].draw(pen)
    return pen


def borrow(ch):
    return lambda p: outline(ch).replay(p)


def poly(p, pts):
    area = sum(x1 * y2 - x2 * y1 for (x1, y1), (x2, y2) in zip(pts, pts[1:] + pts[:1]))
    if area > 0:
        pts = pts[::-1]
    p.moveTo(pts[0])
    for q in pts[1:]:
        p.lineTo(q)
    p.closePath()


def E(p, dx=0):
    arms = [(65, 0), (745, 0), (745, 186), (298, 186), (298, 290), (725, 290), (725, 460), (298, 460), (298, 564), (745, 564), (745, 750), (65, 750)]
    poly(p, [(x + dx, y) for x, y in arms])


def I(p):
    poly(p, [(65, 0), (65 + STEM, 0), (65 + STEM, 750), (65, 750)])


def U(p):
    left, right, bottom = 60, 850, -17
    mid, inl, inr, inb, y = (left + right) / 2, left + STEM, right - STEM, bottom + STEM - 8, 330
    p.moveTo((left, 750))
    p.lineTo((inl, 750))
    p.lineTo((inl, y))
    p.qCurveTo((inl, inb), (mid, inb))
    p.qCurveTo((inr, inb), (inr, y))
    p.lineTo((inr, 750))
    p.lineTo((right, 750))
    p.lineTo((right, y))
    p.qCurveTo((right, bottom + 150), (right - 130, bottom), (mid, bottom))
    p.qCurveTo((left + 130, bottom), (left, bottom + 150), (left, y))
    p.closePath()


def OE(p):
    outline('О').replay(p)
    E(p, 560)


def mark(*pts):
    return lambda p, c: poly(p, [(c + x, y) for x, y in pts])


def dots(p, c):
    pen = outline('Ё')
    starts = [i for i, (op, _) in enumerate(pen.value) if op == 'moveTo']
    pen.value = pen.value[starts[-2]:]
    pen.replay(TransformPen(p, (1, 0, 0, 1, c - 404, 0)))


def close_dots(p, c):
    for x in (-95, 95):
        mark((x - 58, 830), (x + 58, 830), (x + 58, 965), (x - 58, 965))(p, c)


acute = mark((-95, 815), (40, 815), (165, 985), (-10, 985))
grave = mark((95, 815), (-40, 815), (-165, 985), (10, 985))
hat = mark((-215, 815), (-65, 815), (0, 890), (65, 815), (215, 815), (75, 985), (-75, 985))
small_hat = mark((-165, 815), (-65, 815), (0, 880), (65, 815), (165, 815), (60, 985), (-60, 985))
cedilla = mark((-50, 20), (75, 20), (50, -50), (115, -95), (60, -205), (-120, -205), (-120, -120), (-20, -120), (-75, -60))

A, O, C = borrow('А'), borrow('О'), borrow('С')
# letter: (base, width, where the accent's middle is, accent)
LETTERS = {
    'É': (E, 790, 410, acute), 'È': (E, 790, 390, grave), 'Ê': (E, 790, 400, hat), 'Ë': (E, 790, 400, dots),
    'À': (A, 977, 475, grave), 'Â': (A, 977, 489, hat), 'Ç': (C, 942, 485, cedilla), 'Ô': (O, 970, 485, hat),
    'Î': (I, 363, 181, small_hat), 'Ï': (I, 363, 181, close_dots),
    'Ù': (U, 910, 445, grave), 'Û': (U, 910, 455, hat), 'Ü': (U, 910, 455, dots), 'Œ': (OE, 1350, 0, None),
}

made = {}
for ch, (base, width, middle, accent) in LETTERS.items():
    pen = TTGlyphPen(None)
    base(pen)
    if accent:
        accent(pen, middle)
    made[ch] = (pen.glyph(), width)

for table in ('GPOS', 'GSUB', 'GDEF', 'STAT', 'prep', 'gasp'):
    if table in font:
        del font[table]
glyf, hmtx = font['glyf'], font['hmtx']
order, codes = ['.notdef'], {}
glyf.glyphs, hmtx.metrics = {'.notdef': glyf['.notdef']}, {'.notdef': hmtx['.notdef']}
for ch, (glyph, width) in made.items():
    name = f'uni{ord(ch):04X}'
    glyph.recalcBounds(glyf)
    glyf.glyphs[name], hmtx.metrics[name] = glyph, (width, glyph.xMin)
    order.append(name)
    # Small letters show as capitals, like Night Machine's
    codes[ord(ch)] = codes[ord(ch.lower())] = name
font.setGlyphOrder(order)
glyf.glyphOrder = order
for table in font['cmap'].tables:
    table.cmap = dict(codes)
font['post'].formatType = 3.0
font.flavor = 'woff2'
font.save('public/fonts/unbounded-display-french.woff2')
