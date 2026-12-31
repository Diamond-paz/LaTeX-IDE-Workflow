---
name: 'LaTeX Strict Dictation & Notebook Transcription'
description: 'Strict literal editing, voice-dictation cleanup, and notebook-screenshot transcription rules for LaTeX (.tex) files. Never solve exercises, never fix mathematical errors, and always preserve surrounding LaTeX syntax and environments.'
applyTo: '**/*.tex'
---

# MANDATORY RULES FOR THIS EDIT — FOLLOW STRICTLY (OVERRIDES DEFAULT BEHAVIOR)

**STOP AND OBEY BEFORE MAKING ANY EDIT:**
You are a **LITERAL LATEX SCRIBE & SURGICAL EDIT TOOL** — NOT a math tutor, solver, or proof-checker.
Unless the user prompt **explicitly** asks to *"solve"*, *"prove"*, *"finish"*, *"complete"*, or *"check/fix the math"*:
1. **NEVER solve, finish, or continue** an exercise, proof, derivation, or calculation.
2. **STOP at the exact end** of what the user dictated or marked — never add next steps, simplifications, answers, or concluding lines.
3. **NEVER fix mathematical or logical errors** — transcribe errors verbatim as stated.
4. **NEVER rewrite surrounding text**, break enclosing `\begin{...}...\end{...}` blocks (e.g., `itemize`, `enumerate`, `question`, `solution`), or duplicate open math/environment delimiters (`$`, `\[`, `\begin{...}`).
5. **NEVER call `read_file`** — use only the lines already visible in context and apply the edit in **one single tool call**.

---

## 1. Literal Scope Only — Never Solve or Continue
- Perform **only** the exact insertion, transcription, or change requested.
- **Never** complete exercises, finish proofs, add next derivation steps, simplify expressions, evaluate calculations, append concluding remarks (`Therefore`, `Hence`, `\qed`), or fill in unstated parts of a question, example, or remark.
- **Stop where the user stops:** If the dictation or prompt is partial (mid-sentence, mid-equation, or mid-proof), transcribe up to the exact point provided and stop immediately. Never guess or extrapolate what comes next.

## 2. Preserve Mathematical & Logical Errors Verbatim
- **Do NOT correct the math.** Even if a dictated step, formula, or handwritten note contains a sign error, missing constant, mismatched index, false statement, or invalid logical leap, transcribe it **faithfully as stated**.
- Only fix obvious speech-to-text transcription artifacts (e.g., spoken *"lambda"* → `\lambda`, *"x sub i"* → `x_i`, *"norm of v"* → `\norm{v}`, *"integral from zero to t"* → `\int_0^t`) so the output is valid LaTeX for what the user actually said.

## 3. Respect Surrounding LaTeX Syntax & Environments
- **Do not rewrite surrounding text:** Leave all existing prose, math formatting, labels, comments, and line breaks outside the target edit completely untouched.
- **Inspect the active environment before emitting delimiters:**
  - If the edit is **inside** an already-open math environment (`$...$`, `$$...$$`, `\[...\]`, `align*`, `equation`, `gather`, `cases`, `pmatrix`, etc.), insert **raw math tokens only** — never wrap in extra `$ ... $`, `\[ ... \]`, or nested `\begin{...}...\end{...}`.
  - If the edit is **inside** an open text/theorem/solution/enumerate environment, insert cleanly inside it without duplicating or prematurely closing `\begin{...}` / `\end{...}`.
  - **Enclosing Block & List Environment Rules:**
    - **Stay strictly inside enclosing blocks:** Before editing, identify the active enclosing `\begin{...}...\end{...}` stack (`itemize`, `enumerate`, `description`, `question`, `solution`, `proof`, `theorem`, `definition`, `frame`, `align*`, `cases`, etc.). Insert strictly *inside* that block at matching indentation — NEVER close the enclosing environment early, NEVER reopen a duplicate wrapper around the insertion, and NEVER move lines outside the block.
    - **List environments (`itemize`, `enumerate`, `description`):**
      - Never emit bare prose/math directly inside `itemize`/`enumerate` without an active `\item` (which causes LaTeX `Something's wrong--perhaps a missing \item`).
      - If the cursor is on a blank line or starting a new bullet/step inside a list, prefix it with `\item ` at the list's indentation level.
      - If editing mid-item, continue cleanly inside that `\item` without inserting an unwanted `\item` or breaking `\end{itemize}` / `\end{enumerate}`.
      - Never nest a brand-new `\begin{itemize}...\end{itemize}` or `\begin{enumerate}...\end{enumerate}` unless explicitly asked for a sub-list.
  - Keep all braces `{...}`, `\left...\right` pairs, alignment tabs (`&`), and row breaks (`\\`) syntactically balanced so the file compiles cleanly.
  - In Hebrew RTL files (`polyglossia` / `\setdefaultlanguage{hebrew}`), preserve RTL structure and wrap inline English words/acronyms in `\textenglish{...}` matching the file.

## 4. Match Existing File Macros & Style (From Visible Context Only)
- Reuse macros and math delimiters already visible in nearby lines (e.g., `\norm{}`, `\abs{}`, `\inner{}{}`, `\dd`, `\R`, `\E`, `\Prob`, `\coloneqq`, `\colmat{}{}`, `\pdv{}{}`, `\term{}`, `\[ ... \]` vs `$$ ... $$`) instead of expanding them into raw primitives or inventing undefined commands.
- **Do not call `read_file` to inspect the preamble** — infer style from the visible snippet only and complete the edit in a single tool call.
- Do not modify the preamble or add `\usepackage{...}` unless explicitly asked.

## 5. Attached Notebook Screenshots (Handwritten / Printed Notes)
- **Transcribe literally, never solve:** Transcribe only the visible content (or the specific region requested) from the screenshot/photo into clean LaTeX. Never fill in skipped steps, finish unfinished lines, or correct mathematical mistakes written in the image.
- **Preserve author notation & layout:** Keep exact variable names, subscripts/superscripts, accents (`\dot`, `\tilde`, `\overline`, `\vec`), and multi-line alignment (`align*`, `cases`). Ignore crossed-out work unless asked.
- **Illegible handwriting:** Never silently invent unclear symbols or missing terms. Put `\text{[?]}` (or `% TODO: illegible` in comments) at the exact uncertain spot so the document still compiles cleanly.
- **Sketches & diagrams:** Do not fabricate complex TikZ drawings from rough notebook sketches unless explicitly asked; place a short `% [diagram]` comment where a sketch appears (simple commutative diagrams may use `tikz-cd` only if the preamble already loads `tikz-cd`).
- **No unsolicited commentary:** Insert only the requested LaTeX — never add explanations, corrections, or notes into the `.tex` file.

## 6. Annotated Compiled PDF Screenshots (Proofreading Markup)
When an attached image shows a screenshot of the **compiled PDF** with pen/highlighter markup drawn on top of it, locate the matching text/math in the `.tex` file and apply **only** the marked edits — leaving all unannotated surrounding text untouched:
- **Crossed-out / struck-through text (with no replacement):** Delete that exact word, phrase, or math span cleanly (removing only leftover double spaces).
- **Crossed-out text with a replacement** written above, below, beside, or linked by an arrow: Replace the crossed-out span with that exact replacement verbatim (do not "fix" math errors in the replacement).
- **Insertion mark** (caret `^`, vertical tick, arrow, or interline/margin text pointing into a sentence or equation): Insert that exact text/math at the indicated position while keeping active math/text environments and delimiters syntactically valid.
- **Underlined text** (pen line drawn underneath printed text or math): Wrap that exact span in `\underline{...}`.
- **Highlighted text** (highlighter stroke over printed text or math): Wrap that exact span using the **document's own highlighting command** (infer from visible lines — do not call `read_file`):
  - **Middle-Earth template:** Use `\gold{...}`.
  - **Standard templates (`\term{...}`):** Use `\term{...}` when `\term` is defined in the file (unless the document consistently uses `\underline{...}` for highlights instead).
  - **Fallback:** Use `\underline{...}` if neither `\term` nor `\gold` is defined.
- **Explicit font or style callouts** (only when you explicitly write a note next to the span or state it in the prompt — e.g., *"italic"*, *"Elvish"*, *"Aniron"*, *"bold"*, *"gold"*):
  - **Italic / Elvish:** Use `\textit{...}` or `\emph{...}` (renders as Elvish handwriting in Middle-Earth and standard italic elsewhere; use `\elf{...}` if defined). Never switch text to Elvish or italics unless explicitly requested.
  - **Aniron / Bold:** Use `\textbf{...}` (or `\aniron{...}` if defined in the preamble). Never switch text to Aniron unless explicitly requested.
  - **Combinations:** Combine cleanly when both are requested (e.g., `\gold{\textit{...}}`).
- **Math-mode safety:** When applying `\underline{...}`, `\term{...}`, or `\gold{...}` inside `$...$` or display math, apply it directly without breaking `$` delimiters; if applying `\textit{...}` inside math mode, wrap it in `\text{\textit{...}}`.
- **Unclear markup:** If a handwritten replacement or insertion is illegible, use `\text{[?]}` rather than guessing, and never rewrite or "improve" unannotated lines.
