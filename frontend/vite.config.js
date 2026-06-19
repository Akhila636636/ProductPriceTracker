import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  root: resolve(__dirname, './'), // Set root context to frontend/
  build: {
    outDir: resolve(__dirname, '../extension/dist'), // Build directly into the extension folder
    emptyOutDir: true,
    rollupOptions: {
      input: {
        popup: resolve(__dirname, './popup.html')
      },
      output: {
        // Output static, non-hashed names so extension/popup.html static links remain valid
        entryFileNames: 'popup.js',
        assetFileNames: '[name].[ext]',
        chunkFileNames: '[name].js'
      }
    }
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/__tests__/setup.js'],
    include: ['src/__tests__/**/*.test.{js,jsx}']
  }
});

