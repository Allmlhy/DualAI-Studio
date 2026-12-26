import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    target: 'es2022',
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    cors: false,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:43170',
        changeOrigin: true,
        bypass(req) {
          if (req.headers.host !== '127.0.0.1:5173') return false;
          const origin = req.headers.origin;
          if (origin || req.method !== 'GET') {
            if (origin !== 'http://127.0.0.1:5173') return false;
            req.headers.origin = 'http://127.0.0.1:43170';
          }
        },
      },
    },
  },
});
