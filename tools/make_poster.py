#!/usr/bin/env python3
"""VibeLab Starter store-material pipeline.

Produces the PICO Vibe Lab / Space Program marketing images from a screenshot and
the bundled SIL-OFL Noto Sans SC font (no network, no Node):

  store/poster-2560x1440.jpg        required wide poster, exact 2560x1440 JPG <= 5 MiB
  store/detail-1.jpg                required detail image, exact 2560x1440 JPG <= 5 MiB
  store/square-poster-1024.jpg      Space Program square poster, 1024x1024 JPG <= 5 MiB

Pass a real headset screenshot with --screenshot (any size; it is cover-fitted into
the glass frame). Without --screenshot the script renders a clean mock of the Hello
Space two-window UI so the committed template ships spec-valid placeholder material;
replace it with a real capture before your own submission.

Requirements: Pillow. Install into a virtualenv (recommended on Homebrew/uv
Python, which is PEP 668 externally managed):
``python3 -m venv .venv && .venv/bin/pip install pillow`` then run with
``.venv/bin/python tools/make_poster.py``; or ``python3 -m pip install --user pillow``
on a Python that allows user installs.

Examples:
  python3 tools/make_poster.py
  python3 tools/make_poster.py --screenshot store/source/hello-space-capture.png \
      --title "我的空间应用" --title-en "My Spatial App"
"""

from __future__ import annotations

import argparse
import io
import sys
from pathlib import Path

try:
    from PIL import Image, ImageDraw, ImageFilter, ImageFont
except ImportError:  # pragma: no cover
    sys.stderr.write(
        "ERROR: Pillow is required by tools/make_poster.py.\n"
        "Recommended (works on Homebrew/uv/PEP 668 Python):\n"
        "  python3 -m venv .venv && .venv/bin/pip install pillow\n"
        "  .venv/bin/python tools/make_poster.py\n"
        "Or with uv:  uv venv && uv pip install pillow && uv run python tools/make_poster.py\n"
        "On a non-externally-managed Python you may also use:  python3 -m pip install --user pillow\n"
    )
    raise SystemExit(2)

W, H = 2560, 1440
SQUARE = 1024
MAX_JPG_BYTES = 5 * 1024 * 1024

INK = (31, 36, 48)
INK_SECONDARY = (74, 81, 96)
INK_MUTED = (102, 112, 127)
ACCENT = (46, 91, 255)
ACCENT_DEEP = (31, 71, 214)
WHITE = (255, 255, 255)
BG_TOP = (255, 255, 255)
BG_BOTTOM = (233, 240, 255)
GLASS = (255, 255, 255)


# --------------------------------------------------------------------------- #
# Fonts and text
# --------------------------------------------------------------------------- #

def load_font(size: int, weight: int = 700, font_path: Path | None = None) -> ImageFont.FreeTypeFont:
    candidates = []
    if font_path is not None:
        candidates.append(font_path)
    root = Path(__file__).resolve().parent.parent
    candidates.append(root / "tools/fonts/NotoSansSC-VF.ttf")
    candidates.extend(
        [
            Path("/System/Library/Fonts/PingFang.ttc"),
            Path("/System/Library/Fonts/Hiragino Sans GB.ttc"),
            Path("/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"),
            Path("/usr/share/fonts/truetype/noto/NotoSansSC-Regular.ttf"),
        ]
    )
    for path in candidates:
        try:
            font = ImageFont.truetype(str(path), size)
            try:
                font.set_variation_by_axes([weight])
            except Exception:
                try:
                    font.set_variation_by_name("Bold" if weight >= 600 else "Regular")
                except Exception:
                    pass
            return font
        except Exception:
            continue
    return ImageFont.load_default()


def text_width(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.ImageFont) -> float:
    box = draw.textbbox((0, 0), text, font=font)
    return box[2] - box[0]


def _tokenize(text: str) -> list[tuple[str, str]]:
    """Split text into CJK characters, Latin words, whitespace and newlines."""
    tokens: list[tuple[str, str]] = []
    i = 0
    while i < len(text):
        ch = text[i]
        if ch == "\n":
            tokens.append(("nl", ch))
            i += 1
        elif ch.isspace():
            j = i
            while j < len(text) and text[j].isspace():
                j += 1
            tokens.append(("space", text[i:j]))
            i = j
        elif ord(ch) > 0x2E7F:  # CJK ideographs and full-width punctuation
            tokens.append(("cjk", ch))
            i += 1
        else:
            j = i
            while j < len(text) and not text[j].isspace() and ord(text[j]) <= 0x2E7F:
                j += 1
            tokens.append(("word", text[i:j]))
            i = j
    return tokens


def wrap_cjk(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.ImageFont, max_width: int) -> list[str]:
    """Greedy wrap that breaks CJK per character but keeps Latin words intact."""
    lines: list[str] = []
    current = ""
    for kind, token in _tokenize(text):
        if kind == "nl":
            lines.append(current.rstrip())
            current = ""
            continue
        if kind == "space":
            if current and not current.endswith(" "):
                current += " "
            continue
        candidate = current + token
        if text_width(draw, candidate, font) <= max_width or not current.strip():
            current = candidate
        else:
            lines.append(current.rstrip())
            current = token
    if current.strip():
        lines.append(current.rstrip())
    return lines


def draw_text_block(
    draw: ImageDraw.ImageDraw,
    text: str,
    xy: tuple[int, int],
    font: ImageFont.ImageFont,
    fill: tuple[int, int, int],
    max_width: int | None = None,
    line_gap: int = 12,
) -> int:
    x, y = xy
    if max_width is None:
        draw.text((x, y), text, font=font, fill=fill)
        return y + font.size
    lines = wrap_cjk(draw, text, font, max_width)
    for line in lines:
        draw.text((x, y), line, font=font, fill=fill)
        y += font.size + line_gap
    return y - line_gap


def rounded_pill(
    draw: ImageDraw.ImageDraw,
    xy: tuple[int, int, int, int],
    fill: tuple[int, int, int, int] | None,
    outline: tuple[int, int, int, int] | None = None,
    width: int = 2,
    radius: int | None = None,
) -> None:
    x0, y0, x1, y1 = xy
    r = radius if radius is not None else (y1 - y0) // 2
    draw.rounded_rectangle(xy, radius=r, fill=fill, outline=outline, width=width)


# --------------------------------------------------------------------------- #
# Backgrounds and frames
# --------------------------------------------------------------------------- #

def gradient_bg(size: tuple[int, int], top=BG_TOP, bottom=BG_BOTTOM) -> Image.Image:
    w, h = size
    column = Image.new("RGB", (1, h))
    px = column.load()
    for y in range(h):
        t = y / max(1, h - 1)
        px[0, y] = tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(3))  # type: ignore
    return column.resize((w, h), Image.Resampling.BILINEAR)


def add_glows(canvas: Image.Image) -> None:
    w, h = canvas.size
    layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    d.ellipse((-w * 0.18, -h * 0.28, w * 0.5, h * 0.55), fill=ACCENT + (38,))
    d.ellipse((w * 0.62, h * 0.55, w * 1.2, h * 1.25), fill=(124, 108, 255, 40))
    d.ellipse((w * 0.35, -h * 0.2, w * 0.9, h * 0.35), fill=(120, 190, 255, 30))
    layer = layer.filter(ImageFilter.GaussianBlur(120))
    canvas.alpha_composite(layer)


def decorative_rings(canvas: Image.Image, box: tuple[int, int, int, int]) -> None:
    layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    x0, y0, x1, y1 = box
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    for r, alpha, width in ((760, 26, 6), (620, 34, 4), (480, 22, 3)):
        d.ellipse((cx - r, cy - r, cx + r, cy + r), outline=ACCENT + (alpha,), width=width)
    canvas.alpha_composite(layer)


def cover_fit(image: Image.Image, box_w: int, box_h: int) -> Image.Image:
    """Scale image to cover box, center-crop to exact box size."""
    src_w, src_h = image.size
    scale = max(box_w / src_w, box_h / src_h)
    new_w, new_h = max(1, round(src_w * scale)), max(1, round(src_h * scale))
    resized = image.resize((new_w, new_h), Image.Resampling.LANCZOS)
    left = (new_w - box_w) // 2
    top = (new_h - box_h) // 2
    return resized.crop((left, top, left + box_w, top + box_h))


def rounded_frame(
    canvas: Image.Image,
    content: Image.Image,
    box: tuple[int, int, int, int],
    radius: int,
    shadow: bool = True,
    border: bool = True,
) -> None:
    x0, y0, x1, y1 = box
    w, h = x1 - x0, y1 - y0
    if shadow:
        shadow_layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
        sd = ImageDraw.Draw(shadow_layer)
        sd.rounded_rectangle((x0, y0 + 26, x1, y1 + 26), radius=radius, fill=(31, 36, 48, 90))
        shadow_layer = shadow_layer.filter(ImageFilter.GaussianBlur(34))
        canvas.alpha_composite(shadow_layer)
    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, w, h), radius=radius, fill=255)
    fitted = cover_fit(content.convert("RGBA"), w, h)
    canvas.paste(fitted, (x0, y0), mask)
    if border:
        bd = ImageDraw.Draw(canvas)
        bd.rounded_rectangle(box, radius=radius, outline=(255, 255, 255, 230), width=4)
        bd.rounded_rectangle(
            (x0 + 3, y0 + 3, x1 - 3, y1 - 3), radius=radius - 3, outline=ACCENT + (60,), width=2
        )


# --------------------------------------------------------------------------- #
# Built-in mock of the Hello Space two-window UI (placeholder screenshot)
# --------------------------------------------------------------------------- #

def render_mock_screenshot(w: int, h: int, font_path: Path | None = None) -> Image.Image:
    """Clean side-by-side mock of the Hello Space main window + second window."""
    img = gradient_bg((w, h), (252, 253, 255), (238, 244, 255)).convert("RGBA")
    d = ImageDraw.Draw(img)
    s = h / 900.0  # proportional scale against the reference 900 px height

    def f(size: int, weight: int = 700) -> ImageFont.FreeTypeFont:
        return load_font(max(12, int(size * s)), weight, font_path)

    p = int(42 * s)

    def card(box: tuple[int, int, int, int], radius: int, fill=(255, 255, 255, 252),
             outline=(214, 226, 250, 255), width: int = 2) -> None:
        # Soft shadow.
        sh = Image.new("RGBA", img.size, (0, 0, 0, 0))
        sd = ImageDraw.Draw(sh)
        sd.rounded_rectangle(
            (box[0], box[1] + int(18 * s), box[2], box[3] + int(18 * s)),
            radius=radius, fill=(31, 36, 48, 70),
        )
        sh = sh.filter(ImageFilter.GaussianBlur(int(22 * s)))
        img.alpha_composite(sh)
        d.rounded_rectangle(box, radius=radius, fill=fill,
                            outline=outline, width=max(1, int(width * s)))

    # ---- Main window (left, ~64% width) ----
    main_box = (p, p, int(w * 0.635), h - p)
    mx0, my0, mx1, my1 = main_box
    card(main_box, int(34 * s))

    # Chrome dots + title.
    dot_y = my0 + int(36 * s)
    for i, color in enumerate(((255, 95, 86), (255, 189, 46), (39, 201, 63))):
        dx = mx0 + int(36 * s) + i * int(42 * s)
        dr = int(11 * s)
        d.ellipse((dx - dr, dot_y - dr, dx + dr, dot_y + dr), fill=color)
    d.text((mx0 + int(180 * s), dot_y - int(19 * s)),
           "Hello Space · 你好，空间", font=f(26, 600), fill=INK_MUTED)

    inner_x = mx0 + int(44 * s)
    inner_w = mx1 - mx0 - int(88 * s)
    cy = my0 + int(128 * s)
    d.text((inner_x, cy), "你好，空间", font=f(82, 700), fill=INK)
    cy += int(108 * s)
    cy_end = draw_text_block(
        d, "最小高质量 PICO Spatial Compose 模板：主窗口与独立第二窗口实时同步。",
        (inner_x, cy), f(29, 400), INK_SECONDARY, max_width=inner_w, line_gap=int(10 * s),
    )
    cy = cy_end + int(40 * s)

    # Counter card with number and CTA.
    counter_h = int(236 * s)
    counter_box = (inner_x, cy, mx1 - int(44 * s), cy + counter_h)
    d.rounded_rectangle(counter_box, radius=int(26 * s), fill=(242, 245, 250, 255),
                        outline=(222, 230, 246, 255), width=max(1, int(2 * s)))
    d.text((counter_box[0] + int(34 * s), counter_box[1] + int(26 * s)),
           "本次问候计数", font=f(29, 600), fill=INK_SECONDARY)
    d.text((counter_box[0] + int(30 * s), counter_box[1] + int(66 * s)),
           "3", font=f(104, 700), fill=ACCENT)
    btn_font = f(32, 700)
    btn_text = "打个招呼 +1"
    btn_w = int(text_width(d, btn_text, btn_font)) + int(88 * s)
    btn_h = int(92 * s)
    btn_box = (counter_box[2] - btn_w - int(30 * s),
               counter_box[1] + (counter_h - btn_h) // 2,
               counter_box[2] - int(30 * s),
               counter_box[1] + (counter_h + btn_h) // 2)
    rounded_pill(d, btn_box, fill=ACCENT, radius=btn_h // 2)
    d.text((btn_box[0] + int(44 * s), btn_box[1] + int(22 * s)),
           btn_text, font=btn_font, fill=WHITE)

    # ---- Second window (right, ~33% width, slightly inset vertically) ----
    comp_box = (int(w * 0.672), p + int(56 * s), w - p, h - p - int(56 * s))
    cx0, cy0, cx1, cy1 = comp_box
    card(comp_box, int(30 * s), outline=ACCENT + (130,), width=3)
    c_inner = cx0 + int(36 * s)
    c_w = cx1 - cx0 - int(72 * s)
    d.text((c_inner, cy0 + int(44 * s)), "第二窗口", font=f(42, 700), fill=INK)
    d.text((c_inner, cy0 + int(112 * s)), "Second window", font=f(26, 600), fill=INK_MUTED)
    d.text((c_inner, cy0 + int(196 * s)), "3", font=f(104, 700), fill=ACCENT)
    d.text((c_inner, cy0 + int(330 * s)), "状态实时同步", font=f(27, 400), fill=INK_SECONDARY)
    close_font = f(28, 700)
    close_text = "关闭第二窗口"
    close_w = int(text_width(d, close_text, close_font)) + int(64 * s)
    close_h = int(76 * s)
    close_box = (c_inner, cy1 - close_h - int(40 * s), c_inner + close_w, cy1 - int(40 * s))
    rounded_pill(d, close_box, fill=ACCENT, radius=close_h // 2)
    d.text((close_box[0] + int(32 * s), close_box[1] + int(17 * s)),
           close_text, font=close_font, fill=WHITE)
    return img


# --------------------------------------------------------------------------- #
# Poster / detail / square compositions
# --------------------------------------------------------------------------- #

def make_wide_poster(screenshot: Image.Image | None, font_path: Path | None,
                     title_zh: str, title_en: str, subtitle: str) -> Image.Image:
    canvas = gradient_bg((W, H)).convert("RGBA")
    add_glows(canvas)
    d = ImageDraw.Draw(canvas)

    font_badge = load_font(34, 600, font_path)
    font_title = load_font(168, 700, font_path)
    font_title_en = load_font(104, 700, font_path)
    font_sub = load_font(42, 400, font_path)
    font_chip = load_font(32, 600, font_path)
    font_footer = load_font(30, 400, font_path)

    left_x = 150
    # Badge pill.
    badge_text = "PICO SPATIAL COMPOSE · VIBELAB STARTER"
    bw = text_width(d, badge_text, font_badge) + 64
    rounded_pill(d, (left_x, 132, left_x + int(bw), 206), fill=ACCENT, radius=37)
    d.text((left_x + 32, 146), badge_text, font=font_badge, fill=WHITE)

    # Titles.
    d.text((left_x - 6, 250), title_zh, font=font_title, fill=INK)
    d.text((left_x, 470), title_en, font=font_title_en, fill=ACCENT)

    # Subtitle (kept short so it stays above the feature chips).
    draw_text_block(d, subtitle, (left_x, 648), font_sub, INK_SECONDARY,
                    max_width=1020, line_gap=14)

    # Feature chips.
    chips = ["多窗口 Multi-window", "中英双语 ZH/EN", "60dp 热区", "16KB 对齐"]
    cx = left_x
    cy = 900
    for chip in chips:
        cw = int(text_width(d, chip, font_chip)) + 56
        ch = 72
        if cx + cw > 1180:
            cx = left_x
            cy += 92
        rounded_pill(d, (cx, cy, cx + cw, cy + ch), fill=(255, 255, 255, 235),
                     outline=(210, 222, 246, 255), width=2, radius=36)
        d.text((cx + 28, cy + 16), chip, font=font_chip, fill=INK)
        cx += cw + 24

    d.text((left_x, 1300), "github.com/Boulea7/vibelab-starter  ·  Fork · Build · Ship to Vibe Lab",
           font=font_footer, fill=INK_MUTED)

    # Right-side glass frame with screenshot/mock.
    frame_box = (1230, 300, 2420, 1080)
    decorative_rings(canvas, (1180, 240, 2470, 1140))
    shot = screenshot if screenshot is not None else render_mock_screenshot(
        frame_box[2] - frame_box[0], frame_box[3] - frame_box[1], font_path
    )
    rounded_frame(canvas, shot, frame_box, radius=44)

    # Small floating caption under the frame.
    cap_font = load_font(34, 600, font_path)
    rounded_pill(d, (1230, 1110, 1760, 1180), fill=INK + (235,), radius=35)
    d.text((1262, 1126), "主窗口 + 独立第二窗口", font=cap_font, fill=WHITE)

    return canvas.convert("RGB")


def make_detail(screenshot: Image.Image | None, font_path: Path | None,
                caption_zh: str, caption_en: str) -> Image.Image:
    canvas = gradient_bg((W, H), (255, 255, 255), (228, 238, 255)).convert("RGBA")
    add_glows(canvas)
    d = ImageDraw.Draw(canvas)
    font_cap = load_font(92, 700, font_path)
    font_cap_en = load_font(46, 700, font_path)
    d.text((110, 70), caption_zh, font=font_cap, fill=INK)
    d.text((114, 196), caption_en, font=font_cap_en, fill=ACCENT)

    frame_box = (80, 290, 2480, 1360)
    shot = screenshot if screenshot is not None else render_mock_screenshot(
        frame_box[2] - frame_box[0], frame_box[3] - frame_box[1], font_path
    )
    rounded_frame(canvas, shot, frame_box, radius=40)
    return canvas.convert("RGB")


def make_square_poster(icon: Image.Image | None, font_path: Path | None,
                       title_zh: str, title_en: str) -> Image.Image:
    canvas = gradient_bg((SQUARE, SQUARE), (255, 255, 255), (226, 237, 255)).convert("RGBA")
    add_glows(canvas)
    d = ImageDraw.Draw(canvas)
    if icon is not None:
        icon = cover_fit(icon.convert("RGBA"), 460, 460)
        mask = Image.new("L", (460, 460), 0)
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, 460, 460), radius=104, fill=255)
        # Soft shadow under icon.
        sh = Image.new("RGBA", (SQUARE, SQUARE), (0, 0, 0, 0))
        sd = ImageDraw.Draw(sh)
        sd.rounded_rectangle((282, 250, 742, 710), radius=104, fill=(31, 36, 48, 80))
        sh = sh.filter(ImageFilter.GaussianBlur(30))
        canvas.alpha_composite(sh)
        canvas.paste(icon, (282, 220), mask)
    font_title = load_font(118, 700, font_path)
    font_en = load_font(64, 700, font_path)
    zh_w = text_width(d, title_zh, font_title)
    d.text(((SQUARE - zh_w) / 2, 760), title_zh, font=font_title, fill=INK)
    en_w = text_width(d, title_en, font_en)
    d.text(((SQUARE - en_w) / 2, 900), title_en, font=font_en, fill=ACCENT)
    return canvas.convert("RGB")


def save_jpg_limited(image: Image.Image, path: Path, max_bytes: int) -> int:
    quality = 90
    while quality >= 55:
        buf = io.BytesIO()
        image.save(buf, format="JPEG", quality=quality, optimize=True)
        data = buf.getvalue()
        if len(data) <= max_bytes or quality == 55:
            path.write_bytes(data)
            return len(data)
        quality -= 5
    raise RuntimeError("could not compress JPEG under limit")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Generate Vibe Lab poster/detail/square JPGs.")
    default_root = Path(__file__).resolve().parent.parent
    parser.add_argument("--root", type=Path, default=default_root)
    parser.add_argument("--out-dir", type=Path, default=None, help="Output directory (default: <root>/store)")
    parser.add_argument("--screenshot", type=Path, default=None, help="Real screenshot PNG/JPG (any size)")
    parser.add_argument("--font", type=Path, default=None, help="TTF/OTF font (default: bundled Noto Sans SC)")
    parser.add_argument("--title", default="你好，空间", help="Chinese title")
    parser.add_argument("--title-en", default="Hello Space", help="English title")
    parser.add_argument(
        "--subtitle",
        default="最小高质量 PICO Spatial Compose 模板：主窗口 + 独立第二窗口多窗协同，"
        "中英双语、减少透明度、60dp 热区与 R1001 图标管线。",
    )
    parser.add_argument("--caption", default="多窗口协同 · 状态实时同步")
    parser.add_argument("--caption-en", default="Multi-window spatial app with synced state")
    args = parser.parse_args(argv)

    root = args.root.resolve()
    out_dir = (args.out_dir or (root / "store")).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    font_path = args.font.resolve() if args.font else None

    screenshot = None
    if args.screenshot is not None:
        shot_path = args.screenshot.resolve()
        if not shot_path.exists():
            print(f"ERROR: screenshot not found: {shot_path}", file=sys.stderr)
            return 2
        screenshot = Image.open(shot_path)
        print(f"[..] using screenshot {shot_path} ({screenshot.size})")
    else:
        print("[..] no --screenshot given; rendering built-in Hello Space mock placeholder")

    poster = make_wide_poster(screenshot, font_path, args.title, args.title_en, args.subtitle)
    detail = make_detail(screenshot, font_path, args.caption, args.caption_en)

    icon = None
    for candidate in (root / "store/icon-1024.jpg",
                     root / "app/src/main/res/mipmap-xxxhdpi/ic_spatial_launcher.png"):
        if candidate.exists():
            icon = Image.open(candidate)
            break
    square = make_square_poster(icon, font_path, args.title, args.title_en)

    outputs = [
        (poster, out_dir / "poster-2560x1440.jpg", (W, H)),
        (detail, out_dir / "detail-1.jpg", (W, H)),
        (square, out_dir / "square-poster-1024.jpg", (SQUARE, SQUARE)),
    ]
    ok = True
    for image, path, expected_size in outputs:
        nbytes = save_jpg_limited(image, path, MAX_JPG_BYTES)
        with Image.open(path) as check:
            size_ok = check.size == expected_size
        size_ok = size_ok and nbytes <= MAX_JPG_BYTES
        ok = ok and size_ok
        print(f"[{'ok' if size_ok else 'FAIL'}] {path.relative_to(root)} "
              f"{expected_size[0]}x{expected_size[1]} JPEG {nbytes // 1024} KiB (limit 5 MiB)")
    if not ok:
        print("ERROR: poster pipeline verification failed.", file=sys.stderr)
        return 1
    print("Poster pipeline complete. Replace the mock detail image with a real headset screenshot before submission.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
