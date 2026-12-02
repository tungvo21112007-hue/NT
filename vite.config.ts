import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { crx } from '@crxjs/vite-plugin';
import manifest from './src/manifest.json';

export default defineConfig({
  plugins: [
    react(),
    crx({
      manifest: {
        ...manifest,
        permissions: manifest.permissions as ('sidePanel' | 'activeTab' | 'scripting' | 'storage')[],
        background: { ...manifest.background, type: 'module' },
      },
    }),
  ],
  build: {
    rollupOptions: {
      input: { sidepanel: 'src/sidepanel/index.html' },
    },
  },
});
