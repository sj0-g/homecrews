/* 홈크루즈(구 서울땡) v2: 택시 빈자리 × 가게 빈자리
   - 동승: 같은 성별·같은 방향·겹치는 출발 시간대의 이용객을 묶고, 출발 시각별 1인 요금을 비교한다(서울 택시 요금표·심야 할증)
   - 땡처리: 출발 전까지 남는 시간에 쓸 수 있는 근처 가게의 빈 방·빈 테이블·남은 좌석
   - 사장님: 상권의 동승 대기 수요를 보고 빈자리를 올린다
   이용객·가게·상품은 예시 값, 요금 계산·역 좌표·상권 매출은 실제 자료(서울 열린데이터광장)다. */
(function () {
  "use strict";
  const LOGO = '<svg viewBox="0 0 512 512"><rect width="512" height="512" rx="124" fill="#3182F6"/><g transform="translate(0 -18)"><path d="M150 392 V250 L256 156 L362 250 V300" fill="none" stroke="#fff" stroke-width="46" stroke-linecap="round" stroke-linejoin="round"/><circle cx="362" cy="380" r="30" fill="#FFD43B"/></g></svg>';
  const $ = (q, r) => (r || document).querySelector(q), $$ = (q, r) => Array.from((r || document).querySelectorAll(q));
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const won = (n) => Math.round(n).toLocaleString() + "원";
  const F = (m) => { m = Math.round(m); const h = Math.floor(m / 60) % 24, mm = ((m % 60) + 60) % 60; return String(h).padStart(2, "0") + ":" + String(mm).padStart(2, "0"); };
  const dur = (m) => { m = Math.max(0, Math.round(m)); const h = Math.floor(m / 60), r = m % 60; return h ? (r ? `${h}시간 ${r}분` : `${h}시간`) : `${r}분`; };
  const ic = (n, c) => `<img class="e3${c ? " " + c : ""}" src="img/e/${n}.png" alt="">`;
  const T = (h, m) => (h < 12 ? 1440 : 0) + h * 60 + (m || 0);
  const on = (q, f, r) => { const el = $(q, r); if (el) el.addEventListener("click", f); };

  /* ---------- 예시 이용객(같은 상권에서 귀가 시간대를 등록한 사람들) ---------- */
  // 동승 거점: 상권마다 한 곳(홍대입구만 출구까지 실측, 나머지는 역 주변 좌표)
  const HUBS = [
    { area: "홍대입구", name: "홍대입구역 9번 출구", short: "9번 출구", lat: 37.5574, lon: 126.9254 },
    { area: "강남", name: "강남역 동승 거점", short: "강남역", lat: 37.4979, lon: 127.0276 },
    { area: "건대입구", name: "건대입구역 동승 거점", short: "건대입구역", lat: 37.5404, lon: 127.0702 },
    { area: "이태원", name: "이태원역 동승 거점", short: "이태원역", lat: 37.5345, lon: 126.9943 },
    { area: "종로3가", name: "종로3가역 동승 거점", short: "종로3가역", lat: 37.5704, lon: 126.9921 },
    { area: "신림", name: "신림역 동승 거점", short: "신림역", lat: 37.4842, lon: 126.9297 },
  ];
  let HUB = HUBS[0];
  const hubOf = (n) => HUBS.find((h) => h.area === n && h.area === "홍대입구") || { area: n, name: n + "역 동승 거점", short: n + "역", lat: eng.st[n].lat, lon: eng.st[n].lon };
  const seoulSt = () => Object.keys((D.night && D.night.stations) || {}).filter((n) => eng.st[n]).sort((a, b) => a.localeCompare(b, "ko"));
  const ME = { id: "me", name: "새벽토끼", av: "a_rabbit", age: "20대", sex: "여성", home: "수원", from: T(1, 20), to: T(2, 40), rides: 7, score: 4.8,
    reviews: [["시간 약속을 잘 지켜요", 5], ["먼저 와서 기다려요", 4], ["조용히 가요", 3]] };
  let RIDERS = [
    { id: "r1", name: "퇴근길야옹", av: "a_cat", age: "20대", sex: "여성", home: "잠실새내", from: T(0, 50), to: T(1, 20), rides: 23, score: 4.9, reviews: [["시간 약속을 잘 지켜요", 18], ["조용히 가요", 12], ["내릴 곳을 미리 말해 줘요", 7]] },
    { id: "r2", name: "여우비", av: "a_fox", age: "20대", sex: "여성", home: "강남", from: T(0, 30), to: T(1, 10), rides: 9, score: 4.7, reviews: [["먼저 와서 기다려요", 6], ["친절해요", 5], ["시간 약속을 잘 지켜요", 4]] },
    { id: "r3", name: "호랑이한잔", av: "a_tiger", age: "30대", sex: "여성", home: "삼성", from: T(1, 50), to: T(2, 40), rides: 41, score: 5.0, reviews: [["시간 약속을 잘 지켜요", 33], ["먼저 와서 기다려요", 21], ["조용히 가요", 16]] },
    { id: "r4", name: "새벽곰", av: "a_bear", age: "20대", sex: "여성", home: "천호", from: T(2, 0), to: T(3, 0), rides: 15, score: 4.8, reviews: [["친절해요", 10], ["내릴 곳을 미리 말해 줘요", 8], ["시간 약속을 잘 지켜요", 7]] },
    { id: "r5", name: "멍뭉산책", av: "a_dog", age: "20대", sex: "여성", home: "신림", from: T(0, 30), to: T(1, 30), rides: 4, score: 4.6, reviews: [["친절해요", 3]] },
    { id: "r6", name: "판다막차", av: "a_panda", age: "30대", sex: "여성", home: "노원", from: T(1, 0), to: T(2, 0), rides: 28, score: 4.9, reviews: [["조용히 가요", 19], ["시간 약속을 잘 지켜요", 14]] },
    { id: "r7", name: "코알라기운", av: "a_koala", age: "20대", sex: "여성", home: "성수", from: T(1, 20), to: T(2, 30), rides: 12, score: 4.7, reviews: [["먼저 와서 기다려요", 8], ["친절해요", 6]] },
  ];
  const MEN_WAITING = 9;   // 같은 시간 남성 대기자(따로 묶음)
  const SLOTS = [T(1, 30), T(1, 50), T(2, 10)];

  /* ---------- 예시 빈자리(땡처리) ---------- */
  // 가게 이름·위치·영업 시간: OpenStreetMap(2026-12-18 조회, ODbL). 할인 가격·남은 수량·상품 구성은 예시
  const SHOP = (o) => Object.assign(o, { dlat: o.lat - HUB.lat, dlon: o.lon - HUB.lon, walk: Math.max(1, Math.round((Engine0.km(HUB, o) * 1000 * 1.3) / 70)) });
  const Engine0 = window.SeoulEngine;
  const HONGDAE = [
    SHOP({ id: "i1", ic: "oden", cat: "주점", shop: "생마차", title: "4인 테이블", sub: "어묵탕과 소주 한 병", lat: 37.55663, lon: 126.92594, open: T(0, 0), close: T(2, 30), hours: "", use: 30, price: 17000, was: 18000, left: 3, unit: "테이블" }),
    SHOP({ id: "i2", ic: "cocktail", cat: "주점", shop: "Ppakkitto", title: "바 좌석 2자리", sub: "하이볼 두 잔", lat: 37.55635, lon: 126.92686, open: T(0, 0), close: T(2, 0), hours: "18:00~02:00 영업", use: 30, price: 16000, perk: "감자튀김 서비스", was: 16000, left: 2, unit: "자리" }),
    SHOP({ id: "i3", ic: "chicken", cat: "주점", shop: "생활맥주", title: "4인 테이블", sub: "후라이드 반 마리", lat: 37.5577, lon: 126.92302, open: T(0, 0), close: T(2, 30), hours: "", use: 30, price: 18000, was: 19000, left: 4, unit: "테이블" }),
    SHOP({ id: "i4", ic: "cake", cat: "카페", shop: "할리스커피", title: "좌석과 음료", sub: "남은 디저트 하나", lat: 37.55619, lon: 126.92237, open: T(0, 0), close: T(1, 0), hours: "금·토 08:00~01:00 영업", use: 30, price: 6000, was: 6500, left: 8, unit: "자리" }),
    SHOP({ id: "i5", ic: "coffee", cat: "카페", shop: "Media Cafe Hu", title: "콘센트 좌석과 음료", sub: "충전하며 쉬기", lat: 37.5578, lon: 126.92439, open: T(0, 0), close: T(5, 30), hours: "24시간 영업", use: 30, price: 7000, perk: "보조배터리 무료 대여", was: 7000, left: 6, unit: "자리" }),
    SHOP({ id: "i7", ic: "mic", cat: "노래방", shop: "수노래방 1인전용 홍대점", title: "1인실 40분", sub: "혼자 부르기 좋은 방", lat: 37.5509703, lon: 126.9205279, open: T(0, 0), close: T(3, 0), hours: "", use: 40, price: 8000, perk: "10분 더", was: 8000, left: 3, unit: "방" }),
    SHOP({ id: "i8", ic: "joystick", cat: "오락실", shop: "짱오락실", title: "코인 20개", sub: "펌프·리듬게임 포함", lat: 37.5512625, lon: 126.9211222, open: T(0, 0), close: T(3, 0), hours: "", use: 30, price: 10000, perk: "코인 2개 더", was: 10000, left: 10, unit: "묶음" }),
    SHOP({ id: "i6", ic: "bed", cat: "카페", shop: "Media Cafe Hu", title: "첫차까지 좌석", sub: "동승이 안 잡힐 때", lat: 37.5578, lon: 126.92439, open: T(1, 0), close: T(5, 30), hours: "24시간 영업", use: 240, price: 11000, was: 12000, left: 4, unit: "자리", late: true }),
  ];
  // 다른 상권: OpenStreetMap에서 받은 실제 주점·24시간 카페(data/shops.json)에 예시 할인을 붙인다
  const OFFER = [
    { title: "4인 테이블", sub: "오늘의 안주", price: 17000, was: 18000, unit: "테이블", left: 3 },
    { title: "바 좌석 2자리", sub: "하이볼 두 잔", price: 16000, perk: "마른안주 서비스", was: 16000, unit: "자리", left: 2 },
    { title: "4인 테이블", sub: "세트 안주", price: 18000, was: 19000, unit: "테이블", left: 4 },
    { title: "2인 테이블", sub: "오늘의 안주", price: 14000, was: 15000, unit: "테이블", left: 2 },
  ];
  const PH = {"oden": ["oden_ai.jpg"], "cocktail": ["cocktail_ai.jpg"], "chicken": ["chicken_ai.jpg", "chicken2_ai.jpg"], "beer": ["beer2_ai.jpg"], "cheers": ["beer_ai.jpg"], "sake": ["sake_ai.jpg"], "wine": ["wine_ai.jpg"], "cake": ["cake_ai.jpg"], "coffee": ["coffee_ai.jpg"], "mic": ["mic_o0.jpg"], "joystick": ["joystick_icon.jpg"], "pc": ["pc_icon.jpg"], "bowling": ["bowling_icon.jpg"], "puzzle": ["puzzle_icon.jpg"], "spa": ["spa_icon.jpg"], "bed": ["bed_icon.jpg"], "bowl": ["tteok_ai.jpg"]};
  const phOf = (it, k) => { const a = PH[it.ic] || PH.beer; return "img/p/" + a[(k || 0) % a.length]; };
  const MSUB = { oden: "어묵탕과 소주 한 병", cocktail: "하이볼 두 잔", chicken: "후라이드 반 마리", beer: "생맥주 2잔과 감자튀김", cheers: "생맥주 두 잔", sake: "꼬치 모둠", wine: "하우스 와인 한 잔" };
  const kHours = (h) => (h || "").replace(/Mo-Su |Mo-Su,PH /g, "매일 ").replace(/(\d\d:\d\d)-(\d\d:\d\d)/g, "$1~$2").replace(/^24\/7$/, "24시간");
  const FUNOFFER = {
    노래방: { ic: "mic", title: "40분 이용", sub: "40분 이용", price: 12000, perk: "10분 더", was: 12000, unit: "방", left: 3, use: 40 },
    PC방: { ic: "pc", title: "1시간 이용", sub: "자리 바로 안내", price: 4500, perk: "음료 하나", was: 4500, unit: "자리", left: 8, use: 50 },
    오락실: { ic: "joystick", title: "코인 20개", sub: "리듬게임 포함", price: 10000, perk: "코인 2개 더", was: 10000, unit: "묶음", left: 10, use: 30 },
    볼링장: { ic: "bowling", title: "1게임과 신발", sub: "2명부터", price: 8500, was: 9000, unit: "레인", left: 2, use: 40 },
    방탈출: { ic: "puzzle", title: "마지막 타임", sub: "2인 마지막 타임", price: 28000, was: 30000, unit: "방", left: 1, use: 50 },
    찜질방: { ic: "spa", title: "첫차까지 찜질방", sub: "동승이 안 잡힐 때", price: 13000, was: 14000, unit: "자리", left: 10, use: 240, late: true },
  };
  const barIc = (n, k) => /포차|포장마차|마차|오뎅|어묵/.test(n) ? "oden" : /이자카야|사케|酒|鳥/.test(n) ? "sake" : /와인|wine/i.test(n) ? "wine" : /치킨|통닭|chicken/i.test(n) ? "chicken" : /칵테일|cocktail|lounge|라운지|\bbar\b|바$/i.test(n) ? "cocktail" : /맥주|호프|비어|beer|brew|pub|펍/i.test(n) ? "beer" : ["cheers", "beer", "oden"][k % 3];
  function itemsFor(h) {
    if (h.area === "홍대입구") return HONGDAE;
    const rows = (D.shops && D.shops.rows) || [];
    const all = rows.map((r) => ({ name: r[0], cat: r[1], lat: r[2], lon: r[3], hours: r[4], d: Engine.km(h, { lat: r[2], lon: r[3] }) })).filter((r) => r.d > 0.04);
    const near = all.filter((r) => r.d < 0.4);
    const nb = near.filter((r) => r.cat === "주점").sort((a, b) => (a.hours ? 0 : 1) - (b.hours ? 0 : 1) || a.d - b.d);
    const fun = [], seenC = new Set();
    all.filter((r) => FUNOFFER[r.cat] && r.d < 1.0).sort((a, b) => a.d - b.d).forEach((r) => { if (fun.length < 2 && !seenC.has(r.cat)) { seenC.add(r.cat); fun.push(r); } });
    const bars = nb.slice(0, 5 - fun.length - 1 + (near.some((r) => r.cat === "카페") ? 0 : 1)).sort((a, b) => a.d - b.d);
    const cafe = near.filter((r) => r.cat === "카페").sort((a, b) => a.d - b.d).slice(0, 1);
    let b = 0;
    return bars.concat(fun, cafe).map((x, k) => {
      const hh = kHours(x.hours), base = { id: "h" + k, cat: x.cat, shop: x.name, lat: x.lat, lon: x.lon, open: T(0, 0), hours: hh ? hh + " 영업" : "", use: 30 };
      if (x.cat === "카페") return SHOP(Object.assign(base, { ic: "coffee", close: T(5, 30), title: "좌석과 음료", sub: "충전하며 쉬기", price: 7000, perk: "보조배터리 무료 대여", was: 7000, unit: "자리", left: 6 }));
      if (FUNOFFER[x.cat]) { const f = FUNOFFER[x.cat]; return SHOP(Object.assign(base, f, { close: f.late ? T(5, 30) : T(3, 0) })); }
      const ic = barIc(x.name, b);
      const o = OFFER[b++ % OFFER.length]; return SHOP(Object.assign(base, { ic, close: T(2, 30) }, o, { sub: MSUB[ic] || o.sub }));
    });
  }
  let ITEMS = HONGDAE;


  // 등록한 출발·도착 기준으로, 같은 방향에 집이 있는 예시 이용객을 만든다(이름·후기는 RIDERS에서 빌림)
  const BASE = RIDERS.map((r) => Object.assign({}, r));
  function genRiders(h, home) {
    const H = eng.st[home], d0 = Engine.km(h, H);
    const brg = (q) => Math.atan2((q.lon - h.lon) * Math.cos((h.lat * Math.PI) / 180), q.lat - h.lat);
    const b0 = brg(H), dif = (x) => Math.abs(Math.atan2(Math.sin(x - b0), Math.cos(x - b0)));
    const c = eng.names.filter((n) => n !== home && eng.st[n]).map((n) => { const q = eng.st[n]; return { n, d: Engine.km(h, q), a: dif(brg(q)), g: Engine.km(H, q) }; })
      .filter((x) => x.d > 3 && x.d > d0 * 0.5 && x.d < d0 * 1.3 && x.a < 0.45 && x.g > 1.2).sort((x, y) => x.a * 4 + x.g / d0 - (y.a * 4 + y.g / d0));
    const pick = []; c.forEach((x) => { if (pick.length < 6 && pick.every((p) => Engine.km(eng.st[p.n], eng.st[x.n]) > 1.5)) pick.push(x); });
    const W = [[0, 30], [0, 50], [20, 70], [40, 100], [30, 90], [50, 110]];
    return pick.map((x, k) => Object.assign({}, BASE[k], { home: x.n, from: S.t + W[k][0], to: S.t + W[k][1] }));
  }

  /* ---------- 상태 ---------- */
  const S = { rstep: 1, rAnim: true, t: T(1, 20), tab: "ride", slot: null, joined: false, plan: [], filter: "전체", added: [], ownerCat: "노래방", ownerN: 3, ownerOff: 10, ownerRide: 0, rideBack: 0, posted: false };
  let eng = null, map = null, Engine = null;
  const D = {}, LY = {};

  /* ---------- 동승 계산 ---------- */
  const st = (n) => eng.st[n];
  const roadKm = (a, b) => (a === HUB ? eng.road(HUB, b).km : Engine.km(a, b) * 1.3);
  const soloFare = (p, t) => Engine.taxiFare(eng.road(HUB, st(p.home)).km, t, 0).fare;
  function routeOf(ps) {   // 거점에서 내리는 순서: 경우의 수를 다 보고 가장 짧은 길
    const perm = (a) => a.length < 2 ? [a] : a.flatMap((x, i) => perm(a.slice(0, i).concat(a.slice(i + 1))).map((r) => [x].concat(r)));
    let best = null;
    perm(ps).forEach((ord) => {
      let k = 0, prev = HUB; const at = [];
      ord.forEach((p) => { const q = st(p.home); k += roadKm(prev, q); at.push(k); prev = q; });
      if (!best || k < best.km) best = { ord, km: k, at };
    });
    return best;
  }
  let gCache = {};
  function groupAt(t) {
    if (gCache[t]) return gCache[t];
    const cand = RIDERS.filter((r) => r.sex === ME.sex && Engine.km(HUB, st(r.home)) >= 3 && r.from <= t && t <= r.to && t >= ME.from && t <= ME.to);
    const grp = [ME];
    // 같은 방향만: 함께 탔을 때 누구의 이동 거리도 35% 넘게 늘지 않는 사람을, 아끼는 돈이 큰 순서로 최대 2명
    const tryAdd = () => {
      let bestR = null, bestSave = 0;
      cand.filter((r) => !grp.includes(r)).forEach((r) => {
        const g = grp.concat([r]), rt = routeOf(g);
        if (g.some((p) => rt.at[rt.ord.indexOf(p)] > eng.road(HUB, st(p.home)).km * 1.35 + 1)) return;   // 누구도 35% 넘게 돌아가지 않게
        const tot = Engine.taxiFare(rt.km, t, 0).fare, sep = g.reduce((a, p) => a + soloFare(p, t), 0), save = sep - tot;
        if (save > bestSave) { bestSave = save; bestR = r; }
      });
      if (bestR) { grp.push(bestR); return true; } return false;
    };
    while (grp.length < 3 && tryAdd());
    const rt = routeOf(grp), fare = Engine.taxiFare(rt.km, t, 0), sep = grp.map((p) => soloFare(p, t)), sum = sep.reduce((a, b) => a + b, 0);
    // 같이 탄 구간 요금은 그 구간에 타 있던 사람 수로 n분의 1, 혼자 남은 구간은 그 사람이 낸다
    const fd = (km) => Engine.taxiFare(km, t, 0).fare, drops = rt.ord.map((p, k) => ({ p, at: rt.at[k] })).sort((x, y) => x.at - y.at);
    const share = new Map(grp.map((p) => [p, 0])); let prev = 0;
    drops.forEach((d, k) => { const seg = (k === drops.length - 1 ? fare.fare : fd(d.at)) - prev, on = drops.length - k; prev += seg; drops.slice(k).forEach((x) => share.set(x.p, share.get(x.p) + seg / on)); });
    const pay = grp.map((p) => Math.round(share.get(p) / 10) * 10);
    return (gCache[t] = { t, grp, ord: rt.ord, km: rt.km, at: rt.at, total: fare.fare, tag: fare.tag, rate: fare.rate, sep, pay, mine: pay[0], mySolo: sep[0], arrive: t + 2 + (rt.at[rt.ord.indexOf(ME)] / 30) * 60 });
  }
  const mySlots = () => { const v = SLOTS.filter((t) => t >= ME.from && t <= ME.to); if (v.length >= 2) return v; const o = []; for (let m = Math.max(ME.from, S.t + 10); m <= ME.to && o.length < 3; m += 20) o.push(Math.ceil(m / 10) * 10); return o.length ? o : SLOTS; };
  function pickDefault() { const gs = mySlots().map(groupAt); let b = gs[0]; gs.forEach((g) => { if (g.mine < b.mine) b = g; }); return b.t; }

  /* ---------- 지도 ---------- */
  function initMap() {
    map = L.map("map", { zoomControl: false, zoomSnap: 0.25, zoomDelta: 0.5, minZoom: 9, maxZoom: 18 }).setView([HUB.lat, HUB.lon], 13);
    L.control.zoom({ position: "bottomright" }).addTo(map);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> 기여자', maxZoom: 19, keepBuffer: 4 }).addTo(map);
    ["live", "route", "riders", "items", "hub", "car"].forEach((k) => (LY[k] = L.layerGroup().addTo(map)));
    drawHub();
  }
  function drawHub() { LY.hub.clearLayers(); L.marker([HUB.lat, HUB.lon], { icon: L.divIcon({ className: "", html: `<div class="hubm"><i></i><b>동승 거점</b><span>${HUB.short}</span></div>`, iconSize: [0, 0] }), zIndexOffset: 1000 }).addTo(LY.hub); }
  function fit(pts, maxZ) {
    if (!pts.length) return;
    const mob = innerWidth <= 900;
    map.flyToBounds(L.latLngBounds(pts), { paddingTopLeft: [mob ? 30 : 510, mob ? 70 : 70], paddingBottomRight: [mob ? 90 : 120, mob ? Math.round(innerHeight * 0.6) : 60], maxZoom: maxZ || 15, duration: 0.8 });
  }
  const geomCache = {};
  function fetchRoute(pts) {
    const key = pts.map((p) => p[0].toFixed(4) + "," + p[1].toFixed(4)).join(";");
    if (geomCache[key]) return Promise.resolve(geomCache[key]);
    const q = pts.map((p) => p[1] + "," + p[0]).join(";");
    const ask = (base) => Promise.race([fetch(`${base}/route/v1/driving/${q}?overview=full&geometries=geojson`).then((r) => r.json()), new Promise((_, rj) => setTimeout(() => rj(0), 5000))]);
    return ask("https://routing.openstreetmap.de/routed-car").catch(() => ask("https://router.project-osrm.org"))
      .then((j) => { const c = j.routes[0].geometry.coordinates.map((x) => [x[1], x[0]]); geomCache[key] = c; return c; }).catch(() => pts);
  }
  let drawTok = 0;
  function drawRide(g, solid, faint) {
    LY.route.clearLayers(); LY.riders.clearLayers(); LY.car.clearLayers();
    const pts = [[HUB.lat, HUB.lon]].concat(g.ord.map((p) => [st(p.home).lat, st(p.home).lon]));
    const tok = ++drawTok;
    const paint = (c) => {
      if (tok !== drawTok) return;
      LY.route.clearLayers();
      L.polyline(c, { color: "#0C0D11", weight: 9, opacity: 0.9 }).addTo(LY.route);
      L.polyline(c, { color: "#4593FC", weight: 5, opacity: faint ? 0.35 : 1, lineCap: "round" }).addTo(LY.route);
      S.routePts = c;
    };
    paint(pts); S.routeP = fetchRoute(pts).then((c) => { paint(c); return c; });
    g.ord.forEach((p, k) => {
      const q = st(p.home), mine = p === ME;
      L.marker([q.lat, q.lon], { icon: L.divIcon({ className: "", html: `<div class="rpin${mine ? " me" : ""}"><span class="n">${k + 1}</span><img src="img/e/${p.av}.png" alt=""><b>${esc(p.name)}</b><small>${esc(p.home)}</small></div>`, iconSize: [0, 0] }), zIndexOffset: mine ? 900 : 700 })
        .on("click", () => profile(p)).addTo(LY.riders);
    });
    return pts;
  }
  function drawItems(list) {
    LY.items.clearLayers();
    list.forEach((it) => {
      L.marker([HUB.lat + it.dlat, HUB.lon + it.dlon], { icon: L.divIcon({ className: "", html: `<div class="ipin${S.plan.some((x) => x.id === it.id) ? " on" : ""}"><img src="img/e/${it.ic}.png" alt=""></div>`, iconSize: [0, 0] }) })
        .on("click", () => itemSheet(it)).addTo(LY.items);
    });
  }

  /* ---------- 실시간: 반경 안의 귀가 요청과 파티 ---------- */
  const AVS = ["a_panda", "a_fox", "a_cat", "a_dog", "a_bear", "a_koala", "a_tiger", "a_rabbit"];
  const LV = { on: false, timer: 0, n: 23, dots: [], parties: [], k: 0, circ: null };
  const lvDirs = () => [ME.home].concat(RIDERS.map((r) => r.home)).filter((n, i, a) => eng.st[n] && a.indexOf(n) === i);   // 같은 방향끼리만
  function lvParty() {
    const ds = lvDirs(); let home, t, n = 2 + (LV.k % 2), tries = 0;
    do { home = tries === 0 && LV.k % 4 === 0 ? ME.home : ds[(LV.k * 7 + 3 + tries * 11) % ds.length]; t = SLOTS[(LV.k + 1 + tries) % SLOTS.length]; tries++; }
    while (tries < 12 && LV.parties.some((x) => x.home === home && x.t === t));
    const solo = Engine.taxiFare(eng.road(HUB, eng.st[home]).km, t, 0).fare; let per = Math.round((solo * (1.02 + 0.06 * ((LV.k * 37) % 10) / 10)) / n / 10) * 10;
    if (home === ME.home) { try { const g = groupAt(t); if (g && g.mine) { per = g.mine; n = g.grp.length; } } catch (e) {} }   // 내 방향 파티는 상세 화면 요금과 같게
    const avs = []; for (let i = 0; i < n; i++) avs.push(AVS[(LV.k * 3 + i * 5) % AVS.length]);
    return { id: "p" + LV.k++, home, n, t, per, avs, save: solo - per, born: Date.now() };
  }
  function lvDot() {
    const a = Math.random() * Math.PI * 2, r = 0.25 + Math.random() * 0.7, R = 0.0072;
    const lat = HUB.lat + Math.sin(a) * r * R, lon = HUB.lon + (Math.cos(a) * r * R) / Math.cos((HUB.lat * Math.PI) / 180);
    const av = AVS[(LV.k + LV.dots.length * 3) % AVS.length], ds = lvDirs(), dir = ds[Math.floor(Math.random() * ds.length)];
    const m = L.marker([lat, lon], { icon: L.divIcon({ className: "", html: `<div class="lvd"><img src="img/e/${av}.png" alt=""><b>${esc(dir)} 방향</b></div>`, iconSize: [0, 0] }), interactive: false }).addTo(LY.live);
    LV.dots.push({ m, lat, lon }); if (LV.dots.length > 12) { const o = LV.dots.shift(); LY.live.removeLayer(o.m); }
  }
  function lvMatch() {
    if (LV.dots.length < 3) return;
    const g = LV.dots.splice(Math.max(0, LV.dots.length - 3 - Math.floor(Math.random() * 3)), 3), lines = [];
    g.forEach((d) => { lines.push(L.polyline([[d.lat, d.lon], [HUB.lat, HUB.lon]], { color: "#FFD43B", weight: 2.5, opacity: 0.9, className: "lvln" }).addTo(LY.live)); d.m.getElement() && d.m.getElement().firstChild.classList.add("hit"); });
    setTimeout(() => { g.forEach((d) => LY.live.removeLayer(d.m)); lines.forEach((l) => LY.live.removeLayer(l)); }, 1600);
  }
  function lvFeed(pop) {
    const box = $("#lvFeed"); if (!box) return;
    const P = LV.parties.slice().sort((a, b) => (b.home === ME.home) - (a.home === ME.home) || a.per - b.per || a.t - b.t).slice(0, 4), prev = LV.order || [];
    LV.order = P.map((x) => x.id);
    const up = (x, i) => { const j = prev.indexOf(x.id); return j > i ? '<i class="up">▲' + (j - i) + "</i>" : ""; };
    const old = {}; $$(".lv-it", box).forEach((e) => (old[e.dataset.id] = e.getBoundingClientRect().top));   // 순위 이동 애니메이션(FLIP)
    box.innerHTML = P.map((x, i) => `<div class="lv-it${pop && x === LV.last ? " new" : ""}" data-id="${x.id}"><span class="avs">${x.avs.map((a) => `<img src="img/e/${a}.png" alt="">`).join("")}</span>
      <div class="tx"><b>${up(x, i)}${esc(x.home)} 방향 ${x.n}명 파티</b><span>${F(x.t)} 출발 · 1인 ${won(x.per)}</span></div>${i === 0 ? '<em class="rk">추천</em>' : `<em>${Date.now() - x.born < 4000 ? "방금" : Math.max(1, Math.round((Date.now() - x.born) / 20000)) + "분 전"}</em>`}</div>`).join("");
    const nEl = $("#lvN"); if (nEl) nEl.textContent = LV.n;
    $$(".lv-it", box).forEach((e) => (e.onclick = () => lvJoin(LV.parties.find((x) => x.id === e.dataset.id))));
    let moved = 0;
    $$(".lv-it", box).forEach((e) => {
      const o = old[e.dataset.id]; if (o == null) return; const d = o - e.getBoundingClientRect().top; if (Math.abs(d) < 2) return;
      moved++; e.style.transition = "none"; e.style.transform = `translateY(${d}px)`; e.style.zIndex = d > 0 ? 2 : 1;
      requestAnimationFrame(() => requestAnimationFrame(() => { e.style.transition = "transform .55s cubic-bezier(.2,.9,.25,1.15)"; e.style.transform = ""; }));
      setTimeout(() => { e.style.zIndex = ""; }, 900);
    });
    if (moved && !pop) sfx("whoosh");
  }
  function lvJoin(x) {   // 실시간 목록의 파티 카드를 눌러 그 파티에 바로 합류
    if (!x || S.joined) return;
    const e = $$(".lv-it").find((el) => el.dataset.id === x.id); if (e) e.classList.add("pick");
    sfx("whoosh");
    setTimeout(() => {
      const slots = mySlots(); S.slot = slots.reduce((b, t) => (Math.abs(t - x.t) < Math.abs(b - x.t) ? t : b), slots[0]);
      lvMatch(); sfx("coin");
      const g = groupAt(S.slot);
      toast("파티에 들어갔어요", `${g.grp.length}명이 같이 타요 · ${F(g.t)} 출발 · 내 몫 ${won(g.mine)}`);
      S.rstep = 2; S.rAnim = true; render(false); $("#body").scrollTop = 0;
    }, 650);
  }
  function liveTick() {
    if (!map || S.tab !== "ride" || S.joined || (S.rstep || 1) > 1) return;
    lvDot(); LV.n = Math.max(15, Math.min(48, LV.n + (Math.random() < 0.65 ? 1 : -1)));
    if (LV.k % 2 === 0 && $("#lvFeed")) { LV.last = lvParty(); LV.parties.push(LV.last); if (LV.parties.length > 8) LV.parties.shift(); lvFeed(true); sfx("ting"); }
    else {   // 기존 파티에 한 명이 더 붙으면 1인 요금이 내려가고 순위가 바뀐다
      const q = LV.parties.filter((x) => x.n < 3); LV.k++;
      if (q.length && $("#lvFeed")) { const x = q[Math.floor(Math.random() * q.length)]; x.per = Math.round((x.per * x.n) / (x.n + 1) / 10) * 10; x.save += x.per; x.n++; x.avs.push(AVS[(LV.k * 5) % AVS.length]); x.born = Date.now(); LV.last = x; lvFeed(true); }
      else lvFeed(false);
    }
    if (LV.k % 3 === 0) lvMatch();
  }
  function liveOn() {
    if (!LV.circ) LV.circ = L.circle([HUB.lat, HUB.lon], { radius: 800, color: "#3182F6", weight: 1.5, opacity: 0.55, fillColor: "#3182F6", fillOpacity: 0.07, className: "lvc", interactive: false }).addTo(LY.live);
    if (!LV.parties.length) for (let i = 0; i < 3; i++) LV.parties.push(lvParty());
    if (!LV.dots.length) for (let i = 0; i < 6; i++) lvDot();
    if (!LV.timer) LV.timer = setInterval(liveTick, 2300);
  }

  /* ---------- 패널 ---------- */
  const TABS = [["ride", "동승"], ["deal", "머물 곳"], ["owner", "사장님"]];
  function tabs() {
    $("#tabs").innerHTML = TABS.map(([k, n]) => `<button data-k="${k}" class="${S.tab === k ? "on" : ""}">${n}</button>`).join("");
    $$("#tabs button").forEach((b) => b.addEventListener("click", () => go(b.dataset.k)));
  }
  function go(k) { S.tab = k; tabs(); render(true); $("#body").scrollTop = 0; }
  function cta(html) { const c = $("#cta"); c.hidden = !html; c.innerHTML = html || ""; }
  function render(move) {
    $("#hmeta").textContent = `${HUB.area} · 지금 ${F(S.t)}`;
    const body = $("#body");
    if (S.tab !== "ride" || S.joined || (S.rstep || 1) > 1) { if (LY.live) LY.live.clearLayers(); LV.circ = null; LV.dots = []; }
    if (S.tab === "ride") renderRide(body, move);
    else if (S.tab === "deal") renderDeal(body, move);
    else renderOwner(body, move);
  }

  function renderRide(body, move) {
    const gs = mySlots().map(groupAt), g = gs.find((x) => x.t === S.slot) || gs[0], solo = soloFare(ME, S.t), cheapest = gs.reduce((a, b) => (b.mine < a.mine ? b : a));
    const wait = g.t - S.t, step = S.joined ? 3 : S.rstep || 1, an = S.rAnim; S.rAnim = false;
    let k = 0; const R = () => (an ? ` rise" style="animation-delay:${80 + 70 * k++}ms` : "");
    const bar = `<div class="stp stpb${R()}"><i class="on"></i><i${step > 1 ? ' class="on"' : ""}></i><i${step > 2 ? ' class="on"' : ""}></i></div>`;
    const mates = (cls) => g.ord.filter((p) => p !== ME).map((p) => {
      const i = g.grp.indexOf(p);
      return `<button class="row mate ${cls}${R()}" data-id="${p.id}"><span class="av"><img src="img/e/${p.av}.png" alt=""></span>
        <div class="nm"><b>${esc(p.name)}<small>${esc(p.age)} ${esc(p.sex)}</small></b><span>${esc(p.home)}에서 내려요 · ★ ${p.score.toFixed(1)}</span></div>
        <div class="tm"><b>${won(g.pay[i])}</b><span>동승 ${p.rides}회</span></div></button>`;
    }).join("");
    if (step === 1) {
      body.innerHTML = `${bar}<div class="qh${R()}"><div class="ey">${esc(HUB.name)} · ${esc(ME.home)} 방향</div><div class="h1">몇 시에 출발할까요?</div><p class="lead">지금 혼자 타면 <b>${won(solo)}</b>이에요.</p></div>
        <div class="live${R()}"><div class="lv-hd"><i class="lvdot"></i><span>${esc(ME.home)} 방향 파티 · 실시간</span></div><div class="lv-feed" id="lvFeed"></div>
          <button class="lv-now" id="rNow">지금 바로 매칭</button></div>
        ${gs.map((x) => `<button class="opt slot2${x.t === g.t ? " on" : ""}${R()}" data-t="${x.t}"><div class="sl"><b>${F(x.t)}</b><span>${dur(x.t - S.t)} 뒤 · ${x.grp.length > 1 ? x.grp.length + "명" : "아직 혼자"}</span></div>
          <div class="sr">${x === cheapest && x.grp.length > 1 ? '<span class="tag g">가장 싸요</span>' : ""}<em>1인 ${won(x.mine)}</em></div></button>`).join("")}
        <p class="rnote${R()}">새벽 2시가 지나면 할증이 40%에서 20%로 내려가요.</p>`;
      cta(`<button class="btn p" id="rNext">${F(g.t)} 크루 보기</button>`);
      liveOn(); lvFeed(false);
    } else if (step === 2) {
      const save = solo - g.mine;
      body.innerHTML = `${bar}<button class="bk${R()}" id="rPrev">시각 다시 고르기</button>
        <div class="qh${R()}"><div class="ey">${F(g.t)} 출발 · ${esc(HUB.name)}</div><div class="h1">${g.grp.length > 1 ? `홈크루즈가 이어 준<br>${g.grp.length - 1}명과 타요` : "이 시각엔 아직<br>같이 탈 사람이 없어요"}</div></div>
        <div class="cmp2${R()}"><div class="c1"><div class="fs"><span class="av"><img src="img/e/${ME.av}.png" alt=""></span></div><span>혼자 타면</span><b>${won(solo)}</b></div>
          <div class="c2"><div class="fs">${g.ord.map((p, j) => `<span class="av pop" style="animation-delay:${(an ? 500 : 0) + j * 260}ms"><img src="img/e/${p.av}.png" alt=""></span>`).join("")}</div><span>${g.grp.length}명이 같이 타면 1인</span><b>${won(g.mine)}</b>${save > 0 ? `<small>${won(save)} 덜 내요</small>` : ""}</div></div>
        ${g.grp.length > 1 ? `<div class="sec${R()}">같이 탈 크루<small>누르면 프로필</small></div>${mates("")}` : ""}
        <p class="rnote${R()}"><b>정산은 홈크루즈가</b> · 내릴 때 각자 몫만 자동 결제, 서로 돈 보낼 일 없어요<br>모두 본인 인증 · 내리는 곳은 역 단위로만 공개 · 내릴 때마다 보호자에게 알림</p>`;
      cta(g.grp.length > 1 ? `<button class="btn" id="rPrev3" style="flex:0 0 28%">이전</button><button class="btn p" id="join">이 크루로 신청 · ${won(g.mine)}</button>` : `<button class="btn p" id="rPrev2">다른 시각 고르기</button>`);
    } else {
      const m = matchItems(g.t);
      body.innerHTML = `${bar}<div class="qh${R()}"><div class="ey">${F(g.t)} 동승 신청함 · 1인 ${won(myFare(g))}</div><div class="h1">출발까지 ${dur(wait)},<br>근처에서 놀다 오세요</div><p class="lead">출발 10분 전에 알려 드려요. 요금은 내릴 때 자동으로 결제돼요.</p></div>
        <div class="crew${R()}">${g.ord.map((p) => `<span class="av"><img src="img/e/${p.av}.png" alt=""></span>`).join("")}<b>${g.grp.length}명 · ${esc(HUB.short || HUB.area)} 거점</b></div>
        ${m.length ? `<div class="sec${R()}">출발 전에 끝나는 곳<small>${m.length}곳</small></div>${divPick(m, 3).map((it) => `<button class="row mt${R()}" data-id="${it.id}"><span class="dph sm" style="background-image:url(${phOf(it, 0)})"></span><div class="nm"><b>${esc(it.shop)}</b><span>${esc(it.sub)} · 도보 ${it.walk}분</span></div><div class="tm"><b>${won(it.price)}</b><span><s>${won(it.was)}</s></span></div></button>`).join("")}` : ""}`;
      cta(`<button class="btn" id="cancel" style="flex:0 0 32%">신청 취소</button><button class="btn p" id="toDeal">머물 곳 더 보기</button>`);
    }
    $$(".slot2", body).forEach((b) => b.addEventListener("click", () => { S.slot = +b.dataset.t; S.plan = []; render(true); }));
    $$(".mate", body).forEach((b) => b.addEventListener("click", () => profile(RIDERS.find((r) => r.id === b.dataset.id))));
    $$(".mt", body).forEach((b) => b.addEventListener("click", () => itemSheet(allItems().find((x) => x.id === b.dataset.id))));
    const toStep = (n) => { S.rstep = n; S.rAnim = true; render(false); $("#body").scrollTop = 0; };
    on("#rNext", () => toStep(2)); on("#rPrev", () => toStep(1)); on("#rPrev2", () => toStep(1)); on("#rPrev3", () => toStep(1));
    on("#rNow", () => {
      const b = $("#rNow"); if (!b || b.disabled) return; b.disabled = true; b.innerHTML = '<span class="spin"></span>같은 방향 찾는 중'; sfx("whoosh");
      for (let i = 0; i < 3; i++) setTimeout(() => { lvDot(); sfx("ting"); }, 300 + i * 450);
      setTimeout(() => { const best = groupAt(pickDefault()); S.slot = best.t; lvMatch(); sfx("coin");
        toast("실시간 매칭 완료", `${best.grp.length - 1}명과 이어졌어요 · ${F(best.t)} 출발 · 1인 ${won(best.mine)}`, true); toStep(2); }, 1900);
    });
    on("#join", () => { S.joined = true; S.rAnim = true; sfx("pop"); toast(`${F(g.t)} 동승을 신청했어요`, `${g.grp.length}명이 모두 수락하면 확정돼요.`, true); render(false); $("#body").scrollTop = 0; });
    on("#cancel", () => { S.joined = false; S.plan = []; S.rstep = 1; S.rAnim = true; render(false); });
    on("#toDeal", () => go("deal"));
    drawItems(matchItems(g.t));
    const pts = drawRide(g, S.joined, step === 1);
    if (move || S.fitStep !== (step === 1)) {   // 1단계는 반경 안 요청이 보이게 가까이, 크루를 고른 뒤엔 경로 전체
      S.fitStep = step === 1;
      if (step === 1) { const dy = 0.0085, dx = dy / Math.cos((HUB.lat * Math.PI) / 180); fit([[HUB.lat - dy, HUB.lon - dx], [HUB.lat + dy, HUB.lon + dx]], 15); }
      else fit(pts, 13);
    }
  }

  /* ---------- 땡처리 ---------- */
  function freeWindow() {   // 출발 5분 전에 거점에 가야 하니 그 전까지, 이미 담은 일정 뒤부터
    const g = groupAt(S.slot), end = g.t - 5, startAt = S.plan.length ? S.plan[S.plan.length - 1].end + 3 : S.t + 3;
    return { g, end, startAt };
  }
  const allItems = () => ITEMS.concat(S.added);
  // 동승 일정에 맞는 빈자리: 거점에서 걸어서 갈 수 있고, 영업 중이며, 출발 5분 전까지 끝나는 것을 할인 폭이 큰 순서로
  const divPick = (list, n) => { const out = [], seen = new Set(); list.forEach((x) => { if (out.length < n && !seen.has(x.cat)) { seen.add(x.cat); out.push(x); } }); list.forEach((x) => { if (out.length < n && !out.includes(x)) out.push(x); }); return out; };
  function matchItems(t, startAt) {
    const end = t - 5, s0 = startAt || S.t + 3;
    return allItems().filter((it) => !it.late && it.left > 0 && !S.plan.some((x) => x.id === it.id) && Math.max(s0, it.open) + it.walk + it.use <= Math.min(end, it.close) + 1)
      .sort((a, b) => (b.was - b.price) - (a.was - a.price));
  }
  function renderDeal(body, move) {
    const { g, end, startAt } = freeWindow(), left = end - startAt;
    const cats = ["전체"].concat([...new Set(allItems().map((x) => x.cat))]), list = allItems().filter((it) => S.filter === "전체" || it.cat === S.filter);
    const mset = matchItems(g.t, startAt), fits = (it) => mset.includes(it);
    const ok = list.filter(fits), no = list.filter((it) => !fits(it) && !S.plan.some((x) => x.id === it.id));
    const pct = (it) => Math.round((1 - it.price / it.was) * 100);
    const row = (it, dis, k) => `<button class="deal2${dis ? " dis" : ""}" data-id="${it.id}">
        <span class="dph" style="background-image:url(${phOf(it, k)})"></span>
        <div class="nm"><span class="dc">${esc(it.cat)} · 도보 ${it.walk}분</span><b>${esc(it.shop || "")}${it.mine ? '<span class="tag b">방금 올라옴</span>' : ""}</b><span class="dm">${esc(it.sub)}</span>${rideTag(it)}<span class="dp">${it.perk ? `<em>+ ${esc(it.perk)}</em> <b>${won(it.price)}</b>` : `<em>${pct(it)}%</em> <b>${won(it.price)}</b> <s>${won(it.was)}</s>`}</span></div></button>`;
    const feat = (it) => `<button class="feat" data-id="${it.id}"><span class="fph" style="background-image:url(${phOf(it, 0)})"><i>${it.perk ? esc(it.perk) : won(it.was - it.price) + " 할인"}</i></span>
        <div class="fb"><div class="nm"><span class="dc">${esc(it.cat)} · 도보 ${it.walk}분 · ${esc(it.title)}</span><b>${esc(it.shop || "")}</b><span class="dm">${esc(it.sub)}</span>${rideTag(it)}</div><div class="fp">${it.perk ? "" : `<s>${won(it.was)}</s>`}<b>${won(it.price)}</b></div></div></button>`;
    const planHtml = S.plan.length ? `<div class="sec">오늘 밤 일정<small>출발 시각에 맞췄어요</small></div><div class="tl">
        <div class="ti"><i></i><b>${F(S.t)}</b><span>지금 · ${esc(HUB.area)}</span></div>
        ${S.plan.map((p) => `<div class="ti on"><i></i><b>${F(p.start)}</b><span>${esc(p.title)} · ${won(p.price)}<small>${F(p.end)}까지</small></span></div>`).join("")}
        <div class="ti"><i></i><b>${F(g.t - 5)}</b><span>${esc(HUB.name)}에서 모여요</span></div>
        <div class="ti blue"><i></i><b>${F(g.t)}</b><span>${g.grp.length}명 동승 출발 · ${S.rideBack ? `<s>${won(g.mine)}</s> ` : ""}${won(myFare(g))}<small>${S.rideBack ? `사장님께서 ${won(S.rideBack)} 내 주셨어요 · ` : ""}${F(g.arrive)} ${esc(ME.home)} 도착</small></span></div></div>` : "";
    body.innerHTML = `<div class="qh"><div class="ey">${S.joined ? `${F(g.t)} 동승 신청함` : `${F(g.t)} 출발 기준`} · ${esc(HUB.short)} 근처</div>
        <div class="h1">출발까지 <em>${dur(g.t - S.t)}</em>,<br>여기서 놀다 가세요</div></div>
      <div class="chips">${cats.map((c) => `<button class="chip${S.filter === c ? " on" : ""}" data-c="${c}">${c}</button>`).join("")}</div>
      ${planHtml}
      <div class="sec">${S.plan.length ? "그다음에 쓸 수 있는 곳" : "출발 전에 끝나는 곳"}<small>${left > 0 ? `${F(startAt)}~${F(end)} · ${ok.length}곳` : "남는 시간이 없어요"}</small></div>
      ${ok.length ? (() => { const pr = ["chicken", "sake", "beer", "cheers", "cocktail", "wine", "cake", "coffee", "oden"], f = ok.slice().sort((a, b) => (pr.indexOf(a.ic) + 99) % 99 - (pr.indexOf(b.ic) + 99) % 99)[0]; return feat(f) + ok.filter((x) => x !== f).map((it, k) => row(it, false, k + 1)).join(""); })() : '<div class="note">이 시간에 맞는 곳이 없어요.</div>'}
      ${no.length ? `<div class="sec">출발 시각과 겹쳐요<small>동승이 안 잡히면 쓸 수 있어요</small></div>${no.map((it, k) => row(it, true, k)).join("")}` : ""}
      <p class="src">가게 이름·위치·영업 시간은 OpenStreetMap 자료, 가격·수량·사진은 예시예요.</p>`;
    cta(S.plan.length ? `<button class="btn" id="back" style="flex:0 0 36%">동승 보기</button><button class="btn p" id="ride">택시 출발 미리 보기</button>` : `<button class="btn" id="back">동승 보기</button>`);
    $$(".chip", body).forEach((b) => b.addEventListener("click", () => { S.filter = b.dataset.c; render(false); }));
    $$(".deal2,.feat", body).forEach((b) => b.addEventListener("click", () => itemSheet(allItems().find((x) => x.id === b.dataset.id), b.classList.contains("dis"))));
    on("#back", () => go("ride")); on("#ride", () => rideSim());
    drawRide(g, S.joined, true); drawItems(allItems().filter((it) => !it.late));
    if (move) fit([[HUB.lat, HUB.lon]].concat(allItems().map((it) => [HUB.lat + it.dlat, HUB.lon + it.dlon])), 16.5);
  }
  const myFare = (g) => Math.max(0, g.mine - (S.rideBack || 0));
  const rideTag = (it) => (it.ride ? `<span class="rideb">택시비 ${won(it.ride)} 사장님이 내요</span>` : "");
  function itemSheet(it, dis) {
    if (!it) return;
    const { g, startAt } = freeWindow(), got = S.plan.some((x) => x.id === it.id);
    const start = Math.max(startAt, it.open) + it.walk, stop = start + it.use;
    modal(`<span class="fph ish-ph" style="background-image:url(${phOf(it, 0)})"></span><div class="ish"><div><div class="ey">${esc(it.cat)} · 도보 ${it.walk}분 · 남은 ${it.unit} ${it.left}</div><div class="h1" style="font-size:23px">${esc(it.shop || "")}</div><p class="lead">${esc(it.title)} · ${esc(it.sub)}<br>${esc(it.hours || "")}</p></div></div>
      <div class="price"><div><span>원래</span><b class="was">${won(it.was)}</b></div><div class="ok"><span>${it.perk ? "홈크루즈 손님" : "할인 가격"}</span><b>${won(it.price)}</b><small>${it.perk ? "+ " + esc(it.perk) : Math.round((1 - it.price / it.was) * 100) + "% 할인"}</small></div></div>
      <div class="note">${got ? `결제했어요. ${F(start)}부터 쓸 수 있어요.` : dis ? `${F(g.t)} 출발과 겹쳐요. ${it.late ? "동승이 안 잡히면 첫차까지 쉴 수 있어요." : "출발을 늦추면 쓸 수 있어요."}` : `${F(start)}부터 ${F(stop)}까지 쓰고, ${F(g.t - 5)}에 ${esc(HUB.short)}로 가면 돼요.`}</div>
      ${it.ride ? `<div class="note ride">여기서 결제하면 동승 택시비 <b>${won(it.ride)}</b>을 사장님이 내 드려요</div>` : ""}
      <div class="acts"><button class="btn" data-a="x">닫기</button>${dis || got ? "" : `<button class="btn p" data-a="buy">${won(it.price)} 결제</button>`}</div>`, (a) => {
      if (a !== "buy") return;
      it.left -= 1; S.plan.push({ id: it.id, title: it.shop + " " + it.title, price: it.price, start, end: stop }); S.rideBack = Math.min(1000, (S.rideBack || 0) + (it.ride || 0));
      sfx("coin"); toast(`${esc(it.shop)} ${esc(it.title)} 결제했어요`, it.ride ? `사장님께서 동승 택시비 ${won(it.ride)}을 내 주셨어요. ${F(start)}부터 쓸 수 있어요.` : `${F(start)}부터 쓸 수 있어요. 동승 출발 10분 전에 알려 드려요.`, true);
      render(false);
    });
    if (!dis) map.flyTo([HUB.lat + it.dlat, HUB.lon + it.dlon], 17, { duration: 0.6 });
  }

  /* ---------- 사장님 ---------- */
  const OWNER = { 노래방: { ic: "mic", title: "노래방 1시간", was: 24000, unit: "방", sub: "4인실" }, 주점: { ic: "beer", title: "4인 테이블 안주", was: 18000, unit: "테이블", sub: "4인 테이블" }, 카페: { ic: "moon", title: "좌석과 음료", was: 6500, unit: "자리", sub: "콘센트 좌석" } };
  function renderOwner(body, move) {
    const ns = (D.night && D.night.stations[HUB.area]) || {}, se = (D.night && D.night.seoul) || {}, stay = ns.stay || {};
    const wait = SLOTS.map((t, k) => ({ t, n: [16, 24, 38][k] }));   // 시각별 동승 대기 인원(예시)
    const mx = Math.max.apply(null, wait.map((w) => w.n)), peak = wait.reduce((a, b) => (b.n > a.n ? b : a)), all = wait.reduce((a, w) => a + w.n, 0);
    const base = OWNER[S.ownerCat], price = Math.round((base.was * (100 - S.ownerOff)) / 100 / 100) * 100;
    const sell = Math.min(S.ownerN, Math.max(1, Math.round(S.ownerN * (0.3 + S.ownerOff / 100 + S.ownerRide / 10000))));
    body.innerHTML = `<div class="hero"><div><div class="ey">${esc(HUB.area)} 상권 · 오늘 밤</div>
        <div class="h1">근처에서 동승 출발을<br>기다리는 사람 <em>${all}명</em></div>
        <p class="lead">가장 몰리는 출발은 <b>${F(peak.t)}</b>이에요. 그 전에 남는 자리에 혜택을 걸어 보세요.</p></div>${ic("bell", "big")}</div>
      <div class="bars">${wait.map((w) => `<div><i style="height:${Math.round((w.n / mx) * 100)}%"><b>${w.n}명</b></i><span>${F(w.t)}</span></div>`).join("")}</div>
      <div class="sec">혜택 올리기<small>예시 가게</small></div>
      <div class="chips">${Object.keys(OWNER).map((c) => `<button class="chip${S.ownerCat === c ? " on" : ""}" data-c="${c}">${c}</button>`).join("")}</div>
      <div class="form">
        <div class="fr"><span>남는 ${base.unit}</span><div class="step"><button data-d="-1" aria-label="빼기">−</button><b>${S.ownerN}</b><button data-d="1" aria-label="더하기">+</button></div></div>
        <div class="fr"><span>할인</span><div class="seg">${[5, 10, 15].map((p) => `<button class="${S.ownerOff === p ? "on" : ""}" data-p="${p}">${p}%</button>`).join("")}</div></div>
        <div class="fr"><span>파는 값</span><b>${won(price)} <s>${won(base.was)}</s></b></div>
        <div class="fr"><span>예상 판매</span><b>${sell}${base.unit} · ${won(sell * price)}</b></div>
      </div>
      <div class="sec">이번 달 정산<small>예시</small></div>
      <div class="kv"><div><span>할인 판매</span><b>46건</b></div><div><span>추가 매출</span><b>55만 원</b></div><div><span>수수료 10%</span><b>5.5만 원</b></div></div>
      <div class="gap"></div>
      <div class="sec">${esc(HUB.area)} 상권의 새벽<small>실제 자료</small></div>
      <div class="kv"><div><span>새벽 매출</span><b>월 ${Math.round(ns.late_sales || 0)}억</b></div><div><span>새벽 비중</span><b>${(ns.hours || [0])[0]}%</b><small>서울 평균 ${(se.hours || [0])[0]}%</small></div><div><span>주점</span><b>${(ns.pubs || 0).toLocaleString()}곳</b></div></div>
      <p class="src">상권 자료: 서울 열린데이터광장 OA-15572·15577(${esc((D.night && D.night.quarter) || "")}). 대기 인원·정산은 예시예요.</p>`;
    cta(S.posted ? `<button class="btn on" id="seeDeal">올렸어요 · 머물 곳에서 보기</button>` : `<button class="btn p" id="post">${base.unit} ${S.ownerN}개 올리기 · ${won(price)}</button>`);
    $$(".chip", body).forEach((b) => b.addEventListener("click", () => { S.ownerCat = b.dataset.c; S.posted = false; render(false); }));
    $$(".step button", body).forEach((b) => b.addEventListener("click", () => { S.ownerN = Math.max(1, Math.min(9, S.ownerN + +b.dataset.d)); S.posted = false; render(false); }));
    $$(".seg button", body).forEach((b) => b.addEventListener("click", () => { if (b.dataset.r != null) S.ownerRide = +b.dataset.r; else S.ownerOff = +b.dataset.p; S.posted = false; render(false); }));
    on("#seeDeal", () => go("deal"));
    on("#post", () => {
      S.posted = true; S.added = S.added.filter((x) => x.cat !== S.ownerCat);
      S.added.push({ id: "n" + S.ownerCat, ic: base.ic, cat: S.ownerCat, shop: "우리 가게", hours: "방금 올림", title: base.title, sub: base.sub, walk: 1, open: S.t, close: T(2, 0), use: S.ownerCat === "카페" ? 40 : 50, price, was: base.was, ride: S.ownerRide, left: S.ownerN, unit: base.unit, dlat: 0.0004, dlon: 0.0021, mine: true });
      sfx("coin"); toast("혜택을 올렸어요", `${F(peak.t)} 출발을 기다리는 ${peak.n}명에게 먼저 보여요.${S.ownerRide ? ` 손님 택시비 ${won(S.ownerRide)}은 정산에서 빠져요.` : ""}`, true); render(false);
    });
    LY.route.clearLayers(); LY.riders.clearLayers(); LY.car.clearLayers(); drawItems(allItems().filter((it) => !it.late));
    if (move) map.flyTo([HUB.lat, HUB.lon], 16, { duration: 0.8 });
  }

  /* ---------- 프로필 ---------- */
  const STARS = (v) => `<span class="stars" style="--v:${(v / 5) * 100}%" aria-label="별점 ${v.toFixed(1)}"></span>`;
  const NOTES = { "시간 약속을 잘 지켜요": "거점에 먼저 와서 기다려 주셨어요. 덕분에 바로 출발했어요.", "조용히 가요": "피곤한 밤이었는데 조용히 가서 편했어요.", "먼저 와서 기다려요": "거점에 먼저 와서 기다려 주셨어요.",
    "친절해요": "짐 내리는 걸 도와주셨어요. 다음에도 같이 타고 싶어요.", "내릴 곳을 미리 말해 줘요": "내릴 곳을 미리 기사님께 말해 둬서 매끄러웠어요." };
  function profile(p) {
    if (!p) return;
    const mine = p === ME, tot = p.reviews.reduce((a, r) => a + r[1], 0), n = Math.max(3, Math.round(p.rides * 0.8));
    const dist = [5, 4, 3, 2, 1].map((k) => { const r = p.score >= 4.95 ? [1, 0, 0, 0, 0] : p.score >= 4.85 ? [0.88, 0.1, 0.02, 0, 0] : p.score >= 4.75 ? [0.8, 0.15, 0.05, 0, 0] : [0.7, 0.22, 0.06, 0.02, 0]; return [k, Math.round(n * r[5 - k])]; });
    const recent = p.reviews.slice(0, 3).map((r, k) => ({ tag: r[0], txt: NOTES[r[0]] || r[0], star: k === 2 && p.score < 4.9 ? 4 : 5, when: ["12월 13일", "12월 6일", "11월 29일"][k], dir: ["잠실 방면", "강남 방면", "성수 방면"][(k + p.rides) % 3] }));
    modal(`<div class="prof"><span class="pav"><img src="img/e/${p.av}.png" alt=""></span><div><b>${esc(p.name)}${mine ? "<small>내 프로필</small>" : ""}</b><span>${esc(p.age)} ${esc(p.sex)} · 동승 ${p.rides}회</span></div></div>
      <div class="badges"><span class="ok">본인 인증</span><span>노쇼 0회</span></div>
      <div class="score"><div><b>${p.score.toFixed(1)}</b>${STARS(p.score)}<span>후기 ${n}개</span></div><div class="dist">${dist.map(([k, c]) => `<div><span>${k}점</span><i><u style="width:${n ? Math.round((c / n) * 100) : 0}%"></u></i><em>${c}</em></div>`).join("")}</div></div>
      <div class="sec" style="margin-top:22px">이런 점이 좋았어요<small>${tot}명</small></div>
      <div class="tags2">${p.reviews.map((r) => `<span>${esc(r[0])}<b>${r[1]}</b></span>`).join("")}</div>
      <div class="sec" style="margin-top:22px">최근 후기</div>
      ${recent.map((r) => `<div class="rv2"><div>${STARS(r.star)}<span>${r.when} · ${r.dir}</span></div><p>${esc(r.txt)}</p></div>`).join("")}
      <p class="src">나이대·성별은 본인 인증 정보예요. 연락처는 공개하지 않아요.</p>
      <div class="acts"><button class="btn p" data-a="x">확인</button></div>`);
  }

  /* ---------- 택시 출발 미리 보기 ---------- */
  function rideSim() {
    const g = groupAt(S.slot);
    S.joined = true; S.tab = "ride"; tabs(); render(false);
    const myTok = drawTok;
    (S.routeP || Promise.resolve(S.routePts)).then((path) => { if (myTok === drawTok && path && path.length > 1) runCar(g, path); });
  }
  function runCar(g, path) {
    sfx("horn");
    const car = L.marker(path[0], { icon: L.divIcon({ className: "", html: '<div class="carm"><img src="img/e/taxi.png" alt=""></div>', iconSize: [0, 0] }), zIndexOffset: 1200 }).addTo(LY.car);
    const seg = [0]; for (let i = 1; i < path.length; i++) seg.push(seg[i - 1] + map.distance(path[i - 1], path[i]));
    const total = seg[seg.length - 1];
    const drops = g.ord.map((p) => { const q = st(p.home); let bi = 0, bd = 1e12; path.forEach((x, i) => { const dd = map.distance(x, [q.lat, q.lon]); if (dd < bd) { bd = dd; bi = i; } }); return { p, at: seg[bi] }; }).sort((a, b) => a.at - b.at);
    fit(path, 13);
    const t0 = performance.now(), DUR = 9000; let k = 0;
    (function step(now) {
      const f = Math.min(1, (now - t0) / DUR), d = f * total; let i = 1; while (i < seg.length - 1 && seg[i] < d) i++;
      const a = path[i - 1], b = path[i], r = Math.min(1, (d - seg[i - 1]) / Math.max(1, seg[i] - seg[i - 1]));
      car.setLatLng([a[0] + (b[0] - a[0]) * r, a[1] + (b[1] - a[1]) * r]);
      const el = car.getElement && car.getElement(); if (el && Math.abs(b[1] - a[1]) > 1e-6) { const w = b[1] < a[1]; if (el.firstChild && w !== el.firstChild.classList.contains("w")) el.firstChild.classList.toggle("w", w); }
      while (k < drops.length && d >= drops[k].at - 1) { const p = drops[k].p, i2 = g.grp.indexOf(p); sfx("chime"); toast(`${esc(p.name)}님이 ${esc(p.home)}에서 내렸어요`, p === ME && S.rideBack ? `${won(Math.max(0, g.pay[i2] - S.rideBack))}을 냈어요. ${won(S.rideBack)}은 사장님께서 내 주셨어요.` : `${won(g.pay[i2])}을 냈어요. 남은 사람과 보호자에게 도착 알림을 보냈어요.`, true); k++; }
      if (f < 1) requestAnimationFrame(step);
    })(t0);
  }

  /* ---------- 위쪽 알림 바: 새 매칭·가게 광고 ---------- */
  let pushK = 0, pushOn = false, pushT = 0;
  function pushFeed() {
    const out = [], slots = mySlots();
    const g = groupAt(S.slot != null ? S.slot : slots[slots.length - 1]);
    const mate = g.grp.filter((p) => p !== ME).slice(-1)[0];
    if (mate) out.push({ av: mate.av, tag: "새 매칭", t: `${esc(mate.name)}님이 ${F(g.t)} 동승에 들어왔어요`, s: `${mate.age} ${mate.sex} · ${esc(mate.home)} 방향 · 1인 ${won(g.mine)}`, act: () => { go("ride"); profile(mate); } });
    const ads = ITEMS.filter((x) => !x.late);
    if (ads[0]) out.push({ ic: ads[0].ic, tag: "광고", t: `${esc(ads[0].shop)} · ${esc(ads[0].sub)}`, s: `도보 ${ads[0].walk}분 · ${won(ads[0].price)} <s>${won(ads[0].was)}</s>`, act: () => { go("deal"); itemSheet(ads[0]); } });
    const g2 = slots.map(groupAt).filter((x) => x.t !== g.t && x.grp.length > 1).slice(-1)[0];
    if (g2) out.push({ av: g2.grp[g2.grp.length - 1].av, tag: "새 매칭", t: `${F(g2.t)} 동승에 ${g2.grp.length}명이 모였어요`, s: `1인 ${won(g2.mine)} · 혼자 타면 ${won(g2.mySolo)}`, act: () => { S.slot = g2.t; S.rstep = 2; S.rAnim = true; go("ride"); } });
    const a2 = ads.find((x, i) => i > 0 && x.cat !== ads[0].cat) || ads[1];
    if (a2) out.push({ ic: a2.ic, tag: "광고", t: `${esc(a2.shop)} · ${esc(a2.sub)}`, s: `도보 ${a2.walk}분 · ${won(a2.price)} <s>${won(a2.was)}</s>`, act: () => { go("deal"); itemSheet(a2); } });
    return out;
  }
  function pushShow(m) {
    let el = $("#push");
    if (!el) { el = document.createElement("div"); el.id = "push"; el.className = "push"; document.body.appendChild(el); }
    const img = m.av ? `img/e/${m.av}.png` : `img/e/${m.ic}.png`;
    el.innerHTML = `<img class="pi${m.av ? " av" : ""}" src="${img}" alt=""><div class="pt"><div class="ph"><span class="${m.tag === "광고" ? "ad" : "nw"}">${m.tag}</span><i>지금</i></div><b>${m.t}</b><p>${m.s}</p></div>`;
    el.onclick = () => { el.classList.remove("in"); m.act && m.act(); };
    el.classList.remove("in"); void el.offsetWidth; el.classList.add("in");
    clearTimeout(pushT); pushT = setTimeout(() => el.classList.remove("in"), 5600);
  }
  function pushLoop(first) {
    if (pushOn) return; pushOn = true;
    const tick = () => {
      const busy = $("#tour") || !$("#toast").hidden || !$("#modal").hidden || !$("#intro").hidden || ($("#sheet") && !$("#sheet").hidden);
      if (busy) return setTimeout(tick, 2500);
      const f = pushFeed(); if (f.length) pushShow(f[pushK++ % f.length]);
      setTimeout(tick, 15000);
    };
    setTimeout(tick, first);
  }
  /* ---------- 공용: 알림 카드·모달·소리 ---------- */
  let toastT = 0;
  function toast(title, body, small, act) {
    const el = $("#toast");
    el.innerHTML = `<div class="hd">${LOGO}홈크루즈<span>지금</span></div><div class="tt">${title}</div>${body ? `<div class="bd">${body}</div>` : ""}${act ? '<div class="act"><button class="btn" data-a="x">닫기</button><button class="btn p" data-a="go">머물 곳 보기</button></div>' : ""}`;
    el.hidden = false; clearTimeout(toastT); const pb = $("#push"); if (pb) pb.classList.remove("in");
    $$("button", el).forEach((b) => b.addEventListener("click", () => { el.hidden = true; if (b.dataset.a === "go" && act) act(); }));
    toastT = setTimeout(() => (el.hidden = true), small ? 3200 : 7000);
  }
  function modal(html, cb) {
    const m = $("#modal"); m.innerHTML = `<div class="mb">${html}</div>`; m.hidden = false;
    m.onclick = (e) => { const b = e.target.closest("[data-a]"); if (e.target === m || b) { m.hidden = true; if (b && cb) cb(b.dataset.a); } };
  }
  let ac = null;
  // 소리: 내레이션은 mp3, 효과음은 직접 합성(저작권 걱정 없음)
  const isMuted = () => window.__mute === true;
  let narr = null, lastK = null, sndBlocked = false;
  const AC = () => { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === "suspended") ac.resume(); } catch (e) {} return ac; };
  const fadeOut = (a) => { const v0 = a.volume, t0 = performance.now(); (function f(now) { const r = Math.max(0, Math.min(1, (now - t0) / 350)); a.volume = Math.max(0, Math.min(1, v0 * (1 - r))); if (r < 1) requestAnimationFrame(f); else a.pause(); })(t0); };
  // 배경음악: 잔잔하게 반복, 내레이션 중엔 낮춘다
  let bgm = null, bgT = 0;
  const BG_HI = 0.09, BG_LO = 0.035;
  function bgVol(v) { if (!bgm) return; cancelAnimationFrame(bgT); const v0 = bgm.volume, t0 = performance.now(); (function f(now) { const r = Math.max(0, Math.min(1, (now - t0) / 600)); bgm.volume = Math.max(0, Math.min(1, v0 + (v - v0) * r)); if (r < 1) bgT = requestAnimationFrame(f); })(t0); }
  function bgmOn() {
    if (isMuted()) return;
    if (!bgm) { bgm = new Audio("audio/bgm.mp3"); bgm.loop = true; bgm.volume = 0; }
    if (bgm.paused) bgm.play().then(() => bgVol(narr && !narr.paused ? BG_LO : BG_HI)).catch(() => {});
  }
  function bgmOff() { if (bgm) bgm.pause(); }
  const SPK_ON = '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg>';
  const SPK_OFF = '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/><path d="M16.5 9.5l5 5M21.5 9.5l-5 5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  function sndBtn() {
    let b = $("#sndT");
    if (!b) { b = document.createElement("button"); b.id = "sndT"; b.className = "sndT"; document.body.appendChild(b); b.addEventListener("click", sndToggle); }
    const off = isMuted();   // 기본은 늘 소리 켜짐(자동 재생이 막혀도 첫 터치에 바로 이어 남)
    b.innerHTML = (off ? SPK_OFF : SPK_ON) + "<span>" + (off ? "소리 켜기" : "소리 끄기") + "</span>"; b.classList.toggle("off", off);
  }
  function sndToggle() {
    const v = !isMuted(); window.__mute = !!(v); sndBlocked = false;
    if (v) { const k = lastK; say(null); lastK = k; bgmOff(); } else { AC(); bgmOn(); if (lastK && $("#opS")) say(lastK); }
    sndBtn();
  }
  addEventListener("click", (e) => {
    const b = e.target && e.target.closest && e.target.closest("button, .tabs a, [data-a]"); if (!b || b.id === "sndT" || b.disabled) return;
    const c = " " + (b.className || "") + " ";
    const k = / p | on |lv-now|gt-go|deal2|feat/.test(c) ? "tapP" : /chip|opt|slot|mate/.test(c) ? "tapC" : /ob-skip|bk|gt-mute/.test(c) || /^\s*(이전|취소|건너뛰기|닫기)/.test(b.textContent || "") ? "tapS" : "tapT";
    sfx(k);
  }, true);
  ["pointerdown", "keydown"].forEach((ev) => addEventListener(ev, (e) => {
    if (sndBlocked && !isMuted() && !(e.target && e.target.closest && e.target.closest("#sndT"))) { sndBlocked = false; AC(); if (lastK) say(lastK); sndBtn(); }
    bgmOn();
  }, { passive: true, capture: true }));
  function say(k) {
    if (narr && !narr.paused && k && isFinite(narr.duration) && narr.duration - narr.currentTime < 1.4) { const left = (narr.duration - narr.currentTime) * 1000; const me = narr; setTimeout(() => { if (narr === me) say0(k); }, left); lastK = k; return; }
    say0(k);
  }
  function say0(k) {
    if (narr) { fadeOut(narr); narr = null; }
    lastK = k; if (!k || isMuted()) { bgVol(BG_HI); return; }
    bgmOn(); bgVol(BG_LO);
    const a = narr = new Audio("audio/" + k + ".mp3"); a.volume = 0.82;
    a.addEventListener("ended", () => { if (narr === a) bgVol(BG_HI); });
    a.play().catch(() => { sndBlocked = true; sndBtn(); });
  }
  function sfx(kind) {
    (window.__sfx = window.__sfx || []).push([performance.now(), kind || "ding"]);
    if (isMuted()) return; const c = AC(); if (!c) return;
    try {
      const t = c.currentTime, out = c.createGain(), comp = c.createDynamicsCompressor(); out.gain.value = narr && !narr.paused ? 0.25 : 0.45; out.connect(comp); comp.connect(c.destination);
      const tone = (type, f0, f1, st, dur, vol) => { const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t + st); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + st + dur); g.gain.setValueAtTime(0.0001, t + st); g.gain.exponentialRampToValueAtTime(vol, t + st + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + st + dur); o.connect(g); g.connect(out); o.start(t + st); o.stop(t + st + dur + 0.05); };
      const noise = (st, dur, f0, f1, vol) => { const n = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate), d = n.getChannelData(0); for (let q = 0; q < d.length; q++) d[q] = Math.random() * 2 - 1; const src = c.createBufferSource(), bp = c.createBiquadFilter(), g = c.createGain(); src.buffer = n; bp.type = "bandpass"; bp.Q.value = 1.1; bp.frequency.setValueAtTime(f0, t + st); bp.frequency.exponentialRampToValueAtTime(f1, t + st + dur); g.gain.setValueAtTime(0.0001, t + st); g.gain.linearRampToValueAtTime(vol, t + st + dur * 0.45); g.gain.linearRampToValueAtTime(0.0001, t + st + dur); src.connect(bp); bp.connect(g); g.connect(out); src.start(t + st); src.stop(t + st + dur); };
      const k = kind || "ding";
      if (k === "pop") { tone("sine", 300, 1150, 0, 0.13, 0.32); noise(0, 0.05, 2600, 4200, 0.1); }
      else if (k === "coin") { tone("triangle", 1318.5, 0, 0, 0.09, 0.16); tone("triangle", 1975.5, 0, 0.08, 0.5, 0.16); }
      else if (k === "bonk") { tone("sine", 210, 95, 0, 0.3, 0.38); tone("triangle", 105, 70, 0, 0.32, 0.14); }
      else if (k === "whoosh") noise(0, 0.45, 300, 1800, 0.12);
      else if (k === "horn") { const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 1400; lp.connect(out); [0, 0.2].forEach((st) => [415, 523].forEach((f) => { const o = c.createOscillator(), g = c.createGain(); o.type = "triangle"; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t + st); g.gain.exponentialRampToValueAtTime(0.07, t + st + 0.015); g.gain.setValueAtTime(0.07, t + st + 0.12); g.gain.exponentialRampToValueAtTime(0.0001, t + st + 0.16); o.connect(g); g.connect(lp); o.start(t + st); o.stop(t + st + 0.2); })); }
      else if (k === "chime") [[1046.5, 0], [1318.5, 0.11], [1568, 0.22], [2093, 0.33]].forEach(([f, st]) => tone("sine", f, 0, st, 1.2, 0.11));
      else if (k === "tick") tone("sine", 1500, 0, 0, 0.03, 0.05);
      else if (k === "tapP") { tone("sine", 660, 0, 0, 0.06, 0.09); tone("sine", 990, 0, 0.055, 0.09, 0.08); }   // 주요 버튼: 위로 두 음
      else if (k === "tapS") tone("sine", 520, 380, 0, 0.08, 0.08);                                             // 보조·취소: 아래로 한 음
      else if (k === "tapC") tone("triangle", 1250, 0, 0, 0.045, 0.06);                                          // 칩·선택지: 짧고 높게
      else if (k === "tapT") { tone("sine", 820, 0, 0, 0.05, 0.06); noise(0, 0.02, 3000, 5000, 0.03); }         // 탭·카드: 톡
      else if (k === "ting") { tone("sine", 1760, 0, 0, 0.18, 0.07); tone("sine", 2637, 0, 0.07, 0.28, 0.05); }
      else { tone("sine", 880, 0, 0, 0.2, 0.11); tone("sine", 1174.7, 0, 0.11, 0.32, 0.11); }
    } catch (e) {}
  }

  /* ---------- 하이라이트 안내 ---------- */
  const tPre = (tab, step) => () => { $("#modal").hidden = true; S.joined = false; S.rstep = step || 1; S.rAnim = false; if (S.tab !== tab) { S.tab = tab; tabs(); render(true); } else render(false); $("#body").scrollTop = 0; };
  const TOUR = [
    [".slot2.on", null, "출발 시각만 고르면 돼요", "시각마다 같이 탈 사람 수와 1인 요금이 달라요. 새벽 2시가 지나면 할증이 40%에서 20%로 내려가요.", tPre("ride", 1)],
    [".cmp2", null, "혼자보다 얼마나 덜 내는지", "홈크루즈가 같은 방향 사람을 이어 주면, 혼자 탈 요금의 3분의 1도 안 내요.", tPre("ride", 2)],
    ["#modal .mb", null, "크루는 프로필과 후기로 확인해요", "같이 탈 사람을 누르면 나이대·본인 인증·노쇼 횟수와 별점 후기가 보여요.", () => { tPre("ride", 2)(); const g = groupAt(S.slot || mySlots()[0]), p = g.ord.find((x) => x !== ME); if (p) profile(p); }],
    [".feat", null, "출발 전까지 머물 곳", "출발 시각 전에 끝나고 걸어서 갈 수 있는 가게만, 혜택과 함께 보여 드려요.", tPre("deal")],
    ["#body .hero", null, "사장님은 남는 자리에 혜택을 걸어요", "출발을 기다리는 사람이 몇 명인지 보고, 남는 방과 테이블에 혜택을 올려요.", tPre("owner")],
  ];
  function tour(i) {
    let el = $("#tour");
    const endTour = () => { say(null); const e = $("#tour"); if (e) e.remove(); tPre("ride", 1)(); S.rAnim = true; render(true); };
    if (i >= TOUR.length) return endTour();
    if (TOUR[i][4]) TOUR[i][4]();
    const [a, b, tt, tx] = TOUR[i], A = $(a);
    if (!A) return tour(i + 1);
    const bd = $("#body");
    if (A.closest("#body")) { const ar = A.getBoundingClientRect(), br = bd.getBoundingClientRect(); if (ar.bottom > br.bottom - 10 || ar.top < br.top) bd.scrollTop += ar.top - br.top - 20; }
    setTimeout(() => {
      let r = A.getBoundingClientRect(); r = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
      if (b && $(b)) { const q = $(b).getBoundingClientRect(); r = { left: Math.min(r.left, q.left), top: Math.min(r.top, q.top), right: Math.max(r.right, q.right), bottom: Math.max(r.bottom, q.bottom) }; }
      if (A.closest("#body")) r.bottom = Math.min(r.bottom, bd.getBoundingClientRect().bottom - 4);
      if (r.bottom - r.top > innerHeight * 0.62) r.bottom = r.top + innerHeight * (innerWidth > 900 ? 0.8 : 0.5);
      if (!el) { el = document.createElement("div"); el.id = "tour"; el.className = "tour"; document.body.appendChild(el); }
      const wide = innerWidth > 900, pd = 8, pv = 3, x = r.left - pd, y = r.top - pv, w = r.right - r.left + pd * 2, h = r.bottom - r.top + pv * 2, tw = Math.min(320, innerWidth - 24);
      const lx = Math.max(12, Math.min(innerWidth - tw - 12, r.left));
      const pos = wide && r.right + tw + 40 < innerWidth ? `left:${r.right + 24}px;top:${Math.max(16, Math.min(innerHeight - 240, y))}px` : y > innerHeight / 2 ? `left:${lx}px;bottom:${innerHeight - y + 14}px` : `left:${lx}px;top:${y + h + 14}px`;
      el.innerHTML = `<div class="tour-hole" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px"></div><div class="tour-tip" style="width:${tw}px;${pos}"><div class="tstep">${i + 1} / ${TOUR.length}</div><b>${tt}</b><p>${tx}</p><div class="tbt"><button class="btn" id="tourX">건너뛰기</button><button class="btn p" id="tourN">${i + 1 < TOUR.length ? "다음" : "시작하기"}</button></div></div><button class="tour-stop" id="tourX2">설명 그만 보기</button>`;
      on("#tourX", endTour); on("#tourX2", endTour); on("#tourN", () => tour(i + 1)); say("u" + (TOUR.indexOf(TOUR[i]) + 1)); sfx("tick");
    }, 120);
  }

  /* ---------- 시작 화면 ---------- */
  /* ---------- 오프닝(가운데, 3장면) ---------- */
  let opRun = 0;
  // 택시 옆모습: 창 세 칸(뒤·가운데·앞)에 탄 사람. seats[k] = {av, pop, d}
  function taxiArt(seats) {
    const X = [152, 237, 322], Z = 106;
    const W = ['<path d="M124 104 L138 44 Q141 32 152 32 H198 V104 Z"/>', '<rect x="206" y="32" width="62" height="72"/>', '<path d="M276 32 H314 Q322 32 326 41 L350 104 H276 Z"/>'];
    const face = (k) => { const p = seats[k]; if (!p) return "";
      return `<image class="tx-p${p.pop ? " pop" : ""}" style="--d:${p.d || 0}s" href="img/e/${p.av}.png" x="${X[k] - Z / 2}" y="${112 - Z}" width="${Z}" height="${Z}"/>${p.cry ? tears(X[k]) : ""}`; };
    const tears = (cx) => [[-13, -17], [13, 17]].map(([a, b]) => `<path class="tx-t" d="M${cx + a - 2} 76 L${cx + a + 2} 76 L${cx + b + 8} 110 L${cx + b - 8} 110 Z"/><path class="tx-t2" d="M${cx + a} 78 L${cx + b} 110"/>`).join("");
    const confetti = () => { const C = ["#FFD43B", "#FF8FA3", "#8FD3FF", "#B5F07A", "#FFFFFF"];
      return `<g class="tx-cf">${[[70, 40], [110, 8], [170, -6], [250, -8], [312, 6], [356, 38], [92, 70], [338, 72], [210, -14], [140, 22], [286, 20]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i % 3 ? 4 : 5.5}" fill="${C[i % 5]}" style="--cd:${(1.4 + (i % 4) * 0.22).toFixed(2)}s"/>`).join("")}</g>`; };
    const burst = (k) => { const p = seats[k]; if (!p || !p.pop) return ""; const cx = X[k], cy = 62;
      const rays = [0, 60, 120, 180, 240, 300].map((a) => `<line x1="${cx}" y1="${cy - 44}" x2="${cx}" y2="${cy - 58}" transform="rotate(${a} ${cx} ${cy})"/>`).join("");
      return `<g class="tx-b" style="--d:${p.d}s"><circle cx="${cx}" cy="${cy}" r="40"/>${rays}</g>`; };
    return `<svg class="tx" viewBox="0 0 420 206" aria-hidden="true">
      <defs>${W.map((w, k) => `<clipPath id="txw${k}">${w}</clipPath>`).join("")}</defs>
      <ellipse cx="210" cy="196" rx="180" ry="9" fill="#000" opacity=".35"/>
      <rect x="184" y="8" width="56" height="18" rx="5" fill="#FFD43B"/>
      <path d="M102 108 L128 36 Q133 22 148 22 H308 Q321 22 327 35 L364 108 Z" fill="#F2A33A"/>
      <rect x="16" y="100" width="390" height="70" rx="28" fill="#F2A33A"/>
      <rect x="16" y="100" width="390" height="16" rx="8" fill="#F7B95C"/>
      <g fill="#1C2740">${W.join("")}</g>
      ${face(0)}${face(1)}${face(2)}
      <rect x="200" y="108" width="4" height="52" rx="2" fill="#D98A22"/><rect x="270" y="108" width="4" height="52" rx="2" fill="#D98A22"/>
      <rect x="390" y="120" width="16" height="14" rx="5" fill="#FFF3C4"/><rect x="16" y="120" width="12" height="14" rx="5" fill="#FF5A66"/>
      <circle cx="102" cy="170" r="28" fill="#20232B"/><circle cx="102" cy="170" r="11" fill="#9AA3B2"/>
      <circle cx="322" cy="170" r="28" fill="#20232B"/><circle cx="322" cy="170" r="11" fill="#9AA3B2"/>
      ${burst(0)}${burst(1)}${burst(2)}${seats.some((p) => p && p.pop) ? confetti() : ""}</svg>`;
  }
  // 첫 화면: 한 번 눌러야 브라우저가 소리를 허락하므로, 소리 켜고 시작이 기본
  function gate() {
    let el = $("#ob"); if (!el) { el = document.createElement("div"); el.id = "ob"; document.body.appendChild(el); }
    el.className = "ob op gate"; $("#intro").hidden = true; $("#panel").hidden = true;
    el.innerHTML = `<div class="gt"><div class="gt-logo">${LOGO}<span>HomeCrews</span></div><div class="gt-t">밤새도록 노세요<br>귀가는 <b>홈크루즈</b>가 책임질게요</div>
      <button class="gt-go" id="gtGo">소리 켜고 시작하기</button><button class="gt-mute" id="gtMute">소리 없이 보기</button></div>`;
    const go = (mute) => { window.__mute = !!(mute); if (!mute) { AC(); bgmOn(); sfx("pop"); } hook(); };
    on("#gtGo", () => go(false)); on("#gtMute", () => go(true));
  }
  // 브라우저가 첫 터치 전 소리를 막으면: 오프닝 첫 화면만 띄우고, 화면을 누르는 순간 소리와 함께 시작
  function hookReady() {
    const c = AC(); if (!c || c.state === "running") return hook();
    let el = $("#ob"); if (!el) { el = document.createElement("div"); el.id = "ob"; document.body.appendChild(el); }
    el.className = "ob op tapw"; $("#intro").hidden = true; $("#panel").hidden = true;
    el.innerHTML = `<div class="hk"><div class="hk-clock"><span>금요일 밤 · ${esc(HUB.area)}</span><b>${F(S.t)}</b></div><div class="tapw-h"><span class="tapw-dot"></span>화면을 누르면 시작해요</div></div>`;
    const go = () => { removeEventListener("pointerdown", go, true); removeEventListener("keydown", go, true); AC(); hook(); };
    addEventListener("pointerdown", go, true); addEventListener("keydown", go, true);
  }
  function hook() {
    const run = ++opRun, alive = () => run === opRun && !!$("#opS");
    const at = (ms, fn) => setTimeout(() => { if (alive()) fn(); }, ms);
    const g = groupAt(pickDefault()), solo = soloFare(ME, S.t), m = divPick(matchItems(g.t).concat(allItems().filter((x) => !x.late && x.walk <= 15)), 3);
    let el = $("#ob"); if (!el) { el = document.createElement("div"); el.id = "ob"; document.body.appendChild(el); }
    el.className = "ob op"; $("#intro").hidden = true; $("#panel").hidden = true;
    const muted = () => window.__mute === true;
    el.innerHTML = `<div class="hk-pg">${"<i></i>".repeat(3)}</div><div class="hk"><div class="hk-clock"><span>금요일 밤 · ${esc(HUB.area)}</span><b id="opT">${F(S.t)}</b></div><div class="hk-stage" id="opS"></div></div>
      <div class="ob-ctl"><button class="ob-skip2" id="opSkip">바로 시작하기</button></div>`;
    const pg = (n, ms) => $$(".hk-pg i", el).forEach((e, k) => { e.className = ""; void e.offsetWidth; e.style.setProperty("--ms", ms + "ms"); e.className = k < n ? "full" : k === n ? "run" : ""; });
    const shake = () => { const h = $(".hk", el); if (!h) return; h.classList.remove("shk"); void h.offsetWidth; h.classList.add("shk"); };
    const done = () => { opRun++; say(null); el.remove(); landing(); };
    on("#opSkip", done);
    const S0 = $("#opS");
    // 1) 지금 혼자 타면
    pg(0, 3200);
    S0.innerHTML = `<div class="hv hkA">${taxiArt([null, { av: ME.av, cry: true }, null])}<div class="hk-k2">혼자 택시 타고 집에 가면</div><div class="hk-big bad">${won(solo)}</div><div class="hk-s2">${esc(HUB.area)}에서 ${esc(ME.home)}까지, 심야 할증 40%</div></div>`;
    say("h1"); at(450, () => sfx("horn"));
    at(1350, () => { shake(); sfx("bonk"); });
    // 2) 시계가 출발 시각으로, 같이 타면
    at(3700, () => {
      S0.classList.add("out"); sfx("whoosh"); for (let q = 0; q < 7; q++) at(q * 115, () => sfx("tick")); const a = $("#opT"), t0 = performance.now(), from = S.t, to = g.t;
      (function step(now) { if (!alive()) return; const f = Math.min(1, (now - t0) / 800); a.textContent = F(from + (to - from) * f); if (f < 1) requestAnimationFrame(step); })(t0);
      at(850, () => {
        S0.classList.remove("out"); pg(1, 4200); say("h2");
        const oth = g.grp.filter((p) => p !== ME), sv = (p, k) => (p ? { av: p.av, pop: true, d: (0.3 + k * 0.3).toFixed(2) } : null);
        const ppl = taxiArt([sv(oth[0], 0), { av: ME.av }, sv(oth[1], 1)]);
        oth.slice(0, 2).forEach((p, k) => at((0.3 + k * 0.3) * 1000 + 120, () => sfx("pop")));
        const dP = 0.3 + (g.grp.length - 1) * 0.3 + 0.35;
        S0.innerHTML = `<div class="hv hkB"><div class="hk-k2"><span style="color:#FFD43B">홈크루즈</span>가 이어 준 ${g.grp.length - 1}명과 타면</div><div class="op-tx">${ppl}</div>
          <div class="hv-pr"><s style="animation-delay:${dP.toFixed(2)}s">${won(solo)}</s><b class="hk-big good" style="animation-delay:${(dP + 0.2).toFixed(2)}s">${won(g.mine)}</b></div>
          <div class="hk-s2" style="animation-delay:${(dP + 0.8).toFixed(2)}s">새벽 2시부터 심야 할증이 절반으로 내려가요</div></div>`;
        at((dP + 0.3) * 1000, () => { shake(); sfx("coin"); });
        // 3) 기다리는 동안 근처 빈자리
        at(4200, () => {
          if (!m.length) return done();
          const a2 = $("#opT"); if (a2) a2.textContent = F(S.t); pg(2, 4500); say("h3"); sfx("whoosh"); m.forEach((_, k) => at((0.5 + k * 0.35) * 1000, () => sfx("tick")));
          const rows = m.map((it, k) => `<div class="hv-r" style="--d:${(0.5 + k * 0.35).toFixed(2)}s"><div class="ics"><img src="img/e/${it.ic}.png" alt=""></div><div class="nm"><b>${esc(it.shop)}</b><span>도보 ${it.walk}분 · ${esc(it.title)}</span></div><div class="pr"><s>${won(it.was)}</s><b>${won(it.price)}</b></div></div>`).join("");
          S0.innerHTML = `<div class="hv hkC"><div class="hk-k2">출발까지 ${dur(g.t - S.t)}</div><div class="hv-h">근처에서 머물다 오세요</div><div class="hv-rows">${rows}</div>
            <div class="hv-sum" style="animation-delay:${(0.8 + m.length * 0.35).toFixed(2)}s">걸어서 <b>2~4분</b>, 출발 전에 끝나는 곳만</div></div>`;
          at((0.85 + m.length * 0.35) * 1000, () => { shake(); sfx("coin"); });
          // 4) 슬로건
          at(4500, () => {
            pg(3, 0); const pb = $(".hk-pg", el); if (pb) pb.style.cssText += ";transition:opacity .4s;opacity:0"; const c = $(".hk-clock", el); if (c) c.style.display = "none";
            S0.innerHTML = `<div class="hv op-sl"><div class="op-lg">${LOGO}<b>HomeCrews</b></div><div class="op-t1">밤새도록 노세요</div><div class="op-t2">귀가는 <b>홈크루즈</b>가 책임질게요</div></div>`;
            (() => { // 세 줄 가로 폭 맞춤: 아래 문장 폭에 위 두 줄을 맞춘다
              const t1 = $(".op-t1", S0), t2 = $(".op-t2", S0), lg = $(".op-lg", S0), b = lg && lg.querySelector("b"); if (!t1 || !t2 || !b) return;
              const W = t2.offsetWidth, fs = (e) => parseFloat(getComputedStyle(e).fontSize);
              t1.style.fontSize = fs(t1) * W / t1.offsetWidth + "px";
              const rest = lg.offsetWidth - b.offsetWidth; b.style.fontSize = fs(b) * (W - rest) / b.offsetWidth + "px";
            })();
            say("h4");   // 슬로건은 효과음·흔들림 없이 조용히
            at(4900, done);
          });
        });
      });
    });
  }

  const WINS = [["2시 전에 갈래요", T(1, 20), T(1, 55)], ["새벽 2시쯤까지", T(1, 20), T(2, 40)], ["늦게까지 놀래요", T(1, 50), T(3, 0)]];
  function landing() {
    const el = $("#intro"), g = groupAt(pickDefault()), solo = soloFare(ME, S.t);
    el.innerHTML = `<div class="logo">${LOGO}홈크루즈</div>
      <div class="k">늦게까지 놀아도 괜찮은 밤</div>
      <h1>같이 탈 택시와<br>머물 가게를 이어요</h1>
      <div class="lcmp"><div><span>지금 혼자 택시</span><b>${won(solo)}</b></div><div class="on"><span>${F(g.t)}에 ${g.grp.length}명이 동승</span><b>${won(g.mine)}</b></div></div>
      <div class="lflow"><div>${ic("beer", "big")}<b>더 놀고</b><span>출발 전까지 근처 가게의 혜택과 함께</span></div><div>${ic("taxi", "big")}<b>같이 타고</b><span>같은 방향끼리 택시 한 대</span></div><div>${ic("house", "big")}<b>집까지</b><span>내릴 때마다 도착 알림</span></div></div>
      <div class="lbt"><button class="btn" id="lEx">예시로 바로 보기</button><button class="btn p" id="lReg">귀가 등록하기</button></div>`;
    el.hidden = false; $("#panel").hidden = true;
    on("#lEx", () => start());
    on("#lReg", () => reg());
  }
  const TOPT = [];
  for (let m = T(1, 20); m <= T(3, 0); m += 10) TOPT.push(m);
  function suggest(inp, list, pick) {   // 역 검색: 입력하면 아래에 후보를 띄운다
    const box = inp.parentNode.querySelector(".sug");
    const show = () => {
      const q = inp.value.trim().replace(/역$/, "");
      const hit = q ? list.filter((n) => n.includes(q)).sort((a, b) => (a.startsWith(q) ? 0 : 1) - (b.startsWith(q) ? 0 : 1) || a.length - b.length).slice(0, 6) : [];
      box.innerHTML = hit.map((n) => `<button data-n="${esc(n)}">${esc(n)}역</button>`).join("");
      box.hidden = !hit.length || (hit.length === 1 && hit[0] === q);
      $$("button", box).forEach((b) => b.addEventListener("mousedown", (e) => { e.preventDefault(); inp.value = b.dataset.n; box.hidden = true; pick(b.dataset.n); }));
    };
    inp.addEventListener("input", show); inp.addEventListener("focus", show); inp.addEventListener("blur", () => setTimeout(() => (box.hidden = true), 120));
  }
  let RF = null;
  function reg(step) {
    step = step || 0;
    if (!step || !RF) RF = { from: HUB.area, home: ME.home, t0: Math.max(ME.from, S.t), t1: ME.to };
    const f = RF, el = $("#intro");
    const dots = `<div class="rstp">${[0, 1, 2].map((k) => `<i class="${k <= step ? "on" : ""}"></i>`).join("")}</div>`;
    const head = (k, h) => `<div class="logo">${LOGO}홈크루즈</div>${dots}<div class="k rise">${k}</div><h1 class="rise" style="animation-delay:.06s">${h}</h1>`;
    const body = [
      () => head("귀가 등록", "지금 어디에<br>계신가요?") +
        `<div class="rf rise" style="animation-delay:.16s"><div class="sbx"><input class="inp" id="rIn" value="${esc(f.from)}" placeholder="지금 있는 역 검색" autocomplete="off"><div class="sug" hidden></div></div><small id="rErr">서울 지하철역 기준, 근처 가게를 함께 찾아요</small></div>`,
      () => head(`${esc(f.from)}에서 출발`, "어디로<br>갈까요?") +
        `<div class="rf rise" style="animation-delay:.16s"><div class="sbx"><input class="inp" id="rIn" value="${esc(f.home)}" placeholder="내릴 역 검색" autocomplete="off"><div class="sug" hidden></div></div><small id="rErr">역 단위로만 공유해요</small></div>`,
      () => head(`${esc(f.from)}에서 ${esc(f.home)}까지`, "몇 시쯤<br>출발할까요?") +
        `<div class="rf rise" style="animation-delay:.16s"><div class="tsel"><input class="inp tin" id="rT0" value="${F(f.t0)}" inputmode="numeric" maxlength="5" placeholder="01:20" autocomplete="off"><em>부터</em><input class="inp tin" id="rT1" value="${F(f.t1)}" inputmode="numeric" maxlength="5" placeholder="02:40" autocomplete="off"><em>사이</em></div><small id="rErr">지금은 ${F(S.t)}예요. 이 사이에 출발하는 동승만 찾아요</small></div>`,
    ][step]();
    const go = step < 2 ? "다음" : "같은 방향 동승 찾기";
    el.innerHTML = body + `<div class="lbt rise" style="animation-delay:.24s"><button class="btn" id="rBack">${step ? "이전" : "뒤로"}</button><button class="btn p" id="rGo">${go}</button></div>`;
    const tip = $("#rErr").textContent;
    const err = (t) => { const e = $("#rErr"); e.textContent = t; e.style.color = "var(--red)"; };
    // 01:30, 1:30, 130, 0130 모두 받는다. 새벽(0~5시)은 다음 날로 본다
    const tParse = (v) => { const d = (v || "").replace(/[^0-9]/g, ""); if (!d) return NaN; const hh = d.length <= 2 ? +d : +d.slice(0, d.length - 2), mm = d.length <= 2 ? 0 : +d.slice(-2); if (hh > 23 || mm > 59) return NaN; return (hh < 6 ? 1440 : 0) + hh * 60 + mm; };
    $$("#intro .inp").forEach((x) => { x.addEventListener("input", () => { const e = $("#rErr"); e.textContent = tip; e.style.color = ""; }); x.addEventListener("keydown", (e) => { if (e.key === "Enter") $("#rGo").click(); }); });
    $$(".tin").forEach((x) => { x.addEventListener("focus", () => x.select()); x.addEventListener("blur", () => { const m = tParse(x.value); if (!isNaN(m)) x.value = F(m); }); });
    if (step === 0) suggest($("#rIn"), seoulSt(), () => {});
    if (step === 1) suggest($("#rIn"), eng.names, () => {});
    on("#rBack", () => (step ? reg(step - 1) : landing()));
    on("#rGo", () => {
      if (step === 0) {
        const a = ($("#rIn").value || "").trim().replace(/역$/, "");
        if (!seoulSt().includes(a)) return err("서울 지하철역을 골라 주세요");
        f.from = a; return reg(1);
      }
      if (step === 1) {
        const h = ($("#rIn").value || "").trim().replace(/역$/, "");
        if (!eng.st[h]) return err("목록에 있는 역을 골라 주세요");
        if (Engine.km(eng.st[f.from], eng.st[h]) < 3) return err("걸어서 갈 만한 거리예요. 3km 넘는 역을 골라 주세요");
        f.home = h; return reg(2);
      }
      const t0 = tParse($("#rT0").value), t1 = tParse($("#rT1").value);
      if (isNaN(t0) || isNaN(t1)) return err("시각은 01:30처럼 적어 주세요");
      if (t0 < S.t) return err(`지금(${F(S.t)}) 이후로 적어 주세요`);
      if (t1 > T(5, 0)) return err("05:00 전까지로 적어 주세요. 그 뒤엔 첫차가 다녀요");
      if (t1 - t0 < 20) return err("20분 넘게 여유를 잡아 주세요");
      f.t0 = t0; f.t1 = t1;
      const a = f.from, h = f.home;
      HUB = hubOf(a); ITEMS = itemsFor(HUB); drawHub();
      ME.home = h; ME.from = t0; ME.to = t1; RIDERS = genRiders(HUB, h); gCache = {}; S.plan = []; S.added = []; S.joined = false; S.rstep = 1; S.rAnim = true; S.slot = pickDefault();
      start();
    });
  }
  function start() {
    const el = $("#intro"); el.hidden = true; $("#panel").hidden = false; S.tab = "ride"; tabs(); render(true);
    setTimeout(() => tour(0), 1300); pushLoop(6000);
  }

  /* ---------- 시작 ---------- */
  const getJ = (u) => fetch(u).then((r) => r.json());
  Promise.all([getJ("data/net.json"), getJ("data/nbus.json"), getJ("data/night.json").catch(() => null), getJ("data/shops.json").catch(() => null)]).then(([net, nbus, night, shops]) => {
    D.shops = shops;
    Engine = window.SeoulEngine; eng = new Engine(net, nbus, null); D.night = night;
    const q0 = new URLSearchParams(location.search); if (q0.get("home") && eng.st[q0.get("home")]) ME.home = q0.get("home");
    RIDERS = genRiders(HUB, ME.home);   // 기본 예시: 홍대입구 → 수원(혼자면 5만 원대, 같이 타면 1만 6천 원대)
    initMap(); S.slot = pickDefault(); on("#meB", () => profile(ME));
    const q = new URLSearchParams(location.search);
    if (q.get("tab")) S.tab = q.get("tab");
    tabs();
    sndBtn(); if (q.get("intro") === "0") render(true); else { render(false); if (q.get("hook") === "0") landing(); else if (q.get("gate") === "1") gate(); else hookReady(); }
    window.TT = { setHome: (h) => { ME.home = h; RIDERS = genRiders(HUB, h); gCache = {}; S.slot = pickDefault(); const g = groupAt(S.slot); return [h, g.mySolo, g.mine, g.grp.length, F(g.t), g.grp.map((p) => p.home).join("/")]; }, pushShow, pushFeed, S, go, render, groupAt, profile, rideSim, itemSheet, tour, hook, landing, get ITEMS() { return ITEMS; }, get RIDERS() { return RIDERS; }, ME, map: () => map };
  });
  // 모바일 아래 창: 손잡이·머리를 끌어 올리고 내림(놓으면 가까운 높이로 붙음), 손잡이 탭은 단계 전환
  (() => {
    const p = $("#panel"); let d = null, moved = false;
    const mob = () => innerWidth <= 900;
    const snap = (h) => { const H = innerHeight, lv = [150, H * 0.56, H - 84]; let b = 0; lv.forEach((v, i) => { if (Math.abs(v - h) < Math.abs(lv[b] - h)) b = i; }); p.style.height = ""; p.classList.toggle("peek", b === 0); p.classList.toggle("full", b === 2); };
    p.addEventListener("pointerdown", (e) => {
      if (!mob() || !e.target.closest("#grab, .ph, .tabs") || (e.target.closest("button") && !e.target.closest("#grab"))) return;
      d = { y: e.clientY, h: p.getBoundingClientRect().height, id: e.pointerId }; moved = false;
    });
    addEventListener("pointermove", (e) => {
      if (!d || e.pointerId !== d.id) return;
      const dy = d.y - e.clientY; if (!moved && Math.abs(dy) < 6) return;
      if (!moved) { moved = true; p.style.transition = "none"; }
      p.style.height = Math.max(110, Math.min(innerHeight - 60, d.h + dy)) + "px"; e.preventDefault();
    }, { passive: false });
    const up = () => { if (!d) return; if (moved) { p.style.transition = ""; snap(p.getBoundingClientRect().height); } d = null; };
    addEventListener("pointerup", up); addEventListener("pointercancel", up);
    document.addEventListener("click", (e) => {
      if (!e.target.closest("#grab")) return;
      if (moved) { moved = false; return; }
      if (p.classList.contains("peek")) p.classList.remove("peek"); else if (p.classList.contains("full")) { p.classList.remove("full"); p.classList.add("peek"); } else p.classList.add("full");
    });
  })();
})();
