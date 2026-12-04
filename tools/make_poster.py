#!/usr/bin/env python3
"""VibeLab Starter store-material pipeline.

Produces the PICO Vibe Lab / Space Program marketing images from a screenshot and
the bundled SIL-OFL Noto Sans SC font (no network, no Node):

  store/poster-2560x1440.jpg        required wide poster, exact 2560x1440 JPG <= 5 MiB
  store/detail-1.jpg                required detail image, exact 2560x1440 JPG <= 5 MiB
  store/square-poster-1024.jpg      Space Program square poster, 1024x1024 JPG <= 5 MiB

Pass a real headset screenshot with --screenshot (any size). The screenshot is
contain-fitted (scaled to fit WHOLE inside the glass frame, never cropped at the
UI edges); the leftover frame area is filled with a blurred cover copy of the
same shot so the frame stays full-bleed. Without --screenshot the script renders
a clean mock of the Hello Space two-window UI so the committed template ships
spec-valid placeholder material; replace it with a real capture before your own
submission.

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

# Default poster subtitle. Explicit newlines keep the CJK greedy wrapper from
# orphaning a single character (the old one-line string could break as
# 「…找黄团、排」 / 「顺序、拼碎片。」 at the 1020 px wrap width).
DEFAULT_SUBTITLE = (
    "六幅被玩坏的世界名画，三类空间谜题：\n"
    "找黄团、排顺序、拼碎片。\n"
    "PICO Spatial 离线可玩，中英双语，存档只留在本机。"
)

INK = (46, 42, 36)
INK_SECONDARY = (107, 98, 86)
INK_MUTED = (138, 128, 112)
ACCENT = (46, 125, 123)      # Meme Museum teal (web/style.css --teal)
ACCENT_DEEP = (36, 99, 97)
WHITE = (255, 255, 255)
BG_TOP = (255, 255, 255)
BG_BOTTOM = (246, 241, 231)  # warm museum wall cream (--wall)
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


def load_serif_font(size: int, weight: int = 900) -> ImageFont.FreeTypeFont:
    """Load the bundled Noto Serif SC variable font for the big Chinese titles.

    The poster's Chinese display lines use a Song/Serif face (the museum /
    painting mood) while the wordmark, chips and pills stay on Noto Sans SC.
    Candidates: the bundled variable serif (weight axis 200-900), the macOS
    Songti.ttc (index 0 = Songti SC Regular; variation calls are swallowed),
    then the regular sans loader as a last resort so the pipeline never dies.
    """
    serif_path = Path(__file__).resolve().parent / "fonts/NotoSerifSC-VF.ttf"
    candidates: list[tuple[Path, int]] = [(serif_path, 0)]
    songti = Path("/System/Library/Fonts/Supplemental/Songti.ttc")
    if songti.exists():
        candidates.append((songti, 0))
    for path, index in candidates:
        try:
            font = ImageFont.truetype(str(path), size, index=index)
            try:
                font.set_variation_by_axes([weight])
            except Exception:
                # Songti.ttc is a static TTC; the variable-axis call is expected
                # to fail and the default (regular) face is still a proper Song.
                try:
                    font.set_variation_by_name("Black" if weight >= 900 else "Bold")
                except Exception:
                    pass
            return font
        except Exception:
            continue
    return load_font(size, weight)


def text_width(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.ImageFont) -> float:
    box = draw.textbbox((0, 0), text, font=font)
    return box[2] - box[0]


def fit_font(
    draw: ImageDraw.ImageDraw,
    text: str,
    start_size: int,
    max_width: int,
    font_path: Path | None = None,
    weight: int = 700,
    min_size: int = 40,
    font_factory=None,
) -> ImageFont.FreeTypeFont:
    """Largest loaded font (down to min_size) whose rendered text fits max_width.

    ``font_factory`` defaults to :func:`load_font` (bundled Noto Sans SC);
    pass :func:`load_serif_font` for the Chinese display titles. The factory is
    called as ``factory(size, weight)`` and takes precedence over ``font_path``.
    """
    factory = font_factory or (lambda size, w: load_font(size, w, font_path))
    size = start_size
    font = factory(size, weight)
    while size > min_size and text_width(draw, text, font) > max_width:
        size -= 2
        font = factory(size, weight)
    return font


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


def contain_fit(image: Image.Image, box_w: int, box_h: int) -> Image.Image:
    """Scale image uniformly so the WHOLE image fits inside the box.

    Unlike :func:`cover_fit` this never crops UI edges: the returned image is
    ``<= box_w`` wide and ``<= box_h`` tall (one dimension matches exactly).
    """
    src_w, src_h = image.size
    scale = min(box_w / src_w, box_h / src_h)
    new_w = max(1, round(src_w * scale))
    new_h = max(1, round(src_h * scale))
    return image.resize((new_w, new_h), Image.Resampling.LANCZOS)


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
    content_rgba = content.convert("RGBA")
    frame = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    # Full-frame blurred cover backdrop fills the letterbox bands left by the
    # contain fit with a soft extension of the same screenshot.
    backdrop = cover_fit(content_rgba, w, h).filter(ImageFilter.GaussianBlur(22))
    frame.alpha_composite(backdrop, (0, 0))
    # The sharp screenshot is scaled to fit entirely — no UI edge is cropped.
    fitted = contain_fit(content_rgba, w, h)
    fw, fh = fitted.size
    frame.alpha_composite(fitted, ((w - fw) // 2, (h - fh) // 2))

    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, w, h), radius=radius, fill=255)
    canvas.paste(frame, (x0, y0), mask)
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
    font_sub = load_font(42, 400, font_path)
    font_chip = load_font(32, 600, font_path)
    font_footer = load_font(30, 400, font_path)

    left_x = 150
    text_max_w = 1060  # keep clear of the right screenshot frame (x=1230)
    # Badge pill.
    badge_text = "PICO SPACE PROGRAM · 离线空间解谜"
    bw = text_width(d, badge_text, font_badge) + 64
    rounded_pill(d, (left_x, 132, left_x + int(bw), 206), fill=ACCENT, radius=37)
    d.text((left_x + 32, 146), badge_text, font=font_badge, fill=WHITE)

    # Titles. The official Chinese name is long; split on the middle dot into
    # two hierarchy lines and auto-fit the Latin line to the left column. The
    # two Chinese display lines render in Noto Serif SC (Song face) at heavy
    # weights for the museum-poster mood; the English wordmark stays Sans.
    zh_parts = [p.strip() for p in title_zh.split("·") if p.strip()]
    if len(zh_parts) == 2:
        font_title = fit_font(d, zh_parts[0], 176, text_max_w, weight=900,
                              font_factory=load_serif_font)
        d.text((left_x - 6, 232), zh_parts[0], font=font_title, fill=INK)
        font_title_2 = fit_font(d, zh_parts[1], 132, text_max_w, weight=700,
                               font_factory=load_serif_font)
        d.text((left_x - 2, 428), zh_parts[1], font=font_title_2, fill=ACCENT_DEEP)
        en_y = 596
    else:
        font_title = fit_font(d, title_zh, 168, text_max_w, weight=900,
                              font_factory=load_serif_font)
        d.text((left_x - 6, 250), title_zh, font=font_title, fill=INK)
        en_y = 470
    font_title_en = fit_font(d, title_en, 100, text_max_w, font_path)
    d.text((left_x, en_y), title_en, font=font_title_en, fill=ACCENT)

    # Subtitle (kept short so it stays above the feature chips).
    sub_end = draw_text_block(d, subtitle, (left_x, 700), font_sub, INK_SECONDARY,
                              max_width=1020, line_gap=14)

    # Feature chips (Meme Museum feature set). The fourth chip sells the
    # shipped PICO controller haptics (SpatialControllerHapticDriver with
    # the system Vibrator fallback + VIBRATE permission), not a generic
    # "60dp hit area" implementation detail.
    #
    # Fixed 2x2 grid instead of greedy inline wrapping: the old flow let the
    # fourth chip wrap alone onto a second row, leaving a visible hole in the
    # first row. Columns are anchored at left_x and left_x+500; every pill is
    # exactly text width + 56 (capped at 480) so the two columns stay aligned.
    chips = ["六幅名画 · 三类谜题", "中英双语 ZH/EN", "全程离线 Offline", "手柄震动反馈"]
    chip_col_x = (left_x, left_x + 500)
    chip_y = max(900, sub_end + 36)
    chip_h = 72
    for index, chip in enumerate(chips):
        col = index % 2
        row = index // 2
        cx = chip_col_x[col]
        cy = chip_y + row * 92
        cw = min(480, int(text_width(d, chip, font_chip)) + 56)
        rounded_pill(d, (cx, cy, cx + cw, cy + chip_h), fill=(255, 255, 255, 235),
                     outline=(214, 226, 224, 255), width=2, radius=36)
        d.text((cx + 28, cy + 16), chip, font=font_chip, fill=INK)

    d.text((left_x, 1300), "github.com/Boulea7/meme-museum-xr  ·  抽象名画馆 · 黄团修复师",
           font=font_footer, fill=INK_MUTED)

    # Right-side glass frame with screenshot/mock.
    frame_box = (1230, 300, 2420, 1080)
    decorative_rings(canvas, (1180, 240, 2470, 1140))
    shot = screenshot if screenshot is not None else render_mock_screenshot(
        frame_box[2] - frame_box[0], frame_box[3] - frame_box[1], font_path
    )
    rounded_frame(canvas, shot, frame_box, radius=44)

    # Small floating caption under the frame. The pill width follows the measured
    # text width and the whole pill is centred on the glass frame's centre x
    # (frame_box x centre = (1230 + 2420) / 2 = 1825), not hard-coded left.
    cap_text = "修复台 · 找黄团"
    cap_font = load_font(34, 600, font_path)
    cap_w = int(text_width(d, cap_text, cap_font)) + 64
    cap_x0 = 1825 - cap_w // 2
    rounded_pill(d, (cap_x0, 1110, cap_x0 + cap_w, 1180), fill=ACCENT + (235,), radius=35)
    d.text((cap_x0 + 32, 1126), cap_text, font=cap_font, fill=WHITE)

    return canvas.convert("RGB")


def make_detail(screenshot: Image.Image | None, font_path: Path | None,
                caption_zh: str, caption_en: str) -> Image.Image:
    canvas = gradient_bg((W, H), (255, 255, 255), (232, 240, 238)).convert("RGBA")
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
    canvas = gradient_bg((SQUARE, SQUARE), (255, 255, 255), (230, 240, 238)).convert("RGBA")
    add_glows(canvas)
    d = ImageDraw.Draw(canvas)
    if icon is not None:
        # R1001 circle master: the store icon already carries the inscribed
        # circle artwork, so mask it with a perfect ellipse (not the old
        # radius-100 rounded square) and enlarge to 520 px pasted at (252,120)
        # so its centre lands on the canvas centre (512, 380).
        icon_size = 520
        icon = cover_fit(icon.convert("RGBA"), icon_size, icon_size)
        mask = Image.new("L", (icon_size, icon_size), 0)
        ImageDraw.Draw(mask).ellipse((0, 0, icon_size, icon_size), fill=255)
        # Soft shadow under the circle (slightly offset down).
        sh = Image.new("RGBA", (SQUARE, SQUARE), (0, 0, 0, 0))
        sd = ImageDraw.Draw(sh)
        sd.ellipse((252, 146, 772, 666), fill=(36, 60, 58, 80))
        sh = sh.filter(ImageFilter.GaussianBlur(30))
        canvas.alpha_composite(sh)
        canvas.paste(icon, (252, 120), mask)
    title_max_w = 940
    zh_parts = [p.strip() for p in title_zh.split("·") if p.strip()]
    if len(zh_parts) == 2:
        font_zh_1 = fit_font(d, zh_parts[0], 118, title_max_w, weight=900,
                            font_factory=load_serif_font)
        font_zh_2 = fit_font(d, zh_parts[1], 118, title_max_w, weight=700,
                            font_factory=load_serif_font)
        d.text((SQUARE / 2, 706), zh_parts[0], font=font_zh_1, fill=INK, anchor="mm")
        d.text((SQUARE / 2, 838), zh_parts[1], font=font_zh_2, fill=ACCENT_DEEP, anchor="mm")
        en_center_y = 958
        en_start = 58
    else:
        font_title = fit_font(d, title_zh, 118, title_max_w, weight=900,
                              font_factory=load_serif_font)
        d.text(((SQUARE - text_width(d, title_zh, font_title)) / 2, 760),
                title_zh, font=font_title, fill=INK)
        en_center_y = 905
        en_start = 64
    font_en = fit_font(d, title_en, en_start, title_max_w, font_path)
    d.text((SQUARE / 2, en_center_y), title_en, font=font_en, fill=ACCENT, anchor="mm")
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
    parser = argparse.ArgumentParser(description="Generate Meme Museum poster/detail/square JPGs.")
    default_root = Path(__file__).resolve().parent.parent
    parser.add_argument("--root", type=Path, default=default_root)
    parser.add_argument("--out-dir", type=Path, default=None, help="Output directory (default: <root>/store)")
    parser.add_argument("--screenshot", type=Path, default=None, help="Real screenshot PNG/JPG (any size)")
    parser.add_argument("--font", type=Path, default=None, help="TTF/OTF font (default: bundled Noto Sans SC)")
    parser.add_argument("--title", default="抽象名画馆 · 黄团修复师", help="Chinese title")
    parser.add_argument("--title-en", default="Meme Museum: Blob Restorer", help="English title")
    parser.add_argument(
        "--subtitle",
        default=DEFAULT_SUBTITLE,
    )
    parser.add_argument("--caption", default="修复台 · 找出藏在名画里的黄团")
    parser.add_argument("--caption-en", default="Restore six meme paintings with three puzzle types")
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
        print("[..] no --screenshot given; rendering built-in mock frame")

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
        # --out-dir may be a temp directory outside the repo (the documented
        # poster-only regeneration flow); fall back to the absolute path.
        display = path.relative_to(root) if path.is_relative_to(root) else path
        print(f"[{'ok' if size_ok else 'FAIL'}] {display} "
              f"{expected_size[0]}x{expected_size[1]} JPEG {nbytes // 1024} KiB (limit 5 MiB)")
    if not ok:
        print("ERROR: poster pipeline verification failed.", file=sys.stderr)
        return 1
    print("Poster pipeline complete. Detail images are produced separately from the verified gameplay captures.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
