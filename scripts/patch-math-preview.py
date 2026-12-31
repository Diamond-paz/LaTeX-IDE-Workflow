"""Patch LaTeX Workshop's Math Preview in both VS Code and Antigravity IDE:
  1. out/src/parse/find.js — render $$...$$ display math blocks just like \\[...\\].
  2. out/src/preview/hover/onref.js — strip $/$$/\\(/\\[ delimiters when MathJax
     falls back without macros (fixes literal `$f_0 \\in E^*$` appearing in Math Preview).
  3. out/src/parse/newcommandfinder.js — filter out MathJax-incompatible preamble
     macros (internal `@`-macros like `\\classic@env`, `\\@hebletter`, `\\fs@title`,
     and TeX programming macros) so one non-math helper never breaks `\\norm`, `\\abs`,
     `\\R`, etc. in Math Preview.

  4. out/src/preview/math-preview-panel.js — size Math Preview panel to a
     compact ~22% height (leaving side-by-side PDF column width untouched) and
     tighten #math padding.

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


MP_MARKER = "// --- paz-patch: compactMathPreviewPanel v2 ---"

MP_HELPER = f"""{MP_MARKER}
function countLeaves(node) {{
    if (!node || !Array.isArray(node.groups) || node.groups.length === 0) {{
        return 1;
    }}
    let total = 0;
    for (const child of node.groups) {{
        total += countLeaves(child);
    }}
    return total;
}}
function resizeVerticalBranch(groups, targetIdx, ratio = 0.22) {{
    if (!Array.isArray(groups) || groups.length < 2 || targetIdx < 0 || targetIdx >= groups.length) {{
        return false;
    }}
    const count = groups.length;
    const total = groups.reduce((sum, g) => sum + (typeof g.size === 'number' && g.size > 0 ? g.size : 1 / count), 0);
    const targetCur = typeof groups[targetIdx].size === 'number' && groups[targetIdx].size > 0 ? groups[targetIdx].size : 1 / count;
    const targetSize = total * ratio;
    const remaining = total - targetSize;
    const otherTotal = total - targetCur;
    for (let i = 0; i < count; i++) {{
        if (i === targetIdx) {{
            groups[i].size = targetSize;
        }} else {{
            const cur = typeof groups[i].size === 'number' && groups[i].size > 0 ? groups[i].size : 1 / count;
            groups[i].size = otherTotal > 0 ? remaining * (cur / otherTotal) : remaining / (count - 1);
        }}
    }}
    return true;
}}
function computeCompactMathLayoutDiff(layoutBefore, layoutAfter, editorGroup, ratio = 0.22, fallbackColIdx = -1) {{
    if (!layoutAfter || !Array.isArray(layoutAfter.groups)) {{
        return false;
    }}
    const wantLast = editorGroup !== 'above';
    const rootOrientation = typeof layoutAfter.orientation === 'number' ? layoutAfter.orientation : 0;

    // Case 1A: Single group flipped root orientation to vertical [top, bottom]
    if (layoutBefore && countLeaves(layoutBefore) === 1 && rootOrientation === 1 && layoutAfter.groups.length >= 2) {{
        const targetIdx = wantLast ? layoutAfter.groups.length - 1 : 0;
        return resizeVerticalBranch(layoutAfter.groups, targetIdx, ratio);
    }}

    // Case 1B & 1C: Parallel tree diff finds the exact vertical branch that gained a leaf
    function diffWalk(beforeNode, afterNode, orientation) {{
        if (!afterNode || !Array.isArray(afterNode.groups) || afterNode.groups.length === 0) {{
            return false;
        }}
        const beforeHasGroups = Boolean(beforeNode && Array.isArray(beforeNode.groups) && beforeNode.groups.length > 0);
        if (!beforeHasGroups && orientation === 1 && afterNode.groups.length >= 2) {{
            const targetIdx = wantLast ? afterNode.groups.length - 1 : 0;
            return resizeVerticalBranch(afterNode.groups, targetIdx, ratio);
        }}
        if (beforeHasGroups) {{
            if (orientation === 1 && afterNode.groups.length === beforeNode.groups.length + 1) {{
                const targetIdx = wantLast ? afterNode.groups.length - 1 : 0;
                return resizeVerticalBranch(afterNode.groups, targetIdx, ratio);
            }}
            const pairs = Math.min(beforeNode.groups.length, afterNode.groups.length);
            for (let i = 0; i < pairs; i++) {{
                if (diffWalk(beforeNode.groups[i], afterNode.groups[i], 1 - orientation)) {{
                    return true;
                }}
            }}
        }}
        return false;
    }}
    if (layoutBefore && diffWalk(layoutBefore, layoutAfter, rootOrientation)) {{
        return true;
    }}

    // Case 2: Pre-existing target below/above group (leaf count unchanged)
    if (rootOrientation === 1 && layoutAfter.groups.length >= 2) {{
        const targetIdx = wantLast ? layoutAfter.groups.length - 1 : 0;
        return resizeVerticalBranch(layoutAfter.groups, targetIdx, ratio);
    }}
    if (rootOrientation === 0 && fallbackColIdx >= 0 && fallbackColIdx < layoutAfter.groups.length) {{
        const col = layoutAfter.groups[fallbackColIdx];
        if (col && Array.isArray(col.groups) && col.groups.length >= 2) {{
            const targetIdx = wantLast ? col.groups.length - 1 : 0;
            return resizeVerticalBranch(col.groups, targetIdx, ratio);
        }}
    }}
    function findFirstVertical(node, orientation) {{
        if (!node || !Array.isArray(node.groups) || node.groups.length === 0) {{
            return false;
        }}
        if (orientation === 1 && node.groups.length >= 2) {{
            const targetIdx = wantLast ? node.groups.length - 1 : 0;
            return resizeVerticalBranch(node.groups, targetIdx, ratio);
        }}
        for (const child of node.groups) {{
            if (findFirstVertical(child, 1 - orientation)) {{
                return true;
            }}
        }}
        return false;
    }}
    return findFirstVertical(layoutAfter, rootOrientation);
}}
async function openAndResizeMathPreview(panel, editorGroup) {{
    const grp = editorGroup || 'below';
    if (grp !== 'below' && grp !== 'above') {{
        await (0, webview_1.moveWebviewPanel)(panel, grp);
        return;
    }}
    let layoutBefore = undefined;
    try {{
        layoutBefore = await vscode.commands.executeCommand('vscode.getEditorLayout');
    }} catch (_) {{ /* ignore */ }}
    panel.reveal(undefined, false);
    const moveCmd = grp === 'below' ? 'workbench.action.moveEditorToBelowGroup' : 'workbench.action.moveEditorToAboveGroup';
    const focusBackCmd = grp === 'below' ? 'workbench.action.focusAboveGroup' : 'workbench.action.focusBelowGroup';
    await vscode.commands.executeCommand(moveCmd);
    await new Promise((r) => setTimeout(r, 50));
    try {{
        const layoutAfter = await vscode.commands.executeCommand('vscode.getEditorLayout');
        let fallbackColIdx = -1;
        if (layoutAfter && layoutAfter.orientation === 0 && Array.isArray(layoutAfter.groups) && vscode.window.tabGroups && Array.isArray(vscode.window.tabGroups.all)) {{
            // Map active column / Math Preview tab group index onto top-level horizontal branches
            const groups = vscode.window.tabGroups.all;
            const mpGroup = groups.find((g) => Array.isArray(g.tabs) && g.tabs.some((t) => t.label === 'Math Preview')) || vscode.window.tabGroups.activeTabGroup;
            if (mpGroup) {{
                let leafSeen = 0;
                for (let ci = 0; ci < layoutAfter.groups.length; ci++) {{
                    const leaves = countLeaves(layoutAfter.groups[ci]);
                    const colIdx = groups.indexOf(mpGroup);
                    if (colIdx >= leafSeen && colIdx < leafSeen + leaves) {{
                        fallbackColIdx = ci;
                        break;
                    }}
                    leafSeen += leaves;
                }}
            }}
        }}
        if (layoutAfter && computeCompactMathLayoutDiff(layoutBefore, layoutAfter, grp, 0.22, fallbackColIdx)) {{
            await vscode.commands.executeCommand('vscode.setEditorLayout', layoutAfter);
        }}
    }} catch (_) {{ /* ignore layout resize errors */ }}
    await vscode.commands.executeCommand(focusBackCmd);
}}
"""

MP_OLD_OPEN = """    if (activeDocument) {
        void (0, webview_1.moveWebviewPanel)(panel, editorGroup);
    }"""

MP_NEW_OPEN = """    if (activeDocument) {
        void openAndResizeMathPreview(panel, editorGroup);
    }"""

MP_OLD_CSS = """            #math {
                padding-top: 35px;
                padding-left: 50px;
            }"""

MP_NEW_CSS = """            #mathBlock {
                display: flex;
                align-items: center;
                min-height: 100vh;
                box-sizing: border-box;
                padding: 10px 24px;
            }
            #math {
                padding: 0;
                max-width: 100%;
            }"""


def patch_math_preview_panel(mp_js: Path, label: str) -> None:
    text = mp_js.read_text(encoding="utf-8")
    bak = mp_js.with_suffix(".js.orig.bak")
    if not bak.exists() and MP_MARKER not in text:
        shutil.copy2(mp_js, bak)

    if MP_MARKER in text:
        print(f"Already patched -> [{label}] {mp_js}")
        return

    # Seamlessly upgrade from v1 patch using the saved clean backup
    if "compactMathPreviewPanel" in text and bak.exists():
        text = bak.read_text(encoding="utf-8")

    anchor = "function open() {"
    assert anchor in text, f"Could not find open() anchor in {mp_js}"
    assert MP_OLD_OPEN in text, f"Could not find moveWebviewPanel call in {mp_js}"
    assert MP_OLD_CSS in text, f"Could not find #math CSS block in {mp_js}"

    patched = text.replace(anchor, MP_HELPER + anchor, 1)
    patched = patched.replace(MP_OLD_OPEN, MP_NEW_OPEN, 1)
    patched = patched.replace(MP_OLD_CSS, MP_NEW_CSS, 1)
    mp_js.write_text(patched, encoding="utf-8")
    res = subprocess.run(["node", "-c", str(mp_js)], capture_output=True, text=True)
    if res.returncode != 0:
        shutil.copy2(bak, mp_js)
        raise RuntimeError(f"Syntax check failed for {mp_js}: {res.stderr}")
    print(f"Patched & verified -> [{label}] {mp_js}")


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
            mp_js = lw_dir / "out" / "src" / "preview" / "math-preview-panel.js"
            if mp_js.exists():
                patch_math_preview_panel(mp_js, f"{label} ({lw_dir.name})")
    assert found > 0, "No LaTeX Workshop installations found!"


if __name__ == "__main__":
    main()
