/**
 * Antigravity 3D Travel Workstation — Client-Side Stateless 6-Agent Engine
 * Runs directly in the user's browser on static HTTPS hosts (GitHub Pages / Vercel / Cloudflare)
 * with 100% per-user sessionStorage isolation and ZERO localhost dependencies.
 */
(function () {
  function escapeHtml(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function haversineKm(lat1, lng1, lat2, lng2) {
    const R = 6371;
    const toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
  }

  function toMins(hhmm) {
    const p = String(hhmm || "10:00").split(":");
    const h = parseInt(p[0], 10);
    const m = parseInt(p[1], 10);
    return (isNaN(h) ? 10 : h) * 60 + (isNaN(m) ? 0 : m);
  }

  function snap15(totalMins, roundUp = true) {
    const c = Math.max(360, Math.min(1425, Math.round(totalMins)));
    const s = roundUp ? Math.ceil(c / 15) * 15 : Math.round(c / 15) * 15;
    const f = Math.max(360, Math.min(1425, s));
    return `${String(Math.floor(f / 60)).padStart(2, "0")}:${String(f % 60).padStart(2, "0")}`;
  }

  function addMinutes(hhmm, mins) {
    const total = (toMins(hhmm) + (Number(mins) || 0) + 1440) % 1440;
    return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
  }

  function parseTripDates(startDate, endDate) {
    const out = [];
    const d1 = new Date(`${startDate || "2026-08-10"}T00:00:00Z`);
    const d2 = new Date(`${endDate || "2026-08-14"}T00:00:00Z`);
    if (isNaN(d1) || isNaN(d2) || d2 < d1) return ["2026-08-10", "2026-08-11", "2026-08-12"];
    const count = Math.min(10, Math.max(1, Math.round((d2 - d1) / 86400000) + 1));
    for (let i = 0; i < count; i++) {
      out.push(new Date(d1.getTime() + i * 86400000).toISOString().slice(0, 10));
    }
    return out;
  }

  function getCatalog() {
    return window.TRAVEL_CATALOG || {};
  }

  function getRegions(country, selectedIds) {
    const C = getCatalog();
    const all = (C.COUNTRY_REGIONS && C.COUNTRY_REGIONS[country]) || (C.COUNTRY_REGIONS && C.COUNTRY_REGIONS.Japan) || [];
    if (!Array.isArray(selectedIds) || !selectedIds.length) return all.slice(0, 2);
    const matched = all.filter((r) => selectedIds.includes(r.id));
    return matched.length ? matched : all.slice(0, 1);
  }

  function findNearestTaipeiMrt(lat, lng) {
    const stations = getCatalog().TAIPEI_MRT_STATIONS || {};
    let bestKey = null;
    let bestDist = Infinity;
    for (const [k, st] of Object.entries(stations)) {
      const d = haversineKm(lat, lng, st.lat, st.lng);
      if (d < bestDist) {
        bestDist = d;
        bestKey = k;
      }
    }
    return { key: bestKey, station: stations[bestKey], distKm: bestDist };
  }

  function computeOfficialTransit(country, lat1, lng1, lat2, lng2, lang) {
    const C = getCatalog();
    const isZh = lang === "zh";
    const distKm = haversineKm(lat1, lng1, lat2, lng2);
    const agencies = C.OFFICIAL_TRANSIT_AGENCIES || {};
    const agency = agencies[country] || agencies.Japan || { nameZh: "官方大眾運輸", nameEn: "Official Public Transit", url: "https://www.google.com/maps" };
    const source = isZh ? agency.nameZh : agency.nameEn;
    const url = agency.url;

    if (distKm <= 0.85) {
      const mins = Math.max(5, Math.round(distKm * 14));
      return {
        method: isZh ? "步行" : "Walk",
        minutes: mins,
        text: isZh ? `步行約 ${mins} 分鐘 (${distKm.toFixed(1)} km)` : `Walk ~${mins} mins (${distKm.toFixed(1)} km)`,
        officialSource: source,
        officialUrl: url,
      };
    }

    if (country === "Taiwan") {
      const s1 = findNearestTaipeiMrt(lat1, lng1);
      const s2 = findNearestTaipeiMrt(lat2, lng2);
      if (s1.station && s2.station && s1.distKm <= 2.5 && s2.distKm <= 2.5) {
        const walk1 = Math.max(3, Math.round(s1.distKm * 13));
        const walk2 = Math.max(3, Math.round(s2.distKm * 13));
        const ride = Math.max(5, Math.round(distKm * 2.4) + 3);
        const total = Math.min(55, walk1 + ride + walk2);
        const fromName = isZh ? s1.station.zh : s1.station.en;
        const toName = isZh ? s2.station.zh : s2.station.en;
        return {
          method: isZh ? "台北捷運" : "Taipei MRT",
          minutes: total,
          text: isZh
            ? `台北捷運 ${fromName} → ${toName}（車程約 ${ride} 分 + 步行 ${walk1 + walk2} 分，合共約 ${total} 分鐘）`
            : `Taipei MRT ${fromName} → ${toName} (~${ride}m ride + ${walk1 + walk2}m walk, total ~${total} mins)`,
          officialSource: source,
          officialUrl: url,
        };
      }
    }

    const railMins = Math.max(10, Math.min(60, Math.round(distKm * 3.1 + 9)));
    const label = country === "Japan" ? (isZh ? "JR / 地鐵" : "JR / Metro")
      : country === "South Korea" ? (isZh ? "首爾地鐵" : "Seoul Metro")
      : country === "Thailand" ? "BTS / MRT"
      : country === "Europe" ? (isZh ? "地鐵 / 輕軌" : "Metro / RER")
      : (isZh ? "捷運 / 鐵路" : "Metro / Rail");
    return {
      method: label,
      minutes: railMins,
      text: isZh ? `${label}（約 ${railMins} 分鐘 • ${distKm.toFixed(1)} km）` : `${label} (~${railMins} mins • ${distKm.toFixed(1)} km)`,
      officialSource: source,
      officialUrl: url,
    };
  }

  function computeAirportTransfer(country, hotelName, lang, isDeparture) {
    const C = getCatalog();
    const isZh = lang === "zh";
    const agency = (C.OFFICIAL_TRANSIT_AGENCIES && C.OFFICIAL_TRANSIT_AGENCIES[country]) || { nameZh: "官方機場快線", nameEn: "Official Airport Rail", url: "https://www.google.com/maps" };
    if (country === "Taiwan") {
      const mins = 52;
      return {
        minutes: mins,
        text: isDeparture
          ? (isZh ? `酒店出發 → 台北車站轉乘桃園機場捷運直達車 → 桃園機場第一航廈 (約 ${mins} 分鐘)` : `Hotel → Taipei Main Station → Taoyuan Airport MRT Express → TPE T1 (~${mins} mins)`)
          : (isZh ? `桃園國際機場 (TPE) → 桃園機場捷運直達車 → 台北車站轉乘捷運至 ${hotelName} (約 ${mins} 分鐘)` : `Taoyuan Airport (TPE) → Airport MRT Express → Taipei Main Station → MRT to ${hotelName} (~${mins} mins)`),
        officialSource: isZh ? "桃園機場捷運 + 台北捷運官方時刻表" : "Taoyuan Airport MRT + Taipei Metro Official",
        officialUrl: "https://www.tymetro.com.tw/",
      };
    }
    const mins = 65;
    return {
      minutes: mins,
      text: isDeparture
        ? (isZh ? `${hotelName} → 機場快線前往國際機場辦理登機 (約 ${mins} 分鐘)` : `${hotelName} → Airport Express Rail to International Airport (~${mins} mins)`)
        : (isZh ? `國際機場 → 機場快線直達市區前往 ${hotelName} (約 ${mins} 分鐘)` : `International Airport → Airport Express Rail to ${hotelName} (~${mins} mins)`),
      officialSource: isZh ? agency.nameZh : agency.nameEn,
      officialUrl: agency.url,
    };
  }

  function recalculateDaySlots(country, days, hotel, isRainy, lang) {
    const isZh = lang === "zh";
    const reg0 = getRegions(country, [])[0] || { lat: 35.6895, lng: 139.6917 };
    const hName = (hotel && hotel.name) || (isZh ? "下榻酒店" : "Hotel");
    const hLat = Number((hotel && hotel.lat) || reg0.lat);
    const hLng = Number((hotel && hotel.lng) || reg0.lng);

    return (days || []).map((day) => {
      let prevLat = hLat;
      let prevLng = hLng;
      let totalTransitMins = 0;
      let totalStayMins = 0;
      const slots = (day.slots || []).map((slot) => {
        const activeStop = (slot.options && slot.options[slot.selectedOption || 0]) || (slot.options && slot.options[0]) || { lat: hLat, lng: hLng };
        const stayMinutes = Number(slot.stayMinutes || 75);
        const tr = slot.isAirportArrival
          ? computeAirportTransfer(country, hName, lang, false)
          : slot.isAirportDeparture
            ? computeAirportTransfer(country, hName, lang, true)
            : computeOfficialTransit(country, prevLat, prevLng, Number(activeStop.lat || hLat), Number(activeStop.lng || hLng), lang);
        prevLat = Number(activeStop.lat || hLat);
        prevLng = Number(activeStop.lng || hLng);
        totalTransitMins += tr.minutes;
        totalStayMins += stayMinutes;
        return {
          ...slot,
          stayMinutes,
          endTime: addMinutes(slot.time || "10:00", stayMinutes),
          transit: tr.text,
          travelMinutes: tr.minutes,
          officialTransitSource: tr.officialSource,
          officialTransitUrl: tr.officialUrl,
        };
      });
      return { ...day, slots, totalTransitMins, totalStayMins, totalDayMins: totalTransitMins + totalStayMins };
    });
  }

  function cascadeFromIndex(slots, fromIdx) {
    if (!slots || !slots[fromIdx]) return;
    let prevEnd = toMins(slots[fromIdx].time) + Number(slots[fromIdx].stayMinutes || 75);
    slots[fromIdx].endTime = addMinutes(slots[fromIdx].time, Number(slots[fromIdx].stayMinutes || 75));
    for (let i = fromIdx + 1; i < slots.length; i++) {
      const nextStart = snap15(prevEnd + Number(slots[i].travelMinutes || 15), true);
      slots[i].time = nextStart;
      const st = Number(slots[i].stayMinutes || 75);
      slots[i].endTime = addMinutes(nextStart, st);
      prevEnd = toMins(nextStart) + st;
    }
  }

  function collectSavedPool(ts, lang) {
    const C = getCatalog();
    const isZh = lang === "zh";
    const country = ts.country || "Japan";
    const prefs = ts.preferences || {};
    const reg0 = getRegions(country, ts.selectedRegionIds)[0] || { lat: 35.6895, lng: 139.6917 };
    const pool = [];

    const allOR = Object.values((C.OPENRICE_BY_COUNTRY && C.OPENRICE_BY_COUNTRY[country]) || {}).flat();
    const orById = Object.fromEntries(allOR.map((r) => [r.id, r]));
    for (const rid of prefs.selectedOpenRiceIds || []) {
      const r = orById[rid];
      if (r) {
        pool.push({
          id: `or:${r.id}`, kind: "food",
          title: isZh ? (r.nameZh || r.nameEn) : (r.nameEn || r.nameZh),
          desc: isZh ? (r.signatureZh || r.signatureEn) : (r.signatureEn || r.signatureZh),
          badge: "OpenRice", area: isZh ? (r.districtZh || country) : (r.districtEn || country),
          lat: r.lat, lng: r.lng,
        });
      }
    }
    (prefs.customRestaurants || []).forEach((cr, i) => {
      pool.push({
        id: `cr:${i}`, kind: "food",
        title: cr.name, desc: cr.address || (isZh ? "自訂必去餐廳" : "Custom Restaurant"),
        badge: isZh ? "自訂餐廳" : "Custom Dining", area: cr.address || country,
        lat: cr.lat || reg0.lat, lng: cr.lng || reg0.lng,
      });
    });
    const allSpots = (C.GOOGLE_TOP15_SPOTS_BY_COUNTRY && C.GOOGLE_TOP15_SPOTS_BY_COUNTRY[country]) || [];
    const spById = Object.fromEntries(allSpots.map((s) => [s.id, s]));
    for (const sid of prefs.selectedSpotIds || []) {
      const s = spById[sid];
      if (s) {
        pool.push({
          id: `sp:${s.id}`, kind: "spot",
          title: isZh ? s.nameZh : s.nameEn, desc: isZh ? s.descZh : s.descEn,
          badge: "Google Top 15", area: isZh ? (s.areaZh || country) : (s.areaEn || country),
          lat: s.lat, lng: s.lng, isIndoor: Boolean(s.isIndoor),
        });
      }
    }
    (prefs.customSpots || []).forEach((cs, i) => {
      pool.push({
        id: `cs:${i}`, kind: "spot",
        title: cs.name, desc: cs.address || (isZh ? "自訂景點" : "Custom Spot"),
        badge: isZh ? "自訂景點" : "Custom Spot", area: cs.address || country,
        lat: cs.lat || reg0.lat, lng: cs.lng || reg0.lng,
      });
    });
    if (!pool.length) {
      allSpots.slice(0, 6).forEach((s) => {
        pool.push({
          id: `sp:${s.id}`, kind: "spot",
          title: isZh ? s.nameZh : s.nameEn, desc: isZh ? s.descZh : s.descEn,
          badge: "Google Top 15", area: isZh ? (s.areaZh || country) : (s.areaEn || country),
          lat: s.lat, lng: s.lng, isIndoor: Boolean(s.isIndoor),
        });
      });
    }
    return pool;
  }

  function buildMainlineSuggestions(ts, dailyMainlines, indoorOffsets, lang) {
    const C = getCatalog();
    const isZh = lang === "zh";
    const country = ts.country || "Japan";
    const pool = collectSavedPool(ts, lang);
    const poolById = Object.fromEntries(pool.map((p) => [p.id, p]));
    const allSpots = (C.GOOGLE_TOP15_SPOTS_BY_COUNTRY && C.GOOGLE_TOP15_SPOTS_BY_COUNTRY[country]) || [];
    const allShop = (C.SHOPPING_SPOTS_BY_COUNTRY && C.SHOPPING_SPOTS_BY_COUNTRY[country]) || [];
    const allOR = Object.values((C.OPENRICE_BY_COUNTRY && C.OPENRICE_BY_COUNTRY[country]) || {}).flat();

    const candidates = [
      ...allSpots.map((s) => ({
        id: `near-sp-${s.id}`, title: isZh ? s.nameZh : s.nameEn, desc: isZh ? s.descZh : s.descEn,
        badge: s.isIndoor ? (isZh ? "室內景點" : "Indoor") : (isZh ? "附近景點" : "Nearby Spot"),
        isIndoor: Boolean(s.isIndoor), lat: s.lat, lng: s.lng,
      })),
      ...allShop.map((sh, i) => ({
        id: `near-sh-${i}`, title: isZh ? (sh.titleZh || sh.nameZh) : (sh.titleEn || sh.nameEn), desc: isZh ? sh.descZh : sh.descEn,
        badge: isZh ? "有蓋購物 / 室內" : "Indoor Mall", isIndoor: true, lat: sh.lat, lng: sh.lng,
      })),
      ...allOR.slice(0, 10).map((r) => ({
        id: `near-or-${r.id}`, title: isZh ? (r.nameZh || r.nameEn) : (r.nameEn || r.nameZh),
        desc: isZh ? (r.signatureZh || r.signatureEn) : (r.signatureEn || r.signatureZh),
        badge: "OpenRice", isIndoor: true, lat: r.lat, lng: r.lng,
      })),
    ];

    const reg0 = getRegions(country, ts.selectedRegionIds)[0] || { lat: 35.6895, lng: 139.6917 };
    const defaultAnchor = ts.hotel && ts.hotel.lat ? { lat: Number(ts.hotel.lat), lng: Number(ts.hotel.lng) } : reg0;

    const suggestionsByDay = dailyMainlines.map((dm, dIdx) => {
      const anchors = (dm.mainlineIds || []).map((id) => poolById[id]).filter(Boolean);
      const aLat = anchors.length ? anchors.reduce((s, p) => s + Number(p.lat), 0) / anchors.length : defaultAnchor.lat;
      const aLng = anchors.length ? anchors.reduce((s, p) => s + Number(p.lng), 0) / anchors.length : defaultAnchor.lng;
      const mainTitles = new Set(anchors.map((a) => a.title));
      const ranked = candidates
        .filter((c) => !mainTitles.has(c.title))
        .map((c) => {
          const tr = computeOfficialTransit(country, aLat, aLng, Number(c.lat), Number(c.lng), lang);
          return { ...c, travelMinutes: tr.minutes, transitMethod: tr.method };
        })
        .sort((x, y) => x.travelMinutes - y.travelMinutes);

      const nearby = ranked.slice(0, 5);
      const indoorPool = ranked.filter((c) => c.isIndoor && c.travelMinutes <= 35);
      const offset = Number((indoorOffsets && indoorOffsets[String(dIdx)]) || 0);
      const rotated = indoorPool.length > 3 && offset > 0
        ? [...indoorPool.slice((offset * 3) % indoorPool.length), ...indoorPool.slice(0, (offset * 3) % indoorPool.length)]
        : indoorPool;
      const indoorAlternatives = (rotated.length >= 3 ? rotated : ranked.filter((c) => c.isIndoor)).slice(0, 3);
      return { dayIndex: dIdx, nearby, indoorAlternatives };
    });

    return { savedPool: pool, dailyMainlines, suggestionsByDay };
  }

  function renderStandaloneAppHtml(ts, days, lang) {
    const isZh = lang === "zh";
    const hotel = ts.hotel || {};
    const title = isZh ? `${ts.country || "旅遊"} 互動行程網頁 (${ts.startDate || ""})` : `${ts.country || "Trip"} Interactive Travel App (${ts.startDate || ""})`;
    const safeData = JSON.stringify({ tripState: ts, days, lang }).replace(/</g, "\\u003c");
    return `<!DOCTYPE html>
<html lang="${isZh ? "zh-Hant" : "en"}">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/>
<meta name="robots" content="noindex, nofollow"/>
<title>${escapeHtml(title)}</title>
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>
body{margin:0;background:#f4f6fb;color:#1e293b;font-family:-apple-system,BlinkMacSystemFont,"PingFang TC","Microsoft JhengHei","Segoe UI",sans-serif;padding-bottom:60px}
header{background:linear-gradient(110deg,#e11d48,#7c3aed,#2563eb);color:#fff;padding:18px 16px}
.wrap{max-width:1100px;margin:0 auto;padding:16px}
.grid{display:grid;grid-template-columns:1fr;gap:16px}
@media(min-width:860px){.grid{grid-template-columns:7fr 5fr;align-items:start}}
.tabs{display:flex;gap:8px;overflow-x:auto;padding-bottom:8px}
.tab{border:none;border-radius:999px;padding:8px 15px;font-weight:700;font-size:13px;background:#fff;color:#475569;border:1.5px solid #cbd5e1;white-space:nowrap;cursor:pointer}
.tab.active{background:#4f46e5;color:#fff;border-color:#4f46e5}
.card{background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:14px 16px;margin-bottom:12px;box-shadow:0 3px 10px rgba(15,23,42,.05)}
#map{height:480px;border-radius:16px;border:1px solid #cbd5e1;position:sticky;top:16px}
a.nav{display:inline-block;margin-top:8px;padding:6px 12px;border-radius:10px;background:#0284c7;color:#fff;text-decoration:none;font-size:12px;font-weight:700}
</style>
</head>
<body>
<header>
  <div style="max-width:1100px;margin:0 auto">
    <div style="font-size:12px;opacity:.9">${escapeHtml(ts.startDate || "")} → ${escapeHtml(ts.endDate || "")} • ${escapeHtml(String(ts.headcount || 2))} ${isZh ? "位旅客" : "Travelers"}</div>
    <h1 style="margin:4px 0 6px;font-size:22px">${escapeHtml(title)}</h1>
    ${hotel.name ? `<div style="font-size:12px;opacity:.95">🏨 ${escapeHtml(hotel.name)}${hotel.address ? ` • ${escapeHtml(hotel.address)}` : ""}</div>` : ""}
  </div>
</header>
<div class="wrap">
  <div id="tabs" class="tabs"></div>
  <div class="grid">
    <div>
      <div id="list"></div>
      <div id="backups"></div>
    </div>
    <div id="map"></div>
  </div>
</div>
<script>
const APP=${safeData};
let dayIdx=0,map,grp;
function render(){
  const days=APP.days||[];
  const isZh=APP.lang==='zh';
  document.getElementById('tabs').innerHTML=days.map((d,i)=>{
    const sd=d.date?' ('+String(d.date).slice(5).replace('-','/')+')':'';
    return '<button class="tab '+(i===dayIdx?'active':'')+'" onclick="dayIdx='+i+';render()">'+(isZh?'第 '+(i+1)+' 天':'Day '+(i+1))+sd+'</button>';
  }).join('');
  const day=days[dayIdx]; if(!day) return;
  const pts=[];
  document.getElementById('list').innerHTML=(day.slots||[]).map((s,i)=>{
    const st=(s.options&&s.options[s.selectedOption||0])||(s.options&&s.options[0])||{title:'',desc:'',lat:25.04,lng:121.55};
    pts.push({n:i+1,lat:st.lat,lng:st.lng,title:st.title,time:s.time});
    const gmap='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(st.title);
    return '<div class="card"><div style="font-size:12px;font-weight:800;color:#4f46e5">#'+(i+1)+' • '+s.time+(s.endTime?'–'+s.endTime:'')+'</div><div style="font-weight:800;font-size:15px;margin:4px 0">'+st.title+'</div><div style="font-size:12px;color:#475569;line-height:1.5">'+st.desc+'</div><div style="font-size:11px;margin-top:8px;color:#047857;font-weight:700">🚇 '+(s.transit||'')+'</div><a class="nav" target="_blank" rel="noopener noreferrer" href="'+gmap+'">'+(isZh?'Google Maps 導航 ↗':'Navigate in Google Maps ↗')+'</a></div>';
  }).join('');
  const bks=(APP.tripState&&APP.tripState.preferences&&APP.tripState.preferences.savedIndoorBackups)||[];
  document.getElementById('backups').innerHTML=bks.length?('<div class="card" style="border-color:#7dd3fc;background:#f0f9ff"><div style="font-weight:800;color:#0369a1;margin-bottom:8px">☔ '+(isZh?'已保存的雨天室內備案庫':'Saved Rainy-Day Indoor Backups')+'</div>'+bks.map(b=>'<div style="padding:8px 0;border-top:1px solid #bae6fd"><strong>'+b.title+'</strong><div style="font-size:12px;color:#475569">'+(b.desc||'')+'</div></div>').join('')+'</div>'):'';
  if(typeof L!=='undefined'){
    if(!map){map=L.map('map').setView([25.04,121.55],12);L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(map);grp=L.layerGroup().addTo(map);}
    grp.clearLayers(); const b=[];
    const h=APP.tripState&&APP.tripState.hotel;
    if(h&&h.lat&&h.lng){L.marker([h.lat,h.lng]).bindTooltip('🏨 '+(h.name||'Hotel'),{permanent:true}).addTo(grp);b.push([h.lat,h.lng]);}
    pts.forEach(p=>{L.marker([p.lat,p.lng]).bindPopup('<strong>#'+p.n+' '+p.time+'</strong><br/>'+p.title).addTo(grp);b.push([p.lat,p.lng]);});
    if(pts.length>1) L.polyline(pts.map(p=>[p.lat,p.lng]),{color:'#7c3aed',weight:4,dashArray:'6,6'}).addTo(grp);
    if(b.length) map.fitBounds(L.latLngBounds(b).pad(0.2),{maxZoom:14});
  }
}
render();
</script>
</body></html>`;
  }

  window.TravelStaticEngine = {
    async handle(rawPath, body = {}) {
      const C = getCatalog();
      const path = String(rawPath || "").replace(/^\/[a-z0-9_-]{8,32}(?=\/api\/)/i, "");
      const ts = body.tripState || {};
      const lang = body.lang === "en" ? "en" : "zh";
      const isZh = lang === "zh";

      if (path === "/api/agents/team_lead/intake") {
        return { ok: true, isolated: true };
      }

      if (path === "/api/agents/flight_scout/search") {
        const country = body.country || ts.country || "Japan";
        const regions = getRegions(country, body.selectedRegionIds || ts.selectedRegionIds);
        const start = body.startDate || ts.startDate || "2026-08-10";
        const end = body.endDate || ts.endDate || "2026-08-14";
        const pax = Number(body.headcount || ts.headcount || 2);
        const arrPort = (regions[0] && regions[0].airport) || "TPE";
        const depPort = (regions[regions.length - 1] && regions[regions.length - 1].airport) || arrPort;
        const isMulti = regions.length > 1 && arrPort !== depPort;
        const basePrice = country === "Europe" ? 7800 : country === "Japan" ? 3180 : country === "South Korea" ? 2680 : 1580;
        const carriers = country === "Taiwan"
          ? [
              { airline: "Cathay Pacific 國泰航空 (CX)", codeOut: "CX494", codeIn: "CX495", mult: 1.25, bag: isZh ? "23kg 託運 + 7kg 手提" : "23kg Checked + 7kg Cabin" },
              { airline: "HK Express 香港快運 (UO)", codeOut: "UO110", codeIn: "UO113", mult: 0.85, bag: isZh ? "20kg 託運（無憂飛）" : "20kg Checked" },
              { airline: "EVA Air 長榮航空 (BR)", codeOut: "BR868", codeIn: "BR871", mult: 1.18, bag: isZh ? "23kg 託運 + 餐飲" : "23kg Checked + Meals" },
            ]
          : [
              { airline: "Cathay Pacific 國泰航空 (CX)", codeOut: "CX520", codeIn: "CX503", mult: 1.2, bag: isZh ? "23kg 託運 + 機上餐飲" : "23kg Checked + Meals" },
              { airline: "HK Express 香港快運 (UO)", codeOut: "UO624", codeIn: "UO625", mult: 0.78, bag: isZh ? "20kg 託運選項" : "20kg Checked Option" },
              { airline: "Hong Kong Airlines 香港航空 (HX)", codeOut: "HX608", codeIn: "HX609", mult: 0.98, bag: isZh ? "20kg 託運 + 7kg 手提" : "20kg Checked + 7kg Cabin" },
            ];
        const flights = carriers.map((c, idx) => {
          const pp = Math.round((basePrice * c.mult) / 10) * 10;
          const total = pp * pax;
          const tripType = isMulti ? (isZh ? `多城市開口 (${arrPort}/${depPort})` : `Open-Jaw (${arrPort}/${depPort})`) : (isZh ? `直飛來回 (${arrPort})` : `Round-Trip (${arrPort})`);
          const outTime = c.codeOut === "UO110" ? "11:25 → 13:10" : (idx === 0 ? "09:35 → 14:20" : "10:15 → 15:00");
          const inTime = c.codeIn === "UO113" ? "14:50 → 16:55" : (idx === 0 ? "16:20 → 20:05" : "17:10 → 20:55");
          return {
            id: `flt-${country.toLowerCase().replace(/\s+/g, "")}-${idx + 1}`,
            airline: c.airline, tripType,
            badge: idx === 0 ? (isZh ? "最受歡迎" : "Best Overall") : idx === 1 ? (isZh ? "性價比最高" : "Best Value") : (isZh ? "五星服務" : "Top Rated"),
            outbound: `${start} ${c.codeOut} HKG ${outTime} ${arrPort}`,
            inbound: `${end} ${c.codeIn} ${depPort} ${inTime} HKG`,
            baggage: c.bag, price: `HK$${pp.toLocaleString()}`, priceNum: pp,
            totalPrice: isZh ? `${pax} 位合共 HK$${total.toLocaleString()}` : `Total ${pax} pax: HK$${total.toLocaleString()}`,
            summary: `${c.airline} • ${c.codeOut}/${c.codeIn}`,
          };
        });
        return { flights, source: "static_client_engine" };
      }

      if (path === "/api/agents/flight_scout/pnr") {
        const airline = String(body.airline || "HK Express 香港快運 (UO)");
        const pnr = String(body.pnr || "").trim().toUpperCase();
        const outNo = String(body.outboundFlightNo || pnr || "UO110").trim().toUpperCase();
        const tt = C.KNOWN_FLIGHT_TIMETABLE || {};
        const mOut = tt[outNo];
        const retNo = String(body.returnFlightNo || (mOut && mOut.pairedReturn) || (outNo === "UO110" ? "UO113" : "CX495")).trim().toUpperCase();
        const mRet = tt[retNo];
        const outLeg = {
          date: body.startDate || "2027-01-28", flightNo: outNo,
          from: (mOut && mOut.from) || "HKG", fromTerm: (mOut && mOut.fromTerm) || "T2",
          to: (mOut && mOut.to) || "TPE", toTerm: (mOut && mOut.toTerm) || "T1",
          depTime: body.outboundDepTime || (mOut && mOut.depTime) || "11:25",
          arrTime: body.outboundArrTime || (mOut && mOut.arrTime) || "13:10",
          duration: (mOut && mOut.duration) || "1h 45m",
        };
        const retLeg = {
          date: body.endDate || "2027-01-31", flightNo: retNo,
          from: (mRet && mRet.from) || outLeg.to, fromTerm: (mRet && mRet.fromTerm) || "T1",
          to: (mRet && mRet.to) || "HKG", toTerm: (mRet && mRet.toTerm) || "T1",
          depTime: body.returnDepTime || (mRet && mRet.depTime) || "14:50",
          arrTime: body.returnArrTime || (mRet && mRet.arrTime) || "16:55",
          duration: (mRet && mRet.duration) || "2h 05m",
        };
        return {
          flight: {
            id: `pnr-${outNo}-${retNo}`, airline, pnr, outboundLeg: outLeg, returnLeg: retLeg,
            summary: isZh ? `已同步 ${airline} • ${outNo} / ${retNo}` : `Synced ${airline} • ${outNo} / ${retNo}`,
            details: `${outLeg.date} ${outNo} ${outLeg.depTime}→${outLeg.arrTime} | ${retLeg.date} ${retNo} ${retLeg.depTime}→${retLeg.arrTime}`,
          },
        };
      }

      if (path === "/api/agents/hotel_scout/search") {
        const country = body.country || ts.country || "Japan";
        const regions = getRegions(country, body.selectedRegionIds || ts.selectedRegionIds);
        const regionFilter = body.region || "ALL";
        const priceRange = body.priceRange || "all";
        const rooms = Number(body.rooms || 1);
        const bed = body.bed || "King";
        const bedLbl = bed === "Twin" ? (isZh ? "兩張單人床 (Twin)" : "Twin Beds") : (isZh ? "特大雙人床 (King)" : "King Size Bed");
        const targetIds = regionFilter !== "ALL" ? [regionFilter] : regions.map((r) => r.id);
        const raw = [];
        for (const rid of targetIds) {
          const regObj = regions.find((r) => r.id === rid) || { label: rid };
          for (const h of ((C.HOTEL_CATALOG_BY_REGION && C.HOTEL_CATALOG_BY_REGION[rid]) || [])) {
            raw.push({
              id: h.id, regionId: rid, region: regObj.label,
              name: isZh ? h.nameZh : h.nameEn, area: isZh ? h.areaZh : h.areaEn,
              roomBed: `${rooms} ${isZh ? "間房" : "Room(s)"} • ${bedLbl}`,
              rating: isZh ? h.ratingZh : h.ratingEn, rateNum: h.rateNum,
              rate: `HK$${Number(h.rateNum).toLocaleString()}`, lat: h.lat, lng: h.lng, address: h.address,
            });
          }
        }
        let filtered = raw.filter((h) => {
          if (priceRange === "under-700") return h.rateNum < 700;
          if (priceRange === "700-1400") return h.rateNum >= 700 && h.rateNum <= 1400;
          if (priceRange === "1400-2500") return h.rateNum > 1400;
          return true;
        });
        if (!filtered.length) filtered = raw;
        return { hotels: filtered };
      }

      if (path === "/api/agents/booking_bot/autofill") {
        const itemType = body.itemType || "hotel";
        const item = body.item || {};
        const hf = ts.hotelFilters || { rooms: 1, bed: "King" };
        const checkoutUrl = itemType === "hotel"
          ? `https://www.agoda.com/search?text=${encodeURIComponent(item.name || ts.country || "Tokyo")}&checkIn=${encodeURIComponent(ts.startDate || "")}&checkOut=${encodeURIComponent(ts.endDate || "")}&rooms=${hf.rooms || 1}&adults=${ts.headcount || 2}`
          : "https://www.skyscanner.com.hk/";
        return {
          bookingSession: {
            status: "AWAITING_USER_PAYMENT", itemType, item, checkoutUrl,
            prefilledFields: itemType === "hotel"
              ? { hotelName: item.name || "", address: item.address || "", checkIn: ts.startDate || "", checkOut: ts.endDate || "", rooms: hf.rooms || 1, adults: ts.headcount || 2, bedPreference: hf.bed || "King", nightlyRate: item.rate || "" }
              : { airline: item.airline || "", outbound: item.outbound || "", inbound: item.inbound || "", passengers: ts.headcount || 2, fare: item.price || "" },
            driverNote: isZh ? "🛡️ RBAC 安全硬暫停：已準備預填結帳連結並暫停於 AWAITING_USER_PAYMENT，請手動完成付款。" : "🛡️ RBAC Hard-Stop: Prepared checkout link and paused at AWAITING_USER_PAYMENT for manual checkout.",
          },
        };
      }

      if (path === "/api/agents/trip_planner/recommendations") {
        const country = body.country || ts.country || "Japan";
        const rawAllergies = Array.isArray(body.foodAllergies)
          ? body.foodAllergies.filter((a) => a && a !== "none")
          : (body.foodAllergy && body.foodAllergy !== "none" ? [body.foodAllergy] : []);
        const customAllergies = Array.isArray(body.customFoodAllergies) ? body.customFoodAllergies : [];
        const customAllergyMap = Object.fromEntries(customAllergies.map((c) => [c.id, String(c.label || "").toLowerCase()]));
        const batchOffset = Number(body.batchOffset || 0);
        const selectedTypes = Array.isArray(body.restaurantTypes) ? body.restaurantTypes : ["local_street"];
        const customTypes = Array.isArray(body.customRestaurantTypes) ? body.customRestaurantTypes : [];

        const foodAllergyOptions = [
          ...(C.FOOD_ALLERGY_OPTIONS || []).map((a) => ({ id: a.id, label: isZh ? a.zh : a.en, custom: false })),
          ...customAllergies.map((c) => ({ id: c.id, label: c.label, custom: true })),
        ];
        const restaurantTypes = [
          ...(C.RESTAURANT_TYPES || []).map((r) => ({ id: r.id, label: isZh ? r.zh : r.en, custom: false })),
          ...customTypes.map((c) => ({ id: c.id, label: c.label, custom: true })),
        ];
        const countryOR = (C.OPENRICE_BY_COUNTRY && C.OPENRICE_BY_COUNTRY[country]) || (C.OPENRICE_BY_COUNTRY && C.OPENRICE_BY_COUNTRY.Taiwan) || {};
        const allRests = Object.values(countryOR).flat();
        const isSafe = (r) => {
          if (!rawAllergies.length) return true;
          const als = Array.isArray(r.allergens) ? r.allergens : [];
          for (const a of rawAllergies) {
            if (als.includes(a)) return false;
            const cl = customAllergyMap[a];
            if (cl && `${r.nameZh || ""} ${r.nameEn || ""} ${r.signatureZh || ""} ${r.signatureEn || ""}`.toLowerCase().includes(cl)) return false;
          }
          return true;
        };
        const openRiceByType = {};
        for (const tid of selectedTypes) {
          let pool = Array.isArray(countryOR[tid]) && countryOR[tid].length ? [...countryOR[tid]] : [...allRests];
          if (rawAllergies.length) {
            const safe = pool.filter(isSafe);
            if (safe.length) pool = safe;
          }
          if (pool.length > 5 && batchOffset > 0) {
            const shift = (batchOffset * 3) % pool.length;
            pool = [...pool.slice(shift), ...pool.slice(0, shift)];
          }
          openRiceByType[tid] = pool.slice(0, 5).map((r, i) => ({
            id: r.id,
            name: isZh ? (r.nameZh || r.nameEn) : (r.nameEn || r.nameZh),
            signature: isZh ? (r.signatureZh || r.signatureEn) : (r.signatureEn || r.signatureZh),
            address: r.address || "",
            district: isZh ? (r.districtZh || country) : (r.districtEn || country),
            badge: `OpenRice Top ${i + 1} • ${r.rating || "4.5"}★`,
            allergySafeNote: rawAllergies.length ? (isZh ? (r.allergySafeNoteZh || "提供無過敏原餐點選項") : (r.allergySafeNoteEn || "Allergen-safe options available")) : "",
            lat: r.lat, lng: r.lng,
            openRiceUrl: r.openRiceUrl || `https://www.openrice.com/zh/hongkong/restaurants?what=${encodeURIComponent(r.nameZh || r.nameEn)}`,
          }));
        }
        const googleTop15Spots = ((C.GOOGLE_TOP15_SPOTS_BY_COUNTRY && C.GOOGLE_TOP15_SPOTS_BY_COUNTRY[country]) || []).map((s, idx) => ({
          id: s.id, rank: idx + 1, name: isZh ? s.nameZh : s.nameEn, desc: isZh ? s.descZh : s.descEn,
          area: isZh ? (s.areaZh || country) : (s.areaEn || country), googleRating: s.googleRating || "4.6",
          isIndoor: Boolean(s.isIndoor), lat: s.lat, lng: s.lng,
        }));
        const shoppingItemTypes = (C.SHOPPING_ITEM_TYPES || []).map((sh) => ({ id: sh.id, label: isZh ? sh.zh : sh.en }));
        return { country, lang, foodAllergies: rawAllergies, foodAllergy: rawAllergies[0] || "none", batchOffset, foodAllergyOptions, restaurantTypes, openRiceByType, googleTop15Spots, shoppingItemTypes };
      }

      if (path === "/api/agents/trip_planner/resolve-link") {
        const rawUrl = String(body.url || "").trim();
        const country = body.country || ts.country || "Taiwan";
        const reg0 = getRegions(country, body.selectedRegionIds || ts.selectedRegionIds)[0] || { label: country, lat: 25.033, lng: 121.5654 };
        let name = "";
        let lat = reg0.lat;
        let lng = reg0.lng;
        try {
          const u = new URL(rawUrl.startsWith("http") ? rawUrl : `https://${rawUrl}`);
          const dec = decodeURIComponent(u.pathname + " " + u.search);
          const cm = dec.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
          if (cm) { lat = parseFloat(cm[1]); lng = parseFloat(cm[2]); }
          const pm = u.pathname.match(/\/place\/([^/]+)/);
          if (pm) name = decodeURIComponent(pm[1]).replace(/\+/g, " ");
        } catch (e) {}
        if (!name) name = isZh ? "自訂必去餐廳" : "Custom Saved Restaurant";
        const restaurant = { name, address: reg0.label, url: rawUrl, lat, lng };
        const prev = (ts.preferences && Array.isArray(ts.preferences.customRestaurants)) ? ts.preferences.customRestaurants : [];
        return { restaurant, customRestaurants: [...prev, restaurant] };
      }

      if (path === "/api/agents/trip_planner/save-preferences") {
        const mergedTs = { ...ts, country: body.country || ts.country, startDate: body.startDate || ts.startDate, endDate: body.endDate || ts.endDate, selectedRegionIds: body.selectedRegionIds || ts.selectedRegionIds, preferences: body.preferences || ts.preferences || {} };
        const dates = parseTripDates(mergedTs.startDate, mergedTs.endDate);
        const pool = collectSavedPool(mergedTs, lang);
        const existing = (mergedTs.preferences.dailyMainlines && mergedTs.preferences.dailyMainlines.length === dates.length)
          ? mergedTs.preferences.dailyMainlines
          : dates.map((d, i) => ({
              dayIndex: i, date: d,
              mainlineIds: pool.filter((_, idx) => idx % dates.length === i).slice(0, 2).map((p) => p.id),
              selectedNearbyIds: [], selectedIndoorIds: [],
            }));
        return buildMainlineSuggestions(mergedTs, existing, {}, lang);
      }

      if (path === "/api/agents/trip_planner/mainline-suggestions") {
        return buildMainlineSuggestions(ts, Array.isArray(body.dailyMainlines) ? body.dailyMainlines : [], body.indoorOffsets || {}, lang);
      }

      if (path === "/api/agents/trip_planner/generate") {
        const country = body.country || ts.country || "Japan";
        const startDate = body.startDate || ts.startDate || "2026-08-10";
        const endDate = body.endDate || ts.endDate || "2026-08-14";
        const regions = getRegions(country, body.selectedRegionIds || ts.selectedRegionIds);
        const hotel = ts.hotel && ts.hotel.name ? ts.hotel : { name: isZh ? `${regions[0].zh}市中心酒店` : `${regions[0].en} Central Hotel`, address: regions[0].label, lat: regions[0].lat, lng: regions[0].lng };
        const dates = parseTripDates(startDate, endDate);
        const pool = collectSavedPool({ ...ts, country, preferences: body.preferences || ts.preferences }, lang);
        const poolById = Object.fromEntries(pool.map((p) => [p.id, p]));
        const dailyMainlines = (body.preferences && body.preferences.dailyMainlines) || (ts.preferences && ts.preferences.dailyMainlines) || [];
        const mainSug = dailyMainlines.length ? buildMainlineSuggestions(ts, dailyMainlines, {}, lang).suggestionsByDay : [];
        const allSpots = (C.GOOGLE_TOP15_SPOTS_BY_COUNTRY && C.GOOGLE_TOP15_SPOTS_BY_COUNTRY[country]) || [];

        const days = dates.map((dStr, dIdx) => {
          const reg = regions[Math.min(dIdx, regions.length - 1)] || regions[0];
          const dm = dailyMainlines[dIdx];
          const sug = mainSug[dIdx];
          let stops = [];
          if (dm) {
            (dm.mainlineIds || []).forEach((id) => { if (poolById[id]) stops.push(poolById[id]); });
            if (sug) (dm.selectedNearbyIds || []).forEach((nid) => { const h = (sug.nearby || []).find((x) => x.id === nid); if (h) stops.push(h); });
          }
          if (!stops.length) stops = pool.filter((_, idx) => idx % dates.length === dIdx);
          if (stops.length < 3) {
            for (const s of allSpots.slice(dIdx * 3, dIdx * 3 + 4)) {
              const title = isZh ? s.nameZh : s.nameEn;
              if (!stops.some((x) => x.title === title) && stops.length < 4) {
                stops.push({ title, desc: isZh ? s.descZh : s.descEn, badge: "Google Top 15", lat: s.lat, lng: s.lng });
              }
            }
          }
          stops = stops.slice(0, 4);
          const ordered = [];
          let cLat = Number(hotel.lat || reg.lat), cLng = Number(hotel.lng || reg.lng);
          const rem = [...stops];
          while (rem.length) {
            let bi = 0, bd = Infinity;
            rem.forEach((p, i) => { const d = haversineKm(cLat, cLng, Number(p.lat), Number(p.lng)); if (d < bd) { bd = d; bi = i; } });
            const pk = rem.splice(bi, 1)[0];
            ordered.push(pk);
            cLat = Number(pk.lat); cLng = Number(pk.lng);
          }

          const slots = [];
          let startH = 10;
          if (dIdx === 0) {
            const arrT = snap15(toMins((ts.flight && ts.flight.outboundLeg && ts.flight.outboundLeg.arrTime) || "13:15"), true);
            slots.push({
              time: arrT, stayMinutes: 60, isAirportArrival: true, selectedOption: 0,
              options: [{ title: isZh ? `機場抵達 → 前往 ${hotel.name} 辦理入住` : `Airport Arrival → Transfer to ${hotel.name}`, desc: isZh ? "抵達後搭乘官方機場交通前往下榻酒店安頓行李。" : "Take official airport rail to hotel and drop bags.", badge: isZh ? "機場接駁" : "Airport Transfer", lat: Number(hotel.lat || reg.lat), lng: Number(hotel.lng || reg.lng) }],
              rainyBackup: { title: hotel.name, desc: "", lat: Number(hotel.lat || reg.lat), lng: Number(hotel.lng || reg.lng) },
            });
            startH = Math.min(18, parseInt(arrT.split(":")[0], 10) + 2);
          }
          ordered.forEach((st, idx) => {
            const h = Math.min(21, startH + idx * 2);
            slots.push({
              time: `${String(h).padStart(2, "0")}:00`, stayMinutes: 75, selectedOption: 0,
              options: [{ title: st.title, desc: st.desc, badge: st.badge || "", lat: Number(st.lat), lng: Number(st.lng) }],
              rainyBackup: { title: st.title, desc: st.desc, lat: Number(st.lat), lng: Number(st.lng) },
            });
          });
          if (dIdx === dates.length - 1 && dates.length > 1) {
            const depH = Math.max(8, (parseInt(((ts.flight && ts.flight.returnLeg && ts.flight.returnLeg.depTime) || "14:50").split(":")[0], 10) || 14) - 3);
            slots.push({
              time: `${String(depH).padStart(2, "0")}:00`, stayMinutes: 75, isAirportDeparture: true, selectedOption: 0,
              options: [{ title: isZh ? "酒店退房 → 前往機場搭機返港" : "Hotel Check-out → Airport Departure", desc: isZh ? `預留充足時間從 ${hotel.name} 前往機場。` : `Depart ${hotel.name} for international airport.`, badge: isZh ? "返港航班" : "Departure", lat: Number(hotel.lat || reg.lat), lng: Number(hotel.lng || reg.lng) }],
              rainyBackup: { title: hotel.name, desc: "", lat: Number(hotel.lat || reg.lat), lng: Number(hotel.lng || reg.lng) },
            });
          }
          return {
            date: dStr, regionTag: reg.label,
            tabTitle: isZh ? `第 ${dIdx + 1} 天 (${dStr.slice(5)})` : `Day ${dIdx + 1} (${dStr.slice(5)})`,
            summaryTitle: isZh ? `第 ${dIdx + 1} 天 (${dStr}) • ${reg.zh}` : `Day ${dIdx + 1} (${dStr}) • ${reg.en}`,
            summaryDesc: isZh ? "已依地理位置最佳路線排序並同步官方交通時間。" : "Geographically optimized route with official transit times.",
            slots,
          };
        });
        return { days: recalculateDaySlots(country, days, hotel, false, lang) };
      }

      if (path === "/api/agents/trip_planner/recalculate-transit") {
        const days = Array.isArray(body.days) ? JSON.parse(JSON.stringify(body.days)) : [];
        if (body.dayIndex !== undefined && body.slotIndex !== undefined && days[body.dayIndex]?.slots?.[body.slotIndex]) {
          if (body.selectedOption !== undefined) days[body.dayIndex].slots[body.slotIndex].selectedOption = body.selectedOption;
          if (body.customStayMinutes) days[body.dayIndex].slots[body.slotIndex].stayMinutes = body.customStayMinutes;
        }
        return { days: recalculateDaySlots(ts.country || "Japan", days, ts.hotel, false, lang) };
      }

      if (path === "/api/agents/trip_planner/reorder") {
        const days = Array.isArray(body.days) ? JSON.parse(JSON.stringify(body.days)) : [];
        const { fromDayIndex, fromSlotIndex, toDayIndex, toSlotIndex } = body;
        if (days[fromDayIndex]?.slots?.[fromSlotIndex] && days[toDayIndex]) {
          const [moved] = days[fromDayIndex].slots.splice(fromSlotIndex, 1);
          if (toSlotIndex === null || toSlotIndex === undefined) days[toDayIndex].slots.push(moved);
          else days[toDayIndex].slots.splice(toSlotIndex, 0, moved);
        }
        return { days: recalculateDaySlots(ts.country || "Japan", days, ts.hotel, false, lang) };
      }

      if (path === "/api/agents/trip_planner/slot-time") {
        const days = Array.isArray(body.days) ? JSON.parse(JSON.stringify(body.days)) : [];
        const { dayIndex, slotIndex, time, sortByTime, cascadeFollowing } = body;
        const doCascade = cascadeFollowing !== undefined ? Boolean(cascadeFollowing) : !sortByTime;
        if (days[dayIndex]?.slots?.[slotIndex]) {
          if (time) days[dayIndex].slots[slotIndex].time = time;
          if (sortByTime) days[dayIndex].slots.sort((a, b) => String(a.time || "").localeCompare(String(b.time || "")));
        }
        const recomputed = recalculateDaySlots(ts.country || "Japan", days, ts.hotel, false, lang);
        if (doCascade && !sortByTime && recomputed[dayIndex]?.slots?.[slotIndex]) {
          cascadeFromIndex(recomputed[dayIndex].slots, slotIndex);
        }
        return { days: recomputed };
      }

      if (path === "/api/agents/trip_planner/insert-slot") {
        const days = Array.isArray(body.days) ? JSON.parse(JSON.stringify(body.days)) : [];
        const dIdx = Number(body.dayIndex || 0);
        if (days[dIdx]) {
          const slots = days[dIdx].slots || [];
          const insIdx = body.insertIndex === null || body.insertIndex === undefined ? slots.length : Math.max(0, Math.min(slots.length, Number(body.insertIndex)));
          const reg = getRegions(ts.country || "Japan", ts.selectedRegionIds)[0] || { lat: 25.033, lng: 121.5654 };
          const lat = body.lat !== undefined && body.lat !== null ? Number(body.lat) : Number((ts.hotel && ts.hotel.lat) || reg.lat);
          const lng = body.lng !== undefined && body.lng !== null ? Number(body.lng) : Number((ts.hotel && ts.hotel.lng) || reg.lng);
          const stayMinutes = Math.max(15, Math.min(240, Number(body.stayMinutes || 75)));
          const startTime = insIdx > 0 && slots[insIdx - 1]
            ? snap15(toMins(slots[insIdx - 1].time) + Number(slots[insIdx - 1].stayMinutes || 75) + 15, true)
            : "10:00";
          const title = String(body.title || (isZh ? "自訂行程" : "Custom Stop"));
          const desc = String(body.desc || body.address || "");
          slots.splice(insIdx, 0, {
            time: startTime, stayMinutes, selectedOption: 0,
            options: [{ title, desc, badge: body.badge || (isZh ? "已插入" : "Inserted"), lat, lng }],
            rainyBackup: { title, desc, lat, lng },
          });
          days[dIdx].slots = slots;
          const recomputed = recalculateDaySlots(ts.country || "Japan", days, ts.hotel, false, lang);
          cascadeFromIndex(recomputed[dIdx].slots, insIdx);
          return { days: recomputed };
        }
        return { days };
      }

      if (path === "/api/agents/trip_planner/delete-slot") {
        const days = Array.isArray(body.days) ? JSON.parse(JSON.stringify(body.days)) : [];
        const dIdx = Number(body.dayIndex || 0);
        const sIdx = Number(body.slotIndex || 0);
        if (days[dIdx]?.slots?.[sIdx]) days[dIdx].slots.splice(sIdx, 1);
        const recomputed = recalculateDaySlots(ts.country || "Japan", days, ts.hotel, false, lang);
        if (recomputed[dIdx]?.slots?.length && sIdx > 0 && sIdx < recomputed[dIdx].slots.length) {
          cascadeFromIndex(recomputed[dIdx].slots, sIdx - 1);
        }
        return { days: recomputed };
      }

      if (path === "/api/agents/ui_designer/export-webapp") {
        const days = Array.isArray(body.days) ? body.days : [];
        const htmlContent = renderStandaloneAppHtml(ts, days, lang);
        const filename = `${(ts.country || "trip").replace(/\s+/g, "_")}_${ts.startDate || "app"}_mobile_app.html`;
        return { ok: true, filename, htmlContent };
      }

      return { ok: true };
    },
  };
})();
