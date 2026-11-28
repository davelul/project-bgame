import { defineConfig } from 'vitest/config';

// base './' gjør at bygget fungerer både lokalt og under en undermappe på GitHub Pages.
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 6000,
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
