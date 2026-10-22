import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const backendTarget = process.env.HIVE_API_PROXY_TARGET || 'http://127.0.0.1:4174';
// Preserve the browser's Host so the backend can validate same-origin login.
// Vite's string shorthand enables changeOrigin and rewrites it to the backend.
const apiProxy = { target: backendTarget, changeOrigin: false };

// Local-only by default: the dev and preview servers bind to loopback and fail
// loudly if the port is taken instead of silently moving to another one.
export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1', port: 5173, strictPort: true,
    proxy: { '/api': { ...apiProxy }, '/healthz': { ...apiProxy } },
  },
  preview: {
    host: '127.0.0.1', port: 4173, strictPort: true,
    proxy: { '/api': { ...apiProxy } },
  },
});
