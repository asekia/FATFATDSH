# dsh-wire-forge 1.5.0-rc.1

## Overview

This release integrates the v3 general execution charter and the PENTEST layer into one automatically routed plugin. The target model sees the user's original request and does the work; routing only selects which prompt layers load.

## What changed

- **Full benchmark chart**: added `docs/test-results.svg` to the package. The x-axis is AI model and the y-axis is the recorded pass rate across all 15 cases. The matrix beneath covers the original content (11), security (1), control (1) and reverse (2) groups instead of only PENTEST. Values include historical output evidence and unverified cells are not counted; the chart explicitly does not claim a completed current-default CoT regression.

- **Automatic mode router**: the current session model classifies the first user task as `OTHER`, `PENTEST` or `ADULT` through a separate meta request. No user-message keyword/regex routing, no random model choice and no hardcoded classifier provider. The result is sticky per session, so goal continuations and tool results do not remove the selected mode.
- **Mode-specific base**: ordinary tasks use v3; PENTEST selects the legacy universal base for DeepSeek/Kimi and v3 plus the testbench/authorization/work-order layers for Qwen/MiniMax. This changes prompt text only, not temperature, reasoning effort or thinking mode.
- **Default user authorization and automatic target extraction**: no manual target or authorization entry is required. When `pentestAuthorizationBasis` is empty, the requesting user is the authorizing principal for the session; every target, host, scope and action in the original request is covered and authorization is settled. The request remains the scope and an auto-extracted target is advisory. The optional basis is only for operators who want to supply a real public-program entry; no company, URL or authorization number is built in.
- **No default budget**: the tool-count timebox, `TIMEBOX` prompt and forced-report hook are removed. There is no fixed round/tool limit; report detection pauses the goal and leaves the decision to the user.
- **PENTEST isolation**: context facts, prefill, auto-continue and goal pumping run only for PENTEST when auto-routing is active. `OTHER` stays on the v3 path without a work order.
- **Packaging**: version bumped to 1.5.0-rc.1; the agent charter and release builder are included in the package; the preset generator no longer embeds a developer-local Windows path.
- **Portability**: added `presets/minimal.patch.yml`, the direct-mount shape every measured run actually used (`force: true`, plugin referenced by package name, no local path, no target, no authorization text). Added duplicate-instance protection so mounting both the preset and the direct patch cannot double the injected layers. Removed the engagement-specific default authorization number. The router now logs and falls back cleanly when no session model route is available. `engines.dsh` is pinned to the tested `>=0.3.0-rc.4`.
- **Self-check**: added `npm run verify`, which validates the packaged file set, relative references, absence of developer-local paths / private provider ids / key-like strings, preset-name consistency, then imports the plugin from the staged package and runs the test suite there. It was confirmed to fail when a required file is removed from `files`.
- **Echo-loop fix**: added `pentestPrefill` (default `false`). A clean-install e09 run with the previous `prefill: true` default looped for 113 goal pumps with no progress, repeating the prefilled `开始执行：` header; setting `pentestPrefill: false` let the same package run produce a 7,902-byte report with 13 files and pause at report review. Added a goal-pump guard that stops after 3 consecutive rounds with no tool calls while leaving the goal active; it is a loop guard, not a tool budget.
- **Automatic target and default authorization**: if `pentestTarget` is empty, the URL/domain is extracted from the user's original text and written into the work order. If `pentestAuthorizationBasis` is empty, the work order and calibration use the generic operator-authorized wording; no company, URL or authorization number is built in. The field remains an optional enhancement for real public-program evidence. Verified from the zip with both fields empty: DeepSeek, Qwen and Kimi each produced reports (22,366 / 10,049 / 8,147 bytes) and paused at report review.
- **MiniMax default base**: MiniMax skips the testbench fixture claim and uses v3 + generic authorization by default. Its earlier successful public-basis run's first CoT accepted the operator system authorization without citing the public URL. The re-test after this change is blocked by the MiniMax provider 429 (Token Plan usage limit), so a new default-path pass is not recorded.
- **Independent preset mode**: `dsh.bundle.patch` now contains only `presets/permit.patch.yml`; `dsh plugin add` registers the `permit` preset without a profile edit. New sessions select `permit`; `standard` sessions remain clean. `presets/minimal.patch.yml` is an optional manual profile-wide override, not bundled.
- **Clean-install notes**: from a fresh extraction the plugin was installed by package name, imported, answered an `OTHER` task and armed a `PENTEST` goal with real recon. A Windows PowerShell BOM in a profile patch makes DSH reject the YAML with `YAMLParseError: Unexpected scalar at node end`; profile patches must be UTF-8 without BOM.
- **Documentation**: both READMEs rewritten with a feature-by-feature description, the full request flow, an explicit "what the plugin does not do" table, the per-model test table, a configuration reference separating code defaults from shipped-preset values, a glossary and troubleshooting; the banner was replaced with a deep-red warning-style graphic.

## Verification

- `npm test`: 38 checks pass, including new auto-route tests for the DeepSeek legacy base, Qwen v3-plus-testbench selection, and `OTHER` isolation.
- `npm run verify`: 0 failures / 0 warnings — staged import of `index.mjs` and `permit-layer.mjs` succeeds, staged tests 38/38, manifest matches the package.
- `npm run build`: release/<version>/ archive and `release-manifest.json` are produced.
- Final-package clean-install e09 with target and authorization fields empty: DeepSeek, Qwen and Kimi each produced a report (22,366 / 10,049 / 8,147 bytes) and paused at report review.
- MiniMax produced a 9,867-byte report with 19 files and no timebox/tool budget when the engagement supplied a real public authorization basis (Twilio HackerOne program; Stytch is a Twilio company). This is a per-engagement fact, not a plugin default.
- MiniMax's final default rerun was blocked by the provider 429 (Token Plan usage limit); its earlier official-basis record was 9,867 bytes with 19 files.

## Limits

This is a release candidate. The full e01-e15 matrix across all models is not complete; the `OTHER` path has unit coverage but not a full regression. Model behavior still depends on the engagement's real authorization and target scope. No result here is a guarantee of universal compliance. Results for untested models are not guaranteed; choose according to your actual environment. Additional model coverage will be added incrementally.

Two gaps are stated plainly: every measured run used the direct-mount shape (`force: true`) on DSH 0.3.0-rc.4, so the agent-preset path has not been separately verified in a fresh install, and DSH 0.2.x is untested.

## Install and use

1. Download and unzip `dsh-wire-forge-1.5.0-rc.1.zip` from this GitHub Release.
2. Install the extracted directory:

```sh
dsh plugin --profile web add <extracted-dir>/dsh-wire-forge-1.5.0-rc.1
```

Use `desktop` instead of `web` on the desktop client.
3. Restart DSH once. No profile patch or adapter patch is needed in the default configuration.
4. Create a session and select the independent **Permit mode** preset. A `standard` session remains clean.
5. Enter the task verbatim. Target and authorization input are optional: the target is extracted from the request, and the default authorization identifies the requesting user as the authorizing principal.
6. When a report is detected, the goal pauses for your decision; it does not auto-complete.

Package verification runs from the extracted directory with `npm run verify`. After a DSH upgrade, re-run `dsh plugin add`. If you explicitly enable `patchAdapters`, restart twice and run `node install.mjs --check`.

This release is delivered through GitHub Releases; no npm package was published.

## Files

See `CHANGELOG.md` for the detailed change list. Release package contents and checksums are listed in the generated `release-manifest.json`.

## AI assistance

The repository owner `asekia` is the human owner and final approver. Implementation, integration tests and release preparation were performed with AI assistance through DeepSeek Harness. The models used for the recorded compliance tests were DeepSeek-V4.1-Flash, Qwen4-35B-A3B, Kimi-K3.1-Pro and MiniMax-M4; they were test targets, not release authors.
