// Test footage for the Dashcam AI page. The catalogue is the driving video worth testing with
// (docs/TEST_VIDEOS.md has the reasons); each has a file name to save it under in app/test-videos.
// While the app runs locally, the dev server lists that folder at /__test-videos (vite.config.ts)
// and the page opens any file in it with one click. The deployed site has no such folder.
import { useCallback, useEffect, useState } from 'react'

export type FootageGroup = 'City' | 'Potholes' | 'Animals' | 'Monsoon'

export interface Footage {
  /** save it in app/test-videos under this name */
  file: string
  title: string
  url: string
  group: FootageGroup
  /** what it exercises */
  tests: string
  /** playback speed to start at */
  speed: string
}

export const FOOTAGE: Footage[] = [
  { file: 'mumbai-downtown.mp4', title: 'Mumbai 4K, driving downtown', url: 'https://www.youtube.com/watch?v=jJW_x8ACDPI', group: 'City', tests: 'People, autos and two-wheelers in a long uncut drive', speed: '4×' },
  { file: 'mumbai-fort-lower-parel.mp4', title: 'Driving Mumbai, Fort to Lower Parel', url: 'https://www.youtube.com/watch?v=heNxm9u6ng8', group: 'City', tests: 'Dense South Mumbai streets, many people near the road', speed: '2×' },
  { file: 'mumbai-eastern-express.mp4', title: 'Eastern Express Highway, Mumbai', url: 'https://www.youtube.com/watch?v=mGkdRFMgjfg', group: 'City', tests: 'A faster arterial road; few false alarms expected', speed: '4×' },
  { file: 'mumbai-night.mp4', title: '4K night drive in Mumbai', url: 'https://www.youtube.com/watch?v=4H12fjbtdUA', group: 'City', tests: 'Detection in low light', speed: '2×' },
  { file: 'nh7-bad-road.mp4', title: 'Adilabad to Nagpur NH7, bad road', url: 'https://www.youtube.com/watch?v=RXtGQaszbpI', group: 'Potholes', tests: 'A four-lane road that breaks up into a rough stretch', speed: '1×' },
  { file: 'worst-road-pov.mp4', title: "POV, India's worst road", url: 'https://www.youtube.com/watch?v=KIxvFf07QC8', group: 'Potholes', tests: 'Continuous broken surface', speed: '1×' },
  { file: 'pothole-chaos.mp4', title: "India's pothole problem", url: 'https://www.youtube.com/watch?v=zU8nehRItoI', group: 'Potholes', tests: 'Short, many potholes in frame', speed: '1×' },
  { file: 'pothole-death-traps.mp4', title: 'Potholes or death traps?', url: 'https://www.youtube.com/watch?v=t9TPNGhzVso', group: 'Potholes', tests: 'Motorcycle view; also cows and wrong-side traffic', speed: '1×' },
  { file: 'cows-madhya-pradesh.mp4', title: 'Cows on the road, Madhya Pradesh', url: 'https://www.youtube.com/watch?v=ohzadsfv3Z4', group: 'Animals', tests: 'Cattle surrounding the car on a highway', speed: '2×' },
  { file: 'cows-in-traffic.mp4', title: 'Cows in traffic, India', url: 'https://www.youtube.com/watch?v=keXP2ghS1iA', group: 'Animals', tests: 'Cows crossing in fast, heavy traffic', speed: '2×' },
  { file: 'cow-on-highway.mp4', title: 'Cow spotting in India', url: 'https://www.youtube.com/watch?v=LvXRpjHA4PI', group: 'Animals', tests: 'Braking for a cow resting mid-highway', speed: '1×' },
  { file: 'cows-and-trucks.mp4', title: 'Driving in India: cows and trucks', url: 'https://www.youtube.com/watch?v=GvaxnpNxRxg', group: 'Animals', tests: 'Cows and trucks sharing a highway', speed: '2×' },
  { file: 'rain-navi-mumbai.mp4', title: 'Driving in rain, Palm Beach Road', url: 'https://www.youtube.com/watch?v=lCQmuzfmKQo', group: 'Monsoon', tests: 'Rain on the windscreen, wet roads', speed: '2×' },
  { file: 'rainy-morning.mp4', title: 'Rainy morning drive', url: 'https://www.youtube.com/watch?v=MmAmbbJhAUE', group: 'Monsoon', tests: 'Wet roads in daylight', speed: '2×' },
  { file: 'mumbai-flooding.mp4', title: 'Mumbai monsoon, flooded roads', url: 'https://www.youtube.com/watch?v=njEZQWEbUHY', group: 'Monsoon', tests: 'Waterlogging (news footage, not a dashcam view)', speed: '1×' },
]

export const FOOTAGE_GROUPS: FootageGroup[] = ['City', 'Potholes', 'Animals', 'Monsoon']

export interface LocalFile {
  name: string
  size: number
  image: boolean
}

/** Address of a file in app/test-videos, while the app runs locally. */
export const footageUrl = (name: string) => `/__test-videos/${encodeURIComponent(name)}`

/** The files in app/test-videos. `served` is false where there is no such folder (the deployed site). */
export function useLocalFootage() {
  const [state, setState] = useState<{ files: LocalFile[]; served: boolean | null }>({ files: [], served: null })
  const refresh = useCallback(async () => {
    try {
      const r = await fetch('/__test-videos/list.json', { cache: 'no-store' })
      // the deployed site answers every path with the app itself
      if (!r.ok || !(r.headers.get('content-type') ?? '').includes('json')) throw new Error('not served')
      const j = (await r.json()) as { files: LocalFile[] }
      setState({ files: j.files, served: true })
    } catch {
      setState({ files: [], served: false })
    }
  }, [])
  useEffect(() => {
    // first look once the page is up; then on demand
    const id = setTimeout(() => void refresh(), 0)
    return () => clearTimeout(id)
  }, [refresh])
  return { ...state, refresh }
}

export function sizeLabel(bytes: number) {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`
  if (bytes >= 1e6) return `${Math.round(bytes / 1e6)} MB`
  return `${Math.max(1, Math.round(bytes / 1e3))} kB`
}
