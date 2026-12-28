# Number plate and nose badge, drawn large and shrunk.
import os, sys
from PIL import Image, ImageDraw, ImageFont
sys.path[:0] = [os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
from paths import FONTS
DECAL = (512, 256); PLATE = (4, 4, 440, 104); BADGE = (4, 116, 116, 136)


def sheet(k=4):
    im = Image.new('RGB', (DECAL[0] * k, DECAL[1] * k), (28, 30, 34)); d = ImageDraw.Draw(im); bold = next(FONTS + f for f in os.listdir(FONTS) if 'bold' in f.lower()); font = lambda s: ImageFont.truetype(bold, s * k)
    x, y, w, h = [v * k for v in PLATE]; d.rectangle((x - 8, y - 8, x + w + 8, y + h + 8), fill=(20, 21, 24)); d.rounded_rectangle((x + 2 * k, y + 2 * k, x + w - 2 * k, y + h - 2 * k), 9 * k, fill=(244, 245, 243)); d.rounded_rectangle((x + 6 * k, y + 6 * k, x + w - 6 * k, y + h - 6 * k), 7 * k, outline=(24, 25, 28), width=2 * k)
    d.text((x + w / 2, y + h / 2), '17A-196.50', fill=(20, 21, 24), font=font(68), anchor='mm')
    x, y, w, h = [v * k for v in BADGE]; cx = x + w / 2; shield = lambda i: [(x + i, y + i), (x + w - i, y + i), (x + w - i, y + h * .60), (cx + w * .22, y + h * .84 - i * .5), (cx, y + h - i * 1.2), (cx - w * .22, y + h * .84 - i * .5), (x + i, y + h * .60)]
    d.polygon(shield(0), fill=(196, 150, 62)); d.polygon(shield(5 * k), fill=(20, 22, 27)); d.polygon(shield(8 * k), outline=(214, 172, 88), width=k); d.text((cx, y + h * .37), 'NT', fill=(236, 199, 112), font=font(50), anchor='mm'); d.text((cx, y + h * .67), '1965', fill=(236, 199, 112), font=font(17), anchor='mm')
    return im.resize(DECAL, Image.LANCZOS)
