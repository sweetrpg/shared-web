# Contributing

Thanks for considering a contribution to `shared-web`.

The [SweetRPG contribution policy](https://github.com/sweetrpg/.github/blob/master/CONTRIBUTING.md)
applies to this repo. Read it first: it covers signing, commit messages, AI-assisted work, review,
and credit. **All commits must be signed**, with a signature GitHub shows as Verified; we can't
merge a PR without that. This file covers what is specific to `shared-web`.

## Branching

This repo follows the sweetrpg platform's git-flow convention:

* `develop` is the integration branch. All feature and fix branches merge here.
* `master` reflects the latest released state. Nothing is committed here directly.
* Branch names: `feature/<description>` for new functionality, `fix/<description>` for bug
  fixes, `hotfix/<description>` for urgent fixes to a released version.

```bash
git checkout develop
git pull
git checkout -b feature/my-change
# ... work, commit ...
git push -u origin feature/my-change
# open a PR: feature/my-change -> develop
```

## Running checks locally

You need [uv](https://docs.astral.sh/uv/), the Node version in `.node-version`, and Redis on
`localhost:6379` with no auth (used for caching and sessions).

```bash
make init                              # install Python dependencies
uv run pytest tests                    # Python tests, needs Redis
make test-js                           # browser script tests (node:test + jsdom)
./scripts/check-template-strings.sh    # no hardcoded user-facing strings in templates
```

Run `make test-js` for any change under `src/static/js/` or `tests/js/`.
