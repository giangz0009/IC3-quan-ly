import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { createApp, cleanupExpiredBattleRoomsLocal } from './server/app.js';

const PORT = Number(process.env.PORT ?? 3000);

async function startServer() {
  const app = createApp();

  const battleCleanupTimer = setInterval(() => {
    cleanupExpiredBattleRoomsLocal();
  }, 60_000);
  battleCleanupTimer.unref?.();

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`IC3 Master Admin server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
