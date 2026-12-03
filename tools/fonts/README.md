# Bundled fonts

`NotoSansSC-VF.ttf` is the **Noto Sans SC** variable font (weight axis 100–900),
copied unmodified (only the file name was simplified) from the local Pico Asset
Library mirror of the official `google/fonts` repository:

- Upstream: https://github.com/google/fonts/tree/main/ofl/notosanssc
- Source file: `NotoSansSC[wght].ttf`
- SHA-256: `a3041811a78c361b1de50f953c805e0244951c21c5bd412f7232ef0d899af0da`
- License: SIL Open Font License 1.1, full text in [`NotoSansSC-OFL.txt`](./NotoSansSC-OFL.txt)
- Copyright 2014-2021 Adobe (http://www.adobe.com/), with Reserved Font Name 'Source'.

The font is bundled so `tools/make_poster.py` can render Chinese poster and detail
text deterministically without downloading anything at build time. The OFL permits
free commercial use, embedding and redistribution; the license text must travel with
the font, which it does here. Do not sell the font by itself, and do not rename a
modified derivative with the reserved names.

The Android app itself does not bundle this font; it uses the PICO Spatial Compose
system typography. This file is only used by the store-material pipeline.
