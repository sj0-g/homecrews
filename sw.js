/* 서울땡 서비스 워커: 화면·계산 자료는 미리 저장해 지하에서도 열리게 하고, 지도 타일·외부 API는 네트워크 우선 */
const V = "ttaeng-v7";
const CORE = ["./", "index.html", "style.css", "engine.js", "app.js", "nav.js", "manifest.webmanifest",
  "data/net.json", "data/gbus.json", "data/nbus.json", "data/geo.json", "data/night.json", "data/photos.json", "data/tt_1.json", "data/tt_2.json", "data/tt_3.json", "data/reach_1.bin", "data/reach_2.bin", "data/reach_3.bin",
  "img/ansimi.png", "img/ansimi_d.png", "img/opendata_d.png", "img/icon.svg", "img/icon-192.png", "img/seoul_logo.svg", "img/opendata.png"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(V).then((c) => Promise.all(CORE.map((u) => c.add(u).catch(() => {})))).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin || u.pathname.includes("/api/")) return;
  // 같은 출처: 네트워크 먼저, 실패하면 저장본(지하·오프라인)
  e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const cp = r.clone(); caches.open(V).then((c) => c.put(e.request, cp)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || (e.request.mode === "navigate" ? caches.match("index.html") : Response.error()))));
});
