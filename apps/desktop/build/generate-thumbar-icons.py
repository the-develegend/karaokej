#!/usr/bin/env python3
"""Render Windows taskbar thumbnail toolbar icons (16×16 white glyphs)."""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent / "thumbar"
SIZE = 16
FG = (255, 255, 255, 255)


def blank() -> Image.Image:
    return Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))


def save(name: str, img: Image.Image) -> None:
    ROOT.mkdir(parents=True, exist_ok=True)
    path = ROOT / name
    img.save(path, format="PNG")
    print(f"Wrote {path.relative_to(ROOT.parent)}")


def draw_prev() -> Image.Image:
    img = blank()
    draw = ImageDraw.Draw(img)
    # Vertical bar + left-pointing triangle
    draw.rectangle((2, 3, 4, 12), fill=FG)
    draw.polygon([(13, 3), (5, 7.5), (13, 12)], fill=FG)
    return img


def draw_next() -> Image.Image:
    img = blank()
    draw = ImageDraw.Draw(img)
    draw.rectangle((11, 3, 13, 12), fill=FG)
    draw.polygon([(2, 3), (10, 7.5), (2, 12)], fill=FG)
    return img


def draw_play() -> Image.Image:
    img = blank()
    draw = ImageDraw.Draw(img)
    draw.polygon([(4, 2), (13, 8), (4, 14)], fill=FG)
    return img


def draw_pause() -> Image.Image:
    img = blank()
    draw = ImageDraw.Draw(img)
    draw.rectangle((3, 2, 6, 14), fill=FG)
    draw.rectangle((9, 2, 12, 14), fill=FG)
    return img


def main() -> None:
    save("previous.png", draw_prev())
    save("play.png", draw_play())
    save("pause.png", draw_pause())
    save("next.png", draw_next())


if __name__ == "__main__":
    main()
