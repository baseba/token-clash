import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';

const MAX_BODY = 256 * 1024;
const MAX_INFLIGHT = 16;
export const UPSTREAM_TIMEOUT_MS = 8_000;

export interface EgressReply {
  status: number;
  body: unknown;
}

export interface EgressRoute {
  path: string;
  upstream: string;
  forward(body: Buffer): Promise<EgressReply>;
}

export interface EgressProxyOptions {
  log?: Pick<Console, 'warn'>;
}

const reply = (res: ServerResponse, status: number, body: unknown): void => {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
};

function readBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('too large'), { status: 413 }));
        req.destroy();
      } else chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

export function createEgressProxy(routes: readonly EgressRoute[], { log = console }: EgressProxyOptions = {}): Server {
  if (!routes.length) throw new Error('El proxy de salida no tiene ninguna ruta: falta JEV_API_KEY o GITHUB_CLIENT_ID con GITHUB_CLIENT_SECRET');
  const byPath = new Map(routes.map((route) => [route.path, route]));
  let inflight = 0;
  return createServer(async (req, res) => {
    const path = new URL(req.url ?? '/', 'http://x').pathname;
    if (req.method === 'GET' && path === '/healthz') return reply(res, 200, { ok: true });
    const route = byPath.get(path);
    if (req.method !== 'POST' || !route) return reply(res, 404, { error: 'not found' });
    if (inflight >= MAX_INFLIGHT) return reply(res, 429, { error: 'busy' });
    inflight++;
    try {
      const answer = await route.forward(await readBody(req));
      reply(res, answer.status, answer.body);
    } catch (error) {
      const err = error as (Error & { status?: number }) | null;
      if (err?.status === 413) return reply(res, 413, { error: 'too large' });
      log.warn(`egress-proxy: ${err?.name === 'TimeoutError' ? 'timeout' : 'sin conexión'} con ${route.upstream}`);
      if (!res.headersSent) reply(res, 502, { error: 'upstream' });
    } finally {
      inflight--;
    }
  });
}
