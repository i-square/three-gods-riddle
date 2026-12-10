import { build } from 'esbuild'
import { rm } from 'node:fs/promises'

/**
 * 把服务端打成单文件产物：运行镜像里不需要 node_modules，也不依赖任何原生模块。
 * 输出 CommonJS（.cjs）是为了兼容依赖里偶尔出现的动态 require()。
 */
await rm('dist', { recursive: true, force: true })

await build({
  entryPoints: ['src/main.ts', 'src/cli.ts'],
  outdir: 'dist',
  outExtension: { '.js': '.cjs' },
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  sourcemap: true,
  legalComments: 'none',
  logLevel: 'info',
})
