/**
 * Локальный веб-сервер тестового контура (день 5).
 * 1) раздаёт статику проекта (index.html, css/, src/, config.json);
 * 2) реверс-прокси /svc/<id>/… → тестовые сервисы на 127.0.0.1:9101-9103
 *    (браузер обращается к сервисам только по относительным путям того же
 *    origin — прямых запросов на localhost из страницы нет);
 * 3) POST /dev/down?name=<id> / POST /dev/up?name=<id> — имитация сбоя
 *    и восстановления тестового сервиса (только тестовый контур, N2).
 *
 * Запуск: npm start  (PORT=8080 по умолчанию)
 */
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PORT = Number(process.env.PORT || 8080);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.md': 'text/plain; charset=utf-8',
};

/* ---------- тестовые сервисы (один процесс — несколько слушателей) ---------- */
const SERVICES = {
  portal:  { port: 9101, title: 'Портал' },
  api:     { port: 9102, title: 'API' },
  reports: { port: 9103, title: 'Отчёты', mode: 'error500' },
};

const svcServers = {};

function createService(id) {
  const cfg = SERVICES[id];
  const srv = http.createServer((req, res) => {
    if (cfg.mode === 'error500') {
      res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
      res.end(`${cfg.title}: Internal Server Error (тестовый режим)`);
      return;
    }
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
    res.end(`${cfg.title}: OK — ${new Date().toISOString()}`);
  });
  return srv;
}

function listenService(id) {
  const srv = svcServers[id];
  if (srv.listening) return Promise.resolve(); // уже поднят — не ошибка (DEF-009)
  return new Promise((resolve, reject) => {
    const onError = (e) => reject(e);
    srv.once('error', onError);
    try {
      srv.listen(SERVICES[id].port, '127.0.0.1', () => {
        srv.off('error', onError);
        console.log(`[svc] ${id} слушает 127.0.0.1:${SERVICES[id].port}`);
        resolve();
      });
    } catch (e) {
      srv.off('error', onError);
      reject(e);
    }
  });
}

function closeService(id) {
  const srv = svcServers[id];
  return new Promise((resolve) => {
    if (!srv.listening) return resolve();
    srv.close(() => {
      console.log(`[svc] ${id} ОСТАНОВЛЕН (имитация сбоя)`);
      resolve();
    });
  });
}

/* ---------- прокси /svc/<id>/… ---------- */
function proxyService(req, res, id, restPath) {
  const cfg = SERVICES[id];
  if (!cfg) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('неизвестный сервис');
    return;
  }
  const upstream = http.request(
    {
      host: '127.0.0.1',
      port: cfg.port,
      path: restPath || '/',
      method: req.method,
      headers: { ...req.headers, host: `127.0.0.1:${cfg.port}` },
    },
    (up) => {
      res.writeHead(up.statusCode, up.headers);
      up.pipe(res);
    },
  );
  upstream.on('error', (e) => {
    res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' });
    res.end(`Bad Gateway (${e.code}): сервис «${id}» недоступен`);
  });
  req.pipe(upstream);
}

/* ---------- статика ---------- */
async function serveStatic(req, res, urlPath) {
  let rel = decodeURIComponent(urlPath);
  if (rel === '/' || rel === '') rel = '/index.html';
  const abs = path.normalize(path.join(ROOT, rel));
  if (!abs.startsWith(ROOT + path.sep) && abs !== ROOT) {
    res.writeHead(403); res.end('403'); return;
  }
  try {
    const data = await readFile(abs);
    res.writeHead(200, {
      'content-type': MIME[path.extname(abs).toLowerCase()] || 'application/octet-stream',
      'cache-control': 'no-store',
    });
    res.end(data);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('404');
  }
}

/* ---------- главный сервер ---------- */
const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const p = u.pathname;

  // управление тестовым контуром (только для практики)
  if (p.startsWith('/dev/')) {
    const name = u.searchParams.get('name');
    if (p === '/dev/state') {
      const state = {};
      for (const id of Object.keys(SERVICES)) state[id] = svcServers[id].listening ? 'up' : 'down';
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(state));
      return;
    }
    if ((p === '/dev/down' || p === '/dev/up') && req.method === 'POST' && SERVICES[name]) {
      try {
        if (p === '/dev/down') await closeService(name); else await listenService(name);
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ name, listening: svcServers[name].listening }));
      } catch (e) {
        // ошибка управления контуром не должна ронять сервер (DEF-009)
        res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
        res.end(`ошибка управления сервисом: ${e.message}`);
      }
      return;
    }
    res.writeHead(400); res.end('bad /dev request'); return;
  }

  // прокси к тестовым сервисам
  const m = p.match(/^\/svc\/([a-z0-9_-]+)(\/.*)?$/);
  if (m) { proxyService(req, res, m[1], m[2] || '/'); return; }

  // статика проекта
  await serveStatic(req, res, p);
});

for (const id of Object.keys(SERVICES)) {
  svcServers[id] = createService(id);
  await listenService(id);
}

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[web] статика+прокси: http://0.0.0.0:${PORT} (ROOT=${ROOT})`);
});
