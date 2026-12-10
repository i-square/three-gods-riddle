import type { GodId, Word } from '@three-gods/shared'

/**
 * 声音全部由 Web Audio 实时合成，不带任何音频资源：
 * 低频嗡鸣铺出神殿的空间感，三位神各有自己的"嗓音"，开口时落下沉重的一击。
 *
 * 浏览器要求用户先与页面交互才允许出声，所以第一次点击时调用 `unlock()`。
 */

const GOD_VOICE: Record<GodId, number> = { A: 58.27, B: 73.42, C: 87.31 }

class AudioEngine {
  #ctx: AudioContext | null = null
  #master: GainNode | null = null
  #ambient: { gain: GainNode; stop: () => void } | null = null
  #charge: { gain: GainNode; osc: OscillatorNode[]; stop: () => void } | null = null
  #enabled = true
  #unlocked = false

  /** 用户首次交互后调用：创建音频上下文并铺开环境音。 */
  unlock(): void {
    if (this.#unlocked) {
      return
    }
    this.#unlocked = true
    if (!this.#enabled) {
      return
    }
    this.#ensureContext()
    this.#startAmbient()
  }

  setEnabled(on: boolean): void {
    this.#enabled = on
    if (!on) {
      this.#charge?.stop()
      this.#charge = null
      this.#ambient?.stop()
      this.#ambient = null
      this.#master?.gain.setTargetAtTime(0, this.#ctx?.currentTime ?? 0, 0.08)
      return
    }
    if (this.#unlocked) {
      this.#ensureContext()
      this.#master?.gain.setTargetAtTime(0.9, this.#ctx?.currentTime ?? 0, 0.4)
      this.#startAmbient()
    }
  }

  hover(god: GodId): void {
    this.#blip(GOD_VOICE[god] * 8, 0.035, 0.18, 'sine')
  }

  focus(god: GodId): void {
    this.#sweep(180, 900, 0.5, 0.06)
    this.#blip(GOD_VOICE[god] * 4, 0.09, 0.9, 'triangle')
  }

  unfocus(): void {
    this.#sweep(700, 160, 0.45, 0.035)
  }

  ui(): void {
    this.#blip(1320, 0.02, 0.07, 'sine')
  }

  /** 神明沉思：一段缓慢上行的持续音，回答落下时结束。 */
  chargeStart(god: GodId): void {
    this.chargeStop()
    const ctx = this.#ctx
    if (!ctx || !this.#enabled) {
      return
    }
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.05, ctx.currentTime + 1.2)
    gain.connect(ctx.destination)
    const oscs = [1, 1.5, 2.02].map((ratio, index) => {
      const osc = ctx.createOscillator()
      osc.type = index === 0 ? 'sine' : 'triangle'
      osc.frequency.setValueAtTime(GOD_VOICE[god] * 4 * ratio, ctx.currentTime)
      osc.frequency.exponentialRampToValueAtTime(GOD_VOICE[god] * 8 * ratio, ctx.currentTime + 9)
      const voice = ctx.createGain()
      voice.gain.value = index === 0 ? 1 : 0.18
      osc.connect(voice).connect(gain)
      osc.start()
      return osc
    })
    this.#charge = { gain, osc: oscs, stop: () => oscs.forEach((osc) => osc.stop()) }
  }

  chargeStop(): void {
    const ctx = this.#ctx
    const charge = this.#charge
    if (!charge) {
      return
    }
    this.#charge = null
    if (ctx) {
      charge.gain.gain.cancelScheduledValues(ctx.currentTime)
      charge.gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.12)
    }
    setTimeout(() => charge.stop(), 600)
  }

  /** 神明开口：沉重的一击，三位神音高不同；Ja 比 Da 更亮。 */
  speak(god: GodId, word: Word): void {
    const ctx = this.#ensureContext()
    if (!ctx || !this.#enabled) {
      return
    }
    const base = GOD_VOICE[god]
    const now = ctx.currentTime
    this.#boom(base / 2, now, 2.6)
    const chord = word === 'ja' ? [2, 3, 4] : [2, 2.4, 3.2]
    chord.forEach((ratio, index) =>
      this.#bell(base * ratio * 2, now + 0.02 * index, 2.2, 0.07 / (index + 1)),
    )
    this.#sweep(2400, 300, 1.1, 0.025)
  }

  silence(): void {
    const ctx = this.#ensureContext()
    if (!ctx || !this.#enabled) {
      return
    }
    this.#boom(36, ctx.currentTime, 1.2)
    this.#sweep(420, 70, 0.9, 0.05)
  }

  finale(won: boolean): void {
    const ctx = this.#ensureContext()
    if (!ctx || !this.#enabled) {
      return
    }
    const now = ctx.currentTime
    const notes = won ? [130.81, 164.81, 196, 261.63, 329.63, 392] : [110, 116.54, 155.56, 103.83]
    notes.forEach((freq, index) => this.#bell(freq * 2, now + index * 0.22, 3.4, 0.075))
    this.#boom(won ? 49 : 32.7, now, 4)
  }

  // ─── 内部 ───────────────────────────────────────────────────────────────

  #ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') {
      return null
    }
    if (!this.#ctx) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctor) {
        return null
      }
      this.#ctx = new Ctor()
      this.#master = this.#ctx.createGain()
      this.#master.gain.value = 0.9
      this.#master.connect(this.#ctx.destination)
    }
    if (this.#ctx.state === 'suspended') {
      void this.#ctx.resume()
    }
    return this.#enabled ? this.#ctx : null
  }

  #startAmbient(): void {
    const ctx = this.#ctx
    if (!ctx || !this.#enabled || this.#ambient) {
      return
    }
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.11, ctx.currentTime + 4)
    gain.connect(this.#master ?? ctx.destination)

    const nodes: OscillatorNode[] = []
    for (const [freq, level] of [
      [36.71, 1],
      [55, 0.5],
      [73.42, 0.22],
    ] as const) {
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.value = freq
      const voice = ctx.createGain()
      voice.gain.value = level
      osc.connect(voice).connect(gain)
      osc.start()
      nodes.push(osc)
    }
    // 缓慢的起伏，让嗡鸣像呼吸
    const lfo = ctx.createOscillator()
    lfo.frequency.value = 0.05
    const lfoDepth = ctx.createGain()
    lfoDepth.gain.value = 0.035
    lfo.connect(lfoDepth).connect(gain.gain)
    lfo.start()
    nodes.push(lfo)

    this.#ambient = { gain, stop: () => nodes.forEach((osc) => osc.stop()) }
  }

  #boom(freq: number, at: number, seconds: number): void {
    const ctx = this.#ctx
    if (!ctx) {
      return
    }
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(freq * 2.4, at)
    osc.frequency.exponentialRampToValueAtTime(freq, at + 0.5)
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(0.5, at + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds)
    osc.connect(gain).connect(this.#master ?? ctx.destination)
    osc.start(at)
    osc.stop(at + seconds + 0.1)
  }

  #bell(freq: number, at: number, seconds: number, level: number): void {
    const ctx = this.#ctx
    if (!ctx) {
      return
    }
    const carrier = ctx.createOscillator()
    carrier.type = 'sine'
    carrier.frequency.value = freq
    const modulator = ctx.createOscillator()
    modulator.frequency.value = freq * 2.76
    const depth = ctx.createGain()
    depth.gain.setValueAtTime(freq * 1.4, at)
    depth.gain.exponentialRampToValueAtTime(1, at + seconds * 0.5)
    modulator.connect(depth).connect(carrier.frequency)
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(level, at + 0.015)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds)
    carrier.connect(gain).connect(this.#master ?? ctx.destination)
    carrier.start(at)
    modulator.start(at)
    carrier.stop(at + seconds + 0.1)
    modulator.stop(at + seconds + 0.1)
  }

  #blip(freq: number, level: number, seconds: number, type: OscillatorType): void {
    const ctx = this.#ensureContext()
    if (!ctx) {
      return
    }
    const at = ctx.currentTime
    const osc = ctx.createOscillator()
    osc.type = type
    osc.frequency.value = freq
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(level, at + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds)
    osc.connect(gain).connect(this.#master ?? ctx.destination)
    osc.start(at)
    osc.stop(at + seconds + 0.05)
  }

  #sweep(from: number, to: number, seconds: number, level: number): void {
    const ctx = this.#ensureContext()
    if (!ctx) {
      return
    }
    const at = ctx.currentTime
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(from, at)
    osc.frequency.exponentialRampToValueAtTime(to, at + seconds)
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(level, at + 0.03)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds)
    osc.connect(gain).connect(this.#master ?? ctx.destination)
    osc.start(at)
    osc.stop(at + seconds + 0.05)
  }
}

export const audio = new AudioEngine()
