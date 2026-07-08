import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  server: {
    // Proxy para o backend em dev: zero CORS, caminhos relativos no código.
    proxy: {
      '/products': 'http://localhost:3001',
      '/checkout': 'http://localhost:3001',
      '/orders': 'http://localhost:3001',
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['tests/setup.ts'],
    env: { VITE_POLL_INTERVAL: '25' },
    testTimeout: 10_000,
  },
});
