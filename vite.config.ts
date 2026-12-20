import { defineConfig, type ProxyOptions } from "vite";
import type { ServerResponse } from "http";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";
import { readFileSync, writeFileSync } from "fs";

// Plugin to add cache-busting timestamp to HTML
const cacheBustPlugin = () => {
  return {
    name: 'cache-bust',
    writeBundle() {
      const htmlPath = path.resolve(__dirname, 'dist/index.html');
      try {
        let html = readFileSync(htmlPath, 'utf-8');
        const timestamp = Date.now();
        html = html.replace(
          /(src|href)="([^"]+)"/g,
          (match, attr, url) => {
            if (url.startsWith('/')) {
              const separator = url.includes('?') ? '&' : '?';
              return `${attr}="${url}${separator}v=${timestamp}"`;
            }
            return match;
          }
        );
        html = html.replace(
          '<head>',
          `<head>\n    <meta name="build-timestamp" content="${timestamp}" />`
        );
        writeFileSync(htmlPath, html, 'utf-8');
        console.log(`✅ Cache-busting: Added version ${timestamp} to HTML`);
      } catch (err) {
        console.error('Cache-bust plugin error:', err);
      }
    }
  };
};

const DEV_SERVER_PORT = Number(process.env.VITE_DEV_SERVER_PORT || 8081);
const API_PROXY_TARGET = process.env.VITE_API_PROXY_TARGET || 'http://127.0.0.1:3001';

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
  plugins: [
    react(), 
    mode === "development" && componentTagger(),
    {
      name: 'favicon-handler',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url === '/favicon.ico') {
            res.statusCode = 204;
            res.end();
            return;
          }
          next();
        });
      }
    },
    {
      name: 'no-deps-browser-cache',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url && (req.url.includes('/.vite/deps/') || req.url.includes('/node_modules/'))) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');
          }
          next();
        });
      }
    },
    cacheBustPlugin()
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
    dedupe: ["react", "react-dom", "@tanstack/react-query"],
  },
  build: {
    sourcemap: false,
    chunkSizeWarningLimit: 2000,
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom', 'react-router-dom'],
          charts: ['recharts'],
          icons: ['lucide-react'],
        },
      },
    },
  },
  optimizeDeps: {
    include: [
      'react',
      'react-dom',
      'react-router-dom',
      '@tanstack/react-query',
      'pdfjs-dist',
    ],
    esbuildOptions: {
      supported: {
        'top-level-await': true
      }
    }
  },
}));
