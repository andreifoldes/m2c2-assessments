"""Make the Symbol Search intro screens follow number_of_top_pairs.

Patches the vendored m2c2kit bundle (index.js and index.min.js, in dist/ and modules/):
  * registers the Top2/Top4 intro images made by gen_symbol_search_intro.py (lazy-loaded),
  * picks gameImage / gameImageOutlinedCards + "Top<N>" from number_of_top_pairs
    (3 keeps the shipped images).
Idempotent. Re-run after upgrading the bundled m2c2kit version.

Usage: python3 scripts/patch_symbol_search_intro.py
"""

from __future__ import annotations

import re
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
VERSION = "0.8.33"
TARGETS = [
    REPO / base / "@m2c2kit" / f"assessment-symbol-search@{VERSION}/dist" / name
    for base in ("dist/modules", "modules")
    for name in ("index.js", "index.min.js")
]
MARKER = "gameImageTop2"
VARIANTS = (2, 4)


def image_entries(minified: bool) -> str:
    """Declarations for the Top2/Top4 images, in the style of the surrounding file."""
    entries = []
    for base in ("gameImage", "gameImageOutlinedCards"):
        for n in VARIANTS:
            name = f"{base}Top{n}"
            if minified:
                entries.append(f'{{imageName:"{name}",height:340,width:255,url:"images/{name}.png",localize:!0,lazy:!0}}')
            else:
                entries.append(
                    f'{{\n          imageName: "{name}",\n          height: 340,\n          width: 255,\n'
                    f'          url: "images/{name}.png",\n          localize: true,\n          lazy: true\n        }}'
                )
    return entries


def patch(path: Path) -> bool:
    text = path.read_text()
    if MARKER in text:
        return False
    minified = path.name.endswith(".min.js")
    if minified:
        game = "e"
        suffix = f'(({game}.getParameter("number_of_top_pairs")==2||{game}.getParameter("number_of_top_pairs")==4)?"Top"+{game}.getParameter("number_of_top_pairs"):"")'
        decl_anchor = 'url:"images/gameImageOutlinedCards.png",localize:!0}'
        text = text.replace(decl_anchor, decl_anchor + "," + ",".join(image_entries(True)), 1)
        for name in ("gameImage", "gameImageOutlinedCards"):
            text, n = re.subn(rf'imageName:"{name}",imageAboveText', f'imageName:"{name}"+{suffix},imageAboveText', text)
            assert n == 1, (path, name, n)
    else:
        suffix = 'introImageSuffix'
        decl_anchor = 'url: "images/gameImageOutlinedCards.png",\n          localize: true\n        }'
        assert decl_anchor in text, path
        text = text.replace(decl_anchor, decl_anchor + ", " + ", ".join(image_entries(False)), 1)
        for name in ("gameImage", "gameImageOutlinedCards"):
            text, n = re.subn(rf'imageName: "{name}",\n(\s+)imageAboveText', rf'imageName: "{name}" + {suffix},\n\1imageAboveText', text)
            assert n == 1, (path, name, n)
        switch = '      switch (game.getParameter("instruction_type")) {'
        assert switch in text, path
        text = text.replace(
            switch,
            '      // Intro pictures follow the task design: 2 and 4 top cards have their own images.\n'
            '      const introTopPairs = game.getParameter("number_of_top_pairs");\n'
            '      const introImageSuffix = introTopPairs === 2 || introTopPairs === 4 ? `Top${introTopPairs}` : "";\n'
            + switch,
            1,
        )
    assert "imageName:\"gameImage\"" not in text or minified
    path.write_text(text)
    return True


if __name__ == "__main__":
    for target in TARGETS:
        print(("patched " if patch(target) else "already patched ") + str(target.relative_to(REPO)))
