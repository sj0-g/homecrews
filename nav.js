/* 서울땡 시연 웹: 실제 도로 경로(OSRM)·날씨(Open-Meteo)·서울시 실시간(열차 위치·도착·따릉이·심야버스)·경로 그리기·길 안내·출발 기한 카드 */
(function () {
  "use strict";
  const T = window.TT, { S, D, LY, E, F, $, $$, esc, won, man, dur, toast } = T, km = E.km;
  const OSRM = "https://routing.openstreetmap.de/routed-";
  const live = { osrm: null, wx: null, rt: null, st: null, rtN: 0, rtSample: false, bikeN: 0, bikeSample: false, busN: 0, busKey: null };
  const rk = (a, b) => a.lat.toFixed(4) + "," + a.lon.toFixed(4) + ">" + b.lat.toFixed(4) + "," + b.lon.toFixed(4);
  const reqs = {}, geomCache = Object.assign({}, window.GEOM_SEED || {});   // 예시 모임의 구간 선은 미리 받아 둔 값으로 바로 그린다
  T.geomCache = geomCache;
  const api = (p) => fetch("api/" + p).then((r) => { if (!r.ok) throw 0; return r.json(); });
  function route(profile, a, b) {
    const k = profile + rk(a, b);
    if (reqs[k]) return reqs[k];
    // 첫 서버가 5초 안에 답하지 않으면(자동차 경로는) 다른 공개 서버에 한 번 더 묻는다
    const path = `/route/v1/driving/${a.lon},${a.lat};${b.lon},${b.lat}?overview=simplified&geometries=geojson`;
    const ask = (base) => { const ctl = new AbortController(), t2 = setTimeout(() => ctl.abort(), 5000); return fetch(base + path, { signal: ctl.signal }).then((r) => r.json()).then((j) => { clearTimeout(t2); if (!(j.routes && j.routes[0])) throw 0; return j; }, (e) => { clearTimeout(t2); throw e; }); };
    const tm = 0;
    return (reqs[k] = ask(OSRM + profile).catch((e) => { if (profile !== "car") throw e; return ask("https://router.project-osrm.org"); })
      .then((j) => {
        const r0 = j.routes && j.routes[0]; if (!r0) throw 0;
        const k2 = r0.distance / 1000; live.osrm = true;
        return { km: k2, min: Math.max(r0.duration / 60, (k2 / 42) * 60), geom: r0.geometry.coordinates.map((c) => [c[1], c[0]]) };
      }).catch((e) => { clearTimeout(tm); if (live.osrm === null) live.osrm = false; throw e; }));
  }

  /* ---------- 택시 거리·요금을 실제 도로 경로로 ---------- */
  T.refineRoads = function () {
    const eng = T.eng, o = T.origin();
    const tasks = S.members.map((m) => { const h = eng.st[m.home]; if (!h || !eng.road(o, h).est) return null; return route("car", o, h).then((v) => eng.setRoad(o, h, v)).catch(() => {}); }).filter(Boolean);
    if (!tasks.length) return;
    Promise.all(tasks).then(() => { T.clearCalc(); S.routeKey = null; if (!S.nav) T.renderPanel(true); T.liveStatus(); });
  };
  T.refineWalk = function () {
    if (!S.pin) return;
    const eng = T.eng, st = eng.st[S.place], pin = S.pin;
    route("foot", pin, st).then((v) => { if (S.pin !== pin) return; const w = Math.max(2, Math.min(25, Math.round((v.km * 1000) / 70))); if (w !== S.walk) { S.walk = w; T.clearCalc(); T.refreshAll(); toast(`${S.place}역까지 걸어서 ${Math.round(v.km * 1000)}m, ${w}분`, "실제 보행 경로로 걷는 시간을 고쳤어요", true); } }).catch(() => {});
  };

  /* ---------- 날씨 ---------- */
  const WX = { 0: "맑음", 1: "대체로 맑음", 2: "구름 조금", 3: "흐림", 45: "안개", 48: "안개", 51: "이슬비", 53: "이슬비", 55: "이슬비", 61: "비", 63: "비", 65: "강한 비", 66: "어는 비", 67: "어는 비", 71: "눈", 73: "눈", 75: "많은 눈", 77: "싸락눈", 80: "소나기", 81: "소나기", 82: "강한 소나기", 85: "눈", 86: "많은 눈", 95: "뇌우", 96: "뇌우", 99: "뇌우" };
  function weather() {
    fetch("https://api.open-meteo.com/v1/forecast?latitude=37.5665&longitude=126.978&current=temperature_2m,precipitation,weather_code,wind_speed_10m&timezone=Asia%2FSeoul").then((r) => r.json()).then((j) => {
      const c = j.current, code = c.weather_code, wet = code >= 51, cold = c.temperature_2m <= -5;
      S.weather = { temp: c.temperature_2m, text: WX[code] || "", wet, cold, at: c.time };
      live.wx = true;
      const el = $("#hmeta"); if (el) el.textContent = `${Math.round(c.temperature_2m)}°C ${S.weather.text}`;
      T.liveStatus();
    }).catch(() => { live.wx = false; T.liveStatus(); });
  }

  /* ---------- 연결 상태(자료 탭) ---------- */
  T.liveStatus = function () {
    const set = (id, t) => { const el = $(id); if (el) el.textContent = t; };
    const st = live.st;
    set("#st_osrm", live.osrm === null ? "확인 중" : live.osrm ? "OSRM 연결됨. 택시 거리·요금과 걷는 길에 실제 도로를 써요" : "연결 안 됨. 직선 거리의 1.3배로 추정해요");
    set("#st_wx", live.wx === null ? "확인 중" : live.wx ? `Open-Meteo 연결됨${S.weather ? ". 지금 서울 " + S.weather.temp + "°C " + S.weather.text : ""}` : "연결 안 됨");
    set("#st_rt", !st ? "서버 연결 전이라 시간표로 움직여요" : st.subway ? `인증키 연결됨${live.rtN ? ". 지금 열차 " + live.rtN + "편" : ""}` : "공개 샘플 키로 연결됨(호선마다 5편). 인증키를 넣으면 전체가 보여요");
    set("#st_se", !st ? "서버 연결 전" : st.seoul ? `인증키 연결됨${live.bikeN ? ". 대여소 " + live.bikeN.toLocaleString() + "곳 거치 대수" : ""}` : "공개 샘플 키로 연결됨(5건). 인증키를 넣으면 전체가 보여요");
    set("#st_bus", !st ? "서버 연결 전" : st.bus ? `인증키 연결됨${live.busN ? ". 지금 심야버스 " + live.busN + "대" : ""}` : "인증키 연결 전이라 노선과 정류장 순서로 계산해요");
  };
  function rtNote() {
    const el = $("#rtnote") || {}; const a = [];
    if (S.layers.rt) a.push(live.rt === false ? "실시간 열차 위치를 받지 못했어요" : live.rtN ? `실시간 열차 ${live.rtN}편${live.rtSample ? "(샘플 키, 호선마다 5편)" : ""}` : "실시간 열차 위치를 불러오는 중이에요");
    if (S.layers.bikes && live.bikeN) a.push(`따릉이 실시간 ${live.bikeN.toLocaleString()}곳${live.bikeSample ? "(샘플 키)" : ""}`);
    if (S.layers.nbus) a.push(live.busN ? `지금 심야버스 ${live.busN}대(실시간)` : "심야버스 위치는 배차 25분으로 가정한 추정이에요");
    S.rtNote = a.filter(Boolean).join("<br>"); el.innerHTML = S.rtNote;
  }

  /* ---------- 서울시 실시간: 열차 위치 ---------- */
  let rtTimer = null, busTimer = null, bikeAt = 0;
  const stOf = (n) => { const st = T.eng.st; n = String(n || ""); return st[n] || st[n.replace(/\(.*\)/, "")] || st[n.replace(/역$/, "")] || st[n + "역"] || null; };
  const STT = { 0: "들어오는 중", 1: "도착", 2: "출발", 3: "앞 역 출발" };
  function pullRt() {
    api("positions?line=all").then((j) => {
      if (!S.layers.rt) return;
      live.rt = true; live.rtSample = !!j.sample; const out = [];
      for (const p of j.list || []) {
        const s = stOf(p.st); if (!s) continue;
        out.push({ lat: s.lat, lon: s.lon, k: "t", color: E.LINE_COLOR[p.line] || "#3182F6", last: p.last, tip: `${p.line}호선 ${p.to}행${p.exp ? " 급행" : ""}${p.last ? " 막차" : ""} · ${p.st} ${STT[p.s] || ""}(실시간)` });
      }
      S.rtTrains = out; S.rtV = (S.rtV || 0) + 1; live.rtN = out.length; rtNote(); T.liveStatus();
    }).catch(() => { live.rt = false; rtNote(); });
  }
  T.realtime = function (on) { clearInterval(rtTimer); rtTimer = null; if (on) { pullRt(); rtTimer = setInterval(pullRt, 20000); } else { S.rtTrains = []; S.rtV = (S.rtV || 0) + 1; } rtNote(); };
  T.rtNote = rtNote;

  /* ---------- 서울시 실시간: 심야버스 위치 ---------- */
  function pullBus() {
    const refs = Array.from(new Set(T.eng.bus.map((b) => b.ref))).join(",");
    api("buspos?ref=" + encodeURIComponent(refs)).then((j) => {
      if (!S.layers.nbus) return;
      live.busKey = !j.nokey; LY.busrt.clearLayers(); live.busN = (j.list || []).length; S.busLive = live.busN > 0;
      for (const b of j.list || []) L.marker([b.lat, b.lon], { icon: L.divIcon({ className: "", html: `<div class="wp" style="background:#5B6CFF;color:#fff">${esc(b.ref)}</div>`, iconSize: [0, 0] }), zIndexOffset: 350 }).bindTooltip(`${b.ref} ${b.no || ""}${b.last ? " 막차" : ""}`).addTo(LY.busrt);
      rtNote(); T.liveStatus();
    }).catch(() => { live.busKey = false; rtNote(); });
  }
  T.busRealtime = function (on) { clearInterval(busTimer); busTimer = null; if (on) { pullBus(); busTimer = setInterval(pullBus, 20000); } rtNote(); };

  /* ---------- 서울시 실시간: 따릉이 거치 대수 ---------- */
  T.bikeRealtime = function () {
    if (Date.now() - bikeAt < 60000) return Promise.resolve(); bikeAt = Date.now();
    return api("bikes").then((j) => { D.rtBikes = j.list || []; live.bikeN = D.rtBikes.length; live.bikeSample = !!j.sample; T.drawBikes(); rtNote(); T.liveStatus(); }).catch(() => {});
  };
  T.bikeNear = function (pt) {
    if (!D.rtBikes || D.rtBikes.length < 100 || !pt) return null;
    let best = null, bd = 0.4;
    for (const b of D.rtBikes) { const d = km(pt, { lat: b[0], lon: b[1] }); if (d < bd && b[3] > 0) { bd = d; best = b; } }
    return best;
  };

  /* ---------- 서울시 실시간: 역 도착 정보 ---------- */
  T.stationLive = function (n) {
    api("arrivals?station=" + encodeURIComponent(n)).then((j) => {
      const el = $("#rtBox"); if (!el || !j.list || !j.list.length) return;
      el.innerHTML = `<div class="sec">지금 들어오는 열차<small>서울시 실시간 도착 정보</small></div><div class="brd">${j.list.slice(0, 6).map((a) => `<div class="r">${T.lineBadge(a.line)}<b>${esc(a.msg || "")}</b><span>${esc(a.to || "")}행 · ${esc(a.dir || "")}</span><span>${a.last ? '<span class="tag r">막차</span>' : ""}</span></div>`).join("")}</div>`;
    }).catch(() => {});
  };
  T.onReady = function () {
    weather();
    api("status").then((s) => { live.st = s; T.liveStatus(); if (s.seoul) T.bikeRealtime(); }).catch(() => { live.st = null; T.liveStatus(); });
  };

  /* ---------- 경로 그리기 ---------- */
  const ROAD = { taxi: 1, firefly: 1, auto: 1 };
  const prof = (l) => (ROAD[l.mode] ? "car" : l.mode === "bike" ? "bike" : "foot");
  const gk = (l) => prof(l) + rk(l.from, l.to);
  const needGeom = (l) => l.mode !== "subway" && l.mode !== "nbus" && !(l.geom && l.geom.length > 1) && !(gk(l) in geomCache) && km(l.from, l.to) > 0.12;
  function legPts(l) {
    const st = T.eng.st;
    if (l.mode === "subway") return l.path.map((n) => [st[n].lat, st[n].lon]);
    if (l.geom && l.geom.length > 1) return l.geom;
    const g = geomCache[gk(l)]; if (!g || g.length < 2) return [[l.from.lat, l.from.lon], [l.to.lat, l.to.lon]];
    // 길찾기 결과는 가까운 도로에서 시작하고 끝나므로, 출발·도착 좌표를 양 끝에 붙여 앞뒤 구간과 잇는다
    return [[l.from.lat, l.from.lon]].concat(g, [[l.to.lat, l.to.lon]]);
  }
  const COLD = { taxi: "#FFD84D", nbus: "#8C98FF", firefly: "#FFB057", auto: "#3FD0D0", bike: "#4BE3A0", walk: "#FFFFFF" };
  const COLL = { taxi: "#E0A300", nbus: "#5B6CFF", firefly: "#F08C00", auto: "#00A3A3", bike: "#03B26C", walk: "#4E5968" };
  const COL = new Proxy({}, { get: (_, k) => (T.DK() ? COLD : COLL)[k] });
  function style(l) {
    if (l.mode === "subway") return { color: l.color, weight: 6, opacity: 1 };
    if (l.mode === "walk") return { color: COL.walk, weight: 4, opacity: 0.95, dashArray: "2 9", lineCap: "round" };
    if (l.mode === "bike") return { color: COL.bike, weight: 4, opacity: 0.95, dashArray: "8 8" };
    return { color: COL[l.mode] || COL.walk, weight: 5.5, opacity: 1 };
  }
  const label = (pt, text) => L.marker(pt, { icon: L.divIcon({ className: "", html: `<div class="wp">${esc(text)}</div>`, iconSize: [0, 0] }), interactive: false, zIndexOffset: 400 });
  let curRoute = null;
  T.legPts = legPts;
  function fetchGeoms(legs) {
    const need = legs.filter(needGeom);
    return Promise.all(need.map((l) => { const k = gk(l); geomCache[k] = null; return route(prof(l), l.from, l.to).then((v) => { geomCache[k] = v.geom; }).catch(() => {}); })).then(() => need.length);
  }
  T.drawRoute = function (r, fit) {
    if (!r || !T.map) return;
    curRoute = r; LY.route.clearLayers();
    const all = [];
    r.legs.forEach((l, i) => {
      const pts = legPts(l); if (pts.length < 2) return;
      pts.forEach((p) => all.push(p));
      L.polyline(pts, { color: T.DK() ? "#05070F" : "#fff", weight: 11, opacity: T.DK() ? 0.8 : 0.95, pane: "route", interactive: false }).addTo(LY.route);
      L.polyline(pts, Object.assign({ pane: "route", interactive: false }, style(l))).addTo(LY.route);
      const nx = r.legs[i + 1];
      if (nx) { const nm = l.mode === "subway" ? l.to + (nx.mode === "subway" ? " 갈아타기" : "역") : l.toName || (nx.fromName ? nx.fromName : ""); if (nm) label(pts[pts.length - 1], String(nm).replace(/역?\s*(\d+)번\s*출구.*$/, "역 $1번 출구")).addTo(LY.route); }
    });
    if (fit && all.length) T.fitTo(all, 14.5);
    fetchGeoms(r.legs).then((n) => { if (n && curRoute === r && !S.nav) T.drawRoute(r, false); });
  };
  // 여러 사람의 경로를 한 겹에 그린다(모임 보기)
  T.drawLegs = function (layer, legs, w) {
    for (const l of legs) {
      const pts = legPts(l); if (pts.length < 2) continue;
      L.polyline(pts, { color: T.DK() ? "#05070F" : "#fff", weight: w + 5, opacity: T.DK() ? 0.75 : 0.95, pane: "route", interactive: false }).addTo(layer);
      L.polyline(pts, Object.assign({ pane: "route", interactive: false }, style(l), { weight: l.mode === "walk" ? 3.5 : w })).addTo(layer);
    }
    return fetchGeoms(legs);
  };
  T.drawShare = function (s) {
    if (S.shareKey === s.first + s.second + S.place) return; S.shareKey = s.first + s.second + S.place;
    const eng = T.eng, o = T.origin(), A = eng.st[s.first], B = eng.st[s.second];
    T.drawRoute({ legs: [{ mode: "taxi", from: o, to: A, toName: s.first }, { mode: "taxi", from: A, to: B }] }, true);
  };

  /* ---------- 길 안내 ---------- */
  const MODE = { walk: "걷기", subway: "지하철", nbus: "버스", firefly: "버스", auto: "버스", taxi: "택시", bike: "따릉이", wait: "대기" };
  const ZOOM = { walk: 15.5, subway: 13, nbus: 13.5, firefly: 13.5, auto: 13.5, taxi: 13.5, bike: 15, wait: 15 };
  const RIDE = { subway: 1, nbus: 1, firefly: 1, auto: 1 };
  function cumLen(pts) { const c = [0]; for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + km({ lat: pts[i - 1][0], lon: pts[i - 1][1] }, { lat: pts[i][0], lon: pts[i][1] })); return c; }
  function posAt(seg, f) {
    const c = seg.cum, tot = c[c.length - 1]; if (tot <= 0 || f <= 0) return seg.pts[0]; if (f >= 1) return seg.pts[seg.pts.length - 1];
    const d = tot * f; let i = 1; while (i < c.length - 1 && c[i] < d) i++;
    const a = seg.pts[i - 1], b = seg.pts[i], g = (d - c[i - 1]) / Math.max(1e-9, c[i] - c[i - 1]);
    return [a[0] + (b[0] - a[0]) * g, a[1] + (b[1] - a[1]) * g];
  }
  function buildSegs(r, m) {
    const segs = []; let cur = r.dep;
    const add = (o) => { o.cum = cumLen(o.pts); o.km = o.cum[o.cum.length - 1]; segs.push(o); };
    r.legs.forEach((l, i) => {
      const pts = legPts(l), nx = r.legs[i + 1], last = !nx;
      if (l.dep !== undefined) {
        const bus = l.ref || "반딧불이01";
        if (l.dep - cur > 0.5) add({ mode: "wait", t0: cur, t1: l.dep, pts: [pts[0], pts[0]], title: l.mode === "subway" ? `${l.from}역 ${l.line}호선 승강장에서 기다려요` : `${l.fromName || ""} 정류장에서 ${bus} 버스를 기다려요`, sub: `${F(l.dep)} ${l.mode === "subway" ? "열차" : "버스"}를 타요` });
        const t0 = Math.max(cur, l.dep);
        if (l.mode === "subway") add({ mode: "subway", color: l.color, t0, t1: l.arr, pts, title: `${l.line}호선을 타고 ${l.to}에서 ${nx && nx.mode === "subway" ? nx.line + "호선으로 갈아타요" : "내려요"}`, sub: `${l.stops}개 역 · ${F(l.arr)} 도착` });
        else add({ mode: l.mode, t0, t1: l.arr, pts, title: `${bus} 버스를 타고 ${l.toName}에서 내려요`, sub: `${l.stops ? "정류장 " + l.stops + "곳 · " : ""}${F(l.arr)}쯤 도착` });
        cur = l.arr;
      } else {
        const wait = l.mode === "taxi" ? l.wait || 5 : l.mode === "bike" ? 2 : 0;
        if (wait) add({ mode: "wait", t0: cur, t1: cur + wait, pts: [pts[0], pts[0]], title: l.mode === "taxi" ? "택시를 부르고 기다려요" : "가까운 따릉이 대여소에서 자전거를 빌려요", sub: l.mode === "taxi" ? `부르고 약 ${wait}분` : "1시간권 1,000원" });
        const mn = Math.max(1, l.min - (l.mode === "bike" ? 2 : 0)), to = last ? m.home + " 집" : l.toName || "다음 지점";
        add({ mode: l.mode, t0: cur + wait, t1: cur + wait + mn, pts, title: l.mode === "taxi" ? `택시로 ${to}까지 가요` : l.mode === "bike" ? `따릉이로 ${to}까지 가요` : `${to}까지 걸어가요`, sub: `${MODE[l.mode]} 약 ${dur(mn)}` });
        cur += wait + mn;
      }
    });
    segs.forEach((s) => { if (s.mode !== "wait" && s.km) s.sub += ` · ${s.km >= 1 ? s.km.toFixed(1) + "km" : Math.round(s.km * 1000) + "m"}`; });
    return segs;
  }
  let meMk = null, lastPan = 0, lastBar = "";
  function centerOn(pt, zoom, anim) {
    const map = T.map, p = T.pad(), z = zoom || map.getZoom();
    const dx = (p.paddingTopLeft[0] - p.paddingBottomRight[0]) / 2, dy = (p.paddingTopLeft[1] - p.paddingBottomRight[1]) / 2;
    const c = map.unproject(map.project(L.latLng(pt), z).subtract([dx, dy]), z);
    map.setView(c, z, { animate: !!anim, duration: 0.5 });
  }
  function speak(t) { const n = S.nav; if (!n || !n.voice || !window.speechSynthesis) return; try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = "ko-KR"; u.rate = 1.05; speechSynthesis.speak(u); } catch (e) {} }
  const chrome = (hide) => ["#seoul", "#timeline", "#vseg"].forEach((s) => { const el = $(s); if (el) el.hidden = hide; });
  T.startNav = function (r, m, sim) {
    toast(sim ? "가는 길을 미리 볼게요" : "길 안내를 시작할게요", "실제 도로와 걷는 길을 불러오고 있어요", true);
    const go = () => {
      const segs = buildSegs(r, m), end = segs[segs.length - 1].t1, total = end - r.dep;
      S.nav = { r, m, sim, segs, t: r.dep, i: -1, end, keepT: S.t, keepPlay: S.playing, rate: sim ? Math.max(0.6, total / 45) : 1 / 60, pause: false, voice: false, gps: null, taxi: (T.opts(m.home, Math.floor(r.dep)).taxi || {}).fare };
      S.playing = false; $("#play").classList.remove("on");
      T.drawRoute(r, false); LY.pins.eachLayer((l) => l.setOpacity && l.setOpacity(0.35));
      meMk = L.marker(segs[0].pts[0], { icon: L.divIcon({ className: "", html: '<div class="me"></div>', iconSize: [0, 0] }), zIndexOffset: 900, interactive: false }).addTo(LY.route);
      $("#navbar").hidden = false; $("#toast").hidden = true; chrome(true);
      if (!T.isWide()) $("#panel").classList.add("peek");
      if (!sim && navigator.geolocation) S.nav.watch = navigator.geolocation.watchPosition((p) => { if (S.nav) S.nav.gps = { lat: p.coords.latitude, lon: p.coords.longitude }; }, () => {}, { enableHighAccuracy: true, maximumAge: 5000 });
      if (S.ansimi) setTimeout(() => S.nav && toast("안심이 귀가 모니터링을 시작했어요", "도착하면 모임 구성원에게 알려 드려요", true), 900);
      tick(0, true); T.renderPanel();
    };
    let done = false; const once = () => { if (!done) { done = true; go(); } };
    fetchGeoms(r.legs).then(once); setTimeout(once, 2500);
  };
  T.stopNav = function () {
    const n = S.nav; if (!n) return;
    if (n.watch !== undefined && navigator.geolocation) navigator.geolocation.clearWatch(n.watch);
    if (window.speechSynthesis) speechSynthesis.cancel();
    S.t = n.keepT; S.nav = null; meMk = null; lastBar = "";
    $("#navbar").hidden = true; chrome(false); $("#panel").classList.remove("peek");
    S.routeKey = null; T.refreshAll(); T.fitAll();
  };
  function tick(dt, force) {
    const n = S.nav; if (!n) return;
    if (!n.pause && !n.done) n.t = Math.min(n.end, n.t + dt * n.rate);
    S.t = n.t;
    let i = n.segs.findIndex((s) => n.t < s.t1); if (i < 0) i = n.segs.length - 1;
    const seg = n.segs[i], f = (n.t - seg.t0) / Math.max(1e-6, seg.t1 - seg.t0);
    let pos = posAt(seg, f), onGps = false;
    if (n.gps && !n.sim) { const d = km(n.gps, { lat: pos[0], lon: pos[1] }); if (d < 2) { pos = [n.gps.lat, n.gps.lon]; onGps = true; } }
    n.pos = pos; n.onGps = onGps; n.f = f;
    if (meMk) meMk.setLatLng(pos);
    const stepChanged = i !== n.i;
    if (stepChanged) { n.i = i; centerOn(pos, ZOOM[seg.mode], !force); lastPan = performance.now() + 600; speak(seg.title + ". " + seg.sub.split(" · ")[0]); if (navigator.vibrate && !force) navigator.vibrate(60); T.renderPanel(); }
    else if (performance.now() - lastPan > 250 && !n.pause && !n.free) { lastPan = performance.now(); centerOn(pos, null, false); }
    const left = n.end - n.t, bar = seg.title + "|" + Math.ceil(seg.t1 - n.t) + "|" + Math.ceil(left);
    if (bar !== lastBar) {
      lastBar = bar;
      $("#navbar").innerHTML = `<div class="ic" style="${seg.color ? "background:" + seg.color : ""}">${MODE[seg.mode]}</div><div class="tx"><b>${esc(seg.title)}</b><span>${esc(seg.sub)} · 이 구간 ${dur(Math.max(0, seg.t1 - n.t))} 남음</span></div><div class="eta"><b>${F(n.end)}</b><span>${left < 0.5 ? "도착" : dur(left) + " 남음"}</span></div>`;
    }
    if (n.t >= n.end && !n.done) {
      n.done = true; speak("집에 도착했어요");
      if (S.ansimi) toast(`${n.m.name}님이 ${F(n.end)}에 도착했어요`, "안심이 귀가 모니터링을 마치고 모임 구성원에게 알렸어요", true);
      T.renderPanel();
    }
  }
  T.navTick = function (dt) { if (S.nav) tick(dt); };
  T.renderNav = function (soft) {
    const n = S.nav, body = $("#body"), keep = soft ? body.scrollTop : 0;
    $("#tabs").innerHTML = "";
    const seg = n.segs[Math.max(0, n.i)], nxT = n.segs.slice(n.i + 1).find((s) => RIDE[s.mode]);
    let pace = "";
    if (n.done) pace = `<div class="note good">${dur(n.end - n.r.dep)} 걸렸고 <b>${won(n.r.fare)}</b> 들었어요. ${n.taxi && n.taxi > n.r.fare ? "택시만 탔을 때보다 <b>" + won(n.taxi - n.r.fare) + "</b> 아꼈어요." : "가장 빠른 방법으로 왔어요."}</div>`;
    else if (seg.mode === "walk" && nxT) { const slack = nxT.t0 - seg.t1, rem = seg.km * (1 - Math.max(0, n.f)) * 1000, need = rem / Math.max(0.5, nxT.t0 - n.t - 1); pace = `<div class="note${slack < 2 ? " warn" : ""}">${Math.round(rem)}m 남았고 ${F(nxT.t0)}에 타야 해요. ${need > 95 ? "뛰어야 해요" : need > 70 ? "조금 빨리 걸어야 해요" : "보통 걸음이면 " + dur(Math.max(0, slack)) + " 여유 있어요"}</div>`; }
    else if (seg.mode === "wait" && nxT) pace = `<div class="note">${F(nxT.t0)}에 타요. 놓치면 다음 방법으로 다시 계산해 드려요.</div>`;
    if (!n.sim && !n.done) pace += `<div class="note${n.onGps ? " blue" : ""}">${n.onGps ? "지금 위치를 따라가고 있어요" : "지금 위치가 경로에서 멀어서 예정 위치를 보여 드려요"}</div>`;
    body.innerHTML = `<div class="ey">${esc(n.m.name)} · ${esc(S.place)} → ${esc(n.m.home)} · ${n.sim ? "미리 보기" : "길 안내"}</div>
      <div class="h1">${n.done ? "집에 도착했어요" : `<em>${F(n.end)}</em>에 도착해요`}</div>
      ${n.done ? "" : `<p class="lead">${F(n.r.dep)}에 나서서 ${dur(n.end - n.r.dep)}, <b>${won(n.r.fare)}</b>이에요.</p>`}${pace}
      <div class="sec">가는 순서</div>
      ${n.segs.map((s, k) => `<div class="nstep${k === n.i && !n.done ? " on" : k < n.i || n.done ? " done" : ""}"><div class="n" style="${s.color && k === n.i ? "background:" + s.color : ""}">${k + 1}</div><div><b>${F(s.t0)} · ${esc(s.title)}</b><span>${esc(s.sub)}</span></div></div>`).join("")}
      <div class="gap"></div>
      <button class="link" id="nVoice">음성 안내 ${n.voice ? "끄기" : "켜기"}</button>
      <p class="src">지하철은 시간표, 심야버스는 정류장 순서와 평균 속도, 택시·걷기·자전거는 실제 도로 경로로 계산한 예정 위치예요.</p>`;
    body.scrollTop = keep;
    T.cta(n.done ? `<button class="btn p" id="nStop">모임으로 돌아가기</button>` : `<button class="btn" id="nPause" style="flex:0 0 30%">${n.pause ? "계속" : "잠깐 멈춤"}</button>${n.sim ? `<button class="btn" id="nFast" style="flex:0 0 26%">빠르게</button>` : ""}<button class="btn p" id="nStop">안내 끝내기</button>`);
    T.on("#nPause", () => { n.pause = !n.pause; T.renderPanel(true); });
    T.on("#nFast", () => { n.rate *= 2.5; toast("더 빠르게 보여 드려요", "", true); });
    T.on("#nVoice", () => { n.voice = !n.voice; if (n.voice) speak(seg.title); T.renderPanel(true); });
    T.on("#nStop", T.stopNav);
  };

  /* ---------- 출발 기한 카드(이미지) ---------- */
  T.card = function () {
    const g = S.g, W = 1080, H = 1350, cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    const c = cv.getContext("2d"), ff = '"Pretendard Variable", Pretendard, "Malgun Gothic", sans-serif';
    c.fillStyle = "#fff"; c.fillRect(0, 0, W, H);
    // 로고
    c.fillStyle = "#3182F6"; c.beginPath(); c.roundRect(80, 80, 72, 72, 18); c.fill();
    c.strokeStyle = "#fff"; c.lineWidth = 7; c.lineCap = "round"; c.beginPath(); c.arc(116, 116, 17, (-75 * Math.PI) / 180, (-15 * Math.PI) / 180, true); c.stroke();
    c.fillStyle = "#FFD95A"; c.beginPath(); c.arc(127, 102.5, 4.2, 0, 7); c.fill();
    c.fillStyle = "#191F28"; c.font = `800 44px ${ff}`; c.fillText("서울땡", 170, 132);
    c.fillStyle = "#6B7684"; c.font = `600 36px ${ff}`; c.fillText(`${S.place} 모임 · ${T.DOWS[S.dow]} 시각표`, 80, 250);
    const has = g.allMin < E.INF / 2;
    c.fillStyle = "#191F28"; c.font = `800 200px ${ff}`; c.fillText(has ? F(g.allMin) : "걱정 없음", 70, 450);
    c.fillStyle = "#3182F6"; c.font = `700 44px ${ff}`; c.fillText(has ? "이 시각까지 있어도 모두 지하철로 집에 가요" : "모두 걸어서 갈 수 있어요", 80, 528);
    let y = 660;
    g.C.slice().sort((a, b) => a.deadline - b.deadline).slice(0, 6).forEach((q) => {
      c.fillStyle = "#F2F4F6"; c.beginPath(); c.roundRect(72, y - 64, W - 144, 96, 24); c.fill();
      c.fillStyle = T.PAL[q.i % T.PAL.length]; c.beginPath(); c.arc(126, y - 16, 22, 0, 7); c.fill();
      c.fillStyle = "#191F28"; c.font = `700 42px ${ff}`; c.fillText(q.m.name, 168, y - 2);
      const nw = c.measureText(q.m.name).width; c.fillStyle = "#6B7684"; c.font = `500 34px ${ff}`; c.fillText(q.m.home, 168 + nw + 18, y - 3);
      c.textAlign = "right"; c.fillStyle = "#191F28"; c.font = `800 50px ${ff}`; c.fillText(q.walkOnly ? "걸어서" : q.none ? "-" : F(q.deadline), W - 104, y + 2); c.textAlign = "left";
      y += 112;
    });
    c.fillStyle = "#8B95A1"; c.font = `500 28px ${ff}`; c.fillText("집까지 실제로 가는 마지막 열차 기준 · 역까지 걸어서 " + S.walk + "분 포함", 80, H - 96);
    c.fillText("서울 열린데이터광장 역별 첫차·막차 자료(OA-15492)", 80, H - 54);
    const el = $("#modal");
    el.innerHTML = `<div class="mb"><img alt="출발 기한 카드" src="${cv.toDataURL("image/png")}"><div class="acts"><button class="btn p" id="mSave">이미지 저장</button><button class="btn" id="mShare">보내기</button><button class="btn" id="mX">닫기</button></div></div>`;
    el.hidden = false;
    $("#mX").addEventListener("click", () => (el.hidden = true));
    el.onclick = (e) => { if (e.target === el) el.hidden = true; };
    $("#mSave").addEventListener("click", () => { const a = document.createElement("a"); a.download = "서울땡_출발기한.png"; a.href = cv.toDataURL("image/png"); a.click(); });
    $("#mShare").addEventListener("click", () => cv.toBlob((b) => { const f = new File([b], "seoulttaeng.png", { type: "image/png" }); if (navigator.canShare && navigator.canShare({ files: [f] })) navigator.share({ files: [f], title: "서울땡 출발 기한", text: T.shareUrl() }).catch(() => {}); else { navigator.clipboard && navigator.clipboard.writeText(T.shareUrl()); toast("모임 링크를 복사했어요", "이 기기는 이미지 보내기를 지원하지 않아요", true); } }));
  };
})();
