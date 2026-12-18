"""Generate Symbol Search intro images for number_of_top_pairs = 2 and 4.

m2c2kit ships intro images that only show 3 top cards. This script keeps each
localized image's bottom half (caption + two answer cards) and redraws the top
half with N cards, laid out like the task itself (1 row for 2-3 cards, 2x2 for 4).
The answer cards at the bottom never change, so each variant keeps one correct
card on top; for N != 3 the distractor card (14 over 18) is a non-lure.

Usage (needs rsvg-convert on PATH):
    uv run --with pillow python scripts/gen_symbol_search_intro.py
"""

from __future__ import annotations

import io
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw

REPO = Path(__file__).resolve().parent.parent
VERSION = "0.8.33"
# The served copy (dist/) and the source copy are kept identical.
IMAGE_DIRS = [
    REPO / "dist/modules/@m2c2kit" / f"assessment-symbol-search@{VERSION}/assets/images",
    REPO / "modules/@m2c2kit" / f"assessment-symbol-search@{VERSION}/assets/images",
]
LOCALES = ["", ".de-DE", ".es-MX", ".fr-FR", ".it-IT", ".jp-JP"]
BASES = {"gameImage": False, "gameImageOutlinedCards": True}  # name -> red outline on the match
TOP_HEIGHT = 290  # blue area of the 510x680 source image
STRIP_END = 308  # below the original outline, above the caption text
RED = (255, 0, 0)

# Symbol numbers (ss-NN.svg) of each card; card 2 is the card the answer card matches.
CARD_1, CARD_2, CARD_3 = (8, 16), (13, 6), (14, 10)
CARD_4 = (12, 20)
# Cards shown per variant, and the index of the matching card among them.
VARIANTS: dict[int, tuple[list[tuple[int, int]], int]] = {
    2: ([CARD_1, CARD_2], 1),
    4: ([CARD_1, CARD_2, CARD_3, CARD_4], 1),
}
# SVG canvas width relative to card width; calibrated so symbols match the shipped 3-card image.
SYMBOL_CANVAS = 2.05
SCALE = 3  # supersampling for smooth card edges and symbols


def render_symbol(src_dir: Path, number: int, size: int) -> Image.Image:
    """Full SVG canvas rendered at ``size`` px square.

    Every symbol uses the same scale (not trimmed), so relative symbol sizes match the task.
    """
    png = subprocess.run(
        ["rsvg-convert", "-a", "-w", str(size), "-h", str(size), str(src_dir / f"ss-{number:02d}.svg")],
        check=True,
        capture_output=True,
    ).stdout
    return Image.open(io.BytesIO(png)).convert("RGBA")


def draw_card(src_dir: Path, symbols: tuple[int, int], w: int, h: int) -> Image.Image:
    """One white card with a black border and two stacked symbols (supersampled)."""
    card = Image.new("RGBA", (w * SCALE, h * SCALE), (0, 0, 0, 255))
    border = round(3 * SCALE * w / 122)
    ImageDraw.Draw(card).rectangle(
        [border, border, w * SCALE - border - 1, h * SCALE - border - 1], fill=(255, 255, 255, 255)
    )
    sym = round(w * SYMBOL_CANVAS * SCALE)
    for slot, number in enumerate(symbols):
        img = render_symbol(src_dir, number, sym)
        cy = (h * SCALE) * (0.27 if slot == 0 else 0.73)
        card.paste(img, (round((w * SCALE - sym) / 2), round(cy - sym / 2)), img)
    return card.resize((w, h), Image.LANCZOS)


def layout(count: int) -> list[tuple[int, int, int, int]]:
    """(x, y, w, h) per card inside the 510 x TOP_HEIGHT blue area."""
    if count == 4:
        w, h, gap_x, gap_y, top = 64, 124, 40, 12, 18
        x0 = (510 - (2 * w + gap_x)) // 2
        return [(x0 + c * (w + gap_x), top + r * (h + gap_y), w, h) for r in range(2) for c in range(2)]
    w, h, top = 122, 241, 39
    spacing = 190  # two cards (the 3-card image ships with the library)
    x0 = (510 - (w + spacing * (count - 1))) // 2
    return [(x0 + i * spacing, top, w, h) for i in range(count)]


def build(source: Path, plain: Path, count: int, outlined: bool, src_dir: Path) -> Image.Image:
    cards, match = VARIANTS[count]
    img = source.convert("RGBA")
    bg = img.getpixel((4, 4))
    ImageDraw.Draw(img).rectangle([0, 0, 509, TOP_HEIGHT - 1], fill=bg)
    # The original top-card outline hangs a few pixels below the blue area; restore that strip.
    img.paste(plain.convert("RGBA").crop((0, TOP_HEIGHT, 510, STRIP_END)), (0, TOP_HEIGHT))
    boxes = layout(count)
    for (x, y, w, h), symbols in zip(boxes, cards):
        img.paste(draw_card(src_dir, symbols, w, h), (x, y))
    if outlined:
        x, y, w, h = boxes[match]
        ImageDraw.Draw(img).rectangle([x - 9, y - 9, x + w + 8, y + h + 8], outline=RED, width=5)
    return img.convert("RGB")


def main() -> None:
    for out_dir in IMAGE_DIRS:
        for locale in LOCALES:
            for name, outlined in BASES.items():
                source = Image.open(out_dir / f"{name}{locale}.png")
                plain = Image.open(out_dir / f"gameImage{locale}.png")
                for count in VARIANTS:
                    build(source, plain, count, outlined, out_dir).save(out_dir / f"{name}Top{count}{locale}.png")
        print(f"wrote intro images to {out_dir}")


if __name__ == "__main__":
    main()
