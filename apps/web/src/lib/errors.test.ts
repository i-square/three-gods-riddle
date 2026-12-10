import { describe, expect, it } from 'vitest'
import { ApiError } from './api'
import { describeError } from './errors'

describe('describeError', () => {
  it('网络层失败与登录过期各有一句专门的提示', () => {
    expect(describeError(new ApiError(0, 'network'))).toBe('无法连接神殿，请检查网络后重试')
    expect(describeError(new ApiError(401, 'x'))).toBe('登录已过期，请重新登录')
  })

  it('有专属文案的错误码按码翻译，不依赖服务端那句中文说明', () => {
    expect(describeError(new ApiError(409, 'Conflict', 'username_taken'))).toBe('该用户名已被注册')
    expect(describeError(new ApiError(403, 'x', 'password_change_required'))).toBe(
      '请先修改初始密码',
    )
    expect(describeError(new ApiError(429, 'x', 'rate_limited'))).toBe('尝试次数过多，请稍后再试')
  })

  it('参数不合法时原样转述服务端的说明——那是唯一值得给玩家看的细节', () => {
    expect(describeError(new ApiError(400, '超时须在 1000 到 120000 之间', 'bad_request'))).toBe(
      '超时须在 1000 到 120000 之间',
    )
  })

  it('其余错误一律给通用提示，不把网关报错、内部细节端到玩家面前', () => {
    expect(describeError(new ApiError(502, 'HTTP 502', 'internal'))).toBe('发生错误，请重试')
    expect(describeError(new ApiError(404, 'HTTP 404'))).toBe('发生错误，请重试')
    expect(describeError(new Error('boom'))).toBe('发生错误，请重试')
    expect(describeError('not an error')).toBe('发生错误，请重试')
  })
})
