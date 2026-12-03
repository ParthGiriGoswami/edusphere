import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import dotenv from 'dotenv';
import express from 'express';
import type { AuthenticatedRequest } from './server/auth.ts';
import { config } from './server/config.ts';
import { getDb } from './server/db.ts';
import { createApiRouter } from './server/routes.ts';
import { seedDatabase } from './server/seed.ts';

dotenv.config();

export function createApp(customDb?: DatabaseSync) {
  const db = customDb ?? getDb();
  seedDatabase(db);

  const app = express();
  const metrics = { requestsTotal: 0, errorsTotal: 0 };

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '4mb' }));

  // Correlation Request ID, Security Headers & Structured Logging
  app.use((req, res, next) => {
    const authReq = req as AuthenticatedRequest;
    const reqId =
      (typeof req.headers['x-request-id'] === 'string' && req.headers['x-request-id']) ||
      crypto.randomUUID();
    authReq.requestId = reqId;
    res.setHeader('X-Request-Id', reqId);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

    metrics.requestsTotal += 1;
    const start = Date.now();
    res.on('finish', () => {
      if (res.statusCode >= 500) {
        metrics.errorsTotal += 1;
      }
      if (req.path.startsWith('/api') && config.nodeEnv !== 'test') {
        const durationMs = Date.now() - start;
        console.log(
          JSON.stringify({
            level: res.statusCode >= 500 ? 'error' : 'info',
            requestId: reqId,
            method: req.method,
            path: req.path,
            status: res.statusCode,
            durationMs,
          })
        );
      }
    });
    next();
  });

  app.use('/api', createApiRouter(db, metrics));

  // Global safe error handler (never leaks stack traces to clients)
  app.use((err: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const authReq = req as AuthenticatedRequest;
    console.error(JSON.stringify({ level: 'error', requestId: authReq.requestId, err: String(err) }));
    res.status(500).json({
      ok: false,
      data: null,
      error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred. Reference your request ID.' },
      requestId: authReq.requestId,
    });
  });

  return { app, db };
}

async function startServer() {
  const { app, db } = createApp();

  if (config.nodeEnv === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found. Run npm run build.');
      }
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = app.listen(config.port, '0.0.0.0', () => {
    console.log(
      JSON.stringify({
        level: 'info',
        message: `EduSphere server listening on http://0.0.0.0:${config.port}`,
        env: config.nodeEnv,
      })
    );
  });

  const shutdown = (signal: string) => {
    console.log(JSON.stringify({ level: 'info', message: `Received ${signal}, shutting down gracefully...` }));
    server.close(() => {
      try {
        db.close();
      } catch {
        // Ignore close error
      }
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 8000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMain) {
  startServer().catch((err) => {
    console.error('Failed to start EduSphere server:', err);
    process.exit(1);
  });
}
