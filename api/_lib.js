/* 서울 공공 실시간 API 대리 호출(인증키는 서버 환경변수에만 둔다. 화면·저장소에 넣지 않는다)
   SEOUL_SUBWAY_KEY : 서울 열린데이터광장 실시간 지하철 인증키(도착·열차 위치)
   SEOUL_KEY        : 서울 열린데이터광장 일반 인증키(따릉이 실시간·도시데이터)
   DATA_GO_KR_KEY   : 공공데이터포털 서울특별시 버스위치정보조회 서비스 키(심야버스 위치)
   키가 없으면 열린데이터광장 공개 샘플 키(한 번에 5건)로 동작하고 sample:true 를 돌려준다. */
const http = require("http");
const cache = new Map();
function get(url, ttl) {
  const c = cache.get(url);
  if (c && Date.now() - c.t < ttl) return Promise.resolve(c.v);
  return new Promise((ok, no) => {
    const rq = http.get(url, { timeout: 8000 }, (r) => { let b = ""; r.setEncoding("utf8"); r.on("data", (d) => (b += d)); r.on("end", () => { try { const v = JSON.parse(b); cache.set(url, { t: Date.now(), v }); ok(v); } catch (e) { no(new Error("응답 해석 실패")); } }); });
    rq.on("timeout", () => rq.destroy(new Error("시간 초과"))); rq.on("error", no);
  });
}
const env = (k) => (process.env[k] || "").trim();
const swKey = () => env("SEOUL_SUBWAY_KEY") || "sample";
const seKey = () => env("SEOUL_KEY") || "sample";
const LINES = ["1호선", "2호선", "3호선", "4호선", "5호선", "6호선", "7호선", "9호선"];

const H = {
  // 역 실시간 도착
  async arrivals(q) {
    const st = (q.station || "").replace(/역$/, ""); if (!st) return { error: "station 필요" };
    const k = swKey(), j = await get(`http://swopenAPI.seoul.go.kr/api/subway/${k}/json/realtimeStationArrival/0/${k === "sample" ? 5 : 16}/${encodeURIComponent(st)}`, 15000);
    const rows = j.realtimeArrivalList || [];
    return { sample: k === "sample", at: Date.now(), list: rows.map((r) => ({ line: String(+String(r.subwayId).slice(-2)), dir: r.updnLine, to: r.bstatnNm, msg: r.arvlMsg2, at: r.arvlMsg3, sec: +r.barvlDt || null, last: r.lstcarAt === "1", train: r.btrainNo })) };
  },
  // 호선별 실시간 열차 위치(line=all 이면 1~7·9호선)
  async positions(q) {
    const k = swKey(), want = q.line && q.line !== "all" ? [q.line] : LINES, out = [];
    const res = await Promise.all(want.map((ln) => get(`http://swopenAPI.seoul.go.kr/api/subway/${k}/json/realtimePosition/0/${k === "sample" ? 5 : 200}/${encodeURIComponent(ln)}`, 20000).catch(() => null)));
    res.forEach((j, i) => { for (const r of (j && j.realtimePositionList) || []) out.push({ line: want[i].replace("호선", ""), st: r.statnNm, to: r.statnTnm, up: r.updnLine === "0", s: +r.trainSttus, last: r.lstcarAt === "1", exp: r.directAt === "1", no: r.trainNo, t: r.recptnDt }); });
    return { sample: k === "sample", at: Date.now(), list: out };
  },
  // 따릉이 대여소 실시간 거치 대수
  async bikes() {
    const k = seKey(), pages = k === "sample" ? [[1, 5]] : [[1, 1000], [1001, 2000], [2001, 3000]];
    const res = await Promise.all(pages.map(([a, b]) => get(`http://openapi.seoul.go.kr:8088/${k}/json/bikeList/${a}/${b}/`, 60000).catch(() => null)));
    const out = [];
    for (const j of res) for (const r of (j && j.rentBikeStatus && j.rentBikeStatus.row) || []) out.push([+(+r.stationLatitude).toFixed(5), +(+r.stationLongitude).toFixed(5), r.stationName.replace(/^\d+\.\s*/, ""), +r.parkingBikeTotCnt, +r.rackTotCnt]);
    return { sample: k === "sample", at: Date.now(), list: out };
  },
  // 심야버스 현재 위치(노선 이름 → 노선 ID 조회 후 위치)
  async buspos(q) {
    const k = env("DATA_GO_KR_KEY"); if (!k) return { nokey: true, list: [] };
    const refs = (q.ref || "").split(",").filter(Boolean).slice(0, 16), out = [];
    await Promise.all(refs.map(async (ref) => {
      const a = await get(`http://ws.bus.go.kr/api/rest/busRouteInfo/getBusRouteList?serviceKey=${k}&strSrch=${encodeURIComponent(ref)}&resultType=json`, 864e5).catch(() => null);
      const it = ((a && a.msgBody && a.msgBody.itemList) || []).find((x) => x.busRouteNm === ref); if (!it) return;
      const b = await get(`http://ws.bus.go.kr/api/rest/buspos/getBusPosByRtid?serviceKey=${k}&busRouteId=${it.busRouteId}&resultType=json`, 15000).catch(() => null);
      for (const r of (b && b.msgBody && b.msgBody.itemList) || []) out.push({ ref, lat: +r.gpsY, lon: +r.gpsX, no: r.plainNo, last: r.isLastYn === "1", t: r.dataTm });
    }));
    return { at: Date.now(), list: out };
  },
  // 실시간 도시데이터(주요 장소 인구 혼잡도)
  async citydata(q) {
    const k = seKey(), j = await get(`http://openapi.seoul.go.kr:8088/${k}/json/citydata_ppltn/1/5/${encodeURIComponent(q.poi || "광화문·덕수궁")}`, 300000);
    const r = (j["SeoulRtd.citydata_ppltn"] || [])[0]; if (!r) return { list: [] };
    return { sample: k === "sample", at: Date.now(), poi: r.AREA_NM, level: r.AREA_CONGEST_LVL, min: +r.AREA_PPLTN_MIN, max: +r.AREA_PPLTN_MAX, time: r.PPLTN_TIME, fcst: (r.FCST_PPLTN || []).map((f) => ({ t: f.FCST_TIME, level: f.FCST_CONGEST_LVL, max: +f.FCST_PPLTN_MAX })) };
  },
  async status() { return { subway: !!env("SEOUL_SUBWAY_KEY"), seoul: !!env("SEOUL_KEY"), bus: !!env("DATA_GO_KR_KEY") }; },
};
function handler(name) {
  return async (req, res) => {
    const u = new URL(req.url, "http://x"), q = Object.fromEntries(u.searchParams);
    try { const v = await H[name](q); res.statusCode = 200; res.setHeader("Content-Type", "application/json; charset=utf-8"); res.setHeader("Cache-Control", "no-store"); res.end(JSON.stringify(v)); }
    catch (e) { res.statusCode = 502; res.setHeader("Content-Type", "application/json; charset=utf-8"); res.end(JSON.stringify({ error: String(e.message || e) })); }
  };
}
module.exports = { H, handler };
