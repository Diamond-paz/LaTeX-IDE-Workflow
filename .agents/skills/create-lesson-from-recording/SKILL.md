---
name: create-lesson-from-recording
description: >-
  Create a clean chronological Markdown transcription (<Lesson>_transcription.md)
  and structured, compiling LaTeX lecture or recitation notes (<Lesson>.tex) from
  an audio recording or raw transcript using this repository's neutral templates.
  Follows the strict one-directional pipeline Recording -> <Lesson>_transcription.md
  -> <Lesson>.tex. Use when the user asks to turn a recorded lecture, TA session,
  or transcript into LaTeX notes.
---

# Create lesson from recording

Turn a recorded lecture or TA/recitation session (or an existing raw transcript) into two verified artifacts following a **strict one-directional pipeline**:

**`Recording → <Lesson>_transcription.md → <Lesson>.tex`**

1. `<Lesson>_transcription.md` — complete, chronological, native-language Markdown transcript with KaTeX-compatible math and board-sketch cues.
2. `<Lesson>.tex` — structured, clean-compiling LaTeX notes built **strictly from `<Lesson>_transcription.md`** (plus optional cross-reference files).

**Single-pass audio rule:** Read each audio slice **once** and write/append it directly to `<Lesson>_transcription.md` before moving to the next slice. Generate `<Lesson>.tex` strictly from `<Lesson>_transcription.md` (and optional cross-reference files) — **never** re-read audio during `.tex` generation.

---

## 1. Inputs

Collect or confirm these inputs before generating files:

- **Source audio or transcript:** Path to an audio file (`.mp3`, `.m4a`, `.wav`, `.aac`, `.ogg`, `.opus`, `.flac`) **or** an existing raw transcript (`.txt` / `.md`).
- **Lesson type:** `lecture` or `TA / recitation`.
- **Transcription language:** Auto-detect the native spoken language of the recording (usually `Hebrew` or `English`, preserving mixed code-switching verbatim).
- **Lesson (`.tex`) language:** Default to **`English`** unless explicitly instructed otherwise (e.g., if the recording is in Hebrew, transcribe in Hebrew and write the `.tex` lesson in English unless Hebrew output is requested).
- **Target neutral template:** Default to **`templates/LectureNotes(English)-Classic.tex`** (use `templates/LectureNotes(Hebrew)-Classic.tex` only when Hebrew `.tex` output is explicitly requested, unless another template is named — e.g., `LectureNotes(English)-FloatingCards.tex`, `LectureNotes(English)-Modern.tex`, `LectureNotes(English)-Boxes.tex`, `LectureNotes(Hebrew)-Boxes.tex`, `LectureNotes(Hebrew)-Modern.tex`).
- **Optional cross-reference files:** Summaries, lecture notes, textbook excerpts, slides, or board photos, governed by a **strict scoping rule**:
  - The **audio recording** strictly defines the lesson scope.
  - Cross-reference files may **only** clarify wording, fix notation/typos, confirm formulas/diagrams, or patch small missing pieces of topics **actually introduced in the recording**.
  - **Do not** import unintroduced theorems, lemmas, topics, exercises, or claims from cross-reference files.
- **Optional metadata:** Course/topic title and lesson number. If omitted, keep the template's neutral placeholders (`Course Title`, `Your Name`, etc.) — never invent private or institutional details.

### Audio Ingestion Note (Native vs. External Tools)

- **Native ingestion in Antigravity:** Antigravity's built-in `read_file` tool **can read raw audio directly** (`.mp3`, `.wav`, `.m4a`, `.aac`, `.ogg`, `.opus`, `.flac`, up to **100 MB** per file) in windows of up to **30 minutes** using `AudioOptions { StartTime, EndTime }` (in milliseconds). For example, read a 90-minute lecture in three sequential 30-minute windows (`0`–`1800000`, `1800000`–`3600000`, `3600000`–`5400000`), appending each window directly to `<Lesson>_transcription.md` before reading the next.
- **When an external tool is required:** Use **Whisper** (`whisper` / `faster-whisper`, e.g., `large-v3`) or **NotebookLM** to produce a raw transcript first — and optionally `ffmpeg` to extract/compress audio from video containers like `.mp4` — whenever:
  - running in an IDE/agent runtime without native audio reading;
  - the recording exceeds **100 MB** or uses an unsupported container format;
  - heavy Hebrew/English mathematical code-switching benefits from a dedicated offline pre-transcription pass.

---

## 2. Output 1 — `<Lesson>_transcription.md`

Produce a complete, chronological, error-corrected Markdown transcription of the session in the recording's **native identified language** (do **not** translate the transcript):

- Follow the full timeline from beginning to end without silently dropping sections, Q&A, or side remarks that affect definitions/notation.
- Use lightweight Markdown structure only (`##` topic breaks, `[mm:ss]` timestamps, speaker breaks if useful) — **no summarizing**, **no body HTML wrappers** (e.g., `<div dir="rtl">` or `<span dir="ltr">`), and **no decorative tables**.
- **Hebrew / RTL Markdown with strictly LTR math:** When the transcription language is Hebrew (or another RTL language), prepend the following compact `<style>` block at the very top of `<Lesson>_transcription.md` (above the `#` title) so the document flows Right-to-Left while **all** inline (`$...$`) and display (`$$...$$`) equations and code spans remain strictly Left-to-Right (preventing mirrored math like `$x \in X$` reversing into `$X \ni x$` or `$f \neq 0$` reversing):

```html
<style>
  body, .markdown-body { direction: rtl; text-align: right; }
  blockquote { border-left: none; border-right: 4px solid var(--vscode-textBlockQuote-border, #ccc); padding: 0 12px 0 0; }
  .katex, .katex-display, .katex-html, .math, .math-inline, .math-display, mjx-container, code, pre {
    direction: ltr !important;
    unicode-bidi: isolate !important;
  }
  .katex { display: inline-block; }
</style>
```
- Correct obvious speech-to-text errors in mathematical terminology, symbol names, theorem names, and Hebrew/English code-switching.
- Preserve natural spoken meaning; remove verbal fillers (`um`, `uh`, `כאילו`) only if requested.
- **KaTeX-compatible math only:**
  - Inline math: `$...$` with **no spaces just inside delimiters** (e.g., `$x$`, not `$ x $`).
  - Display math: `$$...$$` on standalone lines with blank lines before and after.
  - Escape literal currency as `\$`.
  - **Pure math notation inside math mode (never Hebrew inside `$...$` / `$$...$$`):** Do **not** embed Hebrew words (e.g., `\text{ לכל }`, `\text{אחרת}`, `\text{עבור }`) inside math delimiters — use standard mathematical symbols (`\forall`, `\exists`, `\iff`, `\implies`, set membership/complement such as `t \notin [...]`) or keep Hebrew words outside the math delimiters.
  - Do **not** use document-level LaTeX (`\documentclass`, `\begin{theorem}`, `\begin{proof}`), custom `.tex` preamble macros (`\term`, `\gold`), or unsupported KaTeX-only symbols (`\bigsqcap`).
- **Board-sketch cue preservation:** Whenever the lecturer draws on, modifies, or references a board figure/graph/diagram, record an inline cue block at that timestamp:
  `> [Figure cue mm:ss] <verbatim spoken description: axes, curves, labels, arrows, relative positions, and any deictic/ambiguous references such as "this region" or "goes up here">`
  Never drop spatial descriptions or pointing references during cleanup.
- **Never guess inaudible or ambiguous speech:** Mark unclear audio explicitly as `[unclear mm:ss]` (with timestamp when working from audio) or `[?]` (when cleaning a raw text transcript).

---

## 3. Output 2 — `<Lesson>.tex`

Generate structured LaTeX notes **strictly from `<Lesson>_transcription.md`** (and optional cross-reference files, scoped strictly to topics covered in the recording — never re-read audio during this step):

- Output in **English** by default (translating cleanly from non-English transcripts while keeping mathematical symbols/definitions exact; optionally add `% orig: ...` or a brief parenthetical term when a translated technical phrase could be ambiguous), unless the user asks otherwise.
- Use **`templates/LectureNotes(English)-Classic.tex`** by default (`templates/LectureNotes(Hebrew)-Classic.tex` when Hebrew `.tex` output is explicitly requested, unless another template is named). Copy the selected `templates/*.tex` preamble verbatim, preserving its `%!LW recipe=` magic comment (`pdflatex (fast)` or `xelatex (fast)`), and verify `tikz`/`pgfplots` packages exist in the chosen preamble or add them cleanly without breaking compilation.
- Separate content cleanly into the template's environments: `Definition`, `Theorem`, `Lemma`, `Proposition`, `Corollary`, `Proof`, `Remark`, and `Example` (or `Problem` / `Solution` for TA/recitation sessions).
- Reuse existing repository macros (`\term{...}`, `\underline{...}`, `\norm{...}`, `\abs{...}`, `\inner{...}`, `\coloneqq`, blackboard bold such as `\mathbb{R}`, `\mathbb{N}`, `\mathbb{F}`, `\mathbb{P}`, `\mathbb{E}`) without inventing undefined macros.
- Mark any minor gap filled from an attached cross-reference file with an inline source comment (e.g., `% filled from cross-ref: <filename>`) and confirm zero unintroduced topics, theorems, lemmas, exercises, or claims were added.
- **TikZ board-sketch reconstruction:**
  - When a figure is described in `[Figure cue mm:ss]` or matched by an attached cross-reference file covering the same spoken topic, draw a clean `TikZ` / `pgfplots` figure matching every spoken constraint (interpolating unspecified visual details such as axis scale, spacing, or curvature cleanly; use English labels when `.tex` is English).
  - Do **not** add `% CHECK-BOARD` comments or `(schematic — verify against board)` caption disclaimers.
  - Fall back to a `% TODO: Figure [mm:ss] — <brief cue>` box **only** when there is no usable geometric cue and no matching cross-reference figure.
- Include **zero** private, personal, or real course/institutional metadata unless explicitly supplied in the inputs.
- Compile cleanly with the template's engine (`pdflatex` or `xelatex`) with exit code `0` and zero undefined control sequences.

---

## 4. Editable Guidelines Checklist

Adjust these defaults per course or user preference before running:

- [ ] **Granularity:** Full step-by-step derivations vs. concise theorem-and-sketch outline (for TA/recitations, keep every problem statement separate from its solution).
- [ ] **Proof completeness:** Never invent missing proof steps. If a proof is skipped or deferred in class, write `[Proof omitted in lecture]` (or `[Left as an exercise]`).
- [ ] **Math formatting:** Use inline `$...$` for short symbols/expressions and display `\[...\]` or `align*` for multi-line derivations. Keep variable names consistent with the recording. For Hebrew RTL templates, wrap inline English terms/macros appropriately (`\textenglish{...}` / `\LR{...}`).
- [ ] **Figures & board sketches:** Reconstruct figures from `[Figure cue mm:ss]` (or matching cross-reference diagrams for the same spoken topic) as clean interpolated `TikZ` / `pgfplots` figures with no `% CHECK-BOARD` comments or verification disclaimers; fall back to `% TODO: Figure [mm:ss] — <brief cue>` only when no usable geometric cue and no matching cross-reference figure exist.
- [ ] **Naming convention:** Put both outputs inside a dedicated lesson folder (matching this workspace's folder-per-document workflow):
  - `<Lesson>/<Lesson>_transcription.md`
  - `<Lesson>/<Lesson>.tex`
  (e.g., `Lecture_04_Eigenvalues/Lecture_04_Eigenvalues_transcription.md` and `Lecture_04_Eigenvalues/Lecture_04_Eigenvalues.tex`).
- [ ] **Post-generation verification pass:**
  1. **`<Lesson>_transcription.md`:** Full chronological timeline in the recording's native language, `[unclear mm:ss]` and `[Figure cue mm:ss]` preserved, Hebrew/RTL transcripts include the top `<style>` RTL + LTR-math block (with no inline/body HTML wrappers), zero Hebrew text inside `$...$` / `$$...$$` math mode, valid KaTeX math (`$...$` with no inner padding spaces, standalone `$$...$$` with surrounding blank lines, escaped `\$`, no document-level LaTeX, no custom preamble macros).
  2. **`<Lesson>.tex`:** Generated strictly from `<Lesson>_transcription.md` (not re-reading audio), English + `LectureNotes(English)-Classic.tex` by default, strict cross-reference scope (no unintroduced topics/claims; any minor filled gaps tagged with `% filled from cross-ref: <filename>`), all TikZ figures compile cleanly (no `% CHECK-BOARD` or verification disclaimers; `% TODO` only when no geometric cue exists), 2-pass compile exit code `0`, zero undefined macros.
  3. **Privacy:** Confirm no unintended personal or institutional metadata appears in either file.

---

## 5. Adding Future Antigravity Skills (Reusable Template)

Antigravity discovers skills automatically from:
- **Workspace (git-tracked, shared with the repo):** `.agents/skills/<skill-slug>/SKILL.md`
- **Global (all workspaces on this machine):** `~/.gemini/config/skills/<skill-slug>/SKILL.md`

To add a new skill:

1. Create a lowercase hyphenated directory under `.agents/skills/<skill-slug>/`.
2. Add a `SKILL.md` file starting with required YAML frontmatter (`name` and `description`):

```markdown
---
name: my-new-skill
description: >-
  Describe what this skill does and exactly when the agent should activate it.
  Write in third-person and keep trigger keywords clear.
---

# My New Skill

Brief one-sentence goal.

## 1. Inputs
- ...

## 2. Outputs
- ...

## 3. Steps & Verification
1. ...
2. Verify ...
```

3. Optionally place helper scripts in `scripts/`, reference sheets in `references/`, or starter assets in `examples/` inside the same skill folder and link to them with relative paths.
4. Optionally mirror the skill folder into `~/.gemini/config/skills/<skill-slug>/` if you want it available across unrelated workspaces.
