/* 서울땡 계산 엔진 v2 (브라우저·Node 공용)
   - 실제 막차: 역·방향별 막차의 출발역·행선지로 열차 운행 구간을 복원 → 목적지에서 거꾸로 역별 마지막 출발 시각
   - 첫차: 같은 방식으로 앞으로(가장 이른 도착)
   - 막차 이후: 택시(요금표·심야 할증)·심야버스·반딧불이01·따릉이·도보 조합, 동승
   - 2차 장소 추천: 구성원 전원의 출발 기한이 가장 늦은 역
   데이터: net.json(서울 열린데이터광장 OA-15492 + OSM 노선 순서·좌표), nbus.json(OA-12913), geo.json(N버스 경로·따릉이, 있으면)
   시각 단위는 분(0시 기준, 자정 이후는 1440 이상). */
(function (G) {
  "use strict";
  const INF = 1e9, XFER = 5, WALK = 70 /* m/분 */, BIKE = 200 /* m/분 */;
  const A21 = { ref: "심야 A21", label: "심야 자율주행버스", mode: "auto", linear: true, stops: ["합정", "홍대입구", "신촌", "아현", "서대문", "광화문", "종각", "종로3가", "종로5가", "동대문"], from: 23 * 60 + 30, to: 29 * 60 + 10, wait: 20, fare: 2500, kmh: 22 };
  const FIREFLY = { label: "반딧불이01", mode: "firefly", ref: "반딧불이01", stops: ["강남", "서울역", "명동", "동대문역사문화공원", "광화문", "홍대입구"], from: 23 * 60 + 20, to: 26 * 60 + 10, wait: 12, fare: 3000, kmh: 20 };
  const NBUS = { from: 23 * 60 + 40, to: 28 * 60, wait: 15, fare: 2500, kmh: 24 };
  const LINE_COLOR = { 1: "#3D6FD9", 2: "#2DB34A", 3: "#F4812A", 4: "#31A8E0", 5: "#9A5BE0", 6: "#C9772E", 7: "#8A9A2C", 9: "#C9A53B" };

  function km(a, b) {
    const R = 6371, t = Math.PI / 180;
    const dl = (b.lat - a.lat) * t, dn = (b.lon - a.lon) * t;
    const h = Math.sin(dl / 2) ** 2 + Math.cos(a.lat * t) * Math.cos(b.lat * t) * Math.sin(dn / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  // 서울 중형택시(2023. 2. 개정): 기본 1.6km 4,800원, 131m당 100원 / 22~23시·02~04시 20%, 23~02시 40% 할증
  function taxiFare(roadKm, t, out) {
    const h = ((t / 60) % 24 + 24) % 24;
    let base = 4800, unit = 100, tag = "", rate = 0;
    if (h >= 23 || h < 2) { base = 6700; unit = 140; tag = "심야 할증 40%"; rate = 40; }
    else if (h >= 22 || h < 4) { base = 5800; unit = 120; tag = "심야 할증 20%"; rate = 20; }
    const extra = Math.max(0, roadKm * 1000 - 1600), units = Math.ceil(extra / 131);
    // 시계외 할증 20%: 사업구역 밖을 달린 구간은 100원당 20원을 더한다(심야와 겹쳐도 60%까지)
    const uo = out > 0.05 ? Math.round(units * out) : 0;
    if (uo) tag += (tag ? " · " : "") + "시계외 할증 20%";
    return { fare: Math.round((base + units * unit + uo * 20) / 10) * 10, tag, rate, out: uo > 0 };
  }
  // 수도권 지하철 교통카드: 10km까지 1,550원, 50km까지 5km마다 100원, 이후 8km마다 100원
  function subwayFare(k) {
    let f = 1550;
    if (k > 10) f += Math.ceil((Math.min(k, 50) - 10) / 5) * 100;
    if (k > 50) f += Math.ceil((k - 50) / 8) * 100;
    return f;
  }

  function Engine(net, nbus, geo) {
    this.st = net.stations;
    this.names = Object.keys(net.stations);
    this.idx = {}; this.names.forEach((n, i) => (this.idx[n] = i));
    this.rels = net.rels.map((r, ri) => {
      const n = r.stops.length, stops = r.circ ? r.stops.concat(r.stops) : r.stops;
      const cum = [0];
      for (let i = 0; i < stops.length - 1; i++) cum.push(cum[i] + (r.tt[i % r.tt.length] || 2));
      return Object.assign({}, r, { ri, n, stops, cum, color: LINE_COLOR[r.line] || "#888", _A: {}, _F: {} });
    });
    this.multi = this.names.filter((n) => this.lines(n).length > 1);
    this.roadCache = Object.assign({}, (typeof window !== "undefined" && window.ROADS_SEED) || {});
    this.matrix = {};
    this._latest = {};
    this.setBus(nbus, geo);
    this.bikes = (geo && geo.bikes) || [];
    this.gb = []; this.seoul = null; this.places = [];
  }
  const P = Engine.prototype;
  P.lines = function (s) { return (this.st[s] && this.st[s].lines) || []; };
  P.dist = function (a, b) { return km(this.st[a], this.st[b]); };
  P.nearestStation = function (pt, onlyData) {
    let best = null, bd = 1e9;
    for (const n of this.names) { if (onlyData && !this.st[n].data) continue; const d = km(pt, this.st[n]); if (d < bd) { bd = d; best = n; } }
    return { name: best, km: bd };
  };

  /* ---------- 심야버스 노선: geo.json(정류장 순서·좌표)이 있으면 그것을, 없으면 경유 역 목록 ---------- */
  P.setBus = function (nbus, geo) {
    const self = this, out = [];
    if (geo && geo.nbus && geo.nbus.length) {
      for (const b of geo.nbus) {
        const stops = (b.stops || []).filter((s) => s.lat);
        if (stops.length < 2) continue;
        const cum = [0];
        for (let i = 1; i < stops.length; i++) cum.push(cum[i - 1] + km(stops[i - 1], stops[i]) * 1.08);
        out.push({ ref: b.ref, name: b.name || b.ref, stops, cum, ordered: true, coords: b.coords || stops.map((s) => [s.lat, s.lon]), approx: !!b.approx });
      }
    }
    const have = new Set(out.map((b) => b.ref));
    for (const b of nbus || []) {
      if (have.has(b.ref)) continue;
      const stops = b.stations.filter((n) => self.st[n]).map((n) => ({ name: n + "역", lat: self.st[n].lat, lon: self.st[n].lon }));
      out.push({ ref: b.ref, name: b.name, stops, ordered: false, coords: null, approx: true });
    }
    this.bus = out;
  };

  /* ---------- 노선별 '그 역에서 저 역까지 가는 가장 늦은/이른 열차' 표 ---------- */
  function tableA(R, dow) {
    if (R._A[dow]) return R._A[dow];
    const n = R.stops.length, A = new Float32Array(n * n).fill(-INF);
    for (const [i, tm, o, e] of R.rows[dow] || []) {
      for (let s = o; s < e; s++) {
        const v = tm + R.cum[s] - R.cum[i];
        for (let t = s + 1; t <= e; t++) if (v > A[s * n + t]) A[s * n + t] = v;
      }
    }
    return (R._A[dow] = A);
  }
  function tableF(R, dow) {
    if (R._F[dow]) return R._F[dow];
    const n = R.stops.length, F = new Float32Array(n * n).fill(INF);
    for (const [i, tm, o, e] of (R.first && R.first[dow]) || []) {
      for (let s = o; s < e; s++) {
        const v = tm + R.cum[s] - R.cum[i];
        for (let t = s + 1; t <= e; t++) if (v < F[s * n + t]) F[s * n + t] = v;
      }
    }
    return (R._F[dow] = F);
  }

  /* ---------- 목적지까지 각 역(호선별)에서 출발할 수 있는 마지막 시각 ---------- */
  P.latest = function (dest, dow) {
    const key = dest + "|" + dow;
    if (this._latest[key]) return this._latest[key];
    const L = {}, via = {};
    for (const l of this.lines(dest)) L[dest + "|" + l] = INF;
    for (let it = 0; it < 10; it++) {
      let changed = false;
      for (const R of this.rels) {
        const A = tableA(R, dow), n = R.stops.length, span = R.circ ? R.n - 1 : n;
        for (let t = 1; t < n; t++) {
          const Lt = L[R.stops[t] + "|" + R.line];
          if (Lt === undefined) continue;
          for (let s = Math.max(0, t - span); s < t; s++) {
            const a = A[s * n + t];
            if (a <= -INF / 2 || R.stops[s] === R.stops[t]) continue;
            const ride = R.cum[t] - R.cum[s];
            const cand = Math.min(a, Lt - ride);
            const k = R.stops[s] + "|" + R.line;
            if (cand > (L[k] === undefined ? -INF : L[k]) + 1e-6) { L[k] = cand; via[k] = { ri: R.ri, s, t, dep: cand, arr: cand + ride }; changed = true; }
          }
        }
      }
      for (const name of this.multi) {
        if (name === dest) continue;
        const ls = this.lines(name);
        for (const a of ls) for (const b of ls) {
          if (a === b) continue;
          const kb = name + "|" + b, ka = name + "|" + a;
          if (L[kb] === undefined) continue;
          const cand = L[kb] - XFER;
          if (cand > (L[ka] === undefined ? -INF : L[ka]) + 1e-6) { L[ka] = cand; via[ka] = { xfer: b }; changed = true; }
        }
      }
      if (!changed) break;
    }
    return (this._latest[key] = { L, via });
  };

  function mergeLegs(legs) {
    for (let i = legs.length - 1; i > 0; i--) {  // 같은 호선 이어 타기는 한 구간으로
      const a = legs[i - 1], b = legs[i];
      if (a.line === b.line && a.to === b.from && b.dep - a.arr < 1) { a.to = b.to; a.arr = b.arr; a.stops += b.stops; a.path = a.path.concat(b.path.slice(1)); legs.splice(i, 1); }
    }
    return legs;
  }
  P.pathKm = function (legs) { let p = 0; for (const g of legs) for (let i = 1; i < g.path.length; i++) p += this.dist(g.path[i - 1], g.path[i]) * 1.08; return p; };

  // 출발역 → 도착역 지하철 막차 경로
  P.subway = function (origin, dest, dow) {
    dow = dow || "1";
    if (origin === dest) return { dep: INF, legs: [], ride: 0, fare: 0, km: 0 };
    const { L, via } = this.latest(dest, dow);
    let bestK = null;
    for (const l of this.lines(origin)) { const k = origin + "|" + l; if (L[k] !== undefined && (bestK === null || L[k] > L[bestK])) bestK = k; }
    if (!bestK) return null;
    const legs = []; let k = bestK, guard = 0;
    while (k && !k.startsWith(dest + "|") && guard++ < 24) {
      const v = via[k]; if (!v) break;
      if (v.xfer) { k = k.split("|")[0] + "|" + v.xfer; continue; }
      const R = this.rels[v.ri];
      legs.push({ mode: "subway", line: R.line, color: R.color, from: R.stops[v.s], to: R.stops[v.t], dep: v.dep, arr: v.arr, stops: v.t - v.s, ri: v.ri, s: v.s, t: v.t, path: R.stops.slice(v.s, v.t + 1) });
      k = R.stops[v.t] + "|" + R.line;
    }
    if (!legs.length) return null;
    mergeLegs(legs);
    // 시각표 막차: 첫 구간 방향으로 출발역에서 가장 늦게 떠나는 열차(행선지 무관)
    const f = legs[0], R = this.rels[f.ri];
    let naive = null;
    for (const [i, tm, o, e] of R.rows[dow] || []) {
      if (i === f.s && (!naive || tm > naive.t)) naive = { t: tm, term: R.stops[e], reaches: e >= f.t };
    }
    const ride = legs[legs.length - 1].arr - legs[0].dep, path = this.pathKm(legs);
    return { dep: L[bestK], legs, ride, naive, fare: subwayFare(path), km: path, arr: legs[legs.length - 1].arr };
  };

  /* ---------- 첫차: origin에서 t0 이후 가장 이른 도착(첫차 운행 구간 기준) ---------- */
  P.firstTrain = function (origin, dest, dow, t0) {
    dow = dow || "1"; t0 = t0 || 0;
    if (origin === dest) return null;
    const E = {}, via = {};
    for (const l of this.lines(origin)) E[origin + "|" + l] = t0;
    for (let it = 0; it < 10; it++) {
      let changed = false;
      for (const R of this.rels) {
        const F = tableF(R, dow), n = R.stops.length, span = R.circ ? R.n - 1 : n;
        for (let s = 0; s < n - 1; s++) {
          const Es = E[R.stops[s] + "|" + R.line];
          if (Es === undefined) continue;
          for (let t = s + 1; t < Math.min(n, s + span + 1); t++) {
            const f = F[s * n + t];
            if (f >= INF / 2 || R.stops[s] === R.stops[t]) continue;
            const dep = Math.max(Es, f), arr = dep + R.cum[t] - R.cum[s];
            const k = R.stops[t] + "|" + R.line;
            if (arr < (E[k] === undefined ? INF : E[k]) - 1e-6) { E[k] = arr; via[k] = { ri: R.ri, s, t, dep, arr }; changed = true; }
          }
        }
      }
      for (const name of this.multi) {
        if (name === origin) continue;
        const ls = this.lines(name);
        for (const a of ls) for (const b of ls) {
          if (a === b) continue;
          const ka = name + "|" + a, kb = name + "|" + b;
          if (E[ka] === undefined) continue;
          const cand = E[ka] + XFER;
          if (cand < (E[kb] === undefined ? INF : E[kb]) - 1e-6) { E[kb] = cand; via[kb] = { xfer: a }; changed = true; }
        }
      }
      if (!changed) break;
    }
    let bestK = null;
    for (const l of this.lines(dest)) { const k = dest + "|" + l; if (E[k] !== undefined && (bestK === null || E[k] < E[bestK])) bestK = k; }
    if (!bestK) return null;
    const legs = []; let k = bestK, guard = 0;
    while (k && guard++ < 24) {
      const v = via[k]; if (!v) break;
      if (v.xfer) { k = k.split("|")[0] + "|" + v.xfer; continue; }
      const R = this.rels[v.ri];
      legs.unshift({ mode: "subway", line: R.line, color: R.color, from: R.stops[v.s], to: R.stops[v.t], dep: v.dep, arr: v.arr, stops: v.t - v.s, ri: v.ri, s: v.s, t: v.t, path: R.stops.slice(v.s, v.t + 1) });
      if (R.stops[v.s] === origin) break;
      k = R.stops[v.s] + "|" + R.line;
    }
    if (!legs.length) return null;
    mergeLegs(legs);
    const path = this.pathKm(legs);
    return { dep: legs[0].dep, arr: E[bestK], legs, fare: subwayFare(path), km: path };
  };

  /* ---------- 전 역 막차 행렬(사전 계산): M[o*n+d] = o역에서 d역으로 가는 마지막 승강장 출발 시각(분), 없으면 -1 ---------- */
  P.setMatrix = function (dow, i16) { this.matrix[dow] = i16; };
  P.buildMatrix = function (dow) {
    const n = this.names.length, M = new Int16Array(n * n).fill(-1);
    for (let d = 0; d < n; d++) {
      const { L } = this.latest(this.names[d], dow);
      for (let o = 0; o < n; o++) {
        if (o === d) { M[o * n + d] = 32000; continue; }
        let best = -INF;
        for (const l of this.lines(this.names[o])) { const v = L[this.names[o] + "|" + l]; if (v !== undefined && v > best) best = v; }
        if (best > -INF / 2) M[o * n + d] = Math.min(32000, Math.floor(best));
      }
      delete this._latest[this.names[d] + "|" + dow];
    }
    return (this.matrix[dow] = M);
  };
  P.lastTo = function (origin, dest, dow) {
    const M = this.matrix[dow || "1"]; if (!M) return null;
    if (this.idx[origin] === undefined || this.idx[dest] === undefined) return null;
    const v = M[this.idx[origin] * this.names.length + this.idx[dest]];
    return v < 0 ? null : v;
  };
  // origin에서 각 역으로 가는 마지막 출발 시각 배열(역 순서 = names)
  P.reachRow = function (origin, dow) {
    const M = this.matrix[dow || "1"]; if (!M) return null;
    const n = this.names.length, o = this.idx[origin];
    return M.subarray(o * n, o * n + n);
  };
  // 2차 장소 추천: 구성원 집(역) 전원의 출발 기한이 가장 늦은 역
  P.venueRank = function (homes, dow, walk, cands) {
    const M = this.matrix[dow || "1"]; if (!M) return [];
    const n = this.names.length, out = [];
    for (const v of cands || this.names) {
      const o = this.idx[v]; if (o === undefined) continue;
      let grp = INF, who = null; const each = [];
      for (const h of homes) {
        const d = this.idx[h]; let dl;
        if (d === undefined) { each.push(INF); continue; }
        if (h === v || (km(this.st[h], this.st[v]) * 1300) / WALK <= 35) dl = INF;
        else { const x = M[o * n + d]; dl = x < 0 ? -INF : x - walk; }
        each.push(dl); if (dl < grp) { grp = dl; who = h; }
      }
      out.push({ name: v, deadline: grp, who, each });
    }
    return out.sort((a, b) => b.deadline - a.deadline);
  };

  /* ---------- 막차 열차(지도 애니메이션용) ---------- */
  P.trains = function (dow) {
    const out = [];
    for (const R of this.rels) {
      const seen = [];
      for (const [i, tm, o, e] of R.rows[dow] || []) {
        const t0 = tm - (R.cum[i] - R.cum[o]);
        if (seen.some((x) => x.o === o && x.e === e && Math.abs(x.t0 - t0) < 2.5)) continue;
        const tr = { ri: R.ri, line: R.line, color: R.color, o, e, t0, t1: t0 + R.cum[e] - R.cum[o], from: R.stops[o], term: R.stops[e] };
        seen.push(tr); out.push(tr);
      }
    }
    return out;
  };
  P.trainPos = function (tr, t) {
    if (t < tr.t0 || t > tr.t1) return null;
    const R = this.rels[tr.ri]; let k = tr.o;
    const rel = (t - tr.t0) / (tr.k || 1) + R.cum[tr.o];
    while (k < tr.e && R.cum[k + 1] < rel) k++;
    if (k >= tr.e) { const s = this.st[R.stops[tr.e]]; return { lat: s.lat, lon: s.lon, next: R.stops[tr.e] }; }
    const a = this.st[R.stops[k]], b = this.st[R.stops[k + 1]];
    const seg = R.cum[k + 1] - R.cum[k];
    let f = (rel - R.cum[k]) / seg; f = Math.min(1, Math.max(0, (f - 0.15) / 0.7));
    return { lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f, next: R.stops[k + 1] };
  };
  // 역 시각표: 그 역의 방향별 막차(행선지 포함)
  P.board = function (station, dow) {
    const out = [], seen = new Set();
    for (const R of this.rels) {
      for (let i0 = 0; i0 < R.n; i0++) {
        if (R.stops[i0] !== station) continue;
        let last = null;
        for (const [i, tm, o, e] of R.rows[dow] || []) if (i === i0 || (R.circ && i === i0 + R.n)) { if (!last || tm > last.t) last = { t: tm, term: R.stops[e] }; }
        if (!last) continue;
        const next = R.stops[i0 + 1]; if (!next || next === station) continue;
        const end = R.circ ? null : R.stops[R.stops.length - 1];
        const k = R.line + "|" + next + "|" + Math.round(last.t) + "|" + last.term;
        if (seen.has(k)) continue; seen.add(k);
        out.push({ line: R.line, color: R.color, dir: next, t: last.t, term: last.term, end, toEnd: R.circ ? last.term === station : last.term === end });
      }
    }
    // 같은 호선·방향은 가장 늦은 것만
    const best = {};
    for (const b of out) { const k = b.line + "|" + b.dir; if (!best[k] || b.t > best[k].t) best[k] = b; }
    return Object.values(best).sort((a, b) => a.line.localeCompare(b.line) || a.t - b.t);
  };

  /* ---------- 도로 거리(택시): 실제 경로(OSRM)가 캐시에 있으면 그 값, 없으면 직선×1.3 ---------- */
  const rkey = (a, b) => a.lat.toFixed(4) + "," + a.lon.toFixed(4) + ">" + b.lat.toFixed(4) + "," + b.lon.toFixed(4);
  P.road = function (a, b) {
    const c = this.roadCache[rkey(a, b)];
    if (c) return c;
    const k = km(a, b) * 1.3;
    return { km: k, min: (k / 28) * 60, est: true };
  };
  P.setRoad = function (a, b, v) { this.roadCache[rkey(a, b)] = v; };

  /* ---------- 심야 택시 호출 대기(추정): 그 역 상권의 심야 결제 규모(0~1) × 시간대 × 요일 ---------- */
  P.setDemand = function (d) { this.demand = d || {}; };
  P.taxiWait = function (place, t, dow) {
    const nm = typeof place === "string" ? place : this.nearestStation(place).name;
    const idx = (this.demand && this.demand[nm]) || 0, h = (((t / 60) % 24) + 24) % 24;
    const peak = h >= 23.5 || h < 1.5 ? 1 : h >= 22.5 ? 0.6 + (h - 22.5) * 0.4 : h >= 21 ? 0.3 : h < 2.5 ? 1 - (h - 1.5) * 0.5 : h < 4 ? 0.35 : 0.12;
    const day = dow === "2" ? 1 : dow === "3" ? 0.55 : 0.8;
    const min = Math.round(4 + 24 * Math.pow(idx, 1.6) * peak * day);
    return { min, idx, level: min >= 18 ? 3 : min >= 11 ? 2 : min >= 7 ? 1 : 0 };
  };

  /* ---------- 전 열차 시간표(tt_*.json): [ri, o, e, t0, t1, 급행, 실제 종착 인덱스(조각일 때)] ---------- */
  P.setTimetable = function (dow, tt) {
    this.tt = this.tt || {};
    this.tt[dow] = (tt.trains || []).map((a) => { const R = this.rels[a[0]]; if (!R || a[2] >= R.stops.length || a[1] >= a[2]) return null; const span = R.cum[a[2]] - R.cum[a[1]]; const end = a[6] != null && a[6] < R.stops.length ? a[6] : a[2]; return { ri: a[0], line: R.line, color: R.color, o: a[1], e: a[2], end, t0: a[3], t1: a[4], k: span > 0 ? (a[4] - a[3]) / span : 1, exp: !!a[5], from: R.stops[a[1]], term: R.stops[end] }; }).filter(Boolean);
    this.ttMeta = this.ttMeta || {}; this.ttMeta[dow] = { source: tt.source, collected: tt.collected };
  };
  // 그 역에서 t 이후 떠나는 열차(방향별 가까운 순)
  P.nextTrains = function (station, dow, t, n) {
    const out = []; if (!this.tt || !this.tt[dow]) return out;
    for (const tr of this.tt[dow]) {
      if (tr.t1 < t) continue;
      const R = this.rels[tr.ri];
      for (let i = tr.o; i < tr.e; i++) if (R.stops[i] === station) { const at = tr.t0 + (R.cum[i] - R.cum[tr.o]) * tr.k; if (at >= t) out.push({ t: at, line: R.line, color: R.color, term: tr.term, dir: R.stops[i + 1], exp: tr.exp }); break; }
    }
    return out.sort((a, b) => a.t - b.t).slice(0, n || 6);
  };

  function lastMile(d) {  // 내린 곳 → 집(직선 km)
    const m = d * 1300;
    if (m <= 80) return { mode: "none", min: 0, fare: 0 };
    if (m <= 900) return { mode: "walk", min: Math.round(m / WALK), fare: 0, text: "도보 " + Math.round(m / WALK) + "분" };
    if (m <= 4500) return { mode: "bike", min: Math.round(m / BIKE) + 3, fare: 1000, text: "따릉이 " + (Math.round(m / BIKE) + 3) + "분" };
    return null;
  }
  function clean(s) { return String(s || "").replace(/\(.*?\)/g, "").split(".")[0].replace(/\s+/g, "").slice(0, 14); }
  function sliceLine(coords, a, b) {
    const near = (p) => { let bi = 0, bd = 1e9; coords.forEach((c, i) => { const d = (c[0] - p.lat) ** 2 + (c[1] - p.lon) ** 2; if (d < bd) { bd = d; bi = i; } }); return bi; };
    const i = near(a), j = near(b);
    // 정류장 좌표와 노선 선이 조금 어긋나 있어도 앞뒤 구간과 이어지도록 양 끝에 정류장 좌표를 붙인다
    const mid = j < i ? coords.slice(j, i + 1).reverse() : coords.slice(i, j + 1);
    return [[a.lat, a.lon]].concat(mid, [[b.lat, b.lon]]);
  }

  // 노선 b 하나에서: from(좌표) 근처에서 타서 to(좌표) 근처에서 내리는 구간
  P.busLegOn = function (b, from, to, t0, opt) {
    opt = opt || {};
    const maxWalk = opt.maxWalk || 0.75, maxEnd = opt.maxEnd || 3.4;
    let bi = opt.bi === undefined ? -1 : opt.bi, bd = bi >= 0 ? km(from, b.stops[bi]) : 1e9;
    if (bi < 0) b.stops.forEach((s, i) => { const d = km(from, s); if (d < bd) { bd = d; bi = i; } });
    if (bd > maxWalk) return null;
    const walkIn = Math.round((bd * 1300) / WALK);
    let best = null;
    for (let j = 0; j < b.stops.length; j++) {
      if (j === bi || (b.ordered && j < bi)) continue;
      const s = b.stops[j], dh = km(s, to); if (dh > maxEnd) continue;
      const lm = lastMile(dh); if (!lm) continue;
      const rideKm = b.ordered ? b.cum[j] - b.cum[bi] : km(b.stops[bi], s) * 1.4;
      const ride = (rideKm / NBUS.kmh) * 60 + (b.ordered ? (j - bi) * 0.3 : 0);
      const score = ride + lm.min * 1.5 + lm.fare / 150;
      if (!best || score < best.score) best = { j, ride, lm, score };
    }
    if (!best) return null;
    let tb = Math.max(t0 + walkIn, NBUS.from);
    if (tb > NBUS.to) return null;
    tb += NBUS.wait;
    const S = b.stops[bi], T = b.stops[best.j], legs = [];
    if (walkIn >= 2 && !opt.noWalkIn) legs.push({ mode: "walk", text: "도보 " + walkIn + "분", from, to: S, min: walkIn, toName: clean(S.name) });
    const geom = b.ordered && b.coords ? sliceLine(b.coords, S, T) : [[S.lat, S.lon], [T.lat, T.lon]];
    legs.push({ mode: "nbus", ref: b.ref, text: b.ref + " " + clean(S.name) + "→" + clean(T.name), from: S, to: T, dep: tb, arr: tb + best.ride, geom, approx: b.approx || !b.ordered, stops: b.ordered ? best.j - bi : null, fromName: clean(S.name), toName: clean(T.name) });
    if (best.lm.mode !== "none") legs.push({ mode: best.lm.mode, text: best.lm.text, from: T, to, min: best.lm.min });
    return { legs, arr: tb + best.ride + best.lm.min, fare: NBUS.fare + best.lm.fare, ref: b.ref };
  };
  P.busLegs = function (from, to, t0, opt) {
    const res = [];
    for (const b of this.bus) { const r = this.busLegOn(b, from, to, t0, opt); if (r) res.push(r); }
    return res;
  };

  // 모임 장소를 x에 나설 때 쓸 수 있는 귀가 방법 전부. origin·home은 역 이름, opt.from은 모임 장소 좌표(없으면 역)
  P.options = function (origin, home, x, opt) {
    const o = Object.assign({ walk: 7, dow: "1", bike: true }, opt || {});
    const out = [], OS = this.st[origin], O = o.from || OS, H = this.st[home];
    const at = x + o.walk;
    const sw = this.subway(origin, home, o.dow);
    if (sw && sw.legs.length && at <= sw.dep) {
      const wait = Math.min(6, sw.dep - at), shift = at + wait - sw.legs[0].dep;
      const legs = [{ mode: "walk", text: "도보 " + o.walk + "분", from: O, to: OS, min: o.walk, toName: origin + "역" }].concat(sw.legs.map((g) => Object.assign({}, g, { dep: g.dep + shift, arr: g.arr + shift, text: g.line + "호선 " + g.from + "→" + g.to })));
      out.push({ kind: "subway", label: "지하철", legs, arr: at + wait + sw.ride, fare: sw.fare });
    }
    const rd = this.road(O, H), tx = taxiFare(rd.km, x, this.outShare(O, H)), dOH0 = km(O, H), tw = this.taxiWait(o.from ? O : origin, x, o.dow);
    out.push({ kind: "taxi", label: "택시", legs: [{ mode: "taxi", text: "택시 " + rd.km.toFixed(1) + "km", from: O, to: H, km: rd.km, geom: rd.geom, min: Math.round(rd.min), wait: tw.min }], arr: x + tw.min + rd.min, fare: tx.fare, note: tx.tag, est: !!rd.est, hail: tw });
    // 택시가 덜 붐비는 가까운 역까지 걸어가서 호출
    if (tw.min >= 9) {
      let bestC = null;
      for (const nm of this.names) {
        const S = this.st[nm], dk = km(O, S); if (dk > 1.3 || nm === origin || dk < 0.25) continue;
        const wk = Math.round((dk * 1300) / WALK), w2 = this.taxiWait(nm, x + wk, o.dow).min, r2 = this.road(S, H), arr2 = x + wk + w2 + r2.min;
        if (w2 <= tw.min - 5 && arr2 < x + tw.min + rd.min - 2 && (!bestC || arr2 < bestC.arr)) bestC = { nm, S, wk, w2, r2, arr: arr2 };
      }
      if (bestC) { const f = taxiFare(bestC.r2.km, x + bestC.wk, this.outShare(bestC.S, H)); out.push({ kind: "taxi2", label: "걸어가서 택시", legs: [{ mode: "walk", text: "도보 " + bestC.wk + "분", from: O, to: bestC.S, min: bestC.wk, toName: bestC.nm + "역 쪽" }, { mode: "taxi", text: "택시 " + bestC.r2.km.toFixed(1) + "km", from: bestC.S, to: H, km: bestC.r2.km, geom: bestC.r2.geom, min: Math.round(bestC.r2.min), wait: bestC.w2 }], arr: bestC.arr, fare: f.fare, note: "호출 대기 " + tw.min + "분→" + bestC.w2 + "분" }); }
    }
    for (const r of this.busLegs(O, H, x)) out.push({ kind: "nbus", label: "심야버스", legs: r.legs, arr: r.arr, fare: r.fare });
    // 반딧불이01(순환 가정)·심야 자율주행버스 A21(합정~동대문 왕복)
    for (const SP of [FIREFLY, A21]) {
      const FS = SP.stops.filter((s) => this.st[s]);
      let fi = -1, fd = 1.0; FS.forEach((s, i) => { const d = km(O, this.st[s]); if (d <= fd) { fd = d; fi = i; } });
      if (fi < 0 || at > SP.to) continue;
      const tb = Math.max(x + Math.round((fd * 1300) / WALK), SP.from) + SP.wait, N = FS.length;
      for (const dir of SP.linear ? [1, -1] : [1]) {
        let t2 = tb;
        for (let j = 1; j < N; j++) {
          const ia = fi + dir * (j - 1), ib = fi + dir * j;
          if (SP.linear && (ib < 0 || ib >= N)) break;
          const p0 = this.st[FS[((ia % N) + N) % N]], s2n = FS[((ib % N) + N) % N], s2 = this.st[s2n];
          t2 += ((km(p0, s2) * 1.4) / SP.kmh) * 60 + 2;
          if (km(s2, H) > dOH0 * 0.95) continue;
          const pre = [{ mode: SP.mode, ref: SP.ref, text: SP.ref + " " + FS[fi] + "→" + s2n, from: this.st[FS[fi]], to: s2, dep: tb, arr: t2, fromName: FS[fi], toName: s2n }];
          const lm = lastMile(km(s2, H));
          if (lm) out.push({ kind: SP.mode, label: SP.label, legs: lm.mode === "none" ? pre : pre.concat([{ mode: lm.mode, text: lm.text, from: s2, to: H, min: lm.min }]), arr: t2 + lm.min, fare: SP.fare + lm.fare });
          for (const r of this.busLegs(s2, H, t2, { maxWalk: 0.5 })) out.push({ kind: SP.mode, label: SP.label + "+심야버스", legs: pre.concat(r.legs), arr: r.arr, fare: SP.fare + r.fare });
          const r2 = this.road(s2, H), t3 = taxiFare(r2.km, t2, this.outShare(s2, H)), w2 = this.taxiWait(s2n, t2, o.dow).min;
          if (r2.km < rd.km * 0.8 && r2.km > 0.8) out.push({ kind: SP.mode, label: SP.label + "+택시", legs: pre.concat([{ mode: "taxi", text: "택시 " + r2.km.toFixed(1) + "km", from: s2, to: H, km: r2.km, geom: r2.geom, min: Math.round(r2.min), wait: w2 }]), arr: t2 + w2 + r2.min, fare: SP.fare + t3.fare });
        }
      }
    }
    // 아직 다니는 지하철로 집 쪽 가장 가까운 역까지 간 뒤 택시·심야버스·따릉이
    const M = this.matrix[o.dow];
    if (M && !out.some((r) => r.kind === "subway")) {
      const n = this.names.length, oi = this.idx[origin], c = [];
      for (let s = 0; s < n; s++) { const v = M[oi * n + s]; if (s === oi || v < 0 || v >= 32000 || v < at) continue; const d = km(this.st[this.names[s]], H); if (d < dOH0 * 0.7) c.push([d, s]); }
      c.sort((p, q) => p[0] - q[0]);
      for (const [d, s] of c.slice(0, 3)) {
        const nm = this.names[s], s2 = this.subway(origin, nm, o.dow); if (!s2 || !s2.legs.length) continue;
        const wait = Math.min(6, Math.max(0, s2.dep - at)), shift = at + wait - s2.legs[0].dep, t2 = at + wait + s2.ride, S = this.st[nm];
        const pre = [{ mode: "walk", text: "도보 " + o.walk + "분", from: O, to: OS, min: o.walk, toName: origin + "역" }].concat(s2.legs.map((g) => Object.assign({}, g, { dep: g.dep + shift, arr: g.arr + shift, text: g.line + "호선 " + g.from + "→" + g.to })));
        const lm = lastMile(d);
        if (lm && lm.mode !== "none") out.push({ kind: "submix", label: "지하철+" + (lm.mode === "walk" ? "도보" : "따릉이"), legs: pre.concat([{ mode: lm.mode, text: lm.text, from: S, to: H, min: lm.min }]), arr: t2 + lm.min, fare: s2.fare + lm.fare });
        const r2 = this.road(S, H), w2 = this.taxiWait(nm, t2, o.dow).min, f2 = taxiFare(r2.km, t2, this.outShare(S, H));
        out.push({ kind: "submix", label: "지하철+택시", legs: pre.concat([{ mode: "taxi", text: "택시 " + r2.km.toFixed(1) + "km", from: S, to: H, km: r2.km, geom: r2.geom, min: Math.round(r2.min), wait: w2 }]), arr: t2 + w2 + r2.min, fare: s2.fare + f2.fare });
        for (const r of this.busLegs(S, H, t2, { maxWalk: 0.5 })) out.push({ kind: "submix", label: "지하철+심야버스", legs: pre.concat(r.legs), arr: r.arr, fare: s2.fare + r.fare });
      }
    }
    // 택시 일부 + 심야버스: 집 쪽으로 가는 노선의 정류장까지 택시
    const seenMix = new Set(), dOH = dOH0;
    for (const b of this.bus) {
      let cnt = 0;
      for (let si = 0; si < b.stops.length && cnt < 5; si += b.ordered ? 3 : 1) {
        const S = b.stops[si], k1 = km(O, S) * 1.3;
        if (k1 < 1.5 || k1 > rd.km * 0.7 || km(S, H) > dOH * 0.92) continue;
        const key = b.ref + "|" + Math.round(k1);
        if (seenMix.has(key)) continue; seenMix.add(key);
        const f1 = taxiFare(k1, x), m1 = (k1 / 28) * 60, t1 = x + tw.min + m1;
        const r = this.busLegOn(b, S, H, t1, { bi: si, noWalkIn: true });
        if (!r) continue;
        out.push({ kind: "mix", label: "택시+심야버스", legs: [{ mode: "taxi", text: "택시 " + k1.toFixed(1) + "km", from: O, to: S, km: k1, min: Math.round(m1), wait: tw.min, toName: clean(S.name) }].concat(r.legs), arr: r.arr, fare: f1.fare + r.fare });
        cnt++;
      }
    }
    // 가까운 다른 역은 막차가 더 늦을 수 있다: 걸어가거나 따릉이로 옮겨서 지하철
    const SWC = this._swc || (this._swc = {}), subTo = (nm) => { const k = nm + "|" + home + "|" + o.dow; return SWC[k] !== undefined ? SWC[k] : (SWC[k] = this.subway(nm, home, o.dow) || null); };
    if (!out.some((r) => r.kind === "subway")) {
      const cs = [];
      for (const nm of this.names) { const dk = km(O, this.st[nm]) * 1.3; if (nm === origin || nm === home || dk < 0.4 || dk > 4) continue; cs.push([dk, nm]); }
      cs.sort((p, q) => p[0] - q[0]);
      let nW = 0, nB = 0;
      for (const [dk, nm] of cs.slice(0, 16)) {
        const bike = dk > 1.2; if (bike ? !o.bike || nB >= 2 : nW >= 2) continue;
        const mv = bike ? Math.round((dk * 1000) / BIKE) + 4 : Math.round((dk * 1000) / WALK), a2 = x + mv;
        const s2 = subTo(nm); if (!s2 || !s2.legs.length || a2 > s2.dep) continue;
        const wait = Math.min(6, s2.dep - a2), shift = a2 + wait - s2.legs[0].dep, S = this.st[nm];
        const legs = [{ mode: bike ? "bike" : "walk", text: (bike ? "따릉이 " : "도보 ") + mv + "분", from: O, to: S, min: mv, toName: nm + "역" }].concat(s2.legs.map((g) => Object.assign({}, g, { dep: g.dep + shift, arr: g.arr + shift, text: g.line + "호선 " + g.from + "→" + g.to })));
        out.push({ kind: "submix", label: bike ? "따릉이+지하철" : "걸어가서 지하철", legs, arr: a2 + wait + s2.ride, fare: s2.fare + (bike ? 1000 : 0) });
        if (bike) nB++; else nW++;
      }
    }
    // 따릉이로 조금 먼 정류장까지 가서 심야버스
    if (o.bike) for (const b of this.bus) {
      let best = null;
      for (let si = 0; si < b.stops.length; si += b.ordered ? 2 : 1) {
        const S = b.stops[si], k1 = km(O, S) * 1.3; if (k1 < 0.9 || k1 > 4 || km(S, H) > dOH * 0.95) continue;
        const m1 = Math.round((k1 * 1000) / BIKE) + 4, r = this.busLegOn(b, S, H, x + m1, { bi: si, noWalkIn: true }); if (!r) continue;
        if (!best || r.arr < best.r.arr) best = { r, S, m1 };
      }
      if (best) out.push({ kind: "mix", label: "따릉이+심야버스", legs: [{ mode: "bike", text: "따릉이 " + best.m1 + "분", from: O, to: best.S, min: best.m1, toName: clean(best.S.name) }].concat(best.r.legs), arr: best.r.arr, fare: 1000 + best.r.fare });
    }
    // 심야버스로 집 쪽 가장 가까운 정류장까지 간 뒤 남은 구간만 택시
    for (const b of this.bus) {
      let bi = -1, bd = 0.75; b.stops.forEach((st, i) => { const d = km(O, st); if (d < bd) { bd = d; bi = i; } }); if (bi < 0) continue;
      let bj = -1, dj = dOH * 0.75;
      for (let j = 0; j < b.stops.length; j++) { if (j === bi || (b.ordered && j < bi)) continue; const d = km(b.stops[j], H); if (d < dj) { dj = d; bj = j; } }
      if (bj < 0 || dj < 1.2) continue;
      const walkIn = Math.round((bd * 1300) / WALK); let tb = Math.max(x + walkIn, NBUS.from); if (tb > NBUS.to) continue; tb += NBUS.wait;
      const S = b.stops[bi], T = b.stops[bj], rideKm = b.ordered ? b.cum[bj] - b.cum[bi] : km(S, T) * 1.4, ride = (rideKm / NBUS.kmh) * 60 + (b.ordered ? (bj - bi) * 0.3 : 0), t2 = tb + ride;
      const r2 = this.road(T, H), f2 = taxiFare(r2.km, t2, this.outShare(T, H)), w2 = Math.max(4, Math.round(this.taxiWait(T, t2, o.dow).min));
      const legs = []; if (walkIn >= 2) legs.push({ mode: "walk", text: "도보 " + walkIn + "분", from: O, to: S, min: walkIn, toName: clean(S.name) });
      legs.push({ mode: "nbus", ref: b.ref, text: b.ref + " " + clean(S.name) + "→" + clean(T.name), from: S, to: T, dep: tb, arr: t2, geom: b.ordered && b.coords ? sliceLine(b.coords, S, T) : [[S.lat, S.lon], [T.lat, T.lon]], approx: b.approx || !b.ordered, stops: b.ordered ? bj - bi : null, fromName: clean(S.name), toName: clean(T.name) });
      legs.push({ mode: "taxi", text: "택시 " + r2.km.toFixed(1) + "km", from: T, to: H, km: r2.km, geom: r2.geom, min: Math.round(r2.min), wait: w2 });
      out.push({ kind: "mix", label: "심야버스+택시", legs, arr: t2 + w2 + r2.min, fare: NBUS.fare + f2.fare });
    }
    // 따릉이로 집 쪽으로 2~3km 간 뒤 택시(요금 구간을 줄인다)
    if (o.bike && dOH * 1.3 > 7) {
      let best = null;
      for (const nm of this.names) { const S = this.st[nm], k1 = km(O, S) * 1.3, dh = km(S, H); if (k1 < 1.5 || k1 > 3.5 || dh > dOH - 1.2) continue; if (!best || dh < best.dh) best = { nm, S, k1, dh }; }
      if (best) {
        const m1 = Math.round((best.k1 * 1000) / BIKE) + 4, r2 = this.road(best.S, H), w2 = this.taxiWait(best.nm, x + m1, o.dow).min, f2 = taxiFare(r2.km, x + m1, this.outShare(best.S, H));
        if (1000 + f2.fare <= tx.fare - 2500) out.push({ kind: "taxi2", label: "따릉이+택시", legs: [{ mode: "bike", text: "따릉이 " + m1 + "분", from: O, to: best.S, min: m1, toName: best.nm + "역 쪽" }, { mode: "taxi", text: "택시 " + r2.km.toFixed(1) + "km", from: best.S, to: H, km: r2.km, geom: r2.geom, min: Math.round(r2.min), wait: w2 }], arr: x + m1 + w2 + r2.min, fare: 1000 + f2.fare });
      }
    }
    const direct = dOH * 1.3;
    if (o.bike && direct <= 7 && direct > 0.3) { const m = Math.round((direct * 1000) / BIKE) + 4; out.push({ kind: "bike", label: "따릉이", legs: [{ mode: "bike", text: "따릉이 " + direct.toFixed(1) + "km", from: O, to: H, min: m }], arr: x + m + 2, fare: m > 58 ? 2000 : 1000 }); }
    if (direct <= 3) { const m = Math.round((direct * 1000) / WALK); out.push({ kind: "walk", label: "도보", legs: [{ mode: "walk", text: "도보 " + m + "분", from: O, to: H, min: m }], arr: x + m, fare: 0 }); }
    // 광역버스(서울↔경기): 걸어서·지하철·따릉이·택시로 정류소까지 간 뒤 타고, 내려서 걷기·지하철·택시
    if (this.gb.length) {
      const best = {};
      for (const p of this.gbPlans(origin, home, o)) {
        const r = this.gbBuild(p, origin, home, x, o); if (!r) continue;
        if (!r.pub && r.fare > tx.fare - 3000) continue;
        const sc = r.fare + r.arr * 250;
        if (!best[r.label] || sc < best[r.label].sc) { r.sc = sc; best[r.label] = r; }
      }
      for (const k in best) out.push(best[k]);
    }
    return out.filter((r) => r.arr > x).map((r) => Object.assign(r, { min: Math.round(r.arr - x), arr: Math.round(r.arr), dep: x }));
  };

  /* ---------- 광역버스(서울↔경기): 경기버스정보의 노선·기점 막차·회차지 막차. 정류소 통과 시각은 거리로 추정 ---------- */
  const DOWI = { "1": 0, "2": 1, "3": 2 };
  P.setGbus = function (g) {
    this.gb = []; this.seoul = (g && g.seoul) || null; this.places = []; this._gbc = {};
    if (!g) return;
    for (const q of g.places || []) { if (this.st[q.name]) continue; this.st[q.name] = { name: q.name, lat: q.lat, lon: q.lon, lines: [], place: true, city: q.city }; this.places.push(q.name); }
    for (const r of g.routes || []) for (const dir of ["out", "in"]) {
      const D = r[dir]; if (!D) continue;
      const stops = D.stops.map((v) => ({ name: v[0], lat: v[1], lon: v[2], off: v[3], seoul: !!v[4], via: !!v[5] }));
      for (const v of stops) { if (v.via) continue; const n = this.nearestStation(v, true); if (n.km <= 0.4) { v.sta = n.name; v.swk = Math.round((n.km * 1300) / WALK) + 3; } }
      this.gb.push({ no: r.no, fare: r.fare, head: r.head, dir, last: D.last, est: !!r.est, city: r.city, hub: r.hub, stops, coords: stops.map((v) => [v.lat, v.lon]) });
    }
  };
  P.inSeoul = function (q) {
    const r = this.seoul; if (!r) return true; let c = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if ((a[1] > q.lon) !== (b[1] > q.lon) && q.lat < ((b[0] - a[0]) * (q.lon - a[1])) / (b[1] - a[1]) + a[0]) c = !c; }
    return c;
  };
  // 택시가 출발한 사업구역(서울 안·밖)을 벗어나 달리는 비율: 직선 위 12점으로 추정
  P.outShare = function (A, B) {
    if (!this.seoul || !A || !B) return 0;
    const a = this.inSeoul(A); let n = 0;
    for (let i = 1; i <= 12; i++) { const f = i / 12; if (this.inSeoul({ lat: A.lat + (B.lat - A.lat) * f, lon: A.lon + (B.lon - A.lon) * f }) !== a) n++; }
    return n / 12;
  };
  P.gbPlans = function (origin, home, o) {
    const key = [origin, home, o.dow, o.walk, o.from ? o.from.lat.toFixed(4) + o.from.lon.toFixed(4) : ""].join("|");
    if (this._gbc[key]) return this._gbc[key];
    const OS = this.st[origin], O = o.from || OS, H = this.st[home], di = DOWI[o.dow] || 0, dOH = km(O, H), plans = [];
    if (!this.gb.length || dOH < 8) return (this._gbc[key] = plans);
    const oSeoul = this.inSeoul(O), hSeoul = this.inSeoul(H), hasSub = this.lines(origin).length > 0, homeSub = this.lines(home).length > 0;
    if (oSeoul && hSeoul) return (this._gbc[key] = plans);  // 서울 안에서만 움직일 때는 쓰지 않는다
    for (const b of this.gb) {
      const last = b.last[di]; if (last == null) continue;
      const outs = [];  // 내리는 곳 후보
      let j = -1, dj = 1e9; b.stops.forEach((v, i) => { if (v.via) return; const d = km(v, H); if (d < dj) { dj = d; j = i; } });
      if (j >= 1 && dj <= Math.min(7, dOH * 0.4)) {
        const wm = Math.round((dj * 1300) / WALK);
        if (dj * 1.3 <= 1.5) outs.push({ j, mode: wm < 2 ? "none" : "walk", min: wm, pub: true });
        else {
          if (hSeoul && b.stops[j].seoul && dj * 1.3 <= 4.5) outs.push({ j, mode: "bike", min: Math.round((dj * 1300) / BIKE) + 3 });
          outs.push({ j, mode: "taxi" });
        }
      }
      if (homeSub && !(j >= 1 && dj * 1.3 <= 1.5)) {  // 내린 정류소 옆 역에서 지하철로 갈아탄다
        const c = [];
        b.stops.forEach((v, i) => { if (!v.sta || v.sta === home || i < 1) return; const lt = this.lastTo(v.sta, home, o.dow); if (lt == null || km(v, H) > dOH * 0.75) return; c.push([lt - (last + v.off), i]); });
        c.sort((x1, x2) => x2[0] - x1[0]);
        const seen = new Set();
        for (const [, i] of c) { const v = b.stops[i]; if (seen.has(v.sta)) continue; seen.add(v.sta); outs.push({ j: i, mode: "subway", sta: v.sta, pub: true }); if (seen.size >= 2) break; }
      }
      for (const t of outs) {
        const T = b.stops[t.j], dT = km(T, H);
        let bi = -1, bd = 1e9; for (let i = 0; i < t.j; i++) { const v = b.stops[i]; if (v.via) continue; const d = km(O, v); if (d < bd) { bd = d; bi = i; } }
        if (bi < 0) continue;
        const heads = [], B0 = b.stops[bi];
        if (km(B0, H) > dT + 3) {
          if (bd * 1.3 <= 1.3) heads.push({ i: bi, mode: "walk", min: Math.round((bd * 1300) / WALK), pub: true });
          else {
            if (oSeoul && B0.seoul && bd * 1.3 <= 4.5) heads.push({ i: bi, mode: "bike", min: Math.round((bd * 1300) / BIKE) + 4 });
            if (bd < dOH * 0.6) heads.push({ i: bi, mode: "taxi" });
          }
        }
        if (hasSub && !(bd * 1.3 <= 1.3)) {
          const c = [];
          for (let i = 0; i < t.j; i++) { const v = b.stops[i]; if (!v.sta || v.sta === origin || km(v, H) <= dT + 3) continue; const lt = this.lastTo(origin, v.sta, o.dow); if (lt == null) continue; const ride = km(OS, this.st[v.sta]) * 2.3 + 6; c.push([Math.min(lt, last + v.off - v.swk - ride - 3), i]); }
          c.sort((x1, x2) => x2[0] - x1[0]);
          const seen = new Set();
          for (const [, i] of c) { const v = b.stops[i]; if (seen.has(v.sta)) continue; seen.add(v.sta); heads.push({ i, mode: "subway", sta: v.sta, pub: true }); if (seen.size >= 2) break; }
        }
        for (const h of heads) { if (h.mode === "taxi" && t.mode !== "walk" && t.mode !== "none") continue; plans.push({ b, i: h.i, j: t.j, h, t, last }); }
      }
    }
    return (this._gbc[key] = plans);
  };
  P.gbBuild = function (p, origin, home, x, o) {
    const OS = this.st[origin], O = o.from || OS, H = this.st[home], b = p.b, B = b.stops[p.i], T = b.stops[p.j], h = p.h, t = p.t;
    const legs = [], label = []; let tB, fare = 0, kmT = 0;
    if (h.mode === "walk") { tB = x + h.min; if (h.min >= 2) legs.push({ mode: "walk", text: "도보 " + h.min + "분", from: O, to: B, min: h.min, toName: clean(B.name) }); }
    else if (h.mode === "bike") { tB = x + h.min + 2; legs.push({ mode: "bike", text: "따릉이 " + h.min + "분", from: O, to: B, min: h.min }); fare += 1000; label.push("따릉이"); }
    else if (h.mode === "taxi") {
      const r = this.road(O, B), w = this.taxiWait(o.from ? O : origin, x, o.dow).min, f = taxiFare(r.km, x, this.outShare(O, B)); tB = x + w + r.min + 2;
      legs.push({ mode: "taxi", text: "택시 " + r.km.toFixed(1) + "km", from: O, to: B, km: r.km, geom: r.geom, min: Math.round(r.min), wait: w, toName: clean(B.name) }); fare += f.fare; label.push("택시");
    } else {
      const s2 = this.subway(origin, h.sta, o.dow), at = x + o.walk; if (!s2 || !s2.legs.length || at > s2.dep) return null;
      const wait = Math.min(6, s2.dep - at), shift = at + wait - s2.legs[0].dep; tB = at + wait + s2.ride + B.swk;
      legs.push({ mode: "walk", text: "도보 " + o.walk + "분", from: O, to: OS, min: o.walk, toName: origin + "역" });
      for (const g of s2.legs) legs.push(Object.assign({}, g, { dep: g.dep + shift, arr: g.arr + shift, text: g.line + "호선 " + g.from + "→" + g.to }));
      kmT += s2.km; label.push("지하철");
    }
    const lastB = p.last + B.off; if (tB > lastB) return null;
    const head = b.head[DOWI[o.dow] || 0] || b.head[0], dep = Math.min(lastB, tB + Math.min(10, head / 2)), arrT = dep + T.off - B.off;
    for (let k = p.i + 1; k <= p.j; k++) kmT += km(b.stops[k - 1], b.stops[k]) * 1.2;
    legs.push({ mode: "nbus", gb: true, ref: b.no, text: b.no + " " + clean(B.name) + "→" + clean(T.name), from: B, to: T, dep, arr: arrT, geom: b.coords.slice(p.i, p.j + 1), approx: true, stops: null, fromName: clean(B.name), toName: clean(T.name), lastAt: lastB, head });
    label.push("광역버스");
    let arr = arrT;
    if (t.mode === "walk") { legs.push({ mode: "walk", text: "도보 " + t.min + "분", from: T, to: H, min: t.min }); arr += t.min; }
    else if (t.mode === "bike") { legs.push({ mode: "bike", text: "따릉이 " + t.min + "분", from: T, to: H, min: t.min }); arr += t.min; fare += 1000; label.push("따릉이"); }
    else if (t.mode === "taxi") {
      const r = this.road(T, H), w = Math.max(4, Math.round(this.taxiWait(T, arrT, o.dow).min)), f = taxiFare(r.km, arrT, this.outShare(T, H));
      legs.push({ mode: "taxi", text: "택시 " + r.km.toFixed(1) + "km", from: T, to: H, km: r.km, geom: r.geom, min: Math.round(r.min), wait: w }); arr += w + r.min; fare += f.fare; label.push("택시");
    } else if (t.mode === "subway") {
      const s3 = this.subway(t.sta, home, o.dow), at = arrT + T.swk; if (!s3 || !s3.legs.length || at > s3.dep) return null;
      const wait = Math.min(6, s3.dep - at), shift = at + wait - s3.legs[0].dep;
      for (const g of s3.legs) legs.push(Object.assign({}, g, { dep: g.dep + shift, arr: g.arr + shift, text: g.line + "호선 " + g.from + "→" + g.to }));
      arr = at + wait + s3.ride; kmT += s3.km; label.push("지하철");
    }
    // 수도권 통합요금(추정): 기본요금은 광역버스, 합산 30km를 넘으면 5km마다 100원
    fare += b.fare + Math.ceil(Math.max(0, kmT - 30) / 5) * 100;
    return { kind: "gbus", label: label.join("+"), legs, arr, fare, ref: b.no, pub: !!(h.pub && t.pub), est: true, hub: clean(B.name), lastAt: lastB };
  };
  // 대중교통(지하철·광역버스·걷기)만으로 집에 갈 수 있는 마지막 출발 시각 가운데 광역버스를 쓰는 것
  P.transitLast = function (origin, home, o) {
    o = Object.assign({ walk: 7, dow: "1" }, o || {});
    let best = null;
    for (const p of this.gbPlans(origin, home, o)) {
      if (!(p.h.pub && p.t.pub)) continue;
      const b = p.b, B = b.stops[p.i], T = b.stops[p.j]; let lastB = p.last + B.off;
      if (p.t.mode === "subway") { const s3 = this.subway(p.t.sta, home, o.dow); if (!s3 || !s3.legs.length) continue; lastB = Math.min(lastB, s3.dep - T.swk - (T.off - B.off)); }
      let x;
      if (p.h.mode === "walk") x = lastB - p.h.min;
      else { const s2 = this.subway(origin, p.h.sta, o.dow); if (!s2 || !s2.legs.length) continue; x = Math.min(s2.dep, lastB - B.swk - s2.ride - 3) - o.walk; }
      if (!best || x > best.x) best = { x, p };
    }
    if (!best) return null;
    for (const d of [0, 1, 3, 6, 10]) { const xx = Math.floor(best.x) - d, r = this.gbBuild(best.p, origin, home, xx, o); if (r) return { x: xx, opt: Object.assign(r, { min: Math.round(r.arr - xx), arr: Math.round(r.arr), dep: xx }) }; }
    return null;
  };

  // 최단·균형·최저
  P.pick = function (opts) {
    if (!opts.length) return {};
    const fast = opts.slice().sort((a, b) => a.arr * 1000 + a.fare - (b.arr * 1000 + b.fare))[0];
    const lim = Math.max(120, fast.min * 2.5);
    const ok = opts.filter((r) => r.min <= lim);
    const cheap = (ok.length ? ok : opts).slice().sort((a, b) => a.fare * 1000 + a.arr - (b.fare * 1000 + b.arr))[0];
    const mid = opts.filter((r) => r.min <= cheap.min - 15 && r.fare <= fast.fare * 0.7 && r.fare > cheap.fare);
    const bal = mid.length ? mid.sort((a, b) => a.fare + a.min * 300 - (b.fare + b.min * 300))[0] : cheap;
    return { fast, bal, cheap };
  };

  P.sweep = function (origin, home, from, to, step, o) {
    const rows = [];
    for (let x = from; x <= to; x += step) {
      const op = this.options(origin, home, x, o), p = this.pick(op);
      rows.push({ x, fast: p.fast, cheap: p.cheap, bal: p.bal, taxi: op.find((r) => r.kind === "taxi") });
    }
    return rows;
  };

  // 동승: 같은 방향 두 사람이 택시 1대(가까운 집 먼저)
  P.share = function (from, a, b, x) {
    const A = this.st[a], B = this.st[b];
    const ka = this.road(from, A).km, kb = this.road(from, B).km, kab = km(A, B) * 1.3;
    const oa = this.outShare(from, A), ob = this.outShare(from, B);
    const fa = taxiFare(ka, x, oa).fare, fb = taxiFare(kb, x, ob).fare;
    const first = ka <= kb ? a : b, second = first === a ? b : a;
    const k1 = Math.min(ka, kb), k = k1 + kab, tot = taxiFare(k, x, Math.max(oa, ob)).fare;
    const part1 = Math.round((tot * k1) / k / 2 / 10) * 10;  // 함께 탄 구간은 반씩
    return { a, b, first, second, km: k, total: tot, each: Math.round(tot / 2 / 10) * 10, sep: fa + fb, save: fa + fb - tot, prop: { [first]: part1, [second]: tot - part1 },
      sepOf: { [a]: fa, [b]: fb }, detour: k / Math.max(ka, kb) };
  };
  P.shareBest = function (from, homes, x) {
    let best = null;
    for (let i = 0; i < homes.length; i++) for (let j = i + 1; j < homes.length; j++) {
      if (homes[i] === homes[j]) continue;
      const s = this.share(from, homes[i], homes[j], x);
      if (s.save > 0 && s.detour < 1.45 && (!best || s.save > best.save)) best = s;
    }
    return best;
  };

  Engine.fmt = function (m) {
    if (m >= INF / 2) return "제한 없음";
    if (m <= -INF / 2) return "-";
    m = Math.round(m); const h = Math.floor(m / 60) % 24, mm = ((m % 60) + 60) % 60;
    return String(h).padStart(2, "0") + ":" + String(mm).padStart(2, "0");
  };
  Engine.taxiFare = taxiFare; Engine.subwayFare = subwayFare; Engine.km = km; Engine.INF = INF;
  Engine.LINE_COLOR = LINE_COLOR; Engine.FIREFLY = FIREFLY; Engine.A21 = A21; Engine.NBUS = NBUS;
  G.SeoulEngine = Engine;
})(typeof window !== "undefined" ? window : globalThis);
