import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  // Discover the lazy model runtimes before serving the first page in development.
  optimizeDeps: { include: ['@mediapipe/tasks-vision', 'onnxruntime-web/wasm'] },
  server: {
    watch: {
      ignored: [
        '**/.venv/**', '**/.tools/**', '**/.model-source/**', '**/test-results*/**', '**/playwright-report/**',
      ],
    },
  },
});
