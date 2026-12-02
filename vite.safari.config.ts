import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const root = process.cwd();

export default defineConfig({
  root,
  plugins: [react()],
  publicDir: 'safari-public',
  build: {
    outDir: 'dist-safari',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        reader: resolve(root, 'reader.html'),
        popup: resolve(root, 'popup.html'),
      },
    },
  },
});
