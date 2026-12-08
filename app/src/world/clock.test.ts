import { describe, expect, it } from 'vitest'
import { applyClock, clockState, currentScenario, pause, play, setScenario, simTime, seek } from './clock'

describe('shared clock', () => {
  it('local controls still work when the stored clock is stamped ahead of this device', () => {
    // an old tab or another device's clock ran ahead: its state carries a future stamp
    applyClock({ offsetMs: 0, paused: false, pausedAt: 0, stamp: Date.now() + 1e9, scenario: 'jvlr-night' }, false)
    setScenario('asm-crash')
    expect(currentScenario()).toBe('asm-crash')
    pause()
    expect(clockState().paused).toBe(true)
    seek(12.5)
    expect(simTime()).toBeCloseTo(12.5, 1)
    play()
    expect(clockState().paused).toBe(false)
  })
})
