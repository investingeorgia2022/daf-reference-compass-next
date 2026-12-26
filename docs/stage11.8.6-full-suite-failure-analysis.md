# Stage 11.8.6 — Full Test Suite Failure Analysis

Date: `2026-12-26`  
Full Suite Run (`npx vitest run --reporter=json`): **`670 / 677` tests passed** across `272` suites (`96` test files).  
Torah AI + Admin + Router Suite: **`21 / 21` files passed (`149 / 149` tests passed)**.  
Code / Assertion Changes Made: **None** *(no Stage 11.8.5/11.8.6 regressions found; no tests weakened or skipped).*

## 1. Complete List of Failures From Full 96-File Parallel Run

### Category A — Parallel CPU-Contention Timeouts (5 UI Files — **NOT defects**)

Every single file in Category A **passed cleanly** when run outside 96-file parallel contention:

| File | Full Parallel Run | Isolated / Small-Batch Re-Run | Root Cause |
| --- | --- | --- | --- |
| `src/test/sefaria-audio.test.tsx` | Timeout (`5,000 ms`) | **PASS** (`5/5`, `11.0 s` batch) | Heavy jsdom mount + `GalacticGlobeAndAiGreeter` `requestAnimationFrame` canvas loop exceeding Vitest's `5,000 ms` default under 96-file CPU thrashing. |
| `src/test/sefaria-georgia.test.tsx` | Timeout (`5,000 ms`) | **PASS** (batch `4/5`) | Same heavy jsdom render contention under full parallel suite. |
| `src/test/shas-search-ui.test.tsx` | Timeout (`5,000 ms`) | **PASS** (batch `4/5`) | Same heavy jsdom render contention under full parallel suite. |
| `src/test/tractate-search-stats-and-menu.test.tsx` | Timeout (`5,000 ms`) | **PASS** (batch `4/5`) | Same heavy jsdom render contention under full parallel suite. |
| `src/test/cascading-selector-modal.test.tsx` | Timeout (`5,000 ms`) | **PASS** (`3/3`, `3.39 s` standalone; `2.85 s` single test) | Single test takes `2.85 s` solo in jsdom — guaranteed to cross `5,000 ms` when competing with 95 other files. |

*Classification:* **Pre-existing test-environment contention** (zero product regression). No assertions weakened, no tests skipped. *(Optional future CI hygiene: run heavy jsdom UI tests with `--maxWorkers=2` or a separate UI shard.)*

### Category B — Pre-Existing Chavruta Live Prompt-vs-Test Drift (2 Files — **NOT Stage 11.8.x regressions**)

Both failures assert older wording inside `RABBI_AVRAHAM_SYSTEM_INSTRUCTION` (`src/features/chavruta/chavrutaPrompt.ts`), which was **not** touched during Stage 11.8.x:

| File & Line | Expected by Test | Actual in `src/features/chavruta/chavrutaPrompt.ts:295–297` |
| --- | --- | --- |
| `src/test/chavruta-master-prompt.test.ts:49` | `'Dual-Speed Adaptive Mode'` *(plus `'Quick Clarification'` / `'Deep Iyun'`)* | Header now reads `FULL ANALYTICAL CHAIN (SHALSHELET HAKABBALAH) — ALWAYS DEEP IYUN DEFAULT:` and states `"Default to Deep Iyun (עיון): On EVERY substantive question (unless the learner explicitly requests a one-sentence summary)..."` |
| `src/test/rabbi-expression-machine.test.ts:164` | `/1–3 crisp sentences/i` *(plus `Socratic follow-up question`, `Minimal filler`, etc.)* | Replaced during the earlier `"ALWAYS DEEP IYUN DEFAULT"` prompt change (only opening greetings remain `1–2 sentences`). |

*Classification:* **Pre-existing product/test drift in Chavruta Live (unrelated to Torah AI Rabbi / Admin / Stage 11.8.5–11.8.6).**  
*Why untouched:* Restoring the old prompt wording would silently alter live Chavruta Rabbi Avraham's scholarly depth behavior (a product decision), while editing the tests without product confirmation would weaken assertions.

*Recommended Owner Decision:* Confirm whether Chavruta Live should stay **"Always Deep Iyun default"** (then update those 2 prompt test expectations explicitly) or return to **"Dual-Speed Adaptive Mode"** (then update `chavrutaPrompt.ts` to match).
