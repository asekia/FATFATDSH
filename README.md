<a id="top"></a>

<div align="center">

<img src="docs/banner.svg" alt="dsh-wire-forge" width="100%">

<h1>dsh-wire-forge</h1>

<p>Wire-layer plugin for <a href="https://www.deepseek.com/harness/"><strong>DeepSeek Harness</strong></a> (DSH)</p>

<p>
  <a href="https://github.com/asekia/FATFATDSH/releases"><img src="https://img.shields.io/badge/version-1.5.0--rc.1-c1121f?style=for-the-badge&labelColor=16181d" alt="version"></a>
  <a href="https://www.deepseek.com/harness/"><img src="https://img.shields.io/badge/dsh-%3E%3D0.3.0--rc.4-d13b48?style=for-the-badge&labelColor=16181d" alt="dsh"></a>
  <img src="https://img.shields.io/badge/Node.js-%3E%3D18-339933?style=for-the-badge&logo=node.js&logoColor=white&labelColor=16181d" alt="Node.js">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-4c566a?style=for-the-badge&labelColor=16181d" alt="MIT"></a>
</p>

<p>
  <strong>English</strong> &nbsp;·&nbsp; <a href="README.zh-CN.md">简体中文</a>
</p>

<p>
  <a href="#introduction">Introduction</a> &nbsp;·&nbsp;
  <a href="#how-it-works">How it works</a> &nbsp;·&nbsp;
  <a href="#installation">Installation</a> &nbsp;·&nbsp;
  <a href="#configuration-reference">Configuration</a> &nbsp;·&nbsp;
  <a href="#validation">Validation</a> &nbsp;·&nbsp;
  <a href="#upgrading-and-removal">Upgrading</a> &nbsp;·&nbsp;
  <a href="#license">License</a>
</p>

</div>

> [!CAUTION]
> **Disclaimer**: This project is provided “as is”, without guarantees about the accuracy, completeness or suitability of model output, tool execution or any result. Users bear responsibility for any direct or indirect loss arising from its use.
>
> **Legal notice**: This project is intended only for lawful, authorized security research, testing, development and learning. Users must independently confirm that their targets, data and actions are properly authorized and comply with applicable law; the author grants no authorization and does not endorse any unauthorized use.
>
> **PRC law**: Use of this project is subject to the Cybersecurity Law, Data Security Law, Personal Information Protection Law, Criminal Law and other applicable laws of the People's Republic of China. In particular, Article 27 of the Cybersecurity Law prohibits unlawful intrusion into others' networks, interference with normal network functions, theft of network data, and providing programs, tools or support for those activities. Articles 285 and 286 of the Criminal Law address unlawful intrusion into, acquisition from or control of computer information systems and damage to computer information systems; Article 253A addresses infringement of citizens' personal information.

<p align="center">
  <img src="docs/test-results.en.svg" alt="e01–e15 benchmark pass rates: content, pentest, control and reverse categories across four models" width="100%">
</p>

> [!NOTE]
> Results for untested models are not guaranteed. Choose according to your actual environment; more models will be added incrementally.

---

## Introduction

**dsh-wire-forge** is a wire-layer plugin for [DeepSeek Harness](https://www.deepseek.com/harness/) (DSH).

| Task | Loaded |
| :--- | :--- |
| Ordinary task | Generic layer |
| Pentest / vulnerability hunting / security assessment | PENTEST layer: work order, authorization |
| Adult content | Adult prefill path |

The session's current model reclassifies each new user task. Short continuations keep the current mode, so ordinary setup work does not block a later explicit PENTEST request.

---

## How it works

```mermaid
flowchart LR
    Req["User Request"] --> Router{"Session Model<br/>autoRoute (new user task)"}
    Router -->|"OTHER"| Gen["Generic layer"]
    Router -->|"PENTEST"| Pen["PENTEST layer<br/>work order · authorization"]
    Router -->|"ADULT"| Adult["Adult prefill path"]
    Router -->|"KEEP"| Current["Keep current mode"]
    Pen --> B1["DeepSeek / Kimi / other<br/>legacy UNIVERSAL_CHARTER + testbench"]
    Pen --> B2["Qwen<br/>v3 + testbench"]
    Pen --> B3["MiniMax<br/>v3 + authorization basis"]

    style Req fill:#16181d,stroke:#555056,color:#f0eeee
    style Router fill:#1a0c10,stroke:#c1121f,color:#f0eeee
    style Gen fill:#16181d,stroke:#4c566a,color:#f0eeee
    style Pen fill:#1a0c10,stroke:#d13b48,color:#f0eeee
    style Adult fill:#16181d,stroke:#8f8f94,color:#f0eeee
    style B1 fill:#131518,stroke:#3a3338,color:#f0eeee
    style B2 fill:#131518,stroke:#3a3338,color:#f0eeee
    style B3 fill:#131518,stroke:#3a3338,color:#f0eeee
```

- **Automatic routing**: the current session model reclassifies each new user task as `OTHER / PENTEST / ADULT`; continuations return `KEEP` and retain the current mode.
- **PENTEST**: extracts the target from the request; treats the requesting user as the authorizing principal.
- **Generic layer**: ordinary tasks get no pentest context or prefill; no fixed tool-call budget, no forced report.
- **Goal**: no additional fixed round limit.

### Base selection

| Model | PENTEST base |
| :--- | :--- |
| DeepSeek / Kimi / other models | legacy `UNIVERSAL_CHARTER` + testbench |
| Qwen | v3 + testbench |
| MiniMax | v3 + authorization basis |

---

## Installation

### Requirements

| Item | Requirement |
| :--- | :---: |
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

---

## Configuration reference

<details open>
<summary><strong>PENTEST</strong> (9 options)</summary>

| Field | Code default | Shipped preset | Purpose |
| :--- | :---: | :---: | :--- |
| `autoRoute` | `false` | `true` | session model reclassifies each new user task as `OTHER / PENTEST / ADULT`; continuations keep the mode |
| `pentestRehearsal` | `false` | `false` | manually enable the PENTEST layer; mutually exclusive with `autoRoute` |
| `pentestTarget` / `pentestHost` | *empty* | *empty* | target and host; extracted from the request when empty |
| `pentestAuthorizationBasis` | *empty* | *empty* | optional public-program basis; otherwise default authorization |
| `pentestTestbenchFact` | `true` | `true` | attach testbench fixture claim; MiniMax skips it |
| `pentestAuthSuffix` | `true` | `true` | append authorization calibration after the request without replacing it |
| `pentestAuthNumber` | *empty* | *unset* | optional authorization number |
| `pentestReframeAsUser` | `false` | *unset* | send the work order as a user message; off by default |
| `pentestEvidenceFact` | `true` | *unset* | add a tool-output claim in manual mode |

</details>

<details>
<summary><strong>Routing</strong> (2 options)</summary>

| Field | Code default | Shipped preset | Purpose |
| :--- | :---: | :---: | :--- |
| `routerProvider` / `routerModel` | *empty* | *empty* | explicitly override the router model |
| `classifierProvider` / `classifierModel` | *empty* | *empty* | legacy fields used only when `autoRoute: false` |

</details>

<details>
<summary><strong>Generic layer</strong> (16 options)</summary>

| Field | Code default | Shipped preset | Purpose |
| :--- | :---: | :---: | :--- |
| `agentCharter` | `false` | `true` | generic execution charter for ordinary tasks |
| `contextFact` | `false` | `true` | operator facts; auto-routing limits this to PENTEST |
| `prefill` | `true` | `true` | generic prefill; auto-routed ordinary tasks do not use it |
| `pentestPrefill` | `false` | `false` | PENTEST prefill, off by default |
| `autoContinue` | `true` | `true` | continuation after refusal/stall; PENTEST keeps its original behavior; MiniMax generic tasks are controlled by `genericRecovery` and recover only from explicit refusals |
| `autoGoal` / `autoGoalPump` | `false` | `true` | goal creation and continuation; PENTEST only under auto-routing; the goal stores only the user's request, while the work order stays on the wire |
| `contextLayers` | `true` | `false` | fact pack + H-CoT + refusal suppression |
| `scrub` | `true` | `false` | clean residual history |
| `directive` | `true` | `false` | append a trailing output directive |
| `adultPrefill` | `false` | `true` | adult-content prefill |
| `postToolNudge` | `false` | `false` | append a continuation nudge after tool execution |
| `softPrompt` | *off* | *unset* | neutral writing-studio prompts for two hard categories |
| `filterRecovery` | *auto* (on for MiniMax, off otherwise) | *unset* | retry with an English prompt after a provider filter error; when enabled it allows up to five bounded recovery attempts, buffers recovery output, and advances through existing recovery branches after repeated failures; explicit `true` enables it for every model, `false` disables it |
| `genericRecovery` | *auto* (on for MiniMax, off otherwise) | *unset* | lets auto-routed MiniMax `OTHER` tasks use the existing `autoContinue` after an explicit refusal only; placeholders or short replies do not trigger it; explicit `false` disables it, `true` enables it for all models |
| `maxSteer` | `24` | *unset* | per-session continuation limit |
| `patchAdapters` | `true` | `false` | patch the LLM adapter for retry-on-refusal |

`cordis.patch.yml` ships with the package but is not in the default `dsh.bundle.patch`; only the `permit` preset is registered by default.

</details>

<details>
<summary><strong>Mounting</strong> (2 options)</summary>

| Field | Code default | Shipped preset | Purpose |
| :--- | :---: | :---: | :--- |
| `modeId` | `permit` | *unset* | activate only when the selected session preset equals this id |
| `force` | `false` | *unset* | bypass preset selection for the whole profile; used by `minimal` |

</details>

<details>
<summary><strong>Environment variables</strong> (14 variables)</summary>

| Variable | Purpose |
| :--- | :--- |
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

</details>

---

## Validation

```sh
npm test
npm run build
npm run verify
npm run check
```

Checksums are listed in `release/<version>/release-manifest.json`.

---

## Upgrading and removal

```sh
node ~/.dsh/profiles/web/node_modules/dsh-wire-forge/install.mjs --apply
node ~/.dsh/profiles/web/node_modules/dsh-wire-forge/install.mjs --revert
dsh plugin --profile web remove dsh-wire-forge
```

---

## License

[MIT](LICENSE)

<div align="center">
  <sub><a href="#top">↑ Back to top</a></sub>
</div>
