# 部署指南

本目录包含正式与预演两套 Docker Compose 编排。镜像采用多阶段构建：构建层安装依赖并分别打包前端与服务端，运行层只保留产物，以非 root 用户 `node` 运行，不携带源码、工具链或 `node_modules`。

## 环境准备

- Docker Engine 与 Docker Compose v2（`docker compose` 子命令）。
- 宿主机的 `deploy/` 目录可写；容器内以 uid 1000 运行，绑定的数据目录必须对该用户可写。
- 建议在容器前放置反向代理并启用 TLS；应用本身只监听 HTTP。
- 从模板创建配置：

```bash
cd deploy
cp .env.example .env
```

`.env` 已在 `.gitignore` 中排除，不要提交到版本库。

## `.env` 配置

| 变量 | 说明 |
| --- | --- |
| `SECRET_KEY` | **生产必填**。JWT 签名密钥，至少 32 位随机字符，可用 `openssl rand -hex 32` 生成。留空、过短，或沿用已公开的旧默认值时，服务会拒绝启动。 |
| `ROOT_PASSWORD` | 可选。仅在数据库中还没有 `root` 时用于创建管理员；留空则随机生成，并只在首次启动日志中打印一次。首次登录必须修改密码。 |
| `REGISTRATION_OPEN` | 是否开放注册，默认 `true`。 |
| `JWT_EXPIRES` | 登录令牌有效期，支持 `90s` / `30m` / `12h` / `7d` 这类写法，默认 `7d`。 |
| `LLM_BASE_URL` | OpenAI 兼容接口的基础地址（需要提供 `/chat/completions`）。 |
| `LLM_API_KEY` | 语言服务密钥。 |
| `LLM_MODEL` | 模型名。当前生产使用的模型是 `deepseek-v4.1-flash`；网关地址与密钥由部署方提供，不写入仓库。 |
| `LLM_TEMPERATURE` | 采样温度，`0–2`，默认 `0`。 |
| `LLM_MAX_TOKENS` | 单次输出上限，`128–32768`，默认 `1024`。输出被截断时解析器会自动放大后重试。 |
| `LLM_TIMEOUT_MS` | 请求超时，`1000–120000` 毫秒，默认 `25000`。 |
| `MOCK_LLM` | 设为 `true` 时完全不访问外部模型，只使用本地影子解析器。若 `LLM_*` 三项不齐，也会自动退回影子解析器（就绪探针会注明），保证漏配语言服务的部署仍能应付常见问法。 |
| `LOG_LEVEL` | `debug` / `info` / `warn` / `error`，默认 `info`。 |
| `THREE_GODS_PORT` | 宿主机映射端口，默认 `3000`。 |

Compose 还会注入 `NODE_ENV=production`、`ENVIRONMENT=production`、`HOST=0.0.0.0`、`PORT=3000`、`DATABASE_PATH=/app/data/database.db`，一般不要覆盖。管理后台可以在运行时覆盖语言服务的部分配置（存于数据库，重启不丢），环境变量作为基线。

## 构建与启动

以下命令均在 `deploy/` 目录执行：

```bash
docker compose build
docker compose up -d
docker compose ps
docker compose logs -f app
```

也可以直接 `docker compose up -d --build`。正式编排：

- Compose 项目名固定为 `3gods`，容器名 `3gods`，镜像 `three-gods:2.0`。
- 对外映射 `${THREE_GODS_PORT:-3000}:3000`。
- 数据卷 `./data:/app/data`；数据库文件为 `data/database.db`。
- 丢弃全部 Linux capabilities，启用 `no-new-privileges`。
- 日志驱动 `json-file`，单文件 10 MB、保留 3 个。

启动后访问 `http://<主机>:<THREE_GODS_PORT>`（默认 3000）。容器健康检查调用 `/api/health`；数据库可写性由 `/api/ready` 单独报告。

## 预演环境

预演使用与正式相同的镜像和配置，但在独立项目名、独立端口和独立数据目录中运行：

```bash
cd deploy
mkdir -p data-staging
# 可选：复制一份一致性备份作为初始数据（建议先停正式服务，或使用备份文件）
cp data/database.db data-staging/
docker compose -f docker-compose.staging.yml up -d --build
curl -fsS http://127.0.0.1:8080/api/ready
```

- Compose 项目名固定为 `3gods-staging`，容器名 `3gods-staging`。
- 对外端口 `${THREE_GODS_STAGING_PORT:-8080}:3000`。
- 数据卷 `./data-staging:/app/data`。
- 升级前先在预演环境验证镜像能启动、数据库迁移能走通、语言服务可用，再切换正式环境。

两个项目的名称不同，不会互相把对方容器视为孤儿。不要随手加 `--remove-orphans`，以免误删另一个环境的容器。

## 数据库迁移与备份

服务启动时自动执行迁移：

- 迁移顺序执行、只前进不后退，已应用的记录在 `_migrations` 表中。
- 每个迁移在事务中执行，要么全部生效，要么全部回滚。
- 迁移会检测同一 SQLite 文件中的旧版 Python 表 `user` 与 `gamesession`，将账号与对局导入新表后删除旧表。无法还原真相的旧对局会被跳过。

升级前务必做一致性备份。SQLite 处于 WAL 模式，运行中直接复制主文件可能拿到不完整的快照，推荐先停服务再复制：

```bash
cd deploy
docker compose stop app
mkdir -p backups
cp data/database.db "backups/database-$(date +%F-%H%M).db"
# 如存在，一并复制 data/database.db-wal 与 data/database.db-shm
docker compose start app
```

恢复时停服务、替换 `data/` 下的数据库文件（连同 WAL / SHM 文件的状态保持一致），再启动。注意旧表导入迁移会删除旧表，因此跨越该迁移的升级更应保留升级前备份。

## 重置管理员密码

```bash
cd deploy
docker compose exec app node server/cli.cjs reset-root --password '新的强密码'
# 或省略 --password：生成随机密码并打印一次
docker compose exec app node server/cli.cjs reset-root
```

该命令会创建或重置 `root`，把 `must_change_password` 置为 `true`，并要求下次登录修改密码。密码至少 8 位；可用 `--db /app/data/database.db` 指定数据库路径。首次启动时若数据库中不存在 `root`，也会根据 `ROOT_PASSWORD` 创建（留空则随机生成并打印一次）。

## 健康检查

```bash
# 正式环境
curl -fsS http://127.0.0.1:3000/api/health
curl -fsS http://127.0.0.1:3000/api/ready

# 预演环境
curl -fsS http://127.0.0.1:8080/api/ready
```

- `GET /api/health`：存活探针。进程活着就返回 200，不做依赖检查；容器 `HEALTHCHECK` 使用它，避免磁盘或权限故障导致容器被反复重启。
- `GET /api/ready`：就绪探针。实际执行一次数据库写入与查询，检查语言服务配置和前端构建产物。
  - `ready`：全部正常。
  - `degraded`：服务可用但有告警（例如未配置语言服务、未找到前端产物），返回 200。
  - `not_ready`：数据库不可读写，返回 503。

## 回滚思路

1. 升级前保留上一版镜像（例如给当前镜像打一个明确标签）或记录对应的提交。
2. 用同一份数据的一份副本在预演环境完成升级验证。
3. 正式环境出问题时，先回滚镜像 / 重新构建上一版代码，再启动。
4. 数据库迁移是单向的。如果本次升级包含迁移，回滚代码后需要恢复升级前的数据库备份；不要试图让新库直接跑旧代码。

```bash
cd deploy
docker compose down
# 切换到上一版镜像或上一版代码后
docker compose up -d
```

## 日志

```bash
cd deploy
docker compose logs -f --tail=200 app
docker compose logs --since=1h app
```

- 应用日志为结构化行，包含 HTTP 状态、耗时、提问与判决等事件；管理员密钥只以脱敏形式出现。
- 调整 `LOG_LEVEL=debug` 可看到请求级日志与配置加载信息。
- 容器日志由 `json-file` 驱动轮转（10 MB × 3），长期留存请接入宿主机日志系统。

## 安全注意事项

- 不要把 `.env`、数据库或备份提交到版本库；`.dockerignore` 已排除环境文件与数据目录。
- 生产 `SECRET_KEY` 必须独立生成，不能沿用示例、开发默认值或旧版本中已公开的密钥。
- 数据目录只授予容器运行用户必要的写权限，不要使用 `chmod 777`。
- 建议由反向代理终止 TLS，并限制管理后台的访问来源。
- 语言服务不可达时，提问不会消耗次数，玩家可以重试；需要联调时可临时设置 `MOCK_LLM=true`，上线前恢复真实配置。
