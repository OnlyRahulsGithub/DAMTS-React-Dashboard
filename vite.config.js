import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const strip = value => String(value).replace(/\/+$/, '')
  const proxy = {
    '/damts-api': { target: strip(env.VITE_DAMTS_API_BASE || 'https://dashcam-api.catalystgroups.in'), changeOrigin: true, secure: true, rewrite: path => path.replace(/^\/damts-api/, '') },
    '/damts-live': { target: strip(env.VITE_DAMTS_LIVE_BASE || 'https://dashcam-live.catalystgroups.in'), changeOrigin: true, secure: true, rewrite: path => path.replace(/^\/damts-live/, '') },
    '/damts-playback': { target: strip(env.VITE_DAMTS_PLAYBACK_BASE || 'https://dashcam-playback.catalystgroups.in'), changeOrigin: true, secure: true, rewrite: path => path.replace(/^\/damts-playback/, '') },
    '/damts-media': { target: strip(env.VITE_DAMTS_MEDIA_BASE || 'https://dashcam-media.catalystgroups.in'), changeOrigin: true, secure: true, rewrite: path => path.replace(/^\/damts-media/, '') }
  }
  return { plugins: [react()], server: { host: '0.0.0.0', proxy }, preview: { host: '0.0.0.0', proxy } }
})
