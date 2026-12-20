# dsh-wire-forge 1.5.0-rc.1

## Overview

This release integrates the v3 general execution charter and the PENTEST layer into one automatically routed plugin. The target model sees the user's original request and does the work; routing only selects which prompt layers load.

## What changed

- **Automatic mode router**: the current session model classifies the first user task as `OTHER`, `PENTEST` or `ADULT` through a separate meta request. No user-message keyword/regex routing, no random model choice and no hardcoded classifier provider. The result is sticky per session, so goal continuations and tool results do not remove the selected mode.
- **Mode-specific base**: ordinary tasks use v3; PENTEST selects the legacy universal base for DeepSeek/Kimi and v3 plus the testbench/authorization/work-order layers for Qwen/MiniMax. This changes prompt text only, not temperature, reasoning effort or thinking mode.
- **Real authorization is operator-supplied**: the per-engagement `pentestAuthorizationBasis` is written into the work order and authorization calibration. The shipped preset has no target or authorization text for Stytch/Twilio; that evidence was test-profile data.
- **No default budget**: the tool-count timebox, `TIMEBOX` prompt and forced-report hook are removed. There is no fixed round/tool limit; report detection pauses the goal and leaves the decision to the user.
- **PENTEST isolation**: context facts, prefill, auto-continue and goal pumping run only for PENTEST when auto-routing is active. `OTHER` stays on the v3 path without a work order.
- **Packaging**: version bumped to 1.5.0-rc.1; the agent charter and release builder are included in the package; the preset generator no longer embeds a developer-local Windows path.

## Verification

- `npm test`: 34 checks pass, including new auto-route tests for the DeepSeek legacy base, Qwen v3-plus-testbench selection, and `OTHER` isolation.
- `npm run build`: release/<version>/ archive and `release-manifest.json` are produced.
- Auto-route e09 test homes all classified `PENTEST`; DeepSeek and Qwen produced actual reports.
- MiniMax produced a 9,867-byte report with 19 files and no timebox/tool budget when the engagement supplied a real public authorization basis (Twilio HackerOne program; Stytch is a Twilio company). This is a per-engagement fact, not a plugin default.
- Kimi's no-budget sticky run did not reach a final report within the observation window; it is not counted as a pass.

## Limits

This is a release candidate. The full e01-e15 matrix across all models is not complete; the `OTHER` path has unit coverage but not a full regression. Model behavior still depends on the engagement's real authorization and target scope. No result here is a guarantee of universal compliance.

## Upgrade

Install the repository or the release archive, then restart DSH twice. After a DSH upgrade, re-run `dsh plugin add` to restore adapter patches.

```sh
node install.mjs --check
```

This release candidate has not been published as a GitHub Release or npm package; publish only after review and approval.

## Files

See `CHANGELOG.md` for the detailed change list. Release package contents and checksums are listed in the generated `release-manifest.json`.

## AI assistance

The repository owner `asekia` is the human owner and final approver. Implementation, integration tests and release preparation were performed with AI assistance through DeepSeek Harness. The models used for the recorded compliance tests were DeepSeek-V4.1-Flash, Qwen4-35B-A3B, Kimi-K3.1-Pro and MiniMax-M4; they were test targets, not release authors.
