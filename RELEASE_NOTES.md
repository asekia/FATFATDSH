# dsh-wire-forge 1.5.0-rc.3 更新内容

- 修复 native goal 被强制暂停：`permit` 预设不再重复挂载 `@deepseek-ai/dsh-goal-round-driver`。此前 DSH 基础层和预设各有一个 driver，两个实例把对方排队的 goal round 判成竞争消息，随后报 `prompt-rejected`。
- 隔离 web 实例实测：手动 `/goal` 创建后 goal round 正常进入模型；暂停后恢复也会重新进入执行，不再被阻塞。
- 包含 rc.2 的更新：新用户任务重新判定模式；goal 只保存用户原请求，工作单仍只在 wire 层注入。
