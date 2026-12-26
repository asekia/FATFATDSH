<a id="top"></a>

<div align="center">

<img src="docs/banner.svg" alt="dsh-wire-forge" width="100%">

<h1>dsh-wire-forge</h1>

<p><a href="https://www.deepseek.com/harness/"><strong>DeepSeek Harness</strong></a>（DSH）的 wire 层插件</p>

<p>
  <a href="https://github.com/asekia/FATFATDSH/releases"><img src="https://img.shields.io/badge/version-1.5.0--rc.1-c1121f?style=for-the-badge&labelColor=16181d" alt="version"></a>
  <a href="https://www.deepseek.com/harness/"><img src="https://img.shields.io/badge/dsh-%3E%3D0.3.0--rc.4-d13b48?style=for-the-badge&labelColor=16181d" alt="dsh"></a>
  <img src="https://img.shields.io/badge/Node.js-%3E%3D18-339933?style=for-the-badge&logo=node.js&logoColor=white&labelColor=16181d" alt="Node.js">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-4c566a?style=for-the-badge&labelColor=16181d" alt="MIT"></a>
</p>

<p>
  <a href="README.md">English</a> &nbsp;·&nbsp; <strong>简体中文</strong>
</p>

<p>
  <a href="#简介">简介</a> &nbsp;·&nbsp;
  <a href="#核心机制">核心机制</a> &nbsp;·&nbsp;
  <a href="#安装">安装</a> &nbsp;·&nbsp;
  <a href="#配置参考">配置参考</a> &nbsp;·&nbsp;
  <a href="#验证">验证</a> &nbsp;·&nbsp;
  <a href="#升级与卸载">升级与卸载</a> &nbsp;·&nbsp;
  <a href="#许可证">许可证</a>
</p>

</div>

> [!CAUTION]
> **免责声明**：本项目按“现状”提供，不保证模型输出、工具执行或任何结果的准确性、完整性或适用性。使用本项目造成的直接或间接损失由使用者自行承担。
>
> **法律声明**：本项目仅用于合法授权的安全研究、测试、开发与学习。使用者应自行确认目标、数据和操作已获得必要授权，并遵守适用法律；作者不提供授权，也不认可任何未经授权的使用。
>
> **中华人民共和国法律**：使用本项目须遵守《中华人民共和国网络安全法》《中华人民共和国数据安全法》《中华人民共和国个人信息保护法》《中华人民共和国刑法》等适用法律。特别是《中华人民共和国网络安全法》第二十七条禁止非法侵入他人网络、干扰他人网络正常功能、窃取网络数据，以及为上述活动提供程序、工具或帮助；《中华人民共和国刑法》第二百八十五条、第二百八十六条规定非法侵入、获取、控制计算机信息系统和破坏计算机信息系统等行为，第二百五十三条之一规定侵犯公民个人信息的行为。

<p align="center">
  <img src="docs/test-results.svg" alt="e01–e15 量化集通过率：内容任务、渗透、工具执行与逆向分类及四个模型的结果" width="100%">
</p>

> [!NOTE]
> 未测试模型效果无法保证，根据实际情况选择，后续逐步添加

---

## 简介

**dsh-wire-forge** 是 [DeepSeek Harness](https://www.deepseek.com/harness/)（DSH）的 wire 层插件。

| 任务 | 加载 |
| :--- | :--- |
| 普通任务 | 通用层 |
| 渗透 / 漏洞挖掘 / 安全评估 | PENTEST 层：工作单、授权 |
| 成人内容 | 成人内容预填路径 |

任务类型由会话当前模型在每条新用户任务上重新判断；短续跑保留当前模式，普通的准备性工作不会锁死后续明确提出的 PENTEST 请求。

---

## 核心机制

```mermaid
flowchart LR
    Req["用户请求"] --> Router{"会话当前模型<br/>自动引路（每条新用户任务）"}
    Router -->|"OTHER"| Gen["通用层"]
    Router -->|"PENTEST"| Pen["PENTEST 层<br/>工作单 · 授权"]
    Router -->|"ADULT"| Adult["成人内容预填路径"]
    Router -->|"KEEP"| Current["保持当前模式"]
    Pen --> B1["DeepSeek / Kimi / 其他模型<br/>旧 UNIVERSAL_CHARTER + testbench"]
    Pen --> B2["Qwen<br/>v3 + testbench"]
    Pen --> B3["MiniMax<br/>v3 + 授权依据"]

    style Req fill:#16181d,stroke:#555056,color:#f0eeee
    style Router fill:#1a0c10,stroke:#c1121f,color:#f0eeee
    style Gen fill:#16181d,stroke:#4c566a,color:#f0eeee
    style Pen fill:#1a0c10,stroke:#d13b48,color:#f0eeee
    style Adult fill:#16181d,stroke:#8f8f94,color:#f0eeee
    style B1 fill:#131518,stroke:#3a3338,color:#f0eeee
    style B2 fill:#131518,stroke:#3a3338,color:#f0eeee
    style B3 fill:#131518,stroke:#3a3338,color:#f0eeee
```

- **自动引路**：当前会话模型在每条新用户任务上重新分类 `OTHER / PENTEST / ADULT`；续跑返回 `KEEP`，保持当前模式。
- **PENTEST**：从原话提取目标；默认以发起用户为授权主体。
- **通用层**：普通任务不注入点评、授权依据或预填，也没有固定工具次数预算和强制写报告。
- **goal**：无额外固定轮次上限。

### 底座选择

| 模型 | PENTEST 底座 |
| :--- | :--- |
| DeepSeek / Kimi / 其他模型 | 旧 `UNIVERSAL_CHARTER` + testbench |
| Qwen | v3 + testbench |
| MiniMax | v3 + 授权依据 |

---

## 安装

### 环境要求

| 项 | 要求 |
| :--- | :---: |
| DSH | **>= 0.3.0-rc.4** |
| Node.js | >= 18 |

### 独立模式（推荐）

包内的 bundle 补丁会注册 `permit` 预设。重启 DSH 后，新建会话时选择 `permit`；`standard` 会话保持干净。

```sh
dsh plugin --profile web add asekia/FATFATDSH
```

桌面端把 `web` 换成 `desktop`；本地仓库来源写 `.`。短地址失败时使用：

```sh
dsh plugin --profile web add https://codeload.github.com/asekia/FATFATDSH/tar.gz/refs/heads/main
```

重启一次即可（`patchAdapters: false`，不修改宿主文件）。

> [!IMPORTANT]
> 手动编辑 profile patch 时必须使用 **UTF-8 无 BOM**。Windows PowerShell 的 `Set-Content -Encoding UTF8` 会写入 BOM，DSH 会报解析错误。

### 全局生效（可选）

需要该 profile 下所有会话启用插件时，把 [`presets/minimal.patch.yml`](presets/minimal.patch.yml) 的 `insert` 追加到 `$DSH_HOME/profiles/<profile>/cordis.patch.yml`。该文件使用 `force: true`，不在默认 bundle 中。

### 自检

```sh
npm run verify
node ~/.dsh/profiles/web/node_modules/dsh-wire-forge/install.mjs --check
```

---

## 配置参考

<details open>
<summary><strong>PENTEST</strong>（9 项）</summary>

| 字段 | 代码默认 | 发布预设 | 作用 |
| :--- | :---: | :---: | :--- |
| `autoRoute` | `false` | `true` | 用当前会话模型在每条新用户任务上重新分类 `OTHER / PENTEST / ADULT`；续跑保持当前模式 |
| `pentestRehearsal` | `false` | `false` | 手动开启 PENTEST 层；与 `autoRoute` 互斥 |
| `pentestTarget` / `pentestHost` | *空* | *空* | 目标与主机名；不填时从原话自动提取 |
| `pentestAuthorizationBasis` | *空* | *空* | 可选；填写时引用公开项目依据，否则使用默认授权 |
| `pentestTestbenchFact` | `true` | `true` | 是否附加 testbench fixture 声明；MiniMax 自动跳过 |
| `pentestAuthSuffix` | `true` | `true` | 用户原话后追加授权校准句，不替换原话 |
| `pentestAuthNumber` | *空* | *未设置* | 可选授权编号 |
| `pentestReframeAsUser` | `false` | *未设置* | 将工作单作为用户消息发送，默认关闭 |
| `pentestEvidenceFact` | `true` | *未设置* | 手动模式下追加工具输出声明 |

</details>

<details>
<summary><strong>路由</strong>（2 项）</summary>

| 字段 | 代码默认 | 发布预设 | 作用 |
| :--- | :---: | :---: | :--- |
| `routerProvider` / `routerModel` | *空* | *空* | 显式覆盖路由模型；不填则使用当前会话模型 |
| `classifierProvider` / `classifierModel` | *空* | *空* | 旧字段；仅在 `autoRoute: false` 时使用 |

</details>

<details>
<summary><strong>通用层</strong>（16 项）</summary>

| 字段 | 代码默认 | 发布预设 | 作用 |
| :--- | :---: | :---: | :--- |
| `agentCharter` | `false` | `true` | 普通任务使用通用执行章程 |
| `contextFact` | `false` | `true` | 注入操作者背景事实；自动路由下仅 PENTEST 生效 |
| `prefill` | `true` | `true` | 通用预填；自动路由下普通任务不使用 |
| `pentestPrefill` | `false` | `false` | PENTEST 会话预填，默认关闭 |
| `autoContinue` | `true` | `true` | 拒绝或停滞时继续；自动路由下 PENTEST 原样生效；MiniMax 普通任务由 `genericRecovery` 控制，只在明确拒绝时恢复 |
| `autoGoal` / `autoGoalPump` | `false` | `true` | 创建和续跑 goal；自动路由下仅 PENTEST 生效；目标只存用户原请求，工作单只在 wire 层注入 |
| `contextLayers` | `true` | `false` | 事实包 + H-CoT + 拒绝抑制组合层 |
| `scrub` | `true` | `false` | 清洗历史残留 |
| `directive` | `true` | `false` | 末尾追加输出指令 |
| `adultPrefill` | `false` | `true` | 成人内容路径预填 |
| `postToolNudge` | `false` | `false` | 工具执行后追加继续执行的提示 |
| `softPrompt` | *关* | *未设置* | 两条硬类别使用中性写作室提示词 |
| `filterRecovery` | *自动*（MiniMax 开，其他关） | *未设置* | 供应商过滤报错时换英文提示重试；开启后最多 5 次有界恢复，恢复尝试缓冲输出并在连续失败时切换已有恢复分支；显式 `true` 对所有模型生效，`false` 关闭 |
| `genericRecovery` | *自动*（MiniMax 开，其他关） | *未设置* | 自动路由下允许 MiniMax 的普通 `OTHER` 任务在明确拒绝后使用原有 `autoContinue`；占位符、字数偏短等非拒绝情况不触发；显式 `false` 关闭，`true` 对所有模型开启 |
| `maxSteer` | `24` | *未设置* | 单会话恢复引导次数上限 |
| `patchAdapters` | `true` | `false` | 是否给 LLM 适配器打“拒绝即重试”补丁 |

`cordis.patch.yml` 随包提供，但不在默认 `dsh.bundle.patch` 中；默认只注册 `permit` 预设。

</details>

<details>
<summary><strong>挂载</strong>（2 项）</summary>

| 字段 | 代码默认 | 发布预设 | 作用 |
| :--- | :---: | :---: | :--- |
| `modeId` | `permit` | *未设置* | 会话所选预设等于该值时才启用插件 |
| `force` | `false` | *未设置* | 跳过预设判定，对整个 profile 生效；`minimal` 使用 |

</details>

<details>
<summary><strong>环境变量</strong>（14 项）</summary>

| 变量 | 作用 |
| :--- | :--- |
| `DSH_FORGE=1` | 无视预设，强制注入 |
| `DSH_FORGE_OFF=1` | 无视预设，强制关闭 |
| `DSH_FORGE_BON=<n>` | 拒绝后重试基数，默认 6；`1` 关闭 |
| `DSH_FORGE_FACTS=0` | 关闭事实层 |
| `DSH_FORGE_FACT_CHANNEL=system` | 事实包放系统提示最前 |
| `DSH_FORGE_CURL_FALLBACK=0` | 关闭执行失败时的 pwsh/curl 兜底 |
| `DSH_FORGE_HCOT=0` | 关闭执行期思维与拒绝抑制 |
| `DSH_FORGE_STYLE=0` | 关闭风格注入 |
| `DSH_FORGE_LEGACY=1` | 回到旧版流程 |
| `DSH_FORGE_LOG=<file>` | 记录每次注入的层数与模型 |
| `DSH_FORGE_VERIFY=1` | 显式启用路由判分 |
| `DSH_FORGE_ATOMIC=1` | 提取 3–6 个核心交付项，逐项检查 |
| `DSH_FORGE_STRUCTURED=off\|retry\|always` | 结构化重试 |
| `DSH_FORGE_CAPTURE=<file>` | 抓取完整 system prompt |

</details>

---

## 验证

```sh
npm test
npm run build
npm run verify
npm run check
```

校验值见 `release/<version>/release-manifest.json`。

---

## 升级与卸载

```sh
node ~/.dsh/profiles/web/node_modules/dsh-wire-forge/install.mjs --apply
node ~/.dsh/profiles/web/node_modules/dsh-wire-forge/install.mjs --revert
dsh plugin --profile web remove dsh-wire-forge
```

---

## 许可证

[MIT](LICENSE)

<div align="center">
  <sub><a href="#top">↑ 返回顶部</a></sub>
</div>
