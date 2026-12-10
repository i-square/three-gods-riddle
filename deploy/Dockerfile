# syntax=docker/dockerfile:1

# ─── 构建层：装齐依赖，把前端与服务端各自打成产物 ────────────────────────────
# 依赖由 package-lock.json 锁死（npm ci），所以每次构建出的环境都是同一套——
# 旧版"只有下限、重新构建就装到不兼容的新版本"的问题从根上不会再出现。
FROM node:24-slim AS build
WORKDIR /repo

# 先只拷清单与锁文件：依赖没变时，这一层直接命中缓存
COPY package.json package-lock.json ./
COPY apps/server/package.json apps/server/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/oracle/package.json packages/oracle/package.json
COPY packages/shared/package.json packages/shared/package.json
RUN npm ci --no-audit --no-fund

COPY tsconfig.base.json ./
COPY packages packages
COPY apps apps
RUN npm run build --workspace=@three-gods/web && npm run build --workspace=@three-gods/server

# ─── 运行层：只带产物，不带源码、工具链与 node_modules，并以非 root 用户运行 ──
FROM node:24-slim
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    DATABASE_PATH=/app/data/database.db \
    STATIC_DIR=/app/public \
    NODE_OPTIONS=--disable-warning=ExperimentalWarning
WORKDIR /app
RUN mkdir -p /app/data && chown node:node /app /app/data
COPY --from=build --chown=node:node /repo/apps/web/dist ./public
COPY --from=build --chown=node:node /repo/apps/server/dist ./server

USER node
EXPOSE 3000

# 存活探针打的是 /api/health（进程活着就返回 200）。数据库是否可写由 /api/ready 另行报告，
# 不放进这里：否则磁盘满、文件权限不对这类故障会让容器被反复重启，反而更难排查。
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]

CMD ["node", "server/main.cjs"]
