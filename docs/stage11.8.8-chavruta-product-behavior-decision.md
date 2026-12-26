# Stage 11.8.8 — Chavruta Product Behavior Decision

Date: `2026-12-26`  
Status: **ANALYSIS COMPLETE — NO CODE, PROMPT, OR TEST FILES MODIFIED**  
Scope: Investigation of the two pre-existing Chavruta Live unit test failures against current implementation and newer passing tests.

## 1. Executive Summary

Both failing tests — `src/test/chavruta-master-prompt.test.ts` and `src/test/rabbi-expression-machine.test.ts` — are **outdated relative to the newer, intentional `"ALWAYS DEEP IYUN DEFAULT"` product requirement**.

Direct proof exists in the repository itself:
1. **`src/features/chavruta/chavrutaPrompt.ts:295–300`** explicitly defines `FULL ANALYTICAL CHAIN (SHALSHELET HAKABBALAH) — ALWAYS DEEP IYUN DEFAULT` and instructs Rabbi Avraham to unfold the full multi-layered Shalshelet HaKabbalah chain on every substantive question (keeping only opening greetings to `1–2 sentences`, unless the learner explicitly asks for a one-sentence summary).
2. **`src/server/chavrutaRabbiRoomContext.ts:265–270`** mirrors this exact requirement for group Chavruta rooms: `DEPTH & SCHOLARSHIP MODE (ALWAYS DEEP IYUN):`.
3. **A newer passing test — `src/test/chavruta-room-rabbi-fixes.test.ts:77–91, 108–112` — explicitly enforces the new behavior and forbids `"Quick Clarification"` and concise caps:**
   - Line 85: `expect(prompt).not.toMatch(/\bconcise\b/i);`
   - Line 86: `expect(prompt).toContain('ALWAYS DEEP IYUN');`
   - Line 109: `expect(RABBI_AVRAHAM_SYSTEM_INSTRUCTION).toContain('ALWAYS DEEP IYUN DEFAULT');`
   - Line 110: `expect(RABBI_AVRAHAM_SYSTEM_INSTRUCTION).not.toContain('Quick Clarification');`

**Contradiction proved:** It is logically impossible for `chavruta-master-prompt.test.ts:50` (`toContain("Quick Clarification")`) and `chavruta-room-rabbi-fixes.test.ts:110` (`not.toContain('Quick Clarification')`) to both pass simultaneously. Note also that `.git` is absent (`NO_GIT_REPO`), so commit timestamps are unavailable; however, the explicit `"fixes"` contract in `chavruta-room-rabbi-fixes.test.ts` and the aligned server prompt in `chavrutaRabbiRoomContext.ts` establish `"ALWAYS DEEP IYUN DEFAULT"` as the active canonical implementation.

## 2. Exact Discrepancy Breakdown

### A. `src/test/chavruta-master-prompt.test.ts` (line 49–51)
Test name: `"preserves all existing tools and verification guardrails alongside upgraded persona"`  
First failing assertion: line 49 (`AssertionError: expected ... to contain 'Dual-Speed Adaptive Mode'`).

| Line | Assertion | Present in `RABBI_AVRAHAM_SYSTEM_INSTRUCTION`? | Notes |
| ---: | --- | :---: | --- |
| 49 | `toContain("Dual-Speed Adaptive Mode")` | **No (`false`)** | Replaced by `ALWAYS DEEP IYUN DEFAULT` (`chavrutaPrompt.ts:295`). |
| 50 | `toContain("Quick Clarification")` | **No (`false`)** | Explicitly forbidden by passing `chavruta-room-rabbi-fixes.test.ts:110`. |
| 51 | `toContain("Deep Iyun")` | **Yes (`true`)** | Present at `chavrutaPrompt.ts:295, 297`. |

### B. `src/test/rabbi-expression-machine.test.ts` (line 164–171)
Test name: `"tightens Rabbi Avraham system prompt for concise turns, svara vs. raya, calm pushback, and natural pacing"`  
First failing assertion: line 164 (`AssertionError: expected ... to match /1–3 crisp sentences/i`).

| Line | Assertion | Present in `RABBI_AVRAHAM_SYSTEM_INSTRUCTION`? | Notes |
| ---: | --- | :---: | --- |
| 164 | `toMatch(/1–3 crisp sentences/i)` | **No (`false`)** | Replaced by full multi-layer Deep Iyun turns (opening greetings only are `1–2 sentences`, `chavrutaPrompt.ts:296`). |
| 165 | `toMatch(/Socratic follow-up question/i)` | **No (`false`)** | Replaced in wording by `"ask incisive Chavruta questions... or one focused *kushya*"` (`chavrutaPrompt.ts:303`). |
| 166 | `toMatch(/textual proof/i)` | **Yes (`true`)** | Present at `chavrutaPrompt.ts:299`. |
| 167 | `toMatch(/svara/i)` | **Yes (`true`)** | Present at `chavrutaPrompt.ts:288, 299`. |
| 168 | `toMatch(/Push back calmly/i)` | **Yes (`true`)** | Present at `chavrutaPrompt.ts:304`. |
| 169 | `toMatch(/Minimal filler/i)` | **No (`false`)** | Removed during the Talmid Chacham / Deep Iyun rewrite. |
| 170 | `toMatch(/no theatrical exaggeration/i)` | **No (`false`)** | Removed during the Talmid Chacham / Deep Iyun rewrite. |
| 171 | `toMatch(/Weave Hebrew\/Aramaic terms smoothly/i)` | **No (`false`)** | Rewritten as `"preserving authentic Hebrew/Aramaic Torah terminology with a brief inline gloss on first mention"` (`chavrutaPrompt.ts:305`). |

*(Runtime verification executed via `npx tsx -e` in Stage 11.8.8 confirmed every boolean above directly against the exported `RABBI_AVRAHAM_SYSTEM_INSTRUCTION` constant.)*

## 3. Determination: Implementation vs. Test

- **Outdated artifacts:** `src/test/chavruta-master-prompt.test.ts:49–50` and `src/test/rabbi-expression-machine.test.ts:164–165, 169–171`.
- **Current intended implementation:** `src/features/chavruta/chavrutaPrompt.ts:295–305` and `src/server/chavrutaRabbiRoomContext.ts:265–270`, actively guarded by `src/test/chavruta-room-rabbi-fixes.test.ts`.
- **Not a regression in Torah AI Rabbi:** These two assertions affect only the legacy Chavruta Live voice persona wording tests, not retrieval, citations, admin diagnostics, quotas, RLS, or streaming latency.

## 4. User-Facing Impact

- **Under current behavior (Option A — `"ALWAYS DEEP IYUN DEFAULT"`):**
  - Substantive questions receive complete multi-layer **Shalshelet HaKabbalah** responses (Primary Text & Pshat → Geonim & Rishonim *raya* vs. *svara* → Acharonim & Halacha across Ashkenazi and Sephardi/Mizrahi traditions), unless the learner asks for a one-sentence summary.
  - Opening greetings stay short (`1–2 sentences`).
  - Trade-off: spoken voice turns are longer and more scholarly than 1–3 sentence quick clarifications.
- **If reverted to Dual-Speed (Option B):**
  - Would restore short `1–3 sentence` default replies with Deep Iyun only on request.
  - Would contradict `chavrutaRabbiRoomContext.ts:265` and break the newer `chavruta-room-rabbi-fixes.test.ts:85–86, 109–110`.

## 5. Recommendation

**Recommend Option A (canonical behavior):** Keep **`"ALWAYS DEEP IYUN DEFAULT"`** in `chavrutaPrompt.ts` and `chavrutaRabbiRoomContext.ts`, and — **only after explicit product-owner sign-off** — update the two outdated test files to assert the current contract:
1. `src/test/chavruta-master-prompt.test.ts`: replace `"Dual-Speed Adaptive Mode"` and `"Quick Clarification"` assertions with `"ALWAYS DEEP IYUN DEFAULT"` (keeping `"Deep Iyun"` and all tool/verification checks).
2. `src/test/rabbi-expression-machine.test.ts`: align wording assertions with the current Chavruta pedagogy lines (`1–2 sentences` greeting cap, `incisive Chavruta questions` / `kushya`, `textual proof`, `svara`, `Push back calmly`, and `preserving authentic Hebrew/Aramaic Torah terminology`). Optionally decide whether to re-add a concise `"Minimal filler"` / `"no theatrical exaggeration"` phrasing guardrail during that same approved edit.

No prompts, implementation files, or test files were modified in Stage 11.8.8.
