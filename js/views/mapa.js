import { CATEGORIES, LINE_COLORS, TERRAIN_LABELS } from "../core/data.js";
import {
  computeArbionState,
  computePolylineMeters,
  formatDistance,
  haversineMeters,
  bearingDegrees,
  bearingCardinal
} from "../core/astro.js";
import { searchLocations } from "../core/weather.js";
import {
  getStore,
  saveStore,
  runtime,
  upsertPlace,
  deletePlace,
  upsertLine,
  deleteLine
} from "../core/store.js";
import { getCategorySVG } from "../ui/icons.js";
import { escapeHtml, showToast, showConfirm } from "../ui/toast.js";
import { openNewEntryForPlace } from "./zapisnik.js";

let _root = null;
let _ctx = null;

let _map = null;
let _baseLayers = {};
let _activeBase = null;
let _baseKey = "topo";
let _nightFilter = false;
let _zonesGroup = null;
let _linesGroup = null;
let _placesGroup = null;
let _drawGroup = null;
let _gpsGroup = null;

let _mode = "pan"; // 'pan' | 'add-place' | 'draw-line'
let _selected = null; // { type: 'place'|'line', id }
let _editingId = null;
let _pendingLine = [];
let _watchId = null;

export function mountMapa(container, ctx) {
  _root = container;
  _ctx = ctx;

  container.innerHTML = `
    <div class="split-layout map-layout">
      <div class="sticky-col card">
        <h2>
          <span>Terénní mapa</span>
          <span class="badge" id="mapCenterBadge">—</span>
        </h2>

        <div class="toolbar-row">
          <select id="mapBaseSel" class="toolbar-select" title="Mapový podklad">
            <option value="topo">Topografická (OpenTopoMap)</option>
            <option value="osm">Základní (OpenStreetMap)</option>
            <option value="sat">Satelitní (Esri)</option>
          </select>
          <button type="button" class="tool-btn" id="mapNightBtn">Noční filtr</button>
          <button type="button" class="tool-btn" id="mapLocateBtn">Najít mě</button>
          <button type="button" class="tool-btn" id="mapWatchBtn">Sledovat</button>
        </div>

        <div class="toolbar-row">
          <button type="button" class="tool-btn active" id="mapModePan">Prohlížet</button>
          <button type="button" class="tool-btn" id="mapModePlace">+ Místo (kliknutím)</button>
          <button type="button" class="tool-btn primary" id="mapPlaceGps">+ Místo zde (GPS)</button>
          <button type="button" class="tool-btn" id="mapModeLine">+ Spojnice / Transekt</button>
        </div>

        <div id="mapDrawBanner" class="draw-banner hidden">
          <span id="mapDrawText">Klikejte do mapy pro body linie…</span>
          <div style="display:flex; gap:6px;">
            <button type="button" class="tool-btn" id="mapDrawUndo">Zpět</button>
            <button type="button" class="tool-btn primary" id="mapDrawFinish">Dokončit</button>
            <button type="button" class="tool-btn" id="mapDrawCancel">Zrušit</button>
          </div>
        </div>

        <div id="mapWrap">
          <div id="mapCanvas"></div>
        </div>

        <div class="search-row" style="margin-top:8px;">
          <input type="text" id="mapSearchInp" placeholder="Poskočit na obec, horu či oblast…" autocomplete="off" />
          <button type="button" id="mapSearchBtn">Najít</button>
        </div>
        <div id="mapSearchRes" class="city-results hidden"></div>
        <div class="muted-note" id="mapStatusNote">Čistá osobní mapa: zobrazuje tvoje uložená Místa a Spojnice / Transekty.</div>
      </div>

      <div class="stack">
        <!-- Inspektor / Editor -->
        <div class="card">
          <h2>
            <span id="mapInspTitle">Karta prvku</span>
            <span class="badge" id="mapInspBadge">Připraveno</span>
          </h2>

          <div id="mapPanelEmpty">
            <div class="stat-box">
              <div class="stat-val" style="font-family:var(--font-serif); color:var(--gold);">Osobní terénní kartografie</div>
              <div class="stat-sub" style="margin-top:6px; color:var(--text);">
                Přidej trvalé <strong>Místo</strong> (strom, tůň, vyhlídka, křižovatka) nebo nakresli <strong>Spojnici / Transekt</strong>.
                Jednotlivé návštěvy se pak ukládají do Zápisníku přímo pod dané Místo (včetně přesné Vardy a <em>Arith-Kana</em>).
              </div>
            </div>
          </div>

          <!-- Detail Místa -->
          <div id="mapPanelPlaceDetail" class="hidden">
            <div class="stat-box" style="display:flex; align-items:center; gap:10px;">
              <div id="mpDetIcon"></div>
              <div style="flex:1; min-width:0;">
                <div class="stat-val" id="mpDetTitle">—</div>
                <div class="stat-sub" id="mpDetCat">—</div>
              </div>
              <div id="mpDetSigil" class="sigil-thumb hidden"></div>
            </div>
            <div class="grid-2" style="margin-top:8px;">
              <div class="stat-box">
                <div class="stat-label">Souřadnice &amp; Vzdálenost</div>
                <div class="stat-val" id="mpDetCoords" style="font-size:0.85rem;">—</div>
                <div class="stat-sub" id="mpDetDist">—</div>
              </div>
              <div class="stat-box">
                <div class="stat-label">Aktuální stav místa</div>
                <div class="stat-val" id="mpDetAK" style="font-size:0.85rem;">—</div>
                <div class="stat-sub" id="mpDetVisits">—</div>
              </div>
            </div>
            <div class="stat-box" style="margin-top:8px;">
              <div class="stat-label">Popis &amp; terén</div>
              <div class="stat-sub" id="mpDetTags" style="color:var(--moss-bright);">—</div>
              <div id="mpDetDesc" style="font-size:0.84rem; margin-top:4px; white-space:pre-wrap;">—</div>
            </div>
            <div class="btn-row">
              <button type="button" class="primary" id="mpAddVisitBtn">+ Nový záznam zde</button>
              <button type="button" id="mpToOrlojBtn">Analyzovat v Orloji</button>
            </div>
            <div class="btn-row">
              <button type="button" id="mpEditBtn">Upravit</button>
              <button type="button" class="danger" id="mpDelBtn">Smazat</button>
            </div>
          </div>

          <!-- Formulář Místa -->
          <div id="mapPanelPlaceForm" class="hidden">
            <div class="grid-2">
              <div>
                <label for="mpfTitle">Název místa</label>
                <input type="text" id="mpfTitle" placeholder="např. Starý dub u potoka…" />
              </div>
              <div>
                <label for="mpfCat">Kategorie</label>
                <select id="mpfCat">
                  <option value="focus">Místo Síly / Ohnisko</option>
                  <option value="transform">Transformační bod</option>
                  <option value="ruptura">Místo Průlomu</option>
                  <option value="shadow">Stín / Varování</option>
                  <option value="nature">Strom / Voda / Kámen</option>
                  <option value="signum">Znamení / Rituální bod</option>
                </select>
              </div>
            </div>
            <div class="grid-2" style="margin-top:8px;">
              <div><label for="mpfLat">Šířka (°N)</label><input type="number" id="mpfLat" step="0.00001" /></div>
              <div><label for="mpfLon">Délka (°E)</label><input type="number" id="mpfLon" step="0.00001" /></div>
            </div>
            <div class="grid-2" style="margin-top:8px;">
              <div>
                <label for="mpfTerrain">Terén</label>
                <select id="mpfTerrain">
                  <option value="forest">Hluboký les / rokle</option>
                  <option value="wetland">Mokřad / rybníky</option>
                  <option value="ridge">Hřeben / kopec</option>
                </select>
              </div>
              <div>
                <label for="mpfRadius">Poloměr zóny (m)</label>
                <input type="number" id="mpfRadius" min="0" max="5000" step="10" value="0" />
              </div>
            </div>
            <div style="margin-top:8px;">
              <label for="mpfM">M — Místní faktor: <strong id="mpfMVal">6</strong>/10</label>
              <input type="range" id="mpfM" min="1" max="10" step="1" value="6" />
            </div>
            <div style="margin-top:8px;">
              <label for="mpfDesc">Stálý popis místa</label>
              <textarea id="mpfDesc" placeholder="Dřeviny, podloží, přístupová cesta, charakteristika…"></textarea>
            </div>
            <div class="btn-row">
              <button type="button" class="primary" id="mpfSaveBtn">Uložit místo</button>
              <button type="button" id="mpfCancelBtn">Zrušit</button>
            </div>
          </div>

          <!-- Detail Linie -->
          <div id="mapPanelLineDetail" class="hidden">
            <div class="stat-box">
              <div class="stat-val" id="mlDetTitle">—</div>
              <div class="stat-sub" id="mlDetMeta">—</div>
            </div>
            <div class="stat-box" style="margin-top:8px;">
              <div class="stat-label">Poznámka</div>
              <div id="mlDetNotes" style="font-size:0.84rem; white-space:pre-wrap; margin-top:4px;">—</div>
            </div>
            <div class="btn-row">
              <button type="button" id="mlEditBtn">Upravit</button>
              <button type="button" class="danger" id="mlDelBtn">Smazat</button>
            </div>
          </div>

          <!-- Formulář Linie -->
          <div id="mapPanelLineForm" class="hidden">
            <div class="grid-2">
              <div><label for="mlfTitle">Název Spojnice / Transektu</label><input type="text" id="mlfTitle" placeholder="např. Hřebenová stezka…" /></div>
              <div>
                <label for="mlfKind">Typ linie</label>
                <select id="mlfKind">
                  <option value="nexus">Spojnice (Nexus)</option>
                  <option value="transect">Transekt</option>
                  <option value="water">Vodní tok</option>
                  <option value="ridge">Hřeben / Zlom</option>
                </select>
              </div>
            </div>
            <div class="grid-2" style="margin-top:8px;">
              <div>
                <label for="mlfFlow">Směr proudění</label>
                <select id="mlfFlow">
                  <option value="both">Obousměrná</option>
                  <option value="up">Vzestupný</option>
                  <option value="down">Sestupný</option>
                </select>
              </div>
              <div>
                <label for="mlfColor">Barva</label>
                <select id="mlfColor">
                  <option value="gold">Zlatá (Spojnice)</option>
                  <option value="red">Červená (Silová linie)</option>
                  <option value="blue">Modrá (Voda / Hřeben)</option>
                  <option value="green">Zelená (Údolí)</option>
                </select>
              </div>
            </div>
            <div style="margin-top:8px;">
              <label for="mlfNotes">Poznámka</label>
              <textarea id="mlfNotes" placeholder="Popis trasy a pozorování podél linie…"></textarea>
            </div>
            <div class="btn-row">
              <button type="button" class="primary" id="mlfSaveBtn">Uložit linii</button>
              <button type="button" id="mlfCancelBtn">Zrušit</button>
            </div>
          </div>
        </div>

        <!-- Přehled na mapě -->
        <div class="card">
          <h2><span>Místa &amp; Linie na mapě</span><span class="badge" id="mapCountBadge">0</span></h2>
          <div id="mapItemsList" class="entries-list" style="max-height:300px;"></div>
        </div>
      </div>
    </div>
  `;

  initLeaflet();
  bindMapaEvents();
  renderMapaFeatures();
}

function initLeaflet() {
  if (typeof L === "undefined") {
    _root.querySelector("#mapCanvas").innerHTML = `<div class="muted-note" style="padding:20px;">Knihovnu Leaflet se nepodařilo načíst.</div>`;
    return;
  }
  const loc = getStore().settings.location;
  _map = L.map("mapCanvas", { zoomControl: true }).setView([loc.lat, loc.lon], 12);

  _baseLayers = {
    topo: L.tileLayer("https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png", { maxZoom: 17, attribution: "&copy; OpenTopoMap" }),
    osm: L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "&copy; OpenStreetMap" }),
    sat: L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxZoom: 18, attribution: "&copy; Esri" })
  };
  setBaseLayer("topo");

  _zonesGroup = L.layerGroup().addTo(_map);
  _linesGroup = L.layerGroup().addTo(_map);
  _placesGroup = L.layerGroup().addTo(_map);
  _drawGroup = L.layerGroup().addTo(_map);
  _gpsGroup = L.layerGroup().addTo(_map);

  _map.on("click", (e) => {
    const lat = Math.round(e.latlng.lat * 100000) / 100000;
    const lon = Math.round(e.latlng.lng * 100000) / 100000;
    if (_mode === "add-place") {
      setMode("pan");
      openNewPlaceForm(lat, lon);
    } else if (_mode === "draw-line") {
      _pendingLine.push([lat, lon]);
      renderDrawPreview();
    }
  });
  _map.on("moveend", () => {
    const c = _map.getCenter();
    _root.querySelector("#mapCenterBadge").textContent = `${c.lat.toFixed(4)}° N, ${c.lng.toFixed(4)}° E`;
  });
  const c = _map.getCenter();
  _root.querySelector("#mapCenterBadge").textContent = `${c.lat.toFixed(4)}° N, ${c.lng.toFixed(4)}° E`;
}

export function onMapaActivate() {
  if (!_map) return;
  setTimeout(() => {
    _map.invalidateSize();
    if (runtime.pendingMapFocus) {
      const f = runtime.pendingMapFocus;
      runtime.pendingMapFocus = null;
      if (f.type === "place") selectPlace(f.id);
      else if (f.type === "line") selectLine(f.id);
    }
  }, 60);
}

function setBaseLayer(key) {
  _baseKey = key;
  if (!_map) return;
  if (_activeBase) _map.removeLayer(_activeBase);
  _activeBase = _baseLayers[key] || _baseLayers.topo;
  _activeBase.addTo(_map);
  applyNightClass();
}

function applyNightClass() {
  if (!_map) return;
  const wrap = _root.querySelector("#mapWrap");
  const pane = _map.getPane("tilePane");
  if (!wrap || !pane) return;
  pane.classList.remove("filter-std", "filter-sat");
  if (_nightFilter) {
    wrap.classList.add("night-tiles");
    pane.classList.add(_baseKey === "sat" ? "filter-sat" : "filter-std");
  } else {
    wrap.classList.remove("night-tiles");
  }
}

function setMode(mode) {
  if (_mode === "draw-line" && mode !== "draw-line" && _pendingLine.length) {
    _pendingLine = [];
    renderDrawPreview();
  }
  _mode = mode;
  _root.querySelector("#mapModePan").classList.toggle("active", mode === "pan");
  _root.querySelector("#mapModePlace").classList.toggle("active", mode === "add-place");
  _root.querySelector("#mapModeLine").classList.toggle("active", mode === "draw-line");
  _root.querySelector("#mapDrawBanner").classList.toggle("hidden", mode !== "draw-line");
  _root.querySelector("#mapCanvas").classList.toggle("crosshair-cursor", mode !== "pan");
  if (mode === "draw-line") { _pendingLine = []; renderDrawPreview(); }
}

function bindMapaEvents() {
  const q = (s) => _root.querySelector(s);

  q("#mapBaseSel").onchange = (e) => setBaseLayer(e.target.value);
  q("#mapNightBtn").onclick = () => {
    _nightFilter = !_nightFilter;
    q("#mapNightBtn").classList.toggle("active", _nightFilter);
    applyNightClass();
  };
  q("#mapModePan").onclick = () => setMode("pan");
  q("#mapModePlace").onclick = () => setMode("add-place");
  q("#mapModeLine").onclick = () => setMode("draw-line");
  q("#mapDrawUndo").onclick = () => { _pendingLine.pop(); renderDrawPreview(); };
  q("#mapDrawCancel").onclick = () => setMode("pan");
  q("#mapDrawFinish").onclick = () => {
    if (_pendingLine.length < 2) return showToast("Zadejte alespoň 2 body linie.", "error");
    const coords = [..._pendingLine];
    _pendingLine = [];
    renderDrawPreview();
    setMode("pan");
    openNewLineForm(coords);
  };

  q("#mapLocateBtn").onclick = () => locate(false);
  q("#mapPlaceGps").onclick = () => locate(true);
  q("#mapWatchBtn").onclick = toggleWatch;

  q("#mapSearchBtn").onclick = runSearch;
  q("#mapSearchInp").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); runSearch(); } });

  q("#mpfM").addEventListener("input", () => { q("#mpfMVal").textContent = q("#mpfM").value; });
  q("#mpfSaveBtn").onclick = savePlaceForm;
  q("#mpfCancelBtn").onclick = () => showPanel("mapPanelEmpty", "Karta prvku", "Připraveno");

  q("#mpAddVisitBtn").onclick = () => {
    if (!_selected || _selected.type !== "place") return;
    _ctx.navigate("zapisnik");
    setTimeout(() => openNewEntryForPlace(_selected.id), 30);
  };
  q("#mpToOrlojBtn").onclick = () => {
    const pl = getStore().places.find(p => p.id === _selected?.id);
    if (!pl) return;
    const st = getStore();
    st.settings.location = { lat: pl.lat, lon: pl.lon, name: pl.title, terrain: pl.terrain, tz: null };
    st.settings.mFactor = pl.mFactor;
    saveStore("location");
    _ctx.refreshWeather(false);
    _ctx.navigate("orloj");
  };
  q("#mpEditBtn").onclick = startEditPlace;
  q("#mpDelBtn").onclick = async () => {
    const pl = getStore().places.find(p => p.id === _selected?.id);
    if (!pl) return;
    if (await showConfirm("Smazat místo?", `Smazat místo „${pl.title}“? Záznamy zůstanou v Zápisníku.`, "Smazat")) {
      deletePlace(pl.id);
      _selected = null;
      showPanel("mapPanelEmpty", "Karta prvku", "Připraveno");
      showToast("Místo smazáno.");
    }
  };

  q("#mlfSaveBtn").onclick = saveLineForm;
  q("#mlfCancelBtn").onclick = () => showPanel("mapPanelEmpty", "Karta prvku", "Připraveno");
  q("#mlEditBtn").onclick = startEditLine;
  q("#mlDelBtn").onclick = async () => {
    const l = getStore().lines.find(x => x.id === _selected?.id);
    if (!l) return;
    if (await showConfirm("Smazat Spojnici?", `Opravdu smazat linii „${l.title}“?`, "Smazat")) {
      deleteLine(l.id);
      _selected = null;
      showPanel("mapPanelEmpty", "Karta prvku", "Připraveno");
      showToast("Linie smazána.");
    }
  };
}

function locate(openForm) {
  if (!navigator.geolocation) return showToast("Prohlížeč nepodporuje GPS.", "error");
  _root.querySelector("#mapStatusNote").textContent = "Zaměřuji polohu GPS…";
  navigator.geolocation.getCurrentPosition(pos => {
    const lat = Math.round(pos.coords.latitude * 100000) / 100000;
    const lon = Math.round(pos.coords.longitude * 100000) / 100000;
    runtime.userPos = { lat, lon, acc: Math.round(pos.coords.accuracy) };
    renderGpsDot();
    if (_map) _map.setView([lat, lon], Math.max(_map.getZoom(), 15));
    _root.querySelector("#mapStatusNote").textContent = `GPS: ${lat.toFixed(5)}° N, ${lon.toFixed(5)}° E (±${runtime.userPos.acc} m)`;
    if (openForm) openNewPlaceForm(lat, lon);
    else if (_selected?.type === "place") selectPlace(_selected.id);
  }, () => {
    showToast("GPS polohu se nepodařilo získat.", "error");
  }, { enableHighAccuracy: true, timeout: 10000 });
}

function toggleWatch() {
  if (!navigator.geolocation) return showToast("Prohlížeč nepodporuje GPS.", "error");
  const btn = _root.querySelector("#mapWatchBtn");
  if (_watchId !== null) {
    navigator.geolocation.clearWatch(_watchId);
    _watchId = null;
    btn.classList.remove("active");
    showToast("Živé sledování GPS zastaveno.");
    return;
  }
  btn.classList.add("active");
  showToast("Živé sledování GPS spuštěno.", "success");
  _watchId = navigator.geolocation.watchPosition(pos => {
    runtime.userPos = {
      lat: Math.round(pos.coords.latitude * 100000) / 100000,
      lon: Math.round(pos.coords.longitude * 100000) / 100000,
      acc: Math.round(pos.coords.accuracy)
    };
    renderGpsDot();
  }, () => {}, { enableHighAccuracy: true, maximumAge: 5000 });
}

function renderGpsDot() {
  if (!_gpsGroup || !runtime.userPos) return;
  _gpsGroup.clearLayers();
  const { lat, lon, acc } = runtime.userPos;
  if (acc && acc < 1500) {
    L.circle([lat, lon], { radius: acc, color: "#7ec28f", weight: 1, fillOpacity: 0.08 }).addTo(_gpsGroup);
  }
  L.marker([lat, lon], {
    icon: L.divIcon({
      className: "arbion-marker-wrap",
      html: `<div style="position:relative; width:18px; height:18px;"><div class="gps-dot-pulse"></div><div class="gps-dot-core"></div></div>`,
      iconSize: [18, 18], iconAnchor: [9, 9]
    })
  }).addTo(_gpsGroup);
}

async function runSearch() {
  const q = _root.querySelector("#mapSearchInp").value.trim();
  const box = _root.querySelector("#mapSearchRes");
  if (q.length < 2) return;
  box.classList.remove("hidden");
  box.innerHTML = `<div class="muted-note" style="margin:0;">Hledám…</div>`;
  const hits = await searchLocations(q);
  if (!hits.length) { box.innerHTML = `<div class="muted-note" style="margin:0;">Nic nenalezeno.</div>`; return; }
  box.innerHTML = "";
  hits.forEach(h => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "city-result-btn";
    b.innerHTML = `<span>${escapeHtml(h.name)}</span><span class="muted-note" style="margin:0;">${escapeHtml(h.meta)}</span>`;
    b.onclick = () => { box.classList.add("hidden"); if (_map) _map.setView([h.lat, h.lon], 13); };
    box.appendChild(b);
  });
}

function renderDrawPreview() {
  if (!_drawGroup) return;
  _drawGroup.clearLayers();
  const len = computePolylineMeters(_pendingLine);
  _root.querySelector("#mapDrawText").textContent = _pendingLine.length
    ? `Linie: ${_pendingLine.length} bodů · ${formatDistance(len)}`
    : "Klikejte do mapy pro body Spojnice / Transektu…";
  if (_pendingLine.length >= 2) {
    L.polyline(_pendingLine, { color: "#d4a656", weight: 3, dashArray: "6,6" }).addTo(_drawGroup);
  }
  _pendingLine.forEach((p, idx) => {
    L.circleMarker(p, { radius: idx === 0 ? 6 : 4.5, color: "#d4a656", fillColor: "#0b100d", fillOpacity: 1, weight: 2 }).addTo(_drawGroup);
  });
}

function showPanel(id, title, badge) {
  ["mapPanelEmpty", "mapPanelPlaceDetail", "mapPanelPlaceForm", "mapPanelLineDetail", "mapPanelLineForm"].forEach(pid => {
    _root.querySelector(`#${pid}`).classList.toggle("hidden", pid !== id);
  });
  _root.querySelector("#mapInspTitle").textContent = title;
  _root.querySelector("#mapInspBadge").textContent = badge;
}

function openNewPlaceForm(lat, lon) {
  _editingId = null;
  const q = (s) => _root.querySelector(s);
  q("#mpfTitle").value = "";
  q("#mpfCat").value = "focus";
  q("#mpfLat").value = lat;
  q("#mpfLon").value = lon;
  q("#mpfTerrain").value = getStore().settings.location.terrain || "forest";
  q("#mpfRadius").value = 0;
  q("#mpfM").value = 6;
  q("#mpfMVal").textContent = "6";
  q("#mpfDesc").value = "";
  showPanel("mapPanelPlaceForm", "Nové Místo", "Nový bod");
}

function startEditPlace() {
  const pl = getStore().places.find(p => p.id === _selected?.id);
  if (!pl) return;
  _editingId = pl.id;
  const q = (s) => _root.querySelector(s);
  q("#mpfTitle").value = pl.title;
  q("#mpfCat").value = pl.category;
  q("#mpfLat").value = pl.lat;
  q("#mpfLon").value = pl.lon;
  q("#mpfTerrain").value = pl.terrain || "forest";
  q("#mpfRadius").value = pl.radius || 0;
  q("#mpfM").value = pl.mFactor || 5;
  q("#mpfMVal").textContent = String(pl.mFactor || 5);
  q("#mpfDesc").value = pl.description || "";
  showPanel("mapPanelPlaceForm", "Úprava Místa", "Editace");
}

function savePlaceForm() {
  const q = (s) => _root.querySelector(s);
  const lat = parseFloat(q("#mpfLat").value), lon = parseFloat(q("#mpfLon").value);
  if (isNaN(lat) || isNaN(lon)) return showToast("Neplatné souřadnice.", "error");
  const saved = upsertPlace({
    id: _editingId || undefined,
    title: q("#mpfTitle").value.trim() || "Nepojmenované místo",
    category: q("#mpfCat").value,
    lat, lon,
    terrain: q("#mpfTerrain").value,
    radius: Math.max(0, parseInt(q("#mpfRadius").value, 10) || 0),
    mFactor: parseInt(q("#mpfM").value, 10) || 5,
    description: q("#mpfDesc").value.trim()
  });
  showToast(_editingId ? "Místo upraveno." : "Místo uloženo.", "success", 1800);
  selectPlace(saved.id);
}

function selectPlace(id) {
  const st = getStore();
  const pl = st.places.find(p => p.id === id);
  if (!pl) return;
  _selected = { type: "place", id };
  _editingId = null;

  const q = (s) => _root.querySelector(s);
  q("#mpDetIcon").innerHTML = getCategorySVG(pl.category, pl, 34, st.settings.theme);
  q("#mpDetTitle").textContent = pl.title;
  q("#mpDetCat").textContent = CATEGORIES[pl.category]?.label || pl.category;
  q("#mpDetCoords").textContent = `${pl.lat.toFixed(5)}° N, ${pl.lon.toFixed(5)}° E`;

  if (runtime.userPos) {
    const dist = haversineMeters(runtime.userPos.lat, runtime.userPos.lon, pl.lat, pl.lon);
    const deg = Math.round(bearingDegrees(runtime.userPos.lat, runtime.userPos.lon, pl.lat, pl.lon));
    q("#mpDetDist").textContent = `Od vás: ${formatDistance(dist)} · ${bearingCardinal(deg)} (${deg}°)`;
  } else {
    q("#mpDetDist").textContent = pl.radius ? `Zóna ${pl.radius} m` : "GPS nezaměřeno";
  }

  // Skutečné sjednocené Arith-Kana z astro.js!
  const arbState = computeArbionState({
    dt: new Date(runtime.selectedTimeMs),
    lat: pl.lat, lon: pl.lon, tz: null,
    mFactor: pl.mFactor, fFactor: st.settings.fFactor, pheno: st.pheno
  });
  const visits = st.entries.filter(e => e.placeId === pl.id).length;
  q("#mpDetAK").textContent = `Arith-Kana ${arbState.arithKana.toFixed(1)}`;
  q("#mpDetVisits").textContent = `${arbState.monthObj.rila} ${arbState.arb.dayNum} · ${visits} záznamů`;

  const tags = [TERRAIN_LABELS[pl.terrain] || pl.terrain, `M=${pl.mFactor}`];
  if (pl.radius) tags.push(`Zóna ${pl.radius} m`);
  q("#mpDetTags").textContent = tags.join(" · ");
  q("#mpDetDesc").textContent = pl.description || "(Bez popisu)";

  const sigEl = q("#mpDetSigil");
  if (pl.sigil?.svg) {
    sigEl.innerHTML = pl.sigil.svg;
    sigEl.title = `Sigil: ${pl.sigil.formula || ""}`;
    sigEl.classList.remove("hidden");
  } else {
    sigEl.classList.add("hidden");
  }

  showPanel("mapPanelPlaceDetail", "Detail Místa", `M=${pl.mFactor}`);
  if (_map) _map.panTo([pl.lat, pl.lon]);
}

let _tempCoords = null;
function openNewLineForm(coords) {
  _editingId = null;
  _tempCoords = coords;
  const q = (s) => _root.querySelector(s);
  q("#mlfTitle").value = "";
  q("#mlfKind").value = "nexus";
  q("#mlfFlow").value = "both";
  q("#mlfColor").value = "gold";
  q("#mlfNotes").value = "";
  showPanel("mapPanelLineForm", "Nová Spojnice / Transekt", formatDistance(computePolylineMeters(coords)));
}

function startEditLine() {
  const l = getStore().lines.find(x => x.id === _selected?.id);
  if (!l) return;
  _editingId = l.id;
  const q = (s) => _root.querySelector(s);
  q("#mlfTitle").value = l.title;
  q("#mlfKind").value = l.kind || "nexus";
  q("#mlfFlow").value = l.flow || "both";
  q("#mlfColor").value = l.color || "gold";
  q("#mlfNotes").value = l.notes || "";
  showPanel("mapPanelLineForm", "Úprava linie", formatDistance(l.lengthMeters));
}

function saveLineForm() {
  const q = (s) => _root.querySelector(s);
  const title = q("#mlfTitle").value.trim() || "Nepojmenovaná Spojnice";
  const kind = q("#mlfKind").value;
  const flow = q("#mlfFlow").value;
  const color = q("#mlfColor").value;
  const notes = q("#mlfNotes").value.trim();

  if (_editingId) {
    const saved = upsertLine({ id: _editingId, title, kind, flow, color, notes });
    selectLine(saved.id);
    showToast("Linie upravena.", "success", 1800);
  } else {
    const coords = _tempCoords || [];
    const mid = coords[Math.floor(coords.length / 2)] || [getStore().settings.location.lat, getStore().settings.location.lon];
    const arbState = computeArbionState({ dt: new Date(runtime.selectedTimeMs), lat: mid[0], lon: mid[1], tz: null });
    const saved = upsertLine({
      title, kind, flow, color, coords, notes,
      varda: `${arbState.monthObj.rila} ${arbState.arb.dayNum}`
    });
    _tempCoords = null;
    selectLine(saved.id);
    showToast("Linie uložena.", "success", 1800);
  }
}

function selectLine(id) {
  const l = getStore().lines.find(x => x.id === id);
  if (!l) return;
  _selected = { type: "line", id };
  _editingId = null;
  const kindLbl = { nexus: "Spojnice (Nexus)", transect: "Transekt", water: "Vodní tok", ridge: "Hřeben / Zlom" };
  _root.querySelector("#mlDetTitle").textContent = l.title;
  _root.querySelector("#mlDetMeta").textContent = `${kindLbl[l.kind] || "Linie"} · ${formatDistance(l.lengthMeters)} (${l.coords.length} bodů) · ${l.varda || ""}`;
  _root.querySelector("#mlDetNotes").textContent = l.notes || "(Bez poznámky)";
  showPanel("mapPanelLineDetail", "Detail linie", formatDistance(l.lengthMeters));
  if (_map && l.coords.length) _map.fitBounds(L.latLngBounds(l.coords), { padding: [36, 36] });
}

export function renderMapaFeatures() {
  if (!_root) return;
  const st = getStore();
  const theme = st.settings.theme;
  const org = theme === "organic";

  if (_map) {
    _zonesGroup.clearLayers();
    _linesGroup.clearLayers();
    _placesGroup.clearLayers();

    st.lines.forEach(l => {
      const col = (LINE_COLORS[l.color] || LINE_COLORS.gold).hex;
      const isSel = _selected?.type === "line" && _selected.id === l.id;
      const poly = L.polyline(l.coords, {
        color: col, weight: isSel ? 5 : 3.2, opacity: isSel ? 1 : 0.86,
        dashArray: l.kind === "transect" ? "6,5" : (l.flow === "down" ? "10,4" : null)
      }).addTo(_linesGroup);
      poly.on("click", (ev) => { L.DomEvent.stopPropagation(ev); if (_mode === "pan") selectLine(l.id); });
      poly.bindTooltip(`${escapeHtml(l.title)} (${formatDistance(l.lengthMeters)})`, { sticky: true });
      [l.coords[0], l.coords[l.coords.length - 1]].forEach(pt => {
        L.circleMarker(pt, { radius: 4.5, color: col, fillColor: org ? "#150b0f" : "#121a15", fillOpacity: 1, weight: 2 }).addTo(_linesGroup);
      });
    });

    st.places.forEach(p => {
      const cfg = CATEGORIES[p.category] || CATEGORIES.focus;
      const col = org ? cfg.organicColor : cfg.color;
      if (p.radius > 0) {
        L.circle([p.lat, p.lon], { radius: p.radius, color: col, weight: 1.3, dashArray: "4,4", fillColor: col, fillOpacity: 0.1 }).addTo(_zonesGroup);
      }
      const m = L.marker([p.lat, p.lon], {
        icon: L.divIcon({
          className: "arbion-marker-wrap",
          html: getCategorySVG(p.category, p, 30, theme),
          iconSize: [30, 30], iconAnchor: [15, 15]
        })
      }).addTo(_placesGroup);
      m.on("click", (ev) => { L.DomEvent.stopPropagation(ev); if (_mode === "pan") selectPlace(p.id); });
      m.bindTooltip(escapeHtml(p.title), { direction: "top", offset: [0, -12] });
    });
  }

  // Seznam prvků
  const listEl = _root.querySelector("#mapItemsList");
  const total = st.places.length + st.lines.length;
  _root.querySelector("#mapCountBadge").textContent = String(total);
  if (!total) {
    listEl.innerHTML = `<div class="muted-note">Zatím žádná místa ani linie.</div>`;
    return;
  }
  listEl.innerHTML = "";
  st.places.forEach(p => {
    const row = document.createElement("div");
    row.className = `entry-item ${_selected?.type === "place" && _selected.id === p.id ? "selected" : ""}`;
    row.innerHTML = `<div class="entry-icon">${getCategorySVG(p.category, p, 24, theme)}</div>
      <div style="min-width:0; flex:1;"><div class="entry-title">${escapeHtml(p.title)}</div><div class="entry-meta">M=${p.mFactor} · ${p.lat.toFixed(4)}, ${p.lon.toFixed(4)}</div></div>`;
    row.onclick = () => selectPlace(p.id);
    listEl.appendChild(row);
  });
  st.lines.forEach(l => {
    const col = (LINE_COLORS[l.color] || LINE_COLORS.gold).hex;
    const row = document.createElement("div");
    row.className = `entry-item ${_selected?.type === "line" && _selected.id === l.id ? "selected" : ""}`;
    row.innerHTML = `<div class="entry-icon"><svg width="24" height="24" viewBox="0 0 24 24"><line x1="4" y1="20" x2="20" y2="4" stroke="${col}" stroke-width="2.4"/></svg></div>
      <div style="min-width:0; flex:1;"><div class="entry-title">${escapeHtml(l.title)}</div><div class="entry-meta">Linie · ${formatDistance(l.lengthMeters)}</div></div>`;
    row.onclick = () => selectLine(l.id);
    listEl.appendChild(row);
  });
}
