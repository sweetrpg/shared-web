# AGENTS.md

This file provides guidance to Claude Code, Codex, GitHub Copilot, and other coding agents
working in this repository.

## About This Project

`shared-web` is a Flask service that renders cross-cutting HTML pages other `*-web` frontends
would otherwise have to duplicate. Today that's the maintenance-mode banner
(`_check_maintenance` in `application/blueprints/__init__.py`, gated on `admin-api`'s active
maintenance-mode records for the `platform`/`service:shared` scopes). The
`shared-error-pages` OpenSpec change (`sweetrpg/platform`'s `openspec/changes/shared-error-pages`)
adds branded 400/401/403/404/500/502/503/504 error pages here next, reached via each frontend's
Traefik `Ingress`/`Middleware` rather than per-frontend code - see that change's `design.md` for
why a shared service is used instead of a shared Python library (this repo's sibling frontends
aren't all Python; `main-web` is Rust).

Depends on `sweetrpg/admin-api-client.py` (the maintenance-mode/banner client) and
`sweetrpg/web-core` (`sweetrpg-web-core`, shared Flask helpers used across the platform's Python
frontends).

## Localization

User-facing strings come from `src/translations/<code>/LC_MESSAGES/messages.po` via Flask-Babel,
never hardcoded in templates (`{{ _('...') }}` in Jinja, `_('...')` in view code). Lives under
`src/` (not the repo root) so the Dockerfile's `COPY src /app` actually ships it - the app's
`root_path` can't be trusted to find a repo-root `translations/` directory (see
`i18n.py`'s `TRANSLATIONS_DIR`, resolved from `__file__` the same way `main.py`'s `TEMPLATE_DIR`
is). English is the default/fallback locale; add a new locale by creating a new catalog under
`src/translations/<code>/` (compile with `pybabel compile`) and adding its code to
`SUPPORTED_LOCALES` in `src/sweetrpg_shared_web/application/i18n.py`. Locale resolution per
request: `locale` query parameter (error pages - they're rendered server-to-server via
Traefik's errors middleware, so there's no browser cookie), then `locale` cookie override,
then `Accept-Language`, then English. Error-page copy is keyed per status code
(`errors.<code>.heading`/`.description`, with `errors.default.*` for unmapped codes) - see the
`web-frontend-localization` and `shared-error-pages` specs in `sweetrpg/platform`'s
`openspec/changes/full-localization-web-apps`. CI runs `scripts/check-template-strings.sh`
(`locale-lint` job), which fails on literal text between HTML tags that isn't a whitelisted
brand string or wrapped in a gettext call.

## Committing Code

[Conventional Commits](https://www.conventionalcommits.org/): `<type>(<scope>): <description>`.

## Branches and Workflow

Git-flow (see `docs/git-flow.md` in `sweetrpg/platform`): `develop` is the integration branch,
`master` reflects the latest release. Feature/fix branches off `develop`, PR back into `develop`.

## Running Checks Locally

This project uses [uv](https://docs.astral.sh/uv/) for dependency management and task running
(`pyproject.toml` + committed `uv.lock`); `uv` is the required Python tool on this platform -
do not use `pip`/`tox` directly.

```bash
uv sync --group test   # create .venv and install deps
uv run pytest          # run tests
uv lock --upgrade      # update dependencies
```

Requires a local Redis (`redis-server` on `localhost:6379`, no auth needed) - used for caching
and sessions.

## Browser scripts

Hosted behavior scripts live in `src/static/js/catalog/` with tests in `tests/js/`; see the
README section "Hosted behavior scripts and JS tests" and PADR-0045. `make test-js` runs them
(Node version in `.node-version`). Scripts are ES modules, take values from `data-*` attributes,
contain no user-facing string literals, and initialize through `safeInit` so a failure stays contained.

## Platform Conventions and Decisions

This repo is a submodule of `sweetrpg/platform`. Platform-wide conventions and Architecture
Decision Records live there:

- checked out inside the platform tree: `../../docs/README.md` (convention index) and
  `../../docs/adr/README.md` (platform ADRs, `PADR-*`)
- standalone or module-only checkout:
  <https://github.com/sweetrpg/platform/tree/master/docs> and
  <https://github.com/sweetrpg/platform/tree/master/docs/adr>

Accepted `PADR-*` records are binding constraints. Read the ADR index before proposing a
structural change; if a task needs to contradict an accepted record, stop and say so -
propose a superseding ADR rather than working around it. This repo's own service-local
decisions are `ADR-*` and belong in `docs/adr/` here.

Before implementing any feature, complete the
[feature work checkpoint](https://github.com/sweetrpg/platform/blob/master/docs/openspec.md#feature-work-checkpoint)
and record the answers in the issue or PR.