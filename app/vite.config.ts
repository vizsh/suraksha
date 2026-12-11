import fs from 'node:fs'
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Connect, type Plugin } from 'vite'

const FOOTAGE_TYPES: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
}

/**
 * Test footage for the Dashcam AI page: lists and streams the files in app/test-videos at
 * /__test-videos, with byte ranges so the video can seek. Dev and preview only, so large videos
 * never go into a build or a deployment.
 */
function testFootage(): Plugin {
  const dir = path.resolve(import.meta.dirname, 'test-videos')
  const handle: Connect.NextHandleFunction = (req, res) => {
    const url = decodeURIComponent((req.url ?? '/').split('?')[0])
    if (url === '/' || url === '/list.json') {
      const files = fs.existsSync(dir)
        ? fs
            .readdirSync(dir)
            .filter((f) => FOOTAGE_TYPES[path.extname(f).toLowerCase()])
            .map((f) => ({ name: f, size: fs.statSync(path.join(dir, f)).size, image: FOOTAGE_TYPES[path.extname(f).toLowerCase()].startsWith('image/') }))
        : []
      res.setHeader('content-type', 'application/json')
      res.setHeader('cache-control', 'no-store')
      res.end(JSON.stringify({ files }))
      return
    }
    // a bare file name only: nothing outside the folder can be asked for
    const name = path.basename(url)
    const type = FOOTAGE_TYPES[path.extname(name).toLowerCase()]
    const file = path.join(dir, name)
    if (!type || !fs.existsSync(file)) {
      res.statusCode = 404
      res.end()
      return
    }
    const size = fs.statSync(file).size
    res.setHeader('content-type', type)
    res.setHeader('accept-ranges', 'bytes')
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '')
    if (!m) {
      res.setHeader('content-length', size)
      fs.createReadStream(file).pipe(res)
      return
    }
    const start = m[1] ? Number(m[1]) : size - Number(m[2])
    const end = Math.min(m[1] && m[2] ? Number(m[2]) : size - 1, size - 1)
    if (!(start >= 0 && start <= end)) {
      res.statusCode = 416
      res.setHeader('content-range', `bytes */${size}`)
      res.end()
      return
    }
    res.statusCode = 206
    res.setHeader('content-range', `bytes ${start}-${end}/${size}`)
    res.setHeader('content-length', end - start + 1)
    fs.createReadStream(file, { start, end }).pipe(res)
  }
  return {
    name: 'suraksha-test-footage',
    configureServer(server) {
      server.middlewares.use('/__test-videos', handle)
    },
    configurePreviewServer(server) {
      server.middlewares.use('/__test-videos', handle)
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), testFootage()],
  // three.js, drei, postprocessing and the scenes make the 3D chunk about 1.6 MB (520 kB gzipped); it is lazy-loaded per surface
  build: { chunkSizeWarningLimit: 1700 },
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
})
