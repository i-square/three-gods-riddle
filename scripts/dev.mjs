#!/usr/bin/env node
/**
 * 本地开发：同时启动接口服务（默认 3001，改源码即重启）与 Vite（5173，把 /api 代理到接口服务）。
 *
 *   npm run dev                      影子解析模式：不访问任何外部模型，克隆下来即可运行
 *   LLM_MODEL=… LLM_BASE_URL=… LLM_API_KEY=… npm run dev
 *                                    接入真实的语言服务（也可以写进仓库根目录的 .env.local）
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const envFile = ['.env.local', '.env'].find((file) => existsSync(resolve(root, file)))
if (envFile) {
  // 与服务端读取同一份配置，这里先加载一遍是为了判断"到底接没接语言服务"
  process.loadEnvFile(resolve(root, envFile))
}

const port = process.env.API_PORT ?? '3001'
const mockLlm = process.env.MOCK_LLM ?? (process.env.LLM_MODEL ? 'false' : 'true')
const dataDir = resolve(root, '.data')
mkdirSync(dataDir, { recursive: true })

function run(bin, args, cwd, env) {
  return spawn(resolve(root, 'node_modules/.bin', bin), args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: 'inherit',
  })
}

const children = [
  run('tsx', ['watch', '--clear-screen=false', 'apps/server/src/main.ts'], root, {
    HOST: '127.0.0.1',
    PORT: port,
    MOCK_LLM: mockLlm,
    DATABASE_PATH: process.env.DATABASE_PATH ?? resolve(dataDir, 'dev.sqlite'),
  }),
  run(
    'vite',
    ['--host', '127.0.0.1', '--port', '5173', '--strictPort'],
    resolve(root, 'apps/web'),
    {
      API_PROXY_TARGET: `http://127.0.0.1:${port}`,
    },
  ),
]

// 任何一边退出都收掉另一边，免得留下一个占着端口的孤儿进程
let stopping = false
const stop = (code) => {
  if (stopping) {
    return
  }
  stopping = true
  for (const child of children) {
    child.kill('SIGTERM')
  }
  process.exitCode = code
}
for (const child of children) {
  child.on('exit', (code) => stop(code ?? 0))
}
process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))

console.log(
  `接口服务 http://127.0.0.1:${port}（${mockLlm === 'true' ? '影子解析' : '真实语言服务'}） · 前端 http://127.0.0.1:5173`,
)
