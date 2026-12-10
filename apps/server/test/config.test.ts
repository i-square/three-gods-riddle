import { describe, expect, it } from 'vitest'
import { COMPROMISED_SECRET, DEV_SECRET_KEY, loadConfig } from '../src/config'

const STRONG_KEY = 'a'.repeat(64)

describe('运行配置', () => {
  it('有效期支持 90s / 30m / 12h / 7d 与纯数字，统一归一化为「<秒数>s」', () => {
    expect(loadConfig({ JWT_EXPIRES: '90s' }).JWT_EXPIRES).toBe('90s')
    expect(loadConfig({ JWT_EXPIRES: '30m' }).JWT_EXPIRES).toBe('1800s')
    expect(loadConfig({ JWT_EXPIRES: '12h' }).JWT_EXPIRES).toBe('43200s')
    expect(loadConfig({ JWT_EXPIRES: '7d' }).JWT_EXPIRES).toBe('604800s')
    expect(loadConfig({ JWT_EXPIRES: '3600' }).JWT_EXPIRES).toBe('3600s')
  })

  it('默认的有效期同样被归一化——否则「7d」会被当成 7 秒，登录转眼就过期', () => {
    expect(loadConfig({}).JWT_EXPIRES).toBe('604800s')
  })

  it('不合法的有效期直接拒绝启动', () => {
    expect(() => loadConfig({ JWT_EXPIRES: '7days' })).toThrow()
    expect(() => loadConfig({ JWT_EXPIRES: '-1h' })).toThrow()
    expect(() => loadConfig({ JWT_EXPIRES: 'h' })).toThrow()
  })

  it('非生产环境没有给 SECRET_KEY 时回退到公开的开发密钥；给了就用给的那个', () => {
    expect(loadConfig({}).SECRET_KEY).toBe(DEV_SECRET_KEY)
    expect(loadConfig({ SECRET_KEY: STRONG_KEY }).SECRET_KEY).toBe(STRONG_KEY)
  })

  it('生产环境必须使用独立的强密钥', () => {
    const production = { ENVIRONMENT: 'production' as const }
    expect(() => loadConfig(production)).toThrow(/SECRET_KEY/)
    expect(() => loadConfig({ ...production, SECRET_KEY: 'too-short' })).toThrow(/SECRET_KEY/)
    expect(() => loadConfig({ ...production, SECRET_KEY: COMPROMISED_SECRET })).toThrow(
      /SECRET_KEY/,
    )
    expect(() => loadConfig({ ...production, SECRET_KEY: DEV_SECRET_KEY })).toThrow(/SECRET_KEY/)
    expect(loadConfig({ ...production, SECRET_KEY: STRONG_KEY }).SECRET_KEY).toBe(STRONG_KEY)
  })
})
