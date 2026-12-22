# 墨笺媒体资源存储设计方案

- **状态**：待评审（评审通过前不进入实现）
- **对应路线图**：`ROADMAP.md` 第二章「媒体资源存储（v0.2 ~ v0.3）」
- **本轮选定方向**：媒体资源存储
- **不纳入本轮设计范围**：后端渲染内核 WASM 化、主题市场、完整文档云同步/历史版本（但预留扩展接口）

> 选择说明：登录体系已经具备微信扫码与玄武平台两条身份链路，公众号发布也已存在图片上传流程；媒体存储可以直接补齐「写作—资源管理—发布」之间的缺口。后端渲染内核重构影响面大、涉及运行环境与语言栈调整，适合作为下一阶段独立评审。

---

## 1. 背景与现状

当前墨笺是本地优先的 Markdown 工作台：

- 文档正文与文件树保存在浏览器 `localStorage`（`src/lib/localDocs.ts`）。
- 正文中的图片主要有三种来源：
  1. 外部 `http(s)` 图片 URL；
  2. 本地相对路径图片（公众号发布时由 `server/wechat/images.ts` 读取项目目录内文件）；
  3. 浏览器端 Mermaid 渲染出的 `data:image/...` 临时图片。
- 公众号发布时，服务端 `uploadContentImages` 会把 `data:` 与本地路径图片上传至微信素材库，`http(s)` 外链保持原样。
- 登录态：
  - 微信扫码：由 Node 服务签发 HttpOnly Cookie 会话（`server/api/session.ts`），身份为 `openid`；
  - 开放平台账号：前端保存 Bearer Token，通过 `/xw-api` 代理访问玄武平台。
- 服务端配置全部来自 `.env.dev` / `.env.prod`，无数据库依赖，本地缓存位于 `.data/`。

### 当前缺口

1. 图片、视频、Markdown 源文件只存在浏览器或本地磁盘，换设备/清缓存后丢失。
2. 没有统一资源模型、归属校验、配额与孤儿资源清理。
3. 正文图片依赖外链或临时 data URI，无法保证长期可访问。
4. 公众号发布与资源存储耦合：每次发布都要重新解析图片，无法复用已存储资源。
5. 未来设置中心里的存储配置、云同步、历史版本、自定义主题背景都缺少统一的媒体存储底座。

---

## 2. 目标与非目标

### 2.1 目标

- 建立统一的 `StorageProvider` 存储抽象层，首期实现：
  - `local`：本地文件存储，用于开发、测试与单机部署；
  - `oss`：阿里云 OSS；
  - 随后补充 `obs`（华为云 OBS）与 `cos`（腾讯云 COS）。
- 建立资源模型 `asset` 与元数据仓储，支持归属、去重、配额与回收。
- 提供两种上传链路：服务端中转上传与前端直传（预签名上传票据），按文件体积阈值切换。
- 编辑器支持上传/粘贴/拖拽图片，正文写入稳定资源 URL。
- 公众号发布链路能够识别墨笺资源 URL，直接读取已存储对象并上传到微信素材库。
- 所有密钥、Bucket、地域、CDN 域名只从服务端环境变量读取，不提供浏览器配置或读取接口。

### 2.2 非目标（本轮不做）

- 视频转码、图片压缩/裁剪/CDN 图片处理参数。
- 跨地域容灾、多副本、跨云自动迁移。
- 完整的文档云同步与历史版本（下一阶段独立设计，但资源 ID 可直接被文档版本引用）。
- 公开资源市场、团队空间与共享权限。
- 浏览器端直传所需的复杂 STS 角色体系；首期优先使用「预签名上传票据」，降低密钥暴露面与配置成本。

---

## 3. 总体架构

```text
┌──────────────────────────── 浏览器 ────────────────────────────┐
│ EditorPane / 粘贴、拖拽、图片工具栏                              │
│ MediaApi（HttpClient + 平台 Bearer / Cookie）                   │
└───────────────────────────────┬─────────────────────────────────┘
                                │ /api/assets*、/api/media/:id
┌───────────────────────────────▼─────────────────────────────────┐
│ Node 服务（server/media）                                       │
│  ├─ 身份解析 AuthContext（Cookie 微信会话 / 平台 Bearer 校验）    │
│  ├─ AssetService（校验、去重、配额、状态流转）                    │
│  ├─ AssetRepository（元数据）                                   │
│  ├─ StorageProvider Registry（local / oss / obs / cos）          │
│  └─ 清理任务（过期 pending、已删除对象）                          │
└───────────────┬───────────────────────────────┬─────────────────┘
                │                               │
        ┌───────▼────────┐              ┌───────▼─────────┐
        │ 元数据仓储      │              │ 对象存储         │
        │ SQLite / 文件   │              │ local/OSS/OBS/COS│
        └────────────────┘              └─────────────────┘
```

### 关键分层原则

- 路由层只做参数校验、身份解析与响应包装，不直接操作对象存储。
- `StorageProvider` 只感知 key 与对象，不感知用户和业务。
- `AssetService` 负责业务规则：文件校验、权限、配额、去重、状态机。
- 对象 key 由服务端生成，绝不使用用户原始文件名拼接。
- 正文引用与元数据分离：Markdown 只保存稳定资源 URL，资源元数据由服务端保管。

---

## 4. 资源模型

### 4.1 `Asset` 字段

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | 资源 ID，建议 `ast_` + ULID/UUID，不可猜测 |
| `ownerId` | string | 归属标识，见 4.2 |
| `kind` | `'image' \| 'video' \| 'markdown'` | 资源类型枚举 |
| `mime` | string | 服务端嗅探得到的真实 MIME，不信任客户端声明 |
| `ext` | string | 与 MIME 对应的扩展名 |
| `size` | number | 字节数 |
| `sha256` | string | 内容 SHA-256，用于去重与完整性记录 |
| `provider` | `'local' \| 'oss' \| 'obs' \| 'cos'` | 实际存储提供方 |
| `key` | string | 对象存储 key |
| `width` / `height` | number \| null | 图片/视频尺寸（可异步补齐） |
| `originalName` | string | 原始文件名，仅用于展示，已做长度与控制字符清理 |
| `status` | `'pending' \| 'active' \| 'deleting' \| 'deleted'` | 生命周期状态 |
| `createdAt` / `updatedAt` | number | 毫秒时间戳 |
| `deletedAt` | number \| null | 删除时间 |
| `meta` | JSON | 云厂商 ETag、请求 ID 等扩展信息 |

### 4.2 归属标识（评审重点）

在账号体系完全统一前，采用命名空间隔离：

- 开放平台账号：`platform:<userId>`
- 微信扫码账号：`wechat:<openid>`

后续微信与平台账号互通落地后，通过账号绑定表将两个命名空间归并到统一主体；历史资源保留原 `ownerId`，查询时通过绑定关系映射。**不在本模块硬编码微信 openid 与平台账号的等价关系。**

服务端身份解析顺序：

1. 若请求携带平台 `Authorization: Bearer <token>`，由 Node 服务向玄武平台 `/auth/info` 校验（短 TTL 缓存，不记录 Token 明文），得到 `platform:<userId>`；
2. 否则读取墨笺 HttpOnly Cookie 会话，得到 `wechat:<openid>`；
3. 两者都没有则返回 `401`，不提供匿名上传。

### 4.3 元数据仓储

建议使用**文件型 SQLite** 作为首期元数据仓储，原因：

- 资源存在唯一索引（`ownerId + sha256`）、配额统计、状态流转与批量清理，关系型查询更可靠；
- 单机 Node 部署即可，无需额外服务；
- 通过 `AssetRepository` 接口隔离，后续可迁移 PostgreSQL。

运行环境若固定为 Node 20，可引入 `better-sqlite3`；若统一升级到 Node `>=22.12`，可使用内置 `node:sqlite`。评审时需确认这一依赖选择。

数据库建议索引：

- `UNIQUE(ownerId, sha256)`（仅针对 `active` 资源，可通过部分索引或应用层处理）
- `INDEX(ownerId, createdAt DESC)`
- `INDEX(status, createdAt)`
- `INDEX(key)`

`local` 对象的二进制文件仍存放在 `.data/assets/blobs/`，不进入数据库 BLOB。

---

## 5. 存储抽象层

```ts
export type MediaProviderName = 'local' | 'oss' | 'obs' | 'cos';

export interface PutObjectInput {
  key: string;
  body: Buffer | Readable;
  contentType: string;
  size: number;
  cacheControl?: string;
}

export interface StoredObjectHead {
  size: number;
  contentType?: string;
  etag?: string;
}

export interface UploadTicket {
  mode: 'form' | 'put';
  url: string;
  method: 'POST' | 'PUT';
  fields?: Record<string, string>;
  headers?: Record<string, string>;
  expiresAt: number;
}

export interface StorageProvider {
  readonly name: MediaProviderName;

  putObject(input: PutObjectInput): Promise<{ etag?: string }>;
  getObject(key: string, range?: { start: number; end: number }): Promise<{
    body: Readable;
    contentType?: string;
    contentLength?: number;
    etag?: string;
  }>;
  headObject(key: string): Promise<StoredObjectHead | null>;
  deleteObject(key: string): Promise<void>;
  /** 用于服务端中转或内部访问的短期签名地址 */
  signGetUrl(key: string, expiresInSeconds: number): Promise<string>;
  /** 直传：返回限定 key、大小、Content-Type 与有效期的上传票据 */
  createUploadTicket(input: {
    key: string;
    contentType: string;
    size: number;
    expiresInSeconds: number;
  }): Promise<UploadTicket>;
}
```

实现建议：

- `local`：`putObject` 先写临时文件再原子重命名；`signGetUrl` 返回 `/api/media/:id?exp=...&sig=...`；`createUploadTicket` 不支持直传（抛明确错误），开发环境统一走中转。
- `oss`：官方 `ali-oss` / 服务端 SDK；直传票据使用限定 key 与 `content-length-range` 的 PostObject 策略或预签名 PUT。
- `obs`：华为云 OBS Node SDK。
- `cos`：腾讯云 COS Node SDK。
- 前端永远拿不到长期 AK/SK；直传票据只对单个 key、指定大小、指定 Content-Type 在有效期内有效。

对象 key 规范（服务端生成）：

```text
owners/<sha256(ownerId) 前 16 位>/<yyyy>/<mm>/<assetId>.<ext>
```

不在 key 中暴露 openid、用户名或原始文件名。

---

## 6. 上传与访问流程

### 6.1 中转上传（小文件默认链路）

适用于图片、Markdown 源文件等小文件（阈值建议 `MEDIA_RELAY_MAX_BYTES = 8 MiB`，可配置）：

1. 前端 `POST /api/assets`（`multipart/form-data` 或原始二进制 + `X-File-Name`）；
2. 服务端解析身份 → 流式读取并限制大小 → 嗅探真实类型 → 计算 SHA-256；
3. 校验类型白名单、大小上限、配额；
4. 命中同一 owner 下相同 SHA-256 的 `active` 资源则直接返回已有资源（去重）；
5. 否则生成 `assetId`/`key`，调用 `provider.putObject`，写入元数据 `status=active`；
6. 返回 `AssetDTO` 与稳定访问 URL。

优点：服务端可完整校验内容、计算哈希、防止伪造类型；缺点：占用服务端带宽与请求时长。

### 6.2 前端直传（大文件链路）

适用于超过阈值的图片/视频（视频阶段再启用）：

1. `POST /api/assets/tickets` 提交 `{ fileName, mime, size, kind, sha256? }`；
2. 服务端校验类型、大小、剩余配额，创建 `pending` 资源记录并返回上传票据；
3. 浏览器直传对象存储（按票据的 URL、fields/headers）；
4. `POST /api/assets/:id/complete`；
5. 服务端 `headObject` 校验对象存在、大小与 Content-Type 在票据允许范围内；不匹配则删除对象并返回错误；
6. 更新为 `active` 并返回 `AssetDTO`。

限制：票据有效期建议 10 分钟；`pending` 超过 24 小时由清理任务删除对象与记录。直传路径的服务端 SHA-256 校验可先信任客户端声明并对小对象回读校验，后续按需要引入后台 Worker 校验。

### 6.3 资源访问 URL

Markdown 正文中保存稳定 URL：

```text
{MEDIA_PUBLIC_BASE}/{assetId}
```

- 开发环境默认 `MEDIA_PUBLIC_BASE=http://127.0.0.1:3100/api/media`；
- 生产环境必须显式配置为可外部访问的 HTTPS 地址（可指向 `/api/media`，也可指向 CDN 域名）。

`GET /api/media/:id` 行为：

- 按不透明 `assetId` 读取 `active` 资源并流式返回对象内容；
- 响应头使用服务端存储的真实 `Content-Type`，并设置 `X-Content-Type-Options: nosniff`；
- 图片内容不可变，设置 `Cache-Control: public, max-age=31536000, immutable`；
- 支持 `ETag` / `If-None-Match`；视频阶段再补 `Range` 分段响应；
- 资源不存在或已删除返回 `404`。

**安全取舍**：首期内容读取采用「不透明 ID 公开读」，便于 Markdown 预览、富文本复制与公众号抓取；列表、上传、删除、配额查询全部需要登录并校验归属。若后续需要私密文档，再增加 `visibility=private` 与短期签名 URL 策略，不影响现有 `asset` 模型。

---

## 7. HTTP 接口草案

统一前缀 `/api/assets`，与现有 Node API 风格一致，使用 JSON 响应；错误格式 `{ error: string, code: string }`。

| 方法与路径 | 作用 | 登录要求 |
| --- | --- | --- |
| `POST /api/assets` | 中转上传并创建资源 | 是 |
| `POST /api/assets/tickets` | 申请直传上传票据 | 是 |
| `POST /api/assets/:id/complete` | 完成直传并激活资源 | 是，且为 owner |
| `GET /api/assets` | 分页列出当前用户资源（支持 `kind` 过滤） | 是 |
| `GET /api/assets/:id` | 查询资源元数据 | 是，且为 owner |
| `DELETE /api/assets/:id` | 删除资源（软删除 + 异步清理对象） | 是，且为 owner |
| `GET /api/assets/usage` | 当前配额与已用空间 | 是 |
| `GET /api/media/:id` | 读取资源内容 | 否（不透明 ID） |

错误码建议：

- `UNAUTHORIZED`（401）、`FORBIDDEN`（403）
- `INVALID_FILE_TYPE`（400）、`FILE_TOO_LARGE`（413）
- `QUOTA_EXCEEDED`（403）
- `UPLOAD_TICKET_INVALID` / `UPLOAD_INCOMPLETE`（400）
- `NOT_FOUND`（404，跨用户访问统一返回 404，避免资源枚举）
- `PROVIDER_UNAVAILABLE`（503）

---

## 8. 文件校验与类型白名单

首期白名单：

| kind | MIME / 格式 | 默认大小上限 | 说明 |
| --- | --- | --- | --- |
| `image` | `image/png`、`image/jpeg`、`image/webp`、`image/gif` | 10 MiB | 通过魔数识别，不信任扩展名与请求 MIME |
| `markdown` | UTF-8 文本（`.md`/`.markdown`/`.txt`） | 5 MiB | 校验 UTF-8，不执行内容 |
| `video` | `video/mp4`、`video/webm` | 200 MiB | 第二阶段启用直传 |

安全规则：

- 禁止 SVG、HTML、可执行文件与压缩包进入首期白名单，避免脚本型资源引发 XSS。
- 图片尺寸通过读取文件头获取（PNG IHDR / JPEG SOF / GIF / WebP），解析失败时记录为空但不阻塞上传。
- 文件名仅作展示字段，服务端截断、去除控制字符；对象 key 与用户输入无关。
- 中转上传在流式读取阶段超限立即中断，避免内存放大。

---

## 9. 编辑器与发布链路集成

### 9.1 编辑器侧

- 图片工具栏、粘贴图片、拖拽图片文件：
  - 已登录且媒体能力可用：调用 `/api/assets` 上传，成功后插入 Markdown：
    `![文件名]({MEDIA_PUBLIC_BASE}/{assetId})`
  - 未登录或上传失败：保留现有「插入外链 / 本地路径」能力，并给出统一消息提示，不阻塞写作。
- 上传中显示轻量状态；失败不修改正文。
- 本地文档结构不变，正文只是多了一种稳定 URL；离线和历史文档可继续使用外链/本地路径。

### 9.2 渲染与复制

- `/api/convert` 无需理解存储实现，资源 URL 作为普通 `http(s)` 图片通过现有渲染器与安全过滤。
- 复制「通用 HTML」时使用公开资源 URL，可直接粘贴到任意富文本编辑器。
- Markdown 导出保留资源 URL。

### 9.3 公众号发布

在 `server/wechat/drafts.ts` 的发布链路中增加资源解析步骤：

1. 从渲染后的 HTML 提取图片地址；
2. 若地址属于墨笺资源 URL（匹配 `MEDIA_PUBLIC_BASE` 或资源路径规则），解析出 `assetId`；
3. 通过 `AssetService` 读取资源元数据与对象字节（服务端内部访问，无需走公网）；
4. 沿用现有微信素材上传逻辑上传，并用微信 CDN 地址替换正文；
5. 同一 `assetId` 可在 `.data/cache/wechat-assets.json` 缓存微信素材 URL，发布时优先复用；微信素材失败时回退重新上传。

> 这样即使 `MEDIA_PUBLIC_BASE` 是内网地址或需要登录访问，公众号发布仍可正常完成。

---

## 10. 配额、去重与回收

### 10.1 配额

- 单账号默认配额 `MEDIA_QUOTA_BYTES = 1 GiB`（环境变量可配置）。
- 上传前计算 `active + pending` 占用；直传在创建票据时预占大小，失败/过期释放。
- 超限返回 `QUOTA_EXCEEDED`，前端展示已用/上限与可清理建议。
- 先做账号级配额，团队配额与按类型配额留到后续扩展。

### 10.2 去重

- 同一 `ownerId` 下 `sha256 + size` 相同且状态为 `active` 时复用已有资源，不重复占用存储与配额。
- 跨账号不做去重，避免引用计数与隐私耦合。
- 软删除后的资源在物理清理前再次上传，按新资源创建或恢复原记录，由实现阶段二选一（建议恢复原记录以复用对象，但重新校验 owner）。

### 10.3 孤儿清理

后台任务（启动后延迟执行 + 每日定时）：

- `pending` 超过 24 小时：删除对象、标记 `deleted`；
- `deleting` 超过 7 天：重试删除对象并物理清理元数据；
- 记录清理数量与失败原因，失败不影响主服务；
- 后续文档云同步上线后，可增加「按文档引用扫描孤儿资源」的二次校验。

---

## 11. 环境变量与配置

配置全部放在 `.env.dev` / `.env.prod`，不提供界面读取或修改入口。

| 变量 | 必填 | 说明 |
| --- | --- | --- |
| `MEDIA_PROVIDER` | 否 | `local`（默认，仅开发/单机） / `oss` / `obs` / `cos` |
| `MEDIA_PUBLIC_BASE` | 生产必填 | 资源访问基址，如 `https://mdnote.example.com/api/media` 或 CDN 域名 |
| `MEDIA_CDN_DOMAIN` | 否 | 可选 CDN 加速域名，配置后生成资源 URL 时优先使用 |
| `MEDIA_RELAY_MAX_BYTES` | 否 | 中转上传阈值，默认 `8388608`（8 MiB） |
| `MEDIA_MAX_IMAGE_BYTES` | 否 | 图片上限，默认 10 MiB |
| `MEDIA_MAX_MARKDOWN_BYTES` | 否 | Markdown 文件上限，默认 5 MiB |
| `MEDIA_MAX_VIDEO_BYTES` | 否 | 视频上限，默认 200 MiB |
| `MEDIA_QUOTA_BYTES` | 否 | 单账号配额，默认 1 GiB |
| `MEDIA_DATA_DIR` | 否 | 元数据与 local 对象目录，默认 `.data/media` |
| `OSS_REGION` / `OSS_BUCKET` / `OSS_ENDPOINT` | 使用 oss 时必填 | 阿里云 OSS 配置，`ENDPOINT` 可留空 |
| `OSS_ACCESS_KEY_ID` / `OSS_ACCESS_KEY_SECRET` | 使用 oss 时必填 | 仅服务端使用，禁止返回前端 |
| `OBS_...` / `COS_...` | 对应 provider 时必填 | 华为云 OBS / 腾讯云 COS 同类配置 |

启动校验：`MEDIA_PROVIDER != local` 时若关键配置缺失，生产环境应启动失败并给出明确日志；开发环境可回退 `local` 并打印警告。

---

## 12. 前端模块规划

- `src/lib/mediaApi.ts`：资源上传、票据、完成、列表、删除、配额 API；使用独立 `HttpClient` 实例并注入平台 Token 读取函数，同时保留 `withCredentials` 以支持微信 Cookie 会话。
- `src/hooks/useMediaUpload.ts`：上传状态、进度、错误转换、重试入口。
- 编辑器集成：图片工具栏、`paste` / `drop` 事件中识别图片文件并上传；失败时调用全局 `notify`。
- 可选后续 UI：资源管理面板（列表、占用、删除），首期先以编辑器上传与提示为主。
- `shared/types.ts` 增加资源 DTO 与能力声明，`/api/capabilities` 返回 `media: { configured, provider, maxUploadBytes, quotaBytes? }` 供前端判断是否显示上传入口。

---

## 13. 安全设计

- **凭证隔离**：AK/SK、Bucket、CDN 域名只从服务端环境变量读取；不提供读取或修改接口；日志中不打印密钥与 Token。
- **身份与归属**：写操作必须登录；资源查询/删除校验 owner，跨用户统一返回 404 防止探测。
- **上传安全**：
  - 直传票据限定单个 key、Content-Type、大小范围与有效期；
  - 完成阶段用 `headObject` 复核对象；
  - 中转上传流式限制大小，拒绝超限请求。
- **内容安全**：
  - 服务端嗅探真实类型，拒绝 SVG/HTML/脚本文件；
  - 资源响应使用存储的真实 MIME、`nosniff`、禁止 `Content-Disposition: attachment` 以外的执行；
  - 防止对象 key 路径穿越，key 全部服务端生成。
- **滥用防护**：配额、类型大小上限、必要的按 IP/账号上传频率限制；票据申请与完成接口幂等。
- **CSRF**：沿用 `isSameOriginRequest` 校验写请求；Cookie 会话为 `SameSite=Lax + HttpOnly`。
- **错误隐藏**：上游云厂商错误只返回通用错误码，详细错误写服务端日志。

---

## 14. 实施阶段与验收

### 阶段 0：评审（当前）

- 评审本方案，确认第 15 节待决问题；评审通过后拆解实现任务。

### 阶段 1：本地存储与基础链路

- 交付：
  - `shared` 资源类型与能力声明；
  - `StorageProvider` 接口与 `LocalStorageProvider`；
  - `AssetRepository`、`AssetService`、身份解析；
  - 中转上传、元数据查询、删除、`/api/media/:id`；
  - 编辑器图片上传/粘贴/拖拽集成；
  - 基础配额与过期 `pending` 清理。
- 验收：
  - 上传图片成功返回资源 URL，正文预览正常；
  - 拒绝 SVG、伪造 MIME、超限与超配额文件；
  - 未登录上传 401，跨账号查询/删除 404；
  - 去重、删除、刷新后资源仍可访问；
  - `npm run typecheck`、`npm run build` 通过。

### 阶段 2：对象存储与直传

- 交付：`OssStorageProvider`、预签名票据、直传完成校验、CDN 配置、发布链路资源解析与微信素材缓存。
- 验收：
  - 小文件走中转、大文件走直传；
  - 票据过期/篡改 key 被拒绝；
  - 公众号发布能将墨笺资源 URL 替换为微信 CDN 地址；
  - local provider 与 oss provider 通过同一组契约测试。

### 阶段 3：多云与扩展

- 补充 OBS / COS provider；
- 视频上传与 Range 读取；
- 资源管理面板与引用扫描清理；
- 为文档云同步、历史版本、自定义主题背景提供资源引用接口。

---

## 15. 待评审确认项

1. **归属命名空间**：是否接受 `platform:<userId>` / `wechat:<openid>` 双命名空间及后续绑定归并方案？
2. **元数据存储**：首期采用 SQLite（`better-sqlite3` 或 Node 内置 `node:sqlite`）是否可接受？是否允许增加对应依赖？
3. **读取策略**：资源内容采用「不透明 ID 公开读」是否满足当前预览、复制与公众号场景？是否需要首期就支持私有资源签名访问？
4. **上传阈值与限制**：中转阈值 8 MiB、图片 10 MiB、Markdown 5 MiB、默认配额 1 GiB 是否合适？
5. **直传实现**：首期是否只需预签名上传票据，不接入 STS 临时凭证？
6. **视频范围**：视频是否放到阶段 3，先完成图片与 Markdown 源文件？
7. **公开访问基址**：生产 `MEDIA_PUBLIC_BASE` 是由部署方配置为墨笺域名 `/api/media`，还是要求直接使用 CDN 域名？
