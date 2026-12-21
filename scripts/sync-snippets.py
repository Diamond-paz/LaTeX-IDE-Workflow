"""Generate verified VS Code & Antigravity IDE LaTeX snippets directly from templates/*.tex.

Guarantees:
- Portable across Windows, macOS, and Linux (no hardcoded repository or user paths).
- Single clean prefix per template (NO duplicate entries in Ctrl+Alt+N!).
- 100% accurate TextMate snippet escaping (every '\\' -> '\\\\', '$' -> '\\$')
  so LaTeX line breaks '\\\\' and math '$' NEVER get corrupted on expansion.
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

DEFAULT_AUTHOR_EN = "Paz Diamond"
DEFAULT_AUTHOR_HE = "פז דיאמונד"
DEFAULT_EMAIL = "your.email@university.edu"

# Ordered catalog of ALL 22 file templates (single clean name — no duplicate aliases!)
CATALOG = [
    # --- Homework (7) ---
    ("Homework(English)-Boxes", "English HW — refined floating-tab darker gray & white cards (pdfLaTeX)"),
    ("Homework(English)-Classic", "English HW — clean unboxed Problem + bold-slanted Solution, \\term{}, notebox, tikz-cd (pdfLaTeX)"),
    ("Homework(English)-Modern", "English HW — modern sans-serif Segoe UI + rule dividers + TikZ/pgfplots graphs (XeLaTeX)"),
    ("Homework(English)-MiddleEarth", "English HW — Aniron text, AMS Euler math, Elvish italics & Angerthas of Moria runes (XeLaTeX)"),
    ("Homework(Hebrew)-Boxes", "Hebrew RTL HW — David font + refined floating-tab darker gray & white cards (XeLaTeX)"),
    ("Homework(Hebrew)-Classic", "Hebrew RTL HW — clean unboxed David Problem + bold-slanted Solution, \\term{}, notebox, tikz-cd (XeLaTeX)"),
    ("Homework(Hebrew)-Modern", "Hebrew RTL HW — modern Segoe UI + rule dividers + TikZ/pgfplots graphs (#midterm/#Tirgul__07, XeLaTeX)"),
    # --- Lecture Notes (7) ---
    ("LectureNotes(English)-Boxes", "English Lecture Notes — double-rule title + TOC + violet/gray callout boxes (pdfLaTeX)"),
    ("LectureNotes(English)-Classic", "English Lecture Notes — clean unboxed classic style (Title Page, TOC, shared counters, pdfLaTeX)"),
    ("LectureNotes(English)-Modern", "English Lecture Notes — #Tirgul__11 modern style with 3D surface & 2D vector-field graphs (XeLaTeX)"),
    ("LectureNotes(English)-Shiri", "English Lecture Notes — exact Shiri ODE style (floating-tab white & darker gray boxes, [1.1] eqs, pdfLaTeX)"),
    ("LectureNotes(Hebrew)-Boxes", "Hebrew RTL Lecture Notes — Liri style (double-rule title + violet keybox, XeLaTeX)"),
    ("LectureNotes(Hebrew)-Modern", "Hebrew RTL Lecture Notes — #Tirgul__11 modern RTL style with 3D & 2D vector-field graphs (XeLaTeX)"),
    ("LectureNotes(Hebrew)-Shiri", "Hebrew RTL Lecture Notes — exact Shiri Chedva 3 style (classic unboxed David, XeLaTeX)"),
    # --- Exams / Tests (4) ---
    ("Exam(English)-Modern", "English Modern Exam — #exam_sample style (dotted ID boxes, banner, graph-grid answer area, XeLaTeX)"),
    ("Exam(English)-Classic", "English Classic Exam — #Example_Exam_B style (cover table, rules, double-ruled answer boxes, pdfLaTeX)"),
    ("Exam(Hebrew)-Modern", "Hebrew RTL Modern Exam — #exam_sample RTL style (dotted ID boxes, banner, graph-grid answer area, XeLaTeX)"),
    ("Exam(Hebrew)-Classic", "Hebrew RTL Classic Exam — #Example_Exam_B style (David cover table, rules, double-ruled answer boxes, XeLaTeX)"),
    # --- Summaries (2) ---
    ("Summary(English)", "English Course Summary — Calculus_4__Summary style (clean per-section theorem list, pdfLaTeX)"),
    ("Summary(Hebrew)", "Hebrew RTL Course Summary — #רשימת משפטים-שירה style (dense exam theorem list, XeLaTeX)"),
    # --- 3-Column Formula Sheets (2) ---
    ("FormulaSheet(English)-3Col", "English 3-Col Landscape Formula Sheet — checkerboard floating-header cards (#formulas_spread, pdfLaTeX)"),
    ("FormulaSheet(Hebrew)-3Col", "Hebrew RTL 3-Col Landscape Formula Sheet — checkerboard floating-header cards (#הסתברות_דפנסח, XeLaTeX)"),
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


def build_snippets(author_en: str | None = None, author_he: str | None = None, email: str | None = None) -> dict:
    snippets: dict = {}
    for name, desc in CATALOG:
        tex_path = TEMPLATES_DIR / f"{name}.tex"
        raw = tex_path.read_text(encoding="utf-8")
        raw = personalize(raw, author_en, author_he, email)
        escaped = escape_for_vscode_snippet(raw)
        lines = escaped.splitlines()
        snippets[name] = {
            "prefix": name,
            "isFileTemplate": True,
            "description": desc,
            "body": lines,
        }
        expanded = simulate_vscode_expand(lines)
        assert expanded.strip() == raw.strip(), f"Round-trip mismatch for {name}!"

    snippets.update(INLINE_SNIPPETS)
    return snippets


def main() -> None:
    parser = argparse.ArgumentParser(description="Sync templates/*.tex into VS Code & Antigravity IDE latex.json")
    parser.add_argument("--target", choices=["both", "vscode", "antigravity"], default="both", help="Which IDE(s) to sync")
    parser.add_argument("--author-en", help="Replace default English author name in generated snippets")
    parser.add_argument("--author-he", help="Replace default Hebrew author name in generated snippets")
    parser.add_argument("--email", help="Replace default author email in generated snippets")
    parser.add_argument("--export", type=Path, help="Optional extra path to export latex.json (e.g. config/latex.snippets.json)")
    args = parser.parse_args()

    author_en, author_he, email = load_personalization(args)
    snippets = build_snippets(author_en, author_he, email)
    payload = json.dumps(snippets, ensure_ascii=False, indent=2) + "\n"

    targets = get_ide_snippet_targets(args.target)
    if args.export:
        targets.append(args.export)

    for t in targets:
        t.parent.mkdir(parents=True, exist_ok=True)
        t.write_text(payload, encoding="utf-8")
        print(f"Synced verified snippets -> {t}")
    print(f"Total file templates verified (bit-for-bit round-trip, zero duplicates): {len(CATALOG)}")
    print(f"Total inline editing snippets: {len(INLINE_SNIPPETS)}")


if __name__ == "__main__":
    main()
