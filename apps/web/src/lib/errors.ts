import i18n from '@/i18n'
import { zh } from '@/i18n/zh'
import { ApiError } from './api'
import type { ErrorCode } from '@three-gods/shared'

type ErrorTextKey = `errors.${keyof (typeof zh)['errors']}`

/** 有专属文案的错误码。没列在这里的（参数不合法、服务器内部错误等）直接沿用服务端给出的说明。 */
const ERROR_TEXT: Partial<Record<ErrorCode, ErrorTextKey>> = {
  invalid_credentials: 'errors.invalidCredentials',
  username_taken: 'errors.usernameTaken',
  username_reserved: 'errors.usernameReserved',
  wrong_password: 'errors.wrongPassword',
  password_reused: 'errors.passwordReused',
  account_disabled: 'errors.accountDisabled',
  password_change_required: 'errors.passwordChangeRequired',
  registration_closed: 'errors.registrationClosed',
  rate_limited: 'errors.rateLimited',
  game_not_found: 'errors.gameNotFound',
  game_finished: 'errors.gameFinished',
  questions_exhausted: 'errors.questionsExhausted',
  ask_in_flight: 'errors.askInFlight',
  hint_locked: 'errors.hintLocked',
  verdict_invalid: 'errors.verdictInvalid',
  forbidden: 'errors.forbidden',
}

/** 把任意异常翻译成可以直接展示给用户的一句话。 */
export function describeError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 0) {
      return i18n.t('errors.network')
    }
    if (error.status === 401) {
      return i18n.t('errors.sessionExpired')
    }
    const key = error.code ? ERROR_TEXT[error.code] : undefined
    if (key) {
      return i18n.t(key)
    }
    // 只有"参数不合法"值得原样转述服务端的说明；其余（网关报错、契约不符……）
    // 一律给一句通用提示，不把内部细节端到玩家面前
    return error.code === 'bad_request' && error.message ? error.message : i18n.t('errors.unknown')
  }
  return i18n.t('errors.unknown')
}
