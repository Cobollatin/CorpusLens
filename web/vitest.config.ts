import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@/': new URL('./src/', import.meta.url).pathname,
      '@testing/': new URL('./testing/', import.meta.url).pathname,
    },
  },
  test: {
    environment: 'jsdom',
    environmentOptions: { jsdom: { url: 'https://corpuslens.example/en' } },
    include: ['**/*.test.{ts,tsx}'],
    exclude: ['node_modules', 'out', '.next', '.nx'],
    setupFiles: ['testing/setup.ts'],
    env: { CORPUSLENS_API_BASE_URL: 'https://api.example/api/v1' },
    restoreMocks: true,
    unstubGlobals: true,
  },
});
