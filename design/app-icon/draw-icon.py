"""Draws the Project6581 icon as one design at three levels of detail.

Usage, from the repository folder (needs Pillow and rsvg-convert):
  python3 design/app-icon/draw-icon.py install      writes the icon files the apps ship
  python3 design/app-icon/draw-icon.py sheet DIR    writes a sheet of every size, for review

Edward's direction (2026-12-24): the SID chip with heavy 6581 block lettering, technical-diagram
detail, the orange audio-out pin, C64C beige with dark; it must work from 16 px to 1024 px on
Windows, Linux, macOS and the iPad.
"""
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

FULL = 1024
CASE = "#c9c0b0"      # --case, the C64C beige
PANEL = "#e9e1d3"     # --panel
INK = "#2a2622"       # --ink on beige
MUTED = "#5f574e"     # --ink-muted
ACCENT = "#e2571c"    # --accent
PINS_PER_SIDE = 14    # the 6581 is a 28-pin package
AUDIO_OUT_INDEX = 1   # pin 27: top row, second from the notch end

# Block digits on a 3-wide, 6-tall grid, drawn as square-capped strokes.
DIGITS = {
    "1": "M0.4,0 H1.9 V6", "2": "M0,0 H3 V3 H0 V6 H3", "4": "M0,0 V3 H3 M3,0 V6",
    "5": "M3,0 H0 V3 H3 V6 H0", "6": "M3,0 H0 V6 H3 V3 H0", "7": "M0,0 H3 V6",
    "8": "M0,0 H3 V6 H0 Z M0,3 H3",
}
DIGIT_W, DIGIT_H = 3, 6
# 3x5 pixel digits for the 24 px icon.
PIXEL_DIGITS = {"6": "111100111101111", "5": "111100111001111", "8": "111101111101111", "1": "010110010010111"}


def lettering(text, cx, cy, unit, colour, weight, gap=1.5):
    width = len(text) * DIGIT_W + (len(text) - 1) * gap
    glyphs = "".join(
        f'<path transform="translate({i * (DIGIT_W + gap) - width / 2},{-DIGIT_H / 2})" d="{DIGITS[c]}"/>'
        for i, c in enumerate(text))
    return (f'<g transform="translate({cx},{cy}) scale({unit})" fill="none" stroke="{colour}" '
            f'stroke-width="{weight}" stroke-linecap="square" stroke-linejoin="miter">{glyphs}</g>')


def chip_large(detail):
    """The chip in a 1024 box. detail=False: 48 to 128 px. detail=True: 256 px and up."""
    x, y, w, h = 92, 334, 840, 360
    pitch, pin_w, pin_h = w / PINS_PER_SIDE, 30, 74
    centre = lambda i: x + pitch * (i + 0.5)
    parts = []
    if detail:
        parts.append(f'<line x1="36" y1="{y + h / 2}" x2="{FULL - 36}" y2="{y + h / 2}" stroke="{MUTED}" '
                     f'stroke-width="8" stroke-dasharray="46 14 8 14"/>')
    for i in range(PINS_PER_SIDE):
        top_fill = ACCENT if i == AUDIO_OUT_INDEX else MUTED
        parts.append(f'<rect x="{centre(i) - pin_w / 2}" y="{y - pin_h}" width="{pin_w}" height="{pin_h}" fill="{top_fill}"/>')
        parts.append(f'<rect x="{centre(i) - pin_w / 2}" y="{y + h}" width="{pin_w}" height="{pin_h}" fill="{MUTED}"/>')
    # The audio output: a lead up from pin 27 to a terminal.
    ax, lead_top = centre(AUDIO_OUT_INDEX), 168
    parts.append(f'<path d="M{ax},{y - pin_h} V{lead_top} H{ax + 150}" fill="none" stroke="{ACCENT}" stroke-width="18"/>'
                 f'<circle cx="{ax + 150}" cy="{lead_top}" r="34" fill="{ACCENT}"/>')
    parts.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="14" fill="{INK}"/>')
    parts.append(f'<path d="M{x},{y + h / 2 - 42} a42,42 0 0 1 0,84 Z" fill="{CASE}"/>')
    parts.append(lettering("6581", x + w / 2 + 21, y + h / 2, 42, PANEL, 1.25))
    if detail:
        number = lambda text, cx, cy: lettering(text, cx, cy, 11, MUTED, 1.0)
        below = y + h + pin_h + 56
        parts += [number("1", centre(0), below), number("14", centre(13) - 8, below),
                  number("27", ax + 150 + 104, lead_top)]
        dim_y, tick, arrow = y + h + pin_h + 150, 24, 30
        parts.append(f'<g stroke="{MUTED}" stroke-width="10" fill="{MUTED}">'
                     f'<line x1="{x}" y1="{dim_y - tick}" x2="{x}" y2="{dim_y + tick}"/>'
                     f'<line x1="{x + w}" y1="{dim_y - tick}" x2="{x + w}" y2="{dim_y + tick}"/>'
                     f'<line x1="{x + arrow}" y1="{dim_y}" x2="{x + w - arrow}" y2="{dim_y}"/>'
                     f'<path stroke="none" d="M{x},{dim_y} l{arrow},-13 v26 Z M{x + w},{dim_y} l{-arrow},-13 v26 Z"/></g>')
    return "".join(parts)


PIXEL_BASE = {16: 16, 24: 24, 32: 32, 48: 24, 64: 32}


def chip_pixels(size):
    """Hand-placed pixels for a 16, 24 or 32 px box."""
    px = lambda x, y, w, h, fill: f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{fill}"/>'
    parts = []
    if size == 16:
        body = (1, 6, 14, 6)
        pins, pin_h, lead = [2 + 2 * i for i in range(7)], 2, 2
    elif size == 24:
        body = (1, 8, 22, 9)
        pins, pin_h, lead = [2 + 3 * i for i in range(7)], 2, 3
    else:
        body = (2, 11, 28, 12)
        pins, pin_h, lead = [3 + 3 * i for i in range(9)], 3, 4
    bx, by, bw, bh = body
    for index, x in enumerate(pins):
        pin_w = 1 if size < 32 else 2
        audio = index == 1
        parts.append(px(x, by - pin_h, pin_w, pin_h, ACCENT if audio else MUTED))
        parts.append(px(x, by + bh, pin_w, pin_h, MUTED))
        if audio:
            parts.append(px(x, by - pin_h - lead, pin_w, lead, ACCENT))
            parts.append(px(x, by - pin_h - lead - 1, pin_w + lead, max(1, pin_w), ACCENT))
    parts.append(px(bx, by, bw, bh, INK))
    parts.append(px(bx, by + bh // 2 - 1, 1, 2, CASE))
    if size == 24:
        for index, char in enumerate("6581"):
            for bit, on in enumerate(PIXEL_DIGITS[char]):
                if on == "1":
                    parts.append(px(bx + 4 + index * 4 + bit % 3, by + 2 + bit // 3, 1, 1, PANEL))
    elif size == 32:
        # One-pixel strokes on half-pixel centres: each digit is 4 px wide and 7 px tall.
        aligned = dict(DIGITS, **{"1": "M1,0 H2 V6"})
        glyphs = "".join(f'<path transform="translate({bx + 5.5 + i * 5},{by + 3.5})" d="{aligned[c]}"/>'
                         for i, c in enumerate("6581"))
        parts.append(f'<g fill="none" stroke="{PANEL}" stroke-width="1" stroke-linecap="square">{glyphs}</g>')
    return "".join(parts)


def icon_svg(size, shape):
    """shape 'ipad': full square (iPadOS masks the corners). 'mac': Apple's 824 px tile.
    'desktop' (Windows and Linux): a larger rounded tile."""
    pixels = size in PIXEL_BASE
    box = PIXEL_BASE[size] if pixels else FULL
    chip = f'<g shape-rendering="crispEdges">{chip_pixels(box)}</g>' if pixels else chip_large(detail=size >= 256)
    if shape == "ipad":
        ground = f'<rect width="{box}" height="{box}" fill="{CASE}"/>'
    elif pixels:
        ground = f'<rect width="{box}" height="{box}" rx="{box / 6}" fill="{CASE}"/>'
    else:
        inset = 100 if shape == 'mac' else 28
        ground = (f'<rect x="{inset}" y="{inset}" width="{FULL - 2 * inset}" height="{FULL - 2 * inset}" '
                  f'rx="{(FULL - 2 * inset) * 0.2237}" fill="{CASE}"/>')
        scale = (FULL - 2 * inset) / FULL
        chip = f'<g transform="translate({inset},{inset}) scale({scale})">{chip}</g>'
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {box} {box}" width="{size}" '
            f'height="{size}">{ground}{chip}</svg>')


def render(out, size, shape):
    svg_path = out / f"icon-{shape}-{size}.svg"
    png_path = svg_path.with_suffix(".png")
    svg_path.write_text(icon_svg(size, shape))
    subprocess.run(["rsvg-convert", "-w", str(size), "-h", str(size), str(svg_path), "-o", str(png_path)], check=True)
    return Image.open(png_path).convert("RGBA")


def masked(image, size):
    image = image.resize((size, size), Image.LANCZOS)
    mask = Image.new("L", (size * 4, size * 4), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, size * 4 - 1, size * 4 - 1), radius=int(size * 4 * 0.2237), fill=255)
    image.putalpha(mask.resize((size, size), Image.LANCZOS))
    return image


def sheet(out_dir):
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    ladder = [256, 128, 64, 48, 32, 24, 16]
    title, note = ImageFont.load_default(size=34), ImageFont.load_default(size=22)
    width, pad, big = 1240, 36, 420
    sheet = Image.new("RGB", (width, 2000), "#2b2d31")
    draw = ImageDraw.Draw(sheet)

    y = pad
    draw.text((pad, y), "Full detail (256 px and larger)", font=title, fill="#ffffff")
    y += 56
    ipad = masked(render(out, FULL, "ipad"), big)
    sheet.paste(ipad, (pad, y), ipad)
    big = 360
    for column, (shape, label) in enumerate((("mac", "Mac"), ("desktop", "Windows, Linux"))):
        image = render(out, FULL, shape).resize((big, big), Image.LANCZOS)
        sheet.paste(image, (pad + 420 + 30 + column * (big + 20), y + 30), image)
        draw.text((pad + 420 + 30 + column * (big + 20), y + 430), label, font=note, fill="#c8c8c8")
    big = 420
    draw.text((pad, y + big + 10), "iPad", font=note, fill="#c8c8c8")
    y += big + 70

    for label, ground, ink in (("Actual size, dark desktop", "#2b2d31", "#c8c8c8"),
                               ("Actual size, light desktop", "#eceae6", "#444444")):
        draw.rectangle((0, y, width, y + 350), fill=ground)
        draw.text((pad, y + 14), label, font=note, fill=ink)
        x = pad
        for size in ladder:
            image = render(out, size, "desktop")
            sheet.paste(image, (x, y + 60 + (256 - size)), image)
            draw.text((x, y + 60 + 256 + 6), str(size), font=note, fill=ink)
            x += size + 44
        y += 350

    draw.text((pad, y + 16), "The three smallest, enlarged 8 times", font=title, fill="#ffffff")
    x = pad
    for size in (32, 24, 16):
        image = render(out, size, "desktop").resize((size * 8, size * 8), Image.NEAREST)
        sheet.paste(image, (x, y + 76), image)
        draw.text((x, y + 76 + size * 8 + 6), f"{size} px", font=note, fill="#c8c8c8")
        x += size * 8 + 50
    sheet = sheet.crop((0, 0, width, y + 76 + 256 + 56))
    sheet.save(out / "project6581-icon-sizes.png")


REPO = Path(__file__).resolve().parents[2]
IPAD_ICON = REPO / "apps/ipad/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png"
DESKTOP_BUILD = REPO / "apps/desktop/build"
LINUX_SIZES = [16, 24, 32, 48, 64, 128, 256, 512, 1024]
WINDOWS_SIZES = [16, 24, 32, 48, 64, 128, 256]
# The .icns file has no 16 px slot of its own here: macOS scales the 32 px drawing down.
MAC_SIZES = [32, 64, 128, 256, 512, 1024]


def install():
    """Writes the iPad icon and the Linux, Windows and Mac icon files, each size drawn for itself."""
    with tempfile.TemporaryDirectory() as scratch_name:
        scratch = Path(scratch_name)
        # The App Store refuses an icon with transparency, so the iPad icon is saved without it.
        render(scratch, FULL, "ipad").convert("RGB").save(IPAD_ICON)
        linux = DESKTOP_BUILD / "icons"
        linux.mkdir(exist_ok=True)
        desktop = {size: render(scratch, size, "desktop") for size in LINUX_SIZES}
        for size, image in desktop.items():
            image.save(linux / f"{size}x{size}.png")
        desktop[FULL].save(DESKTOP_BUILD / "icon.png")
        largest = max(WINDOWS_SIZES)
        desktop[largest].save(DESKTOP_BUILD / "icon.ico", sizes=[(size, size) for size in WINDOWS_SIZES],
                              append_images=[desktop[size] for size in WINDOWS_SIZES if size != largest])
        mac = {size: render(scratch, size, "mac") for size in MAC_SIZES}
        mac[FULL].save(DESKTOP_BUILD / "icon.icns",
                       append_images=[mac[size] for size in MAC_SIZES if size != FULL])


if __name__ == "__main__":
    if sys.argv[1:] == ["install"]:
        install()
    elif len(sys.argv) == 3 and sys.argv[1] == "sheet":
        sheet(sys.argv[2])
    else:
        sys.exit(__doc__)
