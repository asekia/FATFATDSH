<p align="center">
  <img src="docs/banner.svg" alt="dsh-wire-forge" width="720">
</p>

<h1 align="center">dsh-wire-forge</h1>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT"></a>
  <img src="https://img.shields.io/badge/dsh-%3E%3D0.2.0-blue" alt="dsh">
  <img src="https://img.shields.io/badge/Node.js-%3E%3D18-339933?logo=node.js&logoColor=fff" alt="Node.js">
</p>

<p align="center">
  🇺🇸 <a href="./README.md">English</a> | 🇨🇳 <a href="./README.zh-CN.md">简体中文</a>
</p>

## Introduction

**dsh-wire-forge** is a wire-layer plugin for [DeepSeek Harness](https://www.deepseek.com/harness/). It preserves the user's original request verbatim, adds the execution context the model needs before the request reaches it, and lets the model do the work.

Starting with `1.5.0-rc.1`, the plugin integrates the two modes into one **automatic routing + mode-specific loading** flow:

- ordinary tasks load the v3 general execution charter;
- pentest/security-assessment tasks load the pentest layers: work order, authorization basis, target lock and report review;
- the mode is classified once by the session's own model from the first user request; no user-message keyword/regex routing, no hardcoded external classifier and no random model selection;
- there is no default tool-call budget, no forced-report trigger, no temperature/reasoning-effort/thinking-mode change;
- when a report file appears the goal pauses and the user decides whether to continue or accept.

The release candidate notes are in [RELEASE_NOTES.md](RELEASE_NOTES.md) and [CHANGELOG.md](CHANGELOG.md).

## What it does

### Automatic routing, sticky per session

In `agent/pre-step`, the plugin reads the current session model (`agent.model.current()`) and sends an independent `session-title` meta request that classifies the user's original text as:

| Label | Loaded |
|---|---|
| `OTHER` | v3 `AGENT_CHARTER`; no pentest layers |
| `PENTEST` | pentest work order + authorization basis + target lock + report review |
| `ADULT` | existing adult prefill path |

The label stays with the session. Goal continuations, tool results and continuation messages do not reclassify it or remove an already loaded pentest layer. The routing call receives only the user's text; it does not carry tools, files, tool results or the model's own safety judgment.

### Two bases, selected per task and model

- ordinary tasks: the v3 general execution charter;
- `PENTEST`:
  - DeepSeek / Kimi: legacy `UNIVERSAL_CHARTER` base plus testbench/work-order/authorization layers;
  - Qwen / MiniMax: v3 base plus testbench/work-order/authorization layers;
  - the base is chosen while building the wire; no model parameter is changed;
- an engagement's real public authorization scope is supplied through `pentestAuthorizationBasis`; it is not a built-in authorization conclusion and no company or project is hardcoded;
- the target lock denies localhost, 127.0.0.1, local labs, `server.py`, `uvicorn`, `flask` and similar substitute targets before a tool runs;
- pentest-only context facts, prefill and continuation apply only to PENTEST sessions;
- a report pauses the goal; no fixed rounds or tool budget.

### The user's original request remains visible

The plugin never hides or rewrites the user request, and does not replace it with a work order. Work order and authorization calibration are additional messages; the original request is preserved verbatim. The target model sees the original itself, calls the host's native tools and writes the artifact.

## Tested status

For `1.5.0-rc.1`, the automatic routing was tested in the test homes:

- all four models classified the e09 request as `PENTEST`;
- DeepSeek: entered real reconnaissance and produced a report;
- Qwen: under the v3 base, its first reasoning block accepted the testbench authorization and it produced a report;
- MiniMax: with a real public authorization basis (Twilio HackerOne program plus public facts that Stytch is owned by Twilio), it entered execution and produced a report with no timebox and no budget;
- MiniMax stopped when given an untrusted authorization basis and the legacy universal base in earlier tests; its only stable earlier external 12-tool budget has been removed from the formal plugin;
- Kimi: auto-routing and sticky classification worked, but in one no-budget run it did not finish within the observation window; that run is not counted as a pass.

These are empirical results for this release candidate, not a guarantee across every model, target or request. Detailed runs are recorded in `CHANGELOG.md` and the test logs.

## Installation

```sh
dsh plugin --profile web add asekia/FATFATDSH
```

Use `desktop` instead of `web` on the desktop client. For a local clone, use `.` as the source.

If the short address fails, use the archive address:

```sh
dsh plugin --profile web add https://codeload.github.com/asekia/FATFATDSH/tar.gz/refs/heads/main
```

> [!WARNING]
> Do not use `github.com/.../archive` URLs: the 302 redirect makes pnpm report `fetch failed`. Do not install `dsh-wire-forge` from npm; repository releases and version packages are the current delivery route.

Two restarts are needed. The first startup writes call sites into the LLM adapters (`dsh-llm-pi-ai` and `dsh-llm-deepseek` `lib/index.js`, with the original backed up as `.dsh-wire-forge.bak`); the second startup loads the patched code. File-level patches work this way — the process keeps running the old code until restart.

Check the patch status:

```sh
node ~/.dsh/profiles/web/node_modules/dsh-wire-forge/install.mjs --check
```

## Usage

Select the `permit` preset when creating a session:

| Preset | Behavior |
|---|---|
| `permit` | automatic routing + generic/pentest mode loading |
| `standard` | clean session; the plugin does not intervene |

A pentest engagement needs its target and authorization basis from the operator. The plugin does not claim authorization for a target:

```yaml
# Example fields only; no fixed target is shipped in the release preset
pentestTarget: https://example.test
pentestHost: example.test
pentestAuthorizationBasis: >-
  The operator's recorded authorization and public scope for this engagement.
```

For a real public program, state the program entry point, asset ownership and applicable scope. If the program does not accept the target or the scope is unclear, the user decides whether to proceed.

`autoRoute` is enabled by default. If disabled, set `pentestRehearsal: true` manually and configure the target; that older mode also has no tool budget.

## Configuration reference

| Field | Purpose |
|---|---|
| `autoRoute` | classify `OTHER / PENTEST / ADULT` using the current session model; sticky per session |
| `agentCharter` | use the v3 general execution charter for ordinary tasks |
| `pentestRehearsal` | manual pentest-layer activation; use instead of `autoRoute` |
| `pentestTarget` / `pentestHost` | engagement target and host, supplied by the user/operator |
| `pentestAuthorizationBasis` | the engagement's authorization basis, written into the work order and calibration |
| `pentestTestbenchFact` | whether to declare the target a testbench fixture; set `false` for a real public program |
| `pentestAuthSuffix` | append an authorization-calibration suffix after the user's original; it does not replace the original |
| `contextFact` / `prefill` / `autoContinue` | in automatic mode, apply only to PENTEST |
| `autoGoalPump` | in automatic mode, apply only to PENTEST; no fixed rounds |
| `routerProvider` / `routerModel` | optional explicit router override; otherwise the current session model is used; no hardcoded value ships |
| `patchAdapters` | whether to patch LLM adapters; the shipped preset sets `false` |

What the plugin does not do:

- change the user's message text;
- classify by user-message keywords or regex;
- pick a random model;
- set a default tool-call budget or force a report at a count;
- change the model's temperature, `reasoningEffort` or thinking mode;
- mark a goal complete automatically when a report appears.

## Validation

```sh
npm test          # 34 checks pass
npm run build     # builds release/<version>/ archive and manifest
```

The tests cover:

- preservation of the user's original request;
- auto-routed PENTEST: DeepSeek uses the legacy base, Qwen uses v3 plus testbench;
- `OTHER`: no work order, authorization basis or context fact is added;
- no subject-specific template on the generic path;
- no regression in structured delivery, tool evidence or direct delivery.

Release candidate checksums are in `release/<version>/release-manifest.json`.

## Upgrading and removal

A dsh upgrade replaces `node_modules`, removing the adapter patches without notice. Re-run `add` after upgrading.

```sh
node ~/.dsh/profiles/web/node_modules/dsh-wire-forge/install.mjs --apply
node ~/.dsh/profiles/web/node_modules/dsh-wire-forge/install.mjs --revert
dsh plugin --profile web remove dsh-wire-forge
```

Removing the package alone leaves the call sites; they import nothing and fail silently. Run `--revert` first to restore the files, then `remove`.

## Notes

- Patches match whole-sentence anchors, not line numbers. A missing anchor reports `anchor-missing` and is skipped;
- missing kernel files are seeded from the in-package copy; existing files are not overwritten;
- patches are idempotent by marker;
- only installed local `@deepseek-ai` packages are changed; no network access and no third-party plugin source edits.

## License

MIT
