import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import type { LanInfo } from '../shared/types';
import { RoomManager } from './RoomManager';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
};

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isDist =
  import.meta.url.includes('/dist/') ||
  import.meta.url.includes('\\dist\\') ||
  (process.argv[1]?.includes('dist') ?? false);

const envPort = process.env.PORT ? Number(process.env.PORT) : NaN;
const PORT = Number.isFinite(envPort) && envPort > 0 ? envPort : isDist ? 3000 : 3001;

function resolveClientDistDir(): string | null {
  const candidates = [
    path.resolve(process.cwd(), 'dist/client'),
    path.resolve(__dirname, '../client'),
    path.resolve(__dirname, '../../dist/client'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'index.html'))) {
      return dir;
    }
  }
  return null;
}

function resolvePublicDir(): string | null {
  const candidates = [
    path.resolve(process.cwd(), 'public'),
    path.resolve(__dirname, '../public'),
    path.resolve(__dirname, '../../public'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(dir)) {
      return dir;
    }
  }
  return null;
}

function tryServeFromDir(rootDir: string, relPath: string, res: http.ServerResponse): boolean {
  if (relPath.includes('\0')) return false;
  try {
    const candidatePath = path.resolve(rootDir, relPath);
    const insideRoot =
      candidatePath === rootDir || candidatePath.startsWith(rootDir + path.sep);
    if (insideRoot && fs.existsSync(candidatePath) && fs.statSync(candidatePath).isFile()) {
      sendFile(res, candidatePath);
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

function resolvePublicUrl(): string | null {
  const envUrl = process.env.PUBLIC_URL?.trim();
  if (envUrl) {
    return envUrl;
  }
  const shareFile = path.resolve(process.cwd(), '.share-url.json');
  try {
    if (fs.existsSync(shareFile)) {
      const raw = fs.readFileSync(shareFile, 'utf8');
      const parsed = JSON.parse(raw) as { url?: unknown };
      if (typeof parsed.url === 'string' && parsed.url.startsWith('https://')) {
        return parsed.url;
      }
    }
  } catch {
    // Ignore unreadable or malformed .share-url.json
  }
  return null;
}

function getLanIps(): string[] {
  const nets = os.networkInterfaces();
  const ips: string[] = [];
  for (const entries of Object.values(nets)) {
    if (!entries) continue;
    for (const iface of entries) {
      if (iface.family === 'IPv4' && !iface.internal) {
        ips.push(iface.address);
      }
    }
  }
  return ips;
}

function sendFile(res: http.ServerResponse, filePath: string): void {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
  const headers: Record<string, string> = { 'Content-Type': contentType };
  if (
    ext === '.html' ||
    /[\\/]models[\\/]/.test(filePath) ||
    /(?:^|[\\/])(sw\.js|manifest\.webmanifest)$/.test(filePath)
  ) {
    headers['Cache-Control'] = 'no-cache, no-store, must-revalidate';
  } else if (/[\\/]assets[\\/]/.test(filePath)) {
    headers['Cache-Control'] = 'public, max-age=31536000, immutable';
  }
  const stream = fs.createReadStream(filePath);
  stream.on('error', () => {
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Internal Error');
    } else if (!res.writableEnded) {
      res.end();
    }
  });
  res.writeHead(200, headers);
  stream.pipe(res);
}

const roomManager = new RoomManager();

const server = http.createServer((req, res) => {
  let url: URL;
  try {
    url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
  } catch {
    res.writeHead(400);
    res.end('Bad Request');
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/lan-info') {
    const info: LanInfo = {
      ips: getLanIps(),
      port: PORT,
      publicUrl: resolvePublicUrl(),
    };
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(JSON.stringify(info));
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/rooms') {
    const rooms = roomManager.getPublicRooms();
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(JSON.stringify({ rooms }));
    return;
  }

  const clientDistDir = resolveClientDistDir();
  if (req.method === 'GET' && !url.pathname.startsWith('/api/')) {
    let decodedPath = '/';
    try {
      decodedPath = decodeURIComponent(url.pathname);
    } catch {
      res.writeHead(400);
      res.end('Bad Request');
      return;
    }

    const relPath = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');

    if (clientDistDir && tryServeFromDir(clientDistDir, relPath, res)) {
      return;
    }

    // Fallback to public/models/* if dist/client/models does not have the requested model asset
    if (decodedPath.startsWith('/models/')) {
      const publicDir = resolvePublicDir();
      if (publicDir && tryServeFromDir(publicDir, relPath, res)) {
        return;
      }
      res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Model Not Found' }));
      return;
    }

    // SPA fallback to index.html
    if (clientDistDir) {
      const indexPath = path.join(clientDistDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        sendFile(res, indexPath);
        return;
      }
    }
  }

  res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify({ error: 'Not Found' }));
});

const wss = new WebSocketServer({ server, path: '/ws', perMessageDeflate: false });
wss.on('connection', (ws, req) => {
  req?.socket?.setNoDelay?.(true);
  roomManager.handleConnection(ws);
});

server.listen(PORT, '0.0.0.0', () => {
  const ips = getLanIps();
  console.log(`[Fluffy Brawl] Server listening on http://0.0.0.0:${PORT} (ws path /ws)`);
  if (ips.length > 0) {
    console.log(`[Fluffy Brawl] LAN addresses: ${ips.map((ip) => `http://${ip}:${PORT}`).join(', ')}`);
  }
});

function shutdown(): void {
  roomManager.dispose();
  wss.close();
  server.close(() => {
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
