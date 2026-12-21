import { RILA_TABLE, ORDER_TO_LETTER, NUM_PRINCIPLES, SIGIL_USAGE } from "../core/data.js";
import { numToRila } from "../core/calendar.js";
import { computeArbionState } from "../core/astro.js";
import { getStore, saveStore, runtime, downloadBlob } from "../core/store.js";
import { escapeHtml, showModal, showToast, closeModal } from "../ui/toast.js";

const DEG = Math.PI / 180;
const VOWELS = new Set(["A", "E", "I", "O", "U", "Y"]);

let _root = null;
let _ctx = null;

const _state = {
  sourceMode: "daily", // 'daily' | 'custom'
  dailyStyle: "month_day",
  method: "unique", // 'unique' | 'all' | 'consonants'
  tokens: [], // { char, active }
  pureGlyph: false,
  lastAnalysis: null,
  lastFormula: "",
  lastMoonElong: 90
};

function normalizeLetters(text) {
  return String(text || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z]/g, "");
}

function digitalRoot(n) {
  let x = Math.abs(Math.round(n));
  if (x === 0) return 0;
  while (x > 9) x = String(x).split("").reduce((a, b) => a + Number(b), 0);
  return x;
}

function polar(cx, cy, r, ang) {
  return { x: cx + r * Math.cos(ang), y: cy + r * Math.sin(ang) };
}

export function mountEtheiea(container, ctx) {
  _root = container;
  _ctx = ctx;

  container.innerHTML = `
    <div class="split-layout">
      <div class="sticky-col card center-col">
        <svg id="sigilCanvas" viewBox="0 0 420 420" aria-label="Vygenerovaný lesní glyf Etheiea"></svg>
        <div class="hero-block">
          <div class="hero-title" id="ethSeedTitle">—</div>
          <div class="hero-sub" id="ethFormulaDisp">—</div>
          <div class="muted-note" id="ethGeomNote">—</div>
        </div>
        <div class="grid-2" style="width:100%; margin-top:10px;">
          <div class="stat-box">
            <div class="stat-label">Prima Essentia</div>
            <div class="stat-val" id="ethPrima">—</div>
            <div class="stat-sub" id="ethPrimaSub">—</div>
          </div>
          <div class="stat-box">
            <div class="stat-label">Forma Verbi</div>
            <div class="stat-val" id="ethForma">—</div>
            <div class="stat-sub" id="ethFormaSub">—</div>
          </div>
        </div>
        <div class="btn-row" style="width:100%; margin-top:10px;">
          <button type="button" class="primary" id="ethAttachBtn">Připnout k Místu / Záznamu</button>
        </div>
        <div class="btn-row" style="width:100%;">
          <button type="button" id="ethDlSvgBg">SVG (pozadí)</button>
          <button type="button" id="ethDlSvgLine">SVG (linka)</button>
          <button type="button" id="ethDlPng">PNG</button>
        </div>
      </div>

      <div class="stack">
        <div class="card">
          <h2>
            <span>1. Formulace záměru &amp; Zdroj</span>
            <span class="badge" id="ethSourceBadge">Aktuální Varda</span>
          </h2>
          <div class="tabs">
            <button type="button" class="tab-btn active" id="ethTabDaily">Denní glyf (sdílený čas)</button>
            <button type="button" class="tab-btn" id="ethTabCustom">Vlastní záměr / slovo</button>
          </div>

          <div id="ethPanelDaily">
            <label for="ethDailyStyle">Hustota denní formule</label>
            <select id="ethDailyStyle">
              <option value="month_day">Měsíc + den (např. Kyriavar kar)</option>
              <option value="month_day_moon">Měsíc + den + fáze Měsíce</option>
              <option value="month_only">Pouze měsíc</option>
            </select>
            <div class="muted-note" id="ethDailyInfo">—</div>
          </div>

          <div id="ethPanelCustom" class="hidden">
            <label for="ethCustomInp">Formule v Ríle, slovo nebo jméno (Intentio Varda)</label>
            <input type="text" id="ethCustomInp" value="Esil esi na golril Rila" placeholder="Zadejte formuli v Ríle…" />
            <div class="btn-row">
              <button type="button" id="ethOpenRilaBtn">Složit formuli v Lexikonu Ríly →</button>
            </div>
            <label style="margin-top:10px;">Příklady z knihy (Příloha C):</label>
            <div class="chip-row">
              <button type="button" class="chip-btn" data-ex="Nimae|all|">Nimae (→ 7)</button>
              <button type="button" class="chip-btn" data-ex="Dei|all|">Dei (→ 6)</button>
              <button type="button" class="chip-btn" data-ex="Daesen Nacha esi esilen|unique|D,S,N,C,H,E,I,L">Ochrana Lesa (→ 7)</button>
              <button type="button" class="chip-btn" data-ex="Esil esi na golril Rila|unique|E,S,L,N,G,R">Spojení s Lesem (→ 7)</button>
            </div>
          </div>

          <div style="margin-top:10px;">
            <label>Filtr písmen (ovlivňuje výpočet i dráhu sigilu):</label>
            <div class="chip-row">
              <button type="button" class="chip-btn active" data-method="unique">Unikátní (bez duplicit)</button>
              <button type="button" class="chip-btn" data-method="consonants">Jen souhlásky</button>
              <button type="button" class="chip-btn" data-method="all">Všechna písmena</button>
            </div>
          </div>
        </div>

        <div class="card">
          <h2>
            <span>2. Essentia Rilae (pořadí &amp; výběr písmen)</span>
            <span class="badge" id="ethActiveCount">—</span>
          </h2>
          <div class="muted-note" style="margin-top:0;">Kliknutím na písmeno jej vyřadíte/vrátíte. Šipkami změníte pořadí (mění tvar dráhy sigilu).</div>
          <div id="ethTokens" class="chip-row" style="margin-top:10px;"></div>
          <div class="grid-2" style="margin-top:12px;">
            <div class="stat-box">
              <div class="stat-label">Voces Essentiae</div>
              <div class="stat-sub" id="ethVoces" style="color:var(--text);">—</div>
            </div>
            <div class="stat-box">
              <div class="stat-label">Semeno Sigilu</div>
              <div class="stat-sub" id="ethSeedMeaning" style="color:var(--text);">—</div>
            </div>
          </div>
        </div>

        <div class="card">
          <h2>
            <span>3. Forma Etheiea &amp; Subtilitas</span>
            <span class="badge" id="ethTypeBadge">Osobní sigil</span>
          </h2>
          <div class="grid-3">
            <div>
              <label for="ethTypeSel">Účel sigilu (tvar pečeti)</label>
              <select id="ethTypeSel">
                <option value="personae">Osobní sigil</option>
                <option value="daesen">Ochranný glyf (Štít)</option>
                <option value="orbis">Meditační mandala (Rozeta)</option>
                <option value="locus">Značka Místa Síly (Kosočtverec)</option>
                <option value="rituale">Rituální sigil (4 strany)</option>
                <option value="somnii">Snový sigil</option>
              </select>
            </div>
            <div>
              <label for="ethPathSel">Styl dráhy</label>
              <select id="ethPathSel">
                <option value="organic">Kořenový / plynulý</option>
                <option value="angular">Runový / lomený</option>
              </select>
            </div>
            <div>
              <label for="ethMotifSel">Přírodní prvek</label>
              <select id="ethMotifSel">
                <option value="roots">Kořeny &amp; větve (3+3)</option>
                <option value="spiral">Spirála proudění</option>
                <option value="leaves">Stylizované listy</option>
                <option value="none">Bez prvku</option>
              </select>
            </div>
          </div>
          <div class="check-grid" style="margin-top:10px;">
            <label class="check-pill"><input type="checkbox" id="ethWillAxis" checked /><span>Osa vůle (vertikála + lemniskáta)</span></label>
            <label class="check-pill"><input type="checkbox" id="ethMoonMotif" checked /><span>Symbol Nimae (fáze Měsíce)</span></label>
            <label class="check-pill"><input type="checkbox" id="ethAntlerMotif" /><span>Symbol Larnacha (paroží)</span></label>
            <label class="check-pill"><input type="checkbox" id="ethSacredGeom" checked /><span>Posvátná geometrie Semene</span></label>
            <label class="check-pill"><input type="checkbox" id="ethRing" checked /><span>Konstrukční kruh Ríly (1–26)</span></label>
            <label class="check-pill"><input type="checkbox" id="ethLetters" checked /><span>Písmena na kruhu (A–Z)</span></label>
          </div>
          <div class="btn-row">
            <button type="button" id="ethPureBtn">Zjednodušit na čistý glyf (Subtilitas)</button>
          </div>
        </div>

        <div class="card">
          <h2><span>4. Susurri Rilae (Šepoty písmen)</span><span class="badge">Tabulka 3</span></h2>
          <ul id="ethWhispers" class="whisper-list"></ul>
        </div>

        <div class="card">
          <h2><span>5. Activatio et Consecratio</span><span class="badge">Rituální rámec</span></h2>
          <div class="stat-box" id="ethActivation" style="font-size:0.83rem;">—</div>
        </div>
      </div>
    </div>
  `;

  bindEtheieaEvents();
  rebuildTokens();
}

function bindEtheieaEvents() {
  const q = (s) => _root.querySelector(s);

  q("#ethTabDaily").onclick = () => setSourceMode("daily");
  q("#ethTabCustom").onclick = () => setSourceMode("custom");
  q("#ethDailyStyle").onchange = () => { _state.dailyStyle = q("#ethDailyStyle").value; rebuildTokens(); };
  q("#ethCustomInp").addEventListener("input", () => rebuildTokens());
  q("#ethOpenRilaBtn").onclick = () => _ctx.navigate("rila");

  _root.querySelectorAll("[data-method]").forEach(btn => {
    btn.onclick = () => {
      _state.method = btn.dataset.method;
      _root.querySelectorAll("[data-method]").forEach(b => b.classList.toggle("active", b === btn));
      rebuildTokens();
    };
  });

  _root.querySelectorAll("[data-ex]").forEach(btn => {
    btn.onclick = () => {
      const [phrase, meth, wl] = btn.dataset.ex.split("|");
      q("#ethCustomInp").value = phrase;
      _state.method = meth;
      _root.querySelectorAll("[data-method]").forEach(b => b.classList.toggle("active", b.dataset.method === meth));
      rebuildTokens(wl || null);
    };
  });

  ["#ethTypeSel", "#ethPathSel", "#ethMotifSel", "#ethWillAxis", "#ethMoonMotif", "#ethAntlerMotif", "#ethSacredGeom", "#ethRing", "#ethLetters"].forEach(sel => {
    q(sel).addEventListener("change", () => {
      updateActivation();
      renderSvg();
    });
  });

  q("#ethPureBtn").onclick = () => {
    _state.pureGlyph = !_state.pureGlyph;
    const on = !_state.pureGlyph;
    q("#ethRing").checked = on;
    q("#ethLetters").checked = on;
    q("#ethSacredGeom").checked = on;
    q("#ethPureBtn").textContent = _state.pureGlyph
      ? "Obnovit konstrukční kruh a geometrii"
      : "Zjednodušit na čistý glyf (Subtilitas)";
    renderSvg();
  };

  q("#ethDlSvgBg").onclick = () => downloadSvg(false);
  q("#ethDlSvgLine").onclick = () => downloadSvg(true);
  q("#ethDlPng").onclick = () => downloadPng();
  q("#ethAttachBtn").onclick = () => openAttachModal();
}

export function onEtheieaActivate() {
  if (runtime.pendingFormulaForEtheiea) {
    const pf = runtime.pendingFormulaForEtheiea;
    runtime.pendingFormulaForEtheiea = null;
    if (pf.mode === "daily") {
      setSourceMode("daily");
    } else if (pf.formula) {
      _root.querySelector("#ethCustomInp").value = pf.formula;
      setSourceMode("custom");
    }
    return;
  }
  if (_state.sourceMode === "daily") rebuildTokens();
  else renderSvg();
}

export function onEtheieaRefresh() {
  if (!_root) return;
  if (_state.sourceMode === "daily") rebuildTokens();
  else renderSvg();
}

function setSourceMode(mode) {
  _state.sourceMode = mode;
  _root.querySelector("#ethPanelDaily").classList.toggle("hidden", mode !== "daily");
  _root.querySelector("#ethPanelCustom").classList.toggle("hidden", mode !== "custom");
  _root.querySelector("#ethTabDaily").classList.toggle("active", mode === "daily");
  _root.querySelector("#ethTabCustom").classList.toggle("active", mode === "custom");
  _root.querySelector("#ethSourceBadge").textContent = mode === "daily" ? "Aktuální Varda" : "Vlastní záměr";
  rebuildTokens();
}

function getFormulaAndContext() {
  const st = getStore();
  const loc = st.settings.location;
  const arbState = computeArbionState({
    dt: new Date(runtime.selectedTimeMs),
    lat: loc.lat, lon: loc.lon, tz: loc.tz,
    mFactor: st.settings.mFactor, fFactor: st.settings.fFactor,
    pheno: st.pheno
  });
  _state.lastMoonElong = arbState.moon.elong;

  if (_state.sourceMode === "custom") {
    return { text: _root.querySelector("#ethCustomInp").value || "", arbState };
  }
  const dayR = numToRila(arbState.arb.dayNum);
  const mR = arbState.monthObj.rila;
  const moonR = arbState.moon.phaseRila.split("→")[0].trim().replace("-", " ");
  let text = `${mR} ${dayR}`;
  if (_state.dailyStyle === "month_only") text = mR;
  else if (_state.dailyStyle === "month_day_moon") text = `${mR} ${dayR} ${moonR}`;
  return { text, arbState };
}

function rebuildTokens(presetWhitelist = null) {
  if (!_root) return;
  const { text, arbState } = getFormulaAndContext();
  _state.lastFormula = text;

  let chars = normalizeLetters(text).split("");
  if (_state.method === "consonants") {
    chars = chars.filter(c => !VOWELS.has(c));
    const seen = new Set();
    chars = chars.filter(c => (seen.has(c) ? false : (seen.add(c), true)));
  } else if (_state.method === "unique") {
    const seen = new Set();
    chars = chars.filter(c => (seen.has(c) ? false : (seen.add(c), true)));
  }

  if (presetWhitelist) {
    const wl = presetWhitelist.split(",").map(s => s.trim()).filter(Boolean);
    const wlSet = new Set(wl);
    const charSet = new Set(chars);
    _state.tokens = [
      ...wl.filter(c => charSet.has(c)).map(c => ({ char: c, active: true })),
      ...chars.filter(c => !wlSet.has(c)).map(c => ({ char: c, active: false }))
    ];
  } else {
    _state.tokens = chars.map(c => ({ char: c, active: true }));
  }

  const di = _root.querySelector("#ethDailyInfo");
  if (_state.sourceMode === "daily") {
    di.textContent = `Varda: ${arbState.monthObj.rila} ${arbState.arb.dayNum} · Měsíc: ${arbState.moon.phaseCz} (${Math.round(arbState.moon.illum * 100)} %)`;
  }

  updateDisplay();
}

function analyzeTokens() {
  const activeChars = _state.tokens.filter(t => t.active).map(t => t.char);
  let prima = 0;
  const counts = {};
  const uniqueOrder = [];
  const seen = new Set();

  activeChars.forEach(c => {
    const info = RILA_TABLE[c];
    if (!info) return;
    prima += info.val;
    counts[info.val] = (counts[info.val] || 0) + 1;
    if (!seen.has(c)) { seen.add(c); uniqueOrder.push(c); }
  });

  const seed = activeChars.length ? digitalRoot(prima) : 0;
  const formaCount = activeChars.length;
  return {
    activeChars,
    uniqueOrder,
    prima,
    primaLetter: prima >= 1 && prima <= 26 ? ORDER_TO_LETTER[prima] : null,
    seed,
    formaCount,
    formaLetter: formaCount >= 1 && formaCount <= 26 ? ORDER_TO_LETTER[formaCount] : null,
    formaSeed: formaCount ? digitalRoot(formaCount) : 0,
    voces: Object.entries(counts).sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))
  };
}

function updateDisplay() {
  const q = (s) => _root.querySelector(s);
  const an = analyzeTokens();
  _state.lastAnalysis = an;

  q("#ethFormulaDisp").textContent = _state.lastFormula ? `Formule: „${_state.lastFormula}“` : "Zadejte text v Ríle…";
  const prin = an.seed ? NUM_PRINCIPLES[an.seed] : null;
  q("#ethSeedTitle").textContent = prin ? `Semeno ${an.seed} — ${prin.shape}` : "Žádná aktivní písmena";
  q("#ethGeomNote").textContent = prin ? prin.lore : "Aktivujte alespoň jedno písmeno.";
  q("#ethSeedMeaning").textContent = prin ? `${an.seed}: ${prin.meaning}` : "—";

  q("#ethPrima").textContent = an.primaLetter ? `${an.prima} (${an.primaLetter})` : String(an.prima);
  q("#ethPrimaSub").textContent = an.primaLetter ? RILA_TABLE[an.primaLetter].whisper : (an.prima > 26 ? "Součet > 26" : "—");
  const fp = an.formaSeed ? NUM_PRINCIPLES[an.formaSeed] : null;
  q("#ethForma").textContent = an.formaLetter ? `${an.formaCount} (${an.formaLetter})` : `${an.formaCount} písmen`;
  q("#ethFormaSub").textContent = fp ? fp.meaning : "—";
  q("#ethActiveCount").textContent = `${an.activeChars.length} aktivních`;

  const tWrap = q("#ethTokens");
  tWrap.innerHTML = "";
  _state.tokens.forEach((tok, idx) => {
    const info = RILA_TABLE[tok.char];
    const card = document.createElement("div");
    card.className = `token-card ${tok.active ? "" : "excluded"}`;

    const mainBtn = document.createElement("button");
    mainBtn.type = "button";
    mainBtn.className = "token-main-btn";
    mainBtn.innerHTML = `<span class="lt-char">${tok.char}</span><span class="lt-meta">${info.val}·#${info.order}</span>`;
    mainBtn.title = `${tok.char}: ${info.whisper} (kliknutím zapnete/vypnete)`;
    mainBtn.onclick = () => { _state.tokens[idx].active = !_state.tokens[idx].active; updateDisplay(); };

    const moveRow = document.createElement("div");
    moveRow.className = "token-move-row";
    const leftBtn = document.createElement("button");
    leftBtn.type = "button"; leftBtn.className = "token-move-btn"; leftBtn.textContent = "←";
    leftBtn.disabled = idx === 0;
    leftBtn.onclick = () => { if (idx > 0) { [_state.tokens[idx - 1], _state.tokens[idx]] = [_state.tokens[idx], _state.tokens[idx - 1]]; updateDisplay(); } };
    const rightBtn = document.createElement("button");
    rightBtn.type = "button"; rightBtn.className = "token-move-btn"; rightBtn.textContent = "→";
    rightBtn.disabled = idx === _state.tokens.length - 1;
    rightBtn.onclick = () => { if (idx < _state.tokens.length - 1) { [_state.tokens[idx + 1], _state.tokens[idx]] = [_state.tokens[idx], _state.tokens[idx + 1]]; updateDisplay(); } };

    moveRow.appendChild(leftBtn);
    moveRow.appendChild(rightBtn);
    card.appendChild(mainBtn);
    card.appendChild(moveRow);
    tWrap.appendChild(card);
  });

  q("#ethVoces").innerHTML = an.voces.length
    ? an.voces.map(([v, cnt]) => `<strong>${v}</strong> (${cnt}×) — ${NUM_PRINCIPLES[v].meaning.split(",")[0]}`).join("<br>")
    : "—";

  q("#ethWhispers").innerHTML = an.uniqueOrder
    .map(ch => `<li class="whisper-item"><strong>${ch}</strong> (${RILA_TABLE[ch].val}): ${RILA_TABLE[ch].whisper}</li>`)
    .join("");

  updateActivation();
  renderSvg();
}

function updateActivation() {
  const key = _root.querySelector("#ethTypeSel").value;
  const u = SIGIL_USAGE[key];
  _root.querySelector("#ethTypeBadge").textContent = u.label;
  const seed = _state.lastAnalysis?.seed || "—";
  const chant = _state.lastFormula || "Esil Golril";
  _root.querySelector("#ethActivation").innerHTML = `
    <strong>1. Materiál:</strong> ${escapeHtml(u.mat)}.<br>
    <strong>2. Čas:</strong> ${escapeHtml(u.time)}.<br>
    <strong>3. Zasvěcení (Spiritus et Vox):</strong> Vydechněte na střed, třikrát proneste <em>„${escapeHtml(chant)}“</em> a držte záměr čísla <strong>${seed}</strong>.<br>
    <strong>4. Ukotvení:</strong> Pusťte lpění na výsledku; sigil noste při sobě nebo předejte lesu u kořenů stromu.
  `;
}

function getPalette() {
  const org = getStore().settings.theme === "organic";
  return org ? {
    bg: "#10080b", bg1: "#2a1118", bg2: "#0d0608",
    ring: "rgba(223,156,118,0.34)", tick: "rgba(224,130,143,0.35)",
    frame: "#df9c76", geom: "rgba(224,130,143,0.58)", geomSoft: "rgba(223,156,118,0.28)",
    sigil: "#ffe7da", gold: "#df9c76", accent: "#e0828f", accentSoft: "rgba(224,130,143,0.12)", label: "#b09198"
  } : {
    bg: "#0b100d", bg1: "#19291e", bg2: "#0b100d",
    ring: "rgba(212,166,86,0.35)", tick: "rgba(126,194,143,0.34)",
    frame: "#d4a656", geom: "rgba(90,143,105,0.72)", geomSoft: "rgba(212,166,86,0.28)",
    sigil: "#f5dfac", gold: "#d4a656", accent: "#7ec28f", accentSoft: "rgba(126,194,143,0.12)", label: "#98a396"
  };
}

function buildFrame(type, pal) {
  const cx = 210, cy = 210;
  switch (type) {
    case "daesen":
      return `<path d="M 210 56 C 266 64, 326 76, 338 96 C 344 202, 310 304, 210 364 C 110 304, 76 202, 82 96 C 94 76, 154 64, 210 56 Z" fill="none" stroke="${pal.frame}" stroke-width="2.2" opacity="0.88"/>
              <path d="M 210 64 C 262 72, 318 82, 329 101 C 334 200, 302 296, 210 353 C 118 296, 86 200, 91 101 C 102 82, 158 72, 210 64 Z" fill="none" stroke="${pal.frame}" stroke-width="0.95" opacity="0.46"/>`;
    case "orbis": {
      let s = `<circle cx="${cx}" cy="${cy}" r="154" fill="none" stroke="${pal.frame}" stroke-width="1.5" opacity="0.82"/>
               <circle cx="${cx}" cy="${cy}" r="138" fill="none" stroke="${pal.frame}" stroke-width="1" stroke-dasharray="3,4" opacity="0.58"/>`;
      for (let k = 0; k < 12; k++) {
        const a0 = k * Math.PI / 6, a1 = (k + 1) * Math.PI / 6;
        const p0 = polar(cx, cy, 138, a0), pm = polar(cx, cy, 165, (a0 + a1) / 2), p1 = polar(cx, cy, 138, a1);
        s += `<path d="M ${p0.x.toFixed(1)} ${p0.y.toFixed(1)} Q ${pm.x.toFixed(1)} ${pm.y.toFixed(1)} ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}" fill="none" stroke="${pal.frame}" stroke-width="1.35" opacity="0.72"/>`;
      }
      return s;
    }
    case "locus":
      return `<polygon points="210,56 364,210 210,364 56,210" fill="none" stroke="${pal.frame}" stroke-width="2.1" opacity="0.88"/>
              <polygon points="210,68 352,210 210,352 68,210" fill="none" stroke="${pal.frame}" stroke-width="0.95" opacity="0.48"/>
              <circle cx="${cx}" cy="${cy}" r="3.6" fill="${pal.gold}"/>`;
    case "rituale":
      return `<circle cx="${cx}" cy="${cy}" r="154" fill="none" stroke="${pal.frame}" stroke-width="1.8" opacity="0.84"/>` +
        [[210, 56], [364, 210], [210, 364], [56, 210]].map(([x, y]) =>
          `<circle data-bg-dot="1" cx="${x}" cy="${y}" r="5.2" fill="${pal.bg}" stroke="${pal.frame}" stroke-width="2"/>`).join("");
    case "somnii":
      return `<circle cx="${cx}" cy="${cy}" r="154" fill="none" stroke="${pal.frame}" stroke-width="1.65" stroke-dasharray="28,14" stroke-linecap="round" opacity="0.82"/>
              <path d="M 142 326 Q 210 374 278 326" fill="none" stroke="${pal.frame}" stroke-width="1.5" stroke-linecap="round" opacity="0.72"/>`;
    default:
      return `<circle cx="${cx}" cy="${cy}" r="154" fill="none" stroke="${pal.frame}" stroke-width="1.35" opacity="0.72"/>
              <circle cx="${cx}" cy="${cy}" r="159" fill="none" stroke="${pal.frame}" stroke-width="0.75" stroke-dasharray="5,5" opacity="0.45"/>`;
  }
}

function buildGeom(seed, pal) {
  const cx = 210, cy = 210, R = 142;
  switch (seed) {
    case 1: return `<line x1="${cx}" y1="${cy - R}" x2="${cx}" y2="${cy + R}" stroke="${pal.geom}" stroke-width="1.5"/><circle cx="${cx}" cy="${cy}" r="14" fill="none" stroke="${pal.geom}" stroke-width="1.4"/><circle cx="${cx}" cy="${cy}" r="4.5" fill="${pal.gold}"/>`;
    case 2: return `<circle cx="${cx}" cy="${cy - 40}" r="92" fill="none" stroke="${pal.geom}" stroke-width="1.35"/><circle cx="${cx}" cy="${cy + 40}" r="92" fill="none" stroke="${pal.geom}" stroke-width="1.35"/><ellipse cx="${cx}" cy="${cy}" rx="65" ry="${R}" fill="none" stroke="${pal.geomSoft}" stroke-width="1" stroke-dasharray="4,4"/>`;
    case 3: {
      const p1 = [0, 1, 2].map(k => polar(cx, cy, R, -Math.PI / 2 + k * 2 * Math.PI / 3));
      const p2 = [0, 1, 2].map(k => polar(cx, cy, R * 0.56, Math.PI / 2 + k * 2 * Math.PI / 3));
      return `<polygon points="${p1.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ")}" fill="none" stroke="${pal.geom}" stroke-width="1.5"/>
              <polygon points="${p2.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ")}" fill="none" stroke="${pal.geomSoft}" stroke-width="1"/>`;
    }
    case 4: {
      const p = [0, 1, 2, 3].map(k => polar(cx, cy, R * 0.94, -Math.PI / 4 + k * Math.PI / 2));
      return `<polygon points="${p.map(x => `${x.x.toFixed(1)},${x.y.toFixed(1)}`).join(" ")}" fill="none" stroke="${pal.geom}" stroke-width="1.45"/>
              <line x1="${cx}" y1="${cy - R}" x2="${cx}" y2="${cy + R}" stroke="${pal.geomSoft}" stroke-width="1.1"/>
              <line x1="${cx - R}" y1="${cy}" x2="${cx + R}" y2="${cy}" stroke="${pal.geomSoft}" stroke-width="1.1"/>`;
    }
    case 5: {
      const p = [0, 1, 2, 3, 4].map(k => polar(cx, cy, R, -Math.PI / 2 + k * 2 * Math.PI / 5));
      const st = [0, 2, 4, 1, 3].map(i => p[i]);
      return `<polygon points="${p.map(x => `${x.x.toFixed(1)},${x.y.toFixed(1)}`).join(" ")}" fill="none" stroke="${pal.geomSoft}" stroke-width="1"/>
              <polygon points="${st.map(x => `${x.x.toFixed(1)},${x.y.toFixed(1)}`).join(" ")}" fill="none" stroke="${pal.geom}" stroke-width="1.45"/>`;
    }
    case 6: {
      const t1 = [0, 1, 2].map(k => polar(cx, cy, R, -Math.PI / 2 + k * 2 * Math.PI / 3));
      const t2 = [0, 1, 2].map(k => polar(cx, cy, R, Math.PI / 2 + k * 2 * Math.PI / 3));
      const hx = [0, 1, 2, 3, 4, 5].map(k => polar(cx, cy, R, -Math.PI / 2 + k * Math.PI / 3));
      return `<polygon points="${hx.map(x => `${x.x.toFixed(1)},${x.y.toFixed(1)}`).join(" ")}" fill="none" stroke="${pal.geomSoft}" stroke-width="1"/>
              <polygon points="${t1.map(x => `${x.x.toFixed(1)},${x.y.toFixed(1)}`).join(" ")}" fill="none" stroke="${pal.geom}" stroke-width="1.4"/>
              <polygon points="${t2.map(x => `${x.x.toFixed(1)},${x.y.toFixed(1)}`).join(" ")}" fill="none" stroke="${pal.geom}" stroke-width="1.4"/>`;
    }
    case 7: {
      const p = Array.from({ length: 7 }, (_, k) => polar(cx, cy, R, -Math.PI / 2 + k * 2 * Math.PI / 7));
      const st = Array.from({ length: 7 }, (_, k) => p[(k * 3) % 7]);
      return `<polygon points="${st.map(x => `${x.x.toFixed(1)},${x.y.toFixed(1)}`).join(" ")}" fill="none" stroke="${pal.geom}" stroke-width="1.35"/>` +
        [108, 78, 48].map((rr, i) => `<circle cx="${cx}" cy="${cy}" r="${rr}" fill="none" stroke="${pal.geomSoft}" stroke-width="0.95" stroke-dasharray="${18 + i * 6},7"/>`).join("");
    }
    case 8: {
      const oc = Array.from({ length: 8 }, (_, k) => polar(cx, cy, R, -Math.PI / 8 + k * Math.PI / 4));
      return `<polygon points="${oc.map(x => `${x.x.toFixed(1)},${x.y.toFixed(1)}`).join(" ")}" fill="none" stroke="${pal.geom}" stroke-width="1.35"/>
              <line x1="${cx}" y1="${cy - R}" x2="${cx}" y2="${cy + R}" stroke="${pal.geomSoft}" stroke-width="1"/>
              <line x1="${cx - R}" y1="${cy}" x2="${cx + R}" y2="${cy}" stroke="${pal.geomSoft}" stroke-width="1"/>
              <path d="M ${cx} ${cy} C ${cx - 46} ${cy - 34}, ${cx - 66} ${cy + 34}, ${cx} ${cy} C ${cx + 66} ${cy - 34}, ${cx + 46} ${cy + 34}, ${cx} ${cy}" fill="none" stroke="${pal.geom}" stroke-width="1.35"/>`;
    }
    case 9: {
      const p = Array.from({ length: 9 }, (_, k) => polar(cx, cy, R, -Math.PI / 2 + k * 2 * Math.PI / 9));
      let sp = `M ${cx} ${cy}`;
      for (let a = 0; a <= Math.PI * 6; a += 0.18) {
        const pt = polar(cx, cy, 4 + (a / (Math.PI * 6)) * (R * 0.88), a - Math.PI / 2);
        sp += ` L ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
      }
      return `<polygon points="${[0, 3, 6].map(i => `${p[i].x.toFixed(1)},${p[i].y.toFixed(1)}`).join(" ")}" fill="none" stroke="${pal.geomSoft}" stroke-width="1.1"/>
              <polygon points="${[1, 4, 2, 8, 5, 7].map(i => `${p[i].x.toFixed(1)},${p[i].y.toFixed(1)}`).join(" ")}" fill="none" stroke="${pal.geomSoft}" stroke-width="1"/>
              <path d="${sp}" fill="none" stroke="${pal.geom}" stroke-width="1.35"/>`;
    }
    default: return "";
  }
}

function buildMotif(motif, pal) {
  if (motif === "roots") {
    return `<g stroke="${pal.accent}" fill="none" stroke-width="2.1" stroke-linecap="round" opacity="0.92">
      <path d="M 210 74 L 210 24 M 210 56 L 176 30 M 210 56 L 244 30 M 192 43 L 188 26 M 228 43 L 232 26"/>
      <path d="M 210 346 L 210 396 M 210 360 C 194 374, 180 384, 166 392 M 210 360 C 226 374, 240 384, 254 392 M 188 378 C 183 388, 177 394, 172 399 M 232 378 C 237 388, 243 394, 248 399"/>
    </g>`;
  }
  if (motif === "spiral") {
    let sp = "M 210 210";
    for (let a = 0; a <= Math.PI * 8; a += 0.14) {
      const p = polar(210, 210, (a / (Math.PI * 8)) * 130, a - Math.PI / 2);
      sp += ` L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
    }
    return `<path d="${sp}" fill="none" stroke="${pal.accent}" stroke-width="1.65" stroke-linecap="round" opacity="0.62"/>`;
  }
  if (motif === "leaves") {
    return `<g stroke="${pal.accent}" fill="${pal.accentSoft}" stroke-width="1.7" opacity="0.9">` +
      [-45, 45, 135, 225].map(deg => {
        const b = polar(210, 210, 124, deg * DEG);
        return `<g transform="translate(${b.x.toFixed(1)},${b.y.toFixed(1)}) rotate(${deg + 90})">
          <path d="M 0 0 C -11 -12, -10 -28, 0 -38 C 10 -28, 11 -12, 0 0 Z"/>
          <line x1="0" y1="-3" x2="0" y2="-33" stroke-width="1.1"/>
        </g>`;
      }).join("") + `</g>`;
  }
  return "";
}

function buildPath(chars, style, pal) {
  if (!chars.length) return "";
  const cx = 210, cy = 210;
  const nodes = chars.map((ch, idx) => {
    const info = RILA_TABLE[ch];
    const ang = ((info.order - 1) / 26) * Math.PI * 2 - Math.PI / 2;
    const rad = 48 + info.val * 8.0 + (idx % 2 === 0 ? 0 : 2);
    return { ...polar(cx, cy, rad, ang), ch };
  });

  if (nodes.length === 1) {
    const p = nodes[0];
    return `<line x1="${cx}" y1="${cy}" x2="${p.x.toFixed(1)}" y2="${p.y.toFixed(1)}" stroke="${pal.sigil}" stroke-width="2.8" stroke-linecap="round"/>
            <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="6" fill="none" stroke="${pal.sigil}" stroke-width="2.4"/>`;
  }

  let d = `M ${nodes[0].x.toFixed(1)} ${nodes[0].y.toFixed(1)}`;
  if (style === "angular") {
    for (let i = 1; i < nodes.length; i++) d += ` L ${nodes[i].x.toFixed(1)} ${nodes[i].y.toFixed(1)}`;
  } else {
    for (let i = 1; i < nodes.length - 1; i++) {
      const mx = (nodes[i].x + nodes[i + 1].x) / 2, my = (nodes[i].y + nodes[i + 1].y) / 2;
      d += ` Q ${nodes[i].x.toFixed(1)} ${nodes[i].y.toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
    }
    const last = nodes[nodes.length - 1];
    d += ` T ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  }

  const first = nodes[0], prev = nodes[nodes.length - 2], last = nodes[nodes.length - 1];
  const perp = Math.atan2(last.y - prev.y, last.x - prev.x) + Math.PI / 2;
  const b1 = polar(last.x, last.y, 7, perp), b2 = polar(last.x, last.y, -7, perp);
  const dots = nodes.slice(1, -1).map(n => `<circle cx="${n.x.toFixed(1)}" cy="${n.y.toFixed(1)}" r="2.6" fill="${pal.sigil}"/>`).join("");

  return `<path d="${d}" fill="none" stroke="${pal.sigil}" stroke-width="2.9" stroke-linecap="round" stroke-linejoin="round"/>
          <circle data-bg-dot="1" cx="${first.x.toFixed(1)}" cy="${first.y.toFixed(1)}" r="5.5" fill="${pal.bg}" stroke="${pal.sigil}" stroke-width="2.4"/>
          ${dots}
          <line x1="${b1.x.toFixed(1)}" y1="${b1.y.toFixed(1)}" x2="${b2.x.toFixed(1)}" y2="${b2.y.toFixed(1)}" stroke="${pal.sigil}" stroke-width="2.4" stroke-linecap="round"/>`;
}

function renderSvg() {
  if (!_root) return;
  const svg = _root.querySelector("#sigilCanvas");
  const an = _state.lastAnalysis;
  const pal = getPalette();
  const q = (s) => _root.querySelector(s);

  let ring = "";
  if (q("#ethRing").checked) {
    ring += `<circle cx="210" cy="210" r="166" fill="none" stroke="${pal.ring}" stroke-width="1.2"/>
             <circle cx="210" cy="210" r="196" fill="none" stroke="${pal.ring}" stroke-width="0.8" stroke-dasharray="2,5"/>`;
    for (let o = 1; o <= 26; o++) {
      const ch = ORDER_TO_LETTER[o];
      const ang = ((o - 1) / 26) * Math.PI * 2 - Math.PI / 2;
      const p1 = polar(210, 210, 166, ang), p2 = polar(210, 210, 173, ang);
      const used = an && an.activeChars.includes(ch);
      ring += `<line x1="${p1.x.toFixed(1)}" y1="${p1.y.toFixed(1)}" x2="${p2.x.toFixed(1)}" y2="${p2.y.toFixed(1)}" stroke="${used ? pal.gold : pal.tick}" stroke-width="${used ? 1.8 : 0.9}"/>`;
      if (q("#ethLetters").checked) {
        const pt = polar(210, 210, 184, ang);
        ring += `<text x="${pt.x.toFixed(1)}" y="${(pt.y + 3.2).toFixed(1)}" text-anchor="middle" font-size="9" font-family="Georgia, serif" fill="${used ? pal.gold : pal.label}" font-weight="${used ? "bold" : "normal"}" opacity="${used ? 1 : 0.52}">${ch}</text>`;
      }
    }
  }

  let extra = "";
  if (q("#ethWillAxis").checked) {
    extra += `<line x1="210" y1="58" x2="210" y2="362" stroke="${pal.gold}" stroke-width="1" stroke-dasharray="3,4" opacity="0.54"/>
              <path d="M 210 210 C 192 197, 192 223, 210 210 C 228 197, 228 223, 210 210" fill="none" stroke="${pal.gold}" stroke-width="1.25" opacity="0.72"/>`;
  }
  if (q("#ethMoonMotif").checked) {
    const elong = _state.lastMoonElong;
    const rM = 11.5, mx = 210, my = 328;
    const isNew = elong < 18 || elong > 342;
    if (isNew) {
      // Čitelný symbol i při novu (přerušovaný kruh + malý středový bod)
      extra += `<circle data-bg-dot="1" cx="${mx}" cy="${my}" r="${rM}" fill="${pal.bg}" stroke="${pal.gold}" stroke-width="1.35" stroke-dasharray="3,2.5" opacity="0.9"/>
                <circle cx="${mx}" cy="${my}" r="2.2" fill="${pal.gold}" opacity="0.88"/>`;
    } else {
      const k = Math.cos(elong * DEG);
      const s1 = elong <= 180 ? 1 : 0;
      const s2 = elong <= 180 ? (k >= 0 ? 0 : 1) : (k >= 0 ? 1 : 0);
      extra += `<circle data-bg-dot="1" cx="${mx}" cy="${my}" r="${rM}" fill="${pal.bg}" stroke="${pal.gold}" stroke-width="1.2" opacity="0.88"/>
                <path d="M ${mx} ${my - rM} A ${rM} ${rM} 0 0 ${s1} ${mx} ${my + rM} A ${(Math.abs(k) * rM).toFixed(2)} ${rM} 0 0 ${s2} ${mx} ${my - rM} Z" fill="${pal.gold}" opacity="0.86"/>`;
    }
  }
  if (q("#ethAntlerMotif").checked) {
    extra += `<g stroke="${pal.gold}" fill="none" stroke-width="1.75" stroke-linecap="round" opacity="0.88">
      <path d="M 210 92 C 195 86, 184 72, 182 58 M 192 76 L 177 71 M 186 66 L 195 60"/>
      <path d="M 210 92 C 225 86, 236 72, 238 58 M 228 76 L 243 71 M 234 66 L 225 60"/>
    </g>`;
  }

  svg.innerHTML = `
    <defs>
      <radialGradient id="sigilBgGrad" cx="50%" cy="50%" r="58%">
        <stop offset="0%" stop-color="${pal.bg1}"/>
        <stop offset="100%" stop-color="${pal.bg2}"/>
      </radialGradient>
      <filter id="sigilGlow" x="-20%" y="-20%" width="140%" height="140%">
        <feGaussianBlur stdDeviation="2.2" result="blur"/>
        <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
      </filter>
    </defs>
    <rect width="420" height="420" rx="18" fill="url(#sigilBgGrad)"/>
    ${ring}
    ${q("#ethSacredGeom").checked && an?.seed ? buildGeom(an.seed, pal) : ""}
    ${buildFrame(q("#ethTypeSel").value, pal)}
    ${buildMotif(q("#ethMotifSel").value, pal)}
    ${extra}
    <g filter="url(#sigilGlow)">${an ? buildPath(an.activeChars, q("#ethPathSel").value, pal) : ""}</g>
  `;
}

function getSerializedSvg(transparent = false) {
  const clone = _root.querySelector("#sigilCanvas").cloneNode(true);
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", "420");
  clone.setAttribute("height", "420");
  if (transparent) {
    const rect = clone.querySelector("rect");
    if (rect) rect.remove();
    clone.querySelectorAll('[data-bg-dot="1"]').forEach(el => el.setAttribute("fill", "none"));
  }
  return new XMLSerializer().serializeToString(clone);
}

function getCompactSigilSvg() {
  const clone = _root.querySelector("#sigilCanvas").cloneNode(true);
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  const rect = clone.querySelector("rect");
  if (rect) rect.remove();
  const defs = clone.querySelector("defs");
  if (defs) defs.remove();
  clone.querySelectorAll('[filter]').forEach(el => el.removeAttribute("filter"));
  clone.querySelectorAll('[data-bg-dot="1"]').forEach(el => el.setAttribute("fill", "none"));
  return new XMLSerializer().serializeToString(clone);
}

function downloadSvg(transparent) {
  const slug = normalizeLetters(_state.lastFormula).slice(0, 20) || "SIGIL";
  downloadBlob(`etheiea-${slug.toLowerCase()}.svg`, `<?xml version="1.0" encoding="UTF-8"?>\n${getSerializedSvg(transparent)}`, "image/svg+xml;charset=utf-8");
  showToast("SVG staženo.", "success", 1800);
}

function downloadPng() {
  const xml = getSerializedSvg(false);
  const blob = new Blob([xml], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.onload = () => {
    const canvas = document.createElement("canvas");
    canvas.width = 840; canvas.height = 840;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0, 840, 840);
    URL.revokeObjectURL(url);
    canvas.toBlob(pngBlob => {
      if (!pngBlob) return showToast("Export PNG selhal.", "error");
      const pngUrl = URL.createObjectURL(pngBlob);
      const a = document.createElement("a");
      const slug = normalizeLetters(_state.lastFormula).slice(0, 20) || "SIGIL";
      a.href = pngUrl;
      a.download = `etheiea-${slug.toLowerCase()}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(pngUrl);
      showToast("PNG staženo.", "success", 1800);
    }, "image/png");
  };
  img.onerror = () => { URL.revokeObjectURL(url); showToast("Nelze vykreslit PNG.", "error"); };
  img.src = url;
}

function openAttachModal() {
  const st = getStore();
  if (!st.places.length && !st.entries.length) {
    showToast("Nejprve vytvoř Místo nebo Záznam v Zápisníku / na Mapě.", "error");
    return;
  }
  const wrap = document.createElement("div");
  wrap.className = "stack";
  wrap.style.gap = "8px";

  const sigilObj = {
    formula: _state.lastFormula,
    seed: _state.lastAnalysis?.seed || 0,
    svg: getCompactSigilSvg()
  };

  if (st.places.length) {
    const lbl = document.createElement("div");
    lbl.className = "stat-label";
    lbl.textContent = "Místa";
    wrap.appendChild(lbl);
    st.places.slice(0, 12).forEach(p => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "city-result-btn";
      b.innerHTML = `<span>${escapeHtml(p.title)}</span><span class="muted-note" style="margin:0;">M=${p.mFactor}</span>`;
      b.onclick = () => {
        p.sigil = sigilObj;
        saveStore("places");
        closeModal();
        showToast(`Sigil připnut k místu „${p.title}“.`, "success");
      };
      wrap.appendChild(b);
    });
  }

  if (st.entries.length) {
    const lbl = document.createElement("div");
    lbl.className = "stat-label";
    lbl.style.marginTop = "6px";
    lbl.textContent = "Poslední záznamy";
    wrap.appendChild(lbl);
    st.entries.slice(0, 12).forEach(e => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "city-result-btn";
      b.innerHTML = `<span>${escapeHtml(e.title)}</span><span class="muted-note" style="margin:0;">${escapeHtml(e.varda || "")}</span>`;
      b.onclick = () => {
        e.sigil = sigilObj;
        saveStore("entries");
        closeModal();
        showToast(`Sigil připnut k záznamu „${e.title}“.`, "success");
      };
      wrap.appendChild(b);
    });
  }

  showModal({
    title: "Připnout sigil (Signum Loci Potentiae)",
    contentEl: wrap,
    actions: [{ label: "Zavřít" }]
  });
}
