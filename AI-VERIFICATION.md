# AI workflow verification

Verified locally on 4 November 2026, on the `codex/ui-ux-revamp` branch.

## Implemented workflow

| Requirement                                                                         | Evidence                                                                                                                                                 |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Generate from blank, built-in templates, current design, or a saved company design  | Studio starting-point selector; browser template and branding tests; existing saved-design integration tests                                             |
| Questions-only, design-only, and combined generation                                | Provider schema/service tests; live combined generation and questions-only refinement; design-only preservation regression                               |
| Manual editing of questions, options, validation, order, conditions, and design     | Real browser edit/apply/save test; schema and submission validation regressions                                                                          |
| Preview before saving, clarification, assumptions, unsupported-request notes        | Browser preview and clarification tests; shared validated proposal schema                                                                                |
| Follow-up prompts, undo/redo, cancellation, preservation of concurrent manual edits | Browser interaction and delayed-generation/save tests                                                                                                    |
| Branding locks and protected image assets                                           | Provider tests verify deterministic locks and exclusion of image payloads                                                                                |
| Conditional questions and multilingual respondent copy                              | Schema/reference tests; public multi-step browser test; translated-copy compatibility and validation tests                                               |
| Reusable company designs                                                            | Existing My designs persistence, privacy, and independent-copy tests                                                                                     |
| Authenticated generation, durable quota, idempotent transactional saves             | Real HTTP and PostgreSQL integration tests, including concurrent requests, viewer/editor access, source/response preservation, and remapped question IDs |
| Live generated form can receive submissions                                         | Two real OpenRouter requests followed by save, publish, and actual HTTP submission to temporary local fixtures                                           |

The original three themes remain selectable. Custom Studio and AI save separate drafts and preserve source responses. Publishing remains an explicit action in the normal form settings workflow.

## Checks

- `pnpm build`: frontend and API production build tasks passed.
- `pnpm --filter @repo/trpc exec tsc --noEmit --incremental false`: passed.
- `pnpm test:ai`: 16 provider/schema tests passed, including design recipe/palette expansion, locked branding, asset preservation, readable normal/hover buttons, invalid field/design repair, and the two-call repair limit.
- `pnpm test:audit`: 14 validation, localization, OAuth state, session-cache, and CSV tests passed.
- `pnpm test:ai:integration`: 2 local database/HTTP integration tests passed.
- `pnpm test:design`: 7 existing Studio integration and compatibility tests passed.
- `pnpm test:browser`: 19 browser tests passed against the updated production frontend (18 AI/workspace/appearance tests and one respondent-flow test). Coverage includes dark dashboard dropdown contrast with mouse and keyboard focus, Publish/Unpublish states, saved AI designs, failed-save retry, readable desktop sizing and expansion, template selection, snapshot restoration, proposal undo/redo, manual edits followed by Ctrl+Enter refinement, mobile layouts, theme persistence, clarification, stale results, and form saving. AI and persistence API calls were mocked in the browser suite; the separate seven design integration checks passed against local PostgreSQL.
- `pnpm --filter web build`: passed after the dark dropdown foreground correction, including TypeScript checks. The updated dropdown screenshot was inspected; rendered option contrast was checked against 4.5:1 in normal, hover, and keyboard-focus states. Expanded desktop previews and mobile dark-mode save dialogs were also inspected previously.
- `pnpm test:ai:live`: passed using exactly two requests to `nvidia/nemotron-3.5-super-vl:free`. It generated a five-question fictional onboarding form, saved it, refined questions while preserving the design, saved the accepted result, published the temporary form, and accepted a real submission. Its temporary account and forms were deleted.
- Database migrations applied through the current migration set. Database mutation tasks now bypass Turbo caching.
- The configured OpenRouter key was absent from all 57 checked client JavaScript/JSON/map assets. Root `.env` remains ignored by Git.

## Website corrections

- AI Studio includes an in-place visual gallery for six templates and saved designs. Templates preserve questions and can be undone while reviewing a proposal. Restoring the Studio snapshot restores its complete design.
- Reusable design saving is accessible from the AI preview, Templates tab, and Design panel through one named-save dialog. Each save creates a private copy without questions or question-specific styles. Errors preserve the entered name and working draft.
- Desktop previews use readable 100% sizing by default in both studios, with fit-to-panel and full-desktop options. AI preview expansion gives the canvas the workspace width; returning to editing restores the controls. Preview controls do not modify the form design.
- Guided AI generation offers six design recipes and five coordinated palettes, followed by specific model overrides and targeted colour readability checks. Explicit prompt requirements take priority over the approximate question-count setting.
- Website appearance supports Light, Dark, and System with a browser-persisted choice. Workspace, home, sign-in, and explore surfaces use scoped appearance tokens; public forms retain their authored theme. The marketing example form remains a light design within the dark website.
- Portaled dark menus set their own foreground so linked actions inherit readable text. Publish/restore and Unpublish accents use accessible dark-mode colours, and form action triggers have accessible names.

- Question-specific constraints are included in the provider schema, preventing choices on text and boolean fields. Invalid generated proposals receive one bounded repair; provider failures and validation failures have separate error messages.

- Hidden required questions and hidden descendants no longer block submission through stale answers.
- Required multi-select and checkbox errors update correctly; unchecked required checkboxes are rejected by the server.
- Multi-step navigation preserves the active question when branches change and returns to the first invalid question on submission.
- Next-step clicks prevent their default action before the button can become Submit, so the final step does not show errors prematurely.
- Rating ranges, email lengths, finite numbers, and real calendar dates are checked consistently on the client and server.
- Duplicate and foreign answer IDs are rejected.
- Clearing descriptions, success messages, and redirects persists the empty values; choice values remain unique.
- Password hashes are excluded from authenticated form output, using a password-presence flag instead.
- Google OAuth state is checked, unverified Google emails are not linked, and email verification avoids duplicate Strict Mode requests.
- Account changes clear cached private data and cancel in-flight queries; query clients are scoped to their provider instance.
- CSV export neutralizes spreadsheet formulas, and admin trends report the intended recent period.
- Local previews omit the unavailable Vercel analytics script. Windows package junction casing was repaired without changing package contents.

## Limits

This is evidence for the covered workflows, not a claim that every possible defect has been eliminated. Live Google OAuth and a live Gemini account were not exercised. Model quality and free-provider availability can vary. The automated live smoke uses fictional content and intentionally excludes file uploads and conditional logic; conditional behavior has separate schema, submission, and browser coverage.

Setup and repeatable commands are in `AI-WORKFLOW.md`. The live test is intentionally separate from ordinary test runs so it does not spend provider requests automatically.
