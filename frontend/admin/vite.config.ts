import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';
import { releaseStamp } from '../release';

export default defineConfig({
  envDir: fileURLToPath(new URL('../../', import.meta.url)),
  plugins: [react(), tailwindcss(), releaseStamp('admin')],
  resolve: {
    alias: {
      '@shared': fileURLToPath(new URL('../dashboard/src', import.meta.url)),
    },
  },
  define: {
    'import.meta.env.VITE_AUTH_STORAGE_KEY': JSON.stringify('sb-sproutsync-admin-auth'),
  },
  build: {
    rollupOptions: {
      output: {
        onlyExplicitManualChunks: true,
        manualChunks(id) {
          if (!id.includes('/node_modules/')) return;
          if (id.includes('/@supabase/')) return 'supabase';
          if (/\/(framer-motion|motion|motion-dom|motion-utils)\//.test(id)) return 'motion';
          if (id.includes('/lucide-react/')) return 'icons';
          if (id.includes('/recharts/')) return 'charts';
        },
      },
    },
  },
  server: {
    port: 5174,
    strictPort: true,
    fs: {
      allow: [fileURLToPath(new URL('..', import.meta.url))],
    },
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
        configure: (proxy) => {
          proxy.on('error', (_err, _req, res) => {
            if ('writeHead' in res && !res.headersSent && !res.writableEnded) {
              res.writeHead(503, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ detail: 'Backend API unreachable. Start the API on port 8000.' }));
            }
          });
        },
      },
    },
  },
});
