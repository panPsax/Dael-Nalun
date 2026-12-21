import { CATEGORIES, TERRAIN_LABELS } from "../core/data.js";
import { computeArbionState, formatDateInputInTz, formatTimeInputInTz } from "../core/astro.js";
import { normStr } from "../core/weather.js";
import {
  getStore,
  saveStore,
  runtime,
  notifyRuntime,
  upsertEntry,
  deleteEntry,
  deletePlace,
  deleteLine,
  hasLegacyData,
  migrateLegacyData,
  downloadBlob,
  buildExportJSON,
  buildExportGeoJSON,
  buildExportMarkdown,
  importFromParsedJSON
} from "../core/store.js";
import { getCategorySVG } from "../ui/icons.js";
import { escapeHtml, showToast, showConfirm } from "../ui/toast.js";

let _root = null;
let _ctx = null;
let _filter = "all"; // 'all' | category | 'places' | 'lines'
let _editingEntryId = null;
let _importMode = "merge";

export function mountZapisnik(container, ctx) {
  _root = container;
  _ctx = ctx;

  container.innerHTML = `
    <div class="split-layout">
      <!-- Levý sloupec: Formulář záznamu + záloha -->
      <div class="sticky-col stack">
        <div id="zapLegacyBanner" class="card hidden" style="border-color:var(--gold);">
          <h2 style="margin-bottom:6px;"><span>Nalezena data ze staré verze (v1)</span><span class="badge">Migrace</span></h2>
          <div class="muted-note" style="margin-top:0;">V prohlížeči existují záznamy z původní aplikace (poznámky, mapové body nebo fenologie). Původní klíče zůstanou nedotčené.</div>
          <div class="btn-row">
            <button type="button" class="primary" id="zapMigrateBtn">Importovat do v2</button>
          </div>
        </div>

        <div class="card">
          <h2>
            <span id="zapFormTitle">Nový záznam</span>
            <span class="badge" id="zapFormBadge">Sdílený čas</span>
          </h2>

          <label for="zapTitle">Nadpis / stručný štítek</label>
          <input type="text" id="zapTitle" placeholder="např. Klidný večer u tůně, Sen o stromu…" />

          <div class="grid-2" style="margin-top:8px;">
            <div>
              <label for="zapCategory">Kategorie</label>
              <select id="zapCategory">
                <option value="note">Volný zápis / Sen</option>
                <option value="focus">Pozorování Místa Síly</option>
                <option value="transform">Transformační moment</option>
                <option value="ruptura">Záznam Průlomu (Ruptura)</option>
                <option value="shadow">Stín / Varování</option>
                <option value="nature">Přírodní prvek</option>
                <option value="signum">Znamení / Rituál / Průvodce</option>
              </select>
            </div>
            <div>
              <label for="zapPlaceSel">Navázat na Místo (volitelné)</label>
              <select id="zapPlaceSel"></select>
            </div>
          </div>

          <div id="zapRupturaFields" class="grid-2 hidden" style="margin-top:8px;">
            <div>
              <label for="zapRupGrade">Stupeň Průlomu</label>
              <select id="zapRupGrade">
                <option value="">Neuvedeno</option>
                <option value="I">I. Mihotavý</option>
                <option value="II">II. Mělký</option>
                <option value="III">III. Hluboký</option>
                <option value="IV">IV. Úplný</option>
              </select>
            </div>
            <div>
              <label for="zapRupType">Kvalita</label>
              <select id="zapRupType">
                <option value="">Standardní</option>
                <option value="humida">Ruptura Humida (Vlhký)</option>
                <option value="sicca">Ruptura Sicca (Suchý)</option>
                <option value="cunnus">Cunnus Mundi</option>
              </select>
            </div>
          </div>

          <div class="stat-box" style="margin-top:8px;">
            <div class="stat-label">Automatický otisk (Orloj &amp; Počasí)</div>
            <div class="stat-sub" id="zapSnapshotPreview" style="color:var(--text);">—</div>
          </div>

          <div style="margin-top:8px;">
            <label for="zapText">Text záznamu</label>
            <textarea id="zapText" placeholder="Vjemy, proudění, počasí, okolí, snové obrazy či poznámky z rituálu…" style="min-height:110px;"></textarea>
          </div>

          <div class="btn-row">
            <button type="button" class="primary" id="zapSaveBtn">Uložit záznam</button>
            <button type="button" id="zapCancelBtn" class="hidden">Zrušit úpravu</button>
          </div>
        </div>

        <div class="card">
          <h2><span>Fenologie &amp; Záloha</span><span class="badge">Jednotný archiv</span></h2>
          <div class="grid-2" style="margin-bottom:8px;">
            <div class="stat-box">
              <div class="stat-label">Vien-Taraen</div>
              <div class="stat-val" id="zapPhenoFlower">—</div>
            </div>
            <div class="stat-box">
              <div class="stat-label">Larnach-Ébrin</div>
              <div class="stat-val" id="zapPhenoLeaf">—</div>
            </div>
          </div>
          <div class="btn-row">
            <button type="button" class="primary" id="zapExpJson">Export .json</button>
            <button type="button" id="zapExpGeo">GeoJSON</button>
            <button type="button" id="zapExpMd">Markdown</button>
          </div>
          <div class="btn-row">
            <button type="button" id="zapImpMerge">Import (sloučit)</button>
            <button type="button" id="zapImpReplace">Import (nahradit)</button>
          </div>
          <input type="file" id="zapImpFile" accept=".json,.geojson,application/json" class="hidden" />
        </div>
      </div>

      <!-- Pravý sloupec: Časová osa, místa, linie -->
      <div class="card">
        <h2>
          <span>Záznamy, Místa &amp; Spojnice</span>
          <span class="badge" id="zapCountBadge">0 položek</span>
        </h2>

        <div class="chip-row" style="margin-top:0; margin-bottom:8px;" id="zapFilterChips">
          <button type="button" class="chip-btn active" data-zf="all">Vše</button>
          <button type="button" class="chip-btn" data-zf="places">Místa</button>
          <button type="button" class="chip-btn" data-zf="lines">Spojnice</button>
          <button type="button" class="chip-btn" data-zf="ruptura">Průlomy</button>
          <button type="button" class="chip-btn" data-zf="signum">Znamení</button>
          <button type="button" class="chip-btn" data-zf="focus">Místa Síly</button>
          <button type="button" class="chip-btn" data-zf="note">Volné zápisy</button>
        </div>

        <input type="text" id="zapSearchInp" placeholder="Hledat v názvech, textech nebo Vardách…" />
        <div id="zapList" class="entries-list" style="max-height:none; margin-top:10px;"></div>
      </div>
    </div>
  `;

  bindZapisnikEvents();
  renderZapisnikView();
}

function bindZapisnikEvents() {
  const q = (s) => _root.querySelector(s);

  q("#zapCategory").addEventListener("change", () => {
    q("#zapRupturaFields").classList.toggle("hidden", q("#zapCategory").value !== "ruptura");
  });
  q("#zapPlaceSel").addEventListener("change", updateSnapshotPreview);
  q("#zapSearchInp").addEventListener("input", renderList);

  q("#zapSaveBtn").onclick = saveEntryForm;
  q("#zapCancelBtn").onclick = resetForm;

  q("#zapMigrateBtn").onclick = () => {
    const res = migrateLegacyData();
    showToast(`Importováno: ${res.importedPlaces} míst, ${res.importedEntries} záznamů, ${res.importedLines} linií.`, "success", 3600);
    renderZapisnikView();
  };

  _root.querySelectorAll("[data-zf]").forEach(btn => {
    btn.onclick = () => {
      _filter = btn.dataset.zf;
      _root.querySelectorAll("[data-zf]").forEach(b => b.classList.toggle("active", b === btn));
      renderList();
    };
  });

  q("#zapExpJson").onclick = () => {
    downloadBlob("arbion-zapisnik-v2.json", buildExportJSON(), "application/json;charset=utf-8");
    showToast("Export JSON připraven.", "success", 1800);
  };
  q("#zapExpGeo").onclick = () => {
    downloadBlob("arbion-mapa-v2.geojson", buildExportGeoJSON(), "application/geo+json;charset=utf-8");
    showToast("Export GeoJSON připraven.", "success", 1800);
  };
  q("#zapExpMd").onclick = () => {
    downloadBlob("arbion-zapisnik-v2.md", buildExportMarkdown(), "text/markdown;charset=utf-8");
    showToast("Export Markdown připraven.", "success", 1800);
  };

  q("#zapImpMerge").onclick = () => { _importMode = "merge"; q("#zapImpFile").value = ""; q("#zapImpFile").click(); };
  q("#zapImpReplace").onclick = () => { _importMode = "replace"; q("#zapImpFile").value = ""; q("#zapImpFile").click(); };
  q("#zapImpFile").onchange = handleImport;
}

function handleImport(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result));
      const res = importFromParsedJSON(parsed, _importMode);
      showToast(`Načteno: ${res.places} míst, ${res.entries} záznamů, ${res.lines} linií.`, "success", 3200);
      renderZapisnikView();
    } catch (err) {
      showToast(`Import selhal: ${err.message}`, "error", 3600);
    }
  };
  reader.readAsText(file, "utf-8");
}

function getCurrentSnapshot(placeId = null) {
  const st = getStore();
  const pl = placeId ? st.places.find(p => p.id === placeId) : null;
  const loc = pl
    ? { lat: pl.lat, lon: pl.lon, name: pl.title, tz: null }
    : st.settings.location;
  const mFactor = pl ? pl.mFactor : st.settings.mFactor;

  const arbState = computeArbionState({
    dt: new Date(runtime.selectedTimeMs),
    lat: loc.lat,
    lon: loc.lon,
    tz: loc.tz,
    mFactor,
    fFactor: st.settings.fFactor,
    pheno: st.pheno
  });

  const isLive = Math.abs(arbState.dt.getTime() - Date.now()) <= 3 * 3600 * 1000;
  let weatherSummary = "";
  if (isLive && runtime.weather) {
    weatherSummary = `${runtime.weather.temperature_2m} °C, vlhkost ${runtime.weather.relative_humidity_2m} %, vítr ${runtime.weather.wind_speed_10m} km/h`;
  }

  return { arbState, pl, loc, weatherSummary };
}

function updateSnapshotPreview() {
  if (!_root) return;
  const placeId = _root.querySelector("#zapPlaceSel").value || null;
  const { arbState, loc, weatherSummary } = getCurrentSnapshot(placeId);
  const wTxt = weatherSummary ? ` · ${weatherSummary}` : "";
  _root.querySelector("#zapSnapshotPreview").textContent =
    `${arbState.monthObj.rila} ${arbState.arb.dayNum} (${arbState.moon.phaseRila}) · ${loc.name} · AK ${arbState.arithKana.toFixed(1)}${wTxt}`;
}

export function openNewEntryForPlace(placeId = null) {
  if (!_root) return;
  resetForm();
  if (placeId) _root.querySelector("#zapPlaceSel").value = placeId;
  updateSnapshotPreview();
  _root.querySelector("#zapTitle").focus();
}

function resetForm() {
  _editingEntryId = null;
  const q = (s) => _root.querySelector(s);
  q("#zapFormTitle").textContent = "Nový záznam";
  q("#zapFormBadge").textContent = "Sdílený čas";
  q("#zapTitle").value = "";
  q("#zapCategory").value = "note";
  q("#zapPlaceSel").value = "";
  q("#zapRupGrade").value = "";
  q("#zapRupType").value = "";
  q("#zapText").value = "";
  q("#zapRupturaFields").classList.add("hidden");
  q("#zapCancelBtn").classList.add("hidden");
  updateSnapshotPreview();
}

function startEditEntry(entry) {
  _editingEntryId = entry.id;
  const q = (s) => _root.querySelector(s);
  q("#zapFormTitle").textContent = "Úprava záznamu";
  q("#zapFormBadge").textContent = entry.varda || "Editace";
  q("#zapTitle").value = entry.title || "";
  q("#zapCategory").value = entry.category || "note";
  q("#zapPlaceSel").value = entry.placeId || "";
  q("#zapRupGrade").value = entry.rupturaGrade || "";
  q("#zapRupType").value = entry.rupturaType || "";
  q("#zapText").value = entry.text || "";
  q("#zapRupturaFields").classList.toggle("hidden", entry.category !== "ruptura");
  q("#zapCancelBtn").classList.remove("hidden");
  q("#zapTitle").scrollIntoView({ behavior: "smooth", block: "center" });
}

function saveEntryForm() {
  const q = (s) => _root.querySelector(s);
  const title = q("#zapTitle").value.trim() || "Terénní záznam";
  const category = q("#zapCategory").value;
  const placeId = q("#zapPlaceSel").value || null;
  const rupturaGrade = category === "ruptura" ? q("#zapRupGrade").value : "";
  const rupturaType = category === "ruptura" ? q("#zapRupType").value : "";
  const text = q("#zapText").value.trim();

  if (_editingEntryId) {
    const existing = getStore().entries.find(x => x.id === _editingEntryId);
    const pl = placeId ? getStore().places.find(p => p.id === placeId) : null;
    upsertEntry({
      ...existing,
      title, category, placeId, rupturaGrade, rupturaType, text,
      lat: pl ? pl.lat : existing?.lat ?? null,
      lon: pl ? pl.lon : existing?.lon ?? null
    });
    showToast("Záznam upraven.", "success", 1800);
  } else {
    const { arbState, pl, weatherSummary } = getCurrentSnapshot(placeId);
    upsertEntry({
      placeId,
      title,
      category,
      lat: pl ? pl.lat : null,
      lon: pl ? pl.lon : null,
      timestampMs: arbState.dt.getTime(),
      varda: `${arbState.monthObj.rila} ${arbState.arb.dayNum}`,
      moon: arbState.moon.phaseRila,
      arithKana: arbState.arithKana,
      weatherSummary,
      rupturaGrade,
      rupturaType,
      text
    });
    showToast("Záznam uložen do Zápisníku.", "success", 2000);
  }

  resetForm();
  renderList();
}

export function renderZapisnikView() {
  if (!_root) return;
  const st = getStore();
  const q = (s) => _root.querySelector(s);

  q("#zapLegacyBanner").classList.toggle("hidden", !hasLegacyData());
  q("#zapPhenoFlower").textContent = st.pheno.flower || "—";
  q("#zapPhenoLeaf").textContent = st.pheno.leaf || "—";

  // Select míst
  const sel = q("#zapPlaceSel");
  const curVal = sel.value;
  sel.innerHTML = `<option value="">— Bez vazby na místo —</option>`;
  st.places.forEach(p => {
    const o = document.createElement("option");
    o.value = p.id;
    o.textContent = `${p.title} (M=${p.mFactor})`;
    sel.appendChild(o);
  });
  sel.value = curVal;

  updateSnapshotPreview();
  renderList();
}

function renderList() {
  const st = getStore();
  const listEl = _root.querySelector("#zapList");
  const qNorm = normStr(_root.querySelector("#zapSearchInp").value);
  const theme = st.settings.theme;

  const items = [];

  if (_filter === "all" || _filter === "places") {
    st.places.forEach(p => {
      if (qNorm && !normStr(`${p.title} ${p.description || ""}`).includes(qNorm)) return;
      items.push({ kind: "place", data: p, sort: p.updatedAt || p.createdAt || 0 });
    });
  }

  if (_filter === "all" || _filter === "lines") {
    st.lines.forEach(l => {
      if (qNorm && !normStr(`${l.title} ${l.notes || ""} ${l.varda || ""}`).includes(qNorm)) return;
      items.push({ kind: "line", data: l, sort: l.updatedAt || l.createdAt || 0 });
    });
  }

  if (_filter !== "places" && _filter !== "lines") {
    st.entries.forEach(e => {
      if (_filter !== "all" && e.category !== _filter) return;
      const pl = e.placeId ? st.places.find(x => x.id === e.placeId) : null;
      const hay = `${e.title} ${e.text || ""} ${e.varda || ""} ${pl?.title || ""}`;
      if (qNorm && !normStr(hay).includes(qNorm)) return;
      items.push({ kind: "entry", data: e, place: pl, sort: e.timestampMs || e.createdAt || 0 });
    });
  }

  items.sort((a, b) => b.sort - a.sort);
  _root.querySelector("#zapCountBadge").textContent = `${items.length} položek`;

  if (!items.length) {
    listEl.innerHTML = `<div class="muted-note">Zatím žádné položky neodpovídají filtru. Záznam můžeš přidat vlevo, místo nebo Spojnici pak na Mapě.</div>`;
    return;
  }

  listEl.innerHTML = "";
  items.forEach(it => {
    const row = document.createElement("div");
    row.className = "entry-item";
    row.style.cursor = "default";

    if (it.kind === "entry") {
      const e = it.data;
      const dt = new Date(e.timestampMs || Date.now());
      const dateStr = `${formatDateInputInTz(dt, st.settings.location.tz || "Europe/Prague")} ${formatTimeInputInTz(dt, st.settings.location.tz || "Europe/Prague")}`;
      const meta = [e.varda, dateStr];
      if (e.arithKana !== null && e.arithKana !== undefined) meta.push(`AK ${Number(e.arithKana).toFixed(1)}`);
      if (it.place) meta.push(`📍 ${it.place.title}`);
      if (e.rupturaGrade) meta.push(`Průlom ${e.rupturaGrade}`);

      row.innerHTML = `
        <div class="entry-icon">${getCategorySVG(e.category, e, 26, theme)}</div>
        <div style="flex:1; min-width:0;">
          <div class="entry-title">${escapeHtml(e.title)}</div>
          <div class="entry-meta">${escapeHtml(meta.join(" · "))}</div>
          ${e.weatherSummary ? `<div class="entry-meta">${escapeHtml(e.weatherSummary)}</div>` : ""}
          ${e.text ? `<div class="entry-body-preview">${escapeHtml(e.text)}</div>` : ""}
          <div class="chip-row" style="margin-top:6px;">
            <button type="button" class="chip-btn" data-act="edit">Upravit</button>
            ${it.place ? `<button type="button" class="chip-btn" data-act="map">Na mapu</button>` : ""}
            <button type="button" class="chip-btn" data-act="del" style="color:var(--danger-text);">Smazat</button>
          </div>
        </div>
        ${e.sigil?.svg ? `<div class="sigil-thumb" title="Sigil: ${escapeHtml(e.sigil.formula || "")}">${e.sigil.svg}</div>` : ""}
      `;
      row.querySelector('[data-act="edit"]').onclick = () => startEditEntry(e);
      if (it.place) {
        row.querySelector('[data-act="map"]').onclick = () => {
          runtime.pendingMapFocus = { type: "place", id: it.place.id };
          _ctx.navigate("mapa");
        };
      }
      row.querySelector('[data-act="del"]').onclick = async () => {
        if (await showConfirm("Smazat záznam?", `Opravdu smazat záznam „${e.title}“?`, "Smazat")) {
          deleteEntry(e.id);
          showToast("Záznam smazán.", "info", 1600);
        }
      };
    } else if (it.kind === "place") {
      const p = it.data;
      const visits = st.entries.filter(x => x.placeId === p.id).length;
      row.innerHTML = `
        <div class="entry-icon">${getCategorySVG(p.category, p, 26, theme)}</div>
        <div style="flex:1; min-width:0;">
          <div class="entry-title">Místo: ${escapeHtml(p.title)}</div>
          <div class="entry-meta">${escapeHtml(CATEGORIES[p.category]?.label || p.category)} · ${escapeHtml(TERRAIN_LABELS[p.terrain] || p.terrain)} · M=${p.mFactor} · ${visits} záznamů</div>
          ${p.description ? `<div class="entry-body-preview">${escapeHtml(p.description)}</div>` : ""}
          <div class="chip-row" style="margin-top:6px;">
            <button type="button" class="chip-btn" data-act="visit">+ Přidat záznam</button>
            <button type="button" class="chip-btn" data-act="map">Ukázat na mapě</button>
            <button type="button" class="chip-btn" data-act="del" style="color:var(--danger-text);">Smazat</button>
          </div>
        </div>
        ${p.sigil?.svg ? `<div class="sigil-thumb" title="Sigil: ${escapeHtml(p.sigil.formula || "")}">${p.sigil.svg}</div>` : ""}
      `;
      row.querySelector('[data-act="visit"]').onclick = () => openNewEntryForPlace(p.id);
      row.querySelector('[data-act="map"]').onclick = () => {
        runtime.pendingMapFocus = { type: "place", id: p.id };
        _ctx.navigate("mapa");
      };
      row.querySelector('[data-act="del"]').onclick = async () => {
        if (await showConfirm("Smazat místo?", `Smazat místo „${p.title}“? Připojené záznamy zůstanou zachovány jako volné zápisy.`, "Smazat")) {
          deletePlace(p.id);
          showToast("Místo smazáno.", "info", 1600);
        }
      };
    } else {
      const l = it.data;
      row.innerHTML = `
        <div class="entry-icon">
          <svg width="24" height="24" viewBox="0 0 24 24"><line x1="4" y1="20" x2="20" y2="4" stroke="var(--gold)" stroke-width="2.4"/><circle cx="4" cy="20" r="2.8" fill="var(--bg)" stroke="var(--gold)" stroke-width="1.8"/><circle cx="20" cy="4" r="2.8" fill="var(--bg)" stroke="var(--gold)" stroke-width="1.8"/></svg>
        </div>
        <div style="flex:1; min-width:0;">
          <div class="entry-title">Spojnice: ${escapeHtml(l.title)}</div>
          <div class="entry-meta">${l.lengthMeters} m · ${l.coords.length} bodů · ${escapeHtml(l.varda || "")}</div>
          ${l.notes ? `<div class="entry-body-preview">${escapeHtml(l.notes)}</div>` : ""}
          <div class="chip-row" style="margin-top:6px;">
            <button type="button" class="chip-btn" data-act="map">Ukázat na mapě</button>
            <button type="button" class="chip-btn" data-act="del" style="color:var(--danger-text);">Smazat</button>
          </div>
        </div>
      `;
      row.querySelector('[data-act="map"]').onclick = () => {
        runtime.pendingMapFocus = { type: "line", id: l.id };
        _ctx.navigate("mapa");
      };
      row.querySelector('[data-act="del"]').onclick = async () => {
        if (await showConfirm("Smazat Spojnici?", `Opravdu smazat linii „${l.title}“?`, "Smazat")) {
          deleteLine(l.id);
          showToast("Spojnice smazána.", "info", 1600);
        }
      };
    }

    listEl.appendChild(row);
  });
}
