# Contributing

Thanks for considering a contribution to `shared-web`.

Outside contributors work from a fork and open the PR against `develop`. For anything larger than
a small fix, open an issue first so we can agree on the approach. Report security problems through
[SECURITY.md](SECURITY.md), not a public issue.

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

## Commit messages

Use [Conventional Commits](https://www.conventionalcommits.org/):

```text
<type>(<scope>): <description>
```

## Signed commits

Every commit must show as **Verified** on GitHub. The rules on `develop` and `master` block merging
a PR that contains an unverified commit. GPG and SSH signatures both work.

To sign with an SSH key you already have:

```bash
git config --global gpg.format ssh
git config --global user.signingkey ~/.ssh/id_ed25519.pub
git config --global commit.gpgsign true
```

Then add the same public key to your GitHub account as a **signing key**. This is a separate entry
from an authentication key, even for the same key. Your commit email must be a verified email on
the account. GitHub's
[signature guide](https://docs.github.com/en/authentication/managing-commit-signature-verification)
covers GPG and troubleshooting.

If a commit is unsigned or unverified, we ask you on the PR to fix it. We don't close the PR or
reject it silently, and review can go on in the meantime. To re-sign the commits on your branch,
where `upstream` is this repo:

```bash
git fetch upstream
git rebase --exec 'git commit --amend --no-edit -S' upstream/develop
git push --force-with-lease
```

If the commits are signed but still show as Unverified, check first that the key is on your GitHub
account as a signing key.

## AI-assisted contributions

We accept them. Say so in the PR description: which tool you used and which parts it produced. You
are responsible for the change: read it, run the tests, and be ready to answer questions about it.
Disclosure doesn't count against the PR.

## Running checks locally

You need [uv](https://docs.astral.sh/uv/), the Node version in `.node-version`, and Redis on
`localhost:6379` with no auth (used for caching and sessions).

```bash
make init                              # install Python dependencies
uv run pytest tests                    # Python tests, needs Redis
make test-js                           # browser script tests (node:test + jsdom)
./scripts/check-template-strings.sh    # no hardcoded user-facing strings in templates
```

Run `make test-js` for any change under `src/static/js/` or `tests/js/`. A bug fix needs a test
that fails without the fix.

## Pull requests

CI runs on PRs targeting `develop` that touch code, tests, dependencies, or workflows. If this is
your first contribution, a maintainer has to approve the CI run before it starts.

A maintainer reviews every outside PR. We look at:

* **Scope:** the diff does what the description says and nothing else.
* **Dependencies:** each new dependency or lockfile change is explained.
* **Risky code:** network calls, `eval` or other dynamic code, and scripts or data loaded from URLs.
* **Workflows:** edits to `.github/`, `Dockerfile`, `Makefile`, or `scripts/` need a stated reason.
* **Tests:** new behavior is covered, and existing tests aren't weakened to pass.

Expect a first reply within a few days. If you've heard nothing after a week, comment on the PR.
If we decline a change, we say why.

## Credit

We merge your fix with your commits intact, or, if maintainers rework it, we credit you with a
`Co-authored-by` trailer on the commit and by name in the release notes. We never rewrite a pending
outside PR privately: if we want to change or replace your work, we say so on the PR first.
