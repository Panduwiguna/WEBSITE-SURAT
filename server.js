const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const BACKEND_PORT = 8000;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

const SENSITIVE_FILES = new Set([
  '/.env',
  '/.env.example',
  '/surat_database.db',
  '/schema.sql',
  '/backend.py',
  '/database.py',
  '/migrate_sqlite_to_mysql.py',
  '/server.js'
]);

function verifyAdminSession(req) {
  return new Promise((resolve) => {
    const verifyReq = http.request(
      {
        hostname: '127.0.0.1',
        port: BACKEND_PORT,
        path: '/api/admin/verify',
        method: 'GET',
        headers: {
          cookie: req.headers.cookie || '',
          authorization: req.headers.authorization || '',
          host: `127.0.0.1:${BACKEND_PORT}`
        }
      },
      (verifyRes) => {
        verifyRes.resume();
        resolve(verifyRes.statusCode === 200);
      }
    );
    verifyReq.on('error', () => resolve(false));
    verifyReq.end();
  });
}

function serveStaticFile(res, relativePath, extraHeaders = {}) {
  const safePath = path.normalize(relativePath).replace(/^(\.\.[\/\\])+/, '');
  const filePath = path.join(__dirname, safePath);

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 Not Found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';

    res.writeHead(200, { 'Content-Type': contentType, ...extraHeaders });
    const stream = fs.createReadStream(filePath);
    stream.pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url, `http://${req.headers.host}`);
  let pathname = parsedUrl.pathname;

  // 1. PROXY API ENDPOINT KE BACKEND FASTAPI (PORT 8000)
  if (pathname.startsWith('/api/')) {
    const proxyOptions = {
      hostname: '127.0.0.1',
      port: BACKEND_PORT,
      path: req.url,
      method: req.method,
      headers: { ...req.headers, host: `127.0.0.1:${BACKEND_PORT}` }
    };

    const proxyReq = http.request(proxyOptions, (proxyRes) => {
      res.writeHead(proxyRes.statusCode, proxyRes.headers);
      proxyRes.pipe(res, { end: true });
    });

    proxyReq.on('error', (err) => {
      res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({
        status: 'backend_offline',
        message: 'Backend Python (FastAPI) belum berjalan di port 8000.',
        hint: 'Jalankan perintah: .venv/Scripts/python.exe backend.py',
        error: err.message
      }));
    });

    req.pipe(proxyReq, { end: true });
    return;
  }

  // 2. BLOKIR AKSES LANGSUNG KE FILE SENSITIF SERVER & DATABASE
  if (SENSITIVE_FILES.has(pathname.toLowerCase())) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('403 Forbidden');
    return;
  }

  // 3. PROTEKSI RUTE ADMIN (SERVER-SIDE SESSION MIDDLEWARE)
  if (pathname === '/admin.html') {
    res.writeHead(302, { Location: '/admin' });
    res.end();
    return;
  }

  if (pathname === '/admin-login.html') {
    res.writeHead(302, { Location: '/admin/login' });
    res.end();
    return;
  }

  if (pathname === '/admin/login' || pathname === '/admin/login/') {
    const isAdmin = await verifyAdminSession(req);
    if (isAdmin) {
      res.writeHead(302, { Location: '/admin', 'Cache-Control': 'no-store' });
      res.end();
      return;
    }
    serveStaticFile(res, '/admin-login.html', { 'Cache-Control': 'no-store' });
    return;
  }

  if (pathname === '/admin' || pathname === '/admin/') {
    const isAdmin = await verifyAdminSession(req);
    if (!isAdmin) {
      res.writeHead(302, { Location: '/admin/login', 'Cache-Control': 'no-store' });
      res.end();
      return;
    }
    serveStaticFile(res, '/admin.html', { 'Cache-Control': 'no-store' });
    return;
  }

  // 4. STATIC FILE SERVER HALAMAN PUBLIK
  if (pathname === '/') pathname = '/index.html';
  serveStaticFile(res, pathname);
});

server.listen(PORT, () => {
  console.log(`=======================================================`);
  console.log(`DocuValid-AI Web Server berjalan di http://localhost:${PORT}`);
  console.log(`Halaman Uji Publik : http://localhost:${PORT}/`);
  console.log(`Halaman Login Admin: http://localhost:${PORT}/admin/login`);
  console.log(`Dashboard Admin    : http://localhost:${PORT}/admin`);
  console.log(`API Proxy aktif meneruskan /api/* ke http://127.0.0.1:${BACKEND_PORT}`);
  console.log(`=======================================================`);
});
