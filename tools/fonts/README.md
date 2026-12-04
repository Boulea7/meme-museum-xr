# Bundled fonts

`NotoSansSC-VF.ttf` is the **Noto Sans SC** variable font (weight axis 100–900),
copied unmodified (only the file name was simplified) from the local Pico Asset
Library mirror of the official `google/fonts` repository:

- Upstream: https://github.com/google/fonts/tree/main/ofl/notosanssc
- Source file: `NotoSansSC[wght].ttf`
- SHA-256: `a3041811a78c361b1de50f953c805e0244951c21c5bd412f7232ef0d899af0da`
- License: SIL Open Font License 1.1, full text in [`NotoSansSC-OFL.txt`](./NotoSansSC-OFL.txt)
- Copyright 2014-2021 Adobe (http://www.adobe.com/), with Reserved Font Name 'Source'.

`NotoSerifSC-VF.ttf` is the **Noto Serif SC** variable font (weight axis
200–900), copied unmodified from the same local source snapshot
`/tmp/claude-takeover/font-serif-20261204/NotoSerifSC-VF.ttf` (SHA-256
`050080d9255a86808f2945bffac582b31ef32bc36411ce29563b4961670c66f9`; the
same source recorded by `tools/subset_noto_serif.py:15` for the web woff2
subset). It renders the large Chinese display titles on the wide and square
store posters in a Song/Serif face; the English wordmark, chips and pills
stay on Noto Sans SC.

- Upstream: https://github.com/google/fonts/tree/main/ofl/notoserifsc
- Source file: `NotoSerifSC[wght].ttf`
- License: SIL Open Font License 1.1, full text in [`NotoSerifSC-OFL.txt`](./NotoSerifSC-OFL.txt)
- Copyright 2017-2021 Adobe (http://www.adobe.com/), with Reserved Font Name 'Source'.

The fonts are bundled so `tools/make_poster.py` can render Chinese poster and
detail text deterministically without downloading anything at build time. The
OFL permits free commercial use, embedding and redistribution; the license text
must travel with each font, which it does here. Do not sell the fonts by
themselves, and do not rename a modified derivative with the reserved names.

The Android app itself does not bundle either font; it uses the PICO Spatial
Compose system typography (the web app self-hosts a subset of Noto Serif SC as
woff2 under `web/art/fonts/`). These TTFs are only used by the store-material
pipeline.
