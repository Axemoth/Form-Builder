# AI Custom Studio

The AI workflow extends Custom Studio. It creates structured proposals that can be edited and saved as new drafts. Generation never changes a published form or its responses.

## Configure a provider

Copy the relevant settings from `.env.ai.example` into the project's ignored root `.env` file. Add an OpenRouter key, a Gemini key, or both. Keep keys on the server; do not use `NEXT_PUBLIC_` variables for them.

The default OpenRouter model is `nvidia/nemotron-3.5-super-vl:free`. The default Gemini model is `gemini-4-helium`. Both model IDs are configurable. Provider availability and free quotas are controlled by the provider and can change.

`AI_DAILY_LIMIT` defaults to 20 generation attempts per application user per UTC day. Attempts are reserved atomically in PostgreSQL, including simultaneous requests. Failed attempts consume the application quota, matching the possibility that a provider may also count them. This application allowance is separate from a provider's account-wide quota.

`AI_TIMEOUT_MS` defaults to 60 seconds per attempt, with an overall ceiling of 120 seconds. Both providers have an 8,192-token output cap. Reasoning is disabled for the default Nemotron model to reserve that budget for the generated form JSON. The initial request and any repair use the selected model.

Field-specific rules are also sent in the provider's JSON schema. If a structurally complete response still fails application validation, the server makes at most one repair request to the same provider within the original timeout. A successful repair includes usage from both calls; one user generation may therefore consume two provider requests. Provider outages, authentication failures, and rate limits are reported separately and do not trigger repair requests.

Optional per-million-token prices enable a usage cost estimate. Without known prices and token counts, the estimate stays unknown. Token usage and status are retained; raw prompts and respondent answers are not stored in AI usage records.

Restart the API after changing root environment settings. The connection check reads server configuration and does not make a paid or free generation request.

## Start locally

From the repository root:

```powershell
docker compose up -d postgresdb
pnpm db:migrate
```

Run each application in its own terminal:

```powershell
pnpm --filter @repo/api dev
```

```powershell
pnpm --filter web dev
```

Open `http://localhost:3000`, sign in, open a form's Design Studio, and choose **Create with AI**. The AI tables must be migrated before connection status, generation, and saving work.

## Use the workflow

1. Choose a Studio design snapshot, blank canvas, built-in template, or saved company design. Use **Use latest Studio design** to refresh the snapshot after changing the ordinary Studio controls.
2. Describe the form. Example prompts are provided; audience, language, tone, and approximate question count are optional.
3. Choose **Questions only**, **Design only**, or **Questions and design**.
4. For design generation, choose which branding to lock. Logos and image assets are retained; AI image creation is not supported. Manual image uploads and image URLs remain available in design controls.
5. Generate a proposal. Review assumptions, unsupported requests, estimated completion time, and question changes.
6. Edit questions, choices, required flags, validation, conditional visibility, question order, and design settings. New conditions prefer earlier controlling questions; existing forward references remain supported, and cycles are rejected.
7. Apply the proposal to the working draft, or discard it. Follow-up prompts can refine the draft. Undo and redo cover the complete accepted draft, including its questions and design.
8. Preview on desktop and mobile, including success, password, and closed states. Preview answers are local and are never submitted.
9. Save as a new draft. Open that saved draft for normal editing, settings, sharing, and publishing. Saving does not publish it.
10. Save a design under My designs to reuse company branding for future forms.

Questions-only mode preserves the entire selected design. To translate buttons and state messages along with questions, choose Questions and design; translated copy can also be edited manually under respondent-facing text. Brand locks continue to protect selected visual settings.

## Move between manual edits and AI

The **Templates** tab inside AI Studio includes visual previews of all six Studio templates and your saved company designs. Apply one at any point, including while reviewing an AI result. Questions remain editable and intact. Built-in visual templates preserve your company name, uploaded logo, and form messages; a saved design copies its saved branding. **Use Studio snapshot** restores the complete starting Studio design. Undo/redo also covers edits and template changes made while reviewing an AI proposal.

To keep an AI-created or manually edited look, click **Save design** beside the live preview, **Save current design** in Templates, or **Save reusable design** in the Design panel. Give it a name and choose **Save to My designs**. Each save creates a separate private copy, available in both AI Studio and Custom Studio on future forms. It includes branding, images, colours, typography, layout, and form messages. It does not copy questions, responses, or question-specific styles. You can save a design before applying the AI proposal or saving the full form; saving the design does not save or publish the form itself.

The AI instructions box stays available in the Questions and Design panels. Upload a PNG, JPEG, WebP, or GIF up to 300 KB from **Upload logo** in the chat composer. The logo appears in the preview and travels with the saved draft. The model receives only a flag indicating a logo is present. Use **Replace logo** or the remove button on the thumbnail to change it.

After generating a version, click Edit on a preview question to open its editor, or use the Questions and Design tabs. Ask AI for the next change in the same instructions box. Each request uses the current preview, including manual edits. Ctrl+Enter sends the request, and the refinement suggestions prepare an editable prompt and scope before sending. If AI asks a question, answer in the composer to continue the original request or discard the clarification to return to your draft.

Desktop previews in both studios default to **Readable · 100%** so text and fields remain at their actual size. Use **Fit to panel** for an overview, or **Full desktop · 100%** for a fixed desktop canvas. A narrow panel scrolls horizontally instead of shrinking the form. AI Studio's **Expand AI preview** control gives the canvas the full workspace width; **Edit questions** or **Ask AI** brings the controls back. Mobile preview still fits the phone frame to the available space.

The AI assistant tab shows recent requests and their outcomes for the current editing session. A successful reply clears only the submitted instructions, preserving any new message typed while generation was pending. Apply draft keeps a version in working history; Save creates the persisted draft. Recent-request history itself is not stored with the form.

Stopping a pending generation stops waiting for its result in the editor. The provider request may already be running and can still count toward quotas. Late results do not replace newer manual edits; a separately reviewable version is offered instead. Failed generations preserve the working draft.

## Guided AI designs and website appearance

For **Questions and design** or **Design only**, the model can select a recipe and palette, then request precise overrides. Editorial uses serif headings and understated inputs. Technical uses a split layout, monospaced headings, and compact controls. Celebration uses a centred gradient and rounded controls. Each recipe supplies its own spacing, layout, field and button treatment, and mobile sizing. AI can also style an individual question, translate interface copy, and switch between a single page and one question at a time. The selected flow is interactive in the preview and persists with the draft. Changed text and background pairs receive readability checks, and branding locks take precedence.

New AI Studio sessions leave company name, colours, and fonts unlocked so a request can actually redesign the form. Logo/image protection remains enabled. Select the branding locks when you want AI to preserve your company identity. Explicit prompt requirements take precedence over the approximate question-count preference; model adherence still needs human review.

The **Website appearance** selector provides Light, Dark, and System modes on the home, sign-in, explore, and workspace navigation. The choice is saved in the browser and follows system preference in System mode. Website appearance is separate from the selected form design: respondent forms keep their own appearance, and Custom Studio can still produce light or dark forms independently.

## Persistence and access

- AI generation and saving require an authenticated form owner or editor.
- A generated proposal is validated against supported field types, bounds, option values, conditions, and design settings.
- Questions-only and design-only preservation rules are enforced by the server during generation.
- Branding locks are enforced in application logic, not only in the prompt.
- Uploaded images are excluded from model prompts.
- New drafts copy appropriate source access settings, including password protection, while preserving the source and its existing responses.
- New question IDs are assigned by the server; conditional references and per-question styles are remapped.
- Saving the same request twice returns the same draft. Reusing an idempotency key with different content is rejected.
- The complete draft, questions, options, notification settings, and save record are written in one transaction.

## Verification commands

```powershell
pnpm test:ai
pnpm test:audit
pnpm test:ai:integration
pnpm test:design
pnpm --filter web check-types
pnpm --filter @repo/trpc exec tsc --noEmit --incremental false
pnpm build
pnpm test:browser
```

The browser suite expects the frontend on port 3000 and uses fictional API fixtures. It runs installed Chrome on Windows and Playwright Chromium elsewhere; run `pnpm exec playwright install chromium` for the latter. The suite checks actual editor interactions, delayed responses, preview layouts, and public multi-step validation.

The database integration runners refuse remote database targets. They create isolated local fixtures and clean up their own users and forms. Provider responses are mocked in repeatable integration tests. A separate live OpenRouter smoke test passed on 4 November 2026; see `AI-VERIFICATION.md`. Gemini has request/response coverage with mocked provider data and has not been tested with a live Gemini key.

`pnpm test:ai:live` explicitly performs two generation operations against the pinned free OpenRouter model using fictional form content and temporary local database fixtures. Each operation can use one additional provider request for repair. It verifies generation, question refinement with design preservation, saving, publishing, and submission, then deletes its own fixtures. It requires the configured key and local database and is intentionally excluded from the ordinary test commands.

If a Windows checkout was renamed with different capitalization and webpack reports duplicate modules, run `node scripts/repair-windows-links.mjs` to inspect dependency junctions, then add `--write` to correct only the casing of targets within this checkout. Stop development servers first; package contents are preserved.

## Review scope

The accompanying website audit covers the main authentication, dashboard, editor, settings, respondent, responses, admin, and AI code paths. It fixes reproduced issues and adds targeted regressions. Passing these checks is evidence for the covered behavior, not a claim that every possible website defect has been eliminated.
