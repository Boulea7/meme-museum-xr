#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
test_vibelab_check.py — tools/vibelab_check.py 的 unittest 测试。

所有夹具仓库都在 tempfile 临时目录中生成，不依赖任何外部仓库或网络；
图片头用 struct/zlib 手工合成（不依赖 Pillow），APK 用 zipfile + 合成 ELF。

运行:
    python3 -I tools/test_vibelab_check.py
    python3 -I -m unittest discover -s tools -p 'test_*.py' -v
"""

from __future__ import annotations

import io
import json
import os
import struct
import subprocess
import sys
import tempfile
import time
import unittest
import zipfile
import zlib
from contextlib import redirect_stdout
from pathlib import Path
from unittest import mock

TOOLS_DIR = Path(__file__).resolve().parent
STARTER_ROOT = TOOLS_DIR.parent
sys.path.insert(0, str(TOOLS_DIR))

import vibelab_check as vc  # noqa: E402


# ---------------------------------------------------------------------------
# 合成媒体 / ELF / 夹具仓库
# ---------------------------------------------------------------------------

def make_png(width: int, height: int) -> bytes:
    """生成带正确 IHDR 尺寸与 CRC 的最小 PNG（无 IDAT 真实图像也能被头解析器读取）。"""
    def chunk(kind: bytes, data: bytes) -> bytes:
        return (
            struct.pack(">I", len(data))
            + kind
            + data
            + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)
        )

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)  # 8-bit RGB
    raw = b"".join(b"\x00" + b"\x00" * (width * 3) for _ in range(height))
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(raw, 9))
        + chunk(b"IEND", b"")
    )


def make_jpeg(width: int, height: int) -> bytes:
    """生成含 APP0 + SOF0（指定宽高）+ EOI 的最小 JPEG 头字节。"""
    app0_payload = b"JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00"
    app0 = b"\xff\xe0" + struct.pack(">H", len(app0_payload) + 2) + app0_payload
    sof_payload = (
        bytes([8])                      # precision
        + struct.pack(">HH", height, width)
        + bytes([3])                    # num components
        + bytes([1, 0x11, 0x00])        # component 1
        + bytes([2, 0x11, 0x00])        # component 2
        + bytes([3, 0x11, 0x00])        # component 3
    )
    sof0 = b"\xff\xc0" + struct.pack(">H", len(sof_payload) + 2) + sof_payload
    return b"\xff\xd8" + app0 + sof0 + b"\xff\xd9"


def make_elf64(align: int, machine: int = 183) -> bytes:
    """生成含单个 PT_LOAD（p_align=align）的最小 ELF64 小端字节。"""
    ident = b"\x7fELF" + bytes([2, 1, 1, 0]) + b"\x00" * 8
    ehdr = bytearray(64)
    ehdr[0:16] = ident
    struct.pack_into("<H", ehdr, 16, 3)          # e_type = ET_DYN
    struct.pack_into("<H", ehdr, 18, machine)   # e_machine = EM_AARCH64
    struct.pack_into("<I", ehdr, 20, 1)          # e_version
    struct.pack_into("<Q", ehdr, 32, 64)         # e_phoff
    struct.pack_into("<H", ehdr, 52, 64)         # e_ehsize
    struct.pack_into("<H", ehdr, 54, 56)         # e_phentsize
    struct.pack_into("<H", ehdr, 56, 1)           # e_phnum
    phdr = bytearray(56)
    struct.pack_into("<I", phdr, 0, 1)           # p_type = PT_LOAD
    struct.pack_into("<I", phdr, 4, 5)           # p_flags = R+X
    struct.pack_into("<Q", phdr, 8, 0)           # p_offset
    struct.pack_into("<Q", phdr, 16, 0)          # p_vaddr
    struct.pack_into("<Q", phdr, 24, 0)          # p_paddr
    struct.pack_into("<Q", phdr, 32, 120)        # p_filesz
    struct.pack_into("<Q", phdr, 40, 120)        # p_memsz
    struct.pack_into("<Q", phdr, 48, align)      # p_align
    return bytes(ehdr) + bytes(phdr)


VALID_YAML = """\
app:
  id: null
  name: "Fixture App"
  slogan: "A tiny fixture repository for checker tests."
  description: |
    Fixture description with enough text to pass limits.
    - first verified capability
    - second verified capability
  tags:
    - vibelab_server_vibe_app_tag_utility
  category: application
  icon: store/icon-1024.png
  landscape: store/poster-2560x1440.jpg
  detail_images:
    - store/detail-1.jpg
  videos: []
version:
  name: "1.0.0"
  notes: |
    Initial fixture release notes.
build:
  repo_url: https://github.com/example/fixture-app
  repo_visibility: public
  tech_stack: android_spatial
  ai_tool: "Claude Code"
  ai_model: "fixture-test-model-1"
  features:
    - controller_support
  teammates: []
  working_dir: "."
  command: "./gradlew assembleRelease"
  apk_path: "app/build/outputs/apk/release/app-release-unsigned.apk"
  abi:
    - "arm64-v8a"
  min_sdk: 32
  compile_sdk: 35
  target_sdk: 35
  page_size_kb: 16
spatial:
  sdk: "com.pico.spatial:bom:6.3.4"
  icon_spec: "PXRC-Package-R1001"
  experimental_api: true
  containers:
    - id: "MainPlanarWindow"
      form: planar
"""

SETTINGS_KTS = """\
pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
        maven { url = uri("https://artifact.bytedance.com/repository/Volcengine") }
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
        maven { url = uri("https://artifact.bytedance.com/repository/Volcengine") }
    }
}
rootProject.name = "FixtureApp"
include(":app")
"""

ROOT_BUILD_KTS = """\
plugins {
    alias(libs.plugins.android.application) apply false
    alias(libs.plugins.kotlin.android) apply false
}
"""

APP_BUILD_KTS = """\
plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
}

android {
    namespace = "com.example.fixtureapp"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.example.fixtureapp"
        minSdk = 32
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
        ndk { abiFilters.add("arm64-v8a") }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }

    packaging {
        jniLibs {
            useLegacyPackaging = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_11
        targetCompatibility = JavaVersion.VERSION_11
    }
    kotlinOptions {
        jvmTarget = "11"
    }
}

dependencies {
    implementation(platform(libs.spatial.bom))
}
"""

CATALOG_TOML = """\
[versions]
agp = "8.13.2"
kotlin = "2.1.20"
spatialBom = "6.3.4"

[libraries]
spatial-bom = { group = "com.pico.spatial", name = "bom", version.ref = "spatialBom" }

[plugins]
android-application = { id = "com.android.application", version.ref = "agp" }
kotlin-android = { id = "org.jetbrains.kotlin.android", version.ref = "kotlin" }
"""

WRAPPER_PROPS = """\
distributionBase=GRADLE_USER_HOME
distributionPath=wrapper/dists
distributionUrl=https\\://services.gradle.org/distributions/gradle-8.13-bin.zip
networkTimeout=10000
validateDistributionUrl=true
zipStoreBase=GRADLE_USER_HOME
zipStorePath=wrapper/dists
"""

GITIGNORE = """\
build/
.gradle/
local.properties
*.keystore
*.jks
__pycache__/
"""


def write_valid_fixture(root: Path) -> Path:
    """在 root 下生成一个应全部通过（除可选 WARN）的最小合法仓库。"""
    (root / "app").mkdir(parents=True)
    (root / "gradle" / "wrapper").mkdir(parents=True)
    (root / "gradle").mkdir(exist_ok=True)
    (root / "store").mkdir(parents=True)

    (root / "settings.gradle.kts").write_text(SETTINGS_KTS, encoding="utf-8")
    (root / "build.gradle.kts").write_text(ROOT_BUILD_KTS, encoding="utf-8")
    (root / "gradle.properties").write_text(
        "org.gradle.jvmargs=-Xmx2048m\nandroid.useAndroidX=true\n", encoding="utf-8")
    (root / "gradle" / "libs.versions.toml").write_text(CATALOG_TOML, encoding="utf-8")
    (root / "gradle" / "wrapper" / "gradle-wrapper.properties").write_text(WRAPPER_PROPS, encoding="utf-8")
    (root / "gradle" / "wrapper" / "gradle-wrapper.jar").write_bytes(b"PK\x03\x04dummy-wrapper-jar")
    gradlew = root / "gradlew"
    gradlew.write_text("#!/bin/sh\nexit 0\n", encoding="utf-8")
    gradlew.chmod(0o755)
    (root / "gradlew.bat").write_text("@echo off\r\nexit /b 0\r\n", encoding="utf-8")
    (root / ".gitignore").write_text(GITIGNORE, encoding="utf-8")
    (root / "app" / "build.gradle.kts").write_text(APP_BUILD_KTS, encoding="utf-8")
    (root / "vibelab.yaml").write_text(VALID_YAML, encoding="utf-8")

    (root / "store" / "icon-1024.png").write_bytes(make_png(1024, 1024))
    (root / "store" / "poster-2560x1440.jpg").write_bytes(make_jpeg(2560, 1440))
    (root / "store" / "detail-1.jpg").write_bytes(make_jpeg(2560, 1440))
    return root


def statuses(rep: vc.Report, fid: str) -> list[vc.Finding]:
    return [f for f in rep.findings if f.id == fid]


def messages(rep: vc.Report, fid: str, status: str | None = None) -> list[str]:
    out = []
    for f in rep.findings:
        if f.id == fid and (status is None or f.status == status):
            out.append(f.message)
    return out


class FixtureTestCase(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory(prefix="vibelab-check-test-")
        self.root = Path(self._tmp.name) / "repo"
        self.root.mkdir()
        write_valid_fixture(self.root)

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def run_check(self, apk: Path | None = None) -> vc.Report:
        return vc.run_checks(self.root, apk)

    def test_valid_fixture_has_no_fail(self) -> None:
        rep = self.run_check()
        fails = [f for f in rep.findings if f.status == "FAIL"]
        self.assertEqual(fails, [], msg="\n".join(f"[{f.id}] {f.message}" for f in fails))
        self.assertEqual(rep.counts()["FAIL"], 0)
        # 关键检查项都应出现 PASS
        for fid in ("repo_shape", "forbidden", "wrapper", "agp", "sdk", "abi",
                    "legacy_packaging", "package_name", "manifest", "media",
                    "placeholder", "ai_fields"):
            self.assertTrue(any(f.id == fid and f.status == "PASS" for f in rep.findings),
                            msg=f"缺少 {fid} 的 PASS 结论")

    def test_json_cli_main(self) -> None:
        buf = io.StringIO()
        with redirect_stdout(buf):
            rc = vc.main([str(self.root), "--json"])
        self.assertEqual(rc, 0)
        payload = json.loads(buf.getvalue())
        self.assertEqual(payload["verdict"], "pass")
        self.assertEqual(payload["summary"]["FAIL"], 0)
        self.assertIn("findings", payload)

    def _write_fake_apk_at_yaml_path(self) -> Path:
        apk_dir = self.root / "app" / "build" / "outputs" / "apk" / "release"
        apk_dir.mkdir(parents=True, exist_ok=True)
        apk = apk_dir / "app-release-unsigned.apk"
        with zipfile.ZipFile(apk, "w") as zf:
            zf.writestr("lib/arm64-v8a/libgood.so", make_elf64(0x4000))
        return apk

    def test_bare_check_auto_detects_built_apk(self) -> None:
        # 构建后即使不传 --apk，默认命令也应自动探测 vibelab.yaml build.apk_path
        apk = self._write_fake_apk_at_yaml_path()
        with mock.patch.object(vc, "find_zipalign", return_value=None):
            rep = self.run_check()
        self.assertIsNotNone(rep.apk)
        self.assertEqual(rep.apk, apk.resolve())
        native = [f for f in rep.findings if f.id == "apk_native_align"]
        self.assertEqual(len(native), 1)
        self.assertEqual(native[0].status, "PASS", msg=native[0].message)
        self.assertFalse(rep.has_fail, msg="\n".join(
            f"[{f.id}] {f.status} {f.message}"
            for f in rep.findings if f.status == "FAIL"))

    def test_cli_bare_json_reports_auto_detected_apk(self) -> None:
        apk = self._write_fake_apk_at_yaml_path()
        buf = io.StringIO()
        with mock.patch.object(vc, "find_zipalign", return_value=None):
            with redirect_stdout(buf):
                rc = vc.main([str(self.root), "--json"])
        self.assertEqual(rc, 0)
        payload = json.loads(buf.getvalue())
        self.assertEqual(payload["verdict"], "pass")
        self.assertIsNotNone(payload["apk"])
        self.assertEqual(Path(payload["apk"]), apk.resolve())

    def test_subprocess_runs_under_python_isolated_mode(self) -> None:
        """以 python3 -I 子进程运行，证明仅依赖标准库且隔离模式可用。"""
        checker = TOOLS_DIR / "vibelab_check.py"
        proc = subprocess.run(
            [sys.executable, "-I", str(checker), str(self.root), "--json"],
            capture_output=True, text=True, timeout=120,
        )
        self.assertEqual(proc.returncode, 0, msg=proc.stderr)
        payload = json.loads(proc.stdout)
        self.assertEqual(payload["verdict"], "pass")

    def test_missing_path_returns_2(self) -> None:
        rc = vc.main([str(Path(self._tmp.name) / "does-not-exist")])
        self.assertEqual(rc, 2)

    def test_maven_local_is_fail(self) -> None:
        app_build = self.root / "app" / "build.gradle.kts"
        app_build.write_text(app_build.read_text(encoding="utf-8") + "\nmavenLocal()\n",
                             encoding="utf-8")
        rep = self.run_check()
        self.assertTrue(any("mavenLocal" in m for m in messages(rep, "forbidden", "FAIL")))
        self.assertTrue(rep.has_fail)

    def test_keystore_file_is_fail(self) -> None:
        (self.root / "app" / "release.jks").write_bytes(b"fake-keystore")
        rep = self.run_check()
        self.assertTrue(any("release.jks" in m for m in messages(rep, "forbidden", "FAIL")))

    def test_storefile_in_gradle_is_fail(self) -> None:
        app_build = self.root / "app" / "build.gradle.kts"
        app_build.write_text(
            app_build.read_text(encoding="utf-8")
            + '\nsigningConfigs { release { storeFile = file("release.jks") } }\n',
            encoding="utf-8")
        rep = self.run_check()
        self.assertTrue(any("storeFile" in m or "keystore" in m.lower()
                            for m in messages(rep, "forbidden", "FAIL")))

    def test_node_step_in_gradle_is_fail(self) -> None:
        app_build = self.root / "app" / "build.gradle.kts"
        app_build.write_text(
            app_build.read_text(encoding="utf-8")
            + '\ntasks.register("buildWeb", Exec) { commandLine "node", "build.js" }\n',
            encoding="utf-8")
        rep = self.run_check()
        self.assertTrue(any("Node" in m or "node" in m for m in messages(rep, "forbidden", "FAIL")))

    def test_org_gradle_java_home_is_fail(self) -> None:
        gp = self.root / "gradle.properties"
        gp.write_text(gp.read_text(encoding="utf-8") + "org.gradle.java.home=/opt/jdk17\n",
                      encoding="utf-8")
        rep = self.run_check()
        self.assertTrue(any("org.gradle.java.home" in m for m in messages(rep, "forbidden", "FAIL")))

    def test_local_properties_untracked_warn_then_tracked_fail(self) -> None:
        lp = self.root / "local.properties"
        lp.write_text("sdk.dir=/Users/tester/Library/Android/sdk\n", encoding="utf-8")
        rep = self.run_check()
        warns = messages(rep, "forbidden", "WARN")
        self.assertTrue(any("local.properties" in m for m in warns), msg=str(warns))
        self.assertFalse(any("local.properties" in m for m in messages(rep, "forbidden", "FAIL")))

        # git init + 暂存即进入索引，`git ls-files` 会视为已跟踪（无需 commit，
        # 也避免触发本机全局 git 身份守卫）。
        subprocess.run(["git", "init", "-q"], cwd=self.root, check=True, timeout=30)
        # 夹具 .gitignore 已忽略 local.properties；用 -f 模拟“仍被纳入版本控制”的违规状态。
        subprocess.run(["git", "add", "-f", "local.properties"], cwd=self.root, check=True, timeout=30)

        rep2 = self.run_check()
        self.assertTrue(any("local.properties" in m for m in messages(rep2, "forbidden", "FAIL")))

    def test_unconditional_release_debug_signing_warns(self) -> None:
        app_build = self.root / "app" / "build.gradle.kts"
        text = app_build.read_text(encoding="utf-8")
        text = text.replace(
            "        release {\n            isMinifyEnabled = false\n        }",
            "        release {\n            isMinifyEnabled = false\n"
            "            signingConfig = signingConfigs.getByName(\"debug\")\n        }",
        )
        app_build.write_text(text, encoding="utf-8")
        rep = self.run_check()
        self.assertTrue(any("signingConfig" in m for m in messages(rep, "forbidden", "WARN")))

    def test_wrapper_version_wrong_is_fail(self) -> None:
        props = self.root / "gradle" / "wrapper" / "gradle-wrapper.properties"
        props.write_text(WRAPPER_PROPS.replace("gradle-8.13-bin.zip", "gradle-8.10.2-bin.zip"),
                         encoding="utf-8")
        rep = self.run_check()
        self.assertTrue(any("8.10.2" in m for m in messages(rep, "wrapper", "FAIL")))

    def test_agp_version_wrong_is_fail(self) -> None:
        cat = self.root / "gradle" / "libs.versions.toml"
        cat.write_text(cat.read_text(encoding="utf-8").replace('agp = "8.13.2"', 'agp = "8.7.3"'),
                       encoding="utf-8")
        rep = self.run_check()
        self.assertTrue(any("8.7.3" in m for m in messages(rep, "agp", "FAIL")))

    def test_sdk_out_of_range_is_fail(self) -> None:
        app_build = self.root / "app" / "build.gradle.kts"
        text = app_build.read_text(encoding="utf-8").replace("compileSdk = 35", "compileSdk = 34")
        app_build.write_text(text, encoding="utf-8")
        rep = self.run_check()
        self.assertTrue(any("compileSdk=34" in m for m in messages(rep, "sdk", "FAIL")))

    def test_legacy_packaging_true_is_fail(self) -> None:
        app_build = self.root / "app" / "build.gradle.kts"
        app_build.write_text(
            app_build.read_text(encoding="utf-8").replace(
                "useLegacyPackaging = false", "useLegacyPackaging = true"),
            encoding="utf-8")
        rep = self.run_check()
        self.assertTrue(any("useLegacyPackaging" in m for m in messages(rep, "legacy_packaging", "FAIL")))

    def test_extra_abi_is_fail(self) -> None:
        app_build = self.root / "app" / "build.gradle.kts"
        app_build.write_text(
            app_build.read_text(encoding="utf-8").replace(
                'abiFilters.add("arm64-v8a")',
                'abiFilters.add("arm64-v8a"); abiFilters.add("armeabi-v7a")'),
            encoding="utf-8")
        rep = self.run_check()
        self.assertTrue(any("armeabi-v7a" in m for m in messages(rep, "abi", "FAIL")))

    def test_two_application_modules_is_fail(self) -> None:
        (self.root / "feature" ).mkdir()
        (self.root / "feature" / "build.gradle.kts").write_text(APP_BUILD_KTS, encoding="utf-8")
        settings = self.root / "settings.gradle.kts"
        settings.write_text(
            settings.read_text(encoding="utf-8").replace('include(":app")', 'include(":app")\ninclude(":feature")'),
            encoding="utf-8")
        rep = self.run_check()
        self.assertTrue(any("2 个 com.android.application" in m for m in messages(rep, "repo_shape", "FAIL")))

    def test_bad_manifest_enums_and_limits(self) -> None:
        bad_yaml = """\
app:
  name: "{long_name}"
  slogan: "ok"
  description: "short"
  tags:
    - vibelab_server_vibe_app_tag_unknown_xyz
    - vibelab_server_vibe_app_tag_utility
  category: Games
  icon: store/icon-1024.png
  landscape: store/poster-2560x1440.jpg
  detail_images:
    - store/detail-1.jpg
version:
  name: "1.0.0"
  notes: "n"
build:
  repo_url: https://gitlab.com/example/fixture
  repo_visibility: secret
  tech_stack: android_spatial
  ai_tool: Claude Code
  ai_model: m1
  features:
    - microphone
    - controller_support
  teammates:
    - "a-very-long-teammate-name-over-twenty-chars"
"""
        long_name = "x" * 60
        bad_yaml = bad_yaml.replace('"{long_name}"', f'"{long_name}"')
        (self.root / "vibelab.yaml").write_text(bad_yaml, encoding="utf-8")
        rep = self.run_check()
        manifest_fail_msgs = "\n".join(messages(rep, "manifest", "FAIL"))
        for expected in ("超过上限 50", "非官方预设键", "去重后有 2 个键", "category='Games'",
                         "gitlab.com", "repo_visibility='secret'", "非法枚举 'microphone'",
                         "超过 CLI 上限 20"):
            self.assertIn(expected, manifest_fail_msgs, msg=f"未找到 {expected}\n{manifest_fail_msgs}")
        self.assertTrue(rep.has_fail)

    def test_placeholder_ai_warn_but_pass(self) -> None:
        yaml_text = VALID_YAML.replace(
            'ai_model: "fixture-test-model-1"',
            'ai_model: "TODO_REPLACE_WITH_YOUR_REAL_MODEL"',
        ).replace(
            '  notes: |\n    Initial fixture release notes.',
            '  notes: |\n    Initial fixture release notes.\n    TODO(创作者): 替换为真实更新说明。',
        )
        (self.root / "vibelab.yaml").write_text(yaml_text, encoding="utf-8")
        rep = self.run_check()
        self.assertFalse(rep.has_fail, msg="\n".join(
            f"[{f.id}] {f.message}" for f in rep.findings if f.status == "FAIL"))
        self.assertTrue(any("TODO_REPLACE" in m for m in messages(rep, "ai_fields", "WARN")))
        self.assertTrue(any("version.notes" in m for m in messages(rep, "placeholder", "WARN")))

    def test_missing_manifest_is_fail(self) -> None:
        (self.root / "vibelab.yaml").unlink()
        rep = self.run_check()
        self.assertTrue(any("未找到 vibelab.yaml" in m for m in messages(rep, "manifest", "FAIL")))

    def test_media_wrong_dimensions_is_fail(self) -> None:
        # 用 1920x1080 PNG 覆盖声称 2560x1440 的 JPG 路径
        (self.root / "store" / "poster-2560x1440.jpg").write_bytes(make_png(1920, 1080))
        rep = self.run_check()
        media_fails = "\n".join(messages(rep, "media", "FAIL"))
        self.assertIn("1920x1080", media_fails)
        self.assertIn("2560x1440", media_fails)

    def test_media_missing_file_is_fail(self) -> None:
        (self.root / "store" / "detail-1.jpg").unlink()
        rep = self.run_check()
        media_fails = "\n".join(messages(rep, "media", "FAIL"))
        self.assertIn("detail-1.jpg", media_fails)
        self.assertIn("文件不存在", media_fails)

    def test_rules_json_is_loaded(self) -> None:
        rules = vc.load_rules(TOOLS_DIR, self.root)
        self.assertEqual(rules.get("schema_version"), "1.0.0")
        keys = [t["key"] for t in rules["enums"]["tags_preset_keys"]]
        self.assertIn("vibelab_server_vibe_app_tag_utility", keys)
        self.assertIn("controller_support", [f["key"] for f in rules["enums"]["features"]])


class ImageHeaderTests(unittest.TestCase):
    def test_synthetic_png_dimensions(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "a.png"
            p.write_bytes(make_png(1024, 1024))
            info = vc.read_image_header(p)
            self.assertEqual(info, {"format": "png", "width": 1024, "height": 1024})
            p2 = Path(tmp) / "b.png"
            p2.write_bytes(make_png(2560, 1440))
            self.assertEqual(vc.read_image_header(p2)["width"], 2560)

    def test_synthetic_jpeg_dimensions(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "a.jpg"
            p.write_bytes(make_jpeg(2560, 1440))
            info = vc.read_image_header(p)
            self.assertEqual(info, {"format": "jpeg", "width": 2560, "height": 1440})
            p2 = Path(tmp) / "b.jpg"
            p2.write_bytes(make_jpeg(1024, 1024))
            self.assertEqual(vc.read_image_header(p2), {"format": "jpeg", "width": 1024, "height": 1024})

    @unittest.skipUnless((STARTER_ROOT / "store" / "icon-1024.jpg").is_file(),
                         "starter store media not present")
    def test_real_starter_media_headers(self) -> None:
        self.assertEqual(vc.read_image_header(STARTER_ROOT / "store" / "icon-1024.jpg"),
                         {"format": "jpeg", "width": 1024, "height": 1024})
        self.assertEqual(vc.read_image_header(STARTER_ROOT / "store" / "poster-2560x1440.jpg"),
                         {"format": "jpeg", "width": 2560, "height": 1440})
        self.assertEqual(vc.read_image_header(STARTER_ROOT / "store" / "detail-1.jpg"),
                         {"format": "jpeg", "width": 2560, "height": 1440})
        self.assertEqual(vc.read_image_header(STARTER_ROOT / "store" / "square-poster-1024.jpg"),
                         {"format": "jpeg", "width": 1024, "height": 1024})


class YamlParserTests(unittest.TestCase):
    def test_subset_features(self) -> None:
        text = """\
# 顶层注释
app:
  name: "Hello: World"   # 行内注释
  count: 3
  ok: true
  nothing: null
  tags:
    - alpha
    - beta
  flow: [a, b, "c,d"]
  block: |
    line one
    line two
  folded: >-
    wrapped
    words
    - item
  nested:
    - id: "A"
      form: planar
    - id: B
      form: stage
"""
        d = vc.yaml_loads(text)
        self.assertEqual(d["app"]["name"], "Hello: World")
        self.assertEqual(d["app"]["count"], 3)
        self.assertIs(d["app"]["ok"], True)
        self.assertIsNone(d["app"]["nothing"])
        self.assertEqual(d["app"]["tags"], ["alpha", "beta"])
        self.assertEqual(d["app"]["flow"], ["a", "b", "c,d"])
        self.assertEqual(d["app"]["block"], "line one\nline two\n")
        self.assertEqual(d["app"]["folded"], "wrapped words - item")
        self.assertEqual(d["app"]["nested"][0], {"id": "A", "form": "planar"})
        self.assertEqual(d["app"]["nested"][1], {"id": "B", "form": "stage"})

    def test_real_starter_manifest_parses(self) -> None:
        # This copy of the authoritative Vibe Lab checker test suite lives in
        # the Meme Museum repository, so the real-manifest assertions target
        # this project's vibelab.yaml (the generic fixture tests above are the
        # unchanged v1.2.0 baseline).
        p = STARTER_ROOT / "vibelab.yaml"
        if not p.is_file():
            self.skipTest("vibelab.yaml not present")
        d = vc.yaml_loads(p.read_text(encoding="utf-8"))
        self.assertEqual(d["app"]["name"], "抽象名画馆 · 黄团修复师")
        self.assertEqual(d["app"]["tags"], ["vibelab_server_vibe_app_tag_casual_puzzle"])
        self.assertEqual(d["build"]["features"], ["controller_support"])
        self.assertTrue(d["app"]["description"].startswith("【PICO Space Program 参赛作品】"))
        self.assertEqual(d["build"]["ai_model"], "Claude Opus 5.5")
        self.assertEqual(d["spatial"]["containers"][0]["id"], "MainPlanarWindow")


class ElfAndApkTests(unittest.TestCase):
    def test_elf_alignment_parser(self) -> None:
        self.assertEqual(vc.elf_load_alignments(make_elf64(0x1000)), [0x1000])
        self.assertEqual(vc.elf_load_alignments(make_elf64(0x4000)), [0x4000])
        self.assertIsNone(vc.elf_load_alignments(b"not an elf file at all"))

    def _fake_apk(self, tmp: Path, libs: dict[str, bytes]) -> Path:
        apk = tmp / "fake.apk"
        with zipfile.ZipFile(apk, "w") as zf:
            for name, data in libs.items():
                zf.writestr(name, data)
        return apk

    def test_apk_native_alignment_detects_bad_align(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            apk = self._fake_apk(tmp_path, {
                "lib/arm64-v8a/libbad.so": make_elf64(0x1000),
                "lib/arm64-v8a/libgood.so": make_elf64(0x4000),
            })
            rules = vc.load_rules(TOOLS_DIR, tmp_path)
            rep = vc.Report(tmp_path, rules, apk)
            with mock.patch.object(vc, "find_zipalign", return_value=None):
                vc.check_apk(rep)
            native = [f for f in rep.findings if f.id == "apk_native_align"]
            self.assertEqual(len(native), 1)
            self.assertEqual(native[0].status, "FAIL")
            self.assertIn("libbad.so", native[0].message)
            self.assertIn("0x1000", native[0].message)
            size = [f for f in rep.findings if f.id == "apk_size"][0]
            self.assertEqual(size.status, "PASS")

    def test_apk_native_alignment_passes_good(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            apk = self._fake_apk(tmp_path, {
                "lib/arm64-v8a/libgood.so": make_elf64(0x4000),
            })
            rules = vc.load_rules(TOOLS_DIR, tmp_path)
            rep = vc.Report(tmp_path, rules, apk)
            with mock.patch.object(vc, "find_zipalign", return_value=None):
                vc.check_apk(rep)
            native = [f for f in rep.findings if f.id == "apk_native_align"][0]
            self.assertEqual(native.status, "PASS", msg=native.message)
            self.assertIn("0x4000", native.message)

    def test_apk_extra_abi_detected(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            apk = self._fake_apk(tmp_path, {
                "lib/arm64-v8a/libx.so": make_elf64(0x4000),
                "lib/armeabi-v7a/liby.so": make_elf64(0x4000, machine=40),
            })
            rules = vc.load_rules(TOOLS_DIR, tmp_path)
            rep = vc.Report(tmp_path, rules, apk)
            with mock.patch.object(vc, "find_zipalign", return_value=None):
                vc.check_apk(rep)
            native = [f for f in rep.findings if f.id == "apk_native_align"][0]
            self.assertEqual(native.status, "FAIL")
            self.assertIn("armeabi-v7a", native.message)

    @unittest.skipUnless(
        (STARTER_ROOT / "app" / "build" / "outputs" / "apk" / "release" / "app-release-unsigned.apk").is_file(),
        "starter release APK not built")
    def test_real_starter_apk_passes_alignment(self) -> None:
        apk = STARTER_ROOT / "app" / "build" / "outputs" / "apk" / "release" / "app-release-unsigned.apk"
        rules = vc.load_rules(TOOLS_DIR, STARTER_ROOT)
        rep = vc.Report(STARTER_ROOT, rules, apk)
        vc.check_apk(rep)
        za = [f for f in rep.findings if f.id == "apk_zipalign"][0]
        na = [f for f in rep.findings if f.id == "apk_native_align"][0]
        sz = [f for f in rep.findings if f.id == "apk_size"][0]
        self.assertEqual(za.status, "PASS", msg=za.message + za.hint)
        self.assertEqual(na.status, "PASS", msg=na.message + na.hint)
        self.assertEqual(sz.status, "PASS", msg=sz.message)


class AutoDetectApkTests(unittest.TestCase):
    def test_prefers_yaml_apk_path(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            apk = root / "custom" / "out.apk"
            apk.parent.mkdir(parents=True)
            apk.write_bytes(b"PK\x03\x04")
            data = {"build": {"apk_path": "custom/out.apk"}}
            self.assertEqual(vc.auto_detect_apk(root, data), apk.resolve())

    def test_falls_back_to_standard_release_unsigned(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            apk = root / "app" / "build" / "outputs" / "apk" / "release" / "app-release-unsigned.apk"
            apk.parent.mkdir(parents=True)
            apk.write_bytes(b"PK\x03\x04")
            self.assertEqual(vc.auto_detect_apk(root, {}), apk.resolve())

    def test_missing_yaml_path_falls_back_to_debug_glob(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            apk = root / "app" / "build" / "outputs" / "apk" / "debug" / "app-debug.apk"
            apk.parent.mkdir(parents=True)
            apk.write_bytes(b"PK\x03\x04")
            data = {"build": {"apk_path":
                              "app/build/outputs/apk/release/app-release-unsigned.apk"}}
            self.assertEqual(vc.auto_detect_apk(root, data), apk.resolve())

    def test_returns_none_when_no_apk(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.assertIsNone(vc.auto_detect_apk(root, None))
            self.assertIsNone(vc.auto_detect_apk(root, {}))
            self.assertIsNone(vc.auto_detect_apk(root, {"build": {}}))
            self.assertIsNone(vc.auto_detect_apk(root, {"build": {"apk_path": "nope.apk"}}))


class ApkStalenessTests(unittest.TestCase):
    """apk_stale：APK mtime 与源码输入/HEAD 时间的时效比较。"""

    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory(prefix="vibelab-stale-test-")
        self.root = Path(self._tmp.name) / "repo"
        self.root.mkdir()
        write_valid_fixture(self.root)
        self.apk_dir = self.root / "app" / "build" / "outputs" / "apk" / "release"
        self.apk_dir.mkdir(parents=True, exist_ok=True)
        self.apk = self.apk_dir / "app-release-unsigned.apk"
        with zipfile.ZipFile(self.apk, "w") as zf:
            zf.writestr("lib/arm64-v8a/libgood.so", make_elf64(0x4000))

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def _run_check(self) -> vc.Report:
        with mock.patch.object(vc, "find_zipalign", return_value=None):
            return vc.run_checks(self.root)

    def _staleness(self, rep: vc.Report) -> list[vc.Finding]:
        return [f for f in rep.findings if f.id == "apk_stale"]

    def _set_watched_times(self, ts: float) -> None:
        """把 STALENESS_SOURCE_PATHS 中存在的文件（含 app/src 递归）mtime 设为 ts。"""
        for rel in vc.STALENESS_SOURCE_PATHS:
            target = self.root / rel
            if target.is_file():
                os.utime(target, (ts, ts))
            elif target.is_dir():
                for dirpath, _dirnames, filenames in os.walk(target):
                    for name in filenames:
                        fp = Path(dirpath) / name
                        os.utime(fp, (ts, ts))

    def test_fresh_apk_reports_pass(self) -> None:
        # 源码输入先落盘（旧），APK 刚构建（新）-> apk_stale PASS。
        now = time.time()
        self._set_watched_times(now - 1000)
        os.utime(self.apk, (now, now))
        rep = self._run_check()
        findings = self._staleness(rep)
        self.assertEqual(len(findings), 1)
        self.assertEqual(findings[0].status, "PASS", msg=findings[0].message)
        self.assertIn("同步", findings[0].message)
        self.assertFalse(any(f.status == "WARN" for f in findings))

    def test_stale_apk_reports_warn_with_times_and_rebuild_command(self) -> None:
        # APK 比所有源码输入旧 1 小时以上 -> WARN，含两个本地时间戳与重建命令。
        now = time.time()
        self._set_watched_times(now - 1000)
        old_apk = now - 5000
        os.utime(self.apk, (old_apk, old_apk))
        rep = self._run_check()
        findings = self._staleness(rep)
        self.assertEqual(len(findings), 1)
        finding = findings[0]
        self.assertEqual(finding.status, "WARN", msg=finding.message)
        self.assertFalse(rep.has_fail)
        self.assertEqual(rep.counts()["FAIL"], 0)
        # 两个本地时间戳（YYYY-MM-DD HH:MM:SS）都出现在消息里
        self.assertIn("APK 时间：", finding.message)
        self.assertIn("最新源码：", finding.message)
        self.assertRegex(finding.message, r"APK 时间：\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}")
        self.assertRegex(finding.message, r"最新源码：\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}")
        self.assertIn("本地时间", finding.message)
        # 修复建议给出模板文档的 release 构建命令
        self.assertIn("./gradlew assembleRelease", finding.hint)
        self.assertIn("app-release-unsigned.apk", finding.hint)

    def test_missing_git_falls_back_to_filesystem_mtimes(self) -> None:
        # 夹具目录不是 git 仓：时间收集必须回退到文件系统 mtime。
        ts, label = vc.newest_source_input_time(self.root, vc.STALENESS_SOURCE_PATHS)
        self.assertIsNotNone(ts)
        self.assertIn("文件系统", label)

        # 把 vibelab.yaml 改成未来时间，APK 保持当前时间 -> 仅靠文件系统也能判 stale。
        future = time.time() + 3600
        os.utime(self.root / "vibelab.yaml", (future, future))
        rep = self._run_check()
        findings = self._staleness(rep)
        self.assertEqual(len(findings), 1)
        self.assertEqual(findings[0].status, "WARN", msg=findings[0].message)
        self.assertIn("文件系统源输入 vibelab.yaml", findings[0].message)

    def test_git_repo_includes_head_commit_time(self) -> None:
        # git 仓：HEAD 提交时间（固定为 2030 年）晚于 2026 年的 APK 与源文件，
        # 即使 APK 比工作区源文件新，也必须因 HEAD 时间给出 WARN。
        subprocess.run(["git", "init", "-q"], cwd=self.root, check=True, timeout=30)
        subprocess.run(["git", "add", "-A"], cwd=self.root, check=True, timeout=30)
        future_date = "2030-01-01T00:00:00 +0800"
        # 不覆盖 GIT_AUTHOR/COMMITTER 身份：本机有全局 Git 身份守卫，要求使用
        # 个人身份；CI 临时仓若无身份则跳过本用例（git 分支另有函数级覆盖）。
        git_env = dict(os.environ,
                       GIT_AUTHOR_DATE=future_date,
                       GIT_COMMITTER_DATE=future_date)
        try:
            subprocess.run(["git", "commit", "-q", "-m", "fixture commit"],
                           cwd=self.root, check=True, timeout=30, env=git_env,
                           capture_output=True, text=True)
        except subprocess.CalledProcessError as exc:
            self.skipTest(f"临时 git 仓无法提交（环境无可用 git 身份）：{exc.stderr or exc}")
        now = time.time()
        os.utime(self.apk, (now, now))
        ts, label = vc.newest_source_input_time(self.root, vc.STALENESS_SOURCE_PATHS)
        self.assertIsNotNone(ts)
        self.assertIn("HEAD 提交时间", label)
        rep = self._run_check()
        findings = self._staleness(rep)
        self.assertEqual(len(findings), 1)
        self.assertEqual(findings[0].status, "WARN", msg=findings[0].message)
        self.assertIn("HEAD 提交时间", findings[0].message)

    def test_missing_apk_adds_no_staleness_message(self) -> None:
        # APK 不存在时保持既有行为：不追加 apk_stale 消息。
        self.apk.unlink()
        rep = self._run_check()
        self.assertEqual(self._staleness(rep), [])


if __name__ == "__main__":
    unittest.main(verbosity=2)
