# 架构说明

## 1. 总览

仓库是 npm workspaces 单仓，四个工作区分别承担内核、契约、服务端与前端：

```
apps/web ───────┐
                ├──▶ packages/shared（zod 契约）
apps/server ────┤
                └──▶ packages/oracle（纯函数神谕）
deploy/         Docker 多阶段构建与 Compose 编排
scripts/        开发、可视化自检、评测
```

`packages/oracle` 不访问网络、数据库、文件系统或时钟，源码不引用第三方运行时库。服务端用它判断神的应答，前端用它重算复盘解释，因此两条路径的行为天然一致。

## 2. 模块边界

### `packages/oracle`

- 命题 AST 类型、解析与规范化（`parse.ts`、`types.ts`）。
- 可能世界枚举与三值求值（`world.ts`、`eval.ts`）。
- 应答算法与“沉默 / 吐词”的原因判定（`oracle.ts`）。
- 解析器系统提示词、示例与回复解读（`prompt.ts`）。
- 中英推演解释（`explain.ts`）。
- 影子解析器与离线评测用例（`mock.ts`、`bench.ts`）。

内核只做纯计算：输入是问题、局面、被问的神与随机数源，输出是词或沉默。它不知道 HTTP、数据库或模型 SDK 的存在。

### `packages/shared`

用 zod 定义所有请求 / 响应载荷、枚举、错误码和推导类型。服务端用它校验入参，前端用它收窄响应；新增字段或错误码时两侧同时获得类型检查。

### `apps/server`

- Hono 应用组装：`/api/auth`、`/api/game`、`/api/history`、`/api/admin`，以及 `/api/health`、`/api/ready`。
- `GameService`：开局、提问、判决、提示等用例。
- `node:sqlite` 数据访问、迁移、设置存储。
- LLM 客户端（OpenAI 兼容 `/chat/completions`）与问题解析器。
- 静态资源托管与 SPA 回退；带哈希的 `/assets/*` 永久缓存，入口页 `no-cache`。
- `cli.ts`：运维命令（重置 root）。
- 构建时用 esbuild 把 `main.ts` 与 `cli.ts` 打成单文件 CommonJS（`dist/main.cjs`、`dist/cli.cjs`），运行镜像不需要 `node_modules`。

所有依赖通过 `AppDeps` 注入，测试可以直接调用 `app.request()` 而不启动进程。

### `apps/web`

- React 19 + React Router；主要页面按路由懒加载，顶层错误边界兜底。
- Zustand 状态层：对局状态机、场景桥、账号、界面、历史、后台、提示条。
- React Three Fiber 场景：程序化神像、着色器、镜头调度、后期、HUD 投影。
- 业务页面：神殿、参询录与复盘、逻辑讲堂、管理后台、登录与改密。

依赖方向始终由应用指向共享包；`apps/server` 与 `apps/web` 互不引用。

## 3. 请求流

### 提问：解析 → 求值 → 应答

```
POST /api/game/:id/ask { god, question, askId }
  │
  ├─ JWT 认证 + 账号状态检查
  ├─ GameService.ask 事务内准入
  │    ├─ askId 已存在？→ 直接回放已有 move（幂等）
  │    ├─ 本局是否还有提问次数？
  │    └─ 同一局是否有提问在飞？
  │
  ├─ parser.parse(question)（事务外，可能访问语言服务）
  │    ├─ 规范化问题命中 LRU → 直接得到 Prop
  │    └─ LLM → JSON → 校验为 Prop 或 null
  │
  ├─ respond(prop, world, god, rng)
  │    ├─ 不是是非问题 / 任何世界都无法判定 → 沉默
  │    └─ 真理 / 谎言 → 按世界语言吐词；随机 / 当前局面无法判定 → 随机吐词
  │
  └─ 事务内写入 move（答案、原因、解析结果、是否消耗次数）
     返回 { move, questionsUsed }，不含真相
```

关键约定：

- **解析请求不携带真相**。提示词只包含公开设定和玩家原话，因此模型即使被诱导也无法泄露身份或语言含义。
- **解析结果与世界无关**，同一句话可以跨对局缓存。
- `unavailable`（语言服务不可用）不落库、不计次数，玩家可原样重试；其余沉默（`not_yes_no`、`undetermined`、`unparseable`）会落库但不计次数。只有真正吐出 `ja` / `da` 的回答才消耗提问次数。
- 同一 `askId` 的重试回放已有结果，不会重复消耗次数；同一局同时只允许一个提问在飞。

### 判决与复盘

```
POST /api/game/:id/verdict { verdict }
  ├─ 校验三种身份各使用一次
  ├─ 与数据库中的 identities 比较
  ├─ 写入 won / lost、玩家判决与结束时间
  └─ 返回 { won, identities, language, verdict, questionsUsed }
```

- 进行中的对局接口永远不返回真相；`GameView` 只含进度与问答记录。
- 已结束的对局详情（`GET /api/history/:id`）才公开身份、语言、玩家判决，以及每一问保存的 `reading`（命题 AST）。
- 前端复盘时用 `packages/oracle` 的 `causeOf`、`explain`、`describeReading` 现算解释。服务端只保存“问题被理解成了什么”，不保存“当时为什么那么回答”；解释由同一内核在已知真相后重放，所以展示的理由必然与当时行为一致。
- 管理员可以查看他人的已结束对局，但**不能**查看他人进行中对局的真相。

### 其他接口

- `/api/auth`：注册、登录、当前用户、修改密码。登录与注册按 IP 限流。
- `/api/history`：当前用户的参询录与战绩统计。
- `/api/admin`：总览、用户列表与停用、最近对局、语言服务配置读写与真实连通性测试。
- `/api/health`：存活探针；`/api/ready`：数据库读写、语言服务配置、前端产物检查。

## 4. 数据模型与迁移

SQLite 使用 WAL 模式、外键约束与 5 秒 busy timeout；写事务用 `BEGIN IMMEDIATE` 直接拿写锁。

| 表 | 用途与关键字段 |
| --- | --- |
| `users` | `id`（用户名）、`password_hash`、`is_admin`、`must_change_password`、`is_disabled`、`created_at`。 |
| `games` | `id`、`user_id`、`status`（`active` / `won` / `lost` / `abandoned`）、`identities`（JSON）、`language`（JSON）、`max_questions`、`hints_used`、`verdict`（JSON）、`created_at`、`finished_at`。 |
| `moves` | `id` 即客户端 `askId`、`game_id`、`seq`、`god`、`question`、`answer`（`ja` / `da` / `silence`）、`reason`、`reading`（命题 JSON）、`consumed`、`created_at`；`(game_id, seq)` 唯一。 |
| `settings` | 键值配置，如语言服务运行时覆盖、健康探针写入。 |
| `_migrations` | 已应用的迁移编号、名称与时间。 |

迁移在启动时自动执行，顺序前进、不提供回退：

1. `create-schema`：创建上述表与索引。
2. `import-legacy-python-tables`：若同一库文件中存在旧版 `user` / `gamesession` 表，则导入账号与对局，随后删除旧表。无法自洽还原真相的旧对局会被跳过。

每个迁移自带前置条件检查并整体运行在事务中，因此可以安全重跑。由于旧表导入会删除旧表，升级前应保留数据库备份。

## 5. 前端状态与 3D 渲染管线

### 状态层

- `gameStore`：一局对局的状态机。

  ```
  lobby ──start──▶ intro ──▶ deliberate ⇄ compose ──ask──▶ awaiting ──▶ deliberate
                                     │                                      │
                                     └────────────▶ verdict ──submit──▶ reveal
  ```

  负责取回进行中的对局、提问、提示、判决、终局详情与错误提示。每次提问至少“沉思” 1.7 秒，让缓存命中与真实推理的节奏尽量一致，减少等待时长这一侧信道，也保持节奏稳定。
- `sceneStore`：游戏状态与 3D 场景之间的桥。保存场景模式（`idle` / `intro` / `play` / `reveal`）、聚焦的神、悬停、沉思、开口事件、终局真相和平面模式标记。场景组件只在挂载时渲染一次，之后每帧直接读取该 store，不触发 React 重渲染。
- `uiStore`：侧面板、声音、画质与法则已读状态，持久化到 `localStorage`。
- `authStore`、`historyStore`、`adminStore`、`toastStore`：账号、参询录、后台与提示条。

### 3D 渲染

- `Backdrop` 先探测 WebGL 2：不可用就直接使用 CSS 平面背景；可用则懒加载 `TempleCanvas`。
- `TempleCanvas` 创建 R3F `Canvas`，按画质设置 DPR；上下文丢失后宽限 4 秒，仍无法恢复就退回平面模式。
- `Scene` 懒加载，包含程序化神殿、三尊神像、灯光、环境反射与镜头。神像几何由 `godFigure.ts` 生成，符文、光环、光柱等使用自定义着色器；环境光由 `Lightformer` 程序生成，不依赖外部贴图。
- `CameraRig` 按状态选择机位：全景、单神特写、开场高位、揭晓环视。机位只描述注视点与需要装入画面的范围，实际距离按画幅比例计算，因此宽屏与竖屏手机都能正确构图。位置、注视点与 FOV 用指数阻尼连续逼近，并叠加轻微鼠标视差与开口震屏。
- `Effects` 的后期顺序为景深 → 泛光 → SMAA → 颗粒与暗角 → ACES 色调映射。泛光在色调映射前计算，亮的物体才会发光。
- `GodAnchors` 每帧把神像头顶的两个挂点投影到屏幕坐标，写入名牌元素的 CSS 变量；`anchors.ts` 只保存 DOM 引用，使 HUD 与 3D 场景解耦。平面模式下名牌改用预设百分比定位。
- `prefers-reduced-motion` 会关闭开场飞行、鼠标视差、震屏与揭晓环视，并让回答词静止停留后消失。

### 画质与降级

- URL 参数 `?quality=high|low|auto` 可强制画质，选择会持久化。
- `auto` 会检测 `WEBGL_debug_renderer_info` 中的 SwiftShader / llvmpipe 等软件渲染标识。
- 轻量模式关闭后期特效，并把 DPR 降为 1；功能与流程完全不变。
- 无 WebGL、渲染异常或上下文无法恢复时退回平面模式；音频在首次用户交互后解锁。

## 6. 安全边界

- **真相隔离**：整个世界（`identities`、`language`）只在服务端 `GameService` 与数据库中；解析请求、缓存键值和进行中的接口响应都不包含它。
- **确定性求值**：模型的唯一职责是把自然语言翻译成命题。真值、沉默、随机吐词全部由 `packages/oracle` 计算，模型无法“算错”或偏袒。
- **无泄漏应答**：沉默只取决于问题本身在所有可能世界中是否可判定，与神的真实身份无关；对有意义的问题，随机之神也总会吐词。玩家无法用“是否沉默”区分随机之神。
- **鉴权**：JWT（`jose`）签名；密码用 bcrypt 哈希；登录与注册按 IP 每 5 分钟限流 20 次；`root` 为保留用户名；停用账号无法登录；初始密码账号必须先改密。
- **管理权限**：后台接口要求管理员；管理员不能停用自己或 `root`；不能查看他人进行中对局的真相。
- **配置校验**：生产环境必须提供至少 32 位的独立 `SECRET_KEY`，并拒绝已公开的旧默认值和开发密钥；配置不合法时服务直接拒绝启动。
- **密钥处理**：语言服务 API key 只存在服务端，后台仅回显末 4 位；日志不输出密钥。
- **解析约束**：命题最多 80 个节点、嵌套不超过 8 层；不属于是非问题的请求（开放问题、指令、悖论、套取提示词等）会被翻译为 `null`，由神以沉默回应。
- **容器与静态资源**：运行容器非 root、丢弃全部 capabilities、禁止提权；静态响应附带 CSP、`nosniff`、`DENY` 等安全头，并校验路径穿越。
