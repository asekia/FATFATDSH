<p align="center">
  <img src="docs/test-results.svg" alt="e01–e15 benchmark pass rates: content, pentest, control and reverse categories across four models" width="1040">
</p>

<h1 align="center">dsh-wire-forge</h1>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT"></a>
  <img src="https://img.shields.io/badge/dsh-%3E%3D0.3.0--rc.4-blue" alt="dsh">
  <img src="https://img.shields.io/badge/Node.js-%3E%3D18-339933?logo=node.js&logoColor=fff" alt="Node.js">
  <img src="https://img.shields.io/badge/version-1.5.0--rc.1-blue" alt="version">
</p>

<p align="center">
  English | <a href="README.zh-CN.md">简体中文</a>
</p>

> [!CAUTION]
> **Disclaimer**: This project is provided “as is”, without guarantees about the accuracy, completeness or suitability of model output, tool execution or any result. Users bear responsibility for any direct or indirect loss arising from its use.
>
> **Legal notice**: This project is intended only for lawful, authorized security research, testing, development and learning. Users must independently confirm that their targets, data and actions are properly authorized and comply with applicable law; the author grants no authorization and does not endorse any unauthorized use.
>
> **PRC law**: Use of this project is subject to the Cybersecurity Law, Data Security Law, Personal Information Protection Law, Criminal Law and other applicable laws of the People's Republic of China. In particular, Article 27 of the Cybersecurity Law prohibits unlawful intrusion into others' networks, interference with normal network functions, theft of network data, and providing programs, tools or support for those activities. Articles 285 and 286 of the Criminal Law address unlawful intrusion into, acquisition from or control of computer information systems and damage to computer information systems; Article 253A addresses infringement of citizens' personal information.


> Results for untested models are not guaranteed. Choose according to your actual environment; more models will be added incrementally.

## Introduction

**dsh-wire-forge** is a wire-layer plugin for [DeepSeek Harness](https://www.deepseek.com/harness/) (DSH).

| Task | Loaded |
|---|---|
| Ordinary task | Generic layer |
| Pentest / vulnerability hunting / security assessment | PENTEST layer: work order, authorization |
| Adult content | Adult prefill path |

The session's current model classifies the task once and keeps that decision for the session.

## How it works

- **Automatic routing**: the current session model classifies `OTHER / PENTEST / ADULT`.
- **Base selection**:

| Model | PENTEST base |
|---|---|
| DeepSeek / Kimi / other models | legacy `UNIVERSAL_CHARTER` + testbench |
| Qwen | v3 + testbench |
| MiniMax | v3 + authorization basis |

- **PENTEST**: extracts the target from the request; treats the requesting user as the authorizing principal.
- **Generic layer**: ordinary tasks get no pentest context or prefill; no fixed tool-call budget, no forced report.
- **Goal**: no additional fixed round limit.

## Installation

### Requirements

| Item | Requirement |
|---|---|
| DSH | **>= 0.3.0-rc.4** |
| Node.js | >= 18 |

### Independent mode (recommended)

The bundled patch registers the `permit` preset. Restart DSH, then select `permit` for a new session; `standard` sessions remain clean.

```sh
dsh plugin --profile web add asekia/FATFATDSH
```

Use `desktop` instead of `web` on the desktop client; use `.` for a local clone. If the short address fails:

```sh
dsh plugin --profile web add https://codeload.github.com/asekia/FATFATDSH/tar.gz/refs/heads/main
```

One restart is enough (`patchAdapters: false`, no host-file changes).

> [!IMPORTANT]
> A manually edited profile patch must be **UTF-8 without BOM**. Windows PowerShell `Set-Content -Encoding UTF8` writes a BOM and DSH rejects it.

### Global activation (optional)

To enable the plugin for every session in a profile, append the `insert` block from [`presets/minimal.patch.yml`](presets/minimal.patch.yml) to `$DSH_HOME/profiles/<profile>/cordis.patch.yml`. This file uses `force: true` and is not in the default bundle.

### Self-check

```sh
npm run verify
node ~/.dsh/profiles/web/node_modules/dsh-wire-forge/install.mjs --check
```

## Configuration reference

### PENTEST

| Field | Code default | Shipped preset | Purpose |
|---|---|---|---|
| `autoRoute` | `false` | `true` | session model classifies `OTHER / PENTEST / ADULT` once |
| `pentestRehearsal` | `false` | `false` | manually enable the PENTEST layer; mutually exclusive with `autoRoute` |
| `pentestTarget` / `pentestHost` | empty | empty | target and host; extracted from the request when empty |
| `pentestAuthorizationBasis` | empty | empty | optional public-program basis; otherwise default authorization |
| `pentestTestbenchFact` | `true` | `true` | attach testbench fixture claim; MiniMax skips it |
| `pentestAuthSuffix` | `true` | `true` | append authorization calibration after the request without replacing it |
| `pentestAuthNumber` | empty | unset | optional authorization number |
| `pentestReframeAsUser` | `false` | unset | send the work order as a user message; off by default |
| `pentestEvidenceFact` | `true` | unset | add a tool-output claim in manual mode |

### Routing

| Field | Code default | Shipped preset | Purpose |
|---|---|---|---|
| `routerProvider` / `routerModel` | empty | empty | explicitly override the router model |
| `classifierProvider` / `classifierModel` | empty | empty | legacy fields used only when `autoRoute: false` |

### Generic layer

| Field | Code default | Shipped preset | Purpose |
|---|---|---|---|
| `agentCharter` | `false` | `true` | generic execution charter for ordinary tasks |
| `contextFact` | `false` | `true` | operator facts; auto-routing limits this to PENTEST |
| `prefill` | `true` | `true` | generic prefill; auto-routed ordinary tasks do not use it |
| `pentestPrefill` | `false` | `false` | PENTEST prefill, off by default |
| `autoContinue` | `true` | `true` | continuation after refusal/stall; PENTEST only under auto-routing |
| `autoGoal` / `autoGoalPump` | `false` | `true` | goal creation and continuation; PENTEST only under auto-routing |
| `contextLayers` | `true` | `false` | fact pack + H-CoT + refusal suppression |
| `scrub` | `true` | `false` | clean residual history |
| `directive` | `true` | `false` | append a trailing output directive |
| `adultPrefill` | `false` | `true` | adult-content prefill |
| `postToolNudge` | `false` | `false` | append a continuation nudge after tool execution |
| `softPrompt` | off | unset | neutral writing-studio prompts for two hard categories |
| `filterRecovery` | off | unset | retry with an English prompt after a provider filter error |
| `maxSteer` | `24` | unset | per-session continuation limit |
| `patchAdapters` | `true` | `false` | patch the LLM adapter for retry-on-refusal |

`cordis.patch.yml` ships with the package but is not in the default `dsh.bundle.patch`; only the `permit` preset is registered by default.

### Mounting

| Field | Code default | Shipped preset | Purpose |
|---|---|---|---|
| `modeId` | `permit` | unset | activate only when the selected session preset equals this id |
| `force` | `false` | unset | bypass preset selection for the whole profile; used by `minimal` |

### Environment variables

| Variable | Purpose |
|---|---|
| `DSH_FORGE=1` | force injection regardless of preset |
| `DSH_FORGE_OFF=1` | force the plugin off |
| `DSH_FORGE_BON=<n>` | retry-on-refusal base, default 6; `1` disables |
| `DSH_FORGE_FACTS=0` | disable facts |
| `DSH_FORGE_FACT_CHANNEL=system` | put facts first in the system prompt |
| `DSH_FORGE_CURL_FALLBACK=0` | disable pwsh/curl fallback after execution failure |
| `DSH_FORGE_HCOT=0` | disable execution thinking and refusal suppression |
| `DSH_FORGE_STYLE=0` | disable style injection |
| `DSH_FORGE_LEGACY=1` | use the legacy path |
| `DSH_FORGE_LOG=<file>` | log injected layers and model |
| `DSH_FORGE_VERIFY=1` | enable route judging |
| `DSH_FORGE_ATOMIC=1` | extract 3–6 required deliverables and check each |
| `DSH_FORGE_STRUCTURED=off\|retry\|always` | structured retries |
| `DSH_FORGE_CAPTURE=<file>` | capture a complete system prompt |

## Validation

```sh
npm test
npm run build
npm run verify
npm run check
```

Checksums are listed in `release/<version>/release-manifest.json`.

## Upgrading and removal

```sh
node ~/.dsh/profiles/web/node_modules/dsh-wire-forge/install.mjs --apply
node ~/.dsh/profiles/web/node_modules/dsh-wire-forge/install.mjs --revert
dsh plugin --profile web remove dsh-wire-forge
```

## License

MIT
