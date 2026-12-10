import type { GodId } from '@three-gods/shared'

/**
 * 神像头顶名牌的锚点登记处。
 *
 * HUD 把自己的 DOM 元素登记在这里；3D 场景每帧把神像头顶的位置投影成屏幕坐标再写回去。
 * 两边都只引用这个很小的模块、互不引用——所以 HUD 不会因此把整个 3D 场景拖进首屏。
 */
const anchors = new Map<GodId, HTMLElement>()

export function registerAnchor(id: GodId, element: HTMLElement | null): void {
  if (element) {
    anchors.set(id, element)
  } else {
    anchors.delete(id)
  }
}

export function getAnchor(id: GodId): HTMLElement | undefined {
  return anchors.get(id)
}
