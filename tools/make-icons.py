from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "assets" / "icons"
FOREST = "#15382e"
GOLD = "#dfb873"


def make_icon(size, maskable=False):
    image = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    inset = 0 if maskable else round(size * 0.035)
    radius = round(size * (0.24 if maskable else 0.22))
    draw.rounded_rectangle(
        (inset, inset, size - inset, size - inset),
        radius=radius,
        fill=FOREST,
    )
    font_path = Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")
    font = ImageFont.truetype(str(font_path), round(size * 0.64))
    box = draw.textbbox((0, 0), "S", font=font, stroke_width=0)
    x = (size - (box[2] - box[0])) / 2 - box[0]
    y = (size - (box[3] - box[1])) / 2 - box[1] - size * 0.015
    draw.text((x, y), "S", fill=GOLD, font=font)
    return image


OUT.mkdir(parents=True, exist_ok=True)
make_icon(192).save(OUT / "icon-192.png", optimize=True)
make_icon(512).save(OUT / "icon-512.png", optimize=True)
make_icon(512, maskable=True).save(OUT / "maskable-512.png", optimize=True)
make_icon(180).save(OUT / "apple-touch-icon.png", optimize=True)
