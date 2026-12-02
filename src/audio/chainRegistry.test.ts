import { describe, expect, it } from 'vitest'
import { createChainRegistry, RELEASE_MARGIN_MS, type Scheduler } from './chainRegistry'

/** A manual clock: timers fire only when advance() passes them. */
function fakeScheduler() {
  let now = 0
  let nextId = 1
  const timers = new Map<number, { at: number; callback: () => void }>()
  const scheduler: Scheduler = {
    set(callback, ms) {
      const id = nextId++
      timers.set(id, { at: now + ms, callback })
      return id
    },
    clear(handle) {
      timers.delete(handle as number)
    },
  }
  function advance(ms: number) {
    now += ms
    for (const [id, timer] of [...timers].sort((a, b) => a[1].at - b[1].at)) {
      if (timer.at <= now) {
        timers.delete(id)
        timer.callback()
      }
    }
  }
  return { scheduler, advance, pending: () => timers.size }
}

describe('chain registry', () => {
  it('releases a retired chain after its fade', () => {
    const { scheduler, advance } = fakeScheduler()
    const released: string[] = []
    const registry = createChainRegistry<string>({ scheduler, release: (c) => released.push(c) })

    registry.activate('a')
    registry.retire(300)
    advance(300)
    expect(released).toEqual([])
    advance(RELEASE_MARGIN_MS)
    expect(released).toEqual(['a'])
    expect(registry.retiringCount).toBe(0)
  })

  it('regression: stop → start → stop inside the fade releases BOTH chains', () => {
    const { scheduler, advance } = fakeScheduler()
    const released: string[] = []
    const registry = createChainRegistry<string>({ scheduler, release: (c) => released.push(c) })

    registry.activate('first')
    registry.retire(300) // stop
    advance(100)
    registry.activate('second') // start again while the first is fading
    advance(100)
    registry.retire(300) // stop again
    expect(registry.retiringCount).toBe(2)

    advance(1000)
    expect(released.sort()).toEqual(['first', 'second'])
    expect(registry.retiringCount).toBe(0)
  })

  it('refuses two live chains at once', () => {
    const registry = createChainRegistry<string>({ release: () => {} })
    registry.activate('a')
    expect(() => registry.activate('b')).toThrow()
  })

  it('releaseAll frees live and fading chains and cancels their timers', () => {
    const { scheduler, pending } = fakeScheduler()
    const released: string[] = []
    const registry = createChainRegistry<string>({ scheduler, release: (c) => released.push(c) })

    registry.activate('fading')
    registry.retire(300)
    registry.activate('live')
    registry.releaseAll()

    expect(released.sort()).toEqual(['fading', 'live'])
    expect(registry.active).toBeNull()
    expect(pending()).toBe(0)
  })

  it('keeps releasing when one release throws', () => {
    const { scheduler } = fakeScheduler()
    const released: string[] = []
    const registry = createChainRegistry<string>({
      scheduler,
      release: (c) => {
        if (c === 'bad') throw new Error('gone')
        released.push(c)
      },
    })
    registry.activate('bad')
    registry.retire(0)
    registry.activate('good')
    registry.releaseAll()
    expect(released).toEqual(['good'])
  })

  it('retire with nothing live is a no-op', () => {
    const registry = createChainRegistry<string>({ release: () => {} })
    expect(registry.retire(300)).toBeNull()
  })
})
