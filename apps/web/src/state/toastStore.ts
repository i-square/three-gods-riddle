import { create } from 'zustand'

export type ToastTone = 'info' | 'error' | 'success'

export interface Toast {
  id: number
  message: string
  tone: ToastTone
}

interface ToastState {
  toasts: Toast[]
  push(message: string, tone?: ToastTone): void
  dismiss(id: number): void
}

let nextId = 0

/** 轻量提示队列。同一句话重复出现时只保留一条，避免连环弹窗。 */
export const useToastStore = create<ToastState>()((set, get) => ({
  toasts: [],

  push: (message, tone = 'info') => {
    if (get().toasts.some((toast) => toast.message === message)) {
      return
    }
    const id = (nextId += 1)
    set((state) => ({ toasts: [...state.toasts.slice(-2), { id, message, tone }] }))
    window.setTimeout(() => get().dismiss(id), tone === 'error' ? 6500 : 4500)
  },

  dismiss: (id) => set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) })),
}))

export const toast = {
  info: (message: string): void => useToastStore.getState().push(message, 'info'),
  error: (message: string): void => useToastStore.getState().push(message, 'error'),
  success: (message: string): void => useToastStore.getState().push(message, 'success'),
}
