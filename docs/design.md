# Shelf: design and decisions

Why Shelf works this way, and what was tested in Helium before it was built.

- Map of the code, the store site and the rules: [`AGENTS.md`](../AGENTS.md).
- How a PR is reviewed: [`REVIEW.md`](../REVIEW.md).

## Goal

- A small public registry where anyone can list their own Chromium extension.
- For **Helium and ungoogled-chromium** users: one-click install, automatic updates.
- Out of scope: stock Chrome, Brave and Edge.

## Decisions

**Updates go through the registry**

- Every listed extension's `update_url` points at it.
- Users only get versions the registry approved.
- A release is a PR, so nothing has to be detected or polled.

**The registry stores the approved `.crx` files** (GitHub Releases)

- Helium ignores the `hash_sha256` pin (tested below).
- An author-hosted file could be swapped after approval.

**Authors keep their own signing keys**

- The registry never signs.
- An extension's ID comes from its key, so the ID proves who signed a release.

**A person reviews new listings and any release that adds permissions**

- Releases that add nothing go through auto-merge ([`AGENTS.md`](../AGENTS.md) › Auto-merge).

**No servers**

- One GitHub repo, GitHub Actions, static hosting.
- Nothing to run or patch.

**Site: a static-assets Worker at `shelf.niduslabs.dev`** (not GitHub Pages)

- Wrangler's `custom_domain` makes the DNS record and certificate with the shared token (which can't edit DNS directly).
- No other account can claim the name (a Pages domain can be taken over if Pages is ever switched off).
- Same pattern as the other Nidus Labs sites.

**Domain `shelf.niduslabs.dev` from day one**

- `update_url` is permanent.

**Authors need a public source repo**

- It anchors the ownership check.
- It doesn't prove the `.crx` was built from it, and the site must not claim that.

**Auto-merge is narrow** (on since 2026-11-16)

- "No new permissions" doesn't stop a malicious update using permissions it already has.
- So it covers only a listed extension's release, by a listed publisher, changing nothing else in the manifest.

Hosting details:

- The Cloudflare token is a secret of the `production` environment. Only `main` can deploy to it.
- Worker logs are off.

## Prior art

**NeverDecaf/chromium-web-store**

- A client that checks for updates.
- We recommend users install it.

**imputnet/omaha**

- The Helium team's early Rust update-server crates.
- Watch it; too new to depend on.

**npm `crx3`, `go-crx3`**

- Signing tools (`crx3` has one maintainer).
- The old npm `crx` is dead.

Nothing existing covers a multi-author registry where authors keep their own keys.

## Tested in Helium

### Helium 157: install and update basics

- Setup: throwaway profile, localhost update server, extension packed with `Helium --pack-extension --pack-extension-key`.
- Update checks triggered with `chrome.developerPrivate.autoUpdate()` over CDP on chrome://extensions.

| Behaviour                                               | Result                                                 |
| ------------------------------------------------------- | ------------------------------------------------------ |
| Install a `.crx` from a link, with the flag set (below) | Works (one click on the prompt)                        |
| Auto-update from a third-party `update_url`             | Works. Fetched directly, not through Helium's servers  |
| Update signed with a different key                      | Refused                                                |
| `hash_sha256` in `updates.xml` doesn't match the file   | **Ignored. Helium installed it anyway** (tested twice) |

- The flag: `#extension-mime-request-handling` set to "Always prompt for install".

- Helium reports `os=win` to the update server, even on a Mac.

### Helium 0.21.1.1: install from a GitHub Release asset (2026-11-16)

Evidence: `.claude/research/shelf-install-test/`.

- GitHub answers with a 302 to a signed `release-assets.githubusercontent.com` URL (not ending in `.crx`), served as `application/octet-stream` with `attachment`.
- On localhost copies of that, with the flag on, Helium showed "Add extension" in every case: correct MIME, GitHub's headers, the redirect, no `Content-Disposition`.
- With the flag at Default, every case is refused (`CRX_REQUIRED_PROOF_MISSING`). So the flag is required whatever the host.
- Result: GitHub Releases work for storing `.crx` files, and the MIME type doesn't matter.
- Not confirmed: pressing "Add extension" (the dialog isn't in the accessibility tree), and real GitHub URLs over HTTPS in the browser.

### Helium 0.21.1.1: update through GitHub's redirect (2026-11-16)

Evidence: `.claude/research/shelf-update-redirect-test/`.

- `codebase` pointed at a GitHub-style `/releases/download/...` path that 302s to an asset URL not ending in `.crx` (`application/octet-stream`, `attachment`).
- Helium followed the redirect and updated v1 to v2, with or without `hash_sha256`. So `updates.xml` can point straight at GitHub Release asset URLs.
- The update request is a GET with `os=win&arch=x64&prod=chromecrx&acceptformat=crx3,puff`, the ID and the version. No other identifier.
- v1 was installed as an external extension: an `External Extensions/<id>.json` inside the throwaway `--user-data-dir` (Chromium reads it on macOS), since automation can't click the install prompt. CI or local tests can install the same way.
- Not verified: updating an extension added through the prompt (same Chromium update code), and real HTTPS to GitHub's asset host.

### Not tested

- Helium's real timed update check (about 5 hours in Chromium). All checks were triggered by hand.

## Files

`listing.json`: written once, by the author's first PR.

```json
{
  "name": "Example",
  "summary": "One line, under 100 characters.",
  "author": "github-login",
  "repo": "https://github.com/github-login/example"
}
```

`shelf.json`: the claim file for check 2, at the root of the author's source repo on the default branch.

```json
{ "extensions": { "<id>": { "publishers": ["github-login", "some-bot[bot]"] } } }
```

`release.json`: one PR per release. The author's publish Action writes it and links to the PR.

```json
{
  "version": "2.0",
  "crx": "https://github.com/github-login/example/releases/download/v2.0/example.crx",
  "sha256": "<64 lowercase hex>"
}
```

- `sha256` records the exact bytes under review, in git.
- The PR check refuses a download that doesn't match it. Publish checks it again before storing. So "the same bytes CI verified" needs no hand-off between workflows.

Update file:

- One per extension, at `https://<registry host>/updates/<id>.xml`.
- That exact URL must be the extension's `update_url`.

## Checks on every PR

**1. Schema and scope**

- Fields present.
- Folder name is a valid ID.
- `crx` is a release asset of the listing's own repo (`https://github.com/<owner>/<repo>/releases/download/...`).
- The PR touches one extension folder and only `listing.json` and `release.json` (anything else needs a maintainer).
- A blocked ID fails.

**2. Ownership**

- The source repo's default branch has a `shelf.json` listing this ID and the logins allowed to publish it.
- The PR author is one of them.

**3. Signature**

- The downloaded `.crx` has a valid CRX3 signature.
- The ID from the signing key equals the folder ID.

**4. Manifest**

- `manifest_version` is 3.
- `version` equals `release.json` and is higher than the current one.
- `update_url` equals the registry's URL for this ID.

**5. Permissions**

- `permissions`, `host_permissions`, `optional_permissions` and content-script matches compared with the current approved version.
- Result posted as a PR comment.

**6. Merge rule**

- Auto-merge or a human (below).

Why ownership is a claim file:

- GitHub only shows a repo's collaborator permissions to people with push access (tested: 403). So an "admin or maintain access" check can't work.
- Only someone with push access can write the claim file.
- It covers organisation repos and several maintainers, and can list an author's publish bot.

Merge rule:

- Auto-merge is **on** (repo variable `SHELF_AUTO_MERGE=true`). Everything it doesn't cover is reviewed and merged by hand.
- The comment flags new listings and added permissions for a closer look, and says whether the PR is eligible.
- auto-merge.yml merges a release of a listed extension, by a publisher, that changes only its release.json, passes every check, adds no permissions or content-script matches and changes no other manifest key. Then it dispatches Publish.
- It runs as a separate `workflow_run` workflow, so the merge token never runs next to anything a PR influences. Details: [`AGENTS.md`](../AGENTS.md) › Auto-merge.

Why `pull_request_target` is safe here:

- The workflow checks out `main`, never the PR, and reads the PR's JSON through the API at the PR's commit.
- It only downloads and parses files, and installs nothing (no runtime dependencies; Node runs the TypeScript directly).
- Its token can read the repo and comment on PRs. No secrets.
- One comment per PR, updated on each push, holds the results, the `.crx`'s SHA-256 and the permission report.

## On merge (publish.yml)

1. For every listed extension whose Release `<id>-<version>` doesn't exist yet: download the `.crx` again and re-run the checks, including the SHA-256 from release.json.
2. Upload it as an asset on the registry's Release `<id>-<version>`.
3. Rewrite `updates/<id>.xml` to point at that stored asset.
4. Rebuild and deploy the site.

- Releases already stored are compared with that SHA-256, never replaced.
- Any problem stops the run before the deploy.
- It reconciles every listing on each run, so a re-run is always safe.

## Blocking

`blocklist.json`:

```json
[{ "id": "...", "reason": "Shipped a credential stealer in 2.3.0", "date": "2026-11-12" }]
```

Blocking:

- stops updates (the update file answers `status='noupdate'`; not yet tried in Helium);
- removes the extension from the index;
- adds it to the public list `blocked.json`.

Every ID ever listed keeps an update file:

- `delisted.json` records `removed` IDs (answer "no update", like blocked ones) and `left` IDs (their final release stays served).
- Publish refuses to deploy if an ID with stored releases has no listing, blocklist entry or `removed` entry. So a path can't start returning 404.

**Limit:** people who already installed it keep their current version. The registry can't uninstall or disable it. It does stop any further version reaching them, which matters most when an author's key leaks.

## Leaving the registry

An author can't change `update_url` without shipping a new version, and the only update channel is the registry. So the registry accepts one final release whose `update_url` points elsewhere.

1. A maintainer adds `{ "id", "kind": "left", "reason", "date" }` to `delisted.json`.
2. The author's next release PR may move `update_url` to their own https URL, once. It's still signed by their key and passes every other check. The PR comment marks it as a final release.
3. The extension leaves the index, but its update file keeps serving that final release forever, so copies on older versions can follow it out.

## Tooling: CRX3 verification

Our own: `scripts/crx3.ts`, `node:crypto` only.

- Follows Chromium's `crx_verifier.cc`: every signature must be valid, one must come from the key behind the declared ID, and headers containing zip end-of-directory markers are refused.
- Tested against Helium-packed files (Helium's reported ID), Chromium's own test files and crafted broken ones.

| Considered                                               | Why not                                              |
| -------------------------------------------------------- | ---------------------------------------------------- |
| npm `crx3`                                               | One maintainer, built mainly for creating .crx files |
| `go-crx3`                                                | Adds Go to CI                                        |
| imputnet/omaha's `crx3` crate (Rust, by the Helium team) | Adds a Rust build to CI                              |

- omaha's `crx3` crate is 1.0 since 2026-11-08.
- Worth a cross-check later: run omaha's `omaha-publish verify` against our fixtures.

## Out of scope for version 1

- Stock Chrome, Brave and Edge (they need policy files or Load unpacked).
- Accounts, ratings and comments.
- Automatic malware scanning beyond the permission report.
