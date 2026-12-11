// Turning a question into concepts. "Potholes", "craters" and "a hole in the road" all become
// `pothole`; "warned", "alerts" and "notify" become `warn`. Matching then works on concepts,
// so a question asked in other words still finds its answer, and unknown words stay visible
// (they count against a match instead of being ignored).

/** Multi-word phrases first: they would lose their meaning word by word. */
const PHRASES: [RegExp, string][] = [
  [/\btwo[\s-]?wheelers?\b/g, ' twowheeler '],
  [/\bspeed[\s-]?(breakers?|bumps?)\b/g, ' speedbreaker '],
  [/\bnoisy[\s-]?or\b/g, ' noisyor '],
  [/\bhalf[\s-]?li(fe|ves)\b/g, ' halflife '],
  [/\b(stopping|braking) distances?\b/g, ' stopping '],
  [/\bc[\s-]?v2x\b|\bv2[vxi]\b/g, ' v2x '],
  [/\bsuzuki connect\b/g, ' suzukiconnect '],
  [/\bdash[\s-]?cams?\b/g, ' dashcam '],
  [/\bin[\s-]?dash( screen| display)?\b|\bdash ?board\b|\bhead[\s-]?units?\b|\bcar (screen|display)\b|\binfotainment\b/g, ' dash '],
  [/\bdriver[\s-]?monitor(ing)?\b/g, ' drivermonitor '],
  [/\bfalse (alarms?|alerts?|positives?|warnings?|detections?)\b/g, ' falsealarm '],
  [/\bwrong[\s-]?way\b/g, ' wrongway '],
  [/\b(city|digital) twin\b/g, ' twin '],
  [/\bwork[\s-]?orders?\b/g, ' workorder '],
  [/\bpass[\s-]?by\b|\bpassing cars?\b/g, ' passby '],
  [/\b(built|made|written|coded|developed) (with|in|using)\b|\btech(nology)? stack\b/g, ' stack '],
  [/\bsee[\s-]?through\b/g, ' seethrough '],
  [/\bblind[\s-]?spots?\b/g, ' blind '],
  [/\b(number|licen[cs]e) plates?\b/g, ' plate '],
  [/\bright now\b|\bat the moment\b|\bcurrently\b/g, ' now '],
  [/\bai models?\b|\bmachine learning\b|\bdeep learning\b|\bneural (net|network)s?\b|\bcomputer vision\b/g, ' model '],
  [/\bcross[\s-]?brands?\b|\binter[\s-]?operab\w*\b|\bdifferent (car )?(brands?|manufacturers?|companies|makers|oems?)\b/g, ' brand '],
  [/\bper ?cent\b|%/g, ' percent '],
  [/\bsource code\b|\bgit ?hub\b|\brepo(sitory)?\b/g, ' code '],
  [/\bwho (made|built|created|developed|designed|is behind)\b/g, ' team '],
  [/\bopen[\s-]?meteo\b/g, ' weather '],
  [/\bmap ?my ?india\b|\bgoogle maps?\b/g, ' mappls '],
  [/\bnegative evidence\b/g, ' passby '],
  [/\bunknown obstacles?\b/g, ' unknown '],
  [/\bstreet guardian\b/g, ' points '],
  [/\bblack[\s-]?spots?\b/g, ' blackspot '],
  [/\bphone apps?\b|\bmobile apps?\b/g, ' phoneapp '],
  [/\b(to|can|could|it|car|cars|vehicle) stop\b|\bstop(ping)? (on|at|in|from|within)\b/g, ' stopping '],
  [/\b(last|this|next|every|per) (year|month|week)\b|\bin 20\d\d\b/g, ' year '],
  [/\bhow many\b/g, ' many '],
  [/\bhow much\b/g, ' much '],
]

/** Words that carry no meaning for matching. */
const STOP = new Set(
  `a an the is are was were be been being am do does did done doing can could would should will shall may might must
  i me my mine you your yours we our us it its this that these those there here of in on at to for from by with as and
  or but if so than then too very just also tell show give please kindly let know some any more most such own same
  get got has have had having into onto over under again further once all both each other s t don isn aren wasn
  really actually like want wanna would say said thing things way ways im ive id youre theyre thats whats hows
  okay ok um uh hmm yeah yes no not even only use uses used using become becomes became gets turn turns take takes
  until till before after since among amongst between within across out up off onto several many_ lot lots bit kind sort
  isnt arent wasnt werent dont doesnt didnt cant wont wouldnt shouldnt couldnt hasnt havent happen happens happened
  anything something everything anyone everyone thing stuff guys`.split(/\s+/),
)

/** Question words and generic names: they can satisfy a requirement but never count against a match. */
export const SOFT = new Set(['what', 'how', 'why', 'who', 'which', 'when', 'where', 'project', 'about', 'many', 'much', 'overview'])

const SYN: Record<string, string> = {}
const syn = (concept: string, words: string) => words.split(/\s+/).forEach((w) => w && (SYN[w] = concept))
syn('project', 'suraksha mesh project prototype product system platform app application idea concept')
syn('overview', 'overview summary explain explanation describe description introduction intro outline basics')
syn('work', 'work works working workflow process pipeline step steps flow mechanism operate operates function functions')
syn('problem', 'problem problems issue issues challenge challenges solve solves solved solving tackle tackles address addresses')
syn('need', 'need needs needed necessary necessity require requires required requirement requirements')
syn('prevent', 'prevent prevents prevented avoid avoids avoided stop stops block blocks reduce reduces minimise minimize filter filters')
syn('year', 'year years annual annually yearly')
syn('server', 'cloud clouds server servers backend')
syn('buy', 'buy buying bought purchase purchasing')
syn('solution', 'solution solutions')
syn('existing', 'existing traditional conventional today todays already available present')
syn('competitor', 'competitor competitors competition rival rivals')
syn('nav', 'mappls waze navigation navigator maps')
syn('adas', 'adas aeb')
syn('nhai', 'nhai')
syn('different', 'different differ differs difference distinct unique better compare compared comparison versus vs edge advantage advantages')
syn('gap', 'gap gaps lacking lack missing shortcoming shortcomings flaw flaws limitation limitations')
syn('benefit', 'benefit benefits beneficiary beneficiaries helps helping helpful useful usefulness value valuable')
syn('user', 'user users customer customers audience stakeholder stakeholders target')
syn('death', 'death deaths die dies died dying killed kill kills fatal fatality fatalities toll')
syn('accident', 'accident accidents crash crashes collision collisions')
syn('injury', 'injury injuries injured')
syn('statistic', 'statistic statistics stat stats figure figures numbers morth')
syn('india', 'india indian indias nation national country')
syn('road', 'road roads street streets highway highways')
syn('pothole', 'pothole potholes crater craters hole holes gaddha gaddhe')
syn('pedestrian', 'pedestrian pedestrians person people walker walkers someone somebody kid kids child children human humans passerby woman man')
syn('hidden', 'hidden hide hides hiding behind invisible occluded occlusion obscured blocked covered seethrough blind')
syn('visible', 'visible visibility see sees seen seeing view')
syn('bus', 'bus buses')
syn('vehicle', 'car cars vehicle vehicles automobile automobiles')
syn('truck', 'truck trucks lorry lorries')
syn('twowheeler', 'twowheeler scooter scooters scooty bike bikes motorcycle motorcycles motorbike motorbikes rider riders')
syn('brand', 'brand brands manufacturer manufacturers maker makers oem oems company companies hyundai tata mahindra kia honda toyota skoda')
syn('maruti', 'maruti suzuki msil nexa arena suzukiconnect')
syn('warn', 'warn warns warned warning warnings alert alerts alerted notify notified notification notifications')
syn('confirm', 'confirm confirms confirmed confirmation verify verified verification decide decides decided decision determine identify identified identification threshold thresholds')
syn('confidence', 'confidence probability likelihood certainty score scores')
syn('calculate', 'calculate calculated calculation calculations compute computed computation formula formulas math maths equation equations')
syn('fusion', 'fuse fused fuses fusion combine combined combines combination merge merged merges aggregate aggregated noisyor')
syn('reliability', 'reliable reliability weight weights weighting weighted')
syn('trust', 'trust trusted trusts trustworthy')
syn('source', 'source sources')
syn('sensor', 'sensor sensors')
syn('camera', 'camera cameras cctv')
syn('citizen', 'citizen citizens resident residents public crowd crowdsourced crowdsourcing')
syn('decay', 'halflife expire expires expiry expired decay decays decayed fade fades faded fading')
syn('long', 'long')
syn('stay', 'stay stays last lasts remain remains')
syn('wrong', 'wrong mistake mistakes mistaken error errors incorrect misfire falsealarm')
syn('spam', 'spam spammer spammers spamming fake fakes forged forge malicious hack hacks hacker hackers hacked attack attacks attacker cheat cheating abuse sybil')
syn('security', 'security secure')
syn('sign', 'sign signed signature signatures certificate certificates')
syn('reputation', 'reputation')
syn('stopping', 'stopping')
syn('brake', 'brake brakes braking')
syn('clear', 'clear clears cleared clearing resolve resolved resolves resolution fix fixed fixes repair repaired repairs disappear disappears removed remove gone passby')
syn('swerve', 'swerve swerves swerving swerved dodge dodges dodged')
syn('unknown', 'unknown unnamed unidentified implicit')
syn('harsh', 'harsh')
syn('water', 'water waterlog waterlogging waterlogged flood floods flooding flooded puddle puddles')
syn('rain', 'rain rains raining rainfall monsoon wet')
syn('predict', 'predict predicts predicted prediction predictions forecast forecasts forecasting anticipate early')
syn('fatigue', 'fatigue fatigued drowsy drowsiness tired sleepy sleep asleep microsleep yawn yawning drivermonitor')
syn('eye', 'eye eyes gaze gazing blink')
syn('distract', 'distract distracted distraction distractions attention attentive')
syn('webcam', 'webcam')
syn('dashcam', 'dashcam')
syn('video', 'video videos footage recording recordings clip clips')
syn('detect', 'detect detects detected detecting detection detections detector detectors spots spotted recognise recognize recognition')
syn('model', 'model models ai ml efficientdet clip mediapipe yolo')
syn('upload', 'upload uploads uploaded')
syn('transmit', 'transmit transmits transmitted transmission send sends sent sending share shares shared sharing communicate communicates communication talk talks exchange exchanged travel travels move moves')
syn('network', 'network networks')
syn('internet', 'internet online offline connectivity signal')
syn('cellular', 'cellular 4g 5g lte mobile telecom')
syn('radio', 'radio spectrum ghz pc5 dsrc')
syn('v2x', 'v2x')
syn('latency', 'latency delay lag')
syn('message', 'message messages packet packets payload')
syn('bandwidth', 'bandwidth byte bytes mb kb gb megabyte megabytes usage consumption consume consumes consumed')
syn('data', 'data information info')
syn('hardware', 'hardware device devices gadget gadgets equipment install installed installation fit fitted retrofit')
syn('older', 'older old')
syn('privacy', 'privacy private personal surveillance spy spying track tracking tracked dpdp gdpr anonymous anonymity pseudonymous')
syn('face', 'face faces')
syn('plate', 'plate')
syn('safe', 'safe safer safest safety')
syn('stack', 'stack technology technologies tech framework frameworks library libraries language languages react threejs three typescript javascript vite tailwind zustand')
syn('real', 'real actual genuine')
syn('simulate', 'simulate simulated simulation simulations synthetic scripted demo staged')
syn('test', 'test tests tested testing validate validated validation proof prove proven benchmark')
syn('accuracy', 'accuracy accurate precision precise')
syn('evidence', 'evidence')
syn('screen', 'surface surfaces screen screens page pages menu section sections')
syn('route', 'route routes routing path paths')
syn('alternative', 'alternative alternatives')
syn('scenario', 'scenario scenarios situation situations case cases story stories')
syn('report', 'report reports reported reporting complain complaint complaints contribute contribution')
syn('points', 'points reward rewards gamification')
syn('city', 'city cities municipal municipality bmc corporation government authority authorities civic')
syn('ops', 'ops operation operations console control')
syn('crew', 'crew crews')
syn('blackspot', 'blackspot')
syn('workorder', 'workorder')
syn('business', 'business monetize monetise monetization monetisation revenue money earn earns profit profits income pricing price prices cost costs pay pays paid subscription fee fees charge charges commercial ebitda')
syn('adoption', 'adoption adopt adopted density penetration uptake connected')
syn('percent', 'percent')
syn('few', 'few')
syn('feasible', 'feasible feasibility practical viable viability realistic achievable')
syn('deploy', 'deploy deployed deployment rollout launch implement implementation scale scaling production')
syn('regulation', 'regulation regulations regulatory legal law laws trai licence license')
syn('pilot', 'pilot pilots trial trials')
syn('impact', 'impact impacts effect effects outcome outcomes result results')
syn('life', 'life lives')
syn('save', 'save saves saved saving')
syn('team', 'team teams member members creator creators developer developers author authors founder founders outliers')
syn('build', 'build built make made create created develop')
syn('link', 'link links url website site deployed live')
syn('code', 'code')
syn('future', 'future next roadmap plan plans upcoming later scope')
syn('help', 'ask asking question questions answer answers commands')
syn('helpword', 'help')
syn('ahead', 'ahead front')
syn('now', 'now current playing happening running')
syn('hazard', 'hazard hazards threat threats danger dangers dangerous risk risks obstacle obstacles')
syn('many', 'many count counts tally total')
syn('lane', 'lane lanes')
syn('distance', 'distance distances far')
syn('time', 'time seconds second early earlier')
syn('locate', 'locate locates located location locations where find finds found position place places spot')
syn('weather', 'weather')
syn('voice', 'voice spoken speak speaks speech audio sound')
syn('phoneapp', 'phoneapp phone phones smartphone smartphones')
syn('twin', 'twin')
syn('dash', 'dash')
syn('mumbai', 'mumbai powai')
syn('standard', 'standard standards j2735 denm etsi sae 1609')
syn('cross', 'cross crosses crossing crossed')
syn('stalled', 'stalled stall breakdown broken')
syn('barricade', 'barricade barricades cones')
syn('animal', 'animal animals cow cows cattle dog dogs')
syn('school', 'school schools')
syn('night', 'night dark')
syn('greeting', 'hi hello hey namaste hola greetings')

/** Remove a plural, -ing or -ed ending, conservatively. */
function stem(w: string) {
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y'
  if (w.length > 5 && w.endsWith('ing')) return w.slice(0, -3)
  if (w.length > 4 && w.endsWith('ed')) return w.slice(0, -2)
  if (w.length > 3 && w.endsWith('es')) return w.slice(0, -2)
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1)
  return w
}

function lev(a: string, b: string, max: number) {
  if (Math.abs(a.length - b.length) > max) return max + 1
  const row = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]
    row[0] = i
    let best = row[0]
    for (let j = 1; j <= b.length; j++) {
      const cur = row[j]
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1))
      prev = cur
      best = Math.min(best, row[j])
    }
    if (best > max) return max + 1
  }
  return row[b.length]
}

const KNOWN = Object.keys(SYN)

/** One word to its concept: dictionary, then stem, then a one- or two-letter typo of a known word. */
export function conceptOf(word: string, extra?: Set<string>): string | null {
  if (STOP.has(word)) return null
  if (SYN[word]) return SYN[word]
  const st = stem(word)
  if (STOP.has(st)) return null
  if (SYN[st]) return SYN[st]
  if (extra?.has(word)) return word
  if (extra?.has(st)) return st
  // typo tolerance only for longer words, and only when exactly one known word is that close
  if (word.length >= 5) {
    const max = word.length >= 8 ? 2 : 1
    let found: string | null = null
    let ties = 0
    for (const k of KNOWN) {
      if (k.length < 4) continue
      if (lev(word, k, max) <= max) {
        if (found && SYN[found] !== SYN[k]) ties++
        found ??= k
      }
    }
    if (found && ties === 0) return SYN[found]
  }
  return st
}

export interface Analysed {
  /** every concept found, in order */
  concepts: string[]
  /** words not in the dictionary: they count against any match */
  unknown: string[]
}

/** Text to concepts. `extra` is the vocabulary of the knowledge base, so its own words are known. */
export function analyse(text: string, extra?: Set<string>): Analysed {
  let s = ` ${text.toLowerCase().replace(/[’`]/g, "'")} `
  s = s.replace(/(\w)'(s|re|ve|ll|d|t|m)\b/g, '$1')
  for (const [re, rep] of PHRASES) s = s.replace(re, rep)
  const words = s.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean)
  const concepts: string[] = []
  const unknown: string[] = []
  for (const w of words) {
    const c = conceptOf(w, extra)
    if (!c) continue
    concepts.push(c)
    if (!SYN[w] && !SYN[stem(w)] && !(extra?.has(w) || extra?.has(stem(w))) && c === stem(w)) unknown.push(c)
  }
  return { concepts, unknown }
}

/** True for a concept the dictionary knows. */
export function isKnownConcept(c: string) {
  return Object.values(SYN).includes(c)
}
