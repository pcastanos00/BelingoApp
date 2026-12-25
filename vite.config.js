import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { existsSync, readdirSync } from 'node:fs';

/** Lists the sound files present in public/sounds so the app never requests missing ones. */
function soundManifest() {
  const id = 'virtual:sounds';
  const dir = resolve(import.meta.dirname, 'public/sounds');
  return {
    name: 'sound-manifest',
    resolveId: (source) => (source === id ? `\0${id}` : null),
    load(source) {
      if (source !== `\0${id}`) return null;
      const files = existsSync(dir) ? readdirSync(dir).filter((f) => /\.(mp3|ogg|wav|m4a)$/i.test(f)) : [];
      return `export default ${JSON.stringify(files)};`;
    },
  };
}

export default defineConfig({
  base: '/',
  plugins: [soundManifest()],
  build: {
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      input: {
        host: resolve(import.meta.dirname, 'index.html'),
        play: resolve(import.meta.dirname, 'play.html'),
      },
      output: {
        manualChunks: (id) => (id.includes('node_modules/three') ? 'three' : undefined),
      },
    },
  },
});
