import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Entry lives in src/ so the repo-root index.html can be the built bundle
// (served by GitHub Pages "Deploy from branch" without any settings change).
export default defineConfig({
  root: 'src',
  plugins: [react()],
  publicDir: '../public',
  build: { outDir: '../dist', emptyOutDir: true },
  server: {
    proxy: {
      // trailing slash matters: '/api/' proxies API routes but not modules
      // like /api.ts served from the src root
      '/api/': 'http://localhost:3001',
      '/ws': { target: 'ws://localhost:3001', ws: true },
    },
  },
})
