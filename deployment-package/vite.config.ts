import { defineConfig, type ProxyOptions } from "vite";
import type { ServerResponse } from "http";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";

/** Express API — use 127.0.0.1 so proxy matches IPv4; "localhost" can mis-resolve on Windows. */
const API_PROXY_TARGET = process.env.VITE_API_PROXY_TARGET || 'http://127.0.0.1:3001';

/** Dev UI port: default 8080 — port 5600 often fails on Windows (EACCES). Override: VITE_DEV_SERVER_PORT=5600 */
const DEV_SERVER_PORT = Number(process.env.VITE_DEV_SERVER_PORT || 8080);

function apiProxyOptions(): ProxyOptions {
  return {
    target: API_PROXY_TARGET,
    changeOrigin: true,
    configure(proxy) {
      proxy.on('error', (err: NodeJS.ErrnoException, _req, res) => {
        const msg =
          err.code === 'ECONNREFUSED' || err.code === 'ETIMEDOUT'
            ? `Cannot reach API at ${API_PROXY_TARGET}. Start the backend (cd server && npm run dev). If the API uses another port, set VITE_API_PROXY_TARGET in .env.local.`
            : `API proxy error (${err.code || 'unknown'}): ${err.message || String(err)}`;
        console.error('[vite proxy]', msg);
        const httpRes = res as ServerResponse;
        if (httpRes?.writeHead && !httpRes.headersSent) {
          httpRes.writeHead(502, { 'Content-Type': 'application/json' });
          httpRes.end(JSON.stringify({ error: msg }));
        }
      });
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    port: DEV_SERVER_PORT,
    host: process.env.VITE_DEV_SERVER_HOST || '127.0.0.1',
    strictPort: false,
    proxy: {
      '/api': apiProxyOptions(),
    },
  },
  preview: {
    port: 4173,
    host: '0.0.0.0',
    strictPort: false,
    proxy: {
      '/api': apiProxyOptions(),
    },
  },
  plugins: [react(), mode === "development" && componentTagger()].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  optimizeDeps: {
    include: ['pdfjs-dist'],
    esbuildOptions: {
      supported: {
        'top-level-await': true
      }
    }
  },
}));
