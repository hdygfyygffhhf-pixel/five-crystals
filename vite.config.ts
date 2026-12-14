import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

export default defineConfig(({ mode }) => {
  const offline = mode === 'offline'
  return {
    base: './',
    plugins: offline ? [viteSingleFile()] : [],
    build: {
      outDir: offline ? 'offline' : 'dist',
      // Cache Phaser independently of scene and combat changes in hosted builds.
      rollupOptions: offline ? {} : { output: { manualChunks: { phaser: ['phaser'] } } },
    },
  }
})
