# Zournal PDF Studio (Experimental VS Code Extension)

> **Experimental — Not Yet Stable:**  
> **Zournal PDF Studio** (`paz-local.paz-pdf-studio`) is an experimental, low-priority VS Code Custom Editor prototype exploring how much of **Zournal++**'s note-taking UX can be brought inside a Chromium webview.
>
> **For daily work, use the two primary tools instead:**
> - **[Zournal++](https://github.com/xournalpp/xournalpp)** *(custom portable fork — primary & recommended)* for full stylus note-taking, multi-tab PDFs, LaTeX box insertion, and zero-lag native rendering.
> - **LaTeX Workshop PDF Reader** *(built into `LaTeX-IDE-Workflow`)* for fast live LaTeX compilation previews, bidirectional SyncTeX, 6 GPU-baked themes, and quick inline markup.

---

## What It Explores

Installed strictly with `"priority": "option"` so it **never overwrites or replaces** the default LaTeX Workshop PDF viewer:

- Unified 19-theme dynamic PDF & stroke engine with drag-and-drop quick slots (`T` to cycle)
- 5 mm PDF graph grid overlay (`G`) with live opacity slider
- Mass-spring stabilized canvas pen, pressure taper, partial & whole-stroke eraser, highlighter, laser pointer, lasso select, and text annotations
- Okular-style kinetic Hand panning (`H` / Hold `Space`) and continuous GPU-transform zoom (`Ctrl+Wheel`, Middle-Drag, `Ctrl++` / `Ctrl+-`)
- Canonical duplicate-tab focus and `.xopp` + `_annotated.pdf` synchronization via `pdf-lib` & `pdfjs-dist`
- Full View toggle (`Ctrl+Shift+F`)

---

## Reversible Opt-In Install & Uninstall

```powershell
# Install alongside LaTeX Workshop (does not modify or replace existing PDF viewer)
powershell -NoProfile -ExecutionPolicy Bypass -File .\install-pdf-studio.ps1

# Completely remove at any time
powershell -NoProfile -ExecutionPolicy Bypass -File .\install-pdf-studio.ps1 -Uninstall
```

After installing, run **Developer: Reload Window**, then right-click any `.pdf` or `.xopp` file in the Explorer and choose **Open PDF / XOPP in Zournal PDF Studio** (or **Reopen Editor With... → Zournal PDF Studio**).

## Known Limitations (Why It Remains Experimental)

- Runs inside VS Code's Chromium Webview sandbox (IPC serialization overhead for large PDFs, Chromium pointer-event latency vs. native WinInk/GDK, and no native SyncTeX link with LaTeX Workshop).
- Active development focus has shifted to **Zournal++** plus upcoming **native VS Code ↔ Zournal++ auto-open & auto-reload** integration.
