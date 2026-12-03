#!/usr/bin/env python3
"""Rename the VibeLab Starter Android package (applicationId + namespace + sources).

The template ships with package ``io.github.boulea7.vibelabstarter``. Before your
first Vibe Lab submission you MUST change it to your own unique reverse-DNS id
(package names are immutable after the first submission and must not reuse the
template default). This script:

  1. Moves app/src/main/{kotlin,java}/<old/package/path> to <new/package/path>
  2. Rewrites `package ...` / `import ...` and every textual occurrence of the old
     package in Gradle, Kotlin/Java, XML, properties, TOML, YAML and Markdown files
     under the repository (build outputs and VCS/tool caches are skipped)
  3. Leaves tools/rename_package.py itself untouched so its default stays documented

It does NOT rename the app display name, vibelab.yaml fields or the GitHub repo URL;
the script prints those follow-up steps.

Usage:
  python3 tools/rename_package.py io.github.yourname.yourapp
  python3 tools/rename_package.py --new-package io.github.yourname.yourapp --dry-run
  python3 tools/rename_package.py --old-package com.example.old --new-package io.x.y

The script uses only the Python standard library and runs under ``python3 -I``.
"""

from __future__ import annotations

import argparse
import re
import shutil
import sys
from pathlib import Path

DEFAULT_OLD_PACKAGE = "io.github.boulea7.vibelabstarter"

PACKAGE_RE = re.compile(r"^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]+)+$")
# Creators must not ship the template/example markers as their final id.
FORBIDDEN_MARKERS = ("com.example", "example.", ".template", "template.", "com.defaultcompany")

TEXT_SUFFIXES = {
    ".kt", ".kts", ".java", ".xml", ".md", ".properties", ".toml",
    ".yaml", ".yml", ".json", ".pro", ".cfg", ".conf",
}
SKIP_DIRS = {
    ".git", ".gradle", ".kotlin", ".idea", "build", "__pycache__",
    ".venv", "venv", "node_modules", ".vibelab",
}
# The rename tool keeps its own documented default constant.
SKIP_FILES = {"rename_package.py"}


def validate_package(pkg: str) -> str:
    pkg = pkg.strip()
    if not PACKAGE_RE.match(pkg):
        raise SystemExit(
            f"ERROR: invalid package id {pkg!r}. Expected reverse-DNS like "
            "io.github.yourname.yourapp (lowercase segments, at least two dots)."
        )
    for marker in FORBIDDEN_MARKERS:
        if marker in pkg:
            raise SystemExit(
                f"ERROR: package {pkg!r} still contains template/example marker {marker!r}; "
                "choose your own unique package id."
            )
    return pkg


def package_to_path(pkg: str) -> Path:
    return Path(*pkg.split("."))


def iter_text_files(root: Path):
    for path in root.rglob("*"):
        if not path.is_file():
            continue
        if any(part in SKIP_DIRS for part in path.relative_to(root).parts):
            continue
        if path.name in SKIP_FILES:
            continue
        if path.suffix.lower() in TEXT_SUFFIXES:
            yield path


def replace_in_file(path: Path, old: str, new: str, dry_run: bool) -> int:
    try:
        text = path.read_text(encoding="utf-8")
    except (UnicodeDecodeError, OSError):
        return 0
    count = text.count(old)
    if count == 0:
        return 0
    if not dry_run:
        path.write_text(text.replace(old, new), encoding="utf-8")
    return count


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Rewrite the VibeLab Starter package id and move source directories.",
    )
    parser.add_argument("new_package_pos", nargs="?", help="New package id, e.g. io.github.you.yourapp")
    parser.add_argument("--new-package", dest="new_package", default=None, help="New package id")
    parser.add_argument("--old-package", default=DEFAULT_OLD_PACKAGE, help=f"Current package (default: {DEFAULT_OLD_PACKAGE})")
    parser.add_argument("--repo-root", type=Path, default=Path(__file__).resolve().parent.parent,
                        help="Repository root (default: parent of tools/)")
    parser.add_argument("--dry-run", action="store_true", help="Print changes without writing anything")
    args = parser.parse_args(argv)

    new_pkg = validate_package(args.new_package or args.new_package_pos or "")
    old_pkg = args.old_package.strip()
    if not PACKAGE_RE.match(old_pkg):
        print(f"ERROR: invalid --old-package {old_pkg!r}", file=sys.stderr)
        return 2
    if old_pkg == new_pkg:
        print(f"Package is already {new_pkg}; nothing to do.")
        return 0

    root = args.repo_root.resolve()
    if not (root / "settings.gradle.kts").exists() or not (root / "app").is_dir():
        print(f"ERROR: {root} does not look like the VibeLab Starter repo root "
              "(missing settings.gradle.kts or app/). Pass --repo-root.", file=sys.stderr)
        return 2

    old_rel = package_to_path(old_pkg)
    new_rel = package_to_path(new_pkg)

    # 1. Move source package directories (kotlin and/or java roots).
    moved = []
    for source_root_name in ("kotlin", "java"):
        source_root = root / "app/src/main" / source_root_name
        old_dir = source_root / old_rel
        if not old_dir.is_dir():
            continue
        new_dir = source_root / new_rel
        if new_dir.exists():
            print(f"ERROR: target directory already exists: {new_dir}", file=sys.stderr)
            return 1
        if args.dry_run:
            print(f"[dry-run] move {old_dir.relative_to(root)} -> {new_dir.relative_to(root)}")
        else:
            new_dir.parent.mkdir(parents=True, exist_ok=True)
            shutil.move(str(old_dir), str(new_dir))
            # Remove now-empty ancestor package dirs up to the source root.
            parent = old_dir.parent
            while parent.is_dir() and parent != source_root and not any(parent.iterdir()):
                parent.rmdir()
                parent = parent.parent
        moved.append(str(old_dir.relative_to(root)))

    if not moved:
        # Maybe the package was already renamed in a previous run but files still
        # contain the old id? Report clearly.
        print(f"ERROR: no source directory for old package {old_pkg} under app/src/main/{{kotlin,java}}.",
              file=sys.stderr)
        print("       If you already renamed once, pass --old-package <current-package>.", file=sys.stderr)
        return 1

    # 2. Rewrite textual occurrences (dotted ids and slash-form package paths).
    old_path_form = old_pkg.replace(".", "/")
    new_path_form = new_pkg.replace(".", "/")
    total_replacements = 0
    changed_files = 0
    for path in iter_text_files(root):
        count = replace_in_file(path, old_pkg, new_pkg, args.dry_run)
        count += replace_in_file(path, old_path_form, new_path_form, args.dry_run)
        if count:
            changed_files += 1
            total_replacements += count
            action = "[dry-run] rewrite" if args.dry_run else "rewrote"
            print(f"  {action} {path.relative_to(root)} ({count} occurrence(s))")

    mode = "DRY RUN" if args.dry_run else "DONE"
    print(f"\n{mode}: package {old_pkg} -> {new_pkg}")
    print(f"  moved {len(moved)} source tree(s); updated {changed_files} file(s), {total_replacements} occurrence(s).")
    if not args.dry_run:
        print("\nFollow-up checklist:")
        print("  1. Set the app display name in app/src/main/res/values*/strings.xml (app_name).")
        print("  2. Fill vibelab.yaml: app.name/slogan/description, build.repo_url, ai_tool, ai_model.")
        print("  3. Regenerate store assets with tools/make_icon.py and tools/make_poster.py.")
        print("  4. Build: ./gradlew assembleDebug && ./gradlew assembleRelease")
        print("  5. Run the rule checker: python3 tools/vibelab_check.py")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
