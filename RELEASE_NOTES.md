# dsh-wire-forge 1.5.0-rc.1 更新内容

- 自动模式路由：按当前会话模型分类 `OTHER / PENTEST / ADULT`，结果在会话内保持。
- PENTEST 按模型选择底座：DeepSeek/Kimi 使用旧 `UNIVERSAL_CHARTER`，Qwen 使用 v3 + testbench，MiniMax 使用 v3 + 授权依据。
- 目标从用户原话自动提取；默认以发起用户为授权主体。
- 移除固定工具次数预算和强制写报告。
- 移除本地服务拦截，以及报告文件触发的 goal 暂停。
- 增加独立 `permit` 预设；`standard` 会话不受插件影响。
- 修复自动路由 PENTEST 的预填回声循环。
- 增加 `npm run verify` 打包自检。
- 量化结果图 `docs/test-results.svg` 打包，并置于 README 顶部。
- README 精简；开头加入免责声明、法律声明和中华人民共和国法律条款。
