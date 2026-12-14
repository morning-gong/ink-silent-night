/**
 * 纯 WebAudio API 圣诞音乐与水墨交互音效合成器（零外部音频资源）。
 *
 * - 背景曲目（公有领域）：《铃儿响叮当（Jingle Bells）》与《平安夜（Silent Night）》交替轻奏，
 *   采用古筝 / 编钟泛音包络（基频正弦 + 二/三次谐波，清脆起音与平滑指数衰减，低通暖化）。
 * - 交互音效：star（点星双音清铃）、gift（开盒纸沙声）、seal（火漆盖印闷响）、
 *   scatter（散墨风扫白噪）、advent（降临历清音）。
 * - 移动与微信策略：默认静音，仅在用户主动触发 setEnabled(true)/toggle() 时惰性创建或恢复 AudioContext；
 *   自动捕获 NotAllowedError 与环境不支持错误，切后台自动静音暂停，回前台按需恢复。
 */

export type SfxKind = 'star' | 'gift' | 'seal' | 'scatter' | 'advent'

interface NoteEvent {
  /** MIDI 音高；null 表示休止符 */
  midi: number | null
  /** 拍数（以四分音符为 1 拍） */
  beats: number
  /** 可选轻和声/低音伴奏 MIDI */
  bass?: number
  /** 力度 0..1 */
  velocity?: number
}

interface CarolPiece {
  name: string
  beatSec: number
  notes: readonly NoteEvent[]
}

// Jingle Bells（C 大调，轻柔八音盒/古筝速度）
const JINGLE_BELLS: CarolPiece = {
  name: 'Jingle Bells',
  beatSec: 0.46,
  notes: [
    // Phrase 1: E E E - E E E - E G C D E
    { midi: 76, beats: 1, bass: 48, velocity: 0.86 },
    { midi: 76, beats: 1, velocity: 0.8 },
    { midi: 76, beats: 2, bass: 55, velocity: 0.9 },
    { midi: 76, beats: 1, bass: 48, velocity: 0.86 },
    { midi: 76, beats: 1, velocity: 0.8 },
    { midi: 76, beats: 2, bass: 55, velocity: 0.9 },
    { midi: 76, beats: 1, bass: 48, velocity: 0.88 },
    { midi: 79, beats: 1, velocity: 0.92 },
    { midi: 72, beats: 1.5, bass: 48, velocity: 0.88 },
    { midi: 74, beats: 0.5, velocity: 0.78 },
    { midi: 76, beats: 3.5, bass: 52, velocity: 0.92 },
    { midi: null, beats: 0.5 },

    // Phrase 2: F F F F F E E E E D D E D G
    { midi: 77, beats: 1, bass: 53, velocity: 0.86 },
    { midi: 77, beats: 1, velocity: 0.82 },
    { midi: 77, beats: 1.5, velocity: 0.88 },
    { midi: 77, beats: 0.5, velocity: 0.76 },
    { midi: 77, beats: 1, bass: 48, velocity: 0.84 },
    { midi: 76, beats: 1, velocity: 0.82 },
    { midi: 76, beats: 1, velocity: 0.8 },
    { midi: 76, beats: 0.5, velocity: 0.75 },
    { midi: 76, beats: 0.5, velocity: 0.75 },
    { midi: 76, beats: 1, bass: 55, velocity: 0.84 },
    { midi: 74, beats: 1, velocity: 0.8 },
    { midi: 74, beats: 1, velocity: 0.78 },
    { midi: 76, beats: 1, velocity: 0.84 },
    { midi: 74, beats: 2, bass: 55, velocity: 0.86 },
    { midi: 79, beats: 2, velocity: 0.88 },

    // Phrase 3: E E E - E E E - E G C D E
    { midi: 76, beats: 1, bass: 48, velocity: 0.86 },
    { midi: 76, beats: 1, velocity: 0.8 },
    { midi: 76, beats: 2, bass: 55, velocity: 0.9 },
    { midi: 76, beats: 1, bass: 48, velocity: 0.86 },
    { midi: 76, beats: 1, velocity: 0.8 },
    { midi: 76, beats: 2, bass: 55, velocity: 0.9 },
    { midi: 76, beats: 1, bass: 48, velocity: 0.88 },
    { midi: 79, beats: 1, velocity: 0.92 },
    { midi: 72, beats: 1.5, bass: 48, velocity: 0.88 },
    { midi: 74, beats: 0.5, velocity: 0.78 },
    { midi: 76, beats: 3.5, bass: 52, velocity: 0.92 },
    { midi: null, beats: 0.5 },

    // Phrase 4: F F F F F E E E G G F D C
    { midi: 77, beats: 1, bass: 53, velocity: 0.86 },
    { midi: 77, beats: 1, velocity: 0.82 },
    { midi: 77, beats: 1.5, velocity: 0.88 },
    { midi: 77, beats: 0.5, velocity: 0.76 },
    { midi: 77, beats: 1, bass: 48, velocity: 0.84 },
    { midi: 76, beats: 1, velocity: 0.82 },
    { midi: 76, beats: 1, velocity: 0.8 },
    { midi: 76, beats: 1, velocity: 0.8 },
    { midi: 79, beats: 1, bass: 55, velocity: 0.9 },
    { midi: 79, beats: 1, velocity: 0.86 },
    { midi: 77, beats: 1, velocity: 0.84 },
    { midi: 74, beats: 1, velocity: 0.82 },
    { midi: 72, beats: 4, bass: 48, velocity: 0.92 },
    // 曲间留白呼吸
    { midi: null, beats: 3.5 },
  ],
}

// Silent Night（C 大调，3/4 轻缓吟唱感）
const SILENT_NIGHT: CarolPiece = {
  name: 'Silent Night',
  beatSec: 0.62,
  notes: [
    // Silent night, holy night
    { midi: 67, beats: 1.5, bass: 48, velocity: 0.84 },
    { midi: 69, beats: 0.5, velocity: 0.74 },
    { midi: 67, beats: 1, velocity: 0.8 },
    { midi: 64, beats: 3, bass: 55, velocity: 0.84 },

    { midi: 67, beats: 1.5, bass: 48, velocity: 0.84 },
    { midi: 69, beats: 0.5, velocity: 0.74 },
    { midi: 67, beats: 1, velocity: 0.8 },
    { midi: 64, beats: 3, bass: 55, velocity: 0.84 },

    // All is calm, all is bright
    { midi: 74, beats: 2, bass: 55, velocity: 0.88 },
    { midi: 74, beats: 1, velocity: 0.82 },
    { midi: 71, beats: 3, bass: 50, velocity: 0.86 },
    { midi: 72, beats: 2, bass: 48, velocity: 0.88 },
    { midi: 72, beats: 1, velocity: 0.82 },
    { midi: 67, beats: 3, bass: 52, velocity: 0.84 },

    // Round yon virgin mother and child
    { midi: 69, beats: 2, bass: 53, velocity: 0.85 },
    { midi: 69, beats: 1, velocity: 0.8 },
    { midi: 72, beats: 1.5, velocity: 0.88 },
    { midi: 71, beats: 0.5, velocity: 0.78 },
    { midi: 69, beats: 1, velocity: 0.82 },
    { midi: 67, beats: 1.5, bass: 48, velocity: 0.84 },
    { midi: 69, beats: 0.5, velocity: 0.76 },
    { midi: 67, beats: 1, velocity: 0.8 },
    { midi: 64, beats: 3, bass: 55, velocity: 0.84 },

    // Holy infant so tender and mild
    { midi: 69, beats: 2, bass: 53, velocity: 0.85 },
    { midi: 69, beats: 1, velocity: 0.8 },
    { midi: 72, beats: 1.5, velocity: 0.88 },
    { midi: 71, beats: 0.5, velocity: 0.78 },
    { midi: 69, beats: 1, velocity: 0.82 },
    { midi: 67, beats: 1.5, bass: 48, velocity: 0.84 },
    { midi: 69, beats: 0.5, velocity: 0.76 },
    { midi: 67, beats: 1, velocity: 0.8 },
    { midi: 64, beats: 3, bass: 55, velocity: 0.84 },

    // Sleep in heavenly peace
    { midi: 74, beats: 2, bass: 55, velocity: 0.9 },
    { midi: 74, beats: 1, velocity: 0.84 },
    { midi: 77, beats: 1.5, velocity: 0.92 },
    { midi: 74, beats: 0.5, velocity: 0.82 },
    { midi: 71, beats: 1, velocity: 0.84 },
    { midi: 72, beats: 3, bass: 48, velocity: 0.9 },
    { midi: 76, beats: 3, bass: 52, velocity: 0.88 },

    // Sleep in heavenly peace
    { midi: 72, beats: 1, bass: 48, velocity: 0.84 },
    { midi: 67, beats: 1, velocity: 0.8 },
    { midi: 64, beats: 1, velocity: 0.78 },
    { midi: 67, beats: 1.5, bass: 55, velocity: 0.82 },
    { midi: 65, beats: 0.5, velocity: 0.74 },
    { midi: 62, beats: 1, velocity: 0.76 },
    { midi: 60, beats: 3.5, bass: 48, velocity: 0.86 },
    // 曲间留白呼吸
    { midi: null, beats: 3 },
  ],
}

const CAROLS: readonly CarolPiece[] = [SILENT_NIGHT, JINGLE_BELLS]

const MASTER_VOLUME = 0.24
const SCHEDULE_INTERVAL_MS = 110
const SCHEDULE_AHEAD_SEC = 0.28

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12)
}

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null
  const win = window as unknown as {
    AudioContext?: typeof AudioContext
    webkitAudioContext?: typeof AudioContext
  }
  return win.AudioContext ?? win.webkitAudioContext ?? null
}

export class CarolAudio {
  private ctx: AudioContext | null = null
  private masterGain: GainNode | null = null
  private musicBus: GainNode | null = null
  private sfxBus: GainNode | null = null
  private warmthFilter: BiquadFilterNode | null = null
  private noiseBuffer: AudioBuffer | null = null

  private enabled = false
  private hidden = false
  private disposed = false

  private schedulerTimer = 0
  private pieceIndex = 0
  private noteIndex = 0
  private nextNoteTime = 0

  isEnabled(): boolean {
    return this.enabled
  }

  async toggle(): Promise<boolean> {
    return this.setEnabled(!this.enabled)
  }

  async setEnabled(enabled: boolean): Promise<boolean> {
    if (this.disposed) return false

    if (!enabled) {
      this.enabled = false
      this.stopScheduler()
      this.muteAndSuspend()
      return false
    }

    const ready = await this.ensureContextRunning()
    if (!ready || this.disposed) {
      this.enabled = false
      return false
    }

    this.enabled = true
    if (!this.hidden) {
      this.unmuteAndStart()
    }
    return true
  }

  handleVisibilityChange(hidden: boolean): void {
    if (this.disposed) return
    this.hidden = hidden
    if (hidden) {
      this.stopScheduler()
      this.muteAndSuspend()
      return
    }
    if (this.enabled) {
      void this.resumeOnForeground()
    }
  }

  playSfx(kind: SfxKind): void {
    if (this.disposed || !this.enabled || this.hidden) return
    const ctx = this.ctx
    const sfxBus = this.sfxBus
    if (!ctx || !sfxBus || ctx.state !== 'running') return

    const now = ctx.currentTime
    switch (kind) {
      case 'star':
        this.playStarSfx(ctx, sfxBus, now)
        break
      case 'gift':
        this.playGiftSfx(ctx, sfxBus, now)
        break
      case 'seal':
        this.playSealSfx(ctx, sfxBus, now)
        break
      case 'scatter':
        this.playScatterSfx(ctx, sfxBus, now)
        break
      case 'advent':
        this.playAdventSfx(ctx, sfxBus, now)
        break
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.enabled = false
    this.stopScheduler()

    const ctx = this.ctx
    const master = this.masterGain
    const musicBus = this.musicBus
    const sfxBus = this.sfxBus
    const warmth = this.warmthFilter

    this.ctx = null
    this.masterGain = null
    this.musicBus = null
    this.sfxBus = null
    this.warmthFilter = null
    this.noiseBuffer = null

    try {
      musicBus?.disconnect()
      sfxBus?.disconnect()
      warmth?.disconnect()
      master?.disconnect()
    } catch {
      // 忽略断开异常
    }

    if (ctx) {
      try {
        void ctx.close().catch(() => {})
      } catch {
        // 忽略重复关闭错误
      }
    }
  }

  /* -------------------------------------------------------- AudioContext 管理 */

  private async ensureContextRunning(): Promise<boolean> {
    const Ctor = getAudioContextCtor()
    if (!Ctor) return false

    if (!this.ctx) {
      try {
        const ctx = new Ctor()
        const master = ctx.createGain()
        master.gain.setValueAtTime(0.0001, ctx.currentTime)

        const warmth = ctx.createBiquadFilter()
        warmth.type = 'lowpass'
        warmth.frequency.setValueAtTime(3200, ctx.currentTime)
        warmth.Q.setValueAtTime(0.6, ctx.currentTime)

        const musicBus = ctx.createGain()
        musicBus.gain.setValueAtTime(0.76, ctx.currentTime)

        const sfxBus = ctx.createGain()
        sfxBus.gain.setValueAtTime(0.95, ctx.currentTime)

        // 轻柔短延时回响（增强古筝与风铃空间感，无外部冲激响应依赖）
        const echoDelay = ctx.createDelay(0.6)
        echoDelay.delayTime.setValueAtTime(0.24, ctx.currentTime)
        const echoFeedback = ctx.createGain()
        echoFeedback.gain.setValueAtTime(0.18, ctx.currentTime)
        const echoFilter = ctx.createBiquadFilter()
        echoFilter.type = 'lowpass'
        echoFilter.frequency.setValueAtTime(1900, ctx.currentTime)
        const echoWet = ctx.createGain()
        echoWet.gain.setValueAtTime(0.2, ctx.currentTime)

        musicBus.connect(warmth)
        musicBus.connect(echoDelay)
        echoDelay.connect(echoFilter)
        echoFilter.connect(echoFeedback)
        echoFeedback.connect(echoDelay)
        echoFilter.connect(echoWet)
        echoWet.connect(warmth)

        sfxBus.connect(warmth)
        warmth.connect(master)
        master.connect(ctx.destination)

        this.ctx = ctx
        this.masterGain = master
        this.warmthFilter = warmth
        this.musicBus = musicBus
        this.sfxBus = sfxBus
        this.noiseBuffer = this.createNoiseBuffer(ctx)
      } catch {
        return false
      }
    }

    const ctx = this.ctx
    if (!ctx) return false

    if (ctx.state === 'suspended') {
      try {
        await ctx.resume()
      } catch {
        // 捕获 NotAllowedError 等自动播放限制
        return false
      }
    }

    // 轻量静音脉冲解锁部分移动 WebView（如 iOS 微信 WKWebView）
    try {
      const unlock = ctx.createBufferSource()
      unlock.buffer = ctx.createBuffer(1, 1, ctx.sampleRate)
      unlock.connect(ctx.destination)
      unlock.start(0)
    } catch {
      // 忽略
    }

    return ctx.state === 'running'
  }

  private async resumeOnForeground(): Promise<void> {
    if (this.disposed || !this.enabled || this.hidden || !this.ctx) return
    try {
      if (this.ctx.state === 'suspended') {
        await this.ctx.resume()
      }
      if (!this.disposed && this.enabled && !this.hidden && this.ctx.state === 'running') {
        this.unmuteAndStart()
      }
    } catch {
      // 后台恢复失败时静默降级，待下次用户交互再恢复
    }
  }

  private muteAndSuspend(): void {
    const ctx = this.ctx
    const master = this.masterGain
    if (!ctx || !master) return

    try {
      const now = ctx.currentTime
      master.gain.cancelScheduledValues(now)
      master.gain.setValueAtTime(Math.max(master.gain.value, 0.0001), now)
      master.gain.exponentialRampToValueAtTime(0.0001, now + 0.06)
      if (ctx.state === 'running') {
        window.setTimeout(() => {
          if (!this.enabled || this.hidden) {
            void ctx.suspend().catch(() => {})
          }
        }, 70)
      }
    } catch {
      // 忽略状态转换异常
    }
  }

  private unmuteAndStart(): void {
    const ctx = this.ctx
    const master = this.masterGain
    if (!ctx || !master) return

    const now = ctx.currentTime
    master.gain.cancelScheduledValues(now)
    master.gain.setValueAtTime(Math.max(master.gain.value, 0.0001), now)
    master.gain.exponentialRampToValueAtTime(MASTER_VOLUME, now + 0.14)

    this.nextNoteTime = now + 0.06
    this.startScheduler()
  }

  /* ------------------------------------------------------------ 曲目调度器 */

  private startScheduler(): void {
    if (this.schedulerTimer !== 0) return
    this.scheduleAhead()
    this.schedulerTimer = window.setInterval(() => {
      this.scheduleAhead()
    }, SCHEDULE_INTERVAL_MS)
  }

  private stopScheduler(): void {
    if (this.schedulerTimer === 0) return
    window.clearInterval(this.schedulerTimer)
    this.schedulerTimer = 0
  }

  private scheduleAhead(): void {
    if (this.disposed || !this.enabled || this.hidden) return
    const ctx = this.ctx
    const musicBus = this.musicBus
    if (!ctx || !musicBus || ctx.state !== 'running') return

    const horizon = ctx.currentTime + SCHEDULE_AHEAD_SEC
    if (this.nextNoteTime < ctx.currentTime - 0.1) {
      this.nextNoteTime = ctx.currentTime + 0.04
    }

    while (this.nextNoteTime < horizon) {
      const piece = CAROLS[this.pieceIndex]
      const event = piece.notes[this.noteIndex]
      const duration = event.beats * piece.beatSec

      if (event.midi !== null) {
        this.triggerPluckedChime(
          ctx,
          musicBus,
          midiToFreq(event.midi),
          this.nextNoteTime,
          Math.max(0.45, duration * 1.45),
          (event.velocity ?? 0.85) * 0.42,
        )
      }
      if (event.bass !== undefined) {
        this.triggerPluckedChime(
          ctx,
          musicBus,
          midiToFreq(event.bass),
          this.nextNoteTime,
          Math.max(1.1, duration * 1.8),
          0.16,
        )
      }

      this.nextNoteTime += duration
      this.noteIndex += 1
      if (this.noteIndex >= piece.notes.length) {
        this.noteIndex = 0
        this.pieceIndex = (this.pieceIndex + 1) % CAROLS.length
      }
    }
  }

  /** 古筝 / 编钟泛音包络：基频正弦 + 3 次/2 次软泛音，清脆起音 + 指数衰减 */
  private triggerPluckedChime(
    ctx: AudioContext,
    destination: AudioNode,
    freq: number,
    startTime: number,
    decaySec: number,
    peakGain: number,
  ): void {
    const noteGain = ctx.createGain()
    noteGain.gain.setValueAtTime(0.0001, startTime)
    noteGain.gain.linearRampToValueAtTime(peakGain, startTime + 0.011)
    noteGain.gain.exponentialRampToValueAtTime(peakGain * 0.42, startTime + 0.18)
    noteGain.gain.exponentialRampToValueAtTime(0.0001, startTime + decaySec)
    noteGain.connect(destination)

    // 基频正弦
    const fundamental = ctx.createOscillator()
    fundamental.type = 'sine'
    fundamental.frequency.setValueAtTime(freq, startTime)
    fundamental.connect(noteGain)

    // 3 次谐波（古筝拨弦清脆泛音，更快衰减）
    const thirdHarmonic = ctx.createOscillator()
    thirdHarmonic.type = 'sine'
    thirdHarmonic.frequency.setValueAtTime(freq * 3, startTime)
    const thirdGain = ctx.createGain()
    thirdGain.gain.setValueAtTime(peakGain * 0.24, startTime)
    thirdGain.gain.exponentialRampToValueAtTime(0.0001, startTime + Math.min(0.42, decaySec * 0.45))
    thirdHarmonic.connect(thirdGain)
    thirdGain.connect(destination)

    // 轻微 2 次泛音增加琴身共鸣
    const secondHarmonic = ctx.createOscillator()
    secondHarmonic.type = 'triangle'
    secondHarmonic.frequency.setValueAtTime(freq * 2, startTime)
    const secondGain = ctx.createGain()
    secondGain.gain.setValueAtTime(peakGain * 0.12, startTime)
    secondGain.gain.exponentialRampToValueAtTime(0.0001, startTime + Math.min(0.75, decaySec * 0.65))
    secondHarmonic.connect(secondGain)
    secondGain.connect(destination)

    const stopTime = startTime + decaySec + 0.04
    fundamental.start(startTime)
    thirdHarmonic.start(startTime)
    secondHarmonic.start(startTime)

    fundamental.stop(stopTime)
    thirdHarmonic.stop(stopTime)
    secondHarmonic.stop(stopTime)

    fundamental.onended = () => {
      fundamental.disconnect()
      thirdHarmonic.disconnect()
      secondHarmonic.disconnect()
      thirdGain.disconnect()
      secondGain.disconnect()
      noteGain.disconnect()
    }
  }

  /* ------------------------------------------------------------ 交互 SFX */

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 1.2)
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1
    }
    return buffer
  }

  /** 点星：高频双音清铃 */
  private playStarSfx(ctx: AudioContext, destination: AudioNode, now: number): void {
    const notes: Array<[number, number, number]> = [
      [1318.51, 0, 0.34], // E6
      [1975.53, 0.075, 0.28], // B6
    ]
    for (const [freq, offset, amp] of notes) {
      const start = now + offset
      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.linearRampToValueAtTime(amp, start + 0.006)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.95)
      gain.connect(destination)

      const osc1 = ctx.createOscillator()
      osc1.type = 'sine'
      osc1.frequency.setValueAtTime(freq, start)
      osc1.connect(gain)

      const osc2 = ctx.createOscillator()
      osc2.type = 'sine'
      osc2.frequency.setValueAtTime(freq * 2.756, start) // 金属钟铃非整倍泛音
      const overGain = ctx.createGain()
      overGain.gain.setValueAtTime(amp * 0.28, start)
      overGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.32)
      osc2.connect(overGain)
      overGain.connect(destination)

      osc1.start(start)
      osc2.start(start)
      osc1.stop(start + 1.0)
      osc2.stop(start + 0.36)
      osc1.onended = () => {
        osc1.disconnect()
        osc2.disconnect()
        overGain.disconnect()
        gain.disconnect()
      }
    }
  }

  /** 拆礼盒：带通滤波白噪纸沙声 */
  private playGiftSfx(ctx: AudioContext, destination: AudioNode, now: number): void {
    const buffer = this.noiseBuffer ?? this.createNoiseBuffer(ctx)
    this.noiseBuffer = buffer

    // 两段轻脆折纸沙沙脉冲
    for (const [offset, centerFreq, dur] of [
      [0, 2400, 0.085],
      [0.065, 3100, 0.11],
    ] as const) {
      const start = now + offset
      const src = ctx.createBufferSource()
      src.buffer = buffer

      const bp = ctx.createBiquadFilter()
      bp.type = 'bandpass'
      bp.frequency.setValueAtTime(centerFreq, start)
      bp.Q.setValueAtTime(1.6, start)

      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.linearRampToValueAtTime(0.42, start + 0.012)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + dur)

      src.connect(bp)
      bp.connect(gain)
      gain.connect(destination)

      src.start(start)
      src.stop(start + dur + 0.02)
      src.onended = () => {
        src.disconnect()
        bp.disconnect()
        gain.disconnect()
      }
    }
  }

  /** 火漆盖印：低频正弦下潜闷响 */
  private playSealSfx(ctx: AudioContext, destination: AudioNode, now: number): void {
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(148, now)
    osc.frequency.exponentialRampToValueAtTime(46, now + 0.14)

    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.linearRampToValueAtTime(0.75, now + 0.008)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24)

    osc.connect(gain)
    gain.connect(destination)

    osc.start(now)
    osc.stop(now + 0.26)
    osc.onended = () => {
      osc.disconnect()
      gain.disconnect()
    }
  }

  /** 散墨：低通扫频白噪轻风 */
  private playScatterSfx(ctx: AudioContext, destination: AudioNode, now: number): void {
    const buffer = this.noiseBuffer ?? this.createNoiseBuffer(ctx)
    this.noiseBuffer = buffer

    const src = ctx.createBufferSource()
    src.buffer = buffer

    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(1650, now)
    lp.frequency.exponentialRampToValueAtTime(240, now + 0.58)
    lp.Q.setValueAtTime(0.9, now)

    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.linearRampToValueAtTime(0.28, now + 0.1)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.62)

    src.connect(lp)
    lp.connect(gain)
    gain.connect(destination)

    src.start(now)
    src.stop(now + 0.65)
    src.onended = () => {
      src.disconnect()
      lp.disconnect()
      gain.disconnect()
    }
  }

  /** 降临历：精致节日单音微铃 */
  private playAdventSfx(ctx: AudioContext, destination: AudioNode, now: number): void {
    this.triggerPluckedChime(ctx, destination, 1046.5, now, 0.85, 0.34) // C6
    this.triggerPluckedChime(ctx, destination, 1567.98, now + 0.09, 0.72, 0.22) // G6
  }
}
