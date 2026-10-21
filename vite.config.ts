import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Local-only by default: the dev and preview servers bind to loopback and fail
// loudly if the port is taken instead of silently moving to another one.
export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1', port: 5173, strictPort: true,
    proxy: { '/api': process.env.HIVE_API_PROXY_TARGET || 'http://127.0.0.1:4174', '/healthz': process.env.HIVE_API_PROXY_TARGET || 'http://127.0.0.1:4174' },
  },
  preview: {
    host: '127.0.0.1', port: 4173, strictPort: true,
    proxy: { '/api': process.env.HIVE_API_PROXY_TARGET || 'http://127.0.0.1:4174' },
  },
});
