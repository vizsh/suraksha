// Test footage on the Dashcam AI page: the files in app/test-videos as one-click inputs, and the
// driving video worth testing with, each with what it exercises and the name to save it under.
import { ArrowClockwiseIcon, ArrowSquareOutIcon, FilmReelIcon, ImageIcon, PlayIcon } from '@phosphor-icons/react'
import { FOOTAGE, FOOTAGE_GROUPS, footageUrl, sizeLabel, useLocalFootage } from '../sense/testFootage'

const RING = { boxShadow: 'inset 0 0 0 1px rgba(231,227,217,0.15)' }

export function TestFootage({ current, onOpen }: { current: string | null; onOpen: (url: string, isImage: boolean, name: string) => void }) {
  const { files, served, refresh } = useLocalFootage()
  const have = new Set(files.map((f) => f.name))
  return (
    <section className="mt-5 p-4" style={RING} aria-labelledby="footage-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="footage-title" className="flex items-center gap-2 text-[14px] font-semibold">
          <FilmReelIcon size={16} />
          Test footage
        </h2>
        {served && (
          <button onClick={() => void refresh()} className="flex items-center gap-1.5 px-2.5 py-1 text-[12px] text-clay/75 hover:bg-white/10" style={RING}>
            <ArrowClockwiseIcon size={13} />
            Refresh
          </button>
        )}
      </div>
      <p className="mt-1 max-w-[80ch] text-[12px] leading-relaxed text-clay/60">
        {served === false ? (
          <>
            On this page, use <span className="text-clay/85">Open a video or photo</span>. When the app runs on your machine (<span className="text-clay/85">npm run dev</span>), every video saved in{' '}
            <span className="text-clay/85">app/test-videos</span> is listed here and opens with one click.
          </>
        ) : files.length ? (
          <>
            Click a file to run it through the detectors. Add more to <span className="text-clay/85">app/test-videos</span> and press Refresh.
          </>
        ) : (
          <>
            Save driving videos in <span className="text-clay/85">app/test-videos</span>, ideally under the names below, then press Refresh. Each one then opens here with one click.
          </>
        )}{' '}
        Use footage you may use: your own drives, a clip you have rights to, or a research dataset. YouTube allows downloads only through its own features.
      </p>

      {files.length > 0 && (
        <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
          {files.map((f) => {
            const known = FOOTAGE.find((x) => x.file === f.name)
            const on = current === f.name
            const Icon = f.image ? ImageIcon : PlayIcon
            return (
              <li key={f.name}>
                <button
                  onClick={() => onOpen(footageUrl(f.name), f.image, f.name)}
                  aria-current={on || undefined}
                  className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-white/10"
                  style={{ boxShadow: on ? 'inset 0 0 0 1.5px #1f6fb2' : 'inset 0 0 0 1px rgba(231,227,217,0.2)' }}
                >
                  <Icon size={15} weight={on ? 'fill' : 'regular'} className={on ? 'shrink-0 text-[#5d9bd0]' : 'shrink-0 text-clay/70'} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px]">{known?.title ?? f.name}</span>
                    <span className="block truncate text-[11px] text-clay/50">
                      {f.name}, {sizeLabel(f.size)}
                      {known && !f.image ? `, start at ${known.speed}` : ''}
                    </span>
                  </span>
                  {on && <span className="shrink-0 text-[11px] text-[#5d9bd0]">Playing</span>}
                </button>
              </li>
            )
          })}
        </ul>
      )}

      <div className="mt-4 grid gap-x-5 gap-y-4 sm:grid-cols-2 xl:grid-cols-4">
        {FOOTAGE_GROUPS.map((g) => (
          <div key={g}>
            <h3 className="text-[12px] font-semibold text-clay/85">{g}</h3>
            <ul className="mt-1.5 space-y-2.5">
              {FOOTAGE.filter((x) => x.group === g).map((x) => (
                <li key={x.file} className="text-[12px] leading-snug">
                  <a href={x.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline decoration-clay/30 underline-offset-2 hover:decoration-clay">
                    {x.title}
                    <ArrowSquareOutIcon size={11} className="shrink-0 text-clay/50" />
                  </a>
                  <span className="block text-clay/55">{x.tests}</span>
                  {have.has(x.file) ? (
                    <button onClick={() => onOpen(footageUrl(x.file), false, x.file)} className="mt-0.5 flex items-center gap-1 text-[11px] text-[#5d9bd0] hover:underline">
                      <PlayIcon size={11} weight="fill" />
                      Open {x.file}, at {x.speed}
                    </button>
                  ) : (
                    <span className="mt-0.5 block text-[11px] text-clay/40">Save as {x.file}</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  )
}
