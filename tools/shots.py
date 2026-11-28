"""Cards and the share image from tools/shots.mjs's pictures: img/<slug>.webp (3:4, 600 px wide) and img/share.png
(1200×630, all of them side by side under the title). python3 tools/shots.py"""
from PIL import Image, ImageDraw, ImageFont
import os

ROOT = os.path.join(os.path.dirname(__file__), '..')
# where on the phone's screen the instrument is, as the top of a 3:4 window (share of the height)
TOP = {'jaw-harp': 0.16, 'hum-blade': 0.38, 'handpan': 0.19, 'harmonium': 0.06, 'v34head': 0.0}
cards = {}
for slug, top in TOP.items():
    im = Image.open(f'{ROOT}/img/{slug}.png').convert('RGB')
    w, h = im.size
    ch = round(w * 4 / 3)
    y = min(round(top * h), h - ch)
    card = im.crop((0, y, w, y + ch)).resize((600, 800), Image.LANCZOS)
    card.save(f'{ROOT}/img/{slug}.webp', quality=82)
    cards[slug] = card
    print(f'img/{slug}.webp')

share = Image.new('RGB', (1200, 630), (13, 15, 20))
d = ImageDraw.Draw(share)
def font(size, bold=False):
    for f in (['DejaVuSans-Bold.ttf', 'DejaVuSans.ttf'] if bold else ['DejaVuSans.ttf']):
        for base in ('/usr/share/fonts/truetype/dejavu/',):
            if os.path.exists(base + f): return ImageFont.truetype(base + f, size)
    return ImageFont.load_default()
d.text((48, 40), 'Pocket instruments', font=font(58, True), fill=(240, 236, 228))
d.text((50, 112), 'Play with the whole phone: tilt it, swing it, pump it. In the browser.', font=font(26), fill=(170, 176, 190))
gap = 16; cw = (1200 - 96 - gap * (len(TOP) - 1)) // len(TOP); ch = min(380, cw * 4 // 3); x = 48
for slug in TOP:
    share.paste(cards[slug].resize((cw, ch), Image.LANCZOS), (x, 172)); x += cw + gap
d.text((50, 580), '123automate.it/pocket-instruments', font=font(24), fill=(120, 200, 230))
share.save(f'{ROOT}/img/share.png', optimize=True)
print('img/share.png')
