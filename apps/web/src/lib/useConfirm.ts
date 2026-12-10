import { useEffect, useState } from 'react'

/** 「待确认」状态默认停留多久后自动撤回。 */
const DEFAULT_MS = 3200

/**
 * 两步确认：第一次点击只是进入「待确认」，再点一次才算数；隔一会儿没点就自动撤回。
 * 用于放弃对局、停用账号这类点了就回不去的操作，省去一个模态对话框。
 */
export function useConfirm(
  timeoutMs = DEFAULT_MS,
): readonly [armed: boolean, arm: () => void, disarm: () => void] {
  const [armed, setArmed] = useState(false)

  useEffect(() => {
    if (!armed) {
      return
    }
    const timer = window.setTimeout(() => setArmed(false), timeoutMs)
    return () => window.clearTimeout(timer)
  }, [armed, timeoutMs])

  return [armed, () => setArmed(true), () => setArmed(false)]
}
