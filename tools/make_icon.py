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
                                                   layer_1 = middle glass plate / ring
                                                   layer_2 = front mark (your source PNG)
                                                 values/drawables_3d.xml lists the stack as
                                                 icon_3d_list = [layer_2, layer_1, layer_0].
  4. app/src/main/res/drawable/icon_3d_sdf_{0,1,2}.png
                                                 signed-distance depth masks, same suffix map
  5. app/src/main/res/values/drawables_3d.xml    icon_3d_list / icon_sdf_list arrays

The background layer (icon_3d_layer_0.png) is an opaque inscribed-circle disk with
transparent corners, satisfying the PXRC-Package-R1001 hard redline that every pixel
inside the 1024x1024 inscribed circle has alpha == 255 (the same geometry checked by
tools/spatial-lint SP-PXRC-R1001 and the starter checker).

The source PNG is used verbatim as the front layer (icon_3d_layer_0.png). For the
cleanest result use a 1024x1024 transparent PNG with your mark centered inside roughly
a 460 px safe area. If you only have a full-bleed square artwork, pass it as --source
and it becomes the front layer on top of the generated liquid-glass framing.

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


# --------------------------------------------------------------------------- #
# Default Hello Space source mark (a smooth four-point sparkle)
# --------------------------------------------------------------------------- #

def draw_default_source(path: Path, accent: tuple[int, int, int]) -> None:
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
        # Four sharp tips on the axes with tight concave waists on the diagonals.
        wave = abs(math.cos(2 * theta)) ** 2.6
        r = inner + (outer - inner) * wave
        polygon.append((cx + r * math.cos(theta), cy - r * math.sin(theta)))
    draw.polygon(polygon, fill=255)

    # Soft accent halo behind the mark (RGB is the accent everywhere; only alpha varies).
    halo_mask = star_mask.filter(ImageFilter.GaussianBlur(26 * ss)).point(
        lambda v: int(v * 0.32)
    )
    halo_layer = Image.new("RGBA", (s, s), accent + (0,))
    halo_layer.putalpha(halo_mask)

    # Gradient body clipped to the star.
    top = (
        min(255, accent[0] + 96),
        min(255, accent[1] + 78),
        min(255, accent[2] + 18),
        255,
    )
    bottom = (max(0, accent[0] - 28), max(0, accent[1] - 42), min(255, accent[2] + 42), 255)
    body_grad = vertical_gradient_rgba(s, top, bottom)
    body = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    body.paste(body_grad, (0, 0), star_mask)

    # Subtle upper-left sheen clipped to the star (white fade, no hard shapes).
    sheen = vertical_gradient_rgba(s, (255, 255, 255, 96), (255, 255, 255, 0))
    sheen_layer = Image.new("RGBA", (s, s), (255, 255, 255, 0))
    sheen_layer.paste(sheen, (0, 0), star_mask)
    body = Image.alpha_composite(body, sheen_layer)

    # Bright core dot: build the blur on an alpha mask and keep RGB pure white so
    # blurred edges never pick up black RGB (which would render as a dark ring).
    core_mask = Image.new("L", (s, s), 0)
    core_r = int(58 * ss)
    ImageDraw.Draw(core_mask).ellipse(
        (cx - core_r, cy - core_r, cx + core_r, cy + core_r), fill=255
    )
    core_mask = core_mask.filter(ImageFilter.GaussianBlur(2.5 * ss))
    core = Image.new("RGBA", (s, s), (255, 255, 255, 0))
    core.putalpha(core_mask.point(lambda v: int(v * 0.96)))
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


def build_plate_layer(accent: tuple[int, int, int]) -> Image.Image:
    """icon_3d_layer_1: glass orbit ring + rounded window plate."""
    layer = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))

    ring_box = (168, 168, 856, 856)

    # Soft outer ring glow (blur an alpha mask so RGB never mixes with black).
    ring_glow_mask = Image.new("L", (SIZE, SIZE), 0)
    ImageDraw.Draw(ring_glow_mask).ellipse(ring_box, outline=255, width=30)
    ring_glow_mask = ring_glow_mask.filter(ImageFilter.GaussianBlur(12)).point(
        lambda v: int(v * 0.42)
    )
    ring_glow = Image.new("RGBA", (SIZE, SIZE), accent + (0,))
    ring_glow.putalpha(ring_glow_mask)
    layer = Image.alpha_composite(layer, ring_glow)

    # Crisp glass ring.
    ring = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    rd = ImageDraw.Draw(ring)
    rd.ellipse(ring_box, outline=(255, 255, 255, 215), width=12)
    rd.ellipse(
        (ring_box[0] + 10, ring_box[1] + 10, ring_box[2] - 10, ring_box[3] - 10),
        outline=accent + (90,),
        width=3,
    )
    layer = Image.alpha_composite(layer, ring)

    plate_box = (232, 322, 792, 702)
    plate_radius = 88
    plate_mask = rounded_rect_mask(plate_box, plate_radius)

    # Drop shadow.
    shadow_mask = Image.new("L", (SIZE, SIZE), 0)
    ImageDraw.Draw(shadow_mask).rounded_rectangle(
        (plate_box[0], plate_box[1] + 22, plate_box[2], plate_box[3] + 22),
        radius=plate_radius,
        fill=110,
    )
    shadow = Image.new("RGBA", (SIZE, SIZE), (31, 36, 48, 0))
    shadow.putalpha(shadow_mask.filter(ImageFilter.GaussianBlur(26)))
    layer = Image.alpha_composite(layer, shadow)

    # Glass plate fill (near-opaque white -> pale blue).
    plate_grad = vertical_gradient_rgba(
        SIZE, (255, 255, 255, 240), (228, 238, 255, 226)
    )
    plate = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    plate.paste(plate_grad, (0, 0), plate_mask)

    # Top sheen clipped to the plate.
    sheen = vertical_gradient_rgba(
        SIZE, (255, 255, 255, 120), (255, 255, 255, 0)
    )
    sheen_layer = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    sheen_layer.paste(sheen, (0, 0), plate_mask)
    plate = Image.alpha_composite(plate, sheen_layer)

    # Concentric borders.
    pd = ImageDraw.Draw(plate)
    pd.rounded_rectangle(plate_box, radius=plate_radius, outline=(255, 255, 255, 240), width=5)
    pd.rounded_rectangle(
        (plate_box[0] + 7, plate_box[1] + 7, plate_box[2] - 7, plate_box[3] - 7),
        radius=plate_radius - 6,
        outline=accent + (80,),
        width=2,
    )

    layer = Image.alpha_composite(layer, plate)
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
    background = build_background_layer(accent)
    plate = build_plate_layer(accent)

    # Canonical suffix convention: _0 = opaque background (R1001 redline layer),
    # _1 = middle glass plate/ring, _2 = front source mark.
    layers = {
        "icon_3d_layer_0": background,
        "icon_3d_layer_1": plate,
        "icon_3d_layer_2": source_layer,
    }
    for name, layer in layers.items():
        out = drawable / f"{name}.png"
        layer.save(out, format="PNG", optimize=True)
        print(f"[ok]   {out.relative_to(root)} ({out.stat().st_size // 1024} KiB)")

    print("[..] computing SDF/depth masks (chamfer EDT, this can take a few seconds)...")
    for suffix, layer in enumerate((background, plate, source_layer)):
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
    composite = Image.alpha_composite(composite, plate)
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
    if not (ok_bg and jpg_ok):
        print("ERROR: icon pipeline verification failed.")
        return 1
    print("Icon pipeline complete.")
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
    parser.add_argument("--check", action="store_true", help="Only verify existing generated assets.")
    args = parser.parse_args(argv)

    root = args.root.resolve()
    source = (args.source or (root / "store/source/icon-source-1024.png")).resolve()

    if args.init_source is not None:
        target = args.init_source.resolve()
        draw_default_source(target, args.accent)
        return 0

    if args.check:
        drawable = root / "app/src/main/res/drawable"
        ok, _ = verify_background_opacity(drawable / "icon_3d_layer_0.png")
        jpg = root / "store/icon-1024.jpg"
        with Image.open(jpg) as im:
            jpg_ok = im.size == (SIZE, SIZE) and jpg.stat().st_size <= ICON_JPG_MAX_BYTES
        print(f"check: background_ok={ok} icon_jpg_ok={jpg_ok}")
        return 0 if ok and jpg_ok else 1

    return run_pipeline(root, source, args.accent)


if __name__ == "__main__":
    raise SystemExit(main())
