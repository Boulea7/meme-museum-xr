#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
test_make_poster.py — tools/make_poster.py 的海报排版回归测试。

覆盖 2026-12-04 海报修复（Item 1）：
  * 中文大标题使用捆绑 Noto Serif SC（load_serif_font），字体与 OFL 随仓；
  * 默认 subtitle 带显式换行，wrap_cjk(1020) 不再把「排」留在行尾、「序」
    顶到次行行首（孤字）；
  * make_wide_poster / make_square_poster 冒烟输出精确尺寸，方海报圆形
    蒙版分支（传入图标）也能完整渲染。

Pillow 缺失时整个模块 skip（与 test_make_icon.py 同一约定）。不访问网络。

运行（Pillow venv）：
    ~/Developer/Personal/vibelab-starter/.venv/bin/python -I \
        -m unittest discover -s tools -p 'test_make_poster.py' -v
"""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

TOOLS_DIR = Path(__file__).resolve().parent
REPO_ROOT = TOOLS_DIR.parent
sys.path.insert(0, str(TOOLS_DIR))

try:
    from PIL import Image, ImageDraw, ImageFont

    HAS_PIL = True
except ImportError:  # pragma: no cover - stdlib-only interpreter path
    HAS_PIL = False

if HAS_PIL:
    import make_poster as mp  # noqa: E402


SERIF_TTF = TOOLS_DIR / "fonts" / "NotoSerifSC-VF.ttf"
SERIF_OFL = TOOLS_DIR / "fonts" / "NotoSerifSC-OFL.txt"
SANS_TTF = TOOLS_DIR / "fonts" / "NotoSansSC-VF.ttf"
STORE_ICON = REPO_ROOT / "store" / "icon-1024.jpg"


@unittest.skipUnless(HAS_PIL, "Pillow is required for make_poster tests")
class SerifFontTests(unittest.TestCase):
    def test_bundled_serif_files_present(self) -> None:
        self.assertTrue(SERIF_TTF.is_file(), f"missing {SERIF_TTF}")
        self.assertGreater(SERIF_TTF.stat().st_size, 10_000_000)
        self.assertTrue(SERIF_OFL.is_file(), f"missing {SERIF_OFL}")
        ofl = SERIF_OFL.read_text(encoding="utf-8")
        self.assertIn("SIL Open Font License", ofl)
        # The sans font the rest of the poster uses must still be bundled.
        self.assertTrue(SANS_TTF.is_file())

    def test_load_serif_font_renders_cjk(self) -> None:
        font = mp.load_serif_font(96, weight=900)
        self.assertIsInstance(font, ImageFont.FreeTypeFont)
        image = Image.new("RGB", (900, 160), (255, 255, 255))
        draw = ImageDraw.Draw(image)
        text = "抽象名画馆黄团修复师"
        width = mp.text_width(draw, text, font)
        self.assertGreater(width, 500)  # 9 CJK glyphs at 96 px
        draw.text((10, 20), text, font=font, fill=(46, 42, 36))
        gray = image.convert("L")
        ink_mask = gray.point(lambda v: 0 if v > 200 else 255)
        bbox = ink_mask.getbbox()
        self.assertIsNotNone(bbox, "serif font produced no dark glyph pixels")
        self.assertLess(gray.crop(bbox).getextrema()[0], 100)

    def test_fit_font_accepts_serif_factory_and_shrinks(self) -> None:
        image = Image.new("RGB", (1200, 300), (255, 255, 255))
        draw = ImageDraw.Draw(image)
        font = mp.fit_font(
            draw, "抽象名画馆", 176, 200, weight=900,
            min_size=40, font_factory=mp.load_serif_font,
        )
        # 6 glyphs at 176 px are ~1056 px wide; fitting into 200 must shrink
        # the size well below the start size.
        self.assertLess(font.size, 176)
        self.assertLessEqual(mp.text_width(draw, "抽象名画馆", font), 200 + 2)


@unittest.skipUnless(HAS_PIL, "Pillow is required for make_poster tests")
class WrapOrphanTests(unittest.TestCase):
    def _wrap_default_subtitle(self, size: int = 34) -> list[str]:
        image = Image.new("RGB", (1200, 400), (255, 255, 255))
        draw = ImageDraw.Draw(image)
        font = mp.load_font(size, 400)  # bundled Noto Sans SC at 34 px
        return mp.wrap_cjk(draw, mp.DEFAULT_SUBTITLE, font, 1020)

    def test_default_subtitle_has_no_pai_xu_orphan_split(self) -> None:
        lines = self._wrap_default_subtitle(34)
        self.assertTrue(lines)
        for prev, nxt in zip(lines, lines[1:]):
            self.assertFalse(
                prev.rstrip().endswith("排") and nxt.lstrip().startswith("序"),
                f"orphan split between lines: {prev!r} -> {nxt!r}",
            )

    def test_explicit_newlines_are_honoured(self) -> None:
        lines = self._wrap_default_subtitle(34)
        # The default carries three explicit lines; at 34 px / 1020 width none
        # of them needs greedy re-wrapping.
        self.assertEqual(len(lines), 3)
        self.assertTrue(lines[0].startswith("六幅被玩坏的世界名画"))
        self.assertIn("排顺序", lines[1])
        self.assertTrue(lines[2].startswith("PICO Spatial"))

    def test_wrap_cjk_still_breaks_long_unbroken_cjk(self) -> None:
        image = Image.new("RGB", (1200, 400), (255, 255, 255))
        draw = ImageDraw.Draw(image)
        font = mp.load_font(34, 400)
        lines = mp.wrap_cjk(draw, "一二三四五六七八九十", font, 200)
        self.assertGreaterEqual(len(lines), 2)


@unittest.skipUnless(HAS_PIL, "Pillow is required for make_poster tests")
class PosterSmokeTests(unittest.TestCase):
    TITLE_ZH = "抽象名画馆 · 黄团修复师"
    TITLE_EN = "Meme Museum: Blob Restorer"

    def test_wide_poster_exact_size(self) -> None:
        poster = mp.make_wide_poster(
            None, None, self.TITLE_ZH, self.TITLE_EN, mp.DEFAULT_SUBTITLE
        )
        self.assertEqual(poster.size, (2560, 1440))
        self.assertEqual(poster.mode, "RGB")

    def test_square_poster_exact_size_no_icon(self) -> None:
        square = mp.make_square_poster(None, None, self.TITLE_ZH, self.TITLE_EN)
        self.assertEqual(square.size, (1024, 1024))
        self.assertEqual(square.mode, "RGB")

    def test_square_poster_circle_icon_branch(self) -> None:
        # Synthetic 1024x1024 icon with a filled circle exercises the ellipse
        # mask + 520 px placement branch without depending on store assets.
        icon = Image.new("RGBA", (1024, 1024), (241, 231, 211, 255))
        ImageDraw.Draw(icon).ellipse((120, 120, 904, 904), fill=(46, 125, 123, 255))
        square = mp.make_square_poster(icon, None, self.TITLE_ZH, self.TITLE_EN)
        self.assertEqual(square.size, (1024, 1024))
        # The circle is pasted at (252,120) with radius 260: its centre pixel
        # (512,380) must carry the icon's teal (composited over the gradient).
        px = square.convert("RGB").getpixel((512, 380))
        self.assertLess(abs(px[1] - 125), 40)
        self.assertLess(abs(px[2] - 123), 40)

    @unittest.skipUnless(STORE_ICON.is_file(), "committed store/icon-1024.jpg missing")
    def test_square_poster_with_committed_icon(self) -> None:
        with Image.open(STORE_ICON) as icon:
            square = mp.make_square_poster(
                icon.convert("RGBA"), None, self.TITLE_ZH, self.TITLE_EN
            )
        self.assertEqual(square.size, (1024, 1024))


if __name__ == "__main__":
    unittest.main(verbosity=2)
