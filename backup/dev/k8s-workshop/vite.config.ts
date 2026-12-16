import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { seatBridge } from './seatBridge'

// A local preview of the Kubernetes workshop page, without the platform around it:
//   K8S_SEAT_DIR=/path/to/kubernetes-workshop/cyberrange/seat \
//     npx vite --config dev/k8s-workshop/vite.config.ts
// It is never part of the site's build. The terminal and the checks come from a seat
// on this machine: K8S_SEAT_DIR points at the cyberrange/seat folder of the
// Kubernetes workshop repository. Without it the page loads and says the lab was not found.
const here = fileURLToPath(new URL('.', import.meta.url))
const seatDir = process.env.K8S_SEAT_DIR ?? ''

export default defineConfig({
  root: here,
  publicDir: fileURLToPath(new URL('../../public', import.meta.url)),
  cacheDir: fileURLToPath(new URL('../../node_modules/.vite-k8s-workshop', import.meta.url)),
  plugins: [react(), tailwindcss(), seatBridge(seatDir)],
  server: {
    host: '127.0.0.1',
    port: 5188,
    strictPort: true,
    cors: false,
    fs: { allow: [fileURLToPath(new URL('../..', import.meta.url))] },
  },
})
