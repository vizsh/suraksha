# Test footage for Dashcam AI

Put driving videos (and photos) here to test the Dashcam AI page. Nothing in this folder except this
file is committed: videos are large, and most footage is not ours to share.

1. Save a video in this folder: `.mp4`, `.webm`, `.mov`, `.m4v` or `.mkv`, or a photo (`.jpg`, `.png`, `.webp`).
2. Run the app locally (`npm run dev` in `app/`) and open **Dashcam AI** (`/dashcam`).
3. Under the player, **Test footage** lists every file here. Click one to run it through the detectors,
   or press **Refresh** after adding more.

The page suggests a file name for each recommended video (for example `mumbai-downtown.mp4`). Saved under
that name, the list shows its title and the speed to start at. Any other name works too.

Which videos to use, and why: [docs/TEST_VIDEOS.md](../../docs/TEST_VIDEOS.md). Use footage you may use:
your own drives, a clip you have rights to, or a research dataset. YouTube's terms allow downloads only
through YouTube's own features.

The files are served by the dev server at `/__test-videos/` (see `vite.config.ts`), in dev and preview
only, so they never go into a build or a deployment.
