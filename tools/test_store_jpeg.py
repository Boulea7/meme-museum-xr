#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
test_store_jpeg.py — tests for tools/store_jpeg.py (capture pipeline conversion).

Fixtures are synthesized with Pillow in temp directories; no network and no
real store assets are touched. When the active interpreter lacks Pillow (e.g.
the system python3 -I used by the repo checker), the whole module skips,
matching tools/test_make_icon.py. Run for real with the Pillow venv:

    ~/Developer/Personal/vibelab-starter/.venv/bin/python -I \
        -m unittest tools.test_store_jpeg -v
    # or:
    ~/Developer/Personal/vibelab-starter/.venv/bin/python -I \
        -m unittest discover -s tools -p 'test_*.py'
"""

from __future__ import annotations

import io
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

TOOLS_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(TOOLS_DIR))

try:
    from PIL import Image

    HAS_PIL = True
except ImportError:  # pragma: no cover - stdlib-only interpreter path
    HAS_PIL = False

if HAS_PIL:
    import store_jpeg as sj  # noqa: E402


@unittest.skipUnless(HAS_PIL, "Pillow is required for store_jpeg tests")
class StoreJpegTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory(prefix="mm-store-jpeg-")
        self.tmp = Path(self._tmp.name)

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def _make_png(self, size=(2560, 1440), *, rgba=False, with_exif=False):
        path = self.tmp / "frame.png"
        mode = "RGBA" if rgba else "RGB"
        img = Image.new(mode, size, (46, 125, 123, 255) if rgba else (46, 125, 123))
        # Add a few shapes so JPEG compression has real content.
        from PIL import ImageDraw

        d = ImageDraw.Draw(img)
        d.rectangle((100, 100, 900, 700), fill=(255, 210, 63, 255) if rgba else (255, 210, 63))
        d.ellipse((1200, 300, 2200, 1200), fill=(181, 83, 60, 255) if rgba else (181, 83, 60))
        if with_exif:
            exif = Image.Exif()
            exif[0x010F] = "MemeMuseumTest"  # Make tag
            img.save(path, format="PNG", exif=exif)
        else:
            img.save(path, format="PNG")
        return path

    def test_converts_to_expected_jpeg_size_and_no_exif(self):
        src = self._make_png()
        out = self.tmp / "detail-6.jpg"
        info = sj.convert_to_store_jpeg(src, out, expect_w=2560, expect_h=1440)

        self.assertTrue(out.is_file())
        self.assertEqual(info["size"], (2560, 1440))
        self.assertLessEqual(out.stat().st_size, 5 * 1024 * 1024)

        with Image.open(out) as check:
            self.assertEqual(check.format, "JPEG")
            self.assertEqual(check.size, (2560, 1440))
            # The store contract requires no EXIF/metadata block.
            self.assertEqual(dict(check.getexif()), {})

    def test_alpha_source_is_flattened_to_opaque_rgb(self):
        src = self._make_png(rgba=True)
        out = self.tmp / "alpha.jpg"
        sj.convert_to_store_jpeg(src, out)
        with Image.open(out) as check:
            self.assertEqual(check.mode, "RGB")
            self.assertEqual(dict(check.getexif()), {})

    def test_dimension_mismatch_is_rejected(self):
        src = self._make_png(size=(1280, 720))
        out = self.tmp / "wrong.jpg"
        with self.assertRaises(RuntimeError):
            sj.convert_to_store_jpeg(src, out, expect_w=2560, expect_h=1440)
        self.assertFalse(out.exists())

    def test_cli_main_success_and_bad_input_exit_code(self):
        src = self._make_png()
        out = self.tmp / "cli-detail.jpg"
        rc = sj.main([
            "--input", str(src), "--output", str(out),
            "--quality", "90", "--expect-w", "2560", "--expect-h", "1440",
        ])
        self.assertEqual(rc, 0)
        self.assertTrue(out.is_file())

        missing = self.tmp / "nope.png"
        bad_out = self.tmp / "bad.jpg"
        rc_bad = sj.main(["--input", str(missing), "--output", str(bad_out)])
        self.assertEqual(rc_bad, 1)

    def test_subprocess_runs_under_the_pillow_interpreter(self):
        # Exercises the exact invocation the capture script uses (with -I).
        src = self._make_png()
        out = self.tmp / "subprocess.jpg"
        proc = subprocess.run(
            [sys.executable, "-I", str(TOOLS_DIR / "store_jpeg.py"),
             "--input", str(src), "--output", str(out),
             "--expect-w", "2560", "--expect-h", "1440"],
            capture_output=True, text=True, timeout=60,
        )
        self.assertEqual(proc.returncode, 0, msg=proc.stderr)
        self.assertTrue(out.is_file())


if __name__ == "__main__":
    unittest.main()
