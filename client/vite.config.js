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
