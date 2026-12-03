#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
test_make_icon.py — tools/make_icon.py 的前端标记自动 fit 与 --check 边距判定测试。

所有夹具图片都在 tempfile 临时目录中用 Pillow 合成（纯色矩形 / 程序化图层），
不访问网络、不依赖任何外部仓库或真实素材。

Pillow 是 make_icon.py 的运行期依赖；若当前解释器没有 Pillow（例如系统
python3 -I 且未建 .venv），本模块的测试类整体 skip，tools/test_vibelab_check.py
等纯标准库测试不受影响。按 store/README.md 的文档方式建仓内虚拟环境后可
真正运行本文件：

    python3 -m venv .venv && .venv/bin/pip install pillow
    .venv/bin/python -I -m unittest discover -s tools -p 'test_*.py' -v

直接跑系统解释器时（新测试会跳过）：

    python3 -I -m unittest discover -s tools -p 'test_*.py'
"""

from __future__ import annotations

import io
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path

TOOLS_DIR = Path(__file__).resolve().parent
STARTER_ROOT = TOOLS_DIR.parent
sys.path.insert(0, str(TOOLS_DIR))

try:
    from PIL import Image, ImageDraw

    HAS_PIL = True
except ImportError:  # pragma: no cover - stdlib-only interpreter path
    HAS_PIL = False

if HAS_PIL:
    import make_icon as mi  # noqa: E402


# ---------------------------------------------------------------------------
# 合成图片夹具
# ---------------------------------------------------------------------------

def solid_mark(
    rect: tuple[int, int, int, int] = (336, 336, 688, 688),
    color: tuple[int, int, int, int] = (80, 110, 255, 255),
    size: int = 1024,
) -> "Image.Image":
    """一张 1024x1024 透明 RGBA 图，中间画一个不透明矩形作为“标记”。"""
    image = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    ImageDraw.Draw(image).rectangle(rect, fill=color)
    return image


def write_check_fixture(root: Path, front_mark: "Image.Image") -> None:
    """在临时仓库里写出 make_icon --check 需要的全部资产。"""
    drawable = root / "app" / "src" / "main" / "res" / "drawable"
    store = root / "store"
    drawable.mkdir(parents=True, exist_ok=True)
    store.mkdir(parents=True, exist_ok=True)

    # layer_0：真实的 R1001 不透明内切圆背景（满足 alpha==255 红线）。
    mi.build_background_layer(mi.hex_rgb("#2E5BFF")).save(
        drawable / "icon_3d_layer_0.png", format="PNG"
    )
    # layer_1：真实的单一品牌玻璃卡片。
    mi.build_card_layer(mi.hex_rgb("#2E5BFF")).save(
        drawable / "icon_3d_layer_1.png", format="PNG"
    )
    # layer_2：被测的前端标记。
    front_mark.save(drawable / "icon_3d_layer_2.png", format="PNG")

    # store/icon-1024.jpg：合法 1024x1024 JPEG。
    jpg = Image.new("RGB", (mi.SIZE, mi.SIZE), (214, 228, 255))
    jpg.save(store / "icon-1024.jpg", format="JPEG", quality=90)


@unittest.skipUnless(HAS_PIL, "Pillow 未安装；按 store/README.md 建 .venv 并安装 pillow 后运行")
class AlphaBboxTests(unittest.TestCase):
    def test_threshold_ignores_low_alpha_glow(self) -> None:
        image = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
        draw = ImageDraw.Draw(image)
        draw.rectangle((100, 100, 200, 200), fill=(255, 0, 0, 255))
        draw.rectangle((300, 300, 400, 400), fill=(0, 255, 0, 40))
        self.assertEqual(mi.alpha_bbox(image, threshold=128), (100, 100, 201, 201))
        # 低阈值下两块都被计入。
        bbox_low = mi.alpha_bbox(image, threshold=32)
        self.assertEqual(bbox_low, (100, 100, 401, 401))

    def test_empty_image_returns_none(self) -> None:
        image = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
        self.assertIsNone(mi.alpha_bbox(image))


@unittest.skipUnless(HAS_PIL, "Pillow 未安装；按 store/README.md 建 .venv 并安装 pillow 后运行")
class FitPlanGeometryTests(unittest.TestCase):
    # Mirrors mi.CARD_BOX (kept literal so the class body imports even when
    # Pillow is absent and the whole module is skipped).
    CARD = (224.0, 316.0, 800.0, 708.0)  # -> 576 x 392

    def test_default_square_mark_is_height_constrained_to_70_percent(self) -> None:
        # 模板内置四角星光的 alpha>=128 bbox 恰为 352x352。
        plan = mi.compute_fit_plan((336, 336, 688, 688), self.CARD)
        self.assertAlmostEqual(plan["scale"], 274.4 / 352.0, places=4)
        self.assertEqual(plan["target_size"], (274, 274))
        placed = plan["placed_box"]
        self.assertEqual(placed, (375, 375, 649, 649))
        margins = plan["margins"]
        self.assertEqual(plan["status"], "PASS")
        self.assertGreaterEqual(mi.min_margin_fraction(margins), 0.12)
        # 缩放后尺寸不得超过卡片的 70%。
        tw, th = plan["target_size"]
        self.assertLessEqual(tw, (self.CARD[2] - self.CARD[0]) * mi.MARK_FIT_FRACTION + 1)
        self.assertLessEqual(th, (self.CARD[3] - self.CARD[1]) * mi.MARK_FIT_FRACTION + 1)

    def test_full_bleed_mark_is_shrunk_inside_card(self) -> None:
        plan = mi.compute_fit_plan((0, 0, 1024, 1024), self.CARD)
        tw, th = plan["target_size"]
        self.assertLessEqual(tw, 404)
        self.assertLessEqual(th, 275)
        self.assertEqual(plan["status"], "PASS")
        self.assertGreaterEqual(mi.min_margin_fraction(plan["margins"]), 0.12)
        # 居中于卡片中心 (512, 512)。
        px0, py0, px1, py1 = plan["placed_box"]
        self.assertAlmostEqual((px0 + px1) / 2, 512, delta=1)
        self.assertAlmostEqual((py0 + py1) / 2, 512, delta=1)

    def test_wide_mark_is_width_constrained(self) -> None:
        # 824 x 124 的宽扁标记：宽度先撞到 70% 上限。
        plan = mi.compute_fit_plan((100, 450, 924, 574), self.CARD)
        tw, th = plan["target_size"]
        self.assertLessEqual(tw, 404)
        self.assertLessEqual(th, 275)
        self.assertGreater(tw, th * 3)  # 保持宽扁比例
        self.assertEqual(plan["status"], "PASS")
        self.assertGreaterEqual(mi.min_margin_fraction(plan["margins"]), 0.12)

    def test_tiny_mark_is_scaled_up_to_fit_target(self) -> None:
        plan = mi.compute_fit_plan((500, 500, 524, 524), self.CARD)
        self.assertGreater(plan["scale"], 1.0)
        self.assertEqual(plan["target_size"], (274, 274))
        self.assertEqual(plan["status"], "PASS")

    def test_centering_uses_card_center_not_canvas_center(self) -> None:
        offset_card = (100.0, 200.0, 700.0, 600.0)  # centre (400, 400)
        plan = mi.compute_fit_plan((0, 0, 100, 100), offset_card)
        px0, py0, px1, py1 = plan["placed_box"]
        self.assertAlmostEqual((px0 + px1) / 2, 400, delta=1)
        self.assertAlmostEqual((py0 + py1) / 2, 400, delta=1)


@unittest.skipUnless(HAS_PIL, "Pillow 未安装；按 store/README.md 建 .venv 并安装 pillow 后运行")
class MarginClassificationTests(unittest.TestCase):
    # Mirrors mi.CARD_BOX (literal for import-time safety without Pillow).
    CARD = (224.0, 316.0, 800.0, 708.0)

    def _status_for_bbox(self, bbox) -> str:
        return mi.margin_status(mi.side_margins(bbox, self.CARD))

    def test_comfortable_margins_pass(self) -> None:
        self.assertEqual(self._status_for_bbox((375, 375, 649, 649)), "PASS")

    def test_eight_to_twelve_percent_warns(self) -> None:
        # 上/下 padding 约 9.7%-10.0%，左右约 15%。
        self.assertEqual(self._status_for_bbox((312, 356, 713, 669)), "WARN")

    def test_small_padding_fails(self) -> None:
        # 左边距仅 6px / 576 ≈ 1.0%。
        self.assertEqual(self._status_for_bbox((230, 330, 794, 694)), "FAIL")

    def test_touching_card_edge_fails(self) -> None:
        # bbox 与卡片盒完全重合（padding == 0）。
        self.assertEqual(self._status_for_bbox((224, 316, 800, 708)), "FAIL")

    def test_overflowing_card_fails(self) -> None:
        self.assertEqual(self._status_for_bbox((200, 300, 824, 724)), "FAIL")

    def test_threshold_boundaries(self) -> None:
        margins = {"left": 0.08, "right": 0.2, "top": 0.2, "bottom": 0.2}
        self.assertEqual(mi.margin_status(margins), "WARN")
        margins["left"] = 0.12
        self.assertEqual(mi.margin_status(margins), "PASS")
        margins["left"] = 0.0799
        self.assertEqual(mi.margin_status(margins), "FAIL")


@unittest.skipUnless(HAS_PIL, "Pillow 未安装；按 store/README.md 建 .venv 并安装 pillow 后运行")
class FitMarkToCardImageTests(unittest.TestCase):
    def test_end_to_end_fitted_layer_remeasures_pass(self) -> None:
        source = solid_mark(rect=(300, 300, 724, 724))  # 424x424 大方块
        fitted, plan = mi.fit_mark_to_card(source)
        self.assertEqual(fitted.size, (mi.SIZE, mi.SIZE))
        self.assertEqual(plan["status"], "PASS")

        bbox = mi.alpha_bbox(fitted)
        self.assertIsNotNone(bbox)
        margins = mi.side_margins(bbox)
        self.assertEqual(mi.margin_status(margins), "PASS")
        self.assertGreaterEqual(mi.min_margin_fraction(margins), 0.12)
        cx = (bbox[0] + bbox[2]) / 2
        cy = (bbox[1] + bbox[3]) / 2
        self.assertAlmostEqual(cx, 512, delta=2)
        self.assertAlmostEqual(cy, 512, delta=2)

    def test_empty_source_raises(self) -> None:
        empty = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
        with self.assertRaises(ValueError):
            mi.fit_mark_to_card(empty)

    def test_fitted_layer_round_trips_through_png(self) -> None:
        source = solid_mark()
        fitted, _ = mi.fit_mark_to_card(source)
        with tempfile.TemporaryDirectory(prefix="make-icon-fit-") as tmp:
            path = Path(tmp) / "layer2.png"
            fitted.save(path, format="PNG")
            with Image.open(path) as reopened:
                self.assertEqual(reopened.size, (1024, 1024))
                self.assertIsNotNone(mi.alpha_bbox(reopened.convert("RGBA")))


@unittest.skipUnless(HAS_PIL, "Pillow 未安装；按 store/README.md 建 .venv 并安装 pillow 后运行")
class IconCheckCliTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory(prefix="make-icon-check-test-")
        self.root = Path(self._tmp.name) / "repo"
        self.root.mkdir()

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def _run_check_captured(self) -> tuple[int, str]:
        buf = io.StringIO()
        with redirect_stdout(buf):
            rc = mi.run_icon_check(self.root)
        return rc, buf.getvalue()

    def test_check_passes_for_auto_fitted_mark(self) -> None:
        fitted, _ = mi.fit_mark_to_card(solid_mark())
        write_check_fixture(self.root, fitted)
        rc, output = self._run_check_captured()
        self.assertEqual(rc, 0, msg=output)
        self.assertIn("check: OK", output)
        self.assertIn("-> PASS", output)
        # 实测数字必须打印出来。
        self.assertIn("card box:", output)
        self.assertIn("mark alpha>=128 bbox:", output)
        self.assertIn("side padding:", output)
        self.assertIn("minimum side padding:", output)
        self.assertIn("15.1%", output)  # 352px 方标按卡高约束后的最小边距

    def test_check_fails_for_overflowing_mark(self) -> None:
        write_check_fixture(self.root, solid_mark(rect=(100, 100, 924, 924)))
        rc, output = self._run_check_captured()
        self.assertEqual(rc, 1)
        self.assertIn("check: FAILED", output)
        self.assertIn("-> FAIL", output)
        self.assertIn("margin contract violated", output)
        self.assertIn("side padding:", output)

    def test_check_warns_in_band_but_returns_zero(self) -> None:
        write_check_fixture(self.root, solid_mark(rect=(312, 356, 712, 668)))
        rc, output = self._run_check_captured()
        self.assertEqual(rc, 0, msg=output)
        self.assertIn("-> WARN", output)
        self.assertIn("8%-12% band", output)
        self.assertIn("check: OK", output)

    def test_check_missing_assets_fails(self) -> None:
        rc, output = self._run_check_captured()
        self.assertEqual(rc, 1)
        self.assertIn("not found", output)

    def test_subprocess_cli_check_exit_codes(self) -> None:
        # 用当前解释器以 -I 子进程跑真实 CLI（本类仅在 Pillow 可用时运行，
        # 因此 sys.executable 是装了 Pillow 的 .venv 解释器）。
        fitted, _ = mi.fit_mark_to_card(solid_mark())
        write_check_fixture(self.root, fitted)
        good = subprocess.run(
            [sys.executable, "-I", str(TOOLS_DIR / "make_icon.py"),
             "--check", "--root", str(self.root)],
            capture_output=True, text=True, timeout=120,
        )
        self.assertEqual(good.returncode, 0, msg=good.stderr + good.stdout)
        self.assertIn("check: OK", good.stdout)

        write_check_fixture(self.root, solid_mark(rect=(100, 100, 924, 924)))
        bad = subprocess.run(
            [sys.executable, "-I", str(TOOLS_DIR / "make_icon.py"),
             "--check", "--root", str(self.root)],
            capture_output=True, text=True, timeout=120,
        )
        self.assertEqual(bad.returncode, 1)
        self.assertIn("check: FAILED", bad.stdout)


@unittest.skipUnless(HAS_PIL, "Pillow 未安装；按 store/README.md 建 .venv 并安装 pillow 后运行")
class RealStarterIconCheckTests(unittest.TestCase):
    """模板仓自己提交的图标资产必须通过新的边距检查（防止回归）。"""

    def test_committed_template_icon_passes_margin_check(self) -> None:
        layer2 = STARTER_ROOT / "app" / "src" / "main" / "res" / "drawable" / "icon_3d_layer_2.png"
        if not layer2.is_file():
            self.skipTest("starter icon assets not present")
        buf = io.StringIO()
        with redirect_stdout(buf):
            rc = mi.run_icon_check(STARTER_ROOT)
        output = buf.getvalue()
        self.assertEqual(rc, 0, msg=output)
        self.assertIn("check: OK", output)


if __name__ == "__main__":
    unittest.main(verbosity=2)
