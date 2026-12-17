import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * 开发环境把 server/api 挂成 Vite 中间件。
 * 生产环境由 `npm run start`（server/index.ts）承担同样的 /api 前缀。
 */
function apiPlugin(): Plugin {
  return {
    name: 'md-note-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/api/')) {
          next();
          return;
        }
        const mod = await server.ssrLoadModule('/server/api/index.ts');
        mod.warmup?.();
        await mod.handleApi(req, res);
      });
    }
  };
}

export default defineConfig({
  plugins: [react(), apiPlugin()],
  server: {
    port: 3100
  },
  build: {
    outDir: 'dist',
    chunkSizeWarningLimit: 1500
  }
});
