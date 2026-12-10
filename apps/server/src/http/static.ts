import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { gzipSync } from 'node:zlib'
import type { Context } from 'hono'

/**
 * 前端静态资源托管 + SPA 回退。
 *
 * 自己实现而不是用 serve-static：需求很小（读文件、设缓存头、gzip、回退到 index.html），
 * 自己写可以把"带哈希的资源永久缓存、入口页永不缓存"这条规则写得一目了然。
 */

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
}

const COMPRESSIBLE = /^text\/|json|javascript|svg/
const COMPRESS_ABOVE = 1024

interface Entry {
  body: Buffer
  gzip: Buffer | null
  type: string
  immutable: boolean
}

export const STATIC_HEADERS: Record<string, string> = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'DENY',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
}

const DOCUMENT_POLICY = [
  "default-src 'self'",
  // 字体、贴图等同源资源；data:/blob: 供程序生成的贴图与音频使用
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "media-src 'self' blob:",
  "connect-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self'",
  "worker-src 'self' blob:",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ')

export function createStaticHandler(root: string) {
  const rootDir = path.resolve(root)
  const cache = new Map<string, Promise<Entry | null>>()

  const load = (relative: string, immutable: boolean): Promise<Entry | null> => {
    const absolute = path.resolve(rootDir, `.${path.sep}${relative}`)
    if (absolute !== rootDir && !absolute.startsWith(rootDir + path.sep)) {
      return Promise.resolve(null)
    }
    let pending = cache.get(absolute)
    if (!pending) {
      pending = (async () => {
        try {
          const info = await stat(absolute)
          if (!info.isFile()) {
            return null
          }
          const body = await readFile(absolute)
          const type = MIME[path.extname(absolute).toLowerCase()] ?? 'application/octet-stream'
          const gzip =
            COMPRESSIBLE.test(type) && body.length > COMPRESS_ABOVE
              ? gzipSync(body, { level: 9 })
              : null
          return { body, gzip, type, immutable }
        } catch {
          return null
        }
      })()
      // 入口页在开发时可能稍后才出现，不做负缓存
      cache.set(absolute, pending)
      void pending.then((entry) => {
        if (entry === null) {
          cache.delete(absolute)
        }
      })
    }
    return pending
  }

  return async (c: Context): Promise<Response> => {
    let pathname: string
    try {
      pathname = decodeURIComponent(new URL(c.req.url).pathname)
    } catch {
      return c.text('Bad Request', 400)
    }
    if (pathname.includes('\0') || pathname.split('/').includes('..')) {
      return c.text('Forbidden', 403)
    }

    // /assets/ 下的文件名带内容哈希 → 可以永久缓存；其余（入口页、favicon）每次都回源校验
    const entry =
      (await load(pathname, pathname.startsWith('/assets/'))) ??
      (path.extname(pathname) ? null : await load('index.html', false))
    if (!entry) {
      return c.text('Not Found', 404)
    }

    const headers = new Headers(STATIC_HEADERS)
    headers.set('content-type', entry.type)
    headers.set(
      'cache-control',
      entry.immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    )
    if (entry.type.startsWith('text/html')) {
      headers.set('content-security-policy', DOCUMENT_POLICY)
    }
    const useGzip = entry.gzip !== null && /\bgzip\b/.test(c.req.header('accept-encoding') ?? '')
    if (useGzip && entry.gzip) {
      headers.set('content-encoding', 'gzip')
      headers.set('vary', 'Accept-Encoding')
    }
    return new Response(useGzip && entry.gzip ? entry.gzip : entry.body, { headers })
  }
}
