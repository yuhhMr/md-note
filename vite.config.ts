import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** 开发环境由 Vite 中间件承载墨笺 Node API。 */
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

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const platformUrl = env.XW_PLATFORM_URL || 'http://localhost:8080';

  return {
    plugins: [react(), apiPlugin()],
    server: {
      host: env.HOST || '127.0.0.1',
      port: Number(env.PORT || 3100),
      proxy: {
        '/xw-api': {
          target: platformUrl,
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/xw-api/, '')
        }
      }
    },
    build: {
      outDir: 'dist',
      chunkSizeWarningLimit: 1500
    }
  };
});
