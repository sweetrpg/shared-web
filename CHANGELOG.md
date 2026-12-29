## [0.36.3] - 2026-12-29

### 🐛 Bug Fixes

- *(a11y)* Muted text and dark accent tag reach 4.5:1
- *(a11y)* Lighten the default dark accent for the accent tag
- *(a11y)* Raise remaining muted text to 4.5:1

### 📚 Documentation

- Add signing, AI disclosure, review and credit rules for contributors
- State the signed commit requirement at the top of CONTRIBUTING
- Replace the shared policy text with a link to the org policy
- Drop the private link from the PR template

### 🧪 Testing

- Collect only the tests folder

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.36.2
- Run PR checks on every pull request
## [0.36.2] - 2026-12-28

### 🐛 Bug Fixes

- *(a11y)* Add a section-heading class that keeps the h3 size on h2

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.36.1
## [0.36.1] - 2026-12-27

### 🐛 Bug Fixes

- *(catalog)* Release the submit guard when another listener cancels the submit

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.36.0
## [0.36.0] - 2026-12-27

### 🚀 Features

- *(catalog)* Host the staged-cover reclaim script
- *(catalog)* Host the entity-create popup script
- *(catalog)* Host the inline field editor and an Enter-only submit guard

### 🐛 Bug Fixes

- *(a11y)* Footer text contrast and underlined footer links
- *(a11y)* Style page-header h1 like h2
- *(catalog)* Harden the field editor; drop the enter-only guard mode
- *(catalog)* Leave focus alone when a field edit cancels on blur
- *(a11y)* Size section headings the same as h2 or h3

### 🧪 Testing

- *(catalog)* Cover the popup's failed import, in-flight guard and network error
- *(catalog)* Expect the notes label after a commit

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.35.0
## [0.35.0] - 2026-12-26

### 🚀 Features

- *(js)* Add the entity-duplicates module for the Create new popup

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.34.0
## [0.34.0] - 2026-12-26

### 🚀 Features

- *(css)* Host the file-input focus and new-volume placement rules in edit.css

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.33.0
## [0.33.0] - 2026-12-23

### 🚀 Features

- *(css)* Add a destructive .btn-danger button style

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.32.0
## [0.32.0] - 2026-12-22

### 🚀 Features

- *(catalog)* Show upload progress for cover and sample uploads
- *(catalog)* Preview a chosen cover or sample from the file itself
- *(catalog)* Downscale large photos in the browser before upload

### 🐛 Bug Fixes

- *(catalog)* Make upload progress accessible and robust
- *(catalog)* Honor data-upload-timeout on samples upload
- *(catalog)* Drop a revoked preview when a removed cover has nothing to show instead
- *(catalog)* Keep transparency, animation and orientation when downscaling

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.31.0
## [0.31.0] - 2026-12-18

### 🚀 Features

- *(catalog)* Add a nav badge style for the review queue count

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.30.0
## [0.30.0] - 2026-12-17

### 🚀 Features

- *(catalog)* Add confirm-dialog script

### 🐛 Bug Fixes

- *(catalog)* Stack .detail-layout on narrow screens
- *(catalog)* Serialize upload changes and clean up after a network error
- *(catalog)* Credits dialog Enter, duplicate edit, and overlapping saves
- *(catalog)* Recheck the edited chip, and keep a cover file the session may hold
- *(admin)* Leave an unlabelled series out of the user-history chart
- *(catalog)* Act on a confirmation directly, not only on the close event

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.29.1
## [0.29.1] - 2026-12-14

### 🐛 Bug Fixes

- *(catalog)* Style the new-volume page and space the Add volume button

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.29.0
## [0.29.0] - 2026-12-13

### 🚀 Features

- *(catalog)* Add submit-guard script
- *(catalog)* Add cover-upload and samples-upload scripts
- *(catalog)* Show a placeholder when a removed cover has no live one

### 🐛 Bug Fixes

- *(catalog)* Limit the submit guard's Enter cancel to text-like inputs

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.28.0
## [0.28.0] - 2026-12-13

### 🚀 Features

- *(catalog)* Add entity-picker script for system, publisher, studio and license links
- *(catalog)* Add properties-editor script
- *(catalog)* Add tags-picker script
- *(catalog)* Add credits-dialog script

### 🐛 Bug Fixes

- *(catalog)* Close entity picker when its chip is removed, label remove button
- *(catalog)* Label the tags picker's remove button
- *(catalog)* Match typed tags to known spelling case-insensitively

### 🚜 Refactor

- *(catalog)* Share one remove-button label across the hosted scripts

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.27.0
- Drop the pull_request trigger from tag-release

### 💼 Other

- Develop into feat/tags-picker-script
- Develop into feat/properties-script
- Develop into feat/credits-dialog-script
- Develop into feat/properties-script
## [0.27.0] - 2026-12-13

### 🚀 Features

- *(catalog)* Add session-autosave script

### 🐛 Bug Fixes

- *(catalog)* Ignore stale autosave responses and unnamed controls

### 🎨 Styling

- *(catalog)* Wrap session-autosave header comment at 100 columns

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.26.0
- Grant id-token to release and deploy workflow callers
- Call the shared lockfile update workflow
## [0.26.0] - 2026-12-11

### 🚀 Features

- *(js)* Add node:test + jsdom harness and safeInit fail-soft helper

### 🐛 Bug Fixes

- *(cache)* Use the RedisCache backend name
- *(ci)* Look up the lockfile update branch without a 404 body

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.25.0
- Open lockfile updates as pull requests
- Update dependencies (uv lock --upgrade)
- Merge develop into feature/js-test-harness
## [0.25.0] - 2026-12-01

### 🚀 Features

- *(errors)* Explain the 403 page and offer sign out

### 🐛 Bug Fixes

- *(deps)* Require sweetrpg-web-core 0.2.2

### 📚 Documentation

- Add FontAwesome Free 5.12.0 license beside the SVG icons
- Add the feature work checkpoint pointer

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.24.3
- *(release)* Merge master into develop after v0.24.4
- Remove outdated comments
## [0.24.4] - 2026-12-01

### 🐛 Bug Fixes

- Remove debug output and unused request handling
## [0.24.3] - 2026-11-23

### 🐛 Bug Fixes

- *(css)* Stack .dialog-backdrop above page content

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.24.2
## [0.24.2] - 2026-11-06

### 🐛 Bug Fixes

- *(css)* Scope the dark icon-mask color to the danger button

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.24.1
## [0.24.1] - 2026-11-06

### 🐛 Bug Fixes

- *(css)* Make icon-mask readable in the light theme and theme-aware for neutral icons

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.24.0
## [0.24.0] - 2026-11-04

### 🚀 Features

- *(css)* Add styled select, removable tag and native dialog

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.23.0
## [0.23.0] - 2026-11-04

### 🚀 Features

- *(footer)* Add standard footer to the error pages and page.css

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.22.0
## [0.22.0] - 2026-11-03

### 🚀 Features

- *(footer)* Add standard three-line footer style

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.21.1
## [0.21.1] - 2026-10-18

### 🐛 Bug Fixes

- *(health)* Keep probes independent of the session store

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.21.0

### 💼 Other

- *(deps)* Bump urllib3 from 2.7.0 to 2.8.0
- *(deps)* Bump pyjwt from 2.13.0 to 2.15.0
- *(deps)* Bump werkzeug from 3.1.8 to 3.1.9
## [0.21.0] - 2026-10-09

### 🚀 Features

- *(css)* Add banner-error and banner-success severity classes
- *(errors)* Add home link to branded error pages

### 🐛 Bug Fixes

- *(feedback-widget)* Fix dialog close and submit/cancel button states

### 🧪 Testing

- *(feedback-widget)* Cover preview route content-type

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.20.0
- Retrigger CI (dropped webhook on previous push)
- *(release)* Merge master into develop after v0.20.1
## [0.20.1] - 2026-10-07

### 🐛 Bug Fixes

- *(feedback-widget)* Fix dialog close and submit/cancel button states
## [0.20.0] - 2026-10-07

### 🚀 Features

- *(feedback)* Add embeddable feedback-form widget

### 🐛 Bug Fixes

- *(feedback)* Rename timing field to rendered_at to match admin-api contract

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.19.1
## [0.19.1] - 2026-09-09

### 🐛 Bug Fixes

- *(web)* Add placeholder landing page at /
- *(kubernetes)* Label shared-web error pages as shared-web

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.19.0
## [0.19.0] - 2026-09-08

### 🚀 Features

- *(admin)* Make metric cards linkable, drop the sub-line style
- *(admin)* Vendor Chart.js + metrics chart container styles
- *(admin)* Add metrics-chart.js init script

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.18.0
## [0.18.0] - 2026-09-08

### 🚀 Features

- *(admin)* Add metrics dashboard card-grid styles

### 🐛 Bug Fixes

- Refresh interval

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.17.1
## [0.17.1] - 2026-09-04

### 🐛 Bug Fixes

- *(design)* Round button corners via --radius-control token
- *(css)* Add tag-success green variant

### 📚 Documentation

- *(css)* Tighten .tooltip comment to match design-system convention (#273)

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.17.0
## [0.17.0] - 2026-09-01

### 🚀 Features

- *(css)* Rich hover/focus tooltip component

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.16.2
## [0.16.2] - 2026-08-29

### 🐛 Bug Fixes

- *(avatar-menu)* Hide fallback initial by default when a gravatar image is present
- *(dialog)* Honor the hidden attribute on .dialog-backdrop

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.16.1
- Update to standard labels
## [0.16.1] - 2026-08-28

### 🐛 Bug Fixes

- *(styles)* Add table-empty modifier to center empty-state rows in data tables

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.16.0
## [0.16.0] - 2026-08-26

### 🚀 Features

- Add favicon icons for game-room and game-systems
- *(css)* Flow volume credits into multiple columns

### 🐛 Bug Fixes

- *(catalog)* Inherit font-family on volume detail tab buttons
- Name for cache instance
- *(i18n)* Ship translations/ inside src/ so the Docker image includes it
- *(catalog)* Match volume detail tab font to section headers

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.15.0
- Update Trove classifier dev status
- Add annotations for flagd
## [0.15.0] - 2026-08-24

### 🚀 Features

- *(css)* Add volume tab strip and panel styles for catalog detail page

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.14.1
## [0.14.1] - 2026-08-24

### 🐛 Bug Fixes

- *(ci)* Use uv install/test commands in the release workflow
- *(ci)* Scope release test command to the tests directory
- *(deps)* Restore uwsgi runtime dependency lost in the uv migration

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.14.0
## [0.14.0] - 2026-08-24

### 🚀 Features

- *(css)* Add .form-hint helper style (sweetrpg/admin-web#22)
- *(i18n)* Extract user-facing strings into Flask-Babel catalogs
- *(maintenance)* Redirect to shared maintenance page instead of rendering 503 in-place

### 🐛 Bug Fixes

- *(ci)* Generate coverage data for the report steps
- *(css)* Horizontal layout for volume detail association blocks

### 💼 Other

- *(deps)* Migrate to uv for dependency management and task running
- Resolve conflicts with develop (i18n); port flask-babel dep to pyproject

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.13.2
- Clean up a bunch of old static files
## [0.13.2] - 2026-08-21

### 🐛 Bug Fixes

- Move CSS from catalog into here
- *(ci)* Potential fix for code scanning alert no. 1: Workflow does not contain permissions

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.13.1
## [0.13.1] - 2026-08-21

### 🐛 Bug Fixes

- *(css)* Recolor destructive icon-btn icons with the danger palette, brighten background

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.13.0
## [0.13.0] - 2026-08-21

### 🚀 Features

- *(static)* Add cover placeholder images for catalog-web
- *(css)* Add pagination footer styles for browse pages

### 🐛 Bug Fixes

- *(tests)* Update error-page tests for the 3-tuple STATUS_COPY

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.12.0
## [0.12.0] - 2026-08-21

### 🚀 Features

- *(assets)* Add sweetrpg error SVG images
- *(errors)* Add themed error icons to error pages
- *(css)* Add .icon-btn-danger for destructive icon-button actions

### 🐛 Bug Fixes

- *(tests)* Match STATUS_COPY's 3-tuple shape and the actual error-page icon asset

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.11.0
- *(static)* Remove build-info.json file
## [0.11.0] - 2026-08-21

### 🚀 Features

- *(catalog)* Use capsule button shape app-wide, not just volume edit

### 🐛 Bug Fixes

- *(css)* Add missing .page-header-toolbar layout rule
- *(catalog)* Use a round rect for buttons, not a full capsule
- *(catalog)* Remove the top nav's divider line
- *(tracing)* Use bare "shared-web" for the OTel service.name

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.10.0
## [0.10.0] - 2026-08-20

### 🚀 Features

- *(catalog)* Color page titles with catalog's accent

### 🐛 Bug Fixes

- *(css)* Center icon-btn contents horizontally, not just vertically
- *(kubernetes)* Fix cpu resource limit quantity that never matched ArgoCD's applied manifest
- *(css)* Center icon-btn contents, add page-header-toolbar layout

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.9.0
## [0.9.0] - 2026-08-19

### 🚀 Features

- Add shared app-switcher grid JS/CSS

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.8.1
## [0.8.1] - 2026-08-19

### 🐛 Bug Fixes

- *(css)* Use secondary text opacity for volume detail description

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.8.0
## [0.8.0] - 2026-08-19

### 🚀 Features

- *(icons)* Add history icon, matching edit.svg's style

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.7.0
## [0.7.0] - 2026-08-19

### 🚀 Features

- *(errors)* Add branded copy for 409 Conflict and 413 Payload Too Large

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.6.3
## [0.6.3] - 2026-08-18

### 🐛 Bug Fixes

- *(deps)* Add opentelemetry packages to deploy requirements

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.6.0
- *(release)* Merge master into develop after v0.6.1
- *(release)* Merge master into develop after v0.6.2
## [0.6.2] - 2026-08-18

### 🐛 Bug Fixes

- *(deps)* Add python-json-logger to deploy requirements
## [0.6.1] - 2026-08-18

### 🐛 Bug Fixes

- *(deps)* Add opentelemetry packages to deploy requirements
## [0.6.0] - 2026-08-18

### 🚀 Features

- *(observability)* Add structured JSON logging and OTel tracing
- *(theme)* Add theme.css with brand accent color override
- Merge broadsheet.css design tokens into main.css
- *(catalog)* Style the license detail page's two-column layout
- *(config)* Add SHARED_URL to dev configmap
- *(kubernetes)* Add auto-reload annotation to web deployment

### 🐛 Bug Fixes

- *(deployment)* Remove unused secret and config, enable health probes
- *(deployment)* Remove unused secret and config, enable health probes

### 📚 Documentation

- *(readme)* Add ArgoCD deployment status badge

### 🎨 Styling

- Add theme.css files with consistent color-accent override

### ⚙️ Miscellaneous Tasks

- *(release)* 0.5.1
## [0.5.1] - 2026-08-17

### 🎨 Styling

- *(css)* Add hub page layout and dark theme styles

### ⚙️ Miscellaneous Tasks

- Remove unneeded secrets


## [0.5.0] - 2026-08-16

### 🚀 Features

- *(error)* Style error status and meta in error template

### 🐛 Bug Fixes

- *(template)* Replace shared_assets_url with shared_url in error template

### 🎨 Styling

- *(error)* Increase error status font size to 120px

### ⚙️ Miscellaneous Tasks

- *(release)* Merge master into develop after v0.4.1
- *(workflow)* Install pip-tools in update-reqs workflow


## [0.4.1] - 2026-08-15

### 🧪 Testing

- Remove unused test file
- Add SHARED_URL env var to conftest.py
- Use relative paths in error template assertions

### ⚙️ Miscellaneous Tasks

- Upgrade to Python 3.14, switch to uv, add coverage reporting
- Remove docs CI job and update Sphinx dependencies


## [0.4.0] - 2026-08-15

### 🚀 Features

- *(dev)* Update configmap with shared assets and base path
- *(kubernetes)* Add local overlay for shared-web


## [0.3.0] - 2026-08-14

### 🚀 Features

- *(dev)* Remove unused service URLs from configmap
- Give the error pages medieval/D&D flavor text

### 🐛 Bug Fixes

- Remove logo size

### 🎨 Styling

- *(error)* Increase error status font size for visibility

## [0.2.0] - 2026-08-14

### 🚀 Features

- Brand the error pages with the platform's real design system

### 📚 Documentation

- Describe the error-pages route contract

### ⚙️ Miscellaneous Tasks

- Remove "secrets"
- *(kubernetes)* Remove destination-rules.yaml and update kustomization labels
- Divide secrets

## [0.1.5] - 2026-08-14

### 🐛 Bug Fixes

- Use Python 3.13, not 3.14 - uwsgi/msgspec fail to build wheels on 3.14
- Bump msgspec 0.18.6 -> 0.21.1 - no cp313 wheel at the old pin

### ⚙️ Miscellaneous Tasks

- Rename
- Update Python version

## [0.1.4] - 2026-08-14

### 🐛 Bug Fixes

- Bump base image to Python 3.14, matching assets-web

## [0.1.3] - 2026-08-14

### 🐛 Bug Fixes

- Bump base image to Python 3.11 - 3.9 crashes on boot

## [0.1.2] - 2026-08-14

### 🐛 Bug Fixes

- *(kubernetes)* Run 1 replica in dev, not 2
- *(kubernetes)* Don't pin replicas at all - let it default to 1
- *(kubernetes)* Align resource naming with platform convention

## [0.1.1] - 2026-08-14

### 🐛 Bug Fixes

- Remove crash-on-boot unconditional Sentry init

## [0.1.0] - 2026-08-14

### 🚀 Features

- *(admin-api)* Add maintenance-mode banner via admin-api-client.py
- Add shared branded error pages

### 🐛 Bug Fixes

- Secret version
- *(k8s)* Remove HPA and PDB from dev overlay
- *(ci)* Install Python 3.11 to match the py311 tox environment
- Unblock CI - templates outside sdist, no redis service
- Support Redis auth and fix always-true DEBUG parsing
- *(ci)* Scope Docker Build's concurrency group by ref
- *(ci)* Trigger CI/PR checks on workflow-file changes
- *(kubernetes)* Wire deployment to shared-web's own cache, make image pinnable

### 🚜 Refactor

- Rename unused LIBRARY_API_BASE_URL constant to SHELF_API_BASE_URL

### ⚙️ Miscellaneous Tasks

- Build arm64 image alongside amd64
- Fix memory spec
- *(kubernetes)* Move out of retired sweetrpg-support into sweetrpg-shared
- Add repo-setup-standard scaffolding
- Bootstrap real release pipeline
