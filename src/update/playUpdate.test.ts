import { describe, expect, it } from 'vitest'
import { afterAnswer, checkUpdate, onUpdateChange, shownStatus, startUpdate, statusFrom } from './playUpdate'

describe('Play update notice', () => {
  it('reads the native status, and shows nothing for anything unexpected', () => {
    for (const s of ['none', 'available', 'downloading', 'ready'] as const) expect(statusFrom({ status: s })).toBe(s)
    for (const bad of [null, undefined, 'ready', {}, { status: 'later' }, { status: 3 }]) expect(statusFrom(bad)).toBe('none')
  })

  it('downloads after a yes, hides after a no, and keeps a finished download', () => {
    expect(afterAnswer('available', true)).toBe('downloading')
    expect(afterAnswer('ready', true)).toBe('ready')
    expect(afterAnswer('available', false)).toBe('none')
  })

  it('a no silences the offer until the next launch, never a download', () => {
    expect(shownStatus('available', true)).toBe('none')
    expect(shownStatus('available', false)).toBe('available')
    expect(shownStatus('downloading', true)).toBe('downloading')
    expect(shownStatus('ready', true)).toBe('ready')
  })

  it('does nothing on the web', async () => {
    expect(await checkUpdate()).toBe('none')
    expect(await startUpdate()).toBe(false)
    expect(() => onUpdateChange(() => {})()).not.toThrow()
  })
})
