# Local UI revamp

Branch: `codex/ui-ux-revamp`. These changes are local; no deployment or push is included.

The landing page, authentication screen, dashboard, form editor, settings, responses, analytics, explore page, and admin interface share a light product design. The two redesigned form themes use separate presentation components, while the original One Piece renderer is retained.

| Saved theme ID | Display name       | Design                                                           |
| -------------- | ------------------ | ---------------------------------------------------------------- |
| `wano`         | One Piece          | Original Wano form design                                        |
| `stark`        | Executive          | Navy, white, accessible controls, company-oriented layout        |
| `batman`       | Marwadi University | University logo, teal and gold accents, academic typography      |
| `custom`       | Custom Studio      | Editable templates or a blank canvas, with private saved designs |

Keeping the three original theme IDs preserves existing form settings. The initial UI refresh retained the backend. Custom Studio now adds validated design storage, account-owned saved presets, and optional starter questions. Authentication handlers and email verification code remain unchanged. The redesigned forms share the existing validation, visibility, navigation, submission, and redirect handlers.

## Run locally

From the repository root:

```powershell
pnpm --filter web dev
```

Open `http://localhost:3000`. The frontend uses the existing `NEXT_PUBLIC_API_URL` in `apps/web/.env.local`. If your configuration points to a local API, start it in another terminal with `pnpm --filter @repo/api dev`. Existing environment files remain ignored; run `pnpm --filter @repo/database db:migrate` before using Custom Studio. Migration `0008_serious_shaman.sql` adds a nullable form design column and a saved-design table without changing existing forms. It has already been applied to this machine’s local preview database.

Choose Executive or Marwadi University through the theme gallery when creating a form, or through an existing form's Settings. The editor's preview selector changes the preview only; save the actual theme from Settings, as before.

Frontend TypeScript checking and source comparisons were used for the implementation. Visual review and end-to-end submission testing are left to the project owner as requested.

## University asset

The unmodified university SVG is saved at `apps/web/public/brand/marwadi-university.svg` and was retrieved from the [Marwadi University Online website](https://marwadiuniversity.online/wp-content/themes/muonlineNew/assets/img/logo.svg). It is used as a theme asset; the UI does not claim the application is an official university portal.

## Custom Design Studio

Open a form and select **Design Studio**, or choose **Custom Design Studio** in the create-form dialog. The three default themes remain independent and unchanged.

- **Templates**: Minimal, Corporate, Academic, Event, Creative, and Feedback. **Start from scratch** uses a neutral canvas. Applying a template only changes the unsaved design preview.
- **Customize**: brand/logo/cover, backgrounds and overlays, all core colours, typography, layout, inputs/options/ratings, buttons, progress, success/password/closed screens, mobile spacing, and individual-question overrides.
- **My designs**: save reusable private designs, apply editable copies, and delete presets without altering forms that already use them. Question-specific overrides belong to the source form and are not copied into reusable presets.
- **Save design** persists the configuration and switches only that form to the Custom theme. Existing questions, responses, settings, and validation rules remain intact. Reset discards unsaved edits; undo/redo covers the most recent 40 changes.
- Preview desktop/mobile widths and all four form states. Preview controls never submit responses. Images can use HTTPS URLs or local raster uploads up to 300 KB each; uploaded assets are stored inside the design configuration.
- **Starter questions** are chosen separately during form creation: blank, contact/enquiry, event registration, customer feedback, team survey, and application. They never replace questions in an existing form.

A draft called **Custom Studio demo** is available in the existing UI Demo account for local review. Its direct route is `/dashboard/forms/4a3d3bea-d915-410d-90e8-78beb77c4384/design`.

Run the focused local integration checks with `pnpm test:design`. They create temporary accounts and forms, check design persistence and permissions through both the router and HTTP API, and remove their fixtures afterward. The runner refuses remote database targets. Frontend checks: `pnpm --filter web check-types`. Backend source checks: `pnpm --filter @repo/trpc exec tsc --noEmit --declaration false --declarationMap false --incremental false`.
