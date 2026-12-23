"""Optimize LaTeX Workshop's PDF.js viewer in both VS Code and Antigravity IDE:
  1. out/viewer/components/refresh.js:
     - Replaces synchronous CPU PNG encoding (`canvas.toDataURL()`, ~150-300 ms
       stall on HiDPI canvases) with an instant GPU `<canvas>` `drawImage` blit (~1 ms).
     - Removes the hardcoded 250 ms `setTimeout` delay in `removeMasks()`.
  2. viewer/viewer.mjs:
     - Expands PDF.js's hardcoded `DEFAULT_CACHE_SIZE = 10` to `64` (inside
       PDF.js v4/v5's private `#buffer` class field) so up to 64 rendered pages
       stay hot in RAM — eliminating re-render lag & flashes when dragging
       through long documents (matching Okular's aggressive page cache).

Supports full revert:
    python scripts/patch-fast-viewer.py           # apply
    python scripts/patch-fast-viewer.py --revert  # restore original .orig.bak files
"""

from __future__ import annotations

import argparse
import os
import shutil
import subprocess
from pathlib import Path

PATCH_MARKER = "// --- paz-patch: fast-canvas-mask ---"
CACHE_OLD = "const DEFAULT_CACHE_SIZE = 10;"
CACHE_NEW = "const DEFAULT_CACHE_SIZE = 64; // paz-patch: okular-64-page-cache"

OLD_MASK_BLOCK = """        const img = new Image();
        img.src = canvas.toDataURL() ?? '';
        img.style.left = canvasBound.x - pageBound.x + 'px';
        img.style.top = canvasBound.y - pageBound.y + 'px';
        img.style.width = canvasBound.width + 'px';
        img.style.height = canvasBound.height + 'px';
        div.appendChild(img);"""

NEW_MASK_BLOCK = f"""        {PATCH_MARKER}
        const snap = document.createElement('canvas');
        snap.width = canvas.width;
        snap.height = canvas.height;
        const ctx = snap.getContext('2d');
        if (ctx) {{
            ctx.drawImage(canvas, 0, 0);
        }}
        snap.style.position = 'relative';
        snap.style.left = canvasBound.x - pageBound.x + 'px';
        snap.style.top = canvasBound.y - pageBound.y + 'px';
        snap.style.width = canvasBound.width + 'px';
        snap.style.height = canvasBound.height + 'px';
        div.appendChild(snap);"""

OLD_REMOVE_BLOCK = """function removeMasks(masks) {
    for (const mask of masks) {
        mask.classList.add('remove');
    }
    setTimeout(() => {
        for (const mask of masks) {
            mask.remove();
        }
    }, 250);
}"""

NEW_REMOVE_BLOCK = """function removeMasks(masks) {
    for (const mask of masks) {
        mask.remove();
    }
}"""


def find_lw_dirs() -> list[tuple[str, Path]]:
    userprofile = Path(os.environ["USERPROFILE"])
    roots = [
        ("VS Code", userprofile / ".vscode" / "extensions"),
        ("Antigravity IDE", userprofile / ".antigravity-ide" / "extensions"),
    ]
    out: list[tuple[str, Path]] = []
    for label, root in roots:
        if not root.exists():
            continue
        for lw_dir in root.glob("james-yu.latex-workshop-*"):
            if lw_dir.is_dir():
                out.append((f"{label} ({lw_dir.name})", lw_dir))
    return out


def check_esm_syntax(code: str, path: Path) -> None:
    res = subprocess.run(
        ["node", "--input-type=module", "--check"],
        input=code,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    if res.returncode != 0:
        raise RuntimeError(f"Syntax check failed for {path}: {res.stderr}")


def apply_refresh_patch(rj: Path, label: str) -> None:
    if not rj.exists():
        return
    text = rj.read_text(encoding="utf-8")
    bak = rj.with_suffix(".js.orig.bak")
    if not bak.exists() and PATCH_MARKER not in text:
        shutil.copy2(rj, bak)

    if PATCH_MARKER in text:
        print(f"Already patched refresh.js -> [{label}]")
        return

    assert OLD_MASK_BLOCK in text, f"Could not find addMasks block in {rj}"
    assert OLD_REMOVE_BLOCK in text, f"Could not find removeMasks block in {rj}"

    patched = text.replace(OLD_MASK_BLOCK, NEW_MASK_BLOCK, 1)
    patched = patched.replace(OLD_REMOVE_BLOCK, NEW_REMOVE_BLOCK, 1)
    try:
        check_esm_syntax(patched, rj)
    except Exception:
        shutil.copy2(bak, rj)
        raise
    rj.write_text(patched, encoding="utf-8")
    print(f"Patched & verified refresh.js -> [{label}]")


def apply_cache_patch(vm: Path, label: str) -> None:
    if not vm.exists():
        return
    text = vm.read_text(encoding="utf-8")
    bak = vm.with_suffix(".mjs.orig.bak")
    if not bak.exists() and "okular-64-page-cache" not in text:
        shutil.copy2(vm, bak)

    if "okular-64-page-cache" in text:
        print(f"Already patched 64-page cache in viewer.mjs -> [{label}]")
        return

    assert CACHE_OLD in text, f"Could not find DEFAULT_CACHE_SIZE in {vm}"
    patched = text.replace(CACHE_OLD, CACHE_NEW, 1)
    try:
        check_esm_syntax(patched, vm)
    except Exception:
        if bak.exists():
            shutil.copy2(bak, vm)
        raise
    vm.write_text(patched, encoding="utf-8")
    print(f"Patched & verified 64-page RAM cache in viewer.mjs -> [{label}]")


def revert_file(target: Path, bak_suffix: str, label: str) -> None:
    bak = target.with_suffix(bak_suffix)
    if bak.exists():
        shutil.copy2(bak, target)
        print(f"Reverted {target.name} -> [{label}]")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--revert", action="store_true", help="Restore original refresh.js and viewer.mjs")
    args = parser.parse_args()

    lw_dirs = find_lw_dirs()
    assert lw_dirs, "No LaTeX Workshop installations found!"
    for label, lw_dir in lw_dirs:
        rj = lw_dir / "out" / "viewer" / "components" / "refresh.js"
        vm = lw_dir / "viewer" / "viewer.mjs"
        if args.revert:
            revert_file(rj, ".js.orig.bak", label)
            revert_file(vm, ".mjs.orig.bak", label)
        else:
            apply_refresh_patch(rj, label)
            apply_cache_patch(vm, label)


if __name__ == "__main__":
    main()
