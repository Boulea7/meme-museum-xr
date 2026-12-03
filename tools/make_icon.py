#!/usr/bin/env python3
"""VibeLab Starter icon pipeline.

From ONE 1024x1024 PNG source logo this script produces the complete icon set a
PICO Vibe Lab / PICO Spatial Compose project needs:

  1. store/icon-1024.jpg                         1024x1024 upload icon (JPG <= 4 MiB)
  2. app/src/main/res/mipmap-xxxhdpi/ic_spatial_launcher.png
                                                 flat full-bleed Android launcher icon
  3. app/src/main/res/drawable/icon_3d_layer_{0,1,2}.png
                                                 PXRC-Package-R1001 three color layers.
                                                 Canonical suffix convention (matches the
                                                 official PICO icon tool output, the proven
                                                 spatial-compose-kotlin template and
                                                 tools/spatial-lint SP-PXRC-R1001):
                                                   layer_0 = opaque inscribed-circle background
                                                   layer_1 = one brand-accent glass card
                                                   layer_2 = auto-fitted front mark
                                                 values/drawables_3d.xml lists the stack as
                                                 icon_3d_list = [layer_2, layer_1, layer_0].
  4. app/src/main/res/drawable/icon_3d_sdf_{0,1,2}.png
                                                 signed-distance depth masks, same suffix map
  5. app/src/main/res/values/drawables_3d.xml    icon_3d_list / icon_sdf_list arrays

The background layer (icon_3d_layer_0.png) is an opaque inscribed-circle disk with
transparent corners, satisfying the PXRC-Package-R1001 hard redline that every pixel
inside the 1024x1024 inscribed circle has alpha == 255 (the same geometry checked by
tools/spatial-lint SP-PXRC-R1001 and the starter checker).

The default composition is the simpler three-element layout proven by the
cloudbreath-xr icon fix (commit b49d7bd): the R1001 circle background is
unchanged, the old crisp orbit ring + near-white plate stack is gone, and a
single glass card in the brand accent is the only frame. The front mark is
auto-fitted to that card: its alpha >= 128 bounding box is scaled to at most
70% of the card width and 70% of the card height and centered, leaving at
least 15% padding on every side (the composition rule is >= 12%).

The source PNG is the artwork for the front layer; it is no longer used
verbatim. ``fit_mark_to_card()`` crops its alpha >= 128 bounding box, scales
it to the 70% card box and recentres it on the card before it is saved as
icon_3d_layer_2.png. ``--check`` re-measures the generated layer_2 against
CARD_BOX and FAILs when any side padding is below 8% (including a touched or
overflowing edge), WARNs for the 8%-12% band, and prints every measured number.
For the cleanest hand-made source use a 1024x1024 transparent PNG with the
mark already centered; the auto-fit also handles full-bleed or oversized art.

Requirements: Pillow. Install into a virtualenv (recommended on Homebrew/uv
Python, which is PEP 668 externally managed):
``python3 -m venv .venv && .venv/bin/pip install pillow`` then run with
``.venv/bin/python tools/make_icon.py``; or ``python3 -m pip install --user pillow``
on a Python that allows user installs. The SDF masks use a
pure-Python chamfer distance transform, so no numpy/scipy is required.

Examples:
  python3 tools/make_icon.py --init-source store/source/icon-source-1024.png
  python3 tools/make_icon.py --source store/source/my-logo-1024.png --accent '#2E5BFF'
  python3 tools/make_icon.py --check
"""

from __future__ import annotations

import argparse
import io
import math
import sys
from pathlib import Path

try:
    from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps
except ImportError:  # pragma: no cover - helpful message for creators
    sys.stderr.write(
        "ERROR: Pillow is required by tools/make_icon.py.\n"
        "Recommended (works on Homebrew/uv/PEP 668 Python):\n"
        "  python3 -m venv .venv && .venv/bin/pip install pillow\n"
        "  .venv/bin/python tools/make_icon.py\n"
        "Or with uv:  uv venv && uv pip install pillow && uv run python tools/make_icon.py\n"
        "On a non-externally-managed Python you may also use:  python3 -m pip install --user pillow\n"
    )
    raise SystemExit(2)

SIZE = 1024
CENTER = (SIZE - 1) / 2.0  # 511.5, matches the PXRC checker geometry
CIRCLE_R = SIZE / 2.0 - 0.5  # 511.5
ICON_JPG_MAX_BYTES = 4 * 1024 * 1024
ASSET_MAX_BYTES = 5 * 1024 * 1024

# Single brand-accent glass card built as icon_3d_layer_1 (the only frame; the
# old orbit ring + white plate were removed). Box is (x0, y0, x1, y1) on the
# 1024 canvas: 576 x 392, centred at (512, 512). This geometry is the contract
# shared by the generator, the auto-fit and `--check` margin measurement.
CARD_BOX: tuple[float, float, float, float] = (224, 316, 800, 708)
CARD_RADIUS = 100

# Front-mark fit / margin policy. The mark's alpha >= ALPHA_BBOX_THRESHOLD
# bounding box is scaled to at most MARK_FIT_FRACTION of each card dimension
# and centred -> >= (1 - 0.70) / 2 = 15% padding per side. The checker bands
# are the documented composition rule: >= MARGIN_OK_FRACTION (12%) PASS,
# [MARGIN_FAIL_FRACTION, MARGIN_OK_FRACTION) WARN, below MARGIN_FAIL_FRACTION
# (8%, including touching/overflowing edges) FAIL.
ALPHA_BBOX_THRESHOLD = 128
MARK_FIT_FRACTION = 0.70
MARGIN_FAIL_FRACTION = 0.08
MARGIN_WARN_FRACTION = 0.12


# --------------------------------------------------------------------------- #
# Small drawing helpers
# --------------------------------------------------------------------------- #

def hex_rgb(value: str) -> tuple[int, int, int]:
    value = value.strip().lstrip("#")
    if len(value) == 3:
        value = "".join(ch * 2 for ch in value)
    if len(value) != 6:
        raise argparse.ArgumentTypeError(f"bad color {value!r}; expected #RRGGBB")
    return tuple(int(value[i : i + 2], 16) for i in (0, 2, 4))  # type: ignore[return-value]


def lerp(a: int, b: int, t: float) -> int:
    return int(round(a + (b - a) * t))


def vertical_gradient_rgba(
    size: int, top: tuple[int, int, int, int], bottom: tuple[int, int, int, int]
) -> Image.Image:
    """A size x size vertical RGBA gradient built from a 1px column."""
    column = Image.new("RGBA", (1, size))
    px = column.load()
    for y in range(size):
        t = y / max(1, size - 1)
        px[0, y] = (
            lerp(top[0], bottom[0], t),
            lerp(top[1], bottom[1], t),
            lerp(top[2], bottom[2], t),
            lerp(top[3], bottom[3], t),
        )
    return column.resize((size, size), Image.Resampling.BILINEAR)


def circle_mask(size: int = SIZE, radius: float = CIRCLE_R) -> Image.Image:
    mask = Image.new("L", (size, size), 0)
    draw = ImageDraw.Draw(mask)
    draw.ellipse(
        (CENTER - radius, CENTER - radius, CENTER + radius, CENTER + radius),
        fill=255,
    )
    return mask


def radial_glow(
    size: int,
    center: tuple[float, float],
    radius: float,
    color: tuple[int, int, int],
    max_alpha: int,
) -> Image.Image:
    """Soft radial color glow (bright center -> transparent edge).

    Note: Pillow's ``Image.radial_gradient('L')`` is black at the center and white
    at the corners, so it must be inverted before use as an alpha mask.
    """
    grad = Image.radial_gradient("L").resize((size, size), Image.Resampling.BILINEAR)
    grad = ImageOps.invert(grad)  # 255 at center, ~0 at the square corners
    alpha = grad.point(lambda v: int(v * max_alpha / 255))
    glow = Image.new("RGBA", (size, size), color + (0,))
    glow.putalpha(alpha)
    return glow


def rounded_rect_mask(box: tuple[float, float, float, float], radius: int) -> Image.Image:
    mask = Image.new("L", (SIZE, SIZE), 0)
    ImageDraw.Draw(mask).rounded_rectangle(box, radius=radius, fill=255)
    return mask


def vertical_gradient_stops(
    width: int, height: int, stops: list[tuple[float, tuple[int, int, int, int]]]
) -> Image.Image:
    """Vertical RGBA gradient through ordered ``(position 0..1, RGBA)`` stops."""
    column = Image.new("RGBA", (1, height))
    px = column.load()
    for y in range(height):
        t = y / max(1, height - 1)
        for i in range(len(stops) - 1):
            p0, c0 = stops[i]
            p1, c1 = stops[i + 1]
            if p0 <= t <= p1:
                u = 0.0 if p1 == p0 else (t - p0) / (p1 - p0)
                u = max(0.0, min(1.0, u))
                px[0, y] = (
                    lerp(c0[0], c1[0], u),
                    lerp(c0[1], c1[1], u),
                    lerp(c0[2], c1[2], u),
                    lerp(c0[3], c1[3], u),
                )
                break
    return column.resize((width, height), Image.Resampling.BILINEAR)


def radial_light_at(
    center: tuple[float, float],
    radius: float,
    color: tuple[int, int, int],
    max_alpha: int,
) -> Image.Image:
    """Soft radial light blob centred at ``center`` with the given radius."""
    diameter = max(2, int(round(radius * 2)))
    grad = ImageOps.invert(
        Image.radial_gradient("L").resize((diameter, diameter), Image.Resampling.BILINEAR)
    )
    alpha = grad.point(lambda v: int(v * max_alpha / 255))
    blob = Image.new("RGBA", (diameter, diameter), color + (0,))
    blob.putalpha(alpha)
    layer = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    layer.alpha_composite(
        blob, (int(round(center[0] - radius)), int(round(center[1] - radius)))
    )
    return layer


# --------------------------------------------------------------------------- #
# Default Hello Space source mark (a smooth four-point sparkle)
# --------------------------------------------------------------------------- #

def draw_default_source(path: Path, accent: tuple[int, int, int]) -> None:
    """Write the built-in Hello Space front mark: a luminous white four-point
    sparkle.

    The default composition places this mark on the brand-accent glass card
    (``build_card_layer``); the mark is therefore rendered in white/glass with a
    soft white halo instead of the old accent-blue gradient, which lost
    contrast on the blue card and disappeared at 96 px. The solid silhouette's
    alpha >= 128 bounding box stays ~352 px square, so the pipeline auto-fits
    it to 274 px inside the 576x392 card (15.1% minimum padding).
    """
    ss = 4  # supersample for smooth curves
    s = SIZE * ss
    cx = cy = s / 2
    outer = int(176 * ss)  # sparkle tip radius in final px (~176 -> ~352 px wide)
    inner = int(52 * ss)  # tight concave waist
    points = 200

    star_mask = Image.new("L", (s, s), 0)
    draw = ImageDraw.Draw(star_mask)
    polygon = []
    for i in range(points):
        theta = 2 * math.pi * i / points
        # Four tips on the axes with tight concave waists on the diagonals.
        wave = abs(math.cos(2 * theta)) ** 2.6
        r = inner + (outer - inner) * wave
        polygon.append((cx + r * math.cos(theta), cy - r * math.sin(theta)))
    draw.polygon(polygon, fill=255)

    # Luminous white halo behind the mark. Its peak alpha stays below 128 so
    # the margin measurement (alpha >= 128 bbox) tracks the solid silhouette.
    halo_mask = star_mask.filter(ImageFilter.GaussianBlur(26 * ss)).point(
        lambda v: int(v * 0.42)
    )
    halo_layer = Image.new("RGBA", (s, s), (255, 255, 255, 0))
    halo_layer.putalpha(halo_mask)

    # White glass body: pure white top -> cool cloud-white bottom.
    body_grad = vertical_gradient_rgba(s, (255, 255, 255, 255), (223, 233, 255, 255))
    body = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    body.paste(body_grad, (0, 0), star_mask)

    # Faint brand-tinted shade pooling at the base for volume on the accent card.
    shade_rgb = (
        min(255, accent[0] + 74),
        min(255, accent[1] + 59),
        min(255, accent[2]),
    )
    shade_grad = vertical_gradient_rgba(s, (255, 255, 255, 0), shade_rgb + (60,))
    shade_layer = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    shade_layer.paste(shade_grad, (0, 0), star_mask)
    body = Image.alpha_composite(body, shade_layer)

    # Bright soft core: the sparkle's luminous heart.
    core_mask = Image.new("L", (s, s), 0)
    core_r = int(52 * ss)
    ImageDraw.Draw(core_mask).ellipse(
        (cx - core_r, cy - core_r, cx + core_r, cy + core_r), fill=255
    )
    core_mask = core_mask.filter(ImageFilter.GaussianBlur(10 * ss))
    core = Image.new("RGBA", (s, s), (255, 255, 255, 0))
    core.putalpha(core_mask.point(lambda v: int(v * 0.9)))
    body = Image.alpha_composite(body, core)

    mark = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    mark = Image.alpha_composite(mark, halo_layer)
    mark = Image.alpha_composite(mark, body)
    mark = mark.resize((SIZE, SIZE), Image.Resampling.LANCZOS)
    path.parent.mkdir(parents=True, exist_ok=True)
    mark.save(path, format="PNG", optimize=True)
    print(f"[init-source] wrote default Hello Space mark -> {path}")


# --------------------------------------------------------------------------- #
# Layer construction
# --------------------------------------------------------------------------- #

def build_background_layer(accent: tuple[int, int, int]) -> Image.Image:
    """icon_3d_layer_0: opaque inscribed-circle liquid-glass disk (R1001 bg)."""
    layer = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    grad = vertical_gradient_rgba(
        SIZE, (255, 255, 255, 255), (224, 235, 255, 255)
    )
    layer.paste(grad, (0, 0), circle_mask())

    # Cool blue ambient glows (centered, soft; the final circle mask clips them).
    glow1 = radial_glow(SIZE, (CENTER, CENTER), CIRCLE_R, accent, 64)
    glow2 = radial_glow(SIZE, (CENTER, CENTER), CIRCLE_R, (120, 170, 255), 52)
    layer = Image.alpha_composite(layer, glow1)
    layer = Image.alpha_composite(layer, glow2)

    # Guarantee: every pixel inside the inscribed circle is alpha == 255 and the
    # corners outside the disk stay transparent.
    layer.putalpha(ImageChops.multiply(layer.getchannel("A"), circle_mask()))
    return layer


def build_card_layer(accent: tuple[int, int, int]) -> Image.Image:
    """icon_3d_layer_1: the single brand-accent glass card (the only frame).

    The earlier design stacked a crisp orbit ring *and* a near-white rounded
    plate on top of the opaque circle background (three nested frames), and the
    front mark often overflowed the plate. The ring is gone; this one glass
    card is the sole container. Its geometry is CARD_BOX (576x392 at
    (224,316)-(800,708)); the front mark is auto-fitted to <= 70% of that box
    with >= 15% padding per side.
    """
    layer = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))

    x0, y0, x1, y1 = CARD_BOX
    card_radius = CARD_RADIUS
    card_mask = rounded_rect_mask(CARD_BOX, card_radius)

    # Soft deep-blue drop shadow (blurred alpha mask; never a solid outline).
    shadow_mask = Image.new("L", (SIZE, SIZE), 0)
    ImageDraw.Draw(shadow_mask).rounded_rectangle(
        (x0, y0 + 26, x1, y1 + 26),
        radius=card_radius,
        fill=115,
    )
    shadow = Image.new("RGBA", (SIZE, SIZE), (30, 40, 110, 0))
    shadow.putalpha(shadow_mask.filter(ImageFilter.GaussianBlur(28)))
    layer = Image.alpha_composite(layer, shadow)

    # Brand-accent glass fill mapped across the card's vertical span: light
    # glass top -> exact accent at the card middle -> deep brand bottom. The
    # gradient is full-canvas with stops at the card-box fractions so it pastes
    # with the full-size card mask.
    card = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    t_top = y0 / (SIZE - 1)
    t_mid = (y0 + y1) / 2.0 / (SIZE - 1)
    t_bot = y1 / (SIZE - 1)
    card_fill = vertical_gradient_stops(
        SIZE,
        SIZE,
        [
            (
                t_top,
                (
                    lerp(accent[0], 255, 0.22),
                    lerp(accent[1], 255, 0.20),
                    min(255, accent[2] + 10),
                    255,
                ),
            ),
            (t_mid, (accent[0], accent[1], accent[2], 255)),
            (
                t_bot,
                (
                    max(0, accent[0] - 20),
                    max(0, accent[1] - 23),
                    max(0, accent[2] - 36),
                    255,
                ),
            ),
        ],
    )
    card.paste(card_fill, (0, 0), card_mask)

    # Soft upper-left light, clipped to the card.
    top_light = radial_light_at((x0 + 150, y0 + 20), 430, (255, 255, 255), 30)
    top_light.putalpha(ImageChops.multiply(top_light.getchannel("A"), card_mask))
    card = Image.alpha_composite(card, top_light)

    # Top sheen clipped to the card.
    sheen = vertical_gradient_rgba(
        SIZE, (255, 255, 255, 104), (255, 255, 255, 0)
    )
    sheen_layer = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    sheen_layer.paste(sheen, (0, 0), card_mask)
    card = Image.alpha_composite(card, sheen_layer)

    # Light glass rims only (white / pale-blue low-alpha strokes; no dark line).
    cd = ImageDraw.Draw(card)
    cd.rounded_rectangle(CARD_BOX, radius=card_radius, outline=(255, 255, 255, 215), width=4)
    cd.rounded_rectangle(
        (x0 + 8, y0 + 8, x1 - 8, y1 - 8),
        radius=card_radius - 7,
        outline=(201, 216, 255, 120),
        width=2,
    )

    layer = Image.alpha_composite(layer, card)
    return layer


def load_source_layer(source: Path) -> Image.Image:
    if not source.exists():
        raise SystemExit(
            f"ERROR: source icon not found: {source}\n"
            "Create the default mark with: python3 tools/make_icon.py --init-source\n"
            "or pass your own 1024x1024 PNG with --source."
        )
    image = Image.open(source).convert("RGBA")
    if image.size != (SIZE, SIZE):
        print(f"[warn] source is {image.size}; resizing to {SIZE}x{SIZE}")
        image = image.resize((SIZE, SIZE), Image.Resampling.LANCZOS)
    return image


# --------------------------------------------------------------------------- #
# Front-mark auto-fit and card-margin measurement
# --------------------------------------------------------------------------- #

# A bounding box is (left, upper, right, lower); right/lower are exclusive,
# matching Pillow's ``Image.getbbox()`` convention.
BBox = tuple[int, int, int, int]
CardBox = tuple[float, float, float, float]


def alpha_bbox(image: Image.Image, threshold: int = ALPHA_BBOX_THRESHOLD) -> BBox | None:
    """Bounding box of pixels with alpha >= ``threshold``.

    Glow/halo layers are deliberately excluded: the composition rule measures
    the solid mark silhouette (the same alpha >= 128 convention used by the
    R1001 SDF masks). Returns ``None`` for an empty image.
    """
    alpha = image.getchannel("A")
    mask = alpha.point(lambda value: 255 if value >= threshold else 0)
    return mask.getbbox()


def side_margins(mark_bbox: BBox, card_box: CardBox = CARD_BOX) -> dict[str, float]:
    """Per-side padding of the mark bbox inside the card box.

    Returns both pixel gaps (``*_px``) and fractions of the matching card
    dimension (``left``/``right`` over card width, ``top``/``bottom`` over
    card height). Negative values mean the mark overflows the card.
    """
    x0, y0, x1, y1 = card_box
    mx0, my0, mx1, my1 = mark_bbox
    card_w = x1 - x0
    card_h = y1 - y0
    left_px = mx0 - x0
    right_px = x1 - mx1
    top_px = my0 - y0
    bottom_px = y1 - my1
    return {
        "left_px": left_px,
        "right_px": right_px,
        "top_px": top_px,
        "bottom_px": bottom_px,
        "left": left_px / card_w,
        "right": right_px / card_w,
        "top": top_px / card_h,
        "bottom": bottom_px / card_h,
    }


def min_margin_fraction(margins: dict[str, float]) -> float:
    return min(margins["left"], margins["right"], margins["top"], margins["bottom"])


def margin_status(
    margins: dict[str, float],
    fail_at: float = MARGIN_FAIL_FRACTION,
    warn_at: float = MARGIN_WARN_FRACTION,
) -> str:
    """Classify card padding: ``FAIL`` below 8% on any side, ``WARN`` in the
    8%-12% band, ``PASS`` at >= 12% on every side."""
    worst = min_margin_fraction(margins)
    if worst < fail_at:
        return "FAIL"
    if worst < warn_at:
        return "WARN"
    return "PASS"


def compute_fit_plan(
    mark_bbox: BBox,
    card_box: CardBox = CARD_BOX,
    max_fraction: float = MARK_FIT_FRACTION,
) -> dict[str, object]:
    """Pure geometry for fitting a mark bbox into the card.

    The mark is scaled uniformly so its width and height are each at most
    ``max_fraction`` of the card dimension, then centred on the card centre.
    Returns the scale, rounded target size and the placed (exclusive-edge)
    box on the 1024 canvas plus the resulting margins.
    """
    x0, y0, x1, y1 = card_box
    mx0, my0, mx1, my1 = mark_bbox
    mark_w = max(1, mx1 - mx0)
    mark_h = max(1, my1 - my0)
    card_w = x1 - x0
    card_h = y1 - y0

    scale = min(card_w * max_fraction / mark_w, card_h * max_fraction / mark_h)
    target_w = max(1, int(round(mark_w * scale)))
    target_h = max(1, int(round(mark_h * scale)))

    card_cx = (x0 + x1) / 2.0
    card_cy = (y0 + y1) / 2.0
    placed_x0 = int(round(card_cx - target_w / 2.0))
    placed_y0 = int(round(card_cy - target_h / 2.0))
    placed_box: BBox = (
        placed_x0,
        placed_y0,
        placed_x0 + target_w,
        placed_y0 + target_h,
    )
    margins = side_margins(placed_box, card_box)
    return {
        "source_bbox": mark_bbox,
        "scale": scale,
        "target_size": (target_w, target_h),
        "placed_box": placed_box,
        "margins": margins,
        "status": margin_status(margins),
    }


def fit_mark_to_card(
    source_layer: Image.Image,
    card_box: CardBox = CARD_BOX,
    max_fraction: float = MARK_FIT_FRACTION,
) -> tuple[Image.Image, dict[str, object]]:
    """Crop the source mark to its alpha>=128 bbox, scale it to the 70% card
    box and centre it on the card. Returns the new 1024x1024 RGBA front layer
    and the :func:`compute_fit_plan` metrics."""
    bbox = alpha_bbox(source_layer)
    if bbox is None:
        raise ValueError("source mark has no pixels with alpha >= 128")
    plan = compute_fit_plan(bbox, card_box, max_fraction)
    target_w, target_h = plan["target_size"]  # type: ignore[misc]
    placed_box = plan["placed_box"]  # type: ignore[misc]

    mark = source_layer.crop(bbox)
    mark = mark.resize((target_w, target_h), Image.Resampling.LANCZOS)
    fitted = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    fitted.alpha_composite(mark, (placed_box[0], placed_box[1]))
    return fitted, plan


def format_margin_report(
    mark_bbox: BBox,
    margins: dict[str, float],
    status: str,
    card_box: CardBox = CARD_BOX,
) -> list[str]:
    """Human-readable measured numbers for ``--check`` and pipeline output."""
    x0, y0, x1, y1 = card_box
    lines = [
        f"card box: x {x0:g}..{x1:g} (width {x1 - x0:g}), "
        f"y {y0:g}..{y1:g} (height {y1 - y0:g})",
        f"mark alpha>={ALPHA_BBOX_THRESHOLD} bbox: "
        f"x {mark_bbox[0]}..{mark_bbox[2]} (width {mark_bbox[2] - mark_bbox[0]}), "
        f"y {mark_bbox[1]}..{mark_bbox[3]} (height {mark_bbox[3] - mark_bbox[1]})",
        "side padding: "
        f"left {margins['left_px']:.1f}px ({margins['left'] * 100:.1f}%), "
        f"right {margins['right_px']:.1f}px ({margins['right'] * 100:.1f}%), "
        f"top {margins['top_px']:.1f}px ({margins['top'] * 100:.1f}%), "
        f"bottom {margins['bottom_px']:.1f}px ({margins['bottom'] * 100:.1f}%)",
        f"minimum side padding: {min_margin_fraction(margins) * 100:.1f}% "
        f"(PASS >= {MARGIN_WARN_FRACTION * 100:.0f}%, "
        f"WARN {MARGIN_FAIL_FRACTION * 100:.0f}-{MARGIN_WARN_FRACTION * 100:.0f}%, "
        f"FAIL < {MARGIN_FAIL_FRACTION * 100:.0f}%) -> {status}",
    ]
    return lines


# --------------------------------------------------------------------------- #
# Signed-distance depth masks (chamfer EDT, pure Python)
# --------------------------------------------------------------------------- #

def _chamfer_distance_to_targets(target: list[bool], width: int, height: int) -> list[float]:
    """Approximate distance from every pixel to the nearest target (targets = 0)."""
    inf = 1e9
    d = [0.0 if target[i] else inf for i in range(width * height)]
    w1 = 1.0
    w2 = math.sqrt(2.0)

    # Forward pass: top-left -> bottom-right.
    for y in range(height):
        row = y * width
        for x in range(width):
            i = row + x
            best = d[i]
            if y > 0:
                up = i - width
                v = d[up] + w1
                if v < best:
                    best = v
                if x > 0:
                    v = d[up - 1] + w2
                    if v < best:
                        best = v
                if x + 1 < width:
                    v = d[up + 1] + w2
                    if v < best:
                        best = v
            if x > 0:
                v = d[i - 1] + w1
                if v < best:
                    best = v
            d[i] = best

    # Backward pass: bottom-right -> top-left.
    for y in range(height - 1, -1, -1):
        row = y * width
        for x in range(width - 1, -1, -1):
            i = row + x
            best = d[i]
            if y + 1 < height:
                down = i + width
                v = d[down] + w1
                if v < best:
                    best = v
                if x > 0:
                    v = d[down - 1] + w2
                    if v < best:
                        best = v
                if x + 1 < width:
                    v = d[down + 1] + w2
                    if v < best:
                        best = v
            if x + 1 < width:
                v = d[i + 1] + w1
                if v < best:
                    best = v
            d[i] = best
    return d


def sdf_mask(layer: Image.Image) -> Image.Image:
    """Grayscale signed-distance mask: contour ~128, interior brighter."""
    alpha = layer.getchannel("A")
    inside = [b >= 128 for b in alpha.tobytes()]
    total = SIZE * SIZE
    # Distance from inside pixels to the nearest outside pixel, and vice versa.
    outside_targets = [not flag for flag in inside]
    inside_targets = inside
    d_to_outside = _chamfer_distance_to_targets(outside_targets, SIZE, SIZE)
    d_to_inside = _chamfer_distance_to_targets(inside_targets, SIZE, SIZE)

    values = bytearray(total)
    for i in range(total):
        signed = d_to_outside[i] - d_to_inside[i]
        values[i] = max(0, min(255, int(round(128 + signed * 4))))
    return Image.frombytes("L", (SIZE, SIZE), bytes(values))


# --------------------------------------------------------------------------- #
# Spec verification
# --------------------------------------------------------------------------- #

def verify_background_opacity(path: Path) -> tuple[bool, int]:
    image = Image.open(path).convert("RGBA")
    if image.size != (SIZE, SIZE):
        print(f"[FAIL] {path.name}: size {image.size} != 1024x1024")
        return False, -1
    alpha = image.getchannel("A")
    px = alpha.load()
    violations = 0
    r_sq = CIRCLE_R * CIRCLE_R
    for y in range(SIZE):
        dy = y - CENTER
        dy_sq = dy * dy
        for x in range(SIZE):
            dx = x - CENTER
            if dx * dx + dy_sq <= r_sq and px[x, y] != 255:
                violations += 1
    if violations:
        print(f"[FAIL] {path.name}: {violations} non-opaque pixel(s) inside inscribed circle")
        return False, violations
    print(f"[ok]   {path.name}: 1024x1024, inscribed circle alpha == 255 everywhere")
    return True, 0


def write_jpg_with_limit(image: Image.Image, path: Path, max_bytes: int) -> int:
    rgb = image.convert("RGB")
    quality = 92
    while quality >= 55:
        buf = io.BytesIO()
        rgb.save(buf, format="JPEG", quality=quality, optimize=True, progressive=False)
        data = buf.getvalue()
        if len(data) <= max_bytes or quality == 55:
            path.write_bytes(data)
            return len(data)
        quality -= 6
    raise RuntimeError("failed to compress JPG within size limit")


def write_drawables_xml(res_values: Path) -> None:
    res_values.mkdir(parents=True, exist_ok=True)
    xml = (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        "<resources>\n"
        '    <array name="icon_3d_list">\n'
        '        <item>@drawable/icon_3d_layer_2</item>\n'
        '        <item>@drawable/icon_3d_layer_1</item>\n'
        '        <item>@drawable/icon_3d_layer_0</item>\n'
        "    </array>\n"
        '    <array name="icon_sdf_list">\n'
        '        <item>@drawable/icon_3d_sdf_2</item>\n'
        '        <item>@drawable/icon_3d_sdf_1</item>\n'
        '        <item>@drawable/icon_3d_sdf_0</item>\n'
        "    </array>\n"
        "</resources>\n"
    )
    (res_values / "drawables_3d.xml").write_text(xml, encoding="utf-8")
    print("[ok]   wrote app/src/main/res/values/drawables_3d.xml")


# --------------------------------------------------------------------------- #
# Main pipeline
# --------------------------------------------------------------------------- #

def run_pipeline(root: Path, source_path: Path, accent: tuple[int, int, int]) -> int:
    store = root / "store"
    drawable = root / "app/src/main/res/drawable"
    mipmap = root / "app/src/main/res/mipmap-xxxhdpi"
    values = root / "app/src/main/res/values"
    for directory in (store, drawable, mipmap, values, source_path.parent):
        directory.mkdir(parents=True, exist_ok=True)

    print(f"[..] source: {source_path}")
    source_layer = load_source_layer(source_path)
    try:
        source_layer, fit_plan = fit_mark_to_card(source_layer)
    except ValueError as exc:
        print(f"[FAIL] {exc}")
        return 1
    fb = fit_plan["source_bbox"]  # type: ignore[assignment]
    fp = fit_plan["placed_box"]  # type: ignore[assignment]
    fm = fit_plan["margins"]  # type: ignore[assignment]
    print(
        f"[..] auto-fit mark: source bbox {fb[2] - fb[0]}x{fb[3] - fb[1]}px "
        f"-> scale {fit_plan['scale']:.3f}, placed bbox {fp} "  # type: ignore[operator]
        f"({fit_plan['target_size'][0]}x{fit_plan['target_size'][1]}px)"  # type: ignore[index]
    )
    for line in format_margin_report(fp, fm, fit_plan["status"]):  # type: ignore[arg-type]
        print(f"[fit]  {line}")
    background = build_background_layer(accent)
    card = build_card_layer(accent)

    # Canonical suffix convention: _0 = opaque background (R1001 redline layer),
    # _1 = single brand glass card, _2 = auto-fitted front mark.
    layers = {
        "icon_3d_layer_0": background,
        "icon_3d_layer_1": card,
        "icon_3d_layer_2": source_layer,
    }
    for name, layer in layers.items():
        out = drawable / f"{name}.png"
        layer.save(out, format="PNG", optimize=True)
        print(f"[ok]   {out.relative_to(root)} ({out.stat().st_size // 1024} KiB)")

    print("[..] computing SDF/depth masks (chamfer EDT, this can take a few seconds)...")
    for suffix, layer in enumerate((background, card, source_layer)):
        sdf = sdf_mask(layer)
        out = drawable / f"icon_3d_sdf_{suffix}.png"
        sdf.save(out, format="PNG", optimize=True)
        print(f"[ok]   {out.relative_to(root)} ({out.stat().st_size // 1024} KiB)")

    write_drawables_xml(values)

    # Flat full-bleed composite for the upload JPG and the Android launcher icon.
    flat_bg = vertical_gradient_rgba(
        SIZE, (255, 255, 255, 255), (214, 228, 255, 255)
    ).convert("RGBA")
    flat_bg = Image.alpha_composite(
        flat_bg, radial_glow(SIZE, (CENTER, CENTER), CIRCLE_R, accent, 56)
    )
    composite = flat_bg
    composite = Image.alpha_composite(composite, background)
    composite = Image.alpha_composite(composite, card)
    composite = Image.alpha_composite(composite, source_layer)

    launcher = mipmap / "ic_spatial_launcher.png"
    composite.save(launcher, format="PNG", optimize=True)
    print(f"[ok]   {launcher.relative_to(root)} ({launcher.stat().st_size // 1024} KiB)")

    jpg_path = store / "icon-1024.jpg"
    jpg_bytes = write_jpg_with_limit(composite, jpg_path, ICON_JPG_MAX_BYTES)
    print(f"[ok]   {jpg_path.relative_to(root)} 1024x1024 JPEG ({jpg_bytes // 1024} KiB, limit 4 MiB)")

    # Verification.
    print("[..] verifying PXRC-Package-R1001 contract...")
    ok_bg, _ = verify_background_opacity(drawable / "icon_3d_layer_0.png")
    jpg_im = Image.open(jpg_path)
    jpg_ok = jpg_im.size == (SIZE, SIZE) and jpg_path.stat().st_size <= ICON_JPG_MAX_BYTES
    print(f"[{'ok' if jpg_ok else 'FAIL'}]   icon-1024.jpg dimensions={jpg_im.size} bytes={jpg_path.stat().st_size}")
    for name in ("icon_3d_layer_0", "icon_3d_layer_1", "icon_3d_layer_2",
                 "icon_3d_sdf_0", "icon_3d_sdf_1", "icon_3d_sdf_2"):
        p = drawable / f"{name}.png"
        with Image.open(p) as im:
            if im.size != (SIZE, SIZE):
                print(f"[FAIL] {name}.png size {im.size}")
                ok_bg = False

    # Margin contract on the saved front layer (same measurement as --check).
    margin_ok = True
    with Image.open(drawable / "icon_3d_layer_2.png") as im:
        saved_bbox = alpha_bbox(im.convert("RGBA"))
    if saved_bbox is None:
        print("[FAIL] icon_3d_layer_2.png: no alpha >= 128 mark pixels")
        margin_ok = False
    else:
        saved_margins = side_margins(saved_bbox)
        saved_status = margin_status(saved_margins)
        for line in format_margin_report(saved_bbox, saved_margins, saved_status):
            print(f"[margin] {line}")
        if saved_status == "FAIL":
            margin_ok = False
            print("[FAIL] front mark violates the card margin contract "
                  "(any side padding < 8% or edge touched/overflowed)")
        elif saved_status == "WARN":
            print("[WARN] front mark margins are in the 8%-12% band; "
                  "the fit target is 70% of the card (>= 12% padding)")

    if not (ok_bg and jpg_ok and margin_ok):
        print("ERROR: icon pipeline verification failed.")
        return 1
    print("Icon pipeline complete.")
    return 0


def run_icon_check(root: Path) -> int:
    """``make_icon.py --check``: verify generated assets and the card margins.

    Exit code is 0 only when every hard check passes; margin WARNs are printed
    but do not fail the check (matching the template checker's WARN semantics).
    """
    drawable = root / "app/src/main/res/drawable"
    failures = 0
    warns = 0

    print("== make_icon --check ==")
    bg_path = drawable / "icon_3d_layer_0.png"
    if bg_path.exists():
        bg_ok, _ = verify_background_opacity(bg_path)
    else:
        print(f"[FAIL] {bg_path.relative_to(root)} not found; run tools/make_icon.py")
        bg_ok = False
    if not bg_ok:
        failures += 1

    jpg = root / "store" / "icon-1024.jpg"
    jpg_ok = False
    if jpg.exists():
        with Image.open(jpg) as im:
            jpg_size = im.size
        jpg_ok = jpg_size == (SIZE, SIZE) and jpg.stat().st_size <= ICON_JPG_MAX_BYTES
        print(
            f"[{'ok' if jpg_ok else 'FAIL'}]   store/icon-1024.jpg "
            f"dimensions={jpg_size} bytes={jpg.stat().st_size} (limit {ICON_JPG_MAX_BYTES})"
        )
    else:
        print("[FAIL]   store/icon-1024.jpg not found; run tools/make_icon.py")
    if not jpg_ok:
        failures += 1

    for name in ("icon_3d_layer_1.png", "icon_3d_layer_2.png"):
        p = drawable / name
        if not p.exists():
            print(f"[FAIL] {p.relative_to(root)} not found; run tools/make_icon.py")
            failures += 1
        else:
            with Image.open(p) as im:
                if im.size != (SIZE, SIZE):
                    print(f"[FAIL] {name} size {im.size} != {(SIZE, SIZE)}")
                    failures += 1

    layer2 = drawable / "icon_3d_layer_2.png"
    if layer2.exists():
        with Image.open(layer2) as im:
            mark = im.convert("RGBA")
        bbox = alpha_bbox(mark)
        if bbox is None:
            print(f"[FAIL] {layer2.name}: no pixels with alpha >= {ALPHA_BBOX_THRESHOLD}")
            failures += 1
        else:
            margins = side_margins(bbox, CARD_BOX)
            status = margin_status(margins)
            for line in format_margin_report(bbox, margins, status):
                print(f"[margin] {line}")
            if status == "FAIL":
                failures += 1
                print("[FAIL] front-mark/card margin contract violated: "
                      "some side padding is < 8% or the mark touches/overflows the card")
            elif status == "WARN":
                warns += 1
                print("[WARN] front-mark margins sit in the 8%-12% band; "
                      "regenerate with the current make_icon.py for the >= 12% fit")
            else:
                print("[ok]   front mark keeps >= 12% padding on every side of the glass card")

    print(f"check summary: FAIL={failures} WARN={warns}")
    if failures:
        print("check: FAILED")
        return 1
    print("check: OK")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Generate the VibeLab/R1001 icon set from one 1024x1024 PNG.",
    )
    default_root = Path(__file__).resolve().parent.parent
    parser.add_argument("--root", type=Path, default=default_root, help="Repository root (default: parent of tools/)")
    parser.add_argument(
        "--source",
        type=Path,
        default=None,
        help="Source 1024x1024 PNG (default: store/source/icon-source-1024.png)",
    )
    parser.add_argument(
        "--init-source",
        type=Path,
        nargs="?",
        const=default_root / "store/source/icon-source-1024.png",
        default=None,
        help="Write the built-in Hello Space default mark to PATH (or the default source path) and exit.",
    )
    parser.add_argument("--accent", type=hex_rgb, default=hex_rgb("#2E5BFF"), help="Brand accent #RRGGBB")
    parser.add_argument(
        "--check",
        action="store_true",
        help="Only verify existing generated assets, including the front-mark "
        "card margins (FAIL < 8%% per side, WARN 8-12%%).",
    )
    args = parser.parse_args(argv)

    root = args.root.resolve()
    source = (args.source or (root / "store/source/icon-source-1024.png")).resolve()

    if args.init_source is not None:
        target = args.init_source.resolve()
        draw_default_source(target, args.accent)
        return 0

    if args.check:
        return run_icon_check(root)

    return run_pipeline(root, source, args.accent)


if __name__ == "__main__":
    raise SystemExit(main())
