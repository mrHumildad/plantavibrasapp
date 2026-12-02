/**
 * Tracks the live sound chain and the chains that are fading out.
 *
 * The experiment kept ONE shared stop timer: stop → start → stop within the
 * 300 ms fade cleared the first chain's timer, so its worklet never received
 * "stop" and kept running silently. Here every retiring chain owns its own
 * timer, and dispose releases every chain, live or fading.
 */

export interface Scheduler {
  set(callback: () => void, ms: number): unknown
  clear(handle: unknown): void
}

export const browserScheduler: Scheduler = {
  set: (callback, ms) => setTimeout(callback, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
}

/** Margin after the fade before the chain is released. */
export const RELEASE_MARGIN_MS = 30

export interface ChainRegistry<T> {
  readonly active: T | null
  readonly retiringCount: number
  activate(chain: T): void
  /** Detach the live chain and release it after `fadeMs`. Returns it, or null. */
  retire(fadeMs: number): T | null
  /** Release everything now (dispose). */
  releaseAll(): void
}

export function createChainRegistry<T>(options: {
  release: (chain: T) => void
  scheduler?: Scheduler
}): ChainRegistry<T> {
  const scheduler = options.scheduler ?? browserScheduler
  let active: T | null = null
  const retiring = new Map<T, unknown>()

  function release(chain: T) {
    try {
      options.release(chain)
    } catch {
      // A node that is already gone must not stop the others being released.
    }
  }

  return {
    get active() {
      return active
    },
    get retiringCount() {
      return retiring.size
    },
    activate(chain) {
      if (active) throw new Error('A chain is already active; retire it first.')
      active = chain
    },
    retire(fadeMs) {
      const chain = active
      if (!chain) return null
      active = null
      const handle = scheduler.set(() => {
        retiring.delete(chain)
        release(chain)
      }, Math.max(0, fadeMs) + RELEASE_MARGIN_MS)
      retiring.set(chain, handle)
      return chain
    },
    releaseAll() {
      for (const [chain, handle] of retiring) {
        scheduler.clear(handle)
        release(chain)
      }
      retiring.clear()
      if (active) {
        release(active)
        active = null
      }
    },
  }
}
