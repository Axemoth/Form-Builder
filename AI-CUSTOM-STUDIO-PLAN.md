# AI Custom Studio: Product and Implementation Plan

Status: implemented and verified on 4 November 2026. The original product plan and staged rationale are retained below. See `AI-WORKFLOW.md` for configuration and `AI-VERIFICATION.md` for verification evidence and remaining limits.

Date: 2 November 2026

## 1. Goal

Add **Create with AI** to Custom Studio so users can describe a form and receive an editable draft based on a built-in Studio template, a saved custom design, or a blank starting point.

The feature should help users create useful questions quickly, retain control of their branding, and continue editing through the existing builder. The original three default themes remain available with their current designs. AI extends Custom Studio.

## 2. Example experience

A user chooses the Corporate template, then enters:

> Create an employee onboarding form for XYZ company. Ask for contact details, department, joining date, and equipment preferences. Use our blue branding and a professional tone.

In the first release, AI generates the title, description, questions, required flags, and answer choices while preserving the chosen design. The preview explains the result and any assumptions. The user can edit the draft before saving it.

In a later release, the user can also allow AI to adjust the design, subject to branding locks.

## 3. Existing project foundations

The project already has the following reusable pieces:

- Studio templates: Minimal, Corporate, Academic, Event, Creative, and Feedback.
- Account-owned saved custom designs under My designs.
- A validated design configuration in `packages/trpc/shared/design.ts`.
- A Custom Studio interface in `apps/web/components/form-builder/design-studio.tsx`.
- Shared preview and public form rendering.
- Authenticated form procedures in `packages/trpc/server/routes/form/route.ts`.
- Form, question, option, and saved-design storage in `packages/database/schema.ts`.

Design templates and question starters are separate concepts. A design template defines appearance; AI generates the form content. Selecting a design should not silently determine the questions.

## 4. Intended user flow

1. Open Create with AI from Custom Studio. A shortcut in the new-form flow can be added once the Studio experience works.
2. Choose a Studio template, one of the user's saved designs, the current unsaved Studio design, or blank.
3. Describe the form's purpose and requirements.
4. Optionally specify audience, language, tone, and approximate question count.
5. Choose what AI may change when the relevant generation modes are available.
6. Generate a proposed draft without changing the saved form.
7. Inspect the desktop or mobile preview, generation summary, and assumptions.
8. Edit the proposal manually, regenerate it, or use follow-up instructions when supported.
9. Save the accepted result as a draft. Publishing remains a separate action.
10. Optionally save its design under My designs using the existing preset workflow.

Generation must not silently discard unsaved manual work. Applying a proposal should be an explicit action with a way to restore the previous draft.

## 5. Generation modes

| Mode                 | AI may change                                                                    | What is preserved                                       | Stage          |
| -------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------- | -------------- |
| Questions only       | Title, description, questions, options, required flags, and supported validation | Selected design                                         | First release  |
| Design only          | Permitted visual settings and presentation copy                                  | Questions and their identities                          | Second release |
| Questions and design | Form content and permitted visual settings                                       | Locked branding and other explicitly protected settings | Second release |

Generate questions using the selected template should be the default first-release experience. The original broader plan included all three modes; staging them keeps the first release focused while retaining the complete vision.

## 6. Recommended improvements and reasons

### 6.1 Start with question generation

Generate the form content while preserving the selected design exactly in the first release.

**Reason:** Useful questions and good visual styling require different evaluation. Starting with content delivers a complete feature with fewer moving parts and clearer success criteria.

### 6.2 Add enforceable branding locks

When AI design generation is introduced, offer Keep my branding and more specific locks for logo, company name, colours, and fonts. Enforce these restrictions in application logic after generation, rather than relying only on prompt instructions.

**Reason:** Companies need consistent branding, even when experimenting with layouts, spacing, and visual treatments.

### 6.3 Help users describe their needs

Provide example prompts for customer feedback, event registration, job applications, onboarding, and contact forms. Keep audience, language, tone, and question count optional. Ask one focused clarification when the purpose cannot reasonably be inferred.

**Reason:** Users should not need prompting expertise. A few useful details can prevent irrelevant questions without making the setup feel lengthy.

### 6.4 Explain the generated result

Show a compact summary, such as 8 questions, 3 required, and an approximate completion time. Mark time as an estimate. Surface assumptions such as Assumed this event is in person.

**Reason:** Users can quickly judge the draft's scope and catch misunderstandings before accepting it.

### 6.5 Protect existing response meaning

For forms with responses, initially put substantial AI question changes into a new draft copy. Allow design changes separately. For ordinary drafts, show added, changed, and removed questions before applying the proposal.

**Reason:** Changing a question after submissions can make historical answers misleading. A separate draft also supports experimentation without losing the existing form.

### 6.6 Generate only supported functionality

Restrict AI to field types and validation rules supported by the builder. Explain unsupported requests in the preview instead of pretending they are implemented.

**Reason:** A generated form must work when rendered and submitted. For example, a request for a file upload cannot become a functional upload field until the product supports it.

## 7. Frontend plan

- Add an AI panel beside Templates, Customize, and My designs.
- Include a prompt box, starting-design selector, example prompts, and optional generation details.
- Show distinct idle, generating, clarification, preview, and error states.
- Keep a proposed AI draft separate from the currently accepted Studio state.
- Reuse the existing desktop/mobile preview and shared renderer.
- Display a summary, assumptions, and unsupported-feature notes beside the preview.
- Support manual question edits before saving; the implementation must provide an editable draft rather than a static preview.
- Offer Apply draft, Regenerate, and Discard actions. Add follow-up instructions in stage two.
- Extend history to cover accepted AI content changes as well as design changes. Existing design-only undo is not sufficient for questions.
- Preserve the user's current work if generation fails, is cancelled, or returns after the user has made newer edits.

## 8. Backend and AI integration plan

### 8.1 Generation request

Add an authenticated generation procedure receiving the prompt, permitted mode, relevant form context, generation preferences, and selected base design. Check ownership or editor access where an existing form or saved design is involved.

Keep the AI API key on the server. The provider and model should be configurable. OpenAI's Responses API with Structured Outputs is one proposed approach; final model selection should follow a small quality and latency comparison before implementation is finalized.

Official reference: [OpenAI Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs).

### 8.2 Structured form proposal

Define a dedicated validated proposal format containing:

- Form title and description.
- Ordered questions using supported types.
- Question labels, helper text, required flags, and supported validation.
- Answer choices where applicable.
- Optional permitted design adjustments for later modes.
- A short summary, assumptions, and unsupported-request notes.

AI should return structured form data. The existing application renders that data through its own components. Do not generate executable HTML, CSS, JavaScript, SQL, or database IDs.

Use stable temporary question references in the proposal, then let the application assign real IDs when saving. Later conditional logic must resolve temporary references to actual question IDs.

### 8.3 Application validation

Use an AI-compatible output schema, then apply the existing application rules on the server. A structurally valid AI response still needs semantic validation.

Validate field types, text lengths, question and option limits, required choices, numeric ranges, permitted design values, and reference consistency. Merge any design adjustments into the selected base design and validate the complete result against the existing design schema. Restore locked values deterministically.

Handle refusals, incomplete output, invalid proposals, and provider errors explicitly. Return useful feedback without overwriting the current draft. If repair retries are used, cap them to bound latency and cost.

### 8.4 Saving an accepted draft

Add a save path that revalidates the accepted proposal and writes the form, questions, options, and design in one database transaction. Reuse or extract shared creation logic from the existing form workflow.

Generation itself must not mutate the form. Saving must recheck permissions, preserve protected settings, and avoid duplicate forms on repeated submission. Before applying to an existing draft, check whether it has changed since the proposal was generated.

### 8.5 Usage and data handling

- Add configurable per-user generation limits, prompt/output bounds, and request timeouts.
- Record enough usage information to track generation counts, token usage where available, failures, and cost estimates.
- Enforce limits on the server, including concurrent requests.
- Send only context needed to generate the form. Do not include submitted responses.
- Preserve uploaded image assets in the application; ordinary question generation needs neither image payloads nor respondent data.
- Decide prompt retention explicitly and avoid logging raw prompts by default.
- Show a clear unavailable state if the AI provider has not been configured.

## 9. Delivery stages

| Stage                    | Scope                                                                                                                                         | Completion criteria                                                                                                             |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| 1: Working first release | Prompt-based question generation; built-in, saved, current, or blank design; editable preview; assumptions; save as a new draft; usage limits | A user can generate, edit, save, reopen, and submit a supported form using the chosen design                                    |
| 2: Refinement and design | Follow-up instructions; design-only and combined generation; branding locks; full draft undo; proposed-change review for existing drafts      | Users can refine content and styling while preserving protected branding and restoring previous draft state                     |
| 3: Advanced assistance   | Conditional question suggestions, expanded multilingual workflows, and reusable company branding                                              | Generated logic and translations work through the existing renderer and validation; company defaults can be reused across forms |

An optional language preference may be offered early, but a complete multilingual workflow, including all interface/state text and language-specific verification, belongs in the later stage.

## 10. Verification plan

Test meaningful user outcomes and boundaries:

- Generate representative onboarding, event, feedback, application, and contact forms; review relevance, wording, required flags, and field choices.
- Confirm selected designs are preserved exactly in questions-only mode.
- Reject unsupported types, invalid options, invalid validation ranges, and malformed design adjustments.
- Verify generation does not change stored forms before acceptance.
- Verify saved-design access and form editing permissions.
- Confirm a failed transaction leaves no partially created form.
- Confirm retries and repeated save clicks do not create unintended duplicates.
- Confirm failures, timeouts, cancellations, and stale results preserve manual edits.
- Confirm limits apply to concurrent requests and respondents' answers are excluded from requests.
- Verify saved drafts reopen correctly, render on desktop/mobile, accept valid submissions, and reject invalid submissions.
- For later stages, verify branding locks, undo, response-preserving copies, conditional references, and translated content.

Use mocked provider responses for repeatable integration tests, plus a small controlled set of live prompts to assess actual generation quality and latency.

## 11. Suggested review demonstration

Choose a saved company template → describe the required form → generate questions → review the summary and assumptions → edit a question → save a draft → reopen and preview the working form.

This is the recommended complete demonstration for the third project review. Follow-up chat and AI styling can be demonstrated separately once stage two is ready.

## 12. Decisions to finalize before implementation

- AI provider, model, credentials, and initial spending allowance.
- Initial question-count, prompt-length, and per-user generation limits.
- Which optional generation preferences appear in the first release.
- Prompt and generation-history retention policy.
- Whether the first release creates only new drafts; recommended for the initial implementation.

Implementation was authorized on 3 November 2026. The initial choices are OpenRouter/Nemotron with optional Gemini, server-held credentials, configurable quotas, and new-draft saving. This document retains the original full proposal and its sequencing rationale; `AI-WORKFLOW.md` records the current behavior and setup.
