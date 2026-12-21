# dsh-wire-forge 1.5.0-rc.1 更新内容

和 FATFAT 相比，新增：

- 自动模式路由：按当前会话模型识别普通任务、渗透任务、成人内容，自动加载对应层。
- PENTEST 层：为渗透任务组装工作单与授权上下文，并接入 goal 续跑。
- 按模型选择 PENTEST 底座：Qwen 使用 v3 + testbench，MiniMax 使用 v3 + 授权依据；其余模型，包括 DeepSeek/Kimi，使用旧 `UNIVERSAL_CHARTER` + testbench。
