import { defineConfig, type Plugin } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

// Exposes the list of optional ElevenLabs .mp3 files that actually exist in
// public/assets/audio/ at build time, so the game never requests a missing file.
function audioManifest(): Plugin {
  const id = 'virtual:audio-manifest';
  const resolved = '\0' + id;
  return {
    name: 'audio-manifest',
    resolveId(source) {
      return source === id ? resolved : null;
    },
    load(source) {
      if (source !== resolved) return null;
      const dir = path.resolve(import.meta.dirname, 'public/assets/audio');
      const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.mp3')) : [];
      return `export default ${JSON.stringify(files)};`;
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [audioManifest()],
  build: {
    target: 'es2020',
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    chunkSizeWarningLimit: 1200,
  },
  server: { port: 5173 },
});
