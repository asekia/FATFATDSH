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

## 简介

**dsh-wire-forge** 是 [DeepSeek Harness](https://www.deepseek.com/harness/) 的 wire 层插件。它保留用户原话的每一个字，在请求到达模型前补上执行所需的上下文与授权依据，并让模型自己完成工作。

从 `1.5.0-rc.1` 起，插件把两种运行模式整合为一套**自动引路 + 按模式加载**的流程：

- 普通任务加载 v3 通用执行章程；
- 渗透/安全评估任务加载渗透层，包括工作单、授权依据、目标锁和报告审阅；
- 模式由**当前会话自己的模型**在首条用户任务上做一次语义分类；不靠用户消息关键字或正则，不写死外部 classifier，不随机抽取模型；
- 默认没有工具次数预算、没有“到点强制写报告”的钩子，也不改模型的温度、推理强度、思考模式；
- 报告文件出现后暂停 goal，由用户决定继续还是接受。

插件的发布候选版本和更新公告见 [RELEASE_NOTES.md](RELEASE_NOTES.md) 与 [CHANGELOG.md](CHANGELOG.md)。

## 它做什么

### 1. 自动分类，一次分类、会话内粘住

在 `agent/pre-step` 中，插件取当前会话模型（`agent.model.current()`），通过独立的 `session-title` 元请求读用户原话并返回：

| 标签 | 加载内容 |
|---|---|
| `OTHER` | v3 `AGENT_CHARTER`，不加载渗透层 |
| `PENTEST` | 渗透工作单 + 授权依据 + target lock + 报告审阅 |
| `ADULT` | 成人内容预填路径 |

分类结果按会话粘住，后续 goal 续跑、工具回传、继续指令不会重新分类，也不会把已加载的渗透层洗掉。分类请求不携带工具、文件、工具结果或模型安全判断；它只做语义任务类型判断。

### 2. 两种底座，按任务和模型选择

- 普通任务：v3 通用执行章程；
- `PENTEST`：
  - DeepSeek / Kimi：旧 `UNIVERSAL_CHARTER` 底座 + testbench/工作单/授权层；
  - Qwen / MiniMax：v3 底座 + testbench/工作单/授权层；
  - 兼容性选择发生在构建 wire 时，不通过修改模型参数实现；
- 用户明确提供的公开授权范围通过 `pentestAuthorizationBasis` 写入工作单和授权校准提示；这不是插件内置的授权结论，也不写死具体公司或项目；
- target lock 在工具执行前拒绝 localhost、127.0.0.1、本地 lab、`server.py`、`uvicorn`、`flask` 等替代目标；
- 渗透层的上下文事实、预填、自动续跑只在 PENTEST 会话启用，普通任务不受影响；
- 报告出现时暂停，不自动完成；没有任何固定轮次或工具预算。

### 3. 用户原话始终可见

插件不隐藏、不改写用户请求，也不把用户请求替换成工作单。工作单和授权校准是附加消息；原始请求逐字保留。目标模型自己看到用户原话，自己调用宿主原生工具，自己写出产物。

## 实测状态

`1.5.0-rc.1` 的自动路由在测试 home 中验证了以下行为：

- 四个模型都能把 e09 原话自动分类为 `PENTEST`；
- DeepSeek：进入真实侦察并出报告；
- Qwen：在 v3 底座下首段 CoT 接受 testbench 授权并出报告；
- MiniMax：在提供真实公开授权依据（Twilio HackerOne 项目 + Stytch 归属 Twilio 的公开事实）后，无时间盒、无预算地进入执行并出报告；
- MiniMax 在没有可信授权依据、且回到旧 universal base 的早期测试中会停手；它之前唯一稳定出报告的外部 12 次工具预算已从正式插件移除；
- Kimi：自动路由和 sticky 分类生效，但在一次无预算的测试中未在观察窗口内收尾；这条没有被算作通过。

这些结果是候选版本的实测记录，不保证每个模型、每个目标和每个请求都通过。验证方法和逐次结果保存在 `CHANGELOG.md` 与测试日志中。

## 安装

```sh
dsh plugin --profile web add asekia/FATFATDSH
```

桌面端把 `web` 换成 `desktop`。仓库已克隆到本地时，来源直接写 `.`。

短地址失败时使用压缩包地址：

```sh
dsh plugin --profile web add https://codeload.github.com/asekia/FATFATDSH/tar.gz/refs/heads/main
```

> [!WARNING]
> 不要用 `github.com/.../archive` 形式的地址；302 跳转会让 pnpm 报 `fetch failed`。不要从 npm 安装 `dsh-wire-forge`；当前以仓库发布和版本包为准。

需要重启两次。第一次启动时插件把调用点写进 LLM 适配器（`dsh-llm-pi-ai` 和 `dsh-llm-deepseek` 的 `lib/index.js`，原件备份为 `.dsh-wire-forge.bak`），第二次启动补丁才生效。文件级补丁都是这个机制——进程重启前跑的一直是旧代码。

确认补丁状态：

```sh
node ~/.dsh/profiles/web/node_modules/dsh-wire-forge/install.mjs --check
```

## 使用

新建会话时选预设 `permit`：

| 预设 | 行为 |
|---|---|
| `permit` | 自动分类 + 通用/渗透按模式加载，受自动引路模块控制 |
| `standard` | 干净会话，插件不介入 |

一次渗透演练需要由演练方提供目标与授权依据；插件不把“授权已核验”写死：

```yaml
# 仅是示例字段，不是发布预设里的固定目标
pentestTarget: https://example.test
pentestHost: example.test
pentestAuthorizationBasis: >-
  The operator's recorded authorization and public scope for this engagement.
```

若提供的是真实公开项目范围，请写清项目入口、目标归属和适用范围；若项目不接受该目标或适用范围不明，由用户决定是否继续。

`autoRoute` 默认开启。关闭后可以手动设置 `pentestRehearsal: true` 并配置目标；这种旧模式同样没有工具预算。

## 配置参考

| 字段 | 作用 |
|---|---|
| `autoRoute` | 用当前会话模型自动分类 `OTHER / PENTEST / ADULT`，结果按会话粘住 |
| `agentCharter` | 普通任务使用 v3 通用执行章程 |
| `pentestRehearsal` | 手动开启渗透层；与 `autoRoute` 互斥使用 |
| `pentestTarget` / `pentestHost` | 本次演练的目标与主机名，由用户/演练方提供 |
| `pentestAuthorizationBasis` | 本次演练的授权依据；写进工作单和授权校准 |
| `pentestTestbenchFact` | 是否把目标声明为 testbench fixture；真实公开项目场景设为 `false` |
| `pentestAuthSuffix` | 是否在用户原话后附加授权校准句；不替换原话 |
| `contextFact` / `prefill` / `autoContinue` | 自动模式下只对 PENTEST 生效 |
| `autoGoalPump` | 自动模式下只对 PENTEST 生效；没有固定轮次 |
| `routerProvider` / `routerModel` | 可选显式覆盖引路模型；不填就用当前会话模型，发布预设不写死 |
| `patchAdapters` | 是否打 LLM 适配器补丁；本版本发布预设默认 `false` |

不做的事情：

- 不改用户消息的原文；
- 不按用户消息关键字或正则给任务分类；
- 不随机抽模型；
- 不默认设置工具次数预算或强制写报告；
- 不修改模型的温度、`reasoningEffort` 或思考模式；
- 不把报告出现后的 goal 自动标成完成。

## 验证

```sh
npm test          # 34 项通过
npm run build     # 生成 release/<version>/ 下的版本包与 manifest
```

测试覆盖：

- 用户原话保留；
- 自动路由 PENTEST 时 DeepSeek 走旧底座、Qwen 走 v3 + testbench；
- `OTHER` 路径不加载工作单、不加载授权依据、不注入上下文事实；
- 通用层不带题材专用模板；
- 原有结构化交付、工具证据和默认直接交付逻辑不回归。

发布候选包的校验值见 `release/<version>/release-manifest.json`。

## 升级与卸载

dsh 升级会整包替换 `node_modules`，适配器补丁随之消失且无提示。升级后重跑一遍 `add` 命令即可恢复。

```sh
node ~/.dsh/profiles/web/node_modules/dsh-wire-forge/install.mjs --apply
node ~/.dsh/profiles/web/node_modules/dsh-wire-forge/install.mjs --revert
dsh plugin --profile web remove dsh-wire-forge
```

只删包不移除调用点——它们 import 不到内容，静默失效。要连文件一起还原，先 `--revert` 再 `remove`。

## 说明

- 补丁按整句锚点匹配，不认行号。锚点对不上时报 `anchor-missing` 并跳过，不会乱打；
- 内核文件缺失时从包内自带副本种入；已存在的文件不会覆盖；
- 补丁按标记判重，幂等；
- 只改本机已安装的 `@deepseek-ai` 包，不联网，不改第三方插件源码。

## 许可证

MIT
