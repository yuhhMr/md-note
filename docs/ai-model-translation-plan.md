# 墨笺 AI 模型管理与译文能力规划

- **状态**：需求梳理，待评审（评审通过后再拆任务实现）
- **对应路线图**：`ROADMAP.md` 第七章「AI 模型管理与翻译能力（v0.5）」
- **涉及仓库**：`xw-platform/end`（模型管理、翻译接口）、`xw-platform/front`（模型管理页）、`md-note`（划词翻译交互）
- **不纳入本轮**：对话式写作助手、润色/续写、向量检索（RAG）、计费账单、语音识别（ASR）、多模型对比评测

---

## 1. 需求重述

原始描述：

> 后端需要做一个模型管理功能（Spring AI）+ 接入 OpenAI 格式的模型；同时借助模型能力，在笔记里做一个翻译功能（选中词语 + 播放声音 + 收藏 + 翻译历史）。

拆成三条独立能力线，避免「模型管理」和「翻译功能」混成一个需求：

| 编号 | 能力 | 归属 | 交付物 |
| --- | --- | --- | --- |
| A | 模型管理 | 玄武后端 + 玄武管理前端 | 模型增删改查、连通性测试、默认模型、启停 |
| B | 模型接入 | 玄武后端 | 基于 Spring AI 的 OpenAI 兼容调用通道（对话 / 语音合成） |
| C | 划词翻译 | 墨笺前端 + 玄武后端 | 选中文字浮条、译文卡片、发音、收藏、翻译历史 |

一句话目标：**登录用户在墨笺里选中一个词或一句话，1～2 秒内看到译文与读音，可一键收藏并回看历史；管理员在玄武后台自助接入任意 OpenAI 格式模型，改配置后无需重启。**

重写后的用户故事：

1. 作为管理员，我能在后台新增一个「OpenAI 兼容」模型（填 Base URL、API Key、模型名），点「测试」立即看到延迟和回包，并设为默认。
2. 作为登录用户，我在正文里选中 `serendipity`，浮条点「翻译」，卡片显示词性、释义与音标，点喇叭听到发音，点星标收藏。
3. 作为登录用户，我能在翻译历史里搜索、复制、重播、删除记录，收藏项置顶。
4. 作为未登录用户，我选中文字时能看到翻译入口但被引导登录，不会产生「看起来已保存」的假象。
5. 作为运维，某个模型额度耗尽时我在后台停用，系统自动回落到可用模型并给出可读错误。

---

## 2. 现状与缺口

已有基础：

- **玄武后端**：Spring Boot 3.4.5 + MyBatis-Flex + Liquibase + Redis + `Result<T>` + `@PreAuthorize` 权限体系；`note` 模块（诗词推荐）刚落地，可直接作为新模块模板。
- **墨笺前端**：CodeMirror 6 已有选区能力（`src/components/EditorPane.tsx` 内 `EditorView.updateListener`），有浮动层、弹窗、Toaster 与 CSS 变量主题；平台能力统一走 `/xw-api` + `HttpClient`（Bearer、`Result<T>` 拆包）。
- **身份分流**：`user?.source === 'platform' && getPlatformToken()` 已用于区分登录/未登录（诗词点赞），翻译沿用同一套判定。

缺口：

1. 后端没有任何 AI 依赖、模型配置模型与调用封装；
2. 缺少统一的超时、重试、限流、审计与密钥管理；
3. 编辑器选区没有就地动作入口；
4. 译文、收藏、历史没有存储与接口。

---

## 3. 能力域 A：模型管理（玄武后端 + 管理前端）

### 3.1 数据模型（新增 `ai` 模块）

`ai_model`（模型配置）：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | BIGINT 自增 | 主键 |
| `name` | VARCHAR(64) | 展示名，唯一 |
| `provider` | VARCHAR(32) | 供应商标识，默认 `openai`（兼容格式） |
| `base_url` | VARCHAR(255) | 如 `https://api.openai.com/v1`、`http://vllm:8000/v1` |
| `api_key` | VARCHAR(512) | AES-GCM 密文，接口永不回显 |
| `model_name` | VARCHAR(128) | 如 `gpt-4o-mini`、`qwen2.5-7b-instruct` |
| `model_type` | VARCHAR(16) | `chat` / `tts` / `embedding` |
| `temperature` | DECIMAL(3,2) | 翻译建议 0.2～0.4 |
| `max_tokens` | INT | 单次输出上限 |
| `timeout_ms` | INT | 请求超时，默认 15000 |
| `extra_config` | JSON/TEXT | 附加头、音色、音频格式等 |
| `status` | CHAR(1) | 0 启用 / 1 停用 |
| `is_default` | TINYINT | 同类型仅一个默认，服务层保证 |
| `sort` / `remark` | INT / VARCHAR(512) | 排序与备注 |
| 审计字段 | — | `created_by/at`、`updated_by/at`、`version`、`deleted`（对齐基线表） |

`ai_call_log`（调用日志）：

`id`、`user_id`、`model_id`、`model_name`、`scene`（translate / tts / test）、`input_chars`、`prompt_tokens`、`completion_tokens`、`latency_ms`、`success`、`error_code`、`error_msg`、`created_at`。

### 3.2 接口

管理端（按权限点鉴权）：

- `GET /ai/model` 分页；`GET /ai/model/{id}` 详情
- `POST /ai/model` 新增；`PUT /ai/model/{id}` 编辑（api_key 留空表示不修改）
- `PUT /ai/model/{id}/status` 启停；`PUT /ai/model/{id}/default` 设为默认
- `POST /ai/model/{id}/test` 连通性测试，返回延迟、首段返回文本或错误原因
- `DELETE /ai/model/{id}`、`DELETE /ai/model?ids=`

权限与菜单：`ai:model:list/query/create/update/delete`，菜单「AI 能力 / 模型管理」，随 Liquibase 迁移写入并授权超管（与 `note` 模块做法一致）。

### 3.3 Spring AI 接入方式

- 依赖：`spring-ai-bom`（1.0.x，需与 Boot 3.4.x 对齐）+ `spring-ai-starter-model-openai`。
- **配置驱动而非 yml 静态 Bean**：按 `ai_model` 记录构建 `OpenAiApi`（baseUrl + apiKey）与 `OpenAiChatModel`，用 `ConcurrentHashMap`/Caffeine 按 id 缓存；后台改配置后按 id 失效重建。
- **OpenAI 格式兼容范围**：只要实现 `POST /v1/chat/completions` 即可接入（OpenAI、DeepSeek、Moonshot、vLLM、Ollama 的 `/v1`、OneAPI 网关等）；语音走 `POST /v1/audio/speech`，供应商不支持时前端回退浏览器 `speechSynthesis`。
- **可靠性**：超时、单次重试（仅网络错误与 5xx）、连续失败熔断到备用模型；无可用模型时返回明确业务错误码。
- **安全**：api_key 使用 AES-GCM 加密，密钥来自环境变量 `XW_AI_SECRET_KEY`；响应与日志脱敏（`sk-****`）；变更走 `@OperLog`；可选出网白名单。
- **可观测**：调用日志异步落库，管理端后续可按模型/场景/成功率查看。

### 3.4 全局约束

- `xw.ai.enabled` 动态开关，关闭时 AI 接口返回可读提示而非 500。
- 单用户 QPS 与日配额用 Redis 计数（默认 2 QPS、200 次/日，可后台调整），超限返回 429 语义错误。
- 单次翻译字符上限 500，超长提示分段；长文本流式输出留到后续阶段。

---

## 4. 能力域 C：划词翻译（墨笺前端）

### 4.1 交互流程

1. 在编辑器中选中文本（非空、≤500 字）。
2. 选区附近出现浮动工具条：翻译 / 发音 / 收藏（复用现有浮动搜索的定位与视觉语言）。
3. 点「翻译」→ 译文卡片：原文、译文、词性/音标（单词场景）、目标语言切换、喇叭、星标。
4. 点喇叭：优先服务端 TTS（同文本 + 音色 + 模型命中缓存直接返回），失败回退 `speechSynthesis`。
5. 点星标：收藏/取消，写入服务端，历史面板置顶。
6. 打开历史：最近记录列表，支持关键字搜索、复制、重播、删除、跳回原文位置（有 `docId` 且文档仍在时）。

### 4.2 前端模块划分

- `src/lib/translateApi.ts`：`/xw-api/note/translate*`，复用 `HttpClient`。
- `src/components/SelectionToolbar.tsx`：订阅 CodeMirror 选区，`coordsAtPos` 定位浮条。
- `src/components/TranslateCard.tsx`：卡片、语言切换、发音、收藏。
- `src/components/TranslateHistoryDialog.tsx`：历史列表 + 搜索 + 分页。
- `src/hooks/useSpeech.ts`：TTS 请求、音频缓存、播放状态、`speechSynthesis` 兜底。
- `SettingsDialog` 增加「翻译」页签：默认目标语言、自动发音、历史条数。

### 4.3 未登录与登录的一致性

沿用诗词点赞的分流方式，保证两种模式自洽：

- **未登录**：浮条可见但动作置灰，点击引导登录；不产生服务端记录，也不写本地「历史」，避免用户误以为已保存。
- **登录**：翻译、发音、收藏、历史全部可用，数据归属本人。
- **切换账号/退出**：清空内存中的译文卡片与历史缓存，按当前身份重新加载，避免串号。

### 4.4 接口契约（业务端）

- `POST /note/translate`，body `{ text, targetLang, sourceLang?, docId?, selectionStart?, selectionEnd?, force? }`
  → `{ id, sourceText, translatedText, sourceLang, targetLang, phonetic?, partOfSpeech?, examples?, modelName, cached, favorite }`
- `POST /note/translate/{id}/favorite`，body `{ favorite: boolean }`
- `GET /note/translate/history?keyword=&favoriteOnly=&pageNo=&pageSize=`
- `DELETE /note/translate/{id}`
- `POST /note/translate/tts`，body `{ text, lang, voice? }` → `audio/mpeg` 流（响应头标注是否命中缓存）

### 4.5 数据模型

`note_translation`：

`id`、`user_id`、`source_text`(1000)、`source_lang`、`target_lang`、`translated_text`(4000)、`phonetic`、`part_of_speech`、`model_id`、`model_name`、`doc_id`、`selection_start`、`selection_end`、`favorite`、`favorited_at`、`created_at`、`updated_at`、`deleted`。

索引：`(user_id, created_at)`、`(user_id, favorite, favorited_at)`。

`note_translation_audio`（音频缓存，可后置）：`text_hash` 主键、`lang`、`voice`、`model_id`、`mime`、`storage_key` / `bytes`、`size`、`created_at`、`last_used_at`。MVP 先落本地磁盘 `.data/ai-audio/{hash}.mp3`，后续接入媒体存储方案。

### 4.6 缓存与降级

- 翻译结果缓存键 `hash(text + targetLang + modelId)`，Redis 1 小时 / 表 7 天；命中直接返回并标记 `cached: true`，不重复计费。
- 词性/音标依赖模型结构化输出：提示词要求「只输出 JSON」，解析失败降级为纯文本译文，不阻塞主流程。
- 模型不可用：自动切备用模型；仍失败则提示「翻译服务暂不可用」，发音自动回退浏览器朗读。

---

## 5. 关键流程

```text
选中文字 → SelectionToolbar → POST /note/translate（Bearer）
  → 鉴权 → 限流/配额 → 缓存命中？
        命中 → 直接返回
        未命中 → 取默认 chat 模型 → Spring AI ChatClient（JSON 模式）
              → 解析译文/音标/词性 → 写入 note_translation → 异步写 ai_call_log
  → TranslateCard 渲染
点喇叭 → POST /note/translate/tts → 音频缓存命中？ → 返回 MP3 / 回退 speechSynthesis
点星标 → POST /note/translate/{id}/favorite → 历史面板置顶
```

---

## 6. 非功能要求

| 维度 | 要求 |
| --- | --- |
| 性能 | 选词翻译 P95 ≤ 2.5s；TTS 首播 ≤ 1.5s，缓存命中 ≤ 300ms |
| 可用性 | 模型故障可回落；错误按「超时 / 额度 / 密钥无效 / 内容过长」分类提示 |
| 安全 | api_key 加密且不回显；用户只能访问自己的翻译与收藏；管理接口按权限点鉴权 |
| 成本 | 单次 ≤500 字；日配额默认 200 次/人；缓存避免重复计费 |
| 数据 | 历史默认保留 180 天，Quartz 定时清理（已有调度能力） |

---

## 7. 分期计划

| 阶段 | 内容 | 验收标准 |
| --- | --- | --- |
| P0 模型管理与接入 | `ai_model` / `ai_call_log` 表、CRUD、连通性测试、默认模型、Spring AI 动态构建、管理页 | 后台新增模型后点测试可见延迟与回包；改配置无需重启 |
| P1 划词翻译 | 选区浮条、翻译接口、译文卡片、发音（TTS + 浏览器兜底） | 选中英文单词可出中文译文与发音 |
| P2 收藏与历史 | 收藏、历史列表/搜索/删除、设置页签、登录拦截 | 收藏项置顶；退出登录后清空缓存 |
| P3 治理与增强 | 限流配额、备用模型、日志看板、长文本流式、批量翻译 | 超限提示正确；故障可回落 |

---

## 8. 待确认事项

1. **未登录是否允许有限免费翻译？** 推荐不允许：模型调用有成本，且与「登录才有云端能力」一致，浮条只做登录引导。
2. **发音是否强依赖模型 TTS？** 推荐「模型 TTS 优先 + 浏览器 `speechSynthesis` 兜底」，避免供应商不支持 `audio/speech` 时功能不可用。
3. **目标语言范围？** 推荐首期中↔英 + 自动识别，界面预留日/韩。
4. **翻译历史是否随文档删除？** 推荐独立保留，由用户手动删除。
5. **模型密钥可见范围？** 推荐仅超管可改，普通管理员只见脱敏值与测试能力。

---

## 9. 与现有工程约定对齐

- **后端**：`Result<T>` 统一响应、`@PreAuthorize(权限常量)`、`@OperLog`、实体继承 `BaseLogicEntity`、MyBatis-Flex Mapper；新增 Liquibase 迁移 `005-create-ai-module.sql`（建表 + 菜单 + 超管授权），并纳入 `db.changelog-master.yaml`。
- **前端**：`/xw-api` 代理 + `HttpClient`（Bearer、`Result<T>` 拆包、写请求去重）；`Dialog`/`Toaster`；CSS 变量主题；偏好继续只存 `localStorage`。
- **依赖**：Spring AI 版本需与 Spring Boot 3.4.x 对齐（BOM 1.0.x），首次构建需联网拉取依赖。
