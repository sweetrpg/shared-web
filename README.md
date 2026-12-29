# Shared web

[![Unit tests](https://github.com/sweetrpg/shared-web/actions/workflows/python-ci.yml/badge.svg)](https://github.com/sweetrpg/shared-web/actions/workflows/python-ci.yml)
[![Coverage](https://github.com/sweetrpg/shared-web/blob/develop/coverage.svg)](https://github.com/sweetrpg/shared-web)
[![License](https://img.shields.io/github/license/sweetrpg/shared-web.svg)](https://img.shields.io/github/license/sweetrpg/shared-web.svg)
[![Issues](https://img.shields.io/github/issues/sweetrpg/shared-web.svg)](https://img.shields.io/github/issues/sweetrpg/shared-web.svg)
[![PRs](https://img.shields.io/github/issues-pr/sweetrpg/shared-web.svg)](https://img.shields.io/github/issues-pr/sweetrpg/shared-web.svg)
[![Dependabot](https://badgen.net/github/dependabot/sweetrpg/shared-web)](https://badgen.net/github/dependabot/sweetrpg/shared-web)
[![Deployment](https://argocd.dev.pilgrimagesoftware.com/api/badge?name=sweetrpg-shared-web&revision=true&showAppName=true&namespace=sweetrpg-system)](https://argocd.dev.pilgrimagesoftware.com/applications/sweetrpg-shared-web)

[![Python](https://img.shields.io/badge/Python-3776AB?style=for-the-badge&logo=python&logoColor=white)](https://img.shields.io/badge/Python-3776AB?style=for-the-badge&logo=python&logoColor=white)
[![Built with love](https://ForTheBadge.com/images/badges/built-with-love.svg)](https://ForTheBadge.com/images/badges/built-with-love.svg)

Flask service for cross-cutting concerns other `*-web` frontends would otherwise each maintain
their own copy of.

## Error pages

The 403 page also explains the refusal and offers "Sign out and switch account", a POST to
`/auth/logout` on the site root. It does no session lookup.

`GET /errors/<status_code>` renders a branded HTML page for a supported HTTP status code
(400, 401, 403, 404, 500, 502, 503, 504; anything else gets a generic fallback), with the
response's own status code set to match. Accepts two optional query parameters:

- `service` - the name of the frontend the visitor was trying to reach, shown on the page
- `request_id` - a correlation ID, shown on the page

Renders from static template content only - no database, cache, or `admin-api` call, so a
degraded dependency never breaks the error page itself.

Every other frontend reaches this via a Traefik `errors` Middleware in its own
`kubernetes/overlays/{dev,local}/middlewares.yaml`, not a direct link:

```yaml
apiVersion: traefik.io/v1alpha1
kind: Middleware
metadata:
  name: errors-shared-web
spec:
  errors:
    status: ["400", "401", "403", "404", "500", "502", "503", "504"]
    query: /errors/{status}?service=<your-service-name>
    service:
      name: web-v1
      namespace: sweetrpg-shared
      port: 8081
```

wired into the frontend's `Ingress` via the `traefik.ingress.kubernetes.io/router.middlewares`
annotation. `assets-web` is the reference implementation. See `openspec/changes/shared-error-pages`
in `sweetrpg/platform` for the full design.

**Note**: `spec.errors.service.port` must be a bare integer/string - the named-port object form
(`{name: http}`) that regular Service selectors accept elsewhere in Traefik's CRDs fails CRD
validation for this specific field.

## Maintenance-mode banner

`_check_maintenance` in `application/blueprints/__init__.py` renders `maintenance.html` when an
active maintenance-mode record exists for the `platform`/`service:shared` scopes (via
`admin-api`). This is `shared-web`'s own maintenance display, gating access to `shared-web`
itself - distinct from the generic error pages above.

## Feedback form widget

A shared "Report a problem / request a feature" widget, embeddable by any `*-web` frontend
regardless of its own templating stack (Flask, Rust+Askama, etc.) - see
`openspec/changes/add-anonymous-feedback-reporting` in `sweetrpg/platform`. The widget mounts
its own markup via plain JS (`static/js/feedback-widget.js` + `static/css/feedback-widget.css`),
so the host frontend only needs to include two tags:

```html
<link rel="stylesheet" href="https://shared.dev.sweetrpg.com/static/css/feedback-widget.css">
<script
  src="https://shared.dev.sweetrpg.com/static/js/feedback-widget.js"
  data-api-url="https://api.admin.dev.sweetrpg.com/api/0/feedback"
  defer
></script>
```

With nothing else, the widget injects a floating "Report a problem / request a feature" button
in the bottom-right corner that opens the form in a modal. Live preview: `GET
/widgets/feedback-preview` on this service (also the page these docs are verified against).

### Config (script tag `data-*` attributes)

| Attribute | Required | Description |
| --- | --- | --- |
| `data-api-url` | yes | Full URL of `admin-api`'s `POST /feedback` endpoint |
| `data-trigger-selector` | no | CSS selector for a host-provided trigger element; when set, the widget wires clicks on matching elements instead of injecting its own floating button |
| `data-trigger-label` | no | Label for the auto-injected trigger button (default: "Report a problem / request a feature") |
| `data-source` | no | Value sent as the submission's `source` field (default: `location.hostname + location.pathname`) |

A host can also open the dialog programmatically (e.g. from a nav menu item) via
`window.SweetRPGFeedbackWidget.open()`.

### Request contract

On submit, the widget `POST`s this JSON body to `data-api-url`:

```json
{
  "type": "bug",
  "title": "...",
  "body": "...",
  "reporter_email": "optional",
  "source": "catalog-web/volumes/123",
  "website": "",
  "rendered_at": "2026-10-06T22:00:00.000Z"
}
```

- `type` is `"bug"` or `"feature"`.
- `website` is a honeypot field - always empty for a real user; a non-empty value indicates a
  bot that filled every field.
- `rendered_at` is when the dialog was opened (ISO 8601) - the backend computes elapsed time
  against the request's arrival to reject submissions completed faster than a human plausibly
  could.
- `title` is capped at 200 characters, `body` at 5000, enforced client-side via `maxlength` and
  expected to be enforced again server-side (never trust client-side limits alone).

### States

- **Success**: shows a `banner-success` confirmation inside the dialog and clears the title,
  body, email, and honeypot fields for a fresh submission.
- **Error**: shows a `banner-error` message inside the dialog (validation, rate limit, or
  backend failure) and preserves whatever the user typed.

### Accessibility and theming

- Every control (type selector, title, body, email, submit, cancel) is reachable and operable
  via keyboard alone; `Tab`/`Shift+Tab` is trapped within the open dialog, `Escape` closes it,
  and focus returns to whatever triggered it on close.
- Colors come entirely from `main.css`'s `--color-*` custom properties and existing
  `.input`/`.btn`/`.banner-*` classes, so the widget inherits the host's light/dark theme and
  the same contrast guarantees as the rest of the design system rather than carrying its own
  palette.

## Hosted behavior scripts and JS tests

Per PADR-0045, `shared-web` hosts frontend behavior scripts as ES modules under
`src/static/js/catalog/` (frontends load them with
`<script type="module" src="{SHARED_URL}/static/js/catalog/<name>.js">`). Server values reach a
script as `data-*` attributes, never template syntax. Tests live in `tests/js/*.test.js`
(`node:test` + `jsdom`, Node pinned in `.node-version`); run them with `make test-js`.

Every script initializes through `safeInit(selector, init)` (`safe-init.js`): a throwing init is
logged and contained, and the root gets `data-script-state="ready"` or `"failed"`. Until a script
runs, its root has no `data-script-state`, so frontend CSS keeps controls that need the script
inert or hidden.

Chip remove buttons get their `title` and `aria-label` from `labels.js`: the root's
`data-label-remove-prefix` and the item's name joined by one space (`Remove` and `Remove ` both
give `Remove Ann`). Frontends render the same text on server-rendered chips' remove buttons.

Each script gets a section here, in this format:

- **Root**: selector the script initializes from.
- **Reads**: `data-*` attributes and element IDs, exactly what the test fixture uses.
- **Failure behavior**: what the user sees if the script does not load or its init throws.

### session-autosave.js

- **Root**: `[data-session-autosave]` (a `<form>`).
- **Reads**: root `data-session-fields-url` (required), `data-text-saved`, `data-text-failed`; controls marked `data-autosave-field` with a `name`; optional `[data-autosave-status]` element.
- **Writes**: root `data-save-state`: `saving` (a request is in flight), `saved` (the newest request returned 2xx), `failed` (the newest request returned non-2xx or errored). The attribute is absent until the first change. Only the newest request sets the final state; responses from earlier requests are ignored.
- **Failure behavior**: without the script nothing autosaves and the form still submits its values. A failed save sets `data-save-state="failed"` and shows `data-text-failed`.

### field-editor.js

- **Root**: `[data-field-editor]` (any element that contains the rows; keep it separate from the root of another script, since each script marks its root `data-script-state`).
- **Reads**: root `data-session-fields-url` (required). Rows `.field-row[data-field]` with `data-field-type="line"` or `"block"`, each holding `.field-display`, `.field-input` (hidden until editing), `.field-edit-trigger`, and `.field-accept-trigger` and `.field-cancel-trigger` (hidden until editing). Optional row attributes: `data-label` (text shown in bold before the value), `data-empty-text` and `data-empty-class` (shown, with the class added, when the value is empty).
- **Writes**: a commit copies the control's value into `.field-display`, hides the control, returns focus to the edit trigger, and POSTs `{<data-field>: value}` as JSON with credentials to `data-session-fields-url`. Root `data-save-state` is `saved` after a 2xx answer and `failed` after any other answer or a network error (the displayed value stays; the form still submits the control's value on Save). Cancel and Escape restore the value from page load, return focus to the edit trigger, and send nothing. A `line` row commits on Enter; it cancels when focus leaves the row, without taking focus back from where the user went (not when it moves to the row's own Accept or Cancel button, so Tab to Accept works); a `block` row commits only through its accept button.
- **Failure behavior**: without the script the controls stay hidden (frontend CSS) and the page shows the values without editing. If init throws, the root gets `data-script-state="failed"`.

### staged-cover-reclaim.js

- **Root**: `[data-reclaim-staged-cover]` (a `<form>` that discards an edit session).
- **Reads**: root `data-assets-url` and `data-staged-cover-path` (the staged file's path under it).
- **Writes**: on submit, sends `DELETE <assets-url>/<staged-cover-path>` with credentials and `keepalive`, without waiting. The submit is never blocked or delayed.
- **Failure behavior**: without the script, or if the request fails, the discard still completes and the staged file waits for the periodic reclaim job.

### entity-picker.js

- **Root**: `[data-entity-picker]`.
- **Reads**: root `data-session-url` and `data-field-key` (both required; the key is the JSON property that receives the full id list, such as `publisherIds`), `data-entity-type`, `data-can-create` (`true` shows the "Create new" row when nothing matches), `data-create-label`, `data-label-remove-prefix`; inside the root `[data-chip-list]` with `.chip[data-id][data-name]` chips (each with `.chip-label` and `.chip-remove`), `.chip-add-trigger`, `.tag-picker` (with `.picker-filter`, `.tag-picker-cancel`, `.picker-results`), a `<template data-chip-template>` holding one empty chip, and `script.picker-options` holding `[{"id","name"}]`.
- **Writes**: POSTs `{<data-field-key>: [ids]}` as JSON to `data-session-url` on every add, remove, or swap. Root `data-save-state`: `saved` or `failed` for the newest request, absent before the first change. Dispatches `show-entity-create` (`detail.entityType`) on `document` for "Create new" and selects the option announced by `entity-created` (`detail.entityType`, `id`, `name`).
- **Keyboard**: the filter input is a `combobox` over a `listbox` (`.picker-results`); each result and the "Create new" row is a `role=option` with an id. Arrow Down and Up move the active option (`aria-selected`, `aria-activedescendant`), Enter picks it or opens the create popup, Escape closes the picker and focus returns to the add trigger. Focus stays in the input, so Space types a space instead of selecting.
- **Failure behavior**: without the script the picker controls stay inert and the chips render read-only. A failed save sets `data-save-state="failed"`; the chips stay as chosen.

### properties-editor.js

- **Root**: `[data-properties-editor]`.
- **Reads**: root `data-session-url` (required), `data-vocabulary-url`, `data-text-separator` (between a property label and its value in a chip), `data-label-remove-prefix`, `data-err-add-name`. Inside the root: `[data-chip-list]` with `.chip[data-name][data-value][data-kind]` chips (each with a `.chip-remove`); `<template data-chip-template>` holding one empty chip (with `.chip-label` and `.chip-remove`); hooks `data-property="name-select|value-input|add|name-options"` (required; `name-options` is an `application/json` script holding `["property-key"]`, and the first `<option value="">` of `name-select` is kept as the placeholder); optional hooks `new-name`, `add-name`, `add-name-error` enable adding a property name.
- **Writes**: POSTs `{"properties": [{"name","value","kind"}]}` as JSON to `data-session-url` on every add and remove, and `{"value": key}` (lowercase, dash-separated) to `data-vocabulary-url` for a new name. A name may repeat with a different value; an identical name and value pair is ignored. Root `data-save-state`: `saved` or `failed` for the newest request, absent before the first change.
- **Failure behavior**: without the script the add row stays inert and the chips render read-only. A failed save sets `data-save-state="failed"`; the chips stay as entered.

### credits-dialog.js

- **Root**: `[data-credits-dialog]`.
- **Reads**: root `data-session-url` (required), `data-vocabulary-url`, `data-can-create`, `data-create-label`, `data-label-add-many` (with `{n}`), `data-label-update`, `data-label-remove-prefix`, `data-err-save`, `data-err-duplicate` (shown when an edit would repeat another chip's person and role; falls back to `data-err-save`), `data-err-add-type`, `data-text-separator` (between person name and role in a chip label). Inside the root: `[data-chip-list]` with `.chip[data-person-id][data-person-name][data-contribution-type]` chips (each with `.chip-label` and `.chip-remove`); `<template data-credit-chip-template>` and `<template data-pending-chip-template>`, each holding one empty chip; and hooks `data-credits="open|dialog|cancel|type-select|person-filter|person-results|confirm|pending|save-error|person-options|type-options"` (all required; the two options are `application/json` scripts, people as `[{"id","name"}]`, types as `["name"]`). Optional hooks `new-type`, `add-type`, `add-type-error` enable adding a contribution type; the first `<option value="">` of `type-select` is kept as the placeholder.
- **Writes**: POSTs `{"credits": [{"personId","contributionType"}]}` as JSON to `data-session-url` on confirm and on chip removal, and `{"value": type}` to `data-vocabulary-url` for a new type. A rejected save rolls the chips back and shows `save-error`. Chip changes (confirm, edit, remove) run one at a time, so a rollback only ever undoes its own change. Enter in the person filter picks the single match, and Enter in the new-type input adds the type; neither confirms the dialog. Enter elsewhere in the dialog confirms. Root `data-save-state`: `saved` or `failed` for the newest credits request. Dispatches `show-entity-create` with `detail.entityType` `person` and selects the person announced by `entity-created`.
- **Failure behavior**: without the script the dialog stays hidden and its open button inert; chips render read-only. A failed save sets `data-save-state="failed"`.

### tags-picker.js

- **Root**: `[data-tags-picker]`.
- **Reads**: root `data-session-fields-url` (required), `data-vocabulary-url`, `data-can-add-tag` (`true` also posts a new tag to the vocabulary), `data-label-add-prefix` and `data-label-add-suffix` (the "Add" row text around the typed query), `data-label-remove-prefix`; inside the root `[data-chip-list]` with `.chip[data-name]` chips (each with `.chip-label` and `.chip-remove`), `.chip-add-trigger`, `.tag-picker` (with `.picker-filter`, `.tag-picker-cancel`, `.picker-results`), a `<template data-chip-template>` holding one empty chip, optional `[data-tags-input]`, and `script.picker-options` holding `["name", ...]`.
- **Writes**: POSTs `{"tags": [names]}` as JSON to `data-session-fields-url` on every change, and `{"value": name}` to `data-vocabulary-url` for a tag the vocabulary did not know (best effort). Mirrors the names, comma-joined, into `[data-tags-input]`. Root `data-save-state`: `saved` or `failed` for the newest request, absent before the first change.
- **Failure behavior**: without the script the picker controls stay inert and the chips render read-only; the hidden input keeps its server-rendered value. A failed save sets `data-save-state="failed"`; the chips stay as chosen.

### submit-guard.js

- **Root**: `[data-submit-guard]` (a `<form>`).
- **Reads**: nothing beyond the root.
- **Writes**: root `data-submitting`, set on the first submit and cleared on the next tick if another listener cancelled that submit, or when the page is restored from the back/forward cache. Enter in a text-like `<input>` (`text`, `search`, `email`, `url`, `tel`, `password`, `number`, and the date and time types) is cancelled; a `<textarea>`, checkbox, radio, file input, and buttons are unaffected. A second submit while `data-submitting` is set is cancelled. The browser validates `required` and similar constraints before it fires `submit`, so a refused attempt never sets the mark.
- **Failure behavior**: without the script Enter in an input can submit the form and a double click can send two requests. Frontends that need either guarantee also keep the server side idempotent or tolerant.

### cover-upload.js

- **Root**: `[data-cover-upload]`, a wrapper holding the cover image, its controls, and the error line.
- **Reads**: root `data-assets-url`, `data-user-sub` (the owner, already sanitized), `data-session-url` (required), `data-staged-id` (the staged cover already in the session, or empty), `data-live-cover-path` (restored when the staged cover is removed) and `data-placeholder-url` (shown instead when there is no live cover), `data-discard-form-id` (a form whose submit deletes a staged cover), `data-max-bytes` (default 5 MB), and `data-err-type|size|upload|auth|limit|unavailable|network|record|remove`. Hooks `data-cover="image|input|remove|error"` are all required (`input` is a file input).
- **Writes**: uploads the file to `<assets-url>/asset/cover-staged/<owner>-<n>` (a new name every time) with credentials, then POSTs `{"assetId": "<owner>-<n>"}` as JSON to `data-session-url`; removing posts `{"assetId": ""}`. Deletes the previous staged file on replacement and removal. A file whose session request failed is left in place, since the session may already hold its name; reclaim removes it if it is unused. Upload, replace and remove run one at a time. A network error on the upload request itself makes a best-effort delete of the staged name, since the file may have been stored. Root `data-save-state`: `saved` or `failed`. A status error shows the text plus `(HTTP <status>)`: 401 and 403 `auth`, 409 `limit` (pending upload limit), 502, 503, 504 `unavailable`, else `upload`.
- **Progress** (optional): hooks `data-cover="status"` (an aria-live region) and `data-cover="progress"` (a `<progress>`), and root `data-text-uploading`, `data-text-saving` and `data-text-uploaded`. From the moment a valid file is chosen until the cover is saved, the root has `data-upload-state="uploading"`, the status shows the uploading text and, once the whole body is sent, the saving text (it is written only when it changes, so a screen reader announces each phase once), the progress bar follows the upload (indeterminate until the browser reports a length; it carries `aria-busy` and an accessible name from `data-text-uploading`, and `aria-busy` is deliberately not on the root, which holds the live region), and the choose and remove controls are disabled; the control that had keyboard focus gets it back when they are re-enabled, and a choice made during an upload is ignored. A stalled upload ends after 120 s (`data-upload-timeout`, in seconds) through the network-error path. The error line (`data-cover="error"`) should be `role="alert"`. When it ends the status shows the uploaded text after a success and is cleared after a failure (the error line explains it), and the controls come back. The page script uploads with `XMLHttpRequest` to get progress; without the hooks the controls still lock.
- **Preview**: the chosen file shows in `data-cover="image"` at once from an object URL (`URL.createObjectURL`), and stays on screen after a successful upload instead of being downloaded again; a failed upload puts the earlier image back, and the object URL is freed when it is replaced, when the cover is removed, or on failure. A browser without object URLs falls back to loading the staged file from the server. A page with a Content-Security-Policy needs `blob:` in `img-src` (dev sets none today).
- **Downscaling**: before uploading, a photo over 300 KB is shrunk in the browser (`image-prepare.js`): longest side brought down to 1600 px (never enlarged), re-encoded as WebP at 85% and decoded with its EXIF orientation applied. Where the browser's encoder does not write WebP, a JPEG source becomes JPEG on white and a PNG or WebP source stays PNG (never flattened, so transparency survives). The original is uploaded whenever the copy cannot be made or is not smaller: no `createImageBitmap`, no canvas, an undecodable file, an encoder that returns nothing or does not answer within 10 s, a moving picture (GIF, animated WebP, APNG, found by content, not by type), or a JPEG in a browser that ignores the EXIF orientation option. `data-max-side`, `data-downscale-min-bytes` and `data-downscale="off"` on the root tune it; a value that is not a positive number is ignored (so are `data-max-bytes` and `data-max-samples`). The size limit (`data-max-bytes`, default 5 MB) applies to the file actually uploaded, so a large original can pass once its copy fits; the type is still checked on the original.
- **Failure behavior**: without the script the upload and remove controls do nothing; the page still submits without a cover. A failed upload or save shows its error and keeps the other values.

### samples-upload.js

- **Root**: `[data-samples-upload]`.
- **Reads**: root `data-assets-url`, `data-user-sub`, `data-session-url` (required), `data-max-samples` (default 5), `data-max-bytes` (default 5 MB), `data-text-alt` (a chip's image alt and the name in its remove label), `data-label-remove-prefix`, and `data-err-cap` (with `{n}`), `data-err-type|size|upload|auth|limit|unavailable|network|save`. Hooks `data-samples="input|list|error|trigger"` are required (`input` is a file input, `list` holds the chips, `trigger` is the visible upload label, which gets `aria-disabled` at the cap); `<template data-sample-chip-template>` holds one empty chip with `img.chip-thumbnail` and `.chip-remove`.
- **Writes**: uploads each file to `<assets-url>/asset/sample-staged/<owner>-<n>` with credentials, then POSTs `{"sampleAssetIds": [...]}` (the full list) as JSON to `data-session-url`. A chip stays only if the session accepted the list; otherwise it is removed and its file deleted. Chip changes run one at a time, so a refused save rolls back against the list the previous change left, and the cap counts uploads still in flight. A network error during an upload makes a best-effort delete of the staged name, since the file may have been stored. Removing a chip posts the shorter list, then deletes its file; a refused removal restores the chip. Root `data-save-state`: `saved` or `failed`. Status errors map as for `cover-upload.js`.
- **Progress** (optional): hooks `data-samples="status"` and `data-samples="progress"`, and root `data-text-uploading`, `data-text-saving` and `data-text-uploaded`, behave as for `cover-upload.js`; the choose control and every chip's remove button are disabled while an upload runs, and with several uploads the bar shows their average.
- **Preview**: a new chip's thumbnail comes from the chosen file's object URL, freed when the chip is removed or its upload or save fails; without object URL support it loads from the server. Same `blob:` `img-src` note as `cover-upload.js`.
- **Downscaling**: as for `cover-upload.js` (same attributes), applied to each sample before it uploads.
- **Failure behavior**: without the script the controls do nothing; the page still submits without samples.

### title-duplicates.js

- **Root**: `[data-title-duplicates]`, wrapping the title input (`[data-title-input]`) and a notice element (`[data-title-notice]`, give it `role="status"` and `hidden`).
- **Reads**: root `data-url` (required; the page's own same-origin endpoint), `data-text-prefix` (the notice's lead-in), optional `data-systems-selector` (a CSS selector whose `[data-id]` descendants are the selected system ids, sent as repeated `system` parameters). The endpoint answers `{"matches": [{"title", "url"}]}`; matching and the same-system rule stay on the server.
- **Writes**: GETs `<data-url>?title=<trimmed title>&system=<id>...` with credentials 400 ms after typing stops (and once on load when the field already has a title). Shows the prefix and up to five links in the notice, as text. Never blocks the form.
- **Failure behavior**: without the script no notice appears. A network error, non-2xx reply or malformed reply hides the notice. A newer question replaces an older one.

### entity-create-popup.js

- **Root**: `[data-entity-create-popup]` (the overlay; hidden until opened).
- **Reads**: root `data-entity-type` and `data-create-url` (both required), `data-text-create`, `data-text-anyway`, `data-text-prefix`, `data-text-name-required`, `data-text-failed`, `data-pending-marker`. Hooks `data-popup="name|error|submit|cancel|duplicates"` (all required) and any number of inputs marked `data-popup-field="<key>"`. Name matching reads the `script.picker-options` lists under `[data-entity-type="<type>"]` elsewhere on the page (see `entity-duplicates.js`).
- **Writes**: opens on `show-entity-create` (`detail.entityType` equal to the root's) on `document`. POSTs `{entityType, fields: {name, <field keys>}}` as JSON with credentials to `data-create-url`; on success dispatches `entity-created` (`detail.id`, `name`, `entityType`) and closes. A name matching a listed record shows `data-text-prefix` plus the matches once; the next click creates anyway. Escape, Cancel and a click on the overlay close and reset it.
- **Keyboard and focus**: opening moves focus to the name field, Tab and Shift+Tab wrap inside the dialog, Escape closes it, and closing (cancel, Escape, backdrop, or a created record) returns focus to the control that had it when the dialog opened. A created record closes the dialog before `entity-created` is dispatched.
- **Failure behavior**: without the script the overlay stays hidden and "Create new" does nothing. If `entity-duplicates.js` does not load, creation proceeds without the warning. A refused or failed create shows the server message or `data-text-failed`.

### confirm-dialog.js

- **Root**: `[data-confirm-host]`, any container; the script watches clicks inside it, so controls added later are covered.
- **Reads**: on a control, `data-confirm-dialog="<id>"` naming a `<dialog>` anywhere on the page; inside that dialog, a `[data-confirm-accept]` button and a `[data-confirm-cancel]` button (the dialog text and button labels come from the page, so they are localized there).
- **Writes**: a click on the control is cancelled and the dialog opens as a modal, with focus on `[data-confirm-cancel]` (the safe choice is never the default action). Accepting closes it and repeats the click, which then goes through (a submit button submits its form; a JS-handled button runs its handler). Cancelling or pressing Escape closes it and returns focus to the control. The control asks again the next time.
- **Failure behavior**: without the script, or in a browser without `<dialog>`, the control acts at once, with no confirmation. Frontends that cannot accept that also confirm on the server.

Release order (PADR-0045): release the script here first and confirm its URL answers 200, then
switch the frontend. A contract change stays compatible with the previous markup for one release.

## Documentation

Documentation for this package can be found [here](https://sweetrpg.github.io/shared-web).
