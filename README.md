# 墨笺 md-note

把 Markdown 写成一篇文章，右侧实时渲染成可粘贴到公众号的排版。

墨笺是一个以「写作体验 + 排版质量」为核心的 Markdown 工作台：编辑器基于 CodeMirror 6，渲染侧用 unified + MathJax + highlight.js + Mermaid，主题用 SCSS 组织，复制与发布面向微信公众号场景做了针对性处理。

> 本文件同时作为应用启动时的默认示例文档，内容会直接出现在编辑器里。

## 功能特性

- **三种视图**：双栏对照、专注写入、预览视图，选择会持久化到 localStorage
- **多套主题**：经典主题（简约风 / 晴空蓝 / 活力橙 / 优雅紫 / 薄荷青）与书卷主题（学术风 / 水墨风 / 护眼绿 / 羊皮卷），支持「界面跟随主题」换肤
- **Markdown 工具栏**：标题、文本格式、列表、引用、代码、链接、图片、表格、分割线、数学公式、图表绘制等快捷编辑
- **表格选择器**：点阵拖选行列，也可直接输入行数与列数生成
- **公式与图表**：行内/块级公式渲染为 SVG，Mermaid 流程图、时序图、类图、状态图、甘特图、饼图在浏览器端渲染为图片
- **代码块**：highlight.js 高亮、横向滚动、GitHub 风格复制按钮（Octicons）
- **一键复制**：通用 HTML 与公众号排版两种格式，后者保留横向滚动容器
- **登录方式**：微信开放平台扫码登录，或玄武平台账号密码登录（验证码 + RSA + Token）
- **公众号能力**：使用独立公众号凭证上传正文图片、提交草稿，与登录状态解耦
- **本地优先**：草稿与偏好自动保存在浏览器，未登录也能排版与复制

## 快速开始

环境要求：Node.js `^20.19.0` 或 `>=22.12.0`（Vite 8 的要求）。

```bash
# 1. 安装依赖
npm install

# 2. 启动开发服务器（默认 http://127.0.0.1:3100）
npm run dev

# 3. 类型检查
npm run typecheck
```

## 构建与部署

```bash
npm run build   # 前端产物输出到 dist/，服务端产物输出到 dist/server/
npm start       # 以 Node 运行 dist/server/index.js
```

`dist/` 可直接交给 nginx 托管静态资源，`/api` 与 `/xw-api` 前缀反向代理到对应服务即可。

## 环境变量

开发环境读取 `.env.dev`，生产构建与运行读取 `.env.prod`；也可参考 `.env.example` 配置进程环境变量。

| 变量 | 说明 |
| --- | --- |
| `XW_PLATFORM_URL` | 玄武平台后端地址，开发默认 `http://localhost:8080` |
| `VITE_XW_PLATFORM_WEB_URL` | 玄武平台注册与账号管理入口 |
| `WECHAT_OPEN_APP_ID` / `WECHAT_OPEN_APP_SECRET` | 微信开放平台网站应用，用于扫码登录 |
| `WECHAT_OPEN_CALLBACK_BASE` | 扫码回调基址，留空时自动使用当前访问地址拼接 `/api/auth/callback`；生产建议填写与开放平台授权回调域一致的域名 |
| `WECHAT_MP_APP_ID` / `WECHAT_MP_APP_SECRET` | 公众号独立凭证，用于上传图片与提交草稿 |
| `PORT` / `HOST` | 服务端口与监听地址，默认 `3100` / `127.0.0.1` |

公众号密钥只在 Node 服务端使用，不会下发到浏览器，也不提供页面配置入口。

## 目录结构

```text
md-note/
├─ src/                # 前端：工作台、编辑器、预览与主题面板
│  ├─ components/      # EditorPane / PreviewPane / ScrollRail 等
│  ├─ hooks/           # useMermaid、useDebouncedValue
│  └─ lib/             # api、剪贴板、mermaid 转图
├─ server/             # Node 服务：解析、渲染、主题、公众号接口
│  ├─ core/            # Markdown → UAST → HTML、MathJax、主题 SCSS
│  └─ api/             # /api 路由与微信登录
├─ shared/             # 前后端共享类型与 mermaid 源码哈希
└─ vite.config.ts      # 开发期把 /api 挂成中间件
```

## 扩展主题

新增主题只需两步：

1. 在 `server/core/themes/` 下新建 `xxx.scss`（可 `@use 'accent' with (...)` 或 `@use 'paper' with (...)` 换色）；
2. 在 `server/core/themes/index.ts` 的 `THEMES` 数组补一条元信息，`id` 与文件名一致。

## 排版能力示例

### 公式

行内公式 $E = mc^2$，块级公式：

$$
\int_{-\infty}^{\infty} e^{-x^2} \, dx = \sqrt{\pi}
$$

### 表格

| 能力 | 说明 |
| --- | --- |
| 主题 | 经典 5 套 + 书卷 4 套，可自定义 |
| 公式 | LaTeX 转 SVG，粘贴后不丢 |
| 图表 | Mermaid 浏览器渲染为图片 |
| 复制 | 通用 HTML / 公众号排版 |

### 图表

```mermaid
flowchart LR
  A[写 Markdown] --> B[选择主题]
  B --> C[实时预览]
  C --> D[复制或提交草稿]
```

### 代码

```typescript
export function add(a: number, b: number): number {
  return a + b;
}
```

## 路线图

登录体系、云端存储、后端架构与渲染引擎的后续规划见 [ROADMAP.md](./ROADMAP.md)。

## 技术栈

React 19 · CodeMirror 6 · TypeScript 7 · Vite 8 · unified / remark · MathJax · highlight.js · Mermaid 13 · Sass · Node.js
