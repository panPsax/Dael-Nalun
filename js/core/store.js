import { DEFAULT_LOCATION, CATEGORIES } from "./data.js";
import { computePolylineMeters } from "./astro.js";

const STORE_KEY = "arbion_v2_store";

function defaultStore() {
  return {
    version: 2,
    settings: {
      theme: "forest",
      location: { ...DEFAULT_LOCATION },
      mFactor: 5,
      fFactor: 1.0,
      migratedLegacy: false
    },
    pheno: {
      flower: null, // YYYY-MM-DD
      leaf: null    // YYYY-MM-DD
    },
    // Místa (1) -> Záznamy (N)
    places: [],
    entries: [],
    lines: []
  };
}

let _data = loadStore();
const _listeners = new Set();

// Živý (neukládaný) sdílený stav aplikace
export const runtime = {
  route: "orloj",
  selectedTimeMs: Date.now(),
  weather: null,
  weatherCoordsKey: "",
  userPos: null,
  pendingFormulaForEtheiea: null,
  pendingMapFocus: null // { type: 'place'|'line', id }
};

function loadStore() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        ...defaultStore(),
        ...parsed,
        settings: {
          ...defaultStore().settings,
          ...(parsed.settings || {}),
          location: { ...DEFAULT_LOCATION, ...((parsed.settings && parsed.settings.location) || {}) }
        },
        pheno: { ...defaultStore().pheno, ...(parsed.pheno || {}) },
        places: Array.isArray(parsed.places) ? parsed.places : [],
        entries: Array.isArray(parsed.entries) ? parsed.entries : [],
        lines: Array.isArray(parsed.lines) ? parsed.lines : []
      };
    }
  } catch {
    // fallback na default
  }

  // Při prvním spuštění v2 převezmeme téma a polohu ze staré verze, pokud existují
  const fresh = defaultStore();
  try {
    const oldTheme = localStorage.getItem("arbion_theme_v1");
    if (oldTheme === "organic") fresh.settings.theme = "organic";
    const oldLoc = localStorage.getItem("arbion_location_v1");
    if (oldLoc) {
      const loc = JSON.parse(oldLoc);
      if (typeof loc.lat === "number" && typeof loc.lon === "number") {
        fresh.settings.location = { ...DEFAULT_LOCATION, ...loc };
      }
    }
  } catch { /* nic */ }
  return fresh;
}

export function getStore() {
  return _data;
}

export function saveStore(topic = "all") {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(_data));
  } catch { /* kvóta plná nebo zakázané úložiště */ }
  _listeners.forEach(fn => fn(topic, _data));
}

export function subscribeStore(fn) {
  _listeners.add(fn);
  return () => _listeners.delete(fn);
}

export function notifyRuntime(topic) {
  _listeners.forEach(fn => fn(topic, _data));
}

// --- Pomocné CRUD metody ---
export function upsertPlace(place) {
  const now = Date.now();
  const idx = _data.places.findIndex(p => p.id === place.id);
  if (idx !== -1) {
    _data.places[idx] = { ..._data.places[idx], ...place, updatedAt: now };
  } else {
    _data.places.unshift({
      id: place.id || `pl_${now}_${Math.random().toString(36).slice(2, 6)}`,
      title: place.title || "Nepojmenované místo",
      category: CATEGORIES[place.category] ? place.category : "focus",
      lat: Number(place.lat),
      lon: Number(place.lon),
      terrain: place.terrain || "forest",
      mFactor: Number(place.mFactor) || 5,
      radius: Math.max(0, Number(place.radius) || 0),
      natureRole: place.natureRole || "",
      description: place.description || "",
      sigil: place.sigil || null, // { formula, seed, svg }
      createdAt: now,
      updatedAt: now
    });
  }
  saveStore("places");
  return _data.places[idx !== -1 ? idx : 0];
}

export function deletePlace(id) {
  _data.places = _data.places.filter(p => p.id !== id);
  // Záznamy z místa neodmažeme, jen odpojíme vazbu (zůstanou jako samostatné zápisy)
  _data.entries = _data.entries.map(e => e.placeId === id ? { ...e, placeId: null } : e);
  saveStore("places");
}

export function upsertEntry(entry) {
  const now = Date.now();
  const idx = _data.entries.findIndex(e => e.id === entry.id);
  if (idx !== -1) {
    _data.entries[idx] = { ..._data.entries[idx], ...entry, updatedAt: now };
  } else {
    _data.entries.unshift({
      id: entry.id || `en_${now}_${Math.random().toString(36).slice(2, 6)}`,
      placeId: entry.placeId || null,
      title: entry.title || "Terénní záznam",
      category: CATEGORIES[entry.category] ? entry.category : "note",
      lat: typeof entry.lat === "number" ? entry.lat : null,
      lon: typeof entry.lon === "number" ? entry.lon : null,
      timestampMs: entry.timestampMs || Date.now(),
      varda: entry.varda || "",
      moon: entry.moon || "",
      arithKana: typeof entry.arithKana === "number" ? entry.arithKana : null,
      weatherSummary: entry.weatherSummary || "",
      rupturaGrade: entry.rupturaGrade || "",
      rupturaType: entry.rupturaType || "",
      text: entry.text || "",
      sigil: entry.sigil || null, // { formula, seed, svg }
      createdAt: now,
      updatedAt: now
    });
  }
  saveStore("entries");
  return _data.entries[idx !== -1 ? idx : 0];
}

export function deleteEntry(id) {
  _data.entries = _data.entries.filter(e => e.id !== id);
  saveStore("entries");
}

export function upsertLine(line) {
  const now = Date.now();
  const idx = _data.lines.findIndex(l => l.id === line.id);
  if (idx !== -1) {
    _data.lines[idx] = { ..._data.lines[idx], ...line, updatedAt: now };
  } else {
    const coords = Array.isArray(line.coords) ? line.coords : [];
    _data.lines.unshift({
      id: line.id || `ln_${now}_${Math.random().toString(36).slice(2, 6)}`,
      title: line.title || "Nepojmenovaná Spojnice",
      kind: line.kind || "nexus",
      flow: line.flow || "both",
      color: line.color || "gold",
      coords,
      lengthMeters: computePolylineMeters(coords),
      varda: line.varda || "",
      notes: line.notes || "",
      createdAt: now,
      updatedAt: now
    });
  }
  saveStore("lines");
  return _data.lines[idx !== -1 ? idx : 0];
}

export function deleteLine(id) {
  _data.lines = _data.lines.filter(l => l.id !== id);
  saveStore("lines");
}

// --- Migrace ze starých localStorage klíčů (v1) ---
export function hasLegacyData() {
  if (_data.settings.migratedLegacy) return false;
  return Boolean(
    localStorage.getItem("arbion_notes_v1") ||
    localStorage.getItem("arbion_map_data_v1") ||
    localStorage.getItem("arbion_flower") ||
    localStorage.getItem("arbion_leaf")
  );
}

export function migrateLegacyData() {
  let importedPlaces = 0, importedEntries = 0, importedLines = 0;

  try {
    const rawMap = localStorage.getItem("arbion_map_data_v1");
    if (rawMap) {
      const m = JSON.parse(rawMap);
      if (Array.isArray(m.points)) {
        m.points.forEach(pt => {
          const plId = `leg_p_${pt.id}`;
          if (!_data.places.some(x => x.id === plId)) {
            _data.places.push({
              id: plId,
              title: pt.title || "Importované místo",
              category: CATEGORIES[pt.category] ? pt.category : "focus",
              lat: Number(pt.lat),
              lon: Number(pt.lon),
              terrain: pt.terrain || "forest",
              mFactor: Number(pt.mFactor) || 5,
              radius: Number(pt.radius) || 0,
              natureRole: pt.natureRole || "",
              description: pt.notes || "",
              sigil: null,
              createdAt: pt.createdAt || Date.now(),
              updatedAt: pt.updatedAt || Date.now()
            });
            importedPlaces++;
            if (pt.rupturaGrade || pt.varda) {
              _data.entries.push({
                id: `leg_pe_${pt.id}`,
                placeId: plId,
                title: `Záznam z v1: ${pt.title || "Místo"}`,
                category: pt.category === "ruptura" ? "ruptura" : "note",
                lat: Number(pt.lat),
                lon: Number(pt.lon),
                timestampMs: pt.createdAt || Date.now(),
                varda: pt.varda || "",
                moon: pt.moon || "",
                arithKana: pt.arithEst ? Number(pt.arithEst) : null,
                weatherSummary: "",
                rupturaGrade: pt.rupturaGrade || "",
                rupturaType: pt.rupturaType || "",
                text: pt.notes || "",
                sigil: null,
                createdAt: pt.createdAt || Date.now(),
                updatedAt: pt.updatedAt || Date.now()
              });
              importedEntries++;
            }
          }
        });
      }
      if (Array.isArray(m.lines)) {
        m.lines.forEach(l => {
          const lnId = `leg_l_${l.id}`;
          if (!_data.lines.some(x => x.id === lnId)) {
            _data.lines.push({ ...l, id: lnId });
            importedLines++;
          }
        });
      }
    }

    const rawNotes = localStorage.getItem("arbion_notes_v1");
    if (rawNotes) {
      const notes = JSON.parse(rawNotes);
      if (Array.isArray(notes)) {
        notes.forEach(n => {
          const id = `leg_n_${n.id}`;
          if (!_data.entries.some(x => x.id === id)) {
            _data.entries.push({
              id,
              placeId: null,
              title: n.place ? `Zápis (${n.place})` : "Terénní zápis",
              category: "note",
              lat: null,
              lon: null,
              timestampMs: Number(n.id) || Date.now(),
              varda: n.arbion || "",
              moon: "",
              arithKana: n.arith ? Number(n.arith) : null,
              weatherSummary: n.vector || "",
              rupturaGrade: "",
              rupturaType: "",
              text: n.text || "",
              sigil: null,
              createdAt: Number(n.id) || Date.now(),
              updatedAt: Number(n.id) || Date.now()
            });
            importedEntries++;
          }
        });
      }
    }

    const fl = localStorage.getItem("arbion_flower");
    const lf = localStorage.getItem("arbion_leaf");
    if (fl && !_data.pheno.flower) _data.pheno.flower = fl;
    if (lf && !_data.pheno.leaf) _data.pheno.leaf = lf;
  } catch { /* ignorovat poškozená stará data */ }

  _data.settings.migratedLegacy = true;
  saveStore("all");
  return { importedPlaces, importedEntries, importedLines };
}

// --- Exporty a import ---
export function downloadBlob(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function buildExportJSON() {
  return JSON.stringify({ ..._data, exportedAt: new Date().toISOString() }, null, 2);
}

export function buildExportGeoJSON() {
  const features = [];
  _data.places.forEach(p => {
    features.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: [p.lon, p.lat] },
      properties: { kind: "place", id: p.id, title: p.title, category: p.category, terrain: p.terrain, mFactor: p.mFactor, radius: p.radius, description: p.description }
    });
  });
  _data.entries.filter(e => typeof e.lat === "number" && typeof e.lon === "number").forEach(e => {
    features.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: [e.lon, e.lat] },
      properties: { kind: "entry", id: e.id, placeId: e.placeId, title: e.title, category: e.category, varda: e.varda, arithKana: e.arithKana, text: e.text }
    });
  });
  _data.lines.forEach(l => {
    features.push({
      type: "Feature",
      geometry: { type: "LineString", coordinates: l.coords.map(([la, lo]) => [lo, la]) },
      properties: { kind: l.kind, id: l.id, title: l.title, flow: l.flow, color: l.color, lengthMeters: l.lengthMeters, varda: l.varda, notes: l.notes }
    });
  });
  return JSON.stringify({ type: "FeatureCollection", features }, null, 2);
}

export function buildExportMarkdown() {
  const out = ["# Arbion — Jednotný Zápisník", ""];
  if (_data.pheno.flower || _data.pheno.leaf) {
    out.push("## Fenologické svátky", `- **Vien-Taraen:** ${_data.pheno.flower || "—"}`, `- **Larnach-Ébrin:** ${_data.pheno.leaf || "—"}`, "");
  }
  if (_data.places.length) {
    out.push("## Uložená místa", "");
    _data.places.forEach(p => {
      out.push(`### ${p.title} (${CATEGORIES[p.category]?.label || p.category})`);
      out.push(`- **Souřadnice:** ${p.lat.toFixed(5)}, ${p.lon.toFixed(5)} · **M:** ${p.mFactor} · **Terén:** ${p.terrain}`);
      if (p.sigil?.formula) out.push(`- **Sigil:** „${p.sigil.formula}“ (Semeno ${p.sigil.seed})`);
      if (p.description) out.push("", p.description);
      out.push("");
    });
  }
  if (_data.entries.length) {
    out.push("## Terénní záznamy", "");
    const sorted = [..._data.entries].sort((a, b) => (b.timestampMs || 0) - (a.timestampMs || 0));
    sorted.forEach(e => {
      const pl = e.placeId ? _data.places.find(x => x.id === e.placeId) : null;
      out.push(`### ${e.title} — ${e.varda || ""}`);
      const meta = [];
      if (pl) meta.push(`**Místo:** ${pl.title}`);
      if (e.arithKana !== null) meta.push(`**Arith-Kana:** ${e.arithKana}`);
      if (e.weatherSummary) meta.push(`**Pole/Počasí:** ${e.weatherSummary}`);
      if (meta.length) out.push(`- ${meta.join(" · ")}`);
      if (e.text) out.push("", e.text);
      out.push("");
    });
  }
  if (_data.lines.length) {
    out.push("## Spojnice a Transekty", "");
    _data.lines.forEach(l => {
      out.push(`### ${l.title} (${l.lengthMeters} m)`);
      if (l.notes) out.push("", l.notes);
      out.push("");
    });
  }
  return out.join("\n");
}

export function importFromParsedJSON(parsed, mode = "merge") {
  let np = [], ne = [], nl = [];
  if (parsed.version === 2 || (Array.isArray(parsed.places) && Array.isArray(parsed.entries))) {
    np = parsed.places || [];
    ne = parsed.entries || [];
    nl = parsed.lines || [];
    if (mode === "replace" && parsed.pheno) _data.pheno = { ...defaultStore().pheno, ...parsed.pheno };
  } else if (parsed.type === "FeatureCollection" && Array.isArray(parsed.features)) {
    parsed.features.forEach((f, i) => {
      const p = f.properties || {};
      if (f.geometry?.type === "Point") {
        const [lon, lat] = f.geometry.coordinates;
        if (p.kind === "entry") {
          ne.push({ id: p.id || `imp_e_${Date.now()}_${i}`, title: p.title || "Import", category: p.category || "note", lat, lon, varda: p.varda || "", arithKana: p.arithKana ?? null, text: p.text || "", timestampMs: Date.now() });
        } else {
          np.push({ id: p.id || `imp_p_${Date.now()}_${i}`, title: p.title || p.name || "Importované místo", category: CATEGORIES[p.category] ? p.category : "focus", lat, lon, terrain: p.terrain || "forest", mFactor: Number(p.mFactor) || 5, radius: Number(p.radius) || 0, description: p.description || p.notes || "" });
        }
      } else if (f.geometry?.type === "LineString") {
        const coords = f.geometry.coordinates.map(([lo, la]) => [Number(la), Number(lo)]);
        nl.push({ id: p.id || `imp_l_${Date.now()}_${i}`, title: p.title || "Importovaná linie", kind: p.kind || "nexus", flow: p.flow || "both", color: p.color || "gold", coords, lengthMeters: computePolylineMeters(coords), varda: p.varda || "", notes: p.notes || "" });
      }
    });
  } else {
    throw new Error("Neznámý formát souboru.");
  }

  if (mode === "replace") {
    _data.places = np;
    _data.entries = ne;
    _data.lines = nl;
  } else {
    const ep = new Set(_data.places.map(x => x.id));
    const ee = new Set(_data.entries.map(x => x.id));
    const el = new Set(_data.lines.map(x => x.id));
    np.forEach(x => { if (!ep.has(x.id)) _data.places.push(x); });
    ne.forEach(x => { if (!ee.has(x.id)) _data.entries.push(x); });
    nl.forEach(x => { if (!el.has(x.id)) _data.lines.push(x); });
  }
  saveStore("all");
  return { places: np.length, entries: ne.length, lines: nl.length };
}
