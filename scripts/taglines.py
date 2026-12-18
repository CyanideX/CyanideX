# Clattering can't ship with the site, so taglines go out as SVG outlines.
# Run by hand after changing a phrase: python scripts/taglines.py
import os
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.transformPen import TransformPen

PHRASES = {
    'addicted-to-modding': 'addicted to modding',
    'find-your-mod': 'find your mod',
    'status-check': 'status check',
    'built-to-stack': 'built to stack',
    'keep-it-preem': 'keep it preem',
    'hold-tight': 'hold tight, choom',
}

FONT = os.path.expandvars(r'%LOCALAPPDATA%\Microsoft\Windows\Fonts\Clattering.ttf')
OUT = os.path.join(os.path.dirname(__file__), '..', 'src', 'assets', 'taglines')

font = TTFont(FONT)
glyphs = font.getGlyphSet()
cmap = font.getBestCmap()
hmtx = font['hmtx']
kern = {}
if 'kern' in font:
    for table in font['kern'].kernTables:
        kern.update(table.kernTable)


def outline(text):
    pen, bounds = SVGPathPen(glyphs), BoundsPen(glyphs)
    x, prev = 0, None
    for ch in text:
        name = cmap.get(ord(ch))
        if name is None:
            continue
        if prev:
            x += kern.get((prev, name), 0)
        flip = (1, 0, 0, -1, x, 0)
        glyphs[name].draw(TransformPen(pen, flip))
        glyphs[name].draw(TransformPen(bounds, flip))
        x += hmtx[name][0]
        prev = name
    x0, y0, x1, y1 = bounds.bounds
    pad = 12
    box = f'{x0 - pad:.0f} {y0 - pad:.0f} {x1 - x0 + 2 * pad:.0f} {y1 - y0 + 2 * pad:.0f}'
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{box}"><path fill="currentColor" d="{pen.getCommands()}"/></svg>\n'


os.makedirs(OUT, exist_ok=True)
for key, text in PHRASES.items():
    with open(os.path.join(OUT, f'{key}.svg'), 'w', encoding='utf-8') as f:
        f.write(outline(text))
    print(key)
