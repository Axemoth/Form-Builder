# AxeForm — Review 2 Innovation Plan & Demo Blueprint

> Branch: `form-review-2` (`C:/Users/ASUS/Desktop/Form-Builder-Review-2`)
> Cost Constraint: **100% Free-Tier LLM friendly** (OpenRouter free models such as `nvidia/nemotron-3.5-super-vl:free` + optional Gemini free tier `gemini-4-helium`, plus deterministic zero-token engines for linting, branching graphs, contrast checks, and simulation baselines).

## Why This Stands Out for Review 2

Standard form builders (Google Forms, Tally, Typeform) stop at *"describe a form → get fields → collect rows in a table."* Review 2 turns AxeForm into a **connected, self-testing, dual-mode AI form workflow platform** — built directly on AxeForm's existing JSON-schema validation, branding locks, contrast guardrails, and Drizzle/PostgreSQL backend.

---

## Complete Catalog of Unique Ideas

### Core Ideas Being Implemented in Review 2

1. **Connected Multi-Form Suite Generator** *(Your idea, upgraded)*
   - Generate an **entire linked multi-stage workflow** from one prompt (e.g., *"Run a college hackathon"* → Registration → Project Submission → Judge Rubric → Participant Feedback).
   - Shared branding/design system across every form in the suite.
   - Explicit workflow edges linking Stage A → Stage B with optional **auto-redirect on submit** and **handoff fields** carried forward through URL query params (prefilling respondent info across stages).
   - Visual pipeline graph + tabbed preview/editor inside **Suite Studio** (`/dashboard/suites`).
   - One-click **batch atomic save** of all forms and workflow links in PostgreSQL (`form_suites` + `form_suite_members`).
   - **Cross-form funnel analytics** showing views and submissions across every stage (using existing `form_views` and `responses` tables).

2. **AI Synthetic Respondent Simulator ("Pre-Publish Red Team")**
   - Generates virtual respondent personas (e.g., *Speed-Runner on Mobile*, *Edge-Case Tester*, *First-Time Student*, *Branch Explorer*, *Low-Effort / Adversarial Responder*).
   - Executes real conditional visibility and validation rules against the form **without polluting real `responses`**.
   - Reports dead-end paths, unreachable fields, validation friction, estimated completion times per persona, and simulated answer distributions.
   - Free-tier friendly: deterministic rule-driven simulation works with **0 LLM calls**, with an optional **1-call AI persona critique** layer for richer edge-case feedback and natural-language explanations.

3. **Dual-Mode Form: Classic UI ↔ Adaptive AI Interview Mode**
   - Any AxeForm form can run in standard page/step UI **or** conversational **AI Interview mode** (`/f/[slug]?mode=interview`, toggleable per form or directly by respondents when enabled).
   - Respondents reply in natural language (e.g., *"I'm a 3rd-year CS student, give it 4/5 because Wi-Fi lagged"*).
   - AI extracts strictly validated field values matching the exact same `response_answers` schema, asks concise clarifying follow-ups only for missing/ambiguous required fields, and renders a **structured confirmation card** before submitting through the existing `submitFormResponse` endpoint.
   - Works gracefully with a free-tier fallback/quota message and never traps respondents — they can switch back to Classic Form view at any instant without losing already-answered fields.

4. **Source-to-Form Compiler (Notes / Markdown / CSV / Poster Image → Form)** *(Idea #6)*
   - Paste or upload circulars, syllabi, meeting notes, CSV specs, Markdown outlines, `.txt`/`.json` files, or event posters/screenshots (`.png`, `.jpg`, `.webp`, `.gif`).
   - Vision-capable free OpenRouter model (`nvidia/nemotron-3.5-super-vl:free`) or Gemini compiles structured questions with **source citations** (snippet showing which part of the document produced each question) plus assumptions and unsupported-item flags.
   - Review citations, tweak fields live, and save as a draft or feed straight into Suite Studio.

### High-Value Supporting Ideas Also Implemented (Zero Extra LLM Cost)

5. **Form Quality "Lighthouse" Linter (Clarity + Fairness/Bias + Privacy/PII + Accessibility + Logic)** *(Idea #4)*
   - 100% deterministic pure-TypeScript scoring engine (`packages/trpc/shared/form-quality.ts`) — **0 tokens used**!
   - Checks:
     - **Fairness / Bias**: leading phrases, double-barreled questions, absolute/loaded wording.
     - **Privacy / PII**: email/phone/ID/address/password-like fields without an explicit consent checkbox.
     - **Clarity**: overly long prompts, duplicate labels, vague placeholders, single-option selects, missing descriptions.
     - **Accessibility**: contrast ratio checks (WCAG AA 4.5:1) reusing AxeForm's luminance formula, font sizes, button contrast.
     - **Logic Integrity**: missing references, cycles, unreachable fields, dead-end branches, forward references.
   - Displays a 0–100 score gauge, category breakdown, and one-click **"Fix with AI"** prompt pre-fill into AI Studio.

6. **Interactive Branching Logic Graph + Live Path Debugger** *(Idea #5)*
   - Interactive visual SVG node-edge map of all fields and conditional rules (`validation.logic`) right inside the Form Builder / Quality panel.
   - Click any choice/trigger value to highlight the exact respondent path, spot unreachable or cyclic nodes immediately, and jump straight to editing a field.

7. **Interactive Live Form Preview & Clean UI Upgrade**
   - Click any question directly inside the live preview to select and edit inline or open its editor.
   - Inline quick actions on hover/focus (Move Up/Down, Duplicate, Delete, Toggle Required, Add Question Below).
   - Live **validation test mode** ("Test submit" validates answers right in preview without writing to DB, shows exact field errors, conditional reveal badges, and completion summary card with Reset).
   - Toggle between **Classic Preview**, **Step-by-Step**, **Desktop / Mobile**, and **Interview Preview** right while building.

8. **AI Mode Upgrade (Free-Tier Resilient)**
   - **Smart provider fallback & retry hygiene**: automatic fallback when a secondary free provider key is configured, cleaner structured error diagnostics, and jittered retry for transient 5xx/rate-limit spikes without burning duplicate quota entries.
   - **Compact token budgeting**: leaner prompt envelopes, optional **Smart Model Mode** (fast deterministic repair before spending a second LLM repair call!), saving free-tier daily quotas.
   - **Direct AI Entry Points**: Launch **Multi-Form Suite**, **Source-to-Form**, and **Single-Form AI Studio** directly from the Dashboard and Builder.
   - **Response-safe draft preview**: AI edits show a live **question diff summary** (added/modified/removed counts) before applying.

---

### Future Roadmap Ideas (Documented for Professor Q&A)

| # | Idea | Why It's Valuable | Free-Tier Path |
|---|---|---|---|
| **7** | **Response Integrity & AI Intelligence ("Ask Your Responses")** | Submission Trust Score (speed-runners via `completionTime`, straight-liners, duplicate text, gibberish), theme clustering on `long_text` with clickable `responseId` citations, and natural-language Q&A. | Trust score is 100% deterministic SQL/TS; clustering uses 1 batched prompt on truncated excerpts. |
| **8** | **Per-Question Drop-Off Heatmap + AI A/B Variant Testing** | Track exact question abandonment/validation-error hotspots and auto-split traffic 50/50 against a concise AI-rewritten Variant B. | Requires client step telemetry table + variant column on `forms`. |
| **9** | **Safe Form Versioning & Semantic Diff** | Immutable publish snapshots so editing a published form warns when old CSV/analytics comparisons break, with instant rollback. | `form_versions` JSON snapshot table + pure structural diff engine. |
| **10** | **Voice-to-Form & Voice-to-Response** | Hands-free prompt dictation and spoken interview answers via browser Web Speech API. | Zero API cost (client-side browser API). |

---

## Free-Tier LLM Optimization Strategy

1. **Deterministic first, LLM second**: Quality Linter, Contrast Audit, Branching Graph, and Baseline Synthetic Simulator run purely in TypeScript (**0 tokens**).
2. **Compact single-shot generation**: Multi-Form Suite generates all 2–5 connected forms in **1 structured JSON request** (with trimmed schema metadata), rather than 1 request per form.
3. **Rule-based pre-repair**: Normalize minor JSON/key quirks in code before spending a repair LLM call, conserving OpenRouter/Gemini free daily requests.
4. **Budget-aware Interview Mode**: Extract **all** mentioned fields from a single user message in **1 turn** (e.g., answering 4 questions in one sentence skips 4 back-and-forths), and offer a seamless Classic toggle if quota is exhausted.
5. **No fake DB pollution**: Simulator runs in memory; public interview submissions validate via existing `submitFormResponse` Zod guards.

---

## Suggested 3–4 Minute Live Demo Script (Review 2)

1. **Wow Opening (45s) — Suite Studio**: Enter *"Organize a 24-hour college hackathon"* → generate **3–4 connected forms** (Registration → Submission → Judge Rubric → Feedback) with shared branding and a visual pipeline diagram → click **Save Suite**.
2. **Practical Magic (45s) — Source-to-Form Compiler**: Paste a college event circular or upload a poster image → watch AI compile structured questions **with source citations** highlighting where each question came from.
3. **Interactive Builder + Quality Linter + Logic Graph (60s)**: Open the generated form in Builder → click directly on preview questions to edit/reorder/test-submit → inspect the **Lighthouse Quality Score** (Bias / Privacy / Clarity / Accessibility / Logic) → open the **Branching Logic Graph** and click options to trace paths.
4. **Pre-Publish Red Team (30s) — Synthetic Simulator**: Run **5 virtual personas** → show dead-end/friction flags and simulated response distribution without touching real responses.
5. **Grand Finale (45s) — Dual-Mode AI Interview**: Open the public form → switch to **AI Interview Mode** → type one messy sentence answering 3 questions at once → watch AI extract structured answers, ask 1 smart follow-up, show a confirmation card, and submit into the exact same **Responses** table.
6. **Close (15s) — Cross-Form Funnel**: Open the Suite view to show connected stage counts (Views → Submissions across Stage 1 → Stage 2 → Stage 3).
