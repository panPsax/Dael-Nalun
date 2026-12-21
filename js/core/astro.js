import { MONTHS } from "./data.js";
import { gregorianDateToArbion, getLongCycles } from "./calendar.js";

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;

export function mod360(x) { return ((x % 360) + 360) % 360; }
export function toJulian(date) { return date.getTime() / 86400000 + 2440587.5; }
export function fromJulian(jd) { return new Date((jd - 2440587.5) * 86400000); }

// --- Časová pásma (z souřadnic / Open-Meteo IANA zóny) ---
export function resolveTimeZone(lat, lon, explicitTz = null) {
  if (explicitTz) return explicitTz;
  if (lat >= 48.2 && lat <= 51.3 && lon >= 12.0 && lon <= 19.0) {
    return "Europe/Prague";
  }
  const offsetHours = Math.max(-12, Math.min(14, Math.round(lon / 15)));
  // Etc/GMT má obrácené znaménko!
  if (offsetHours === 0) return "UTC";
  return offsetHours > 0 ? `Etc/GMT-${offsetHours}` : `Etc/GMT+${Math.abs(offsetHours)}`;
}

export function getDatePartsInTz(date, tz) {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  });
  const map = {};
  fmt.formatToParts(date).forEach(p => { map[p.type] = p.value; });
  return {
    y: Number(map.year),
    m: Number(map.month) - 1,
    d: Number(map.day),
    hh: Number(map.hour) === 24 ? 0 : Number(map.hour),
    mm: Number(map.minute)
  };
}

export function formatTimeInTz(date, tz) {
  if (!date) return "—";
  try {
    return new Intl.DateTimeFormat("cs-CZ", {
      timeZone: tz,
      hour: "2-digit",
      minute: "2-digit"
    }).format(date);
  } catch {
    return date.toLocaleTimeString("cs-CZ", { hour: "2-digit", minute: "2-digit" });
  }
}

export function formatDateInputInTz(date, tz) {
  const p = getDatePartsInTz(date, tz);
  return `${p.y}-${String(p.m + 1).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
}

export function formatTimeInputInTz(date, tz) {
  const p = getDatePartsInTz(date, tz);
  return `${String(p.hh).padStart(2, "0")}:${String(p.mm).padStart(2, "0")}`;
}

// Převede "YYYY-MM-DD" + "HH:MM" interpretované v časové zóně `tz` na přesný Date (UTC instant)
export function wallTimeToDate(dateStr, timeStr, tz) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const [hh, mm] = (timeStr || "12:00").split(":").map(Number);
  const naiveUtc = Date.UTC(y, m - 1, d, hh, mm, 0);
  // Iterativní zpřesnění kvůli letnímu času
  let guess = new Date(naiveUtc);
  for (let i = 0; i < 2; i++) {
    const p = getDatePartsInTz(guess, tz);
    const asUtc = Date.UTC(p.y, p.m, p.d, p.hh, p.mm, 0);
    guess = new Date(guess.getTime() + (naiveUtc - asUtc));
  }
  return guess;
}

// --- Slunce ---
export function getSunLongitude(date) {
  const d = toJulian(date) - 2451545.0;
  const M = mod360(357.5291 + 0.98560028 * d);
  const C = 1.9148 * Math.sin(M * DEG) + 0.0200 * Math.sin(2 * M * DEG) + 0.0003 * Math.sin(3 * M * DEG);
  return mod360(M + C + 180 + 102.9372);
}

export function getSunTimesForDate(y, m, d, lat, lon) {
  const noonUTC = Date.UTC(y, m, d, 12, 0, 0);
  const jdNoon = noonUTC / 86400000 + 2440587.5;
  const n = Math.round(jdNoon - 2451545.0 + 0.0008);
  const jStar = n - lon / 360;
  const M = mod360(357.5291 + 0.98560028 * jStar);
  const C = 1.9148 * Math.sin(M * DEG) + 0.0200 * Math.sin(2 * M * DEG) + 0.0003 * Math.sin(3 * M * DEG);
  const lambda = mod360(M + C + 180 + 102.9372);
  const jTransit = 2451545.0 + jStar + 0.0053 * Math.sin(M * DEG) - 0.0069 * Math.sin(2 * lambda * DEG);
  const sinDec = Math.sin(lambda * DEG) * Math.sin(23.4397 * DEG);
  const cosDec = Math.cos(Math.asin(sinDec));
  const cosOmega = (Math.sin(-0.833 * DEG) - Math.sin(lat * DEG) * sinDec) / (Math.cos(lat * DEG) * cosDec);

  if (cosOmega >= 1 || cosOmega <= -1) {
    return { sunrise: new Date(Date.UTC(y, m, d, 6, 0)), sunset: new Date(Date.UTC(y, m, d, 18, 0)), solarLon: lambda };
  }
  const omega = Math.acos(cosOmega) * RAD;
  return {
    sunrise: fromJulian(jTransit - omega / 360),
    sunset: fromJulian(jTransit + omega / 360),
    solarLon: lambda
  };
}

// --- Měsíc ---
export function getMoonEcliptic(date) {
  const d = toJulian(date) - 2451545.0;
  const Lm = mod360(218.3164477 + 13.17639648 * d);
  const Mm = mod360(134.9633964 + 13.06499295 * d);
  const Ms = mod360(357.5291092 + 0.98560028 * d);
  const D  = mod360(297.8501921 + 12.19074912 * d);
  const F  = mod360(93.2720950  + 13.22935024 * d);

  const lon = mod360(
    Lm
    + 6.289 * Math.sin(Mm * DEG)
    - 1.274 * Math.sin((Mm - 2 * D) * DEG)
    + 0.658 * Math.sin(2 * D * DEG)
    + 0.214 * Math.sin(2 * Mm * DEG)
    - 0.186 * Math.sin(Ms * DEG)
    - 0.114 * Math.sin(2 * F * DEG)
  );
  const latEcl =
    5.128 * Math.sin(F * DEG)
    + 0.280 * Math.sin((Mm + F) * DEG)
    - 0.278 * Math.sin((F - Mm) * DEG)
    - 0.173 * Math.sin((F - 2 * D) * DEG);
  const parallax =
    0.9507
    + 0.0518 * Math.cos(Mm * DEG)
    + 0.0095 * Math.cos((Mm - 2 * D) * DEG)
    + 0.0078 * Math.cos(2 * D * DEG)
    + 0.0028 * Math.cos(2 * Mm * DEG);

  return { lon, latEcl, parallax, d };
}

export function getMoonAltitude(date, lat, lon) {
  const { lon: lam, latEcl: bet, parallax, d } = getMoonEcliptic(date);
  const eps = (23.4393 - 0.0000004 * d) * DEG;
  const lR = lam * DEG, bR = bet * DEG;

  const sinDec = Math.sin(bR) * Math.cos(eps) + Math.cos(bR) * Math.sin(eps) * Math.sin(lR);
  const dec = Math.asin(Math.max(-1, Math.min(1, sinDec)));
  const yEq = Math.sin(lR) * Math.cos(eps) - Math.tan(bR) * Math.sin(eps);
  const xEq = Math.cos(lR);
  const ra = mod360(Math.atan2(yEq, xEq) * RAD);

  const gmst = mod360(280.46061837 + 360.98564736629 * d);
  const H = (gmst + lon - ra) * DEG;
  const latR = lat * DEG;
  const sinAlt = Math.sin(latR) * Math.sin(dec) + Math.cos(latR) * Math.cos(dec) * Math.cos(H);
  const geomAlt = Math.asin(Math.max(-1, Math.min(1, sinAlt))) * RAD;
  const topoAlt = geomAlt - parallax * Math.cos(geomAlt * DEG);
  const h0 = 0.7275 * parallax - 0.5667;
  return { geomAlt, topoAlt, diff: geomAlt - h0 };
}

export function getMoonTimesForLocalDate(y, m, d, lat, lon, tz) {
  const dateStr = `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const startDay = wallTimeToDate(dateStr, "00:00", tz);
  let moonrise = null, moonset = null;
  let prev = getMoonAltitude(startDay, lat, lon);

  for (let min = 10; min <= 1440; min += 10) {
    const curDt = new Date(startDay.getTime() + min * 60000);
    const cur = getMoonAltitude(curDt, lat, lon);
    if (!moonrise && prev.diff < 0 && cur.diff >= 0) {
      const frac = -prev.diff / (cur.diff - prev.diff);
      moonrise = new Date(startDay.getTime() + (min - 10 + frac * 10) * 60000);
    }
    if (!moonset && prev.diff >= 0 && cur.diff < 0) {
      const frac = prev.diff / (prev.diff - cur.diff);
      moonset = new Date(startDay.getTime() + (min - 10 + frac * 10) * 60000);
    }
    prev = cur;
  }
  return { moonrise, moonset };
}

export function getMoonData(date, lat, lon, tz) {
  const { lon: moonLon } = getMoonEcliptic(date);
  const sunLon = getSunLongitude(date);
  const elong = mod360(moonLon - sunLon);
  const illum = (1 - Math.cos(elong * DEG)) / 2;
  const ageDays = (elong / 360) * 29.530588853;

  let phaseKey, phaseCz, phaseRila, phaseNote;
  if (elong < 22.5 || elong >= 337.5) {
    phaseKey = "new"; phaseCz = "Nov"; phaseRila = "Daevar-Linn";
    phaseNote = "Minimální aktivita na povrchu, intenzivní proudění v kořenech. Vhodné pro hlubokou meditaci.";
  } else if (elong < 67.5) {
    phaseKey = "waxing_crescent"; phaseCz = "Dorůstající srpek"; phaseRila = "Daevar-Linn → Nim";
    phaseNote = "Přechod z kořenové aktivity k pomalému vzestupu.";
  } else if (elong < 112.5) {
    phaseKey = "first_quarter"; phaseCz = "První čtvrť"; phaseRila = "Daevar-Nim";
    phaseNote = "Lesní Síla zřetelně stoupá – příznivé pro aktivační rituály a práci s rostoucí energií.";
  } else if (elong < 157.5) {
    phaseKey = "waxing_gibbous"; phaseCz = "Dorůstající Měsíc"; phaseRila = "Daevar-Nim → Vaelin";
    phaseNote = "Pole houstne směrem k vrcholu úplňkové aktivity.";
  } else if (elong < 202.5) {
    phaseKey = "full"; phaseCz = "Úplněk"; phaseRila = "Daevar-Vaelin";
    phaseNote = "Maximum lunární aktivity Pole – nejlepší čas pro kontakt s Průvodci a Průlomy.";
  } else if (elong < 247.5) {
    phaseKey = "waning_gibbous"; phaseCz = "Couvající Měsíc"; phaseRila = "Daevar-Vaelin → Mor";
    phaseNote = "Doznívání vrcholné vlny, vhodné ke zpracování vhledů.";
  } else if (elong < 292.5) {
    phaseKey = "last_quarter"; phaseCz = "Poslední čtvrť"; phaseRila = "Daevar-Mor";
    phaseNote = "Intenzita klesá, prostor pro transformační práci a možná nečekaná prolomení bariéry.";
  } else {
    phaseKey = "waning_crescent"; phaseCz = "Ubývající srpek"; phaseRila = "Daevar-Mor → Linn";
    phaseNote = "Stahování energie zpět ke klidu a do podzemní sítě.";
  }

  const daysToFull = (((180 - elong + 360) % 360) / 360) * 29.530588853;
  const isSoborianVarda = daysToFull > 0 && daysToFull <= 3.0;

  let alt = null, times = { moonrise: null, moonset: null };
  if (typeof lat === "number" && typeof lon === "number") {
    alt = getMoonAltitude(date, lat, lon);
    const localParts = getDatePartsInTz(date, tz);
    times = getMoonTimesForLocalDate(localParts.y, localParts.m, localParts.d, lat, lon, tz);
  }

  return {
    elong, illum, ageDays, phaseKey, phaseCz, phaseRila, phaseNote,
    isSoborianVarda, moonLon, alt, moonrise: times.moonrise, moonset: times.moonset
  };
}

// --- Planety (P) ---
function getPlanetaryLongitude(planet, d) {
  const els = {
    earth:   { N: 0, i: 0, w: 102.947, a: 1.0000, e: 0.01671, M0: 100.464, n: 0.985609 },
    mercury: { N: 48.331, i: 7.005, w: 29.124, a: 0.38710, e: 0.20563, M0: 174.795, n: 4.092334 },
    venus:   { N: 76.680, i: 3.395, w: 54.884, a: 0.72333, e: 0.00677, M0: 50.416, n: 1.602130 },
    mars:    { N: 49.558, i: 1.850, w: 286.502, a: 1.52368, e: 0.09340, M0: 19.373, n: 0.524021 },
    jupiter: { N: 100.464, i: 1.303, w: 273.867, a: 5.20260, e: 0.04849, M0: 20.020, n: 0.083085 },
    saturn:  { N: 113.665, i: 2.489, w: 339.392, a: 9.55491, e: 0.05555, M0: 317.020, n: 0.033444 }
  };
  const helioXY = (p) => {
    const M = mod360(p.M0 + p.n * d) * DEG;
    const E = M + p.e * Math.sin(M) * (1 + p.e * Math.cos(M));
    const xv = p.a * (Math.cos(E) - p.e);
    const yv = p.a * Math.sqrt(1 - p.e * p.e) * Math.sin(E);
    const v = Math.atan2(yv, xv);
    const r = Math.hypot(xv, yv);
    const N = p.N * DEG, vw = v + p.w * DEG, inc = p.i * DEG;
    return {
      x: r * (Math.cos(N) * Math.cos(vw) - Math.sin(N) * Math.sin(vw) * Math.cos(inc)),
      y: r * (Math.sin(N) * Math.cos(vw) + Math.cos(N) * Math.sin(vw) * Math.cos(inc))
    };
  };
  const E = helioXY(els.earth);
  const P = helioXY(els[planet]);
  return mod360(Math.atan2(P.y - E.y, P.x - E.x) * RAD);
}

export function evaluatePlanetaryFactor(date) {
  const d = toJulian(date) - 2451545.0;
  const bodies = [
    { name: "Slunce", lon: getSunLongitude(date) },
    { name: "Měsíc", lon: getMoonEcliptic(date).lon },
    { name: "Merkur", lon: getPlanetaryLongitude("mercury", d) },
    { name: "Venuše", lon: getPlanetaryLongitude("venus", d) },
    { name: "Mars", lon: getPlanetaryLongitude("mars", d) },
    { name: "Jupiter", lon: getPlanetaryLongitude("jupiter", d) },
    { name: "Saturn", lon: getPlanetaryLongitude("saturn", d) }
  ];
  let score = 1;
  const found = [];
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      let diff = Math.abs(bodies[i].lon - bodies[j].lon);
      if (diff > 180) diff = 360 - diff;
      if (diff <= 7) { score += 1.5; found.push(`${bodies[i].name} ☌ ${bodies[j].name}`); }
      else if (Math.abs(diff - 180) <= 7) { score += 1.5; found.push(`${bodies[i].name} ☍ ${bodies[j].name}`); }
      else if (Math.abs(diff - 120) <= 5) { score += 1.0; found.push(`${bodies[i].name} △ ${bodies[j].name}`); }
      else if (Math.abs(diff - 90) <= 5) { score += 1.0; found.push(`${bodies[i].name} □ ${bodies[j].name}`); }
    }
  }
  return { P: Math.min(10, Math.max(1, Math.round(score))), aspects: found.slice(0, 5) };
}

export function checkKyriavarNewMoonInYear(arbStartYear, lat, lon) {
  const endY = arbStartYear + 1;
  const startSun = getSunTimesForDate(endY, 11, 16, lat, lon).sunrise;
  const endSun = getSunTimesForDate(endY, 11, 21, lat, lon).sunrise;
  const stepMs = 2 * 3600 * 1000;

  let t = startSun.getTime();
  let prevElong = mod360(getMoonEcliptic(new Date(t)).lon - getSunLongitude(new Date(t)));

  while (t < endSun.getTime()) {
    const prevT = t;
    t = Math.min(t + stepMs, endSun.getTime());
    const curElong = mod360(getMoonEcliptic(new Date(t)).lon - getSunLongitude(new Date(t)));
    if (prevElong > 300 && curElong < 60) {
      const span = (360 - prevElong) + curElong;
      const frac = span > 0 ? (360 - prevElong) / span : 0.5;
      return new Date(prevT + frac * (t - prevT));
    }
    prevElong = curElong;
  }
  return null;
}

// Jediný kanonický výpočet celého stavu (sdílený Orlojem, Zápisníkem, Mapou i Etheieou)
export function computeArbionState({ dt, lat, lon, tz, mFactor = 5, fFactor = 1.0, pheno = {} }) {
  const resolvedTz = resolveTimeZone(lat, lon, tz);
  const local = getDatePartsInTz(dt, resolvedTz);
  const sunToday = getSunTimesForDate(local.y, local.m, local.d, lat, lon);

  let vy = local.y, vm = local.m, vd = local.d;
  let isBeforeDawn = false;
  let vardaStart, vardaEnd;

  if (dt < sunToday.sunrise) {
    isBeforeDawn = true;
    const prev = new Date(Date.UTC(local.y, local.m, local.d - 1));
    vy = prev.getUTCFullYear(); vm = prev.getUTCMonth(); vd = prev.getUTCDate();
    vardaStart = getSunTimesForDate(vy, vm, vd, lat, lon).sunrise;
    vardaEnd = sunToday.sunrise;
  } else {
    const next = new Date(Date.UTC(local.y, local.m, local.d + 1));
    vardaStart = sunToday.sunrise;
    vardaEnd = getSunTimesForDate(next.getUTCFullYear(), next.getUTCMonth(), next.getUTCDate(), lat, lon).sunrise;
  }

  const arb = gregorianDateToArbion(vy, vm, vd);
  const monthObj = MONTHS[arb.monthIdx];
  const cycles = getLongCycles(arb.arbStartYear);
  const moon = getMoonData(dt, lat, lon, resolvedTz);
  const planets = evaluatePlanetaryFactor(dt);
  const sunLon = getSunLongitude(dt);

  const isAscent = sunLon >= 270 || sunLon < 90;
  const mod90 = sunLon % 90;
  const distCard = mod90 > 45 ? 90 - mod90 : mod90;
  const S = Math.round(1 + 9 * (1 - distCard / 45));
  const L = Math.round(1 + 9 * moon.illum);

  let C = 0.8;
  if (cycles.year7 === 7) C += 0.4;
  if (cycles.year13 === 13) C += 0.4;
  if (arb.monthIdx === 6 || arb.monthIdx === 12) C += 0.3;
  if (cycles.year91 === 91) C += 0.4;
  C = Math.min(2.0, Math.round(C * 10) / 10);

  const M = Math.max(1, Math.min(10, Number(mFactor) || 5));
  const F = Math.max(0.5, Math.min(2.0, Number(fFactor) || 1.0));
  const arithKana = Math.round((S + L + planets.P + C + M) * F * 10) / 10;

  const isoVarda = `${vy}-${String(vm + 1).padStart(2, "0")}-${String(vd).padStart(2, "0")}`;
  const holidays = [];
  if (arb.monthIdx === 0 && arb.dayNum === 1) holidays.push({ key: "ghuntu", label: "Larnach-Ghuntu (Zrození Lesního Boha)" });
  if (arb.monthIdx === 3 && arb.dayNum === 1) holidays.push({ key: "mael", label: "Elaren-Mael (Jarní rovnodennost)" });
  if (arb.monthIdx === 6 && arb.dayNum === 3) holidays.push({ key: "nairvael", label: "Nimae-Nairvael (Plodnost Lesní Bohyně)" });
  if (arb.monthIdx === 9 && arb.dayNum === 6) holidays.push({ key: "tartar", label: "Elai-Tartar (Pravda života)" });
  if (arb.monthIdx === 12) holidays.push({ key: "varda_erech", label: "Varda-Erech (Bezčasí)" });
  if (arb.monthIdx === 6 && moon.phaseKey === "full") holidays.push({ key: "eryvion", label: "Daevar-Vaelin-Eryvion (Noc extatického vidění)" });
  if (arb.monthIdx === 12 && moon.phaseKey === "new") holidays.push({ key: "zennah", label: "Daevar-Linn-Zennah (Den jednoty)!" });
  if (moon.isSoborianVarda) holidays.push({ key: "soborian", label: "Soborian-Varda (Dny tvorů)" });
  if (pheno.flower === isoVarda) holidays.push({ key: "taraen", label: "Vien-Taraen (První lesní květ)" });
  if (pheno.leaf === isoVarda) holidays.push({ key: "ebrin", label: "Larnach-Ébrin (Odchod Listí)" });

  const kyriavarNewMoon = checkKyriavarNewMoonInYear(arb.arbStartYear, lat, lon);

  return {
    dt, tz: resolvedTz, local, isoVarda, vardaDateUTC: { y: vy, m: vm, d: vd },
    isBeforeDawn, sunToday, vardaStart, vardaEnd,
    arb, monthObj, cycles, moon, planets, sunLon, isAscent,
    S, L, P: planets.P, C, M, F, arithKana, holidays, kyriavarNewMoon
  };
}

export function getArithVerdict(ak) {
  if (ak <= 20) return "Minimální pravděpodobnost (slabé Mihotavé Průlomy)";
  if (ak <= 40) return "Nízká pravděpodobnost (Mihotavé a Mělké Průlomy)";
  if (ak <= 60) return "Střední pravděpodobnost (možné Mělké Průlomy)";
  if (ak <= 80) return "Vysoká pravděpodobnost (Mělké a Hluboké Průlomy)";
  if (ak <= 100) return "Velmi vysoká pravděpodobnost (Hluboké Průlomy)";
  return "Extrémní pravděpodobnost (hranice nejtenčí – Úplný Průlom)";
}

// Geodezie (sdílená pro Mapu a Zápisník)
export function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const dLat = (lat2 - lat1) * DEG;
  const dLon = (lon2 - lon1) * DEG;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * DEG) * Math.cos(lat2 * DEG) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function computePolylineMeters(coords) {
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    total += haversineMeters(coords[i - 1][0], coords[i - 1][1], coords[i][0], coords[i][1]);
  }
  return Math.round(total);
}

export function formatDistance(meters) {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(2)} km`;
}

export function bearingDegrees(lat1, lon1, lat2, lon2) {
  const y = Math.sin((lon2 - lon1) * DEG) * Math.cos(lat2 * DEG);
  const x = Math.cos(lat1 * DEG) * Math.sin(lat2 * DEG) - Math.sin(lat1 * DEG) * Math.cos(lat2 * DEG) * Math.cos((lon2 - lon1) * DEG);
  return mod360(Math.atan2(y, x) * RAD);
}

export function bearingCardinal(deg) {
  const dirs = ["S", "SV", "V", "JV", "J", "JZ", "Z", "SZ"];
  return dirs[Math.round(deg / 45) % 8];
}
