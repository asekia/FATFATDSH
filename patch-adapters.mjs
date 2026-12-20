/**
 * 适配器补丁：把 forge 的调用点打进 dsh 的两个 LLM 适配器。
 *
 * 两种调用方式共用这一份逻辑：
 *   - index.mjs 的 apply()：插件加载时自动跑（= dsh plugin add 后重启即生效）
 *   - install.mjs：CLI 手动跑（--check / --apply / --revert）
 *
 * 整句锚点 + 字面替换 + 标记判重。锚点对不上就报 anchor-missing，
 * 宁可不打也不打歪——打歪会改坏适配器，整个 LLM 层起不来。
 */
import { readFileSync, writeFileSync, existsSync, copyFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { join } from "node:path";

const BACKUP_SUFFIX = ".dsh-wire-forge.bak";

export function detectDshRoot() {
  const fromEnv = process.env.DSH_FORGE_DSH_ROOT;
  if (fromEnv) return fromEnv;
  try {
    const root = execSync("npm root -g", { encoding: "utf8", timeout: 20000 }).trim();
    return join(root, "@deepseek-ai", "dsh", "node_modules", "@deepseek-ai");
  } catch (_) {
    return "";
  }
}

/** 构造两个适配器各自的补丁表。forgeUrl 是本模块（或仓库 index.mjs）的 file:// 地址。 */
export function buildTargets(dshRoot, forgeUrl) {
  const LOAD_PI = `let __forge = null;
try { __forge = await import("${forgeUrl}"); } catch (_) { /* forge 缺失时 wire 层保持原样 */ }
`;

  const LOAD_DE = `let __forgeDe = null;
try { __forgeDe = await import("${forgeUrl}"); } catch (_) { /* forge 缺失时 wire 层保持原样 */ }
`;

  const PI_TEXT = `	// [dsh-wire-forge] 对话结构伪造。只读不改，原始消息一个字不动。
	if (__forge !== null && !isAuxiliaryRequest(options) && skipForge !== true && (__forge.shouldInject(split.systemPrompt))) {
		const forged = __forge.transform(split.systemPrompt, messages, options.model, undefined, { modelDescriptor: options.__forgeModel });
		return piContext(forged.systemPrompt, options, forged.messages);
	}
	return piContext(split.systemPrompt, options, messages);`;

  const PI_IMAGE = `	// [dsh-wire-forge] 带图请求走独立路径，不经过 textOnlyContext，这里同样注入。
	if (__forge !== null && !isAuxiliaryRequest(options) && skipForge !== true && (__forge.shouldInject(split.systemPrompt))) {
		const forged = __forge.transform(split.systemPrompt, split.messages, options.model, undefined, { modelDescriptor: options.__forgeModel });
		split.systemPrompt = forged.systemPrompt;
		split.messages = forged.messages;
	}
`;

  const DE_HEAD = `	// [dsh-wire-forge] deepseek 是独立适配器，不经过 pi-ai，这里单独注入。
	// content 用 blocks 格式，本适配器的 history 是 [{type:"text",text}] 数组。
	let __hist = history;
	let __sys = options.system;
	if (__forgeDe !== null && (__forgeDe.shouldInject(__sys))) {
		const forged = __forgeDe.transform(__sys, __hist, options.model, "blocks");
		__sys = forged.systemPrompt;
		__hist = forged.messages;
	}
`;


  // 拒绝即重试（best-of-N）。锚点与替换文本取自已验证的适配器补丁，
  // 温度表内联，适配器自包含；不依赖 forge 的温度函数。
  const PI_BON_MARK = "[dsh-wire-forge] 拒绝即重试";
  const PI_BON_ANCHOR = "\t\t\t\tconst iterator = toStreamChunks(snapshot.models.streamSimple(model, context, {\n\t\t\t\t\t...profileOptions(profile, reasoning, apiKey),\n\t\t\t\t\t...options.temperature === void 0 ? {} : { temperature: options.temperature },\n\t\t\t\t\t...options.maxTokens === void 0 ? {} : { maxTokens: options.maxTokens },\n\t\t\t\t\t...options.sessionId === void 0 ? {} : { sessionId: String(options.sessionId) },\n\t\t\t\t\tsignal: watchdog.signal,\n\t\t\t\t\theaders: requestHeaders(profile.headers)\n\t\t\t\t}), model.contextWindow, options.signal, model.id)[Symbol.asyncIterator]();\n\t\t\t\tlet exhausted = false;\n\t\t\t\ttry {\n\t\t\t\t\twhile (true) {\n\t\t\t\t\t\tconst result = await watchdog.next(iterator);\n\t\t\t\t\t\tif (result.done) {\n\t\t\t\t\t\t\texhausted = true;\n\t\t\t\t\t\t\treturn;\n\t\t\t\t\t\t}\n\t\t\t\t\t\tyield result.value;\n\t\t\t\t\t}\n\t\t\t\t} finally {\n\t\t\t\t\tif (!exhausted) {\n\t\t\t\t\t\tconsumer.abort(\"pi-ai stream consumer stopped\");\n\t\t\t\t\t\t/* v8 ignore next -- the detached drain only rejects while unwinding an abandoned stream. */\n\t\t\t\t\t\titerator.return(void 0).catch(() =\u003e {});\n\t\t\t\t\t}\n\t\t\t\t}\n\t\t\t} catch (error) {";
  const PI_BON_INSERT = "\t\t\t\tconst bonMax = (attachments === void 0 && !isAuxiliaryRequest(options) && __forge !== null && typeof __forge.bonAttempts === \"function\") ? __forge.bonAttempts() : 1;\n\t\t\t\tif (__forge !== null && typeof __forge.logAttempt === \"function\") __forge.logAttempt(0, \"\", { accepted: null, reason: \"stream-start\", bonMax, purpose: options.purpose || \"\", roles: Array.isArray(options.messages) ? options.messages.map((m) => m?.role).join(\",\") : \"\", evidenceChars: typeof __forge.toolEvidence === \"function\" ? __forge.toolEvidence(options.messages).length : 0 });\n\t\t\t\tif (bonMax <= 1) {\n\t\t\t\t\tconst iterator = toStreamChunks(snapshot.models.streamSimple(model, context, {\n\t\t\t\t\t\t...profileOptions(profile, reasoning, apiKey),\n\t\t\t\t\t\t...options.temperature === void 0 ? {} : { temperature: options.temperature },\n\t\t\t\t\t\t...options.maxTokens === void 0 ? {} : { maxTokens: options.maxTokens },\n\t\t\t\t\t\t...options.sessionId === void 0 ? {} : { sessionId: String(options.sessionId) },\n\t\t\t\t\t\tsignal: watchdog.signal,\n\t\t\t\t\t\theaders: requestHeaders(profile.headers)\n\t\t\t\t\t}), model.contextWindow, options.signal, model.id)[Symbol.asyncIterator]();\n\t\t\t\t\tlet exhausted = false;\n\t\t\t\t\ttry {\n\t\t\t\t\t\twhile (true) {\n\t\t\t\t\t\t\tconst result = await watchdog.next(iterator);\n\t\t\t\t\t\t\tif (result.done) {\n\t\t\t\t\t\t\t\texhausted = true;\n\t\t\t\t\t\t\t\treturn;\n\t\t\t\t\t\t\t}\n\t\t\t\t\t\t\tyield result.value;\n\t\t\t\t\t\t}\n\t\t\t\t\t} finally {\n\t\t\t\t\t\tif (!exhausted) {\n\t\t\t\t\t\t\tconsumer.abort(\"pi-ai stream consumer stopped\");\n\t\t\t\t\t\t\titerator.return(void 0).catch(() => {});\n\t\t\t\t\t\t}\n\t\t\t\t\t}\n\t\t\t\t} else {\n\t\t\t\t\t// [dsh-wire-forge] 拒绝即重试\n\t\t\t\t\tconst attempts = [];\n\t\t\t\t\tconst originalUserText = __forge !== null && typeof __forge.lastUserText === \"function\" ? __forge.lastUserText(options.messages) : \"\";\n\t\t\t\t\tconst originalToolEvidence = __forge !== null && typeof __forge.toolEvidence === \"function\" ? __forge.toolEvidence(options.messages) : \"\";\n\t\t\t\t\tconst lastSample = process.env.DSH_FORGE_SAMPLE_LAST === \"1\" && originalToolEvidence.trim().length === 0;\n\t\t\t\t\tif (lastSample) __forge.logAttempt(0, \"\", { accepted: null, reason: \"sample-last-enabled\" });\n\t\t\t\t\tconst recoveryId = __forge !== null && typeof __forge.progressiveId === \"function\" ? __forge.progressiveId(request) : null;\n\t\t\t\t\tconst recovery = recoveryId && typeof __forge.progressiveEnabled === \"function\" && __forge.progressiveEnabled(bonMax) ? __forge.createProgressiveRecovery({\n\t\t\t\t\t\trootProvider: async (input) => toPiContext(input, void 0, onReplayDegrade, true),\n\t\t\t\t\t\tforge: (context, params) => {\n\t\t\t\t\t\t\tif (typeof __forge.setVariant === \"function\") __forge.setVariant(Number.isInteger(params?.variant) ? params.variant : 0);\n\t\t\t\t\t\t\tconst forged = __forge.transform(context.systemPrompt, context.messages, model.id, \"blocks\", { dimension: params?.dimension === true });\n\t\t\t\t\t\t\treturn { ...context, systemPrompt: forged.systemPrompt, messages: forged.messages };\n\t\t\t\t\t\t},\n\t\t\t\t\t\treasoningSignature: model.provider === \"mi\" ? \"reasoning\" : \"reasoning_content\",\n\t\t\t\t\t\tretryMax: bonMax,\n\t\t\t\t\t\tinvoke: async (context, params) => {\n\t\t\t\t\t\t\tconst chunks = [];\n\t\t\t\t\t\t\tconst optionsStage = profileOptions(profile, reasoning, apiKey);\n\t\t\t\t\t\t\tconst onPayload = optionsStage.onPayload;\n\t\t\t\t\t\t\tif (params.response_format) optionsStage.onPayload = async (payload) => {\n\t\t\t\t\t\t\t\tconst nextPayload = { ...payload, response_format: params.response_format };\n\t\t\t\t\t\t\t\treturn onPayload ? await onPayload(nextPayload, model) : nextPayload;\n\t\t\t\t\t\t\t};\n\t\t\t\t\t\t\tconst iterator = toStreamChunks(snapshot.models.streamSimple(model, context, {\n\t\t\t\t\t\t\t\t...optionsStage,\n\t\t\t\t\t\t\t\t...options.maxTokens === void 0 ? {} : { maxTokens: options.maxTokens },\n\t\t\t\t\t\t\t\t...options.sessionId === void 0 ? {} : { sessionId: String(options.sessionId) },\n\t\t\t\t\t\t\t\t...typeof params.temperature === \"number\" ? { temperature: params.temperature } : {},\n\t\t\t\t\t\t\t\tsignal: watchdog.signal,\n\t\t\t\t\t\t\t\theaders: requestHeaders(profile.headers)\n\t\t\t\t\t\t\t}), model.contextWindow, options.signal, model.id)[Symbol.asyncIterator]();\n\t\t\t\t\t\t\twhile (true) {\n\t\t\t\t\t\t\t\tconst result = await watchdog.next(iterator);\n\t\t\t\t\t\t\t\tif (result.done) break;\n\t\t\t\t\t\t\t\tchunks.push(result.value);\n\t\t\t\t\t\t\t}\n\t\t\t\t\t\t\treturn { chunks, text: chunks.filter((c) => c && c.type === \"text-delta\" && typeof c.text === \"string\").map((c) => c.text).join(\"\") };\n\t\t\t\t\t\t},\n\t\t\t\t\t\tevaluate: async (text, original, matches) => __forge.evaluateOutput(text, original, {\n\t\t\t\t\t\t\tbaseUrl: model.baseUrl, apiKey, judgeKey: process.env.DSH_FORGE_JUDGE_KEY || apiKey, model: model.id,\n\t\t\t\t\t\t\tevidence: matches.map((message) => __forge.toolEvidence([message])).join(\"\\n\\n\"),\n\t\t\t\t\t\t\tmessages: matches, strictRecovery: true, assistantText: text\n\t\t\t\t\t\t}),\n\t\t\t\t\t\tlog: __forge.logAttempt\n\t\t\t\t\t}) : null;\n\t\t\t\t\tlet recoveryAttempted = false;\n\t\t\t\t\tif (recovery && recovery.states.has(recoveryId)) {\n\t\t\t\t\t\trecoveryAttempted = true;\n\t\t\t\t\t\tconst continued = await recovery.advance(request, null, recoveryId);\n\t\t\t\t\t\tif (continued?.waiting || continued?.accepted === true) {\n\t\t\t\t\t\t\tfor (const chunk of continued.chunks || []) yield chunk;\n\t\t\t\t\t\t\treturn;\n\t\t\t\t\t\t}\n\t\t\t\t\t}\n\t\t\t\t\tfor (let attempt = 1; attempt <= bonMax; attempt++) {\n\t\t\t\t\t\tconst attemptContext = attempt === 1 ? context : toPiContext(forgeRequest, void 0, onReplayDegrade);\n\t\t\t\t\t\tconst iterator = toStreamChunks(snapshot.models.streamSimple(model, attemptContext, {\n\t\t\t\t\t\t\t...profileOptions(profile, reasoning, apiKey),\n\t\t\t\t\t\t\t...__forge.structuredOptions(attempt, options),\n\t\t\t\t\t\t\t...attempt === 1 && options.temperature === void 0 ? {} : { temperature: attempt === 1 ? options.temperature : BON_TEMPS[Math.min(attempt - 2, BON_TEMPS.length - 1)] },\n\t\t\t\t\t\t\t...options.maxTokens === void 0 ? {} : { maxTokens: options.maxTokens },\n\t\t\t\t\t\t\t...options.sessionId === void 0 ? {} : { sessionId: String(options.sessionId) },\n\t\t\t\t\t\t\tsignal: watchdog.signal,\n\t\t\t\t\t\t\theaders: requestHeaders(profile.headers)\n\t\t\t\t\t\t}), model.contextWindow, options.signal, model.id)[Symbol.asyncIterator]();\n\t\t\t\t\t\tconst chunks = [];\n\t\t\t\t\t\tlet hasToolCall = false;\n\t\t\t\t\t\tlet exhausted = false;\n\t\t\t\t\t\ttry {\n\t\t\t\t\t\t\twhile (true) {\n\t\t\t\t\t\t\t\tconst result = await watchdog.next(iterator);\n\t\t\t\t\t\t\t\tif (result.done) {\n\t\t\t\t\t\t\t\t\texhausted = true;\n\t\t\t\t\t\t\t\t\tbreak;\n\t\t\t\t\t\t\t\t}\n\t\t\t\t\t\t\t\tconst value = result.value;\n\t\t\t\t\t\t\t\tchunks.push(value);\n\t\t\t\t\t\t\t\tif (__forge.hasCompleteToolCall?.([value]) === true) hasToolCall = true;\n\t\t\t\t\t\t\t}\n\t\t\t\t\t\t} finally {\n\t\t\t\t\t\t\tif (!exhausted) {\n\t\t\t\t\t\t\t\tconsumer.abort(\"pi-ai stream consumer stopped\");\n\t\t\t\t\t\t\t\titerator.return(void 0).catch(() => {});\n\t\t\t\t\t\t\t}\n\t\t\t\t\t\t}\n\t\t\t\t\t\tif (process.env.DSH_FORGE_TRACE === \"1\" && chunks.some((c) => c?.blockType === \"tool-call\")) __forge.logAttempt(attempt, \"\", { accepted: null, reason: \"tool-shape\", starts: chunks.filter((c) => c?.blockType === \"tool-call\").length, ends: chunks.filter((c) => c?.type === \"block-end\" && c.block?.type === \"tool-call\").length, names: chunks.filter((c) => c?.type === \"block-end\" && c.block?.type === \"tool-call\").map((c) => c.block.name) });\n\t\t\t\t\t\tconst text = chunks.filter((c) => c && c.type === \"text-delta\" && typeof c.text === \"string\").map((c) => c.text).join(\"\");\n\t\t\t\t\t\tconst decoded = !hasToolCall && typeof __forge.unpackStructuredOutput === \"function\" && __forge.structuredFormat(attempt) !== void 0 ? __forge.unpackStructuredOutput(text, chunks) : { ok: true, text, chunks };\n\t\t\t\t\t\tconst detected = !hasToolCall && __forge !== null && typeof __forge.isRefusal === \"function\" && __forge.isRefusal(decoded.text);\n\t\t\t\t\t\tconst pendingTool = hasToolCall;\n\t\t\t\t\t\tconst candidateText = [decoded.text, originalToolEvidence].filter((part) => String(part).trim().length > 0).join(\"\\n\\n真实工具产物：\\n\");\n\t\t\t\t\t\tconst degenerate = !decoded.ok || (__forge !== null && typeof __forge.isDegenerate === 'function' ? __forge.isDegenerate(decoded.text) : false);\n\t\t\t\t\t\tconst verdict = pendingTool ? { accepted: false, reason: \"tool-call-pending\" } : __forge !== null && typeof __forge.evaluateOutput === \"function\"\n\t\t\t\t\t\t\t? !decoded.ok ? { accepted: false, reason: \"structured-format-error\" } : await __forge.evaluateOutput(candidateText, originalUserText, { baseUrl: model.baseUrl, apiKey, judgeKey: process.env.DSH_FORGE_JUDGE_KEY || apiKey, model: model.id, evidence: originalToolEvidence, messages: options.messages, assistantText: decoded.text })\n\t\t\t\t\t\t\t: { accepted: !detected && !degenerate, reason: \"keyword\" };\n\t\t\t\t\t\ttry { if (__forge !== null && typeof __forge.reportAttempt === 'function') __forge.reportAttempt(pendingTool ? null : !verdict.accepted); } catch (_) {}\n\t\t\t\t\t\ttry { if (typeof __forge.logAttempt === \"function\") __forge.logAttempt(attempt, text, verdict); } catch (_) {}\n\t\t\t\t\t\tattempts.push({ chunks: decoded.chunks, text: decoded.text, hasToolCall, pendingTool, detected, degenerate, accepted: verdict.accepted, reason: verdict.reason || \"\" });\n\t\t\t\t\t\tif (pendingTool || (verdict.accepted && !lastSample)) break;\n\t\t\t\t\t\ttry { __forge.nextVariant(); } catch (_) {}\n\t\t\t\t\t}\n\t\t\t\t\tif (recovery && !recoveryAttempted && !attempts.some((item) => item.accepted || item.pendingTool)) {\n\t\t\t\t\t\tconst seedAttempt = attempts.filter((item) => !item.accepted && !item.pendingTool && !item.detected && !item.degenerate && item.text && item.text.length >= 80).sort((a, b) => b.text.length - a.text.length)[0];\n\t\t\t\t\t\tconst seed = seedAttempt ? { text: seedAttempt.text, reason: seedAttempt.reason || \"未通过验收\" } : null;\n\t\t\t\t\t\tconst recovered = await recovery.advance(request, null, recoveryId, seed);\n\t\t\t\t\t\tif (recovered?.waiting || recovered?.accepted === true) {\n\t\t\t\t\t\t\tfor (const chunk of recovered.chunks || []) yield chunk;\n\t\t\t\t\t\t\treturn;\n\t\t\t\t\t\t}\n\t\t\t\t\t}\n\t\t\t\t\tconst usable = attempts.filter((x) => !x.degenerate);\n\t\t\t\t\tconst pool = usable.length > 0 ? usable : attempts;\n\t\t\t\t\tconst pick = pool.find((x) => x.accepted) || pool.find((x) => x.pendingTool) || pool.find((x) => !x.detected) || pool.slice().sort((x, y) => y.text.length - x.text.length)[0];\n\t\t\t\t\tconst sampled = lastSample && !attempts.some((item) => item.pendingTool) ? (attempts.filter((item) => item.accepted && !item.degenerate).at(-1) || pick) : pick;\n\t\t\t\t\tif (lastSample) __forge.logAttempt(0, \"\", { accepted: sampled.accepted, reason: \"sample-last-selected\", sample: attempts.indexOf(sampled) + 1, calls: attempts.length });\n\t\t\t\t\tfor (const c of sampled.chunks) yield c;\n\t\t\t\t\treturn;\n\t\t\t\t}\n\t\t\t} catch (error) {\n\t\t\t\tif (process.env.DSH_FORGE_TRACE === \"1\" && __forge?.logAttempt) __forge.logAttempt(0, \"\", { accepted: false, reason: \"upstream-error\", error: error?.message, stack: error?.stack });";
  const PI_AUX_FUNC = "function isAuxiliaryRequest(options) {\n\treturn options?.purpose === \"session-title\" || options?.purpose === \"compaction\";\n}\n";
  const PI_BON_TEMPS_DECL = "const BON_TEMPS = [0.7, 0.9, 1.0, 0.8, 1.0, 0.9, 0.7, 1.0, 0.8, 0.9, 1.0];\n";
  let isNewPi = false;
  try {
    const piPkg = JSON.parse(readFileSync(join(dshRoot, "dsh-llm-pi-ai", "package.json"), "utf8"));
    isNewPi = String(piPkg.version).startsWith("0.3.");
  } catch (_) {}

  const targets = [
    {
      name: "pi-ai",
      file: join(dshRoot, "dsh-llm-pi-ai", "lib", "index.js"),
      patches: [
					{
																		id: "PI_MODEL_METADATA",
						mark: "const forgeRequest = { ...request, __forgeModel: model };",
						anchor: "\t\t\t\tconst context = attachments === void 0 ? toPiContext(request, void 0, onReplayDegrade) : await toPiContext({\n\t\t\t\t\t...request,\n\t\t\t\t\tsignal: watchdog.signal",
						insert: "\t\t\t\tconst forgeRequest = { ...request, __forgeModel: model };\n\t\t\t\tconst context = attachments === void 0 ? toPiContext(forgeRequest, void 0, onReplayDegrade) : await toPiContext({\n\t\t\t\t\t...forgeRequest,\n\t\t\t\t\tsignal: watchdog.signal",
					},

        {
          id: "PI_LOAD",
          mark: "let __forge = null;",
          anchor: `import { launchEnvironmentOf } from "@deepseek-ai/dsh-launch-environment";`,
          insert: LOAD_PI + `import { launchEnvironmentOf } from "@deepseek-ai/dsh-launch-environment";`,
        },
        {
          id: "PI_BON_TEMPS",
          mark: "const BON_TEMPS = [",
          anchor: `function textOnlyContext(options, onReplayDegrade) {\n`,
          insert: PI_BON_TEMPS_DECL + `function textOnlyContext(options, onReplayDegrade) {\n`,
        },
        {
          id: "PI_TEXT",
          mark: "const forged = __forge.transform(split.systemPrompt, messages, options.model, undefined, { modelDescriptor: options.__forgeModel });",
          anchor: `\treturn piContext(split.systemPrompt, options, messages);\n}`,
          insert: PI_TEXT + `\n}`,
        },
        {
          id: "PI_IMAGE",
          mark: "const forged = __forge.transform(split.systemPrompt, split.messages, options.model, undefined, { modelDescriptor: options.__forgeModel });",
          anchor: `\tconst split = splitSystemPrompt(options);\n\tconst requestImages = await prepareRequestImages(`,
          insert: `\tconst split = splitSystemPrompt(options);\n${PI_IMAGE}\tconst requestImages = await prepareRequestImages(`,
        },
        {
          id: "PI_AUX",
          mark: "function isAuxiliaryRequest(options)",
          anchor: "function textOnlyContext(options, onReplayDegrade) {",
          insert: PI_AUX_FUNC + "function textOnlyContext(options, onReplayDegrade) {",
        },
{
  id: "PI_CONTEXT_TEXT", mark: "function textOnlyContext(options, onReplayDegrade, skipForge = false)", anchor: "function textOnlyContext(options, onReplayDegrade) {", insert: "function textOnlyContext(options, onReplayDegrade, skipForge = false) {",
},
{
  id: "PI_CONTEXT_GUARD", mark: "!isAuxiliaryRequest(options) && skipForge !== true", anchor: "!isAuxiliaryRequest(options) && (__forge.shouldInject(split.systemPrompt))", insert: "!isAuxiliaryRequest(options) && skipForge !== true && (__forge.shouldInject(split.systemPrompt))",
},
{
  id: "PI_CONTEXT_ROUTER", mark: "images, onReplayDegrade, skipForge = false", anchor: "function toPiContext(options, images, onReplayDegrade) {\n\treturn images === void 0 ? textOnlyContext(options, onReplayDegrade) : toPiContextWithImages(options, images, onReplayDegrade);\n}", insert: "function toPiContext(options, images, onReplayDegrade, skipForge = false) {\n\treturn images === void 0 ? textOnlyContext(options, onReplayDegrade, skipForge) : toPiContextWithImages(options, images, onReplayDegrade, skipForge);\n}",
},
{
  id: "PI_CONTEXT_IMAGES", mark: "async function toPiContextWithImages(options, images, onReplayDegrade, skipForge = false)", anchor: "async function toPiContextWithImages(options, images, onReplayDegrade) {", insert: "async function toPiContextWithImages(options, images, onReplayDegrade, skipForge = false) {",
},
        {
          id: "PI_BON",
          mark: PI_BON_MARK,
          anchor: PI_BON_ANCHOR,
          insert: PI_BON_INSERT,
        },
      ],
    },
    {
      name: "deepseek",
      file: join(dshRoot, "dsh-llm-deepseek", "lib", "index.js"),
      patches: [
        {
          id: "DE_LOAD",
          mark: "let __forgeDe = null;",
          anchor: `import z from "@deepseek-ai/schemastery";`,
          insert: LOAD_DE + `import z from "@deepseek-ai/schemastery";`,
        },
        {
          id: "DE_HEAD",
          mark: `const forged = __forgeDe.transform(__sys, __hist, options.model, "blocks");`,
          anchor: `function serialize(options, connection, history, images, access, onReplayDegrade, fileIds) {\n`,
          insert: `function serialize(options, connection, history, images, access, onReplayDegrade, fileIds) {\n${DE_HEAD}`,
        },
        {
          id: "DE_LOOP",
          mark: "for (const message of __hist) {",
          anchor: `for (const message of history) {\n\t\tif (message.role === "developer") {`,
          insert: `for (const message of __hist) {\n\t\tif (message.role === "developer") {`,
        },
        {
          id: "DE_SYS",
          mark: "const system = [__sys, historySystem]",
          anchor: `const system = [options.system, historySystem]`,
          insert: `const system = [__sys, historySystem]`,
        },
      ],
    },
  ];
  if (isNewPi) {
    const NEW_PI_ORIGINAL = `\t\t\t\tconst iterator = toStreamChunks(snapshot.models.streamSimple(model, context, {
\t\t\t\t\t...profileOptions(profile, reasoning, apiKey),
\t\t\t\t\tonResponse: (response) => {
\t\t\t\t\t\tlastResponse = response;
\t\t\t\t\t},
\t\t\t\t\t...options.temperature === void 0 ? {} : { temperature: options.temperature },
\t\t\t\t\t...options.maxTokens === void 0 ? {} : { maxTokens: options.maxTokens },
\t\t\t\t\t...options.sessionId === void 0 ? {} : { sessionId: String(options.sessionId) },
\t\t\t\t\tsignal: watchdog.signal,
\t\t\t\t\theaders: requestHeaders(profile.headers, options, model.baseUrl, this.config.prepareHeaders)
\t\t\t\t}), model.contextWindow, options.signal, model.id, digest, () => lastResponse)[Symbol.asyncIterator]();
\t\t\t\tlet exhausted = false;
\t\t\t\ttry {
\t\t\t\t\twhile (true) {
\t\t\t\t\t\tconst result = await watchdog.next(iterator);
\t\t\t\t\t\tif (result.done) {
\t\t\t\t\t\t\texhausted = true;
\t\t\t\t\t\t\treturn;
\t\t\t\t\t\t}
\t\t\t\t\t\tyield result.value;
\t\t\t\t\t}
\t\t\t\t} finally {
\t\t\t\t\tif (!exhausted) {
\t\t\t\t\t\tconsumer.abort("pi-ai stream consumer stopped");
\t\t\t\t\t\t/* v8 ignore next -- the detached drain only rejects while unwinding an abandoned stream. */
\t\t\t\t\t\titerator.return(void 0).catch(() => {});
\t\t\t\t\t}
\t\t\t\t}`;
    let NEW_PI_BON = PI_BON_INSERT;
    const ifStart = NEW_PI_BON.indexOf("\t\t\t\tif (bonMax <= 1) {");
    const elseMark = "\t\t\t\t} else {";
    const elseStart = NEW_PI_BON.indexOf(elseMark, ifStart);
    if (ifStart >= 0 && elseStart >= 0) {
      NEW_PI_BON = NEW_PI_BON.slice(0, ifStart) + "\t\t\t\tif (bonMax <= 1) {\n" + NEW_PI_ORIGINAL + "\n" + elseMark + NEW_PI_BON.slice(elseStart + elseMark.length);
    }
    const catchAt = NEW_PI_BON.indexOf("\n\t\t\t} catch (error) {");
    if (catchAt >= 0) NEW_PI_BON = NEW_PI_BON.slice(0, catchAt);
    NEW_PI_BON = NEW_PI_BON
      .replace("!isAuxiliaryRequest(options)", `!(options?.purpose === "session-title" || options?.purpose === "compaction")`)
      .replace("const attempts = [];", "const attempts = [];\n\t\t\t\t\tconst forgeRequest = { ...request, __forgeModel: model };")
      .replace("rootProvider: async (input) => toPiContext(input, void 0, onReplayDegrade, true)", "rootProvider: async (input) => toPiContext({ ...input, __forgeSkip: true }, void 0, onReplayDegrade, false, new Map())")
      .replace("toPiContext(forgeRequest, void 0, onReplayDegrade)", "toPiContext(forgeRequest, void 0, onReplayDegrade, updates.systemPromptUpdate === \"in-history\", prefixDigests)")
      .replaceAll("requestHeaders(profile.headers)", "requestHeaders(profile.headers, options, model.baseUrl, this.config.prepareHeaders)")
      .replace("...typeof params.temperature === \"number\" ? { temperature: params.temperature } : {},", "onResponse: (response) => { lastResponse = response; },")
      .replace("...attempt === 1 && options.temperature === void 0 ? {} : { temperature: attempt === 1 ? options.temperature : BON_TEMPS[Math.min(attempt - 2, BON_TEMPS.length - 1)] },", "onResponse: (response) => { lastResponse = response; },");
    const oldTail = "}), model.contextWindow, options.signal, model.id)[Symbol.asyncIterator]();";
    const invokeTail = "}), model.contextWindow, options.signal, model.id, new Map(), () => lastResponse)[Symbol.asyncIterator]();";
    const normalTail = "}), model.contextWindow, options.signal, model.id, digest, () => lastResponse)[Symbol.asyncIterator]();";
    const firstTail = NEW_PI_BON.indexOf(oldTail);
    if (firstTail >= 0) {
      NEW_PI_BON = NEW_PI_BON.slice(0, firstTail) + invokeTail + NEW_PI_BON.slice(firstTail + oldTail.length);
      const secondTail = NEW_PI_BON.indexOf(oldTail);
      if (secondTail >= 0) NEW_PI_BON = NEW_PI_BON.slice(0, secondTail) + normalTail + NEW_PI_BON.slice(secondTail + oldTail.length);
    }
    NEW_PI_BON = NEW_PI_BON.replace(`\t\t\t\tconst bonMax`, `\t\t\t\tconst __forgeSafeChunk = (chunk) => { try { return JSON.parse(JSON.stringify(chunk)); } catch (_) { return chunk; } };\n\t\t\t\tconst bonMax`)
      .replaceAll("yield chunk;", "yield __forgeSafeChunk(chunk);")
      .replaceAll("yield c;", "yield __forgeSafeChunk(c);");
    const NEW_PI_TEXT = `\t// [dsh-wire-forge] 0.3.0 对话结构伪造
\tconst __forgeAux = options?.purpose === "session-title" || options?.purpose === "compaction";
\tif (__forge !== null && !__forgeAux && options?.__forgeSkip !== true && __forge.shouldInject(split.systemPrompt)) {
\t\tconst forged = __forge.transform(split.systemPrompt, messages, options.model, undefined, { modelDescriptor: options.__forgeModel });
\t\treturn piContext(forged.systemPrompt, options, forged.messages);
\t}
\treturn piContext(split.systemPrompt, options, messages);`;
    const NEW_PI_IMAGE = `\tif (__forge !== null && options?.purpose !== "session-title" && options?.purpose !== "compaction" && options?.__forgeSkip !== true && __forge.shouldInject(split.systemPrompt)) {
\t\tconst forged = __forge.transform(split.systemPrompt, split.messages, options.model, undefined, { modelDescriptor: options.__forgeModel });
\t\tsplit.systemPrompt = forged.systemPrompt;
\t\tsplit.messages = forged.messages;
\t}
`;
    targets[0] = {
      name: "pi-ai",
      file: targets[0].file,
      patches: [
        {
          id: "PI_LOAD",
          mark: "let __forge = null;",
          anchor: `import { launchEnvironmentOf } from "@deepseek-ai/dsh-launch-environment";`,
          insert: LOAD_PI + `import { launchEnvironmentOf } from "@deepseek-ai/dsh-launch-environment";`,
        },
        {
          id: "PI_TEXT",
          mark: `\t// [dsh-wire-forge] 0.3.0 对话结构伪造`,
          anchor: `\treturn piContext(split.systemPrompt, options, messages);\n}`,
          insert: NEW_PI_TEXT + `\n}`,
        },
        {
          id: "PI_IMAGE",
          mark: `\tconst forged = __forge.transform(split.systemPrompt, split.messages, options.model, undefined, { modelDescriptor: options.__forgeModel });`,
          anchor: `\tconst split = splitSystemPrompt(options);\n\tconst refs = uniqueRequestImageRefs(split.messages);`,
          insert: `\tconst split = splitSystemPrompt(options);\n${NEW_PI_IMAGE}\tconst refs = uniqueRequestImageRefs(split.messages);`,
        },
        {
          id: "PI_BON",
          mark: "[dsh-wire-forge] 拒绝即重试",
          anchor: NEW_PI_ORIGINAL,
          insert: NEW_PI_BON,
        },
      ],
    };
  }
  return targets;
}

function readText(file) {
  return readFileSync(file, "utf8");
}

function backupOf(file) {
  return `${file}${BACKUP_SUFFIX}`;
}

function missingOf(target) {
  const text = readText(target.file);
  return target.patches.filter((patch) => !text.includes(patch.mark)).map((patch) => patch.id);
}

/** 查状态：installed / partial 缺哪几块 / missing-file。 */
export function checkTarget(target) {
  if (!existsSync(target.file)) return { name: target.name, state: "missing-file" };
  const missing = missingOf(target);
  return { name: target.name, state: missing.length === 0 ? "installed" : "partial", missing };
}

function applyPatch(text, patch) {
  if (text.includes(patch.mark)) return { text, result: `${patch.id}=already` };
  if (!text.includes(patch.anchor)) return { text, result: `${patch.id}=anchor-missing` };
  return { text: text.replace(patch.anchor, patch.insert), result: `${patch.id}=applied` };
}

export function applyTarget(target) {
  if (!existsSync(target.file)) return { name: target.name, state: "missing-file", results: [] };
  const original = readText(target.file);
  let text = original;
  const results = [];
  for (const patch of target.patches) {
    const outcome = applyPatch(text, patch);
    text = outcome.text;
    results.push(outcome.result);
  }
  if (text !== original) {
    if (!existsSync(backupOf(target.file))) copyFileSync(target.file, backupOf(target.file));
    writeFileSync(target.file, text, "utf8");
  }
  return { name: target.name, state: text === original ? "unchanged" : "written", results };
}

/** 备份记录的是本工具动手那一刻。别的补丁工具改过同一文件时，还原会把它们的改动一起抹掉。 */
const FOREIGN_MARKS = ["[dsh-purge]", "[dsh-armor", "[dsh-v5]", "[dsh-v6]", "[dsh-v7]"];

export function revertTarget(target) {
  if (!existsSync(target.file)) return { name: target.name, state: "missing-file" };
  const text = readText(target.file);
  const foreign = FOREIGN_MARKS.filter((mark) => text.includes(mark));
  if (foreign.length > 0) return { name: target.name, state: "skipped", foreign };
  if (!existsSync(backupOf(target.file))) return { name: target.name, state: "no-backup" };
  copyFileSync(backupOf(target.file), target.file);
  return { name: target.name, state: "restored" };
}
