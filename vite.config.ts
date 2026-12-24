import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  optimizeDeps: {
    exclude: ['pdfjs-dist'],
  },
  worker: {
    format: 'es',
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2500,
    rollupOptions: {
      output: {
        manualChunks: {
          'pdf-vendor': ['pdf-lib', 'pdfjs-dist'],
          'office-vendor': ['mammoth', 'docx', 'xlsx', 'jszip'],
          'editor-vendor': ['@tiptap/react', '@tiptap/starter-kit'],
        },
      },
    },
  },
});
