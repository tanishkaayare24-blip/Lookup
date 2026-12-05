import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * Handles POST /api/ai cleanly during `vite dev` and `vite preview`
 * so the browser never logs 404/503 console errors when running without an API key.
 */
function localAiDevPlugin(): Plugin {
  const attachMiddleware = (middlewares: {
    use: (path: string, fn: (req: { method?: string }, res: { statusCode: number; setHeader: (k: string, v: string) => void; end: (s: string) => void }, next: () => void) => void) => void;
  }) => {
    middlewares.use('/api/ai', (req, res, next) => {
      if (req.method !== 'POST') {
        next();
        return;
      }
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ fallback: true, code: 'LOCAL_DEMO' }));
    });
  };

  return {
    name: 'lookup-local-ai-endpoint',
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), localAiDevPlugin()],
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
