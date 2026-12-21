"""Patch LaTeX Workshop's out/src/parse/find.js in both VS Code and Antigravity IDE
so the Math Preview panel renders $$...$$ display math blocks just like \\[...\\].

Usage:
    python scripts/patch-math-preview.py

Idempotent: safe to re-run after LaTeX Workshop updates.
"""

from __future__ import annotations

import os
import shutil
import subprocess
from pathlib import Path

PATCH_MARKER = "// --- paz-patch: findDoubleDollarMath ---"

HELPER_CODE = f"""{PATCH_MARKER}
function findDoubleDollarMath(document, position) {{
    const limit = vscode.workspace.getConfiguration('latex-workshop').get('hover.preview.maxLines') || 20;
    const maxLine = Math.min(document.lineCount - 1, position.line + limit);
    let openPos = undefined;
    for (let ln = 0; ln <= maxLine; ln++) {{
        const line = (0, utils_1.stripCommentsAndVerbatim)(document.lineAt(ln).text);
        let col = 0;
        while (col < line.length) {{
            const ch = line[col];
            if (ch === '\\\\') {{
                col += 2;
                continue;
            }}
            if (ch === '$' && line[col + 1] === '$') {{
                if (!openPos) {{
                    openPos = new vscode.Position(ln, col);
                }} else {{
                    const endPos = new vscode.Position(ln, col + 2);
                    const range = new vscode.Range(openPos, endPos);
                    if (range.contains(position)) {{
                        return {{ texString: document.getText(range), range, envname: '$$' }};
                    }}
                    openPos = undefined;
                }}
                col += 2;
                continue;
            }}
            col += 1;
        }}
        if (ln > position.line && !openPos) {{
            break;
        }}
    }}
    return;
}}
"""

OLD_RETURN = """    if (beginPos) {
        texMath = findTeX(document, beginPos);
        if (texMath) {
            const beginEndRange = texMath.range;
            if (beginEndRange.contains(position)) {
                return texMath;
            }
        }
    }
    return;
}"""

NEW_RETURN = """    if (beginPos) {
        texMath = findTeX(document, beginPos);
        if (texMath) {
            const beginEndRange = texMath.range;
            if (beginEndRange.contains(position)) {
                return texMath;
            }
        }
    }
    const ddMath = findDoubleDollarMath(document, position);
    if (ddMath) {
        return ddMath;
    }
    return;
}"""


def patch_file(find_js: Path, label: str) -> None:
    text = find_js.read_text(encoding="utf-8")
    bak = find_js.with_suffix(".js.orig.bak")
    if not bak.exists() and PATCH_MARKER not in text:
        shutil.copy2(find_js, bak)

    if PATCH_MARKER in text:
        print(f"Already patched -> [{label}] {find_js}")
        return

    anchor = "function findMath(document, position) {"
    assert anchor in text, f"Could not find anchor in {find_js}"
    assert OLD_RETURN in text, f"Could not find return block in {find_js}"

    patched = text.replace(anchor, HELPER_CODE + anchor, 1)
    patched = patched.replace(OLD_RETURN, NEW_RETURN, 1)

    find_js.write_text(patched, encoding="utf-8")
    res = subprocess.run(["node", "-c", str(find_js)], capture_output=True, text=True)
    if res.returncode != 0:
        shutil.copy2(bak, find_js)
        raise RuntimeError(f"Syntax check failed for {find_js}: {res.stderr}")
    print(f"Patched & verified -> [{label}] {find_js}")


def main() -> None:
    userprofile = Path(os.environ["USERPROFILE"])
    targets = [
        ("VS Code", userprofile / ".vscode" / "extensions"),
        ("Antigravity IDE", userprofile / ".antigravity-ide" / "extensions"),
    ]
    found = 0
    for label, ext_root in targets:
        if not ext_root.exists():
            continue
        for lw_dir in ext_root.glob("james-yu.latex-workshop-*"):
            find_js = lw_dir / "out" / "src" / "parse" / "find.js"
            if find_js.exists():
                patch_file(find_js, f"{label} ({lw_dir.name})")
                found += 1
    assert found > 0, "No LaTeX Workshop installations found!"


if __name__ == "__main__":
    main()
