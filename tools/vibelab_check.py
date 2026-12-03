#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
vibelab_check.py — PICO Vibe Lab 提交前自检器（仅使用 Python 标准库）

任何 Vibe Lab（PICO 空间应用）仓库都可以运行：

    python3 -I tools/vibelab_check.py [repo_path] [--apk path] [--json]

参数:
    repo_path        Gradle 工程根目录（含 settings.gradle(.kts)）。
                     单应用仓传仓库根；monorepo 传 android/ 之类的 Gradle 根。
                     默认当前目录。
    --apk PATH       可选：显式指定要校验的 APK（zipalign -c -P 16、原生库 ELF
                     16KB 对齐、体积 < 100 MiB）。省略时自动探测已构建产物：
                     优先 vibelab.yaml 的 build.apk_path，其次 AGP 标准输出
                     app/build/outputs/apk/{release/app-release-unsigned.apk,
                     release/app-release.apk, debug/app-debug.apk}；
                     找到即执行 APK 三项检查，找不到则只跑仓库/清单/物料静态检查。
                     APK 存在时还会执行 apk_stale 时效检查：APK mtime 旧于受跟踪
                     源码输入或 HEAD 提交时间时给 WARN（不阻断），提示重新构建。
    --json           输出结构化 JSON（便于 CI / 工作流解析）。

退出码: 0 = 无 FAIL（允许 WARN）；1 = 存在 FAIL；2 = 参数/路径错误。

规则数据来自与本脚本同目录的 tools/vibelab_rules.json（证据基准 2026-12-04，
配套说明见 docs/VIBELAB_RULES.md）。若该文件缺失，使用脚本内建的最小基线规则。

本脚本只读目标仓库与 APK，不会修改任何文件；zipalign 以 -c 只读校验方式调用。
"""

from __future__ import annotations

import argparse
import json
import os
import re
import struct
import subprocess
import sys
import time
import zipfile
from collections import Counter
from dataclasses import dataclass, asdict, field
from pathlib import Path
from typing import Any, Optional

CHECKER_VERSION = "1.2.0"
RULES_FILENAME = "vibelab_rules.json"

ALIGN_16K = 0x4000
MI_BYTES = 1024 * 1024
APK_HARD_LIMIT_BYTES = 100 * MI_BYTES   # GitHub 单文件上限 100 MiB
APK_WARN_LIMIT_BYTES = 50 * MI_BYTES     # GitHub 单文件警告线 50 MiB

SKIP_DIRS = {
    "build", ".gradle", ".git", ".kotlin", "node_modules", "__pycache__",
    ".venv", "venv", ".idea", ".cxx", ".vibelab",
}

PLACEHOLDER_RE = re.compile(
    r"(TODO|FIXME|TBD|(?<![A-Za-z0-9])XXX(?![A-Za-z0-9])|示例|占位|待填|请填写|placeholder|"
    r"replace[_\- ]?me|your[_\- ]?(real|name|model|email)|lorem|dummy)",
    re.IGNORECASE,
)

# ---------------------------------------------------------------------------
# 结果模型
# ---------------------------------------------------------------------------

@dataclass
class Finding:
    id: str
    title: str
    status: str          # PASS | WARN | FAIL
    message: str
    hint: str = ""

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


TITLES: dict[str, str] = {
    "repo_shape": "仓库结构（settings 与 Application 模块）",
    "forbidden": "禁用项扫描（mavenLocal/密钥/keystore/Node 等）",
    "wrapper": "Gradle Wrapper 版本与文件",
    "agp": "Android Gradle Plugin 版本",
    "sdk": "compile/min/target SDK",
    "java_target": "Java/Kotlin 字节码目标",
    "abi": "ABI 架构过滤",
    "legacy_packaging": "useLegacyPackaging 打包对齐",
    "package_name": "包名（applicationId）",
    "manifest": "vibelab.yaml 清单 Schema/限制/枚举",
    "media": "提交物料（图片存在/尺寸/格式/体积）",
    "contest_poster": "Space Program 方海报（1024x1024）",
    "contest_prefix": "参赛简介首行前缀",
    "placeholder": "占位符残留扫描",
    "ai_fields": "AI 工具 / 模型字段",
    "apk_size": "APK 体积",
    "apk_zipalign": "APK zipalign -P 16 校验",
    "apk_native_align": "APK 原生库 16KB ELF 对齐",
    "apk_stale": "APK 构建时效（APK 是否旧于源码/HEAD）",
}


class Report:
    def __init__(self, repo: Path, rules: dict[str, Any], apk: Optional[Path]):
        self.repo = repo
        self.rules = rules
        self.apk = apk
        self.findings: list[Finding] = []

    def add(self, fid: str, status: str, message: str, hint: str = "") -> None:
        self.findings.append(Finding(fid, TITLES.get(fid, fid), status, message, hint))

    def counts(self) -> dict[str, int]:
        c = Counter(f.status for f in self.findings)
        return {"PASS": c.get("PASS", 0), "WARN": c.get("WARN", 0), "FAIL": c.get("FAIL", 0)}

    @property
    def has_fail(self) -> bool:
        return any(f.status == "FAIL" for f in self.findings)

    def to_dict(self) -> dict[str, Any]:
        return {
            "tool": "vibelab_check",
            "checker_version": CHECKER_VERSION,
            "repo": str(self.repo),
            "rules_file": self.rules.get("_source", "builtin"),
            "rules_schema_version": self.rules.get("schema_version", "unknown"),
            "rules_evidence_date": self.rules.get("evidence_date", "unknown"),
            "apk": str(self.apk) if self.apk else None,
            "summary": self.counts(),
            "verdict": "fail" if self.has_fail else "pass",
            "findings": [f.to_dict() for f in self.findings],
        }


# ---------------------------------------------------------------------------
# 极小 YAML 解析器（支持 vibelab.yaml 使用的子集）
#   - 缩进映射、块序列（- scalar / - key: value）
#   - 块标量 | 与 >（含 - / + chomping）
#   - 单/双引号字符串、null/bool/int、行内注释、行内流序列 [a, b]
# ---------------------------------------------------------------------------

def _strip_inline_comment(s: str) -> str:
    """去掉 YAML 行内注释（# 前须为空白或行首，且不在引号内）。"""
    out: list[str] = []
    quote: Optional[str] = None
    i = 0
    while i < len(s):
        c = s[i]
        if quote is not None:
            out.append(c)
            if c == "\\" and quote == '"' and i + 1 < len(s):
                out.append(s[i + 1])
                i += 2
                continue
            if c == quote:
                quote = None
        else:
            if c in ('"', "'"):
                quote = c
                out.append(c)
            elif c == "#" and (i == 0 or s[i - 1] in " \t"):
                break
            else:
                out.append(c)
        i += 1
    return "".join(out).rstrip()


def _split_key_value(s: str) -> tuple[Optional[str], str]:
    """在引号外找第一个 ': ' 或行尾冒号，返回 (key, rest)。"""
    quote: Optional[str] = None
    i = 0
    while i < len(s):
        c = s[i]
        if quote is not None:
            if c == "\\" and quote == '"' and i + 1 < len(s):
                i += 2
                continue
            if c == quote:
                quote = None
        else:
            if c in ('"', "'"):
                quote = c
            elif c == ":" and (i + 1 == len(s) or s[i + 1] in " \t"):
                return s[:i].strip(), s[i + 1 :].strip()
        i += 1
    return None, ""


def _parse_scalar(token: str) -> Any:
    t = token.strip()
    if t == "":
        return None
    if t in ("null", "Null", "NULL", "~"):
        return None
    if t in ("true", "True", "TRUE"):
        return True
    if t in ("false", "False", "FALSE"):
        return False
    if re.fullmatch(r"[-+]?\d+", t):
        try:
            return int(t)
        except ValueError:
            return t
    if re.fullmatch(r"[-+]?\d+\.\d+", t):
        try:
            return float(t)
        except ValueError:
            return t
    if len(t) >= 2 and t[0] == '"' and t[-1] == '"':
        body = t[1:-1]
        return (
            body.replace("\\n", "\n")
            .replace("\\t", "\t")
            .replace('\\"', '"')
            .replace("\\\\", "\\")
        )
    if len(t) >= 2 and t[0] == "'" and t[-1] == "'":
        return t[1:-1].replace("''", "'")
    if t[0] == "[" and t[-1] == "]":
        inner = t[1:-1].strip()
        if not inner:
            return []
        return [_parse_scalar(part.strip()) for part in _split_flow(inner)]
    return t


def _split_flow(inner: str) -> list[str]:
    parts: list[str] = []
    depth = 0
    quote: Optional[str] = None
    start = 0
    for i, c in enumerate(inner):
        if quote is not None:
            if c == quote:
                quote = None
        elif c in ('"', "'"):
            quote = c
        elif c in "[{":
            depth += 1
        elif c in "]}":
            depth -= 1
        elif c == "," and depth == 0:
            parts.append(inner[start:i])
            start = i + 1
    parts.append(inner[start:])
    return parts


class _YamlParser:
    def __init__(self, text: str):
        self.lines: list[tuple[int, str]] = []
        for raw in text.splitlines():
            if not raw.strip():
                self.lines.append((-1, ""))  # 空行占位
                continue
            indent = len(raw) - len(raw.lstrip(" "))
            self.lines.append((indent, raw))
        self.n = len(self.lines)
        self.i = 0

    def _skip_blank_comment(self) -> None:
        while self.i < self.n:
            indent, raw = self.lines[self.i]
            if indent == -1 or raw.strip().startswith("#"):
                self.i += 1
                continue
            break

    def parse(self) -> Any:
        self._skip_blank_comment()
        if self.i >= self.n:
            return None
        indent = self.lines[self.i][0]
        return self._parse_node(indent)

    def _parse_node(self, indent: int) -> Any:
        self._skip_blank_comment()
        if self.i >= self.n:
            return None
        cur_indent, raw = self.lines[self.i]
        stripped = raw.strip()
        if stripped == "-" or stripped.startswith("- "):
            return self._parse_seq(cur_indent)
        return self._parse_map(cur_indent)

    def _parse_map(self, indent: int) -> dict[str, Any]:
        result: dict[str, Any] = {}
        while self.i < self.n:
            self._skip_blank_comment()
            if self.i >= self.n:
                break
            cur_indent, raw = self.lines[self.i]
            if cur_indent < indent:
                break
            if cur_indent > indent:
                # 不应出现的孤立深缩进；跳过避免死循环
                self.i += 1
                continue
            stripped = raw.strip()
            if stripped == "-" or stripped.startswith("- "):
                break
            key_raw, rest_raw = _split_key_value(stripped)
            if key_raw is None:
                self.i += 1
                continue
            key = str(_parse_scalar(key_raw))
            rest = _strip_inline_comment(rest_raw).strip()
            self.i += 1

            if rest == "":
                self._skip_blank_comment()
                if self.i < self.n and self.lines[self.i][0] > indent:
                    child_indent = self.lines[self.i][0]
                    child_stripped = self.lines[self.i][1].strip()
                    if child_stripped[:1] in ("|", ">"):
                        result[key] = self._parse_block_scalar(indent, child_stripped)
                    else:
                        result[key] = self._parse_node(child_indent)
                else:
                    result[key] = None
            elif rest[0] in ("|", ">"):
                result[key] = self._parse_block_scalar(indent, rest)
            else:
                result[key] = _parse_scalar(rest)
        return result

    def _parse_seq(self, indent: int) -> list[Any]:
        seq: list[Any] = []
        while self.i < self.n:
            self._skip_blank_comment()
            if self.i >= self.n:
                break
            cur_indent, raw = self.lines[self.i]
            if cur_indent < indent:
                break
            if cur_indent > indent:
                self.i += 1
                continue
            stripped = raw.strip()
            if not (stripped == "-" or stripped.startswith("- ")):
                break
            dash_pos = raw.index("-", cur_indent)
            after = raw[dash_pos + 1 :]
            content_col = cur_indent + 1 + (len(after) - len(after.lstrip(" ")))
            item_text = after.strip()
            self.i += 1

            if item_text == "":
                self._skip_blank_comment()
                if self.i < self.n and self.lines[self.i][0] > indent:
                    seq.append(self._parse_node(self.lines[self.i][0]))
                else:
                    seq.append(None)
                continue

            key_raw, _ = _split_key_value(item_text)
            if key_raw is not None:
                # 形如 "- id: value" 的映射项：把首行作为合成映射行，
                # 再收集属于该项的后续行（缩进 >= content_col）。
                sub_lines: list[tuple[int, str]] = [
                    (content_col, " " * content_col + item_text)
                ]
                while self.i < self.n:
                    ci, craw = self.lines[self.i]
                    if ci == -1 or craw.strip().startswith("#"):
                        sub_lines.append((ci, craw))
                        self.i += 1
                        continue
                    if ci < content_col:
                        break
                    sub_lines.append((ci, craw))
                    self.i += 1
                sub_parser = _YamlParser("")
                sub_parser.lines = sub_lines
                sub_parser.n = len(sub_lines)
                seq.append(sub_parser._parse_map(content_col))
            else:
                seq.append(_parse_scalar(_strip_inline_comment(item_text)))
        return seq

    def _parse_block_scalar(self, key_indent: int, header: str) -> str:
        folded = header[0] == ">"
        chomp = "clip"
        if "-" in header[1:]:
            chomp = "strip"
        elif "+" in header[1:]:
            chomp = "keep"
        content_indent: Optional[int] = None
        collected: list[str] = []
        while self.i < self.n:
            ci, raw = self.lines[self.i]
            if ci == -1:
                collected.append("")
                self.i += 1
                continue
            if ci <= key_indent:
                break
            if content_indent is None:
                content_indent = ci
            collected.append(raw[content_indent:] if ci >= content_indent else raw.strip())
            self.i += 1

        while collected and collected[-1] == "":
            collected.pop()
        if folded:
            # 先把连续空行压缩为单个段落分隔标记 ""
            collapsed: list[str] = []
            blank_run = 0
            for line in collected:
                if line == "":
                    blank_run += 1
                else:
                    if blank_run:
                        collapsed.append("")
                        blank_run = 0
                    collapsed.append(line)
            # YAML 折叠：同缩进普通相邻行的换行 -> 空格；
            # 与更深缩进续行相邻时保留换行；空行 -> 单个段落换行。
            # 保留去公共缩进后的相对缩进，字符串长度与标准 YAML 解析器一致。
            parts: list[str] = []
            for idx, line in enumerate(collapsed):
                if line == "":
                    parts.append("\n")
                    continue
                if not parts:
                    parts.append(line)
                    continue
                prev = collapsed[idx - 1]
                if prev == "":
                    parts.append(line)
                elif line[:1] == " " or prev[:1] == " ":
                    parts.append("\n")
                    parts.append(line)
                else:
                    parts.append(" ")
                    parts.append(line)
            text = "".join(parts)
        else:
            text = "\n".join(collected)
        if chomp == "strip":
            return text.strip()
        if chomp == "keep":
            return text + "\n\n"
        return text.rstrip("\n") + ("\n" if text else "")


def yaml_loads(text: str) -> Any:
    return _YamlParser(text).parse()


# ---------------------------------------------------------------------------
# 规则加载（优先 tools/vibelab_rules.json；缺失时用内建基线）
# ---------------------------------------------------------------------------

FALLBACK_RULES: dict[str, Any] = {
    "schema_version": "builtin-fallback",
    "evidence_date": "2026-12-04",
    "enums": {
        "tags_preset_keys": [
            {"key": "vibelab_server_vibe_app_tag_utility"},
            {"key": "vibelab_server_vibe_app_tag_productivity"},
            {"key": "vibelab_server_vibe_app_tag_education"},
            {"key": "vibelab_server_vibe_app_tag_social_lifestyle"},
            {"key": "vibelab_server_vibe_app_tag_media_entertainment"},
            {"key": "vibelab_server_vibe_app_tag_strategy"},
            {"key": "vibelab_server_vibe_app_tag_role_playing"},
            {"key": "vibelab_server_vibe_app_tag_casual_puzzle"},
            {"key": "vibelab_server_vibe_app_tag_action_shooter"},
            {"key": "vibelab_server_vibe_app_tag_competitive"},
            {"key": "vibelab_server_all_apps_type_other"},
        ],
        "categories": ["application", "game"],
        "repo_visibility": ["public", "private"],
        "ai_tools_preset": ["Claude Code", "Codex CLI", "Cursor", "Trae CLI", "GitHub Copilot"],
        "features": [
            {"key": "body_tracking"}, {"key": "hand_tracking"},
            {"key": "eye_tracking"}, {"key": "expression_simulation"},
            {"key": "avatar"}, {"key": "mixed_reality"},
            {"key": "mixed_reality_capture"}, {"key": "controller_support"},
            {"key": "none", "exclusive": True},
        ],
        "tags_known_noncanonical_in_local_manifests": [
            {"used": "vibelab_server_vibe_app_tag_utilities",
             "fix": "vibelab_server_vibe_app_tag_utility"},
            {"used": "vibelab_server_vibe_app_tag_accessibility",
             "fix": "vibelab_server_vibe_app_tag_utility + 自定义标签 无障碍/字幕(<=10字符)"},
        ],
        "features_noncanonical_local": [
            {"used": "microphone", "fix": "麦克风能力写进 description/notes，features 只放 9 个枚举键"},
        ],
    },
    "repository": {
        "repo_url_regex": r"^https://github\.com/[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})/[A-Za-z0-9._-]+(?:\.git)?/?$",
        "commit_sha_regex": r"^[0-9a-fA-F]{40}$",
        "commit_sha_forbidden_values": ["0" * 40],
    },
    "toolchain": {"android_spatial": {
        "gradle_wrapper_version": "8.13",
        "agp_versions": ["8.13.x"],
        "compile_sdk_allowed": [35, 36],
        "target_sdk_allowed": [35, 36],
        "min_sdk_max": 35,
        "abi": ["arm64-v8a"],
    }},
    "text_limits": {
        "app_name_max_chars": 50, "app_slogan_max_chars": 80,
        "app_description_max_chars": 1000, "version_name_max_chars": 50,
        "version_notes_max_chars": 1000, "review_notes_max_code_points": 1000,
        "contact_email_max_utf8_bytes": 155, "teammates_max_count": 3,
        "teammate_max_chars_web_form": 10, "teammate_max_chars_cli": 20,
        "custom_ai_tool_max_chars_web_form": 10, "custom_ai_tool_max_chars_cli": 20,
        "custom_tech_stack_max_chars_web_form": 10, "custom_tech_stack_max_chars_cli": 20,
    },
    "media": {
        "icon": {"width_px": 1024, "height_px": 1024, "max_bytes": 4 * MI_BYTES},
        "landscape_wide": {"width_px": 2560, "height_px": 1440, "max_bytes": 5 * MI_BYTES},
        "detail_image": {"width_px": 2560, "height_px": 1440, "max_bytes_each": 5 * MI_BYTES,
                         "min_count": 1, "max_count": 7},
        "square_poster_contest": {"width_px": 1024, "height_px": 1024, "max_bytes": 5 * MI_BYTES},
        "video": {"max_count": 3, "max_bytes_each": 500 * MI_BYTES},
    },
}


def load_rules(script_dir: Path, repo: Path) -> dict[str, Any]:
    candidates: list[Path] = []
    env_path = os.environ.get("VIBELAB_RULES_JSON")
    if env_path:
        candidates.append(Path(env_path))
    candidates.append(script_dir / RULES_FILENAME)
    candidates.append(repo / "tools" / RULES_FILENAME)
    for p in candidates:
        try:
            if p.is_file():
                data = json.loads(p.read_text(encoding="utf-8"))
                if isinstance(data, dict):
                    data["_source"] = str(p)
                    return data
        except (OSError, json.JSONDecodeError):
            continue
    FALLBACK_RULES["_source"] = "builtin-fallback"
    return FALLBACK_RULES


# ---------------------------------------------------------------------------
# 图片头解析（不依赖 Pillow）
# ---------------------------------------------------------------------------

def read_image_header(path: Path) -> Optional[dict[str, Any]]:
    """返回 {'format':'jpeg'|'png', 'width':int, 'height':int}；无法识别返回 None。"""
    try:
        with path.open("rb") as fh:
            head = fh.read(64)
            if head[:8] == b"\x89PNG\r\n\x1a\n" and head[12:16] == b"IHDR":
                width, height = struct.unpack(">II", head[16:24])
                return {"format": "png", "width": width, "height": height}
            if head[:3] == b"\xff\xd8\xff":
                data = path.read_bytes()
                i = 2
                while i < len(data) - 9:
                    if data[i] != 0xFF:
                        i += 1
                        continue
                    while i < len(data) and data[i] == 0xFF:
                        i += 1
                    if i >= len(data):
                        break
                    marker = data[i]
                    if marker in (0xD8, 0xD9) or 0xD0 <= marker <= 0xD7 or marker == 0x01:
                        i += 1
                        continue
                    if i + 2 >= len(data):
                        break
                    seg_len = struct.unpack(">H", data[i + 1 : i + 3])[0]
                    if marker in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7,
                                  0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
                        # 此时 i 指向 marker 码本身：长度在 i+1..i+2，
                        # 精度在 i+3，高度 i+4..i+5，宽度 i+6..i+7。
                        if i + 8 < len(data):
                            height, width = struct.unpack(">HH", data[i + 4 : i + 8])
                            return {"format": "jpeg", "width": width, "height": height}
                        return None
                    if seg_len < 2:
                        break
                    i += 1 + seg_len
                return None
    except OSError:
        return None
    return None


def mp4_ftyp_ok(path: Path) -> bool:
    try:
        with path.open("rb") as fh:
            head = fh.read(12)
        return len(head) >= 12 and head[4:8] == b"ftyp"
    except OSError:
        return False


# ---------------------------------------------------------------------------
# ELF / APK 检查
# ---------------------------------------------------------------------------

def elf_load_alignments(data: bytes) -> Optional[list[int]]:
    """解析 ELF 程序头，返回所有 PT_LOAD 的 p_align；非 ELF 返回 None。"""
    if data[:4] != b"\x7fELF":
        return None
    ei_class = data[4]
    ei_data = data[5]
    if ei_data != 1:  # 仅处理小端（Android arm64/arm 均为小端）
        return []
    try:
        if ei_class == 2:  # ELF64
            e_phoff = struct.unpack_from("<Q", data, 32)[0]
            e_phentsize = struct.unpack_from("<H", data, 54)[0]
            e_phnum = struct.unpack_from("<H", data, 56)[0]
            align_off = 48
        elif ei_class == 1:  # ELF32
            e_phoff = struct.unpack_from("<I", data, 28)[0]
            e_phentsize = struct.unpack_from("<H", data, 42)[0]
            e_phnum = struct.unpack_from("<H", data, 44)[0]
            align_off = 28
        else:
            return []
        aligns: list[int] = []
        for idx in range(e_phnum):
            off = e_phoff + idx * e_phentsize
            if off + align_off + 8 > len(data):
                break
            p_type = struct.unpack_from("<I", data, off)[0]
            if p_type == 1:  # PT_LOAD
                if ei_class == 2:
                    p_align = struct.unpack_from("<Q", data, off + align_off)[0]
                else:
                    p_align = struct.unpack_from("<I", data, off + align_off)[0]
                aligns.append(p_align)
        return aligns
    except struct.error:
        return []


def find_zipalign() -> Optional[str]:
    sdk_root = os.environ.get("ANDROID_HOME") or os.environ.get("ANDROID_SDK_ROOT")
    if not sdk_root:
        candidate = Path.home() / "Library" / "Android" / "sdk"
        if candidate.is_dir():
            sdk_root = str(candidate)
    if not sdk_root:
        return None
    bt_root = Path(sdk_root) / "build-tools"
    if not bt_root.is_dir():
        return None
    versions: list[tuple[tuple[int, ...], Path]] = []
    for p in bt_root.iterdir():
        if p.is_dir() and re.fullmatch(r"\d+(?:\.\d+)*", p.name):
            versions.append((tuple(int(x) for x in p.name.split(".")), p))
    if not versions:
        return None
    versions.sort(key=lambda x: x[0])
    zipalign = versions[-1][1] / "zipalign"
    if zipalign.is_file() and os.access(zipalign, os.X_OK):
        return str(zipalign)
    # 某些环境没有可执行位
    if zipalign.is_file():
        return str(zipalign)
    return None


# AGP 标准 APK 输出位置（按提交/云构建口径的优先级排序）。
APK_OUTPUT_CANDIDATES = (
    "app/build/outputs/apk/release/app-release-unsigned.apk",
    "app/build/outputs/apk/release/app-release.apk",
    "app/build/outputs/apk/debug/app-debug.apk",
)


def auto_detect_apk(repo: Path, manifest_data: Any) -> Optional[Path]:
    """在未显式传 ``--apk`` 时探测已构建的 APK。

    优先使用 ``vibelab.yaml`` 团队扩展段 ``build.apk_path``（starter 指向
    云口径的 unsigned release 产物）；该路径不存在时回退到 AGP 标准输出
    位置。只返回磁盘上真实存在的文件；找不到返回 None（此时跳过 APK 检查）。
    """
    if isinstance(manifest_data, dict):
        build = manifest_data.get("build")
        if isinstance(build, dict):
            rel = build.get("apk_path")
            if isinstance(rel, str) and rel.strip():
                candidate = (repo / rel.strip())
                if candidate.is_file():
                    return candidate.resolve()
    for rel in APK_OUTPUT_CANDIDATES:
        candidate = repo / rel
        if candidate.is_file():
            return candidate.resolve()
    return None


# ---------------------------------------------------------------------------
# APK 构建时效（apk_stale）
#   背景：检查器只校验 vibelab.yaml  pinned 的 APK，不会构建它。若源码在 APK
#   构建之后又改过，对齐/ABI/badging 等结论针对的是旧产物，可能让作者提交
#   过时结果。这里比较 APK mtime 与关键源码输入的最新 mtime / HEAD 提交时间。
# ---------------------------------------------------------------------------

# 参与时效比较的源码输入（相对 Gradle 根；目录按其中全部文件递归取最新 mtime）。
STALENESS_SOURCE_PATHS: tuple[str, ...] = (
    "app/src",
    "app/build.gradle.kts",
    "build.gradle.kts",
    "settings.gradle.kts",
    "gradle/libs.versions.toml",
    "gradle.properties",
    "vibelab.yaml",
)

# 模板 README / SKILL 文档记载的 release 构建命令（默认无签名 -> unsigned APK）。
STALENESS_REBUILD_COMMAND = "./gradlew assembleRelease"
STALENESS_APK_OUTPUT_REL = "app/build/outputs/apk/release/app-release-unsigned.apk"


def _git_run(repo: Path, args: list[str], timeout: int = 20) -> Optional[subprocess.CompletedProcess]:
    try:
        return subprocess.run(
            ["git", "-C", str(repo), *args],
            capture_output=True, timeout=timeout,
        )
    except (OSError, subprocess.SubprocessError):
        return None


def _newest_fs_input_time(repo: Path, source_paths: tuple[str, ...]) -> tuple[Optional[float], str]:
    """文件系统口径：给定路径（文件或目录递归）下最新文件的 mtime 与相对路径。"""
    newest: Optional[float] = None
    newest_label = ""
    for rel in source_paths:
        target = repo / rel
        files: list[Path] = []
        if target.is_file():
            files = [target]
        elif target.is_dir():
            for dirpath, dirnames, filenames in os.walk(target):
                dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS]
                for name in filenames:
                    files.append(Path(dirpath) / name)
        for fp in files:
            try:
                mt = fp.stat().st_mtime
            except OSError:
                continue
            if newest is None or mt > newest:
                newest = mt
                try:
                    newest_label = str(fp.relative_to(repo))
                except ValueError:
                    newest_label = str(fp)
    if newest is None:
        return None, ""
    return newest, f"文件系统源输入 {newest_label} 的修改时间"


def newest_source_input_time(repo: Path,
                             source_paths: tuple[str, ...] = STALENESS_SOURCE_PATHS
                             ) -> tuple[Optional[float], str]:
    """返回 (最新源码输入时间戳（epoch 秒）, 来源说明)。

    Git 仓：用 ``git ls-files -z -- <paths>`` 取这些路径下受跟踪文件的 mtime，
    再与 ``git log -1 --format=%ct`` 的 HEAD 提交时间取最新。非 git 仓、git
    不可用或 git 口径拿不到任何时间时，回退为这些路径的文件系统 mtime。
    所有输入都不存在时返回 (None, "")。
    """
    proc = _git_run(repo, ["ls-files", "-z", "--", *source_paths])
    if proc is not None and proc.returncode == 0:
        newest_file_ts: Optional[float] = None
        newest_file_label = ""
        for raw in proc.stdout.split(b"\x00"):
            if not raw:
                continue
            rel = raw.decode("utf-8", errors="replace")
            try:
                mt = (repo / rel).stat().st_mtime
            except OSError:
                continue
            if newest_file_ts is None or mt > newest_file_ts:
                newest_file_ts, newest_file_label = mt, rel

        head_ts: Optional[float] = None
        log = _git_run(repo, ["log", "-1", "--format=%ct"])
        if log is not None and log.returncode == 0:
            token = log.stdout.decode("utf-8", errors="replace").strip()
            if re.fullmatch(r"\d{1,12}", token):
                head_ts = float(int(token))

        candidates: list[tuple[float, str]] = []
        if newest_file_ts is not None:
            candidates.append((newest_file_ts, f"受跟踪源文件 {newest_file_label} 的修改时间"))
        if head_ts is not None:
            candidates.append((head_ts, "HEAD 提交时间"))
        if candidates:
            ts, label = max(candidates, key=lambda item: item[0])
            return ts, label
        # git 仓但尚无提交/匹配跟踪文件（如刚 git init）：回退文件系统口径，
        # 把未跟踪的本地源码 mtime 也纳入比较。

    return _newest_fs_input_time(repo, source_paths)


def format_local_time(ts: float) -> str:
    """epoch 秒 -> 本机时区 'YYYY-MM-DD HH:MM:SS'。"""
    return time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(ts))


def check_apk_staleness(rep: Report) -> None:
    """APK 与源码输入/HEAD 的时效比较；APK 更旧给 WARN（不影响退出码）。"""
    apk = rep.apk
    assert apk is not None and apk.is_file()
    cfg = rep.rules.get("apk_staleness", {}) if isinstance(rep.rules, dict) else {}
    if not isinstance(cfg, dict):
        cfg = {}
    raw_paths = cfg.get("source_paths")
    source_paths = tuple(raw_paths) if isinstance(raw_paths, list) and raw_paths else STALENESS_SOURCE_PATHS
    rebuild_cmd = str(cfg.get("rebuild_command") or STALENESS_REBUILD_COMMAND)
    apk_output_rel = str(cfg.get("apk_output_rel") or STALENESS_APK_OUTPUT_REL)

    apk_mtime = apk.stat().st_mtime
    source_ts, source_label = newest_source_input_time(rep.repo, source_paths)
    if source_ts is None:
        # 没有任何可比较的源码输入（极端极简夹具）：不额外制造结论。
        return

    apk_local = format_local_time(apk_mtime)
    src_local = format_local_time(source_ts)
    if apk_mtime < source_ts:
        rep.add(
            "apk_stale", "WARN",
            f"pinned APK 早于最新源码输入，对齐/ABI/体积/badging 等 APK 检查可能基于旧构建：\n"
            f"  APK 时间：{apk_local}（本地时间）\n"
            f"  最新源码：{src_local}（本地时间，来源：{source_label}）\n"
            f"源码或 HEAD 提交晚于该 APK，说明 APK 构建后源码又有变更；"
            f"请重新构建后再提交，不要把旧 APK 的检查结果当作当前源码结论。",
            f"在 Gradle 工程根执行模板文档的 release 构建命令 `{rebuild_cmd}`"
            f"（产物 {apk_output_rel}），构建完成后重跑 "
            f"`python3 -I tools/vibelab_check.py`。",
        )
    else:
        rep.add(
            "apk_stale", "PASS",
            f"APK 时间 {apk_local}（本地）不早于最新源码时间 {src_local}"
            f"（本地，来源：{source_label}），APK 与当前源码输入同步。",
        )


# ---------------------------------------------------------------------------
# 仓库 / Gradle 静态信息收集
# ---------------------------------------------------------------------------

def _walk_files(repo: Path):
    for dirpath, dirnames, filenames in os.walk(repo):
        dirnames[:] = [
            d for d in dirnames
            if d not in SKIP_DIRS and not (d.startswith(".") and d not in (".github",))
        ]
        for name in filenames:
            yield Path(dirpath) / name


def _read(path: Path) -> str:
    try:
        return path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return ""


def _int_setting(text: str, names: tuple[str, ...]) -> Optional[int]:
    for name in names:
        patterns = [
            rf"{re.escape(name)}\s*=\s*(\d+)",
            rf"{re.escape(name)}\s*\(\s*(\d+)\s*\)",
            rf"{re.escape(name)}\s+(\d+)",
        ]
        for pat in patterns:
            m = re.search(pat, text)
            if m:
                return int(m.group(1))
    return None


def _java_target(text: str) -> Optional[int]:
    targets: list[int] = []
    for m in re.finditer(
        r"(?:sourceCompatibility|targetCompatibility)\s*=\s*JavaVersion\.VERSION_(\d+)(?:_(\d+))?",
        text,
    ):
        major = int(m.group(1))
        minor = int(m.group(2)) if m.group(2) else 0
        targets.append(8 if major == 1 and minor == 8 else major)
    for m in re.finditer(r"jvmTarget\s*=\s*[\"']?(\d+)(?:\.(\d+))?[\"']?", text):
        targets.append(int(m.group(1)))
    for m in re.finditer(r"jvmTarget\s*=\s*JvmTarget\.JVM_(\d+)", text):
        targets.append(int(m.group(1)))
    return max(targets) if targets else None


def _parse_catalog(catalog: Path) -> tuple[dict[str, str], dict[str, str]]:
    """返回 (插件别名归一化键 -> 插件 id, 版本名 -> 版本号)。"""
    plugin_ids: dict[str, str] = {}
    versions: dict[str, str] = {}
    if not catalog.is_file():
        return plugin_ids, versions
    text = _read(catalog)
    for m in re.finditer(r"^\s*([A-Za-z0-9_-]+)\s*=\s*[\"']([^\"']+)[\"']\s*$", text, re.M):
        versions[m.group(1)] = m.group(2)
    for m in re.finditer(
        r"([A-Za-z0-9_-]+)\s*=\s*\{\s*id\s*=\s*[\"']([^\"']+)[\"']", text
    ):
        alias = m.group(1).replace("-", ".").replace("_", ".")
        plugin_ids[alias] = m.group(2)
    return plugin_ids, versions


@dataclass
class GradleInfo:
    settings_file: Optional[Path] = None
    settings_text: str = ""
    gradle_files: list[Path] = field(default_factory=list)
    catalog: Optional[Path] = None
    catalog_versions: dict[str, str] = field(default_factory=dict)
    catalog_plugins: dict[str, str] = field(default_factory=dict)
    app_build_file: Optional[Path] = None
    app_text: str = ""
    application_modules: list[Path] = field(default_factory=list)
    include_specs: list[str] = field(default_factory=list)
    agp_version: Optional[str] = None
    compile_sdk: Optional[int] = None
    min_sdk: Optional[int] = None
    target_sdk: Optional[int] = None
    java_target: Optional[int] = None
    abis: list[str] = field(default_factory=list)
    legacy_packaging: Optional[bool] = None
    package_name: Optional[str] = None
    release_signing_lines: list[tuple[int, str, bool]] = field(default_factory=list)
    gradle_properties: dict[str, str] = field(default_factory=dict)


def collect_gradle_info(repo: Path) -> GradleInfo:
    info = GradleInfo()
    for candidate in ("settings.gradle.kts", "settings.gradle"):
        p = repo / candidate
        if p.is_file():
            info.settings_file = p
            info.settings_text = _read(p)
            break

    info.gradle_files = [
        p for p in _walk_files(repo)
        if p.is_file() and (p.name.endswith(".gradle") or p.name.endswith(".gradle.kts"))
    ]

    catalog = repo / "gradle" / "libs.versions.toml"
    if catalog.is_file():
        info.catalog = catalog
        info.catalog_plugins, info.catalog_versions = _parse_catalog(catalog)

    # settings include 列表
    if info.settings_text:
        for m in re.finditer(r"include\s*(?:\()?([^\n)]*)", info.settings_text):
            args = m.group(1)
            for q in re.findall(r"[\"']([^\"']+)[\"']", args):
                spec = q.strip().lstrip(":").replace(":", "/")
                if spec:
                    info.include_specs.append(spec)

    # 逐文件判断是否应用 com.android.application
    for gf in info.gradle_files:
        text = _read(gf)
        applied = False
        for lineno, line in enumerate(text.splitlines(), 1):
            if "apply false" in line:
                continue
            if re.search(r"id\s*(?:\()?\s*[\"']com\.android\.application[\"']", line):
                applied = True
            for am in re.finditer(r"alias\s*\(\s*libs\.plugins\.([A-Za-z0-9_.]+)\s*\)", line):
                alias_key = am.group(1)
                if info.catalog_plugins.get(alias_key) == "com.android.application":
                    applied = True
            if re.search(r"apply\s+plugin\s*:\s*[\"']com\.android\.application[\"']", line):
                applied = True
        if applied:
            info.application_modules.append(gf.parent)
            if info.app_build_file is None or gf.name.startswith("build.gradle"):
                # 优先选择名为 app 的模块
                if gf.parent.name == "app" or info.app_build_file is None:
                    info.app_build_file = gf

    if info.app_build_file is not None:
        info.app_text = _read(info.app_build_file)
        info.compile_sdk = _int_setting(info.app_text, ("compileSdk", "compileSdkVersion"))
        info.min_sdk = _int_setting(info.app_text, ("minSdk", "minSdkVersion"))
        info.target_sdk = _int_setting(info.app_text, ("targetSdk", "targetSdkVersion"))
        info.java_target = _java_target(info.app_text)

        pm = re.search(r"applicationId\s*=\s*[\"']([^\"']+)[\"']", info.app_text)
        if not pm:
            pm = re.search(r"applicationId\s+[\"']([^\"']+)[\"']", info.app_text)
        if pm:
            info.package_name = pm.group(1)
        else:
            nm = re.search(r"namespace\s*=\s*[\"']([^\"']+)[\"']", info.app_text)
            if nm:
                info.package_name = nm.group(1)

        abis: list[str] = []
        for line in info.app_text.splitlines():
            if "abiFilters" in line:
                abis.extend(re.findall(r"[\"']([A-Za-z0-9_-]+-v\d+[a-z]?)[\"']", line))
        info.abis = sorted(set(abis))

        lm = re.search(r"useLegacyPackaging\s*=\s*(true|false)", info.app_text)
        if not lm:
            lm = re.search(r"useLegacyPackaging\s+(true|false)", info.app_text)
        if lm:
            info.legacy_packaging = lm.group(1) == "true"

        # release 签名挂载上下文
        lines = info.app_text.splitlines()
        release_start = None
        for idx, line in enumerate(lines):
            if re.search(r"\brelease\s*\{", line):
                release_start = idx
                break
        for idx, line in enumerate(lines):
            if re.search(r"signingConfig\s*=", line) or re.search(r"signingConfig\s+", line):
                unconditional = True
                if release_start is not None and release_start < idx:
                    segment = "\n".join(lines[release_start : idx + 1])
                    if re.search(r"if\s*\([^)]*findProperty", segment):
                        unconditional = False
                info.release_signing_lines.append((idx + 1, line.strip(), unconditional))

    # AGP 版本：版本目录 agp = "x.y.z"，或 build 脚本内联 version
    agp = info.catalog_versions.get("agp")
    if not agp:
        for gf in info.gradle_files:
            text = _read(gf)
            m = re.search(
                r"com\.android\.application[\"']\s*\)\s*version\s*[\"']([^\"']+)[\"']",
                text,
            )
            if m:
                agp = m.group(1)
                break
            m = re.search(r"com\.android\.tools\.build:gradle:([^\"'\s]+)", text)
            if m:
                agp = m.group(1)
                break
    info.agp_version = agp

    gp = repo / "gradle.properties"
    if gp.is_file():
        for line in _read(gp).splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            info.gradle_properties[k.strip()] = v.strip()

    return info


# ---------------------------------------------------------------------------
# 各检查项
# ---------------------------------------------------------------------------

def check_repo_shape(rep: Report, info: GradleInfo) -> None:
    if info.settings_file is None:
        rep.add(
            "repo_shape", "FAIL",
            "仓库根缺少 settings.gradle 或 settings.gradle.kts，不是 Gradle 工程根。",
            "把 Gradle 工程根（含 settings.gradle(.kts)、gradlew、gradle/）作为检查路径；"
            "monorepo 请传 android/ 这类子目录。",
        )
        return

    app_modules = info.application_modules
    if len(app_modules) == 1:
        rel = app_modules[0].relative_to(rep.repo) if app_modules[0] != rep.repo else Path(".")
        rep.add(
            "repo_shape", "PASS",
            f"settings 文件存在（{info.settings_file.name}）；恰好 1 个 com.android.application 模块：{rel}。",
        )
    elif len(app_modules) == 0:
        rep.add(
            "repo_shape", "FAIL",
            "未发现任何应用 com.android.application 的模块（根 build 里 `apply false` 的插件声明不计）。",
            "确认 app 模块的 build.gradle(.kts) 应用了 com.android.application；"
            "Vibe Lab 要求一仓一应用、只有一个 Application module。",
        )
    else:
        rels = ", ".join(
            str(m.relative_to(rep.repo)) if m != rep.repo else "." for m in app_modules
        )
        rep.add(
            "repo_shape", "FAIL",
            f"发现 {len(app_modules)} 个 com.android.application 模块（{rels}）；Vibe Lab 要求恰好一个。",
            "拆分为独立仓库，或把多余 Application 模块改为 com.android.library；一仓一应用。",
        )

    # wrapper 必备文件（R5）
    missing = []
    for rel in ("gradlew", "gradlew.bat", "gradle/wrapper/gradle-wrapper.jar",
                "gradle/wrapper/gradle-wrapper.properties"):
        if not (rep.repo / rel).is_file():
            missing.append(rel)
    if missing:
        rep.add(
            "repo_shape", "FAIL",
            "Gradle Wrapper 必备文件缺失：" + "、".join(missing) + "。",
            "在完整 Gradle 工程中执行 `gradle wrapper --gradle-version 8.13` 并把 gradlew、"
            "gradlew.bat、gradle/wrapper/ 全部提交；不要删改 gradle/ 目录。",
        )


def check_forbidden(rep: Report, info: GradleInfo) -> None:
    issues: list[tuple[str, str, str]] = []  # (文件, 行号/说明, 消息)

    for gf in info.gradle_files:
        text = _read(gf)
        rel = gf.relative_to(rep.repo)
        for lineno, line in enumerate(text.splitlines(), 1):
            stripped_line = line.strip()
            if stripped_line.startswith("#"):
                continue
            if re.search(r"\bmavenLocal\s*\(", line):
                issues.append((str(rel), str(lineno), "使用了 mavenLocal()"))
            if re.search(r"\bstoreFile\b", line) or re.search(r"\bstorePassword\b", line) \
                    or re.search(r"\bkeyPassword\b", line) or re.search(r"\bkeyAlias\b", line):
                issues.append((str(rel), str(lineno), f"签名配置含密钥/keystore 字段：{stripped_line[:80]}"))
            # Node/npm 构建步骤
            if re.search(
                r"(commandLine|commandLineArgs|ProcessBuilder|Runtime\.getRuntime\(\)\.exec|\.execute\s*\()",
                line,
            ) and re.search(r"[\"'](node|npm|npx|yarn|pnpm)[\"']", line):
                issues.append((str(rel), str(lineno), "Gradle 中调用 Node/npm 等云构建环境不具备的工具"))
            elif re.search(r"\b(commandLine|exec)\b[^\n]*(node|npm|npx|yarn|pnpm)", line):
                issues.append((str(rel), str(lineno), "Gradle 中疑似调用 Node/npm 构建步骤"))

    # gradle.properties 禁止 org.gradle.java.home
    if "org.gradle.java.home" in info.gradle_properties:
        issues.append(("gradle.properties", "-", "指定了 org.gradle.java.home（云构建 JDK 由平台固定为 17）"))

    # keystore / jks 文件
    key_files: list[str] = []
    env_files: list[str] = []
    for p in _walk_files(rep.repo):
        name = p.name.lower()
        if name.endswith(".jks") or name.endswith(".keystore"):
            key_files.append(str(p.relative_to(rep.repo)))
        if name == ".env" or name.startswith(".env."):
            env_files.append(str(p.relative_to(rep.repo)))
    for kf in key_files:
        tracked = _git_tracked(rep.repo, kf)
        issues.append((kf, "-", f"发现 keystore 文件（git 跟踪：{'是' if tracked else '否/无 git'}）"))
    for ef in env_files:
        issues.append((ef, "-", "发现 .env 密钥文件"))

    # local.properties 是否被 git 提交
    lp = rep.repo / "local.properties"
    if lp.is_file():
        if _git_tracked(rep.repo, "local.properties"):
            issues.append(("local.properties", "-", "local.properties 已被 git 提交（含本机 SDK 路径，云构建禁止）"))
        else:
            gitignore = rep.repo / ".gitignore"
            ignored = gitignore.is_file() and "local.properties" in _read(gitignore)
            rep.add(
                "forbidden", "WARN",
                "根目录存在 local.properties（本机 SDK 路径），但未被 git 跟踪"
                + ("，且 .gitignore 已忽略。" if ignored else "，且 .gitignore 未显式忽略。"),
                "确认 .gitignore 含 `local.properties`；提交前用 `git ls-files local.properties` 复核，"
                "云构建环境自行提供 ANDROID_HOME。",
            )

    # release 签名挂载口径（无 keystore 路径/密码时为 WARN：偏离云端 unsigned 契约）
    conditional_signing = 0
    for lineno, text, unconditional in info.release_signing_lines:
        if unconditional:
            rep.add(
                "forbidden", "WARN",
                f"app/build.gradle.kts:{lineno} 的 release 构建无条件挂载 signingConfig（{text}）。",
                "Vibe Lab 云端统一签名，规则要求 Android Spatial release 构建脚本不配置签名；"
                "当前引用 debug 配置虽不含密钥、缺 keystore 也能构建，但会产出已签名的 app-release.apk。"
                "建议参照 vibelab-starter 用 -Pvibelab.localDebugSigning 开关条件启用，"
                "默认 ./gradlew assembleRelease 产出 app-release-unsigned.apk。",
            )
        else:
            conditional_signing += 1

    if issues:
        for f, loc, msg in issues:
            hint = (
                "删除该用法/文件并改用公开 Maven 源（google()/mavenCentral()/gradlePluginPortal()/"
                "https://artifact.bytedance.com/repository/Volcengine）；签名由 Vibe Lab 云端统一完成，"
                "release 不要挂 keystore；若密钥曾提交需立即轮换。"
                if ("mavenLocal" in msg or "keystore" in msg.lower() or "签名" in msg
                    or "local.properties" in msg or ".env" in msg)
                else "云构建不调用 Node；前端/Web 产物必须在本地预构建并提交，Gradle 只打包已有产物。"
            )
            rep.add("forbidden", "FAIL", f"{f}:{loc} — {msg}", hint)
    else:
        extra = f"；release 签名仅由本地属性开关条件启用（{conditional_signing} 处），云端默认不签名" if conditional_signing else ""
        rep.add(
            "forbidden", "PASS",
            "未发现 mavenLocal、keystore 路径/签名密码、*.jks/*.keystore、已提交 local.properties、"
            ".env 或 Gradle 内 Node/npm 构建步骤" + extra + "。",
        )


def _git_tracked(repo: Path, relpath: str) -> bool:
    try:
        proc = subprocess.run(
            ["git", "-C", str(repo), "ls-files", "--", relpath],
            capture_output=True, text=True, timeout=15,
        )
        return bool(proc.stdout.strip())
    except (OSError, subprocess.SubprocessError):
        return False


def check_wrapper(rep: Report, info: GradleInfo, rules: dict[str, Any]) -> None:
    props = rep.repo / "gradle" / "wrapper" / "gradle-wrapper.properties"
    expected = rules.get("toolchain", {}).get("android_spatial", {}).get("gradle_wrapper_version", "8.13")
    if not props.is_file():
        rep.add("wrapper", "FAIL", "缺少 gradle/wrapper/gradle-wrapper.properties。",
                "执行 `gradle wrapper --gradle-version 8.13` 生成并提交 wrapper 全套文件。")
        return
    text = _read(props)
    m = re.search(r"distributionUrl\s*=\s*([^\n]+)", text)
    url = m.group(1).strip().replace("\\:", ":") if m else ""
    vm = re.search(r"gradle-(\d+)(?:\.(\d+))?(?:\.(\d+))?-bin\.zip", url)
    if not vm:
        rep.add("wrapper", "FAIL", f"无法从 distributionUrl 识别 Gradle 版本：{url or '(空)'}",
                "distributionUrl 应为 https\\://services.gradle.org/distributions/gradle-8.13-bin.zip")
        return
    version = ".".join(g for g in vm.groups() if g is not None)
    major_minor = ".".join(vm.groups()[:2])
    if major_minor == expected:
        host_ok = "services.gradle.org" in url
        rep.add(
            "wrapper", "PASS" if host_ok else "WARN",
            f"Gradle wrapper 版本 {version}（符合 {expected}.x 云构建基线）；distribution 主机："
            + ("services.gradle.org。" if host_ok else f"{url}（非官方主机，确认镜像可信且云端可访问）。"),
            "" if host_ok else "优先使用官方 services.gradle.org 的 gradle-8.13-bin.zip。",
        )
    else:
        rep.add(
            "wrapper", "FAIL",
            f"Gradle wrapper 版本为 {version}，Vibe Lab 云构建基线要求 {expected}.x（实测 8.13）。",
            "运行 `./gradlew wrapper --gradle-version 8.13` 并提交更新后的 gradle-wrapper.properties/jar。",
        )


def check_agp(rep: Report, info: GradleInfo, rules: dict[str, Any]) -> None:
    allowed = rules.get("toolchain", {}).get("android_spatial", {}).get("agp_versions", ["8.13.x"])
    if not info.agp_version:
        rep.add("agp", "FAIL", "未能从 gradle/libs.versions.toml 或构建脚本识别 AGP 版本。",
                "在版本目录 [versions] 声明 agp = \"8.13.2\"，或在插件声明中写 version \"8.13.2\"。")
        return
    if re.fullmatch(r"8\.13\.\d+", info.agp_version) or info.agp_version.startswith("8.13."):
        rep.add("agp", "PASS", f"AGP 版本 {info.agp_version}，属于云构建要求的 8.13.x。")
    else:
        rep.add(
            "agp", "FAIL",
            f"AGP 版本 {info.agp_version} 不在允许范围 {allowed}；云打包会直接失败。",
            "把 gradle/libs.versions.toml 的 agp 改为 \"8.13.2\"（离线缓存已验证），并同步 Gradle 8.13。",
        )


def check_sdk(rep: Report, info: GradleInfo, rules: dict[str, Any]) -> None:
    tc = rules.get("toolchain", {}).get("android_spatial", {})
    compile_allowed = tc.get("compile_sdk_allowed", [35, 36])
    target_allowed = tc.get("target_sdk_allowed", [35, 36])
    min_max = tc.get("min_sdk_max", 35)
    problems: list[str] = []
    if info.compile_sdk is None:
        problems.append("compileSdk 未识别")
    elif info.compile_sdk not in compile_allowed:
        problems.append(f"compileSdk={info.compile_sdk} 不在 {compile_allowed}")
    if info.target_sdk is None:
        problems.append("targetSdk 未识别")
    elif info.target_sdk not in target_allowed:
        problems.append(f"targetSdk={info.target_sdk} 不在 {target_allowed}")
    if info.min_sdk is None:
        problems.append("minSdk 未识别")
    elif info.min_sdk > min_max:
        problems.append(f"minSdk={info.min_sdk} 超过上限 {min_max}")

    if problems:
        rep.add("sdk", "FAIL", "SDK 配置问题：" + "；".join(problems) + "。",
                "按云构建契约设置 compileSdk=35、targetSdk=35（或 36）、minSdk≤35；"
                "PICO Spatial BOM 6.3.4 团队验证下限为 minSdk=32。")
        return

    msg = f"compileSdk={info.compile_sdk}、targetSdk={info.target_sdk}、minSdk={info.min_sdk}（允许 compile/target {compile_allowed}，min≤{min_max}）。"
    if info.min_sdk < 32:
        rep.add("sdk", "WARN", msg + " minSdk 低于 Spatial SDK 6.3.x 团队验证下限 32，可能无法解析/运行。",
                "若使用 com.pico.spatial:bom:6.3.4，建议 minSdk=32 并在真机验证。")
    else:
        rep.add("sdk", "PASS", msg)


def check_java_target(rep: Report, info: GradleInfo) -> None:
    if info.java_target is None:
        rep.add("java_target", "WARN", "未识别 sourceCompatibility/targetCompatibility/jvmTarget。",
                "云构建使用 JDK 17；建议显式设置 Java/Kotlin 目标 ≤ 17（团队基线 11）。")
        return
    if info.java_target > 17:
        rep.add("java_target", "FAIL",
                f"Java/Kotlin 字节码目标为 {info.java_target}，超过云 JDK 17 支持上限。",
                "把 sourceCompatibility/targetCompatibility 改为 VERSION_17（或 11），kotlinOptions.jvmTarget 同步。")
    else:
        rep.add("java_target", "PASS", f"Java/Kotlin 目标 {info.java_target} ≤ 17，与云 JDK 17 兼容。")


def check_abi(rep: Report, info: GradleInfo, rules: dict[str, Any]) -> None:
    expected = rules.get("toolchain", {}).get("android_spatial", {}).get("abi", ["arm64-v8a"])
    if not info.abis:
        rep.add("abi", "WARN", "未在 app 构建脚本中识别到 abiFilters。",
                "在 defaultConfig.ndk { abiFilters.add(\"arm64-v8a\") } 显式只保留 arm64-v8a，"
                "避免带入 armeabi-v7a/x86 等 ABI。")
        return
    extra = [a for a in info.abis if a not in expected]
    missing = [a for a in expected if a not in info.abis]
    if extra or missing:
        rep.add("abi", "FAIL",
                f"abiFilters={info.abis}；Vibe Lab Android Spatial 仅允许 {expected}。"
                + (f" 多余 ABI：{extra}。" if extra else "")
                + (f" 缺少：{missing}。" if missing else ""),
                "设置 ndk { abiFilters += listOf(\"arm64-v8a\") }；依赖中的其他 ABI .so 不会被打包。")
    else:
        rep.add("abi", "PASS", f"abiFilters 仅含 {info.abis}（64 位 ARM）。")


def check_legacy_packaging(rep: Report, info: GradleInfo) -> None:
    if info.legacy_packaging is None:
        rep.add("legacy_packaging", "WARN",
                "未显式设置 packaging.jniLibs.useLegacyPackaging（AGP 默认 false）。",
                "显式设置 `packaging { jniLibs { useLegacyPackaging = false } }`，"
                "让原生库不压缩并按 16KB 页对齐打包（Android 16 / PICO Space Pro 口径）。")
    elif info.legacy_packaging is True:
        rep.add("legacy_packaging", "FAIL",
                "useLegacyPackaging = true（原生库压缩并在安装时解压），不利于 16KB 页对齐。",
                "改为 useLegacyPackaging = false（对应 extractNativeLibs=false），并使用 AGP 8.5+ / NDK r27+。")
    else:
        rep.add("legacy_packaging", "PASS", "useLegacyPackaging = false，原生库以未压缩页对齐方式打包。")


def check_package_name(rep: Report, info: GradleInfo) -> None:
    markers = ["com.unitytechnologies", "com.defaultcompany", "template"]
    pkg = info.package_name or ""
    low = pkg.lower()
    is_template = any(m in low for m in markers) or bool(re.search(r"com\.pico\.[^.\s\"']*template", low))
    if not pkg:
        rep.add("package_name", "WARN", "未识别 applicationId/namespace。",
                "在 app/build.gradle.kts 的 defaultConfig 设置唯一 applicationId。")
    elif is_template:
        rep.add("package_name", "FAIL",
                f"包名 {pkg} 含模板默认标记（template/Unity 默认/PICO template）；首次提交后包名不可变。",
                "运行 tools/rename_package.py 或手动改为你自己的反向域名（如 io.github.<user>.<app>），"
                "并确认与其他应用不重复。")
    else:
        rep.add("package_name", "PASS", f"applicationId = {pkg}（非模板默认值）。")


# ---------------------------------------------------------------------------
# vibelab.yaml 校验
# ---------------------------------------------------------------------------

def _is_placeholder(value: str) -> Optional[str]:
    m = PLACEHOLDER_RE.search(value)
    return m.group(0) if m else None


def _markdown_issues(text: str) -> list[str]:
    issues: list[str] = []
    for line in text.splitlines():
        s = line.strip()
        if re.match(r"^#{4,}\s", s):
            issues.append("H4 及以上标题")
        if s.startswith(">"):
            issues.append("引用块 blockquote")
        if s.startswith("!["):
            issues.append("图片语法")
        if re.search(r"<[a-zA-Z/][^>]*>", s):
            issues.append("原始 HTML")
        if "~~" in s:
            issues.append("删除线")
        if re.match(r"^\|.*\|\s*$", s) and re.search(r"\|[\s:?-]+\|", s):
            issues.append("表格")
    return sorted(set(issues))


def check_manifest(rep: Report, rules: dict[str, Any], info: GradleInfo) -> Optional[dict[str, Any]]:
    yaml_path = rep.repo / "vibelab.yaml"
    if not yaml_path.is_file():
        alt = rep.repo / "vibelab.yml"
        if alt.is_file():
            yaml_path = alt
        else:
            rep.add(
                "manifest", "FAIL",
                "未找到 vibelab.yaml（pico-release-cli 清单文件）。",
                "从 vibelab-starter 复制 vibelab.yaml 到 Gradle 根，按 docs/VIBELAB_RULES.md §4 填写；"
                "网页表单路线也需要同一份内容作为填写底稿。",
            )
            return None
    try:
        data = yaml_loads(_read(yaml_path))
    except Exception as exc:  # 解析器对异常输入的兜底
        rep.add("manifest", "FAIL", f"vibelab.yaml 解析失败：{exc}",
                "检查缩进（仅空格）、冒号后空格、块标量 | / > 缩进。")
        return None
    if not isinstance(data, dict):
        rep.add("manifest", "FAIL", "vibelab.yaml 顶层必须是映射（app/version/build 三段）。",
                "对照 vibelab-starter/vibelab.yaml 修正结构。")
        return None

    enums = rules.get("enums", {})
    limits = rules.get("text_limits", {})
    repo_rules = rules.get("repository", {})
    tag_keys = [t["key"] for t in enums.get("tags_preset_keys", []) if isinstance(t, dict)]
    feature_keys = [f["key"] for f in enums.get("features", []) if isinstance(f, dict)]
    categories = enums.get("categories", ["application", "game"])
    visibility = enums.get("repo_visibility", ["public", "private"])
    ai_presets = enums.get("ai_tools_preset", [])
    tech_presets = ["android_spatial", "unity", "ue", "godot"]
    tag_fix = {t.get("used"): (t.get("fix") or t.get("issue") or "")
               for t in enums.get("tags_known_noncanonical_in_local_manifests", [])
               if isinstance(t, dict)}
    feature_fix = {t.get("used"): (t.get("fix") or t.get("issue") or "")
                   for t in enums.get("features_noncanonical_local", [])
                   if isinstance(t, dict)}

    def fail(msg: str, hint: str) -> None:
        rep.add("manifest", "FAIL", msg, hint)

    def warn(msg: str, hint: str) -> None:
        rep.add("manifest", "WARN", msg, hint)

    app = data.get("app")
    version = data.get("version")
    build = data.get("build")
    if not isinstance(app, dict):
        fail("缺少 app 段（或类型不是映射）。", "按 starter 的 vibelab.yaml 补齐 app.name/slogan/description/tags/category/物料。")
        app = {}
    if not isinstance(version, dict):
        fail("缺少 version 段。", "补齐 version.name 与 version.notes。")
        version = {}
    if not isinstance(build, dict):
        fail("缺少 build 段。", "补齐 build.repo_url/repo_visibility/tech_stack/ai_tool/ai_model/features。")
        build = {}

    # ---- app 文本长度 ----
    def check_str_field(section: dict, key: str, max_chars: int, label: str, required: bool = True) -> Optional[str]:
        val = section.get(key)
        if val is None or (isinstance(val, str) and not val.strip()):
            if required:
                fail(f"{label}（{key}）缺失或为空。", f"填写 {key}，长度 1-{max_chars} 字符。")
            return None
        if not isinstance(val, str):
            fail(f"{label}（{key}）必须是字符串，当前为 {type(val).__name__}。", f"把 {key} 改成字符串。")
            return None
        if len(val) > max_chars:
            fail(f"{label}（{key}）{len(val)} 字符，超过上限 {max_chars}。",
                 f"精简到 {max_chars} 字符以内（按 Unicode 码点计）。")
        return val

    name = check_str_field(app, "name", limits.get("app_name_max_chars", 50), "应用名称")
    slogan = check_str_field(app, "slogan", limits.get("app_slogan_max_chars", 80), "一句话简介")
    description = check_str_field(app, "description", limits.get("app_description_max_chars", 1000), "应用简介")
    vname = check_str_field(version, "name", limits.get("version_name_max_chars", 50), "版本名")
    notes = check_str_field(version, "notes", limits.get("version_notes_max_chars", 1000), "版本说明")

    if description:
        md_issues = _markdown_issues(description)
        if md_issues:
            warn(f"app.description 使用了表单白名单外的 Markdown 语法：{'、'.join(md_issues)}。",
                 "简介仅允许 H1-H3、加粗、有序/无序列表、超链接、代码块；删除表格/图片/HTML/四级标题等。")

    # ---- category ----
    category = app.get("category")
    if category is not None:
        cat_zh = enums.get("categories_zh", {"application": "应用", "game": "游戏"})
        if category in categories:
            pass
        elif category in cat_zh.values():
            warn(f"app.category 使用中文值 '{category}'；CLI yaml 契约要求小写枚举。",
                 "改为 application 或 game（网页表单选“应用/游戏”即可）。")
        else:
            fail(f"app.category={category!r} 非法，必须是 {categories}。", "改为 application（应用）或 game（游戏）。")
    else:
        fail("app.category 缺失。", "设置 category: application 或 game。")

    # ---- tags ----
    tags = app.get("tags")
    if tags is None:
        fail("app.tags 缺失。", "至少 1 个标签；CLI yaml 路线去重后必须恰好 1 个官方预设键。")
    elif not isinstance(tags, list) or not tags:
        fail("app.tags 必须是非空数组。", "从 enums.tags_preset_keys 的 11 个键中选择。")
    else:
        tags = [str(t) for t in tags]
        for t in tags:
            if t not in tag_keys:
                fix = tag_fix.get(t, "改用 tools/vibelab_rules.json 中 enums.tags_preset_keys 的官方键")
                fail(f"app.tags 含非官方预设键 '{t}'。", f"修复：{fix}。")
        uniq = list(dict.fromkeys(tags))
        if len(uniq) != 1:
            fail(f"app.tags 去重后有 {len(uniq)} 个键（{uniq}）；CLI 0.1.16 契约要求恰好 1 个预设键。",
                 "CLI/yaml 路线只保留 1 个最贴切的 vibelab_server_vibe_app_tag_* 键；"
                 "网页表单路线可多选最多 10 个字典/自定义标签（自定义每个 ≤10 字符）。")

    # ---- 物料字段存在性（规格在 check_media 中细查）----
    for key, label, required in (("icon", "app.icon 图标", False),
                                 ("landscape", "app.landscape 宽海报", True)):
        val = app.get(key)
        if required and (val is None or (isinstance(val, str) and not val.strip())):
            fail(f"{label} 缺失（Vibe Lab 必填 2560x1440 宽海报）。",
                 "用 tools/make_poster.py 生成 store/poster-2560x1440.jpg 并填入路径。")
        elif val is not None and not isinstance(val, str):
            fail(f"{key} 必须是路径字符串。", "改成相对 Gradle 根的文件路径。")
    details = app.get("detail_images")
    dmin = rules.get("media", {}).get("detail_image", {}).get("min_count", 1)
    dmax = rules.get("media", {}).get("detail_image", {}).get("max_count", 7)
    if details is None:
        fail("app.detail_images 缺失（必填 1-7 张 2560x1440 详情图）。",
             "用 tools/make_poster.py 生成详情图并列出路径。")
    elif not isinstance(details, list) or not (dmin <= len(details) <= dmax):
        fail(f"app.detail_images 数量非法：{details!r}；要求 {dmin}-{dmax} 张。",
             "提供 1-7 张 2560x1440 JPG/PNG，每张 ≤5 MiB。")
    elif any(not isinstance(p, str) or not p.strip() for p in details):
        fail("app.detail_images 含空路径。", "每项都必须是非空文件路径。")

    videos = app.get("videos", [])
    if videos is None:
        videos = []
    if not isinstance(videos, list):
        fail("app.videos 必须是数组。", "无视频可写 videos: []。")
    elif len(videos) > rules.get("media", {}).get("video", {}).get("max_count", 3):
        fail(f"app.videos 最多 3 个，当前 {len(videos)}。", "删减到 3 个以内。")
    else:
        for idx, item in enumerate(videos, 1):
            if not isinstance(item, dict) or not item.get("file") or not item.get("cover"):
                fail(f"app.videos[{idx}] 必须含 file 与 cover 两个非空路径。",
                     "视频为 MP4（1080p/1440p ≤500MiB），封面 2560x1440 ≤5MiB。")

    # ---- version 可选字段 ----
    email = version.get("contact_email")
    if email:
        if not isinstance(email, str) or not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
            fail(f"version.contact_email={email!r} 不是合法邮箱。", "填写合法联系邮箱或删除该字段。")
        elif len(email.encode("utf-8")) > limits.get("contact_email_max_utf8_bytes", 155):
            fail("version.contact_email UTF-8 字节数超过 155。", "缩短邮箱。")
    review_notes = version.get("review_notes")
    if isinstance(review_notes, str) and len(review_notes) > limits.get("review_notes_max_code_points", 1000):
        fail("version.review_notes 超过 1000 字符。", "精简测试路径说明。")

    # ---- build 段 ----
    repo_url = build.get("repo_url")
    url_re = re.compile(repo_rules.get("repo_url_regex", r"^https://github\.com/.+"))
    if not repo_url or not isinstance(repo_url, str):
        fail("build.repo_url 缺失。", "填写你的 GitHub 仓库 URL，如 https://github.com/<user>/<repo>。")
    elif not url_re.fullmatch(repo_url.strip()):
        fail(f"build.repo_url={repo_url!r} 不符合 GitHub 仓库 URL 正则。",
             "格式 https://github.com/<用户名>/<仓库名>（可带 .git 与尾斜杠）。")

    vis = build.get("repo_visibility")
    if vis not in visibility:
        fail(f"build.repo_visibility={vis!r} 非法，必须是 {visibility}。",
             "公开仓填 public；私有仓填 private 并在 GitHub 配置标题为 PICO Vibe Lab 的只读 Deploy Key。")

    commit_sha = build.get("commit_sha")
    if commit_sha is not None and str(commit_sha).strip():
        sha = str(commit_sha).strip()
        sha_re = re.compile(repo_rules.get("commit_sha_regex", r"^[0-9a-fA-F]{40}$"))
        forbidden_zero = repo_rules.get("commit_sha_forbidden_values", ["0" * 40])
        if not sha_re.fullmatch(sha) or sha in forbidden_zero:
            fail(f"build.commit_sha={sha!r} 不是合法 40 位 SHA（或为全零占位）。",
                 "用 `git rev-parse HEAD` 取完整 40 位 SHA；省略该字段时 CLI 自动用本地 HEAD。")

    tech = build.get("tech_stack")
    if not tech or not isinstance(tech, str):
        fail("build.tech_stack 缺失。", "Android Spatial 工程填 android_spatial（其余：unity/ue/godot）。")
    elif tech in tech_presets:
        pass
    elif len(tech) > limits.get("custom_tech_stack_max_chars_cli", 20):
        fail(f"build.tech_stack={tech!r} 既非预设也超过 CLI 自定义上限 20 字符。",
             "改用 android_spatial/unity/ue/godot，或缩短自定义名称。")
    elif len(tech) > limits.get("custom_tech_stack_max_chars_web_form", 10):
        warn(f"build.tech_stack 自定义值 '{tech}' 为 {len(tech)} 字符：CLI 允许 ≤20，但网页表单“其他”限 ≤10。",
             "走网页表单时缩短到 10 字符以内，或改用预设 android_spatial。")

    ai_tool = build.get("ai_tool")
    if not ai_tool or not isinstance(ai_tool, str):
        fail("build.ai_tool 缺失（必填且面向用户展示）。",
             "按真实生产工具填写预设：Claude Code / Codex CLI / Cursor / Trae CLI / GitHub Copilot。")
    elif ai_tool in ai_presets:
        pass
    elif len(ai_tool) > limits.get("custom_ai_tool_max_chars_cli", 20):
        fail(f"build.ai_tool={ai_tool!r} 超过 CLI 自定义上限 20 字符。", "改用预设名或缩短。")
    elif len(ai_tool) > limits.get("custom_ai_tool_max_chars_web_form", 10):
        warn(f"build.ai_tool 自定义值 '{ai_tool}' 为 {len(ai_tool)} 字符：CLI 允许 ≤20，但网页表单“其他”限 ≤10。",
             "走网页表单时缩短到 ≤10 字符；字段必须与真实工具链一致，不得照抄模板。")

    ai_model = build.get("ai_model")
    if not ai_model or not isinstance(ai_model, str) or not ai_model.strip():
        fail("build.ai_model 缺失（必填且面向用户展示）。",
             "填写你实际使用的主要模型名（可自定义），例如具体模型版本；必须真实。")

    features = build.get("features")
    if features is None:
        fail("build.features 缺失（至少 1 项枚举）。",
             "从 body_tracking/hand_tracking/eye_tracking/expression_simulation/avatar/"
             "mixed_reality/mixed_reality_capture/controller_support/none 中选择真机已验证的能力。")
    elif not isinstance(features, list) or not features:
        fail("build.features 必须是非空数组。", "至少声明 1 项；只写真机实现并验证、有降级路径的能力。")
    else:
        feats = [str(f) for f in features]
        for f in feats:
            if f not in feature_keys:
                note = feature_fix.get(f, "")
                hint = ("features 只接受 9 个枚举键：body_tracking/hand_tracking/eye_tracking/"
                        "expression_simulation/avatar/mixed_reality/mixed_reality_capture/"
                        "controller_support/none；只声明真机已实现并验证的能力。")
                if note:
                    hint += f" 已知勘误：{note}"
                fail(f"build.features 含非法枚举 '{f}'。", hint)
        if "none" in feats and len(set(feats)) > 1:
            fail("build.features 中 'none' 不可与其他特性组合。",
                 "无任何声明能力时只保留 none；否则删除 none。")

    teammates = build.get("teammates", [])
    if teammates is None:
        teammates = []
    if not isinstance(teammates, list):
        fail("build.teammates 必须是数组。", "无队友写 []。")
    else:
        if len(teammates) > limits.get("teammates_max_count", 3):
            fail(f"build.teammates 最多 3 人，当前 {len(teammates)}。", "删减到 3 人以内（含组长的队伍上限 4 人是赛事报名口径）。")
        names = [str(t) for t in teammates]
        if len(names) != len(set(names)):
            fail("build.teammates 有重复成员。", "去重。")
        for t in names:
            if not t.strip():
                fail("build.teammates 含空名。", "每项填写成员名。")
            elif len(t) > limits.get("teammate_max_chars_cli", 20):
                fail(f"队友名 '{t}' 超过 CLI 上限 20 字符。", "缩短。")
            elif len(t) > limits.get("teammate_max_chars_web_form", 10):
                warn(f"队友名 '{t}' 为 {len(t)} 字符：CLI 允许 ≤20，网页表单限 ≤10。",
                     "走网页表单时缩短到 10 字符以内。")

    # ---- 团队扩展字段与 Gradle 一致性 ----
    working_dir = build.get("working_dir")
    if working_dir is not None and not isinstance(working_dir, str):
        warn("build.working_dir 应为字符串。", "通常为 \".\"（Gradle 根即仓库根）或 \"android\"。")
    apk_path = build.get("apk_path")
    if apk_path and isinstance(apk_path, str):
        expected_apk = rep.repo / apk_path
        if not expected_apk.exists():
            # 不直接 FAIL：可能尚未构建；给出 WARN
            warn(f"build.apk_path 指向的产物当前不存在：{apk_path}。",
                 "提交前在 Gradle 根执行 ./gradlew assembleRelease 生成该 APK；云构建会自行产出。")
    yaml_abi = build.get("abi")
    if isinstance(yaml_abi, list) and info.abis and [str(a) for a in yaml_abi] != info.abis:
        warn(f"build.abi={yaml_abi} 与 app/build.gradle.kts 的 abiFilters={info.abis} 不一致。",
             "两处统一为 [\"arm64-v8a\"]。")
    for key, gradle_val in (("min_sdk", info.min_sdk), ("compile_sdk", info.compile_sdk),
                            ("target_sdk", info.target_sdk)):
        yv = build.get(key)
        if isinstance(yv, int) and gradle_val is not None and yv != gradle_val:
            warn(f"build.{key}={yv} 与 Gradle 配置 {key}={gradle_val} 不一致。",
                 "以 app/build.gradle.kts 为准并同步清单（CI 校验器会交叉核对）。")
    page_kb = build.get("page_size_kb")
    if page_kb is not None and page_kb != 16:
        warn(f"build.page_size_kb={page_kb}；团队 enforce 口径要求 16（ELF LOAD p_align≥0x4000）。",
             "设置 page_size_kb: 16，并确保 useLegacyPackaging=false 与 NDK r27+。")

    spatial = data.get("spatial")
    if spatial is not None:
        if not isinstance(spatial, dict):
            warn("spatial 段应为映射（团队扩展，官方 CLI 会忽略）。", "对照 starter 的 spatial 段。")
        else:
            sdk = spatial.get("sdk")
            if isinstance(sdk, str) and not sdk.startswith("com.pico.spatial:bom:"):
                warn(f"spatial.sdk={sdk!r} 不是 PICO Spatial BOM 坐标。",
                     "团队验证坐标为 com.pico.spatial:bom:6.3.4。")
            elif isinstance(sdk, str) and "6.3.4" not in sdk:
                warn(f"spatial.sdk={sdk} 与本机/云验证基线 6.3.4 不同。",
                     "确认新版本已在离线缓存与云构建验证；否则固定 6.3.4。")
            containers = spatial.get("containers")
            if containers is not None:
                if not isinstance(containers, list):
                    warn("spatial.containers 应为数组。", "每项含 id 与 form(planar|stage)。")
                else:
                    for idx, c in enumerate(containers, 1):
                        if not isinstance(c, dict) or not c.get("id") or c.get("form") not in ("planar", "stage"):
                            warn(f"spatial.containers[{idx}] 结构非法：{c!r}。",
                                 "每项形如 - id: \"XxxWindow\" / form: \"planar\"（可选 style）。")
            if "experimental_api" in spatial and not isinstance(spatial.get("experimental_api"), bool):
                warn("spatial.experimental_api 应为布尔值。", "SDK 6.3.4+ 需为 true，并在 Manifest 配置 meta-data。")

    # 清单整体通过（没有任何 manifest FAIL 时给 PASS；FAIL 已逐条记录）
    if not any(f.id == "manifest" and f.status == "FAIL" for f in rep.findings):
        rep.add("manifest", "PASS",
                "vibelab.yaml 可解析，必填字段、长度、正则、枚举与数组数量符合 rules JSON 契约"
                + ("（含若干 WARN 见上）。" if any(f.id == "manifest" and f.status == "WARN" for f in rep.findings) else "。"))
    return data


def check_media(rep: Report, rules: dict[str, Any], data: dict[str, Any]) -> None:
    app = data.get("app") if isinstance(data.get("app"), dict) else {}
    media_rules = rules.get("media", {})
    specs: list[tuple[str, Any, int, int, int, tuple[str, ...]]] = []

    icon = app.get("icon")
    icon_rule = media_rules.get("icon", {})
    if isinstance(icon, str) and icon.strip():
        specs.append(("app.icon 图标", icon,
                      icon_rule.get("width_px", 1024), icon_rule.get("height_px", 1024),
                      icon_rule.get("max_bytes", 4 * MI_BYTES), ("jpg", "jpeg", "png")))
    land = app.get("landscape")
    land_rule = media_rules.get("landscape_wide", {})
    if isinstance(land, str) and land.strip():
        specs.append(("app.landscape 宽海报", land,
                      land_rule.get("width_px", 2560), land_rule.get("height_px", 1440),
                      land_rule.get("max_bytes", 5 * MI_BYTES), ("jpg", "jpeg", "png")))
    details = app.get("detail_images")
    detail_rule = media_rules.get("detail_image", {})
    if isinstance(details, list):
        for idx, p in enumerate(details, 1):
            if isinstance(p, str) and p.strip():
                specs.append((f"app.detail_images[{idx}] 详情图", p,
                              detail_rule.get("width_px", 2560), detail_rule.get("height_px", 1440),
                              detail_rule.get("max_bytes_each", 5 * MI_BYTES),
                              ("jpg", "jpeg", "png")))

    for role, rel, want_w, want_h, max_bytes, exts in specs:
        if rel.startswith("uri:"):
            rep.add("media", "PASS", f"{role}：远程资产（{rel[:48]}…），跳过本地文件校验。")
            continue
        path = Path(rel)
        if not path.is_absolute():
            path = rep.repo / path
        if not path.is_file():
            rep.add("media", "FAIL", f"{role} 文件不存在：{rel}",
                    "修正 vibelab.yaml 路径（相对 Gradle 根），或运行 tools/make_icon.py / make_poster.py 生成物料。")
            continue
        size = path.stat().st_size
        info = read_image_header(path)
        ext = path.suffix.lower().lstrip(".")
        hard_problems: list[str] = []
        soft_problems: list[str] = []
        if info is None:
            rep.add("media", "FAIL", f"{role}（{rel}）无法识别为 JPEG/PNG 图片。",
                    "用 make_icon.py/make_poster.py 或标准图像工具重新导出 JPG/PNG。")
            continue
        fmt = info["format"]
        if fmt not in ("jpeg", "png"):
            hard_problems.append(f"内容格式 {fmt} 不是 JPEG/PNG")
        if ext not in exts:
            hard_problems.append(f"扩展名 .{ext} 不在允许列表 {exts}")
        mismatch_ext = (fmt == "jpeg" and ext not in ("jpg", "jpeg")) or (fmt == "png" and ext != "png")
        if mismatch_ext:
            soft_problems.append("扩展名与实际内容格式不一致（CLI 按内容嗅探，网页表单按扩展名）")
        if info["width"] != want_w or info["height"] != want_h:
            hard_problems.append(f"尺寸 {info['width']}x{info['height']}，要求精确 {want_w}x{want_h}")
        if size > max_bytes:
            hard_problems.append(f"体积 {size / MI_BYTES:.2f} MiB 超过上限 {max_bytes / MI_BYTES:.0f} MiB")

        detail = (f"{rel}：{fmt.upper()} {info['width']}x{info['height']}，{size / 1024:.0f} KiB"
                  f"（要求 {want_w}x{want_h}，≤{max_bytes / MI_BYTES:.0f} MiB）")
        if hard_problems:
            rep.add("media", "FAIL", f"{role} {detail}；问题：{'；'.join(hard_problems)}。",
                    "用 tools/make_poster.py 按精确像素重新生成；注意 CLI 强制精确尺寸与字节上限。")
        elif soft_problems:
            rep.add("media", "WARN", f"{role} {detail}；{'；'.join(soft_problems)}。",
                    "按真实格式改扩展名或重新导出为与扩展名一致的 JPG/PNG。")
        else:
            rep.add("media", "PASS", f"{role} {detail}。")

    # 视频
    app_videos = app.get("videos") if isinstance(app.get("videos"), list) else []
    video_rule = media_rules.get("video", {})
    for idx, item in enumerate(app_videos, 1):
        if not isinstance(item, dict):
            continue
        for field_name, want_w, want_h, max_b in (
            ("file", None, None, video_rule.get("max_bytes_each", 500 * MI_BYTES)),
            ("cover", 2560, 1440, media_rules.get("video", {}).get("cover_max_bytes", 5 * MI_BYTES)),
        ):
            rel = item.get(field_name)
            if not isinstance(rel, str) or not rel.strip() or rel.startswith("uri:"):
                continue
            path = Path(rel)
            if not path.is_absolute():
                path = rep.repo / path
            role = f"app.videos[{idx}].{field_name}"
            if not path.is_file():
                rep.add("media", "FAIL", f"{role} 文件不存在：{rel}", "修正路径或移除该视频条目。")
                continue
            size = path.stat().st_size
            if field_name == "file":
                if path.suffix.lower() != ".mp4" or not mp4_ftyp_ok(path):
                    rep.add("media", "FAIL", f"{role}（{rel}）不是合法 MP4（缺少 ftyp 魔数）。",
                            "导出 H.264 MP4（1080p/1440p，建议 30fps）。")
                elif size > max_b:
                    rep.add("media", "FAIL", f"{role} 体积 {size / MI_BYTES:.1f} MiB 超过 500 MiB。", "压缩或缩短视频。")
                else:
                    rep.add("media", "PASS", f"{role}：MP4 ftyp 正常，{size / MI_BYTES:.1f} MiB（分辨率需为 1080p/1440p）。")
            else:
                info = read_image_header(path)
                if info is None or info["width"] != want_w or info["height"] != want_h or size > max_b:
                    rep.add("media", "FAIL",
                            f"{role} 封面规格不符（要求 {want_w}x{want_h} JPG/PNG ≤5MiB）。",
                            "用 2560x1440 封面图；平台也可自动取视频首帧。")
                else:
                    rep.add("media", "PASS", f"{role}：封面 {info['width']}x{info['height']}，{size / 1024:.0f} KiB。")


def check_contest_poster(rep: Report, rules: dict[str, Any]) -> None:
    rule = rules.get("media", {}).get("square_poster_contest", {})
    want_w = rule.get("width_px", 1024)
    want_h = rule.get("height_px", 1024)
    max_bytes = rule.get("max_bytes", 5 * MI_BYTES)
    candidates: list[Path] = []
    for p in _walk_files(rep.repo):
        name = p.name.lower()
        if p.suffix.lower() in (".jpg", ".jpeg", ".png") and "square" in name and (
            "poster" in name or "banner" in name
        ):
            candidates.append(p)
    if not candidates:
        rep.add("contest_poster", "WARN",
                "未发现 1024x1024 赛事方海报（常见命名 store/square-poster-1024.jpg 或 assets/banner-square-1024x1024.png）。",
                "若参加 PICO Space Program，赛规材料需要 1024x1024 JPG ≤5MiB 方海报；"
                "可用 tools/make_poster.py 生成。仅上架 Vibe Lab 不强制。")
        return
    for p in candidates[:5]:
        info = read_image_header(p)
        size = p.stat().st_size
        rel = p.relative_to(rep.repo)
        if info and info["width"] == want_w and info["height"] == want_h and size <= max_bytes:
            rep.add("contest_poster", "PASS",
                    f"赛事方海报 {rel}：{info['width']}x{info['height']} {info['format'].upper()}，{size / 1024:.0f} KiB。")
        else:
            rep.add("contest_poster", "FAIL",
                    f"赛事方海报 {rel} 规格不符："
                    + (f"{info['width']}x{info['height']}" if info else "无法识别图片")
                    + f"，{size / MI_BYTES:.2f} MiB；要求 {want_w}x{want_h} ≤{max_bytes / MI_BYTES:.0f} MiB。",
                    "用 tools/make_poster.py 重新生成 1024x1024 方海报。")


def check_contest_prefix(rep: Report, data: dict[str, Any]) -> None:
    app = data.get("app") if isinstance(data.get("app"), dict) else {}
    desc = app.get("description")
    if not isinstance(desc, str) or not desc.strip():
        return
    first_line = next((ln.strip() for ln in desc.splitlines() if ln.strip()), "")
    prefix = "【PICO Space Program 参赛作品】"
    if first_line.startswith(prefix):
        rep.add("contest_prefix", "PASS", "app.description 首行包含 Space Program 参赛前缀。")
    else:
        rep.add("contest_prefix", "WARN",
                "app.description 首行未发现参赛前缀【PICO Space Program 参赛作品】。",
                "若参加 2026 PICO Space Program，按团队多份口径需在简介首行加该前缀"
                "（官方 PDF/表单尚未逐字证实，提交前以当期赛事表单/FAQ 为准）；不参赛则忽略。")


def check_placeholders(rep: Report, data: dict[str, Any]) -> None:
    hits: list[tuple[str, str]] = []

    def walk(node: Any, path: str) -> None:
        if isinstance(node, dict):
            for k, v in node.items():
                walk(v, f"{path}.{k}" if path else str(k))
        elif isinstance(node, list):
            for idx, v in enumerate(node):
                walk(v, f"{path}[{idx}]")
        elif isinstance(node, str):
            if path in ("build.ai_tool", "build.ai_model"):
                return  # 由 ai_fields 检查负责
            m = PLACEHOLDER_RE.search(node)
            if m:
                preview = node.strip().replace("\n", " ")[:60]
                hits.append((path, f"{m.group(0)} in \"{preview}\""))

    walk(data, "")
    if hits:
        for path, detail in hits:
            rep.add("placeholder", "WARN", f"清单字段 {path} 仍含占位标记：{detail}。",
                    "提交前替换为真实内容；模板自带的 TODO 说明不得进入正式提交的文案。")
    else:
        rep.add("placeholder", "PASS", "vibelab.yaml 所有字符串字段未发现 TODO/示例/placeholder 等占位标记。")


def check_ai_fields(rep: Report, data: dict[str, Any]) -> None:
    build = data.get("build") if isinstance(data.get("build"), dict) else {}
    tool = build.get("ai_tool")
    model = build.get("ai_model")
    problems: list[str] = []
    if not isinstance(tool, str) or not tool.strip():
        problems.append("ai_tool 为空")
    elif _is_placeholder(tool):
        problems.append(f"ai_tool={tool!r} 仍是占位值")
    if not isinstance(model, str) or not model.strip():
        problems.append("ai_model 为空")
    elif _is_placeholder(model):
        problems.append(f"ai_model={model!r} 仍是占位值")
    if problems:
        rep.add("ai_fields", "WARN" if all("占位" in p or "仍是" in p for p in problems) else "FAIL",
                "AI 字段问题：" + "；".join(problems) + "。",
                "AI IDE 与模型名在 Vibe Lab 面向用户展示，必须按这件作品真实的生产工具链如实填写，"
                "不得照抄模板或编造模型。")
    else:
        rep.add("ai_fields", "PASS",
                f"AI 字段已填写：ai_tool=\"{tool}\"，ai_model=\"{model}\"。"
                "提交前请再次确认与本仓库实际工具链一致（真实性由创作者负责）。")


# ---------------------------------------------------------------------------
# APK 检查
# ---------------------------------------------------------------------------

def check_apk(rep: Report) -> None:
    apk = rep.apk
    assert apk is not None
    if not apk.is_file():
        rep.add("apk_size", "FAIL", f"--apk 指定的 APK 不存在：{apk}",
                "先执行 ./gradlew assembleRelease（或 assembleDebug）产出 APK。")
        return

    size = apk.stat().st_size
    if size >= APK_HARD_LIMIT_BYTES:
        rep.add("apk_size", "FAIL",
                f"APK 体积 {size / MI_BYTES:.1f} MiB ≥ 100 MiB（GitHub 单文件上限）。",
                "移除冗余资产/ABI/调试符号，或压缩资源；不要用 Git LFS。")
    elif size >= APK_WARN_LIMIT_BYTES:
        rep.add("apk_size", "WARN",
                f"APK 体积 {size / MI_BYTES:.1f} MiB，超过 50 MiB 警告线（硬上限 100 MiB）。",
                "检查 assets 与原生库，考虑按需下载或压缩。")
    else:
        rep.add("apk_size", "PASS", f"APK 体积 {size / MI_BYTES:.2f} MiB < 100 MiB。")

    # zipalign
    zipalign = find_zipalign()
    if not zipalign:
        rep.add("apk_zipalign", "WARN",
                "未找到 build-tools/zipalign（设置 ANDROID_HOME 或安装 Android SDK build-tools）。",
                "安装 build-tools 35.0.0+ 并 export ANDROID_HOME=$HOME/Library/Android/sdk 后重跑。")
    else:
        try:
            proc = subprocess.run(
                [zipalign, "-c", "-P", "16", "-v", "4", str(apk)],
                capture_output=True, text=True, timeout=300,
            )
            output = (proc.stdout or "") + (proc.stderr or "")
            if proc.returncode == 0:
                rep.add("apk_zipalign", "PASS",
                        f"zipalign -c -P 16 -v 4 校验通过（{zipalign}）：zip 条目 4 字节对齐且原生库 16KB 页对齐。")
            else:
                tail = "\n".join(output.strip().splitlines()[-8:])
                rep.add("apk_zipalign", "FAIL",
                        f"zipalign -c -P 16 校验失败（exit {proc.returncode}）。末尾输出：\n{tail}",
                        "用 AGP 8.5+ 构建、packaging.jniLibs.useLegacyPackaging=false；"
                        "必要时手动 `zipalign -P 16 -f 4 in.apk out.apk` 后再签名。")
        except subprocess.TimeoutExpired:
            rep.add("apk_zipalign", "FAIL", "zipalign 校验超时（>300s）。", "单独运行 zipalign 排查。")
        except OSError as exc:
            rep.add("apk_zipalign", "WARN", f"无法执行 zipalign：{exc}", "检查 build-tools 可执行权限。")

    # 原生库 ELF 对齐 + ABI 集合
    try:
        with zipfile.ZipFile(apk) as zf:
            names = zf.namelist()
            sos = [n for n in names if n.startswith("lib/") and n.endswith(".so")]
            abis = sorted({n.split("/")[1] for n in sos if n.count("/") >= 2})
            if not sos:
                rep.add("apk_native_align", "PASS",
                        "APK 内没有 lib/*/*.so 原生库（纯 Kotlin/Compose 包），ELF 16KB 对齐不适用。")
            else:
                bad: list[str] = []
                min_align: Optional[int] = None
                for name in sos:
                    aligns = elf_load_alignments(zf.read(name))
                    if aligns is None:
                        bad.append(f"{name}（非 ELF）")
                        continue
                    loads = [a for a in aligns if a > 0]
                    if not loads:
                        continue
                    m = min(loads)
                    min_align = m if min_align is None else min(min_align, m)
                    if m < ALIGN_16K:
                        bad.append(f"{name}（最小 PT_LOAD p_align=0x{m:x} < 0x4000）")
                abi_extra = [a for a in abis if a != "arm64-v8a"]
                if bad or abi_extra:
                    msg_parts = []
                    if bad:
                        msg_parts.append("未达 16KB 对齐：" + "；".join(bad[:10])
                                          + (" 等" if len(bad) > 10 else ""))
                    if abi_extra:
                        msg_parts.append(f"含非 arm64-v8a ABI 目录：{abi_extra}")
                    rep.add("apk_native_align", "FAIL", "；".join(msg_parts) + "。",
                            "升级 NDK r27+ 重新编译原生库（或要求 AAR 提供 16KB 对齐产物），"
                            "并设置 abiFilters=arm64-v8a、useLegacyPackaging=false。")
                else:
                    rep.add("apk_native_align", "PASS",
                            f"APK 内 {len(sos)} 个 .so 全部为 ELF 且 PT_LOAD p_align ≥ 0x4000"
                            f"（最小 0x{min_align:x}）；ABI 目录：{abis}。")
    except zipfile.BadZipFile:
        rep.add("apk_native_align", "FAIL", "APK 不是合法 ZIP/APK，无法检查原生库。",
                "重新执行 ./gradlew assembleRelease 产出完整 APK。")
    except OSError as exc:
        rep.add("apk_native_align", "WARN", f"读取 APK 原生库失败：{exc}", "检查 APK 文件是否可读。")


# ---------------------------------------------------------------------------
# 编排与输出
# ---------------------------------------------------------------------------

def run_checks(repo_path: str | Path, apk_path: Optional[str | Path] = None,
               rules: Optional[dict[str, Any]] = None) -> Report:
    repo = Path(repo_path).resolve()
    apk = Path(apk_path).resolve() if apk_path else None
    if rules is None:
        rules = load_rules(Path(__file__).resolve().parent, repo)
    rep = Report(repo, rules, apk)

    info = collect_gradle_info(repo)

    check_repo_shape(rep, info)
    check_forbidden(rep, info)
    check_wrapper(rep, info, rules)
    check_agp(rep, info, rules)
    check_sdk(rep, info, rules)
    check_java_target(rep, info)
    check_abi(rep, info, rules)
    check_legacy_packaging(rep, info)
    check_package_name(rep, info)

    data = check_manifest(rep, rules, info)
    if isinstance(data, dict):
        check_media(rep, rules, data)
        check_contest_poster(rep, rules)
        check_contest_prefix(rep, data)
        check_placeholders(rep, data)
        check_ai_fields(rep, data)
    else:
        # 清单缺失时仍尝试扫描赛事方海报（可能放在 assets/）
        check_contest_poster(rep, rules)

    if apk is None:
        # 未显式 --apk：构建后自动探测产物，让 README/CI 的裸命令也能跑
        # zipalign -P 16 与 ELF 16KB 对齐这一硬门禁；无产物则安静跳过。
        apk = auto_detect_apk(repo, data if isinstance(data, dict) else None)
        if apk is not None:
            rep.apk = apk

    if apk is not None:
        # 仅当 APK 真实存在时做时效检查；APK 缺失时保持既有行为
        # （check_apk 对显式 --apk 缺失给 FAIL，自动探测缺失则根本不会进入）。
        if apk.is_file():
            check_apk_staleness(rep)
        check_apk(rep)

    return rep


def render_human(rep: Report) -> str:
    lines: list[str] = []
    lines.append("=" * 78)
    lines.append(f"Vibe Lab 提交前检查 v{CHECKER_VERSION}")
    lines.append(f"仓库路径 : {rep.repo}")
    lines.append(f"规则基线 : {rep.rules.get('_source', 'builtin')} "
                 f"(schema {rep.rules.get('schema_version', '?')}, "
                 f"证据基准 {rep.rules.get('evidence_date', '?')})")
    if rep.apk:
        lines.append(f"APK 路径 : {rep.apk}")
    lines.append("=" * 78)
    for f in rep.findings:
        lines.append(f"[{f.status}] {f.title}")
        for sub in f.message.splitlines():
            lines.append(f"        {sub}")
        if f.hint:
            lines.append(f"        修复建议: {f.hint}")
    lines.append("-" * 78)
    c = rep.counts()
    lines.append(f"汇总: PASS {c['PASS']} · WARN {c['WARN']} · FAIL {c['FAIL']}")
    if rep.has_fail:
        lines.append("结论: FAIL — 存在必须修复的问题；请按上述修复建议处理后重跑。")
    elif c["WARN"]:
        lines.append("结论: PASS（无阻断项；存在 WARN，提交前应逐项确认，占位符必须替换为真实内容）。")
    else:
        lines.append("结论: PASS — 全部检查通过，可进入构建与提交流程。")
    return "\n".join(lines)


def main(argv: Optional[list[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        prog="vibelab_check.py",
        description="PICO Vibe Lab 提交前自检器（stdlib only）：仓库/Gradle/清单/物料/APK 检查。",
    )
    parser.add_argument("repo_path", nargs="?", default=".",
                        help="Gradle 工程根目录（默认当前目录）")
    parser.add_argument("--apk", default=None,
                        help="APK 路径，执行 zipalign/16KB/体积检查；省略时自动探测 "
                             "vibelab.yaml build.apk_path 与 app/build/outputs 标准产物")
    parser.add_argument("--json", action="store_true", help="输出 JSON")
    parser.add_argument("--version", action="version", version=f"vibelab_check {CHECKER_VERSION}")
    args = parser.parse_args(argv)

    repo = Path(args.repo_path)
    if not repo.is_dir():
        print(f"错误: 仓库路径不存在或不是目录: {repo}", file=sys.stderr)
        return 2

    rep = run_checks(repo, args.apk)
    if args.json:
        print(json.dumps(rep.to_dict(), ensure_ascii=False, indent=2))
    else:
        print(render_human(rep))
    return 1 if rep.has_fail else 0


if __name__ == "__main__":
    sys.exit(main())
