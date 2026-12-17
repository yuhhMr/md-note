# 墨笺 ROADMAP

本文件记录当前版本（v0.1）之后的迭代计划。目标是把墨笺从「本地排版工具」演进为「可登录、可存储、可自定义主题的内容工作台」。

## 现状

- 前端：React 19 + CodeMirror 6 + Vite 8 + TypeScript 7
- 服务端：Node（TypeScript），负责 Markdown → UAST → HTML、MathJax 公式、主题 SCSS 编译、公众号接口
- 渲染：公式与 Mermaid 在构建 HTML 时内联 SVG，Mermaid 在浏览器端先转 PNG 再回传服务端
- 主题：9 套内置主题，SCSS 模板 + 注册表，位于 `server/core/themes`
- 登录：仅接入微信开放平台扫码登录，凭证存于浏览器会话

## 一、登录体系与设置中心（v0.2）

**目标**：统一账号体系，为后续云端能力提供身份与授权基础。

- 登录方式
  - 微信扫码登录（沿用现有能力，改为走后端会话）
  - 手机号 + 短信验证码登录
  - 账号密码登录（RSA 加密传输，见 `xw-platform` 的 `/auth/public-key`）
  - 对接自建后台（xw-platform）的登录态，支持单点续期与退出
- 接口契约（对齐 `AuthController`）
  - `GET /api/auth/captcha`、`GET /api/auth/public-key`
  - `POST /api/auth/login`、`POST /api/auth/login/phone`、`POST /api/auth/sms/send`
  - `POST /api/auth/wx/qrcode`、`GET /api/auth/wx/qrcode/status`
  - `GET /api/auth/info`、`POST /api/auth/logout`
  - 统一返回 `Result<T>` 包装，错误码与 xw-platform 保持一致
- 设置中心
  - 账号信息、登录方式绑定、退出登录
  - 存储设置：对象存储提供商、Bucket、地域、CDN 域名
  - 渲染设置：图片格式、尺寸上限、是否外链图片
  - 偏好设置：默认主题、默认视图、编辑器字体
- 安全约束
  - AppSecret、对象存储 AK/SK 只在服务端保存，前端永远拿不到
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

## 里程碑

| 版本 | 内容 |
| --- | --- |
| v0.2 | 登录体系与设置中心、主题前端化、新增 5 套书卷主题 |
| v0.3 | 媒体存储（OSS/OBS/COS）、渲染内核 WASM 化、图片格式与体积策略 |
| v0.4 | 自定义主题编辑器、主题市场、文档云同步与历史版本 |

## 约束与原则

- 所有密钥与第三方凭证仅存服务端
- 渲染结果必须可复现：同一 Markdown + 主题输出稳定 HTML
- 主题新增保持「一个模板 + 一条注册」的低成本模式
- 公众号兼容性优先：任何渲染优化先在公众号编辑器实测
