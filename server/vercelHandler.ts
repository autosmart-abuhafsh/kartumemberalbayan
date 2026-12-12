import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApiApp } from './app';
import { ensureDbReady } from './db';

export const config = {
  api: {
    bodyParser: false,
  },
};

let cachedApp: ReturnType<typeof createApiApp> | null = null;

export default async function handler(
  req: IncomingMessage & { body?: unknown; _body?: boolean },
  res: ServerResponse
) {
  try {
    if (req.url && !req.url.startsWith('/api')) {
      req.url = `/api${req.url.startsWith('/') ? '' : '/'}${req.url}`;
    }

    // Prevent Express body-parser from stalling if an upstream runtime already parsed req.body
    if (req.body !== undefined && req._body === undefined) {
      if (typeof req.body === 'string') {
        try {
          req.body = req.body.trim() ? JSON.parse(req.body) : {};
        } catch {
          req.body = {};
        }
      }
      req._body = true;
    }

    await ensureDbReady();
    if (!cachedApp) {
      cachedApp = createApiApp();
    }
    return cachedApp(req as any, res as any);
  } catch (err: any) {
    console.error('[AL BAYAN Vercel API Error]', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          error: err?.message || 'Terjadi kesalahan internal pada server API.',
        })
      );
    }
  }
}
