"""Generate cleanly separated VS Code & Antigravity IDE LaTeX assets from templates/*.tex.

Guarantees:
- Portable across Windows, macOS, and Linux (no hardcoded repository or user paths).
- Clean scope separation:
    1. User/snippets/latex.json receives ONLY in-document editing snippets (zero file templates!).
    2. Installed paz-local.latex-dollar-autoclose-* folders receive templates-catalog.json
       (all 24 categorized templates) powering Ctrl+Alt+N / Ctrl+Alt+H QuickPick.
- Optional author/email personalization via CLI flags or config/user.local.json
  (gitignored) so anyone cloning this repo can swap in their own name once.
"""

from __future__ import annotations

import argparse
import json
import os
import platform
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TEMPLATES_DIR = ROOT / "templates"
LOCAL_USER_CFG = ROOT / "config" / "user.local.json"

DEFAULT_AUTHOR_EN = "Your Name"
DEFAULT_AUTHOR_HE = "השם שלך"
DEFAULT_EMAIL = "your.email@university.edu"

# Ordered catalog of ALL 29 file templates (single clean name — no duplicate aliases!)
CATALOG = [
    # --- Homework (7) ---
    ("Homework(English)-FloatingCards", "English HW — floating-tab darker gray & white cards, clickable TOC, (a)(b)(c) indexing & [1.1] eqs (pdfLaTeX)"),
    ("Homework(English)-Classic", "English HW — clean unboxed Problem + bold-slanted Solution, \\term{}, notebox, tikz-cd (pdfLaTeX)"),
    ("Homework(English)-Modern", "English HW — modern sans-serif Segoe UI + rule dividers + TikZ/pgfplots graphs (XeLaTeX)"),
    ("Homework(English)-MiddleEarth", "English HW — Aniron text, AMS Euler math, Elvish italics & Angerthas of Moria runes (XeLaTeX)"),
    ("Homework(Hebrew)-FloatingCards", "Hebrew RTL HW — David font + floating-tab darker gray & white cards, clickable TOC & [1.1] eqs (XeLaTeX)"),
    ("Homework(Hebrew)-Classic", "Hebrew RTL HW — clean unboxed David Problem + bold-slanted Solution, \\term{}, notebox, tikz-cd (XeLaTeX)"),
    ("Homework(Hebrew)-Modern", "Hebrew RTL HW — modern Segoe UI + rule dividers + TikZ/pgfplots graphs (XeLaTeX)"),
    # --- Lecture Notes (12) ---
    ("LectureNotes(English)-Algorithms", "English Algorithms Lecture Notes — Segoe UI + Pagella math toggles, TikZ algobox pseudocode, graphs & theorems (XeLaTeX)"),
    ("LectureNotes(English)-Boxes", "English Lecture Notes — double-rule title + TOC + violet/gray callout boxes (pdfLaTeX)"),
    ("LectureNotes(English)-Classic", "English Lecture Notes — clean unboxed classic style (Title Page, TOC, shared counters, upright bodies, pdfLaTeX)"),
    ("LectureNotes(English)-Handwritten", "English Handwritten Lecture Notes — Pennstander text & math font, fountain-pen ink, toggleable 5mm graph paper, yellow highlights & boxes (LuaLaTeX)"),
    ("LectureNotes(English)-Modern", "English Lecture Notes — modern typographic style with 3D surface & 2D vector-field graphs (XeLaTeX)"),
    ("LectureNotes(English)-FloatingCards", "English Lecture Notes — floating-tab white & darker gray boxes, [1.1] eqs (pdfLaTeX)"),
    ("LectureNotes(Hebrew)-Algorithms", "Hebrew RTL Algorithms Lecture Notes — Segoe UI + LTR TikZ algobox pseudocode, graphs & Hebrew theorems (XeLaTeX)"),
    ("LectureNotes(Hebrew)-Boxes", "Hebrew RTL Lecture Notes — double-rule title + violet keybox (XeLaTeX)"),
    ("LectureNotes(Hebrew)-Modern", "Hebrew RTL Lecture Notes — modern RTL style with 3D & 2D vector-field graphs (XeLaTeX)"),
    ("LectureNotes(Hebrew)-Classic", "Hebrew RTL Lecture Notes — classic unboxed David style, centered title & TOC (XeLaTeX)"),
    ("LectureNotes(Hebrew)-FloatingCards", "Hebrew RTL Lecture Notes — David font + floating-tab white & darker gray boxes, [1.1] eqs (XeLaTeX)"),
    ("LectureNotes(Hebrew)-Handwritten", "Hebrew RTL Handwritten Lecture Notes — Dana Yad Hebrew + Pennstander math, fountain-pen ink, toggleable 5mm graph paper & boxes (LuaLaTeX)"),
    # --- Exams / Tests (4) ---
    ("Exam(English)-Modern", "English Modern Exam — dotted ID boxes, banner, graph-grid answer area (XeLaTeX)"),
    ("Exam(English)-Classic", "English Classic Exam — cover table, rules, double-ruled answer boxes (pdfLaTeX)"),
    ("Exam(Hebrew)-Modern", "Hebrew RTL Modern Exam — dotted ID boxes, banner, graph-grid answer area (XeLaTeX)"),
    ("Exam(Hebrew)-Classic", "Hebrew RTL Classic Exam — David cover table, rules, double-ruled answer boxes (XeLaTeX)"),
    # --- Summaries (2) ---
    ("Summary(English)", "English Course Summary — clean per-section theorem list (pdfLaTeX)"),
    ("Summary(Hebrew)", "Hebrew RTL Course Summary — dense exam theorem list (XeLaTeX)"),
    # --- Slides (2) ---
    ("Slides(English)", "English 16:9 Beamer lecture slides — navy/teal/amber palette, solid block bars, question callout (pdfLaTeX)"),
    ("Slides(Hebrew)", "Hebrew RTL 16:9 Beamer lecture slides — navy/teal/amber palette, Segoe UI, solid block bars (XeLaTeX)"),
    # --- 3-Column Formula Sheets (2) ---
    ("FormulaSheet(English)-3Col", "English 3-Col Landscape Formula Sheet — checkerboard floating-header cards (pdfLaTeX)"),
    ("FormulaSheet(Hebrew)-3Col", "Hebrew RTL 3-Col Landscape Formula Sheet — checkerboard floating-header cards (XeLaTeX)"),
]

INLINE_SNIPPETS = {
    "Question + Solution Pair": {
        "prefix": "qbox",
        "description": "Insert a Question followed by a Solution environment",
        "body": [
            r"\\begin{question}",
            "  $1",
            r"\\end{question}",
            "",
            r"\\begin{solution}",
            "  $0",
            r"\\end{solution}",
        ],
    },
    "Align* Environment": {
        "prefix": "aln",
        "description": "Unnumbered align* environment",
        "body": [
            r"\\begin{align*}",
            r"  $1 &= $2 \\\\",
            "     &= $0",
            r"\\end{align*}",
        ],
    },
    "Fraction": {
        "prefix": "frac",
        "description": "Math fraction \\frac{}{}",
        "body": r"\\frac{$1}{$2}$0",
    },
    "Parenthesized Matrix (pmatrix)": {
        "prefix": "pmat",
        "description": "pmatrix environment for matrices and Jacobians",
        "body": [
            r"\\begin{pmatrix}",
            r"  $1 & $2 \\\\",
            "  $3 & $4",
            r"\\end{pmatrix}$0",
        ],
    },
    "Determinant Matrix (vmatrix)": {
        "prefix": "vmat",
        "description": "vmatrix environment for determinants",
        "body": [
            r"\\begin{vmatrix}",
            r"  $1 & $2 \\\\",
            "  $3 & $4",
            r"\\end{vmatrix}$0",
        ],
    },
    "Generic Environment": {
        "prefix": "env",
        "description": "Insert any \\begin{...}...\\end{...} environment",
        "body": [
            r"\\begin{${1:environment}}",
            "  $0",
            r"\\end{${1:environment}}",
        ],
    },
    "Theorem Environment": {
        "prefix": "thm",
        "description": "Theorem environment",
        "body": [
            r"\\begin{theorem}",
            "  $0",
            r"\\end{theorem}",
        ],
    },
    "Definition Environment": {
        "prefix": "def",
        "description": "Definition environment",
        "body": [
            r"\\begin{definition}",
            "  $0",
            r"\\end{definition}",
        ],
    },
    "Corollary Environment": {
        "prefix": "cor",
        "description": "Corollary environment",
        "body": [
            r"\\begin{corollary}",
            "  $0",
            r"\\end{corollary}",
        ],
    },
    "Claim Environment": {
        "prefix": "claim",
        "description": "Claim environment",
        "body": [
            r"\\begin{claim}",
            "  $0",
            r"\\end{claim}",
        ],
    },
    "Proposition Environment": {
        "prefix": "prop",
        "description": "Proposition environment",
        "body": [
            r"\\begin{proposition}",
            "  $0",
            r"\\end{proposition}",
        ],
    },
    "Proof Environment": {
        "prefix": "prf",
        "description": "Proof environment",
        "body": [
            r"\\begin{proof}",
            "  $0",
            r"\\end{proof}",
        ],
    },
    "Question Environment": {
        "prefix": "question",
        "description": "Question environment",
        "body": [
            r"\\begin{question}",
            "  $0",
            r"\\end{question}",
        ],
    },
    "Solution Environment": {
        "prefix": "solution",
        "description": "Solution environment",
        "body": [
            r"\\begin{solution}",
            "  $0",
            r"\\end{solution}",
        ],
    },
    "Without loss of generality (lowercase)": {
        "prefix": "wlog",
        "description": "Insert w.l.o.g",
        "body": "w.l.o.g$0",
    },
    "Without loss of generality (full)": {
        "prefix": "Wlog",
        "description": "Insert Without loss of generality",
        "body": "Without loss of generality$0",
    },
    "Gold Highlight": {
        "prefix": "Gold",
        "description": "Wrap text in \\gold{}",
        "body": r"\\gold{$1}$0",
    },
    "Elvish / Italic Styling": {
        "prefix": "elf",
        "description": "Wrap text in \\textit{}",
        "body": r"\\textit{$1}$0",
    },
    "Gold Elvish / Italic Highlight": {
        "prefix": "gelf",
        "description": "Wrap text in \\gold{\\textit{}}",
        "body": r"\\gold{\\textit{$1}}$0",
    },
    "Underline": {
        "prefix": "underline",
        "description": "Wrap text in \\underline{}",
        "body": r"\\underline{$1}$0",
    },
    "Term Highlight": {
        "prefix": "term",
        "description": "Wrap text in \\term{}",
        "body": r"\\term{$1}$0",
    },
}
# Note: Context-aware Greek letter shortcuts (auto-wrapping in $...$ outside math mode,
# e.g. lam -> $\lambda$ in prose vs \lambda in math; phi -> \varphi; thet/Thet -> \theta/\Theta)
# are provided dynamically by scripts/latex-dollar-autoclose/extension.js so there are zero duplicates.


def escape_for_vscode_snippet(text: str) -> str:
    """Escape a raw LaTeX string for VS Code's TextMate snippet parser."""
    return text.replace("\\", "\\\\").replace("$", "\\$")


def simulate_vscode_expand(body: list[str] | str) -> str:
    """Simulate VS Code's TextMate snippet expansion (resolving escapes and default placeholders)."""
    raw = "\n".join(body) if isinstance(body, list) else body
    out: list[str] = []
    i = 0
    n = len(raw)
    while i < n:
        ch = raw[i]
        if ch == "\\" and i + 1 < n and raw[i + 1] in ("\\", "$", "}"):
            out.append(raw[i + 1])
            i += 2
        elif ch == "$":
            m_ph = re.match(r"\$\{\d+:([^}]*)\}", raw[i:])
            m_ts = re.match(r"\$\d+", raw[i:])
            if m_ph:
                out.append(m_ph.group(1))
                i += m_ph.end()
            elif m_ts:
                i += m_ts.end()
            else:
                out.append(ch)
                i += 1
        else:
            out.append(ch)
            i += 1
    return "".join(out)


def load_personalization(args: argparse.Namespace) -> tuple[str | None, str | None, str | None]:
    """Load optional author/email overrides from config/user.local.json and CLI flags."""
    local = {}
    if LOCAL_USER_CFG.exists():
        local = json.loads(LOCAL_USER_CFG.read_text(encoding="utf-8"))
    author_en = args.author_en or local.get("authorEn")
    author_he = args.author_he or local.get("authorHe")
    email = args.email or local.get("email")
    return author_en, author_he, email


def personalize(raw: str, author_en: str | None, author_he: str | None, email: str | None) -> str:
    if author_en:
        raw = raw.replace(DEFAULT_AUTHOR_EN, author_en)
    if author_he:
        raw = raw.replace(DEFAULT_AUTHOR_HE, author_he)
    if email:
        raw = raw.replace(DEFAULT_EMAIL, email)
    return raw


def get_ide_snippet_targets(target_mode: str) -> list[Path]:
    """Resolve user snippet paths for VS Code and/or Antigravity IDE across OSes."""
    system = platform.system()
    if system == "Windows":
        base = Path(os.environ["APPDATA"])
    elif system == "Darwin":
        base = Path.home() / "Library" / "Application Support"
    else:
        base = Path(os.environ.get("XDG_CONFIG_HOME", Path.home() / ".config"))

    candidates = []
    if target_mode in ("both", "vscode"):
        candidates.append(base / "Code" / "User" / "snippets" / "latex.json")
    if target_mode in ("both", "antigravity"):
        candidates.append(base / "Antigravity IDE" / "User" / "snippets" / "latex.json")
    return candidates


def template_category(name: str) -> str:
    if name.startswith("Homework("):
        return "Homework"
    if name.startswith("LectureNotes("):
        return "Lecture Notes"
    if name.startswith("Slides("):
        return "Slides"
    if name.startswith("Exam("):
        return "Exams"
    if name.startswith("Summary("):
        return "Summaries"
    if name.startswith("FormulaSheet("):
        return "Formula Sheets"
    return "Other"


def get_ide_extension_catalog_targets(target_mode: str) -> list[Path]:
    """Resolve deployed paz-local.latex-dollar-autoclose-* extension folders."""
    home = Path.home()
    roots = []
    if target_mode in ("both", "vscode"):
        roots.append(home / ".vscode" / "extensions")
    if target_mode in ("both", "antigravity"):
        roots.append(home / ".antigravity-ide" / "extensions")

    targets: list[Path] = []
    for root in roots:
        if not root.exists():
            continue
        for ext_dir in sorted(root.glob("paz-local.latex-dollar-autoclose-*")):
            if ext_dir.is_dir():
                targets.append(ext_dir / "templates-catalog.json")
    return targets


def build_inline_snippets() -> dict:
    """Return ONLY in-document editing snippets (zero file templates)."""
    return dict(INLINE_SNIPPETS)


def build_template_catalog(
    author_en: str | None = None,
    author_he: str | None = None,
    email: str | None = None,
) -> list[dict]:
    """Return all categorized file templates for Ctrl+Alt+N / Ctrl+Alt+H QuickPick."""
    catalog: list[dict] = []
    for name, desc in CATALOG:
        tex_path = TEMPLATES_DIR / f"{name}.tex"
        raw = tex_path.read_text(encoding="utf-8")
        raw = personalize(raw, author_en, author_he, email)
        # Round-trip check for escaping helper kept for compatibility
        escaped = escape_for_vscode_snippet(raw)
        expanded = simulate_vscode_expand(escaped.splitlines())
        assert expanded.strip() == raw.strip(), f"Round-trip mismatch for {name}!"
        catalog.append({
            "name": name,
            "category": template_category(name),
            "description": desc,
            "content": raw,
        })
    return catalog


def build_snippets(author_en: str | None = None, author_he: str | None = None, email: str | None = None) -> dict:
    """Deprecated alias returning inline-only snippets so scopes never mix."""
    _ = (author_en, author_he, email)
    return build_inline_snippets()


def main() -> None:
    parser = argparse.ArgumentParser(description="Sync inline snippets & separate template catalog for VS Code & Antigravity IDE")
    parser.add_argument("--target", choices=["both", "vscode", "antigravity"], default="both", help="Which IDE(s) to sync")
    parser.add_argument("--author-en", help="Replace default English author name in generated template catalog")
    parser.add_argument("--author-he", help="Replace default Hebrew author name in generated template catalog")
    parser.add_argument("--email", help="Replace default author email in generated template catalog")
    parser.add_argument("--export", type=Path, help="Optional extra path to export inline-only latex.json")
    parser.add_argument("--catalog-out", type=Path, help="Optional extra path to export templates-catalog.json")
    args = parser.parse_args()

    author_en, author_he, email = load_personalization(args)
    inline_snippets = build_inline_snippets()
    inline_payload = json.dumps(inline_snippets, ensure_ascii=False, indent=2) + "\n"

    catalog = build_template_catalog(author_en, author_he, email)
    catalog_payload = json.dumps(catalog, ensure_ascii=False, indent=2) + "\n"

    snippet_targets = get_ide_snippet_targets(args.target)
    if args.export:
        snippet_targets.append(args.export)

    for t in snippet_targets:
        t.parent.mkdir(parents=True, exist_ok=True)
        t.write_text(inline_payload, encoding="utf-8")
        print(f"Synced inline-only snippets -> {t}")

    catalog_targets = get_ide_extension_catalog_targets(args.target)
    if args.catalog_out:
        catalog_targets.append(args.catalog_out)

    for ct in catalog_targets:
        ct.parent.mkdir(parents=True, exist_ok=True)
        ct.write_text(catalog_payload, encoding="utf-8")
        print(f"Synced template catalog ({len(catalog)} templates) -> {ct}")

    print(f"Total file templates in Ctrl+Alt+N catalog (zero inline leaks): {len(catalog)}")
    print(f"Total inline editing snippets in latex.json (zero template leaks): {len(inline_snippets)}")


if __name__ == "__main__":
    main()
