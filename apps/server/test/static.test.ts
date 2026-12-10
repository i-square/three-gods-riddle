import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { gzipSync } from 'node:zlib'
import { createApp } from '../src/http/app'
import { createHarness, type Harness } from './harness'

const INDEX = `<!doctype html>
<html><head><title>三神之谜</title><script type="module" src="/assets/app.abc123.js"></script>
<style>body{margin:0;background:#05060b}</style></head><body><div id="root"></div><!-- ${'x'.repeat(1500)} --></body></html>
`
const BUNDLE = `console.log("${'y'.repeat(4000)}")`
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><circle cx="4" cy="4" r="3"/></svg>'

let dir: string
let h: Harness
let app: ReturnType<typeof createApp>

beforeAll(async () => {
  dir = path.join(tmpdir(), `three-gods-static-${process.pid}-${Date.now()}`)
  mkdirSync(path.join(dir, 'assets'), { recursive: true })
  writeFileSync(path.join(dir, 'index.html'), INDEX)
  writeFileSync(path.join(dir, 'assets', 'app.abc123.js'), BUNDLE)
  writeFileSync(path.join(dir, 'favicon.svg'), SVG)

  h = await createHarness({ staticDir: dir })
  app = h.app
})

afterAll(() => {
  h.close()
  rmSync(dir, { recursive: true, force: true })
})

describe('静态资源托管', () => {
  it('入口页：SPA 回退、不缓存、带内容安全策略，按需 gzip', async () => {
    const direct = await app.request('/')
    expect(direct.status).toBe(200)
    expect(direct.headers.get('content-type')).toContain('text/html')
    expect(direct.headers.get('cache-control')).toBe('no-cache')
    expect(direct.headers.get('content-security-policy')).toContain("script-src 'self'")
    expect(direct.headers.get('x-frame-options')).toBe('DENY')
    expect(await direct.text()).toBe(INDEX)

    const fallback = await app.request('/history/12?from=lobby', {
      headers: { accept: 'text/html' },
    })
    expect(fallback.status).toBe(200)
    expect(await fallback.text()).toBe(INDEX)

    const compressed = await app.request('/', { headers: { 'accept-encoding': 'gzip, br' } })
    expect(compressed.headers.get('content-encoding')).toBe('gzip')
    expect(compressed.headers.get('vary')).toBe('Accept-Encoding')
    expect(
      Buffer.from(await compressed.arrayBuffer()).equals(
        gzipSync(Buffer.from(INDEX), { level: 9 }),
      ),
    ).toBe(true)

    const head = await app.request('/', { method: 'HEAD' })
    expect(head.status).toBe(200)
    expect(await head.text()).toBe('')
  })

  it('带哈希的资源永久缓存', async () => {
    const asset = await app.request('/assets/app.abc123.js')
    expect(asset.status).toBe(200)
    expect(asset.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
    expect(asset.headers.get('content-type')).toContain('text/javascript')
    expect(await asset.text()).toBe(BUNDLE)
  })

  it('缺失的资源不回退到入口页', async () => {
    const missing = await app.request('/assets/gone.aaa.js')
    expect(missing.status).toBe(404)
    expect(await missing.text()).toBe('Not Found')
  })

  it('目录穿越与非法路径被拒绝', async () => {
    // URL 解析阶段就已折叠掉 ../，请求会落到 SPA 回退——拿到的绝不是系统文件
    const folded = await app.request('/%2e%2e/%2e%2e/etc/passwd')
    expect(await folded.text()).toBe(INDEX)
    expect((await app.request('/..%2f..%2fetc%2fpasswd')).status).toBe(403)
    expect((await app.request('/%00')).status).toBe(403)
    expect((await app.request('/%zz')).status).toBe(400)
  })

  it('静态图片带正确的类型', async () => {
    const icon = await app.request('/favicon.svg')
    expect(icon.headers.get('content-type')).toBe('image/svg+xml')
    expect(await icon.text()).toBe(SVG)
  })
})
