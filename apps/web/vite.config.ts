import path from 'node:path';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  envDir: '../..',
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
      '@jobmatch/shared': path.resolve(import.meta.dirname, '../../packages/shared/src/index.ts'),
    },
  },
  server: { port: 5173, strictPort: true },
  test: { environment: 'jsdom', globals: true, setupFiles: ['./src/setup-tests.ts'] },
});
