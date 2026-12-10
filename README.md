# 三神之谜（Three Gods）

「三神之谜」是经典逻辑谜题的沉浸式网页版本：三位神分别代表真理、谎言与随机，只用两个含义未知的词作答。玩家用自然语言向神提问，**语言模型只负责把问题翻译成命题，真相完全由确定性代码求值**——模型不接触谁是随机之神，也不知道 Ja 与 Da 的含义。项目已从 Python 重写为全栈 TypeScript，采用 npm workspaces 组织前后端与共享内核。

## 核心特性

- **神谕内核**：LLM 把自然语言问题编译为命题 AST，三值逻辑求值，无泄漏应答；同一句话跨对局缓存。终局复盘由前端用同一内核现算解释，展示的理由与实际行为永远一致。
- **沉浸式 3D 神殿**：程序化生成神像与符文着色器，推轨变焦特写、景深 / 泛光 / 颗粒后期、环视揭晓；HUD 名牌与神谕词由 3D 每帧投影定位。无 WebGL 时自动退回平面模式。
- **完整对局流程**：注册登录、三问 / 五问模式、逐级提示、判决与揭晓、逐步推演复盘、参询录；首次使用初始密码登录会强制改密。
- **逻辑讲堂**：讲解谜题、关键引理与三问解法，并提供「引理实验室」亲手对照直接问法与引理问法。
- **管理后台**：用户与对局总览、账号停用、语言服务配置（环境变量基线与运行时覆盖）及连通性测试。
- **中英双语界面**、合成音效、减少动效偏好与画质降级。

## 技术栈与目录

| 路径 | 内容 |
| --- | --- |
| `packages/oracle` | 神谕内核：命题 AST、三值求值、应答算法、解析提示词、推演解释与评测用例。纯函数，源码不引用第三方运行时库，前后端通用。 |
| `packages/shared` | 前后端共享契约：zod schema、请求 / 响应类型与错误码。 |
| `apps/server` | API 服务：Hono + `node:sqlite`，托管前端静态资源；esbuild 打包为单文件 CommonJS 产物，运行镜像不需要 `node_modules`。 |
| `apps/web` | 前端：React 19、React Three Fiber、drei、`@react-three/postprocessing`、Zustand、Tailwind CSS、i18next。 |
| `deploy` | Dockerfile 与 Compose 编排（正式 / 预演）。 |
| `scripts` | 开发启动、无头浏览器可视化自检、神谕评测。 |
| `docs` | 架构、玩法设计与神谕内核文档。 |

依赖方向：`apps/*` → `packages/shared`、`packages/oracle`；`packages/oracle` 不依赖服务端或前端，因此同一份求值代码可以同时用于应答与复盘。

## 快速开始

要求 Node.js **>= 22.13**（使用内置 `node:sqlite`）与 npm。

```bash
npm install
npm run dev
```

开发脚本会同时启动：

- API：`http://127.0.0.1:3001`（`tsx watch`，改源码即重启）
- 前端：`http://127.0.0.1:5173`（Vite，把 `/api` 代理到 API）

未提供 `LLM_MODEL` 时，开发脚本会自动进入 **影子解析模式**（`MOCK_LLM=true`），克隆下来即可运行；影子解析器只认常见问法，适合联调。接入真实模型时，可在仓库根目录创建 `.env.local` 并填写 `LLM_BASE_URL`、`LLM_API_KEY`、`LLM_MODEL`，或用同名环境变量启动。开发数据库位于 `.data/dev.sqlite`。

### 测试与检查

```bash
npm test            # Vitest：Node 项目（内核 / 服务端）+ Web 项目（jsdom）
npm run test:watch
npm run lint
npm run typecheck
npm run check       # typecheck + lint + test
```

### 构建与本地运行

```bash
npm run build       # 构建前端与 esbuild 服务端产物
npm start           # node apps/server/dist/main.cjs，默认 3000 端口并托管前端
```

构建后服务端从 `apps/web/dist` 读取静态资源，从 `data/database.db` 读取数据库（均可用 `STATIC_DIR`、`DATABASE_PATH` 覆盖）。生产环境必须提供独立的 `SECRET_KEY`，否则服务会拒绝启动。

### 辅助脚本

```bash
npm run visual-check   # 需先运行 npm run dev；用无头 Chrome 走完整流程并截图到 .data/shots/
npm run bench:oracle   # 用真实模型评测解析准确率；凭据来自 BENCH_LLM_* 或 ~/.codex/config.toml
```

`bench:oracle` 支持 `BENCH_CONCURRENCY`（并发数）与 `BENCH_INTERVAL_MS`（请求间隔），便于适配限流网关。当前生产使用的语言模型为 `deepseek-v4.1-flash`，解析评测 89/89。

## 部署

生产与预演环境均使用 Docker Compose，详见 [deploy/README.md](./deploy/README.md)。正式环境固定项目名 `3gods`、对外 3000 端口，数据卷为 `deploy/data`；预演环境使用 `3gods-staging`、8080 端口与 `deploy/data-staging`。

## 更多文档

- [架构说明](./docs/architecture.md)
- [玩法设计](./docs/game-design.md)
- [神谕内核](./docs/oracle.md)

## 许可证

[MIT](./LICENSE)
