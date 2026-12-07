import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

function makeProxyEntry(target, extra = {}) {
  const isRemote = target.startsWith('https://');
  return {
    target,
    changeOrigin: true,
    secure: isRemote,
    ...(isRemote ? { headers: { origin: target } } : {}),
    ...extra,
  };
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const apiTarget = env.VITE_PROXY_TARGET || 'http://localhost:5012';

  return {
    plugins: [react()],
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-router-dom',
        'react-toastify',
        'react-icons/lu',
        'react-icons/fi',
        'socket.io-client',
        '@monaco-editor/react',
      ],
    },
    server: {
      host: '0.0.0.0',
      port: 5174,
      proxy: {
        '/auth': makeProxyEntry(apiTarget),
        '/api': makeProxyEntry(apiTarget),
        '/recordings': makeProxyEntry(apiTarget, {
          // "/recordings" is also a React page: only proxy actual media files (e.g. /recordings/x.webm),
          // so refreshing or revisiting the Recordings page never hits the API server.
          bypass: (req) => {
            const pathname = (req.url || '').split('?')[0];
            if (!/\/recordings\/[^/]+\.[a-z0-9]+$/i.test(pathname)) return '/index.html';
            return undefined;
          },
        }),
        '/uploads': makeProxyEntry(apiTarget),
        '/certificates': makeProxyEntry(apiTarget),
        '/proctoring-evidence': makeProxyEntry(apiTarget),
        '/socket.io': makeProxyEntry(apiTarget, { ws: true }),
      }
    },
  build: {
    cssCodeSplit: true,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks: (id) => {
          if (id.includes('node_modules')) {
            if (id.includes('@monaco-editor') || id.includes('monaco-editor')) {
              return 'vendor-monaco';
            }
            if (id.includes('@jitsi')) {
              return 'vendor-jitsi';
            }
            if (id.includes('firebase')) {
              return 'vendor-firebase';
            }
            if (id.includes('socket.io-client')) {
              return 'vendor-socket';
            }
            if (id.includes('react-icons')) {
              return 'vendor-icons';
            }
            if (id.includes('react-router-dom') || id.includes('react-dom') || id.includes('react/')) {
              return 'vendor-react';
            }
          }
        }
      }
    }
    }
  };
});
