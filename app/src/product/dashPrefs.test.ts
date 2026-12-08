import { describe, expect, it } from 'vitest'
import { hindiAlert, shownFeed } from './dashPrefs'
import type { FeedView } from '../world/store'

const item = (kind: string, state: string, lane: string, ahead: number, tier = 'advisory') => ({ id: kind, ahead, tier, threat: { kind, state, lane } }) as unknown as FeedView

describe('in-dash preferences', () => {
  it('speaks a confirmed hazard in Hindi with its lane and distance', () => {
    expect(hindiAlert(item('pothole', 'confirmed', 'Lane 2', 42))).toBe('गड्ढा। लेन 2, 40 मीटर आगे।')
  })
  it('says "possible" for a hazard with one source, and handles all-lane hazards', () => {
    expect(hindiAlert(item('waterlogging', 'potential', 'All lanes', 118))).toBe('संभावित सड़क पर पानी भरा है। सभी लेन, 120 मीटर आगे।')
    expect(hindiAlert(item('pedestrian', 'confirmed', 'Crossing the carriageway', 48))).toBe('पैदल यात्री सड़क पार कर रहा है। 50 मीटर आगे।')
  })
  it('critical only keeps just the critical warnings', () => {
    const feed = [item('pothole', 'confirmed', 'Lane 2', 40, 'critical'), item('debris', 'potential', 'Lane 1', 90)]
    expect(shownFeed(feed, 'critical').map((f) => f.id)).toEqual(['pothole'])
    expect(shownFeed(feed, 'all')).toHaveLength(2)
  })
})
