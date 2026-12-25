import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const environment = loadEnv(mode, process.cwd(), 'VITE_');
  const apiUrl = new URL(
    environment.VITE_API_URL || 'http://localhost:4000/api',
  );
  const webSocketUrl = new URL(
    environment.VITE_WS_URL || 'ws://localhost:4000/ws',
  );
  if (
    process.env.VERCEL_ENV === 'production' ||
    environment.VITE_REQUIRE_SECURE_ORIGINS === 'true'
  ) {
    if (
      !environment.VITE_API_URL ||
      apiUrl.protocol !== 'https:' ||
      apiUrl.pathname.replace(/\/$/, '') !== '/api' ||
      apiUrl.username ||
      apiUrl.password ||
      apiUrl.search ||
      apiUrl.hash
    ) {
      throw new Error(
        'Set VITE_API_URL to the public HTTPS backend ending in /api',
      );
    }
    if (
      !environment.VITE_WS_URL ||
      webSocketUrl.protocol !== 'wss:' ||
      webSocketUrl.pathname !== '/ws' ||
      webSocketUrl.username ||
      webSocketUrl.password ||
      webSocketUrl.search ||
      webSocketUrl.hash
    ) {
      throw new Error(
        'Set VITE_WS_URL to the public WSS backend ending in /ws',
      );
    }
  }
  return {
    plugins: [react()],
    server: {
      port: 5173,
      proxy: {
        '/api': { target: apiUrl.origin },
        '/ws': { target: webSocketUrl.origin, ws: true },
      },
    },
    test: { environment: 'jsdom', setupFiles: './test/setup.js', css: true },
  };
});
