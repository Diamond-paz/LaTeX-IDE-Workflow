"""Patch LaTeX Workshop's Math Preview in both VS Code and Antigravity IDE:
  1. out/src/parse/find.js — render $$...$$ display math blocks just like \\[...\\].
  2. out/src/preview/hover/onref.js — strip $/$$/\\(/\\[ delimiters when MathJax
     falls back without macros (fixes literal `$f_0 \\in E^*$` appearing in Math Preview).
  3. out/src/parse/newcommandfinder.js — filter out MathJax-incompatible preamble
     macros (internal `@`-macros like `\\classic@env`, `\\@hebletter`, `\\fs@title`,
     and TeX programming macros) so one non-math helper never breaks `\\norm`, `\\abs`,
     `\\R`, etc. in Math Preview.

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


ONREF_OLD = "const data = (0, utils_1.svg2DataUrl)(await lw_1.lw.preview.mathjax.typeset(texStr, { scale, color: (0, utils_1.getColor)() }));"
ONREF_NEW = "const data = (0, utils_1.svg2DataUrl)(await lw_1.lw.preview.mathjax.typeset((0, utils_1.stripTeX)(texStr, ''), { scale, color: (0, utils_1.getColor)() }));"


def patch_onref(onref_js: Path, label: str) -> None:
    text = onref_js.read_text(encoding="utf-8")
    bak = onref_js.with_suffix(".js.orig.bak")
    if not bak.exists() and ONREF_OLD in text:
        shutil.copy2(onref_js, bak)

    if ONREF_NEW in text:
        print(f"Already patched -> [{label}] {onref_js}")
        return

    assert ONREF_OLD in text, f"Could not find fallback typeset line in {onref_js}"
    patched = text.replace(ONREF_OLD, ONREF_NEW, 1)
    onref_js.write_text(patched, encoding="utf-8")
    res = subprocess.run(["node", "-c", str(onref_js)], capture_output=True, text=True)
    if res.returncode != 0:
        shutil.copy2(bak, onref_js)
        raise RuntimeError(f"Syntax check failed for {onref_js}: {res.stderr}")
    print(f"Patched & verified -> [{label}] {onref_js}")


NCF_MARKER = "// --- paz-patch: isMathJaxSafeMacro ---"

NCF_HELPER = f"""{NCF_MARKER}
function isMathJaxSafeMacro(macroStr) {{
    const nameMatch = /^\\\\(?:newcommand|renewcommand|DeclareMathOperator|DeclarePairedDelimiterXPP|DeclarePairedDelimiterX|DeclarePairedDelimiter)\\s*(?:\\{{([^{{}}]+)\\}}|(\\\\[a-zA-Z@]+)(\\s*@)?)/.exec(macroStr);
    if (nameMatch) {{
        if (nameMatch[3]) {{
            return false;
        }}
        const rawName = (nameMatch[1] || nameMatch[2] || '').trim();
        if (!/^\\\\[a-zA-Z]+$/.test(rawName)) {{
            return false;
        }}
    }}
    if (/\\\\(?:newenvironment|renewenvironment|makeatletter|makeatother|detokenize|csname|endcsname|expandafter|ifcase|ifx|ifnum|ifdim|@ifnextchar|refstepcounter|stepcounter|newcounter|DeclareFontFamily|DeclareFontShape)\\b/.test(macroStr)) {{
        return false;
    }}
    if (/##\\d/.test(macroStr)) {{
        return false;
    }}
    return true;
}}
"""

NCF_OLD = """    if (isNewCommand || isDeclarePairedDelimiter || isProvideCommand) {
        macros.push(lw_1.lw.parser.parse.stringify(node)
            // Change DeclareRobustCommand to newcommand
            .replaceAll(/^\\\\DeclareRobustCommand([^a-zA-Z])/g, '\\\\newcommand$1')
            // Change providecommand to newcommand
            .replaceAll(/^\\\\providecommand([^a-zA-Z])/g, '\\\\newcommand$1')
            // Remove the star as MathJax does not support #4127
            .replaceAll(/^\\\\([a-zA-Z]+)\\*/g, '\\\\$1'));
    }"""

NCF_NEW = """    if (isNewCommand || isDeclarePairedDelimiter || isProvideCommand) {
        const macroStr = lw_1.lw.parser.parse.stringify(node)
            // Change DeclareRobustCommand/newrobustcmd/providerobustcmd to newcommand
            .replaceAll(/^\\\\(?:DeclareRobustCommand|newrobustcmd|providerobustcmd)([^a-zA-Z])/g, '\\\\newcommand$1')
            .replaceAll(/^\\\\renewrobustcmd([^a-zA-Z])/g, '\\\\renewcommand$1')
            // Change providecommand to newcommand
            .replaceAll(/^\\\\providecommand([^a-zA-Z])/g, '\\\\newcommand$1')
            // Remove the star as MathJax does not support #4127
            .replaceAll(/^\\\\([a-zA-Z]+)\\*/g, '\\\\$1');
        if (isMathJaxSafeMacro(macroStr)) {
            macros.push(macroStr);
        }
    }"""


def patch_newcommandfinder(ncf_js: Path, label: str) -> None:
    text = ncf_js.read_text(encoding="utf-8")
    bak = ncf_js.with_suffix(".js.orig.bak")
    if not bak.exists() and NCF_MARKER not in text:
        shutil.copy2(ncf_js, bak)

    if NCF_MARKER in text:
        print(f"Already patched -> [{label}] {ncf_js}")
        return

    anchor = "function parseAst(content, node) {"
    assert anchor in text, f"Could not find parseAst anchor in {ncf_js}"
    assert NCF_OLD in text, f"Could not find macros.push block in {ncf_js}"

    patched = text.replace(anchor, NCF_HELPER + anchor, 1)
    patched = patched.replace(NCF_OLD, NCF_NEW, 1)
    ncf_js.write_text(patched, encoding="utf-8")
    res = subprocess.run(["node", "-c", str(ncf_js)], capture_output=True, text=True)
    if res.returncode != 0:
        shutil.copy2(bak, ncf_js)
        raise RuntimeError(f"Syntax check failed for {ncf_js}: {res.stderr}")
    print(f"Patched & verified -> [{label}] {ncf_js}")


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
            onref_js = lw_dir / "out" / "src" / "preview" / "hover" / "onref.js"
            if onref_js.exists():
                patch_onref(onref_js, f"{label} ({lw_dir.name})")
            ncf_js = lw_dir / "out" / "src" / "parse" / "newcommandfinder.js"
            if ncf_js.exists():
                patch_newcommandfinder(ncf_js, f"{label} ({lw_dir.name})")
    assert found > 0, "No LaTeX Workshop installations found!"


if __name__ == "__main__":
    main()
