# 墨笺 ROADMAP

本文件记录当前版本（v0.1）之后的迭代计划。目标是把墨笺从「本地排版工具」演进为「可登录、可存储、可自定义主题的内容工作台」。

## 现状

- 前端：React 19 + CodeMirror 6 + Vite 8 + TypeScript 7
- 服务端：Node（TypeScript），负责 Markdown → UAST → HTML、MathJax 公式、主题 SCSS 编译、公众号接口
- 渲染：公式与 Mermaid 在构建 HTML 时内联 SVG，Mermaid 在浏览器端先转 PNG 再回传服务端
- 主题：9 套内置主题，SCSS 模板 + 注册表，位于 `server/core/themes`
- 登录：微信扫码登录使用独立 HttpOnly Cookie 会话；玄武平台提供账号注册与密码登录（验证码、RSA、Bearer Token）；React Router 管理 `/login`，Zustand 管理认证状态

## 一、登录体系与设置中心（v0.2）

**目标**：统一账号体系，为后续云端能力提供身份与授权基础。

- 已落地
  - `src/lib/httpClient.ts`：Axios 实例、Cookie 凭证、可选 Bearer 令牌、`Result<T>` 拆包、滑动续期、未认证回调与写请求去重
  - `LoginDialog.tsx`：微信扫码覆盖协议确认、加载、等待、授权确认、失败与过期刷新；玄武密码登录接入图形验证码、RSA 公钥加密与 Token 会话
  - 注册入口统一跳玄武平台，墨笺不重复实现注册表单
  - 主题、视图、设备模式等个性化配置继续仅存 localStorage，不上传服务端，也不因登录或退出而清空
- 登录方式
  - 微信扫码登录：墨笺独立会话，不等同于公众号授权
  - 玄武账号密码登录：用于后续云端文档和 API 能力
- 接口契约（对齐 `AuthController`）
  - `GET /auth/captcha`、`GET /auth/public-key`
  - `POST /auth/login`、`GET /auth/info`、`POST /auth/logout`
  - 统一返回 `Result<T>` 包装，错误码与 xw-platform 保持一致
- 后续微信账号互通（尚未实施）
  - 微信授权 Token 只在服务端交换，由玄武后端查询微信凭证是否已绑定账号
  - 已注册则直接签发玄武会话；未注册则使用微信资料自动注册并绑定
  - 不将微信 access_token 暴露给前端，也不把它与公众号凭证混用
- 设置中心
  - 账号信息、登录方式绑定、退出登录
  - 存储设置：对象存储提供商、Bucket、地域、CDN 域名
  - 渲染设置：图片格式、尺寸上限、是否外链图片
  - 偏好设置：默认主题、默认视图、编辑器字体
- 安全约束
  - AppSecret、对象存储 AK/SK 只从服务端环境变量读取，不提供浏览器配置或读取接口
  - 登录态使用 HttpOnly Cookie，配合 CSRF 校验
  - 所有写操作做归属校验，防止跨账号访问

## 二、媒体资源存储（v0.2 ~ v0.3）

**目标**：让图片、视频、Markdown 源文件不再只存在浏览器里。

- 存储抽象层：`StorageProvider` 接口（put / get / delete / signUrl），首期实现阿里云 OSS，随后补华为云 OBS、腾讯云 COS
- 资源模型：`asset(id, ownerId, kind, mime, size, hash, provider, key, createdAt)`
- 上传链路：前端直传临时凭证（STS）或经服务端中转，按体积阈值切换
- 文档云同步：草稿、历史版本、主题配置
- 配额与清理：单账号容量、超限提示、孤儿资源回收任务

## 三、后端架构与模板渲染引擎（v0.3）

**目标**：降低 Node 运行时依赖，把 Markdown 解析与渲染做成可移植内核。

- 现状问题：渲染引擎依赖 Node + sass + MathJax + juice，部署需要完整 Node 环境；解析与微信接口耦合在同一个进程
- 方案演进
  1. 短期：拆分 `renderer` 为独立模块，提供 `parse(markdown) → UAST` 与 `render(UAST, theme) → HTML` 两个纯函数接口
  2. 中期：用 Rust 实现解析与渲染内核（markdown-it / pulldown-cmark 生态），编译为 WASM，Node 与浏览器共用同一份内核
  3. 长期：WASM 内核 + 轻量 HTTP 网关（Rust/C++），Node 仅保留公众号等第三方对接
- 关键决策点
  - 主题 SCSS 编译前移到前端构建期，渲染内核只消费编译后的 CSS 变量指令
  - 公式渲染评估 MathJax WASM 或 KaTeX，减少运行时体积
  - 保持现有 UAST 结构不变，保证前后端契约稳定
- 交付物：`render-core` crate、WASM 包、Node 适配层、基准测试（10 万字文档渲染 < 300ms）

## 四、主题体系重构（v0.2）

**目标**：主题彻底前端化，支持通用模板与自定义主题。

- 迁移：`server/core/themes` 逐步下线，主题改为前端 `src/themes` 下的模板 + 样式
- 通用模板：`theme-template.scss` 定义标题、正文、引用、代码、表格、图片、分割线等语义变量；主题只覆盖变量
- 自定义主题
  - 主题编辑器：在设置面板调整主色、辅助色、字体、背景、圆角、间距，实时预览
  - 导出 / 导入：JSON 配置 + 可选背景图
  - 主题市场预留：主题包格式（manifest + scss/JSON + 资源）
- 书卷主题完善
  - 水墨风：叠加宣纸纹理背景图，标题用墨色渐变，引用块用印章式点缀
  - 学术风：宋体正文、脚注样式、图表题注
  - 新增 5 套书卷主题，配色取自《中国颜色图鉴》《中国纹样》，例如丹青回龙色、黛蓝、绛紫、缃色、黛绿等
  - 统一「视觉特征 + 阅读感受」的文案风格

## 五、公式、表格与图表渲染优化（v0.3）

**目标**：控制 HTML 体积与图片尺寸，兼顾公众号兼容性。

- 公式
  - 评估 MathJax SVG 精简、KaTeX HTML 方案、服务端预渲染缓存
  - 相同公式按 hash 缓存，避免重复内联
- 图表
  - 统一转换管线：SVG → Canvas → WebP（失败回退 PNG）
  - 尺寸策略：限制最大宽高与像素总量，按公众号正文宽度等比缩放
  - 体积策略：按质量梯度重试，超过阈值再降采样
  - 可选：上传到对象存储后以 URL 引用，减少正文体积
- 表格
  - 保留现有横向滚动容器方案，补充列宽启发式、窄屏折行策略
  - 超大表格（行数 / 列数阈值）提示拆分或转图片
- 性能
  - 渲染结果按「内容 hash + 主题」缓存
  - 长文档分片渲染，避免主线程阻塞

## 六、Tailwind CSS 评估（v0.2 决策）

**当前结论：暂不引入。** 登录组件参考了 Tailwind 原型的布局与交互，但实现继续使用项目现有 CSS 变量和语义类。

- 当前工作台和文章主题都依赖同一套 CSS 变量体系；现在加入 Tailwind 会形成两套设计令牌，增加主题跟随与暗夜模式的一致性成本
- 公众号文章最终需要语义化、内联后的 HTML，Tailwind 工具类不能替代 `server/core/themes` 的文章样式，也无法减少这条渲染链路
- 现有样式已覆盖弹窗、编辑器、主题面板和响应式布局，本次没有为了减少少量 CSS 而增加构建依赖
- 后续若自定义主题编辑器、设置中心和跨端组件显著增多，再评估 Tailwind CSS 4 + Vite 插件：仅在构建期生成样式，用 `@theme` 映射现有变量，关闭或隔离 Preflight，禁止进入文章最终 HTML，不使用运行时 CDN

## 七、AI 模型管理与翻译能力（v0.5）

**目标**：玄武后端自助接入 OpenAI 格式模型，墨笺提供划词翻译、发音、收藏与历史。详细方案见 [docs/ai-model-translation-plan.md](docs/ai-model-translation-plan.md)。

- 模型管理（玄武 `ai` 模块）
  - `ai_model`：展示名、provider、base_url、api_key（加密存储、不回显）、model_name、类型（chat/tts）、温度、超时、默认标记、启停
  - `ai_call_log`：场景、模型、字符数、token、耗时、成功与否、错误码
  - 管理接口：CRUD、启停、设为默认、连通性测试；权限点 `ai:model:*`，菜单「AI 能力 / 模型管理」
- 模型接入（Spring AI）
  - `spring-ai-bom` + `spring-ai-starter-model-openai`，按数据库配置动态构建 `OpenAiChatModel` 并按 id 缓存，改配置不需要重启
  - 兼容任意实现 `/v1/chat/completions` 的服务（OpenAI、DeepSeek、vLLM、Ollama `/v1`、OneAPI 网关等）
  - 统一超时、重试、熔断与备用模型；Redis 做用户级 QPS 与日配额
- 划词翻译（墨笺）
  - 选区浮条 → 译文卡片（原文、译文、音标/词性、语言切换）
  - 发音：服务端 TTS 优先（音频按 hash 缓存），失败回退浏览器 `speechSynthesis`
  - 收藏与翻译历史：服务端存储，支持搜索、复制、重播、删除，收藏置顶
  - 未登录沿用点赞的分流方式：入口可见但引导登录，不产生服务端记录
- 非目标：对话式写作助手、润色/续写、RAG、计费账单、语音识别

## 八、最终编译与分发方案（最后实施）

**原则**：Web 功能、主题格式、渲染内核和接口契约稳定后再启动；桌面与移动端复用同一份 `dist` 前端，不为各端复制业务逻辑。

- 前置条件
  - Node 专属的渲染逻辑完成模块拆分或 WASM 化；移动端只保留远程 API 与浏览器/WASM 能力
  - AppSecret、对象存储密钥仍由远程服务端保管，不打入任何安装包
  - 完成本地草稿迁移、离线提示、文件导入导出与登录回调方案
- PC：优先采用 **Tauri 2**（成熟开源，系统 WebView + Rust 外壳）
  - Windows 输出 MSI/NSIS，macOS 输出 DMG，Linux 输出 AppImage/deb
  - 使用 Tauri 文件对话框、窗口管理、安全存储与自动更新能力
  - 若团队最终确定不引入 Rust 构建链，备选 Electron；只保留一种桌面实现，不并行维护
- Android / iOS：采用 **Capacitor**（成熟开源，复用 React Web 应用）
  - Android 通过 Android SDK + Gradle 输出 AAB（上架）与 APK（测试）
  - iOS 通过 macOS + Xcode 签名并输出 IPA/App Store 包
  - 使用 Capacitor 插件处理文件系统、分享、安全存储、Deep Link 与扫码登录回跳
- 发布保障：版本号与 changelog、代码签名、安装/升级/回滚验证、崩溃日志与最小系统版本矩阵

## 里程碑

| 版本 | 内容 |
| --- | --- |
| v0.2 | 登录体系与设置中心、主题前端化、新增 5 套书卷主题 |
| v0.3 | 媒体存储（OSS/OBS/COS）、渲染内核 WASM 化、图片格式与体积策略 |
| v0.4 | 自定义主题编辑器、主题市场、文档云同步与历史版本 |
| v0.5 | AI 模型管理（Spring AI + OpenAI 兼容接入）、划词翻译、发音、收藏与翻译历史 |
| v1.0 | Web 功能冻结后评估并接入 Tauri 2 / Capacitor，完成 PC、Android、iOS 签名与分发 |

## 约束与原则

- 所有密钥与第三方凭证仅存服务端
- 渲染结果必须可复现：同一 Markdown + 主题输出稳定 HTML
- 主题新增保持「一个模板 + 一条注册」的低成本模式
- 公众号兼容性优先：任何渲染优化先在公众号编辑器实测
