import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: 'web',
  plugins: [react()],
  build: { outDir: '../dist', emptyOutDir: true },
  server: {
    fs: { allow: ['..'] },
    // `npm run dev:web` proxies the API to `wrangler dev` on :8787
    proxy: { '/api': 'http://127.0.0.1:8787' },
  },
});
