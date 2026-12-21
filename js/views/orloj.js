import { CZECH_CITIES, MONTHS, HOLIDAY_DETAILS } from "../core/data.js";
import { numToRila, arbionToGregorianUTC } from "../core/calendar.js";
import {
  resolveTimeZone,
  formatTimeInTz,
  formatDateInputInTz,
  formatTimeInputInTz,
  wallTimeToDate,
  computeArbionState,
  getArithVerdict
} from "../core/astro.js";
import { searchLocations, reverseGeocode, computeVectorAndFlora } from "../core/weather.js";
import { getStore, saveStore, runtime, notifyRuntime } from "../core/store.js";
import { getMonthGlyph, getMonthGlyphInner } from "../ui/icons.js";
import { escapeHtml, showToast } from "../ui/toast.js";

const DEG = Math.PI / 180;

let _ctx = null; // { navigate, refreshWeather, updateHeader }
let _root = null;

export function mountOrloj(container, ctx) {
  _root = container;
  _ctx = ctx;

  container.innerHTML = `
    <div class="split-layout">
      <div class="sticky-col card center-col">
        <svg id="daelNalun" viewBox="-22 0 544 570" aria-label="Arbionský orloj Dael-Nalun"></svg>
        <div class="hero-block">
          <div id="orlojHolidayBadges" class="pill-list" style="justify-content:center; margin-bottom:6px;"></div>
          <div class="hero-title" id="orlojHeroDate">—</div>
          <div class="hero-sub" id="orlojHeroRila">—</div>
          <div class="muted-note" id="orlojHeroVardaNote">—</div>
        </div>
        <div class="grid-2" style="width:100%; margin-top:12px;">
          <div class="stat-box">
            <div class="stat-label">Symbol měsíce</div>
            <div class="symbol-preview-row">
              <div class="symbol-preview-icon">
                <svg id="orlojHeroSymbolSvg" width="32" height="32" viewBox="-12 -12 24 24"></svg>
              </div>
              <div>
                <div class="stat-val" id="orlojHeroSymbolName" style="font-size:0.86rem;">—</div>
                <div class="stat-sub" id="orlojHeroMonthDesc">—</div>
              </div>
            </div>
          </div>
          <div class="stat-box">
            <div class="stat-label">Měsíc (Daevar)</div>
            <div class="stat-val" id="orlojHeroMoon">—</div>
            <div class="stat-sub" id="orlojHeroMoonSub">—</div>
            <div class="stat-sub moon-times" id="orlojHeroMoonTimes">—</div>
          </div>
        </div>
      </div>

      <div class="stack">
        <!-- Převodník času -->
        <div class="card">
          <h2>
            <span>Převodník času (Varda ↔ Gregoriánský)</span>
            <span class="badge" id="orlojCycleBadge">—</span>
          </h2>
          <div class="tabs">
            <button type="button" class="tab-btn active" id="orlojTabGregBtn">Gregoriánský → Arbion</button>
            <button type="button" class="tab-btn" id="orlojTabArbBtn">Arbion → Gregoriánský</button>
          </div>
          <div id="orlojTabGreg">
            <div class="grid-2">
              <div>
                <label for="orlojGregDate">Datum</label>
                <input type="date" id="orlojGregDate" />
              </div>
              <div>
                <label for="orlojGregTime">Čas (dle časového pásma lokality)</label>
                <input type="time" id="orlojGregTime" />
              </div>
            </div>
            <div class="btn-row">
              <button type="button" class="primary" id="orlojNowBtn">Nyní (reálný čas)</button>
              <button type="button" id="orlojLogHereBtn">+ Zapsat záznam do Zápisníku</button>
            </div>
          </div>
          <div id="orlojTabArb" class="hidden">
            <div class="grid-3">
              <div>
                <label for="orlojArbYear">Arbionský rok (od prosince)</label>
                <input type="number" id="orlojArbYear" min="1612" max="2500" />
              </div>
              <div>
                <label for="orlojArbMonth">Měsíc Arbionu</label>
                <select id="orlojArbMonth"></select>
              </div>
              <div>
                <label for="orlojArbDay">Den (Varda)</label>
                <input type="number" id="orlojArbDay" min="1" max="31" value="1" />
              </div>
            </div>
            <div class="btn-row">
              <button type="button" class="primary" id="orlojApplyArbBtn">Převést na Gregoriánský</button>
            </div>
          </div>
          <div class="grid-2" style="margin-top:12px;">
            <div class="stat-box">
              <div class="stat-label">Ekvivalent &amp; Nebesa</div>
              <div class="stat-val" id="orlojConvGreg">—</div>
              <div class="stat-sub" id="orlojConvSun">—</div>
              <div class="stat-sub" id="orlojConvMoon">—</div>
            </div>
            <div class="stat-box">
              <div class="stat-label">Dlouhé cykly (od r. 1612)</div>
              <div class="stat-val" id="orlojConvLong">—</div>
              <div class="stat-sub" id="orlojConvYearCycle">—</div>
            </div>
          </div>
        </div>

        <!-- Karta období -->
        <div class="card">
          <h2>
            <span>Období &amp; Praxe</span>
            <span class="badge" id="orlojPeriodBadge">—</span>
          </h2>
          <div id="orlojRitualsList"></div>
          <div class="grid-2" style="margin-top:10px;">
            <div class="stat-box">
              <div class="stat-label">Strom / rostlina znamení</div>
              <div class="stat-val" id="orlojTree">—</div>
              <div class="stat-sub" id="orlojTreeAttr">—</div>
            </div>
            <div class="stat-box">
              <div class="stat-label">Zvíře znamení</div>
              <div class="stat-val" id="orlojAnimal">—</div>
              <div class="stat-sub" id="orlojAnimalAttr">—</div>
            </div>
          </div>
          <div class="stat-box" style="margin-top:10px;">
            <div class="stat-label">Vliv cyklů &amp; fáze Měsíce</div>
            <div class="stat-sub" id="orlojCyclesNote" style="color:var(--text);">—</div>
          </div>
          <div class="btn-row">
            <button type="button" id="orlojToEtheieaBtn">Vytvořit denní sigil v Etheiea →</button>
          </div>
        </div>

        <!-- Arith-Kana -->
        <div class="card">
          <h2>
            <span>Arith-Kana (Index Průlomu)</span>
            <span class="badge">(S + L + P + C + M) × F</span>
          </h2>
          <div class="arith-score">
            <div>
              <div class="stat-label">Index Průlomu</div>
              <div class="stat-val" id="orlojArithVerdict">—</div>
              <div class="stat-sub" id="orlojArithDetail">—</div>
            </div>
            <div class="arith-num" id="orlojArithTotal">—</div>
          </div>
          <div class="grid-2">
            <div class="stat-box">
              <label for="orlojInputM">M — Místní faktor: <strong id="orlojValM">5</strong></label>
              <input type="range" id="orlojInputM" min="1" max="10" step="1" />
              <div class="stat-sub">1–3 běžná krajina · 4–6 starý les · 7–10 silné Ohnisko</div>
            </div>
            <div class="stat-box">
              <label for="orlojInputF">F — Faktor Průvodce: <strong id="orlojValF">1.0</strong></label>
              <input type="range" id="orlojInputF" min="0.5" max="2.0" step="0.1" />
              <div class="stat-sub">0.5 klid · 1.0 bdělost · 1.5–2.0 Znamení / aktivita</div>
            </div>
          </div>
          <div class="grid-2" style="margin-top:10px;">
            <div class="stat-box">
              <div class="stat-label">Automatické faktory</div>
              <div class="stat-sub" id="orlojAutoFactors">—</div>
            </div>
            <div class="stat-box">
              <div class="stat-label">Planetární konstelace (P)</div>
              <div class="stat-sub" id="orlojPlanets">—</div>
            </div>
          </div>
        </div>

        <!-- Pole Lesní Síly & Poloha -->
        <div class="card">
          <h2>
            <span>Pole Lesní Síly &amp; Poloha</span>
            <span class="badge" id="orlojLocBadge">—</span>
          </h2>
          <div class="vector-box">
            <div class="vector-arrow-wrap">
              <svg id="orlojVectorArrow" width="32" height="32" viewBox="0 0 34 34">
                <line x1="17" y1="28" x2="17" y2="6" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>
                <polyline points="10,13 17,6 24,13" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
            </div>
            <div>
              <div class="stat-val" id="orlojVectorTitle">—</div>
              <div class="stat-sub" id="orlojVectorDesc">—</div>
            </div>
          </div>

          <div class="grid-2" style="margin-top:10px;">
            <div class="stat-box">
              <div class="stat-label">Vhodné dřeviny</div>
              <ul class="flora-list" id="orlojTreesList"></ul>
            </div>
            <div class="stat-box">
              <div class="stat-label">Byliny &amp; keře</div>
              <ul class="flora-list" id="orlojHerbsList"></ul>
            </div>
          </div>
          <div class="flora-warn hidden" id="orlojVectorWarn"></div>

          <div style="margin-top:12px; display:flex; flex-direction:column; gap:10px;">
            <div class="grid-2">
              <div>
                <label for="orlojPresetSel">Město nebo tvoje uložené místo</label>
                <select id="orlojPresetSel"></select>
              </div>
              <div>
                <label for="orlojSearchInp">Vyhledat obec / město (online)</label>
                <div class="search-row">
                  <input type="text" id="orlojSearchInp" placeholder="např. Blatná, Vídeň, Šumava…" autocomplete="off" />
                  <button type="button" id="orlojSearchBtn">Najít</button>
                </div>
              </div>
            </div>
            <div id="orlojSearchResults" class="city-results hidden"></div>

            <div class="grid-3">
              <div>
                <label for="orlojLat">Šířka (°N)</label>
                <input type="number" id="orlojLat" step="0.0001" />
              </div>
              <div>
                <label for="orlojLon">Délka (°E)</label>
                <input type="number" id="orlojLon" step="0.0001" />
              </div>
              <div>
                <label for="orlojTerrain">Typ krajiny</label>
                <select id="orlojTerrain">
                  <option value="forest">Hluboký les / rokle</option>
                  <option value="wetland">Mokřad / rybníky</option>
                  <option value="ridge">Hřeben / kopec</option>
                </select>
              </div>
            </div>
            <div class="btn-row" style="margin-top:0;">
              <button type="button" class="primary" id="orlojGpsBtn">Získat polohu (GPS)</button>
              <button type="button" id="orlojRefreshWeatherBtn">Obnovit počasí</button>
            </div>
            <div class="muted-note" id="orlojWeatherStatus">—</div>
          </div>
        </div>

        <!-- Fenologické svátky -->
        <div class="card">
          <h2>
            <span>Fenologické svátky (letošní milníky)</span>
            <span class="badge">Uloženo v Zápisníku</span>
          </h2>
          <div class="grid-2">
            <div class="stat-box">
              <div class="stat-label">Vien-Taraen (první lesní květ)</div>
              <div class="stat-val" id="orlojPhenoFlower">—</div>
              <div class="btn-row"><button type="button" id="orlojLogFlowerBtn">Zapsat dnešní Vardu</button></div>
            </div>
            <div class="stat-box">
              <div class="stat-label">Larnach-Ébrin (poslední list dubu)</div>
              <div class="stat-val" id="orlojPhenoLeaf">—</div>
              <div class="btn-row"><button type="button" id="orlojLogLeafBtn">Zapsat dnešní Vardu</button></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  // Naplnění výběru měsíců
  const mSel = _root.querySelector("#orlojArbMonth");
  MONTHS.forEach((m, idx) => {
    const o = document.createElement("option");
    o.value = String(idx);
    o.textContent = `${idx + 1}. ${m.rila} (${m.cz})`;
    mSel.appendChild(o);
  });

  bindOrlojEvents();
  refreshPresetOptions();
  renderOrlojView();
}

function bindOrlojEvents() {
  const q = (s) => _root.querySelector(s);

  q("#orlojTabGregBtn").onclick = () => switchTab("greg");
  q("#orlojTabArbBtn").onclick = () => switchTab("arb");

  q("#orlojNowBtn").onclick = () => {
    runtime.selectedTimeMs = Date.now();
    notifyRuntime("time");
    showToast("Nastaven aktuální čas.", "success", 1800);
  };

  q("#orlojLogHereBtn").onclick = () => {
    _ctx.navigate("zapisnik");
    notifyRuntime("open-new-entry");
  };

  q("#orlojToEtheieaBtn").onclick = () => {
    runtime.pendingFormulaForEtheiea = { mode: "daily" };
    _ctx.navigate("etheiea");
  };

  const onWallTimeChange = () => {
    const dStr = q("#orlojGregDate").value;
    const tStr = q("#orlojGregTime").value || "12:00";
    if (!dStr) return;
    const loc = getStore().settings.location;
    const tz = resolveTimeZone(loc.lat, loc.lon, loc.tz);
    runtime.selectedTimeMs = wallTimeToDate(dStr, tStr, tz).getTime();
    notifyRuntime("time");
  };
  q("#orlojGregDate").addEventListener("change", onWallTimeChange);
  q("#orlojGregTime").addEventListener("change", onWallTimeChange);

  q("#orlojApplyArbBtn").onclick = () => {
    const st = getStore();
    const loc = st.settings.location;
    const tz = resolveTimeZone(loc.lat, loc.lon, loc.tz);
    const arbY = parseInt(q("#orlojArbYear").value, 10) || 2025;
    const mIdx = parseInt(q("#orlojArbMonth").value, 10) || 0;
    const day = parseInt(q("#orlojArbDay").value, 10) || 1;
    const gUtc = arbionToGregorianUTC(arbY, mIdx, day);
    const dStr = `${gUtc.getUTCFullYear()}-${String(gUtc.getUTCMonth() + 1).padStart(2, "0")}-${String(gUtc.getUTCDate()).padStart(2, "0")}`;
    runtime.selectedTimeMs = wallTimeToDate(dStr, "12:00", tz).getTime();
    notifyRuntime("time");
  };

  q("#orlojInputM").addEventListener("input", () => {
    const st = getStore();
    st.settings.mFactor = parseInt(q("#orlojInputM").value, 10);
    saveStore("settings");
  });
  q("#orlojInputF").addEventListener("input", () => {
    const st = getStore();
    st.settings.fFactor = parseFloat(q("#orlojInputF").value);
    saveStore("settings");
  });

  q("#orlojTerrain").addEventListener("change", () => {
    const st = getStore();
    st.settings.location.terrain = q("#orlojTerrain").value;
    saveStore("location");
  });

  const onCoordChange = () => {
    const lat = parseFloat(q("#orlojLat").value);
    const lon = parseFloat(q("#orlojLon").value);
    if (isNaN(lat) || isNaN(lon)) return;
    applyLocation({ lat, lon, name: "Vlastní souřadnice", tz: null });
  };
  q("#orlojLat").addEventListener("change", onCoordChange);
  q("#orlojLon").addEventListener("change", onCoordChange);

  q("#orlojPresetSel").addEventListener("change", () => {
    const val = q("#orlojPresetSel").value;
    if (!val) return;
    if (val.startsWith("pl:")) {
      const pl = getStore().places.find(p => `pl:${p.id}` === val);
      if (pl) {
        q("#orlojSearchResults").classList.add("hidden");
        applyLocation({ lat: pl.lat, lon: pl.lon, name: pl.title, terrain: pl.terrain, defaultM: pl.mFactor, tz: null });
      }
    } else {
      const c = CZECH_CITIES.find(x => x.id === val);
      if (c) {
        q("#orlojSearchResults").classList.add("hidden");
        applyLocation({ lat: c.lat, lon: c.lon, name: c.name, defaultM: c.defaultM, tz: c.tz });
      }
    }
  });

  q("#orlojSearchBtn").onclick = runCitySearch;
  q("#orlojSearchInp").addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); runCitySearch(); }
  });

  q("#orlojGpsBtn").onclick = () => {
    if (!navigator.geolocation) return showToast("Prohlížeč nepodporuje GPS.", "error");
    showToast("Zjišťuji polohu GPS…");
    navigator.geolocation.getCurrentPosition(async pos => {
      const lat = Math.round(pos.coords.latitude * 10000) / 10000;
      const lon = Math.round(pos.coords.longitude * 10000) / 10000;
      runtime.userPos = { lat, lon, acc: Math.round(pos.coords.accuracy) };
      const placeName = await reverseGeocode(lat, lon);
      applyLocation({ lat, lon, name: placeName ? `${placeName} (GPS)` : "Aktuální poloha (GPS)", tz: null });
      showToast("Poloha GPS nastavena.", "success");
    }, () => {
      showToast("Nepodařilo se získat polohu GPS.", "error");
    }, { enableHighAccuracy: true, timeout: 10000 });
  };

  q("#orlojRefreshWeatherBtn").onclick = () => _ctx.refreshWeather(true);

  q("#orlojLogFlowerBtn").onclick = () => logPheno("flower");
  q("#orlojLogLeafBtn").onclick = () => logPheno("leaf");

  // Klikání na měsíce přímo na orloji
  q("#daelNalun").addEventListener("click", (e) => {
    const target = e.target.closest("[data-jump-month]");
    if (!target) return;
    const mIdx = parseInt(target.dataset.jumpMonth, 10);
    const data = getCurrentArbState();
    const gUtc = arbionToGregorianUTC(data.arb.arbStartYear, mIdx, 1);
    const dStr = `${gUtc.getUTCFullYear()}-${String(gUtc.getUTCMonth() + 1).padStart(2, "0")}-${String(gUtc.getUTCDate()).padStart(2, "0")}`;
    runtime.selectedTimeMs = wallTimeToDate(dStr, "12:00", data.tz).getTime();
    notifyRuntime("time");
  });
}

function applyLocation({ lat, lon, name, terrain, defaultM, tz }) {
  const st = getStore();
  st.settings.location = {
    lat: Math.round(lat * 10000) / 10000,
    lon: Math.round(lon * 10000) / 10000,
    name: name || `${lat.toFixed(4)}°, ${lon.toFixed(4)}°`,
    terrain: terrain || st.settings.location.terrain || "forest",
    tz: tz || null
  };
  if (typeof defaultM === "number") st.settings.mFactor = defaultM;
  saveStore("location");
  _ctx.refreshWeather(false);
}

async function runCitySearch() {
  const q = _root.querySelector("#orlojSearchInp").value.trim();
  const box = _root.querySelector("#orlojSearchResults");
  if (q.length < 2) {
    box.classList.remove("hidden");
    box.innerHTML = `<div class="muted-note" style="margin:0;">Zadejte alespoň 2 znaky.</div>`;
    return;
  }
  box.classList.remove("hidden");
  box.innerHTML = `<div class="muted-note" style="margin:0;">Hledám „${escapeHtml(q)}“…</div>`;
  const hits = await searchLocations(q);
  if (!hits.length) {
    box.innerHTML = `<div class="muted-note" style="margin:0;">Žádné místo nenalezeno.</div>`;
    return;
  }
  box.innerHTML = "";
  hits.forEach(item => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "city-result-btn";
    btn.innerHTML = `<span>${escapeHtml(item.name)}</span><span class="muted-note" style="margin:0;">${escapeHtml(item.meta)}</span>`;
    btn.onclick = () => {
      _root.querySelector("#orlojSearchInp").value = item.name;
      box.classList.add("hidden");
      applyLocation({ lat: item.lat, lon: item.lon, name: item.name, defaultM: item.defaultM, tz: item.tz });
    };
    box.appendChild(btn);
  });
}

function logPheno(type) {
  const st = getStore();
  const data = getCurrentArbState();
  st.pheno[type] = data.isoVarda;
  saveStore("pheno");
  showToast(type === "flower" ? `Vien-Taraen zapsán: ${data.isoVarda}` : `Larnach-Ébrin zapsán: ${data.isoVarda}`, "success");
}

function switchTab(which) {
  _root.querySelector("#orlojTabGreg").classList.toggle("hidden", which !== "greg");
  _root.querySelector("#orlojTabArb").classList.toggle("hidden", which !== "arb");
  _root.querySelector("#orlojTabGregBtn").classList.toggle("active", which === "greg");
  _root.querySelector("#orlojTabArbBtn").classList.toggle("active", which === "arb");
}

export function refreshPresetOptions() {
  if (!_root) return;
  const sel = _root.querySelector("#orlojPresetSel");
  const st = getStore();
  sel.innerHTML = `<option value="">— Vybrat místo —</option>`;

  if (st.places.length) {
    const grp = document.createElement("optgroup");
    grp.label = "Tvoje uložená místa";
    st.places.forEach(p => {
      const o = document.createElement("option");
      o.value = `pl:${p.id}`;
      o.textContent = p.title;
      grp.appendChild(o);
    });
    sel.appendChild(grp);
  }

  const grpCity = document.createElement("optgroup");
  grpCity.label = "Města v ČR";
  CZECH_CITIES.forEach(c => {
    const o = document.createElement("option");
    o.value = c.id;
    o.textContent = c.name;
    grpCity.appendChild(o);
  });
  sel.appendChild(grpCity);
}

export function getCurrentArbState() {
  const st = getStore();
  const loc = st.settings.location;
  return computeArbionState({
    dt: new Date(runtime.selectedTimeMs),
    lat: loc.lat,
    lon: loc.lon,
    tz: loc.tz,
    mFactor: st.settings.mFactor,
    fFactor: st.settings.fFactor,
    pheno: st.pheno
  });
}

export function renderOrlojView() {
  if (!_root) return;
  const q = (s) => _root.querySelector(s);
  const st = getStore();
  const loc = st.settings.location;
  const theme = st.settings.theme;
  const data = getCurrentArbState();
  const isLive = Math.abs(data.dt.getTime() - Date.now()) <= 3 * 3600 * 1000;

  // Vstupy
  q("#orlojGregDate").value = formatDateInputInTz(data.dt, data.tz);
  q("#orlojGregTime").value = formatTimeInputInTz(data.dt, data.tz);
  q("#orlojArbYear").value = data.arb.arbStartYear;
  q("#orlojArbMonth").value = String(data.arb.monthIdx);
  q("#orlojArbDay").value = data.arb.dayNum;
  q("#orlojInputM").value = String(st.settings.mFactor);
  q("#orlojValM").textContent = String(st.settings.mFactor);
  q("#orlojInputF").value = String(st.settings.fFactor);
  q("#orlojValF").textContent = st.settings.fFactor.toFixed(1);
  q("#orlojLat").value = loc.lat;
  q("#orlojLon").value = loc.lon;
  q("#orlojTerrain").value = loc.terrain || "forest";
  q("#orlojLocBadge").textContent = loc.name;

  // Hero blok
  q("#orlojHeroDate").textContent = `${data.monthObj.rila} ${data.arb.dayNum}`;
  q("#orlojHeroRila").textContent = `${data.monthObj.cz} · Ríla: ${data.monthObj.rila} ${numToRila(data.arb.dayNum)}`;
  q("#orlojHeroVardaNote").textContent =
    `Varda: úsvit ${formatTimeInTz(data.vardaStart, data.tz)} → ${formatTimeInTz(data.vardaEnd, data.tz)} (${data.tz}${data.isBeforeDawn ? " · před úsvitem" : ""})`;

  q("#orlojHeroSymbolSvg").innerHTML = getMonthGlyphInner(data.arb.monthIdx, theme);
  q("#orlojHeroSymbolName").textContent = data.monthObj.symbolDesc;
  q("#orlojHeroMonthDesc").textContent = data.monthObj.desc;

  const altDeg = data.moon.alt ? Math.round(data.moon.alt.topoAlt) : 0;
  const mRise = data.moon.moonrise ? formatTimeInTz(data.moon.moonrise, data.tz) : "nenastává";
  const mSet = data.moon.moonset ? formatTimeInTz(data.moon.moonset, data.tz) : "nenastává";
  q("#orlojHeroMoon").textContent = `${data.moon.phaseCz} (${Math.round(data.moon.illum * 100)} %)`;
  q("#orlojHeroMoonSub").textContent = `${data.moon.phaseRila} · stáří ${data.moon.ageDays.toFixed(1)} d · ${altDeg >= 0 ? `+${altDeg}°` : `${altDeg}°`}`;
  q("#orlojHeroMoonTimes").textContent = `Východ ${mRise} · Západ ${mSet}`;

  let bHtml = data.holidays.map(h => `<span class="pill holiday">${escapeHtml(h.label)}</span>`).join("");
  if (data.kyriavarNewMoon) {
    const nmDate = new Intl.DateTimeFormat("cs-CZ", { timeZone: data.tz, day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" }).format(data.kyriavarNewMoon);
    bHtml += `<span class="pill badge-rare">Nov v Kyriavaru: ${escapeHtml(nmDate)}</span>`;
  }
  q("#orlojHolidayBadges").innerHTML = bHtml;

  // Převodník
  q("#orlojCycleBadge").textContent = data.isAscent ? "Elaren-Kyrian (Vzestup)" : "Lethet-Kyrian (Sestup)";
  const gregStr = new Date(Date.UTC(data.vardaDateUTC.y, data.vardaDateUTC.m, data.vardaDateUTC.d, 12))
    .toLocaleDateString("cs-CZ", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" });
  q("#orlojConvGreg").textContent = gregStr;
  q("#orlojConvSun").textContent = `Slunce: ${formatTimeInTz(data.sunToday.sunrise, data.tz)} – ${formatTimeInTz(data.sunToday.sunset, data.tz)} (${data.sunLon.toFixed(1)}°)`;
  q("#orlojConvMoon").textContent = `Měsíc: východ ${mRise} · západ ${mSet}`;
  q("#orlojConvLong").textContent = `Velký rok #${data.cycles.greatEpochNum}, rok ${data.cycles.year91}/91`;
  q("#orlojConvYearCycle").textContent = `7letý: ${data.cycles.year7}/7 (${data.cycles.rila7}) · 13letý: ${data.cycles.year13}/13`;

  // Karta období
  q("#orlojPeriodBadge").textContent = `${data.monthObj.rila} · ${data.isAscent ? "Vzestup" : "Sestup"}`;
  let rHtml = "";
  data.holidays.forEach(h => {
    const info = HOLIDAY_DETAILS[h.key];
    if (info) rHtml += `<div class="ritual-item"><div class="ritual-title">${escapeHtml(info.title)}</div><div class="ritual-body">${escapeHtml(info.text)}</div></div>`;
  });
  rHtml += `<div class="ritual-item seasonal"><div class="ritual-title">${escapeHtml(data.monthObj.practiceTitle)}</div><div class="ritual-body">${escapeHtml(data.monthObj.practiceText)}</div></div>`;
  q("#orlojRitualsList").innerHTML = rHtml;

  q("#orlojTree").textContent = data.monthObj.tree;
  q("#orlojTreeAttr").textContent = data.monthObj.treeAttr;
  q("#orlojAnimal").textContent = data.monthObj.animal;
  q("#orlojAnimalAttr").textContent = data.monthObj.animalAttr;

  const c7 = data.cycles.year7 === 1
    ? "Rok 1/7 (Aeldir-Jad): jasnější proud, Mělké Průlomy."
    : data.cycles.year7 === 7
      ? "Rok 7/7 (Aeldir-Sim): nejhlubší proud cyklu."
      : `Rok ${data.cycles.year7}/7 (${data.cycles.rila7}).`;
  q("#orlojCyclesNote").textContent = `${c7} 13letý cyklus: ${data.cycles.year13}/13. ${data.moon.phaseNote}`;

  // Arith-Kana
  q("#orlojArithTotal").textContent = data.arithKana.toFixed(1);
  q("#orlojArithVerdict").textContent = getArithVerdict(data.arithKana);
  q("#orlojArithDetail").textContent = `(${data.S} + ${data.L} + ${data.P} + ${data.C} + ${data.M}) × ${data.F.toFixed(1)}`;
  q("#orlojAutoFactors").textContent = `S: ${data.S}/10 · L: ${data.L}/10 · P: ${data.P}/10 · C: ${data.C}`;
  q("#orlojPlanets").textContent = data.planets.aspects.length ? data.planets.aspects.join(" · ") : "Klidné pole bez silných aspektů.";

  // Vektor & Flora
  const vec = computeVectorAndFlora(data, loc.terrain || "forest", runtime.weather, isLive);
  q("#orlojVectorArrow").style.transform = `rotate(${vec.angle}deg)`;
  q("#orlojVectorTitle").textContent = vec.title;
  q("#orlojVectorDesc").textContent = vec.desc;
  q("#orlojTreesList").innerHTML = vec.trees.map(t => `<li><strong>${escapeHtml(t.n)}:</strong> ${escapeHtml(t.d)}</li>`).join("");
  q("#orlojHerbsList").innerHTML = vec.herbs.map(h => `<li><strong>${escapeHtml(h.n)}:</strong> ${escapeHtml(h.d)}</li>`).join("");
  const wEl = q("#orlojVectorWarn");
  if (vec.warn) { wEl.textContent = vec.warn; wEl.classList.remove("hidden"); }
  else wEl.classList.add("hidden");

  const coordStr = `${loc.lat.toFixed(4)}° N, ${loc.lon.toFixed(4)}° E`;
  if (!isLive) {
    q("#orlojWeatherStatus").textContent = `${loc.name} (${coordStr}) · Časový posun: vektor odvozen astronomicky (~${vec.estTemp} °C).`;
  } else if (runtime.weather) {
    const w = runtime.weather;
    q("#orlojWeatherStatus").textContent = `${loc.name} (${coordStr}) · ${w.temperature_2m} °C · vlhkost ${w.relative_humidity_2m} % · srážky ${w.precipitation} mm · vítr ${w.wind_speed_10m} km/h`;
  } else {
    q("#orlojWeatherStatus").textContent = `${loc.name} (${coordStr}) · Bez živých dat počasí: vektor odvozen astronomicky.`;
  }

  // Fenologie
  q("#orlojPhenoFlower").textContent = st.pheno.flower || "Nezaznamenáno";
  q("#orlojPhenoLeaf").textContent = st.pheno.leaf || "Nezaznamenáno";

  // SVG Orloj
  renderOrlojSvg(data, theme);

  if (_ctx.updateHeader) _ctx.updateHeader(data);
}

function renderOrlojSvg(data, theme) {
  const svg = _root.querySelector("#daelNalun");
  if (theme === "organic") renderOrganic(svg, data);
  else renderForest(svg, data);
}

function renderForest(svg, data) {
  const R = 200, cy = 305, cxR = 160, cxL = 340;
  const rMin = -63.25 * DEG, rMax = 63.25 * DEG;
  const lMin = 116.75 * DEG, lMax = 243.25 * DEG;

  let html = `
    <defs>
      <radialGradient id="vulvaGlow" cx="50%" cy="46%" r="58%">
        <stop offset="0%" stop-color="rgba(212,166,86,0.18)"/>
        <stop offset="55%" stop-color="rgba(90,143,105,0.14)"/>
        <stop offset="100%" stop-color="rgba(11,16,13,0.98)"/>
      </radialGradient>
      <radialGradient id="outerFoldGlow" cx="50%" cy="48%" r="54%">
        <stop offset="0%" stop-color="rgba(212,166,86,0.08)"/>
        <stop offset="85%" stop-color="rgba(90,143,105,0.05)"/>
        <stop offset="100%" stop-color="rgba(11,16,13,0)"/>
      </radialGradient>
      <radialGradient id="kyriaGlow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="rgba(212,166,86,0.45)"/>
        <stop offset="100%" stop-color="rgba(18,26,21,0.92)"/>
      </radialGradient>
    </defs>

    <path d="M 250 44 C 160 76, 102 214, 108 316 C 115 422, 190 490, 250 520 C 310 490, 385 422, 392 316 C 398 214, 340 76, 250 44 Z" fill="url(#outerFoldGlow)" stroke="rgba(212,166,86,0.62)" stroke-width="2.2"/>
    <path d="M 250 51 C 168 82, 113 216, 119 315 C 125 416, 195 482, 250 511 C 305 482, 375 416, 381 315 C 387 216, 332 82, 250 51 Z" fill="none" stroke="rgba(126,194,143,0.28)" stroke-width="1"/>
    <path d="M 214 100 Q 250 52 286 100" fill="none" stroke="rgba(212,166,86,0.82)" stroke-width="2.1" stroke-linecap="round"/>

    <text x="250" y="23" text-anchor="middle" fill="#d4a656" font-size="10" letter-spacing="2.8">KYRIAVAR · LARNACH-GHUNTU (ZIMNÍ PRAH)</text>
    <text x="250" y="548" text-anchor="middle" fill="#98a396" font-size="10" letter-spacing="2.8">NIMAE-NAIRVAEL · LETNÍ SLUNOVRAT</text>

    <path d="M 250 126.4 A 200 200 0 0 1 250 483.6 A 200 200 0 0 1 250 126.4 Z" fill="url(#vulvaGlow)" stroke="#d4a656" stroke-width="2" opacity="0.98"/>
    <line x1="250" y1="126.4" x2="250" y2="483.6" stroke="rgba(212,166,86,0.38)" stroke-width="1.3" stroke-dasharray="3,4"/>
    <line x1="140" y1="305" x2="360" y2="305" stroke="rgba(212,166,86,0.22)" stroke-width="1"/>
  `;

  for (let i = 0; i < 12; i++) {
    const isR = i < 6;
    const step = isR ? i : i - 6;
    const ang0 = (isR ? rMin : lMin) + (step / 6) * ((isR ? rMax - rMin : lMax - lMin));
    const ang1 = (isR ? rMin : lMin) + ((step + 1) / 6) * ((isR ? rMax - rMin : lMax - lMin));
    const mid = (ang0 + ang1) / 2;
    const cx = isR ? cxR : cxL;
    const x1 = cx + R * Math.cos(ang0), y1 = cy + R * Math.sin(ang0);
    const x2 = cx + R * Math.cos(ang1), y2 = cy + R * Math.sin(ang1);
    const gx = cx + (R + 26) * Math.cos(mid), gy = cy + (R + 26) * Math.sin(mid);
    const tx = cx + (R - 21) * Math.cos(mid), ty = cy + (R - 21) * Math.sin(mid);
    const active = data.arb.monthIdx === i;

    html += `
      <path class="month-arc" data-jump-month="${i}" d="M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${R} ${R} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)}"
            fill="none" stroke="${active ? "#d4a656" : (isR ? "#4d7a5b" : "#786240")}" stroke-width="${active ? 15 : 10}" opacity="${active ? 1 : 0.72}">
        <title>${i + 1}. ${MONTHS[i].rila} (${MONTHS[i].cz})</title>
      </path>
      ${getMonthGlyph(i, gx.toFixed(1), gy.toFixed(1), "forest", true)}
      <text x="${tx.toFixed(1)}" y="${(ty + 3).toFixed(1)}" text-anchor="middle" font-size="8.5" fill="${active ? "#ffe7a6" : "#98a396"}" font-weight="${active ? "bold" : "normal"}" style="pointer-events:none;">${MONTHS[i].rila.slice(0, 4).toUpperCase()}</text>
    `;
  }

  if (data.arb.monthIdx < 12) {
    const i = data.arb.monthIdx;
    const isR = i < 6;
    const frac = (data.arb.dayNum - 0.5) / data.arb.monthLength;
    const ang = (isR ? rMin : lMin) + (((isR ? i : i - 6) + frac) / 6) * (isR ? rMax - rMin : lMax - lMin);
    const sx = (isR ? cxR : cxL) + R * Math.cos(ang);
    const sy = cy + R * Math.sin(ang);
    html += `<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="8.5" fill="#d4a656" stroke="#0b100d" stroke-width="2.5"/>
             <circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="14" fill="none" stroke="#d4a656" stroke-width="1" opacity="0.6"/>`;
  }

  html += `
    <polygon points="250,222 304,305 250,388 196,305" fill="rgba(11,16,13,0.74)" stroke="#d4a656" stroke-width="1.4"/>
    <line x1="196" y1="305" x2="304" y2="305" stroke="rgba(212,166,86,0.45)" stroke-width="1"/>
    <text x="250" y="256" text-anchor="middle" fill="#d4a656" font-size="8.2" letter-spacing="1.4">LARNACH</text>
    <text x="250" y="362" text-anchor="middle" fill="#7ec28f" font-size="8.2" letter-spacing="1.4">NIMAE</text>
  `;

  const rM = 25, mx = 250, my = 305;
  const k = Math.cos(data.moon.elong * DEG);
  const s1 = data.moon.elong <= 180 ? 1 : 0;
  const s2 = data.moon.elong <= 180 ? (k >= 0 ? 0 : 1) : (k >= 0 ? 1 : 0);
  html += `<circle cx="${mx}" cy="${my}" r="${rM}" fill="#1a221d" stroke="#98a396" stroke-width="1.2"/>
           <path d="M ${mx} ${my - rM} A ${rM} ${rM} 0 0 ${s1} ${mx} ${my + rM} A ${(Math.abs(k) * rM).toFixed(2)} ${rM} 0 0 ${s2} ${mx} ${my - rM} Z" fill="#e6e2d3" opacity="0.92"/>`;

  const kyrA = data.arb.monthIdx === 12;
  html += `
    <g data-jump-month="12" style="cursor:pointer;">
      <circle cx="250" cy="96" r="22" fill="${kyrA ? "url(#kyriaGlow)" : "#121a15"}" stroke="${kyrA ? "#ffe3a8" : "#d4a656"}" stroke-width="${kyrA ? 2.6 : 1.6}"/>
      ${kyrA ? '<circle cx="250" cy="96" r="28" fill="none" stroke="#d4a656" stroke-width="1" opacity="0.7"/>' : ""}
      <g transform="translate(250,96)">${getMonthGlyphInner(12, "forest")}</g>
      <title>13. Kyriavar (Varda-Erech · Bezčasí)</title>
    </g>
    <text x="250" y="64" text-anchor="middle" fill="${kyrA ? "#ffe3a8" : "#d4a656"}" font-size="8.5" letter-spacing="1.5">VARDA-ERECH</text>
    <text x="454" y="301" text-anchor="middle" fill="#7ec28f" font-size="9.5" letter-spacing="1">ELAREN-KYRIAN</text>
    <text x="454" y="314" text-anchor="middle" fill="#98a396" font-size="8.5">(Vzestup · Jaro)</text>
    <text x="46" y="301" text-anchor="middle" fill="#d4a656" font-size="9.5" letter-spacing="1">LETHET-KYRIAN</text>
    <text x="46" y="314" text-anchor="middle" fill="#98a396" font-size="8.5">(Sestup · Podzim)</text>
  `;
  svg.innerHTML = html;
}

function renderOrganic(svg, data) {
  const R = 200, cy = 305, cxR = 160, cxL = 340;
  const rMin = -63.25 * DEG, rMax = 63.25 * DEG;
  const lMin = 116.75 * DEG, lMax = 243.25 * DEG;

  let rays = "";
  for (let i = -8; i <= 8; i++) {
    const ry = 305 + i * 19;
    const half = 62 - Math.abs(i) * 5.2;
    if (half > 12) rays += `<path d="M ${250 - half} ${ry} Q 250 ${ry + (i >= 0 ? 4 : -4)} ${250 + half} ${ry}" fill="none" stroke="rgba(224,130,143,0.14)" stroke-width="0.85"/>`;
  }

  let html = `
    <defs>
      <radialGradient id="monsOuter" cx="50%" cy="44%" r="58%">
        <stop offset="0%" stop-color="#4e1e29"/><stop offset="55%" stop-color="#35131c"/><stop offset="85%" stop-color="#210b11"/><stop offset="100%" stop-color="#0e0608"/>
      </radialGradient>
      <linearGradient id="labiaL" x1="0%" y1="30%" x2="100%" y2="50%">
        <stop offset="0%" stop-color="#240c12"/><stop offset="45%" stop-color="#692634"/><stop offset="85%" stop-color="#963d4d"/><stop offset="100%" stop-color="#531d28"/>
      </linearGradient>
      <linearGradient id="labiaR" x1="100%" y1="30%" x2="0%" y2="50%">
        <stop offset="0%" stop-color="#240c12"/><stop offset="45%" stop-color="#692634"/><stop offset="85%" stop-color="#963d4d"/><stop offset="100%" stop-color="#531d28"/>
      </linearGradient>
      <radialGradient id="innerMuc" cx="50%" cy="45%" r="56%">
        <stop offset="0%" stop-color="#300c14"/><stop offset="48%" stop-color="#752837"/><stop offset="82%" stop-color="#ad4959"/><stop offset="100%" stop-color="#5c1e2a"/>
      </radialGradient>
      <radialGradient id="cleftD" cx="50%" cy="50%" r="54%">
        <stop offset="0%" stop-color="#050203"/><stop offset="65%" stop-color="#17060a"/><stop offset="100%" stop-color="#4f1924"/>
      </radialGradient>
      <radialGradient id="hoodG" cx="50%" cy="35%" r="65%">
        <stop offset="0%" stop-color="#c96b75"/><stop offset="60%" stop-color="#7d2c3a"/><stop offset="100%" stop-color="#361119"/>
      </radialGradient>
      <radialGradient id="pearlG" cx="42%" cy="36%" r="58%">
        <stop offset="0%" stop-color="#fff4ec"/><stop offset="35%" stop-color="#eeb19c"/><stop offset="72%" stop-color="#b84a5b"/><stop offset="100%" stop-color="#611e2b"/>
      </radialGradient>
      <filter id="softOrgGlow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="5" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    </defs>

    <text x="250" y="21" text-anchor="middle" fill="#df9c76" font-size="9.5" letter-spacing="2.6">KYRIAVAR · LARNACH-GHUNTU</text>
    <text x="250" y="553" text-anchor="middle" fill="#b09198" font-size="9.5" letter-spacing="2.6">NIMAE-NAIRVAEL · LETNÍ SLUNOVRAT</text>

    <path d="M 250 34 C 155 40, 74 148, 74 282 C 74 405, 162 496, 250 536 C 338 496, 426 405, 426 282 C 426 148, 345 40, 250 34 Z" fill="url(#monsOuter)" stroke="rgba(223,156,118,0.28)" stroke-width="1.2"/>
    <path d="M 250 42 C 175 46, 86 145, 86 278 C 86 392, 166 478, 250 526 C 212 480, 146 404, 144 305 C 142 206, 198 92, 250 68 Z" fill="url(#labiaL)" opacity="0.92"/>
    <path d="M 250 42 C 325 46, 414 145, 414 278 C 414 392, 334 478, 250 526 C 288 480, 354 404, 356 305 C 358 206, 302 92, 250 68 Z" fill="url(#labiaR)" opacity="0.92"/>
    <path d="M 250 42 C 170 48, 86 148, 86 278 C 86 392, 166 478, 250 526 C 334 478, 414 392, 414 278 C 414 148, 330 48, 250 42 Z" fill="none" stroke="rgba(223,156,118,0.45)" stroke-width="1.6"/>
    <path d="M 250 72 C 194 98, 134 205, 136 305 C 138 402, 198 468, 250 498 C 302 468, 362 402, 364 305 C 366 205, 306 98, 250 72 Z" fill="url(#innerMuc)" stroke="rgba(224,130,143,0.52)" stroke-width="1.3"/>
    <path d="M 226 112 C 195 148, 166 198, 152 246 C 142 278, 148 312, 150 338 C 154 378, 174 422, 206 458 C 224 478, 238 492, 250 500" fill="none" stroke="#d97683" stroke-width="3.2" stroke-linecap="round" opacity="0.72"/>
    <path d="M 274 112 C 305 148, 334 198, 348 246 C 358 278, 352 312, 350 338 C 346 378, 326 422, 294 458 C 276 478, 262 492, 250 500" fill="none" stroke="#d97683" stroke-width="3.2" stroke-linecap="round" opacity="0.72"/>
    ${rays}
    <path d="M 250 118 C 242 152, 236 184, 224 214 C 202 256, 184 282, 184 308 C 184 342, 206 376, 226 410 C 238 432, 246 462, 250 492 C 254 462, 262 432, 274 410 C 294 376, 316 342, 316 308 C 316 282, 298 256, 276 214 C 264 184, 258 152, 250 118 Z" fill="url(#cleftD)" stroke="rgba(223,156,118,0.5)" stroke-width="1.35"/>
  `;

  for (let i = 0; i < 12; i++) {
    const isR = i < 6;
    const step = isR ? i : i - 6;
    const ang0 = (isR ? rMin : lMin) + (step / 6) * (isR ? rMax - rMin : lMax - lMin);
    const ang1 = (isR ? rMin : lMin) + ((step + 1) / 6) * (isR ? rMax - rMin : lMax - lMin);
    const mid = (ang0 + ang1) / 2;
    const cx = isR ? cxR : cxL;
    const x1 = cx + R * Math.cos(ang0), y1 = cy + R * Math.sin(ang0);
    const x2 = cx + R * Math.cos(ang1), y2 = cy + R * Math.sin(ang1);
    const gx = cx + (R + 29) * Math.cos(mid), gy = cy + (R + 29) * Math.sin(mid);
    const tx = cx + (R - 20) * Math.cos(mid), ty = cy + (R - 20) * Math.sin(mid);
    const active = data.arb.monthIdx === i;

    html += `
      <path class="month-arc" data-jump-month="${i}" d="M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${R} ${R} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)}"
            fill="none" stroke="${active ? "#f0b492" : (isR ? "#b85a68" : "#873847")}" stroke-width="${active ? 13 : 8.5}" opacity="${active ? 0.98 : 0.65}">
        <title>${i + 1}. ${MONTHS[i].rila} (${MONTHS[i].cz})</title>
      </path>
      ${getMonthGlyph(i, gx.toFixed(1), gy.toFixed(1), "organic", true)}
      <text x="${tx.toFixed(1)}" y="${(ty + 3).toFixed(1)}" text-anchor="middle" font-size="8.4" fill="${active ? "#ffe8dc" : "#caa6ad"}" font-weight="${active ? "bold" : "normal"}" style="pointer-events:none;">${MONTHS[i].rila.slice(0, 4).toUpperCase()}</text>
    `;
  }

  if (data.arb.monthIdx < 12) {
    const i = data.arb.monthIdx;
    const isR = i < 6;
    const frac = (data.arb.dayNum - 0.5) / data.arb.monthLength;
    const ang = (isR ? rMin : lMin) + (((isR ? i : i - 6) + frac) / 6) * (isR ? rMax - rMin : lMax - lMin);
    const sx = (isR ? cxR : cxL) + R * Math.cos(ang), sy = cy + R * Math.sin(ang);
    html += `<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="15" fill="rgba(255,214,196,0.22)"/>
             <circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="8" fill="#ffe6da" stroke="#5e1b28" stroke-width="2.5"/>`;
  }

  const rM = 27, mx = 250, my = 305;
  const k = Math.cos(data.moon.elong * DEG);
  const s1 = data.moon.elong <= 180 ? 1 : 0;
  const s2 = data.moon.elong <= 180 ? (k >= 0 ? 0 : 1) : (k >= 0 ? 1 : 0);
  html += `
    <circle cx="${mx}" cy="${my}" r="33" fill="none" stroke="rgba(223,156,118,0.22)" stroke-width="1"/>
    <circle cx="${mx}" cy="${my}" r="${rM}" fill="#1a090d" stroke="rgba(224,130,143,0.45)" stroke-width="1.2"/>
    <path d="M ${mx} ${my - rM} A ${rM} ${rM} 0 0 ${s1} ${mx} ${my + rM} A ${(Math.abs(k) * rM).toFixed(2)} ${rM} 0 0 ${s2} ${mx} ${my - rM} Z" fill="#f7e5dc" opacity="0.94"/>
    <text x="250" y="256" text-anchor="middle" fill="#df9c76" font-size="8" letter-spacing="1.6" opacity="0.88">LARNACH</text>
    <text x="250" y="362" text-anchor="middle" fill="#e0828f" font-size="8" letter-spacing="1.6" opacity="0.88">NIMAE</text>
  `;

  const kyrA = data.arb.monthIdx === 12;
  html += `
    <path d="M 196 130 C 208 82, 232 62, 250 62 C 268 62, 292 82, 304 130 C 288 106, 270 96, 250 96 C 230 96, 212 106, 196 130 Z" fill="url(#hoodG)" stroke="rgba(223,156,118,0.72)" stroke-width="1.6"/>
    <path d="M 237 112 Q 230 128 225 140 M 263 112 Q 270 128 275 140" fill="none" stroke="rgba(240,180,146,0.55)" stroke-width="1.3" stroke-linecap="round"/>
    <g data-jump-month="12" style="cursor:pointer;" filter="url(#softOrgGlow)">
      <ellipse cx="250" cy="100" rx="19" ry="22" fill="url(#pearlG)" stroke="${kyrA ? "#fff2e8" : "#df9c76"}" stroke-width="${kyrA ? 2.5 : 1.5}"/>
      ${kyrA ? '<ellipse cx="250" cy="100" rx="25" ry="28" fill="none" stroke="#f0b492" stroke-width="1.1" opacity="0.78"/>' : ""}
      <g transform="translate(250,101)">${getMonthGlyphInner(12, "organic")}</g>
      <title>13. Kyriavar (Varda-Erech · Bezčasí)</title>
    </g>
    <text x="250" y="54" text-anchor="middle" fill="${kyrA ? "#fff0e6" : "#df9c76"}" font-size="8.2" letter-spacing="1.5">VARDA-ERECH</text>
    <text x="466" y="301" text-anchor="middle" fill="#e0828f" font-size="9.2" letter-spacing="1">ELAREN-KYRIAN</text>
    <text x="466" y="314" text-anchor="middle" fill="#b09198" font-size="8.2">(Vzestup · Jaro)</text>
    <text x="34" y="301" text-anchor="middle" fill="#df9c76" font-size="9.2" letter-spacing="1">LETHET-KYRIAN</text>
    <text x="34" y="314" text-anchor="middle" fill="#b09198" font-size="8.2">(Sestup · Podzim)</text>
  `;
  svg.innerHTML = html;
}
