/* 서울땡 로컬 서버: 정적 파일 + /api/* (실시간 대리 호출).  node mvp/server.js [포트]
   인증키는 mvp/.env.local 에 한 줄씩(SEOUL_SUBWAY_KEY=..., SEOUL_KEY=..., DATA_GO_KR_KEY=...). 이 파일은 저장소에 올리지 않는다. */
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = __dirname, PORT = +process.argv[2] || 8765;
try { for (const ln of fs.readFileSync(path.join(ROOT, ".env.local"), "utf8").split(/\r?\n/)) { const m = ln.match(/^\s*([A-Z_]+)\s*=\s*(.+?)\s*$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2]; } } catch (e) {}
const { handler } = require("./api/_lib.js");
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".webmanifest": "application/manifest+json", ".png": "image/png", ".mp3": "audio/mpeg", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".bin": "application/octet-stream", ".mp4": "video/mp4" };
http.createServer((req, res) => {
  const u = new URL(req.url, "http://x"), m = u.pathname.match(/^\/api\/([a-z]+)$/);
  if (m) return ["arrivals", "positions", "bikes", "buspos", "citydata", "status"].includes(m[1]) ? handler(m[1])(req, res) : (res.writeHead(404), res.end());
  let p = path.normalize(path.join(ROOT, decodeURIComponent(u.pathname)));
  if (!p.startsWith(ROOT) || /[\\/]\.env/.test(p)) { res.writeHead(403); return res.end(); }
  if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, "index.html");
  fs.readFile(p, (e, b) => { if (e) { res.writeHead(404); return res.end("not found"); } res.writeHead(200, { "Content-Type": MIME[path.extname(p)] || "application/octet-stream", "Cache-Control": "no-cache" }); res.end(b); });
}).listen(PORT, "127.0.0.1", () => console.log("서울땡 http://127.0.0.1:" + PORT));
