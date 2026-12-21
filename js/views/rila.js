import { RILA_DICT } from "../core/data.js";
import { normStr } from "../core/weather.js";
import { runtime } from "../core/store.js";
import { escapeHtml, showToast } from "../ui/toast.js";

const POS_LABELS = {
  all: "Vše",
  n: "Podst. jm.",
  v: "Slovesa",
  adj: "Příd. jm.",
  pron: "Zájmena",
  prep: "Předložky",
  conj: "Spojky",
  q: "Tázací"
};

let _root = null;
let _ctx = null;
let _posFilter = "all";
let _selectedWord = RILA_DICT.find(x => x[0] === "Vala") || RILA_DICT[0];

export function mountRila(container, ctx) {
  _root = container;
  _ctx = ctx;

  container.innerHTML = `
    <div class="split-layout">
      <div class="sticky-col stack">
        <!-- Skladač formule -->
        <div class="card">
          <h2>
            <span>Skladač formule (Intentio Varda)</span>
            <span class="badge">→ Etheiea</span>
          </h2>
          <label for="rilaFormulaInp">Složená věta / formule v Ríle</label>
          <textarea id="rilaFormulaInp" placeholder="Kliknutím na slova vpravo (nebo tvary níže) poskládejte formuli…"></textarea>
          <div class="chip-row">
            ${["Esil", "esi", "na", "en", "vaa", "gyda", "ad", "esa", "ela"].map(w =>
              `<button type="button" class="chip-btn" data-add-word="${w}">${w}</button>`
            ).join("")}
          </div>
          <div class="btn-row">
            <button type="button" class="primary" id="rilaSendBtn">Poslat do Etheiea →</button>
            <button type="button" id="rilaClearBtn">Vymazat</button>
          </div>
        </div>

        <!-- Ohýbač slov -->
        <div class="card">
          <h2>
            <span>Ohýbač slov (Gramatika)</span>
            <span class="badge" id="rilaInflWord">—</span>
          </h2>
          <div class="muted-note" id="rilaInflMeaning" style="margin-top:0;">—</div>
          <div class="chip-row" id="rilaInflChips" style="margin-top:10px;"></div>
          <div class="muted-note" style="margin-top:10px;">
            Pravidla Přílohy A: sloveso <strong>-o</strong>, přídavné jm. <strong>-e</strong>, genitiv <strong>-a</strong>, množné číslo <strong>-i</strong>, minulý čas <strong>in-</strong>, budoucí <strong>en-</strong>, zápor <strong>va-</strong>.
          </div>
        </div>
      </div>

      <!-- Slovník -->
      <div class="card">
        <h2>
          <span>Lexikon Ríly (Lingua Arbionis)</span>
          <span class="badge" id="rilaCountBadge">—</span>
        </h2>
        <input type="text" id="rilaSearchInp" placeholder="Hledat v Ríle nebo češtině (např. les, voda, klid, larnach)…" />
        <div class="chip-row" id="rilaPosFilters">
          ${Object.entries(POS_LABELS).map(([k, lbl]) =>
            `<button type="button" class="chip-btn ${k === "all" ? "active" : ""}" data-pos="${k}">${lbl}</button>`
          ).join("")}
        </div>
        <div class="dict-grid" id="rilaDictGrid"></div>
      </div>
    </div>
  `;

  bindRilaEvents();
  renderInflector();
  renderDict();
}

function bindRilaEvents() {
  const q = (s) => _root.querySelector(s);

  q("#rilaSearchInp").addEventListener("input", renderDict);
  q("#rilaClearBtn").onclick = () => { q("#rilaFormulaInp").value = ""; };
  q("#rilaSendBtn").onclick = () => {
    const val = q("#rilaFormulaInp").value.trim();
    if (!val) return showToast("Nejprve složte nebo napište formuli.", "error");
    runtime.pendingFormulaForEtheiea = { mode: "custom", formula: val };
    _ctx.navigate("etheiea");
  };

  _root.querySelectorAll("[data-add-word]").forEach(btn => {
    btn.onclick = () => appendFormula(btn.dataset.addWord);
  });

  _root.querySelectorAll("[data-pos]").forEach(btn => {
    btn.onclick = () => {
      _posFilter = btn.dataset.pos;
      _root.querySelectorAll("[data-pos]").forEach(b => b.classList.toggle("active", b === btn));
      renderDict();
    };
  });
}

function appendFormula(word) {
  const inp = _root.querySelector("#rilaFormulaInp");
  inp.value = inp.value.trim() ? `${inp.value.trim()} ${word}` : word;
}

function renderInflector() {
  if (!_selectedWord) return;
  const [word, meaning, pos] = _selectedWord;
  _root.querySelector("#rilaInflWord").textContent = word;
  _root.querySelector("#rilaInflMeaning").textContent = `${meaning} (${POS_LABELS[pos] || pos})`;

  const forms = [{ label: "základ", w: word }];
  const lower = word.toLowerCase();

  if (pos === "n") {
    forms.push({ label: "genitiv (-a)", w: `${lower}a` });
    forms.push({ label: "množné (-i)", w: `${lower}i` });
    forms.push({ label: "příd. jm. (-e)", w: `${lower}e` });
    forms.push({ label: "sloveso (-o)", w: `${lower}o` });
    forms.push({ label: "min. čas", w: `in-${lower}o` });
    forms.push({ label: "bud. čas", w: `en-${lower}o` });
    forms.push({ label: "zápor", w: `va-${lower}o` });
  } else if (pos === "v") {
    forms.push({ label: "min. čas", w: `in-${lower}` });
    forms.push({ label: "bud. čas", w: `en-${lower}` });
    forms.push({ label: "zápor", w: `va-${lower}` });
  } else if (pos === "adj") {
    forms.push({ label: "zápor", w: `va-${lower}` });
  }

  const wrap = _root.querySelector("#rilaInflChips");
  wrap.innerHTML = "";
  forms.forEach(f => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "chip-btn";
    btn.innerHTML = `<strong>${escapeHtml(f.w)}</strong> <span style="color:var(--muted);">(${f.label})</span>`;
    btn.onclick = () => {
      appendFormula(f.w);
      showToast(`Přidáno: ${f.w}`, "success", 1200);
    };
    wrap.appendChild(btn);
  });
}

function renderDict() {
  const qNorm = normStr(_root.querySelector("#rilaSearchInp").value);
  const grid = _root.querySelector("#rilaDictGrid");

  const list = RILA_DICT.filter(([w, m, pos]) => {
    if (_posFilter !== "all" && pos !== _posFilter) return false;
    if (!qNorm) return true;
    return normStr(w).includes(qNorm) || normStr(m).includes(qNorm);
  });

  _root.querySelector("#rilaCountBadge").textContent = `${list.length} slov`;

  if (!list.length) {
    grid.innerHTML = `<div class="muted-note">Žádné slovo neodpovídá hledání.</div>`;
    return;
  }

  grid.innerHTML = "";
  list.forEach(entry => {
    const [w, m, pos] = entry;
    const card = document.createElement("div");
    card.className = "dict-card";
    card.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:baseline; gap:6px;">
        <span class="dict-word">${escapeHtml(w)}</span>
        <span class="dict-pos">${POS_LABELS[pos] || pos}</span>
      </div>
      <div class="dict-meaning">${escapeHtml(m)}</div>
      <div class="btn-row" style="margin-top:4px;">
        <button type="button" class="chip-btn" data-act="add">+ Formule</button>
        <button type="button" class="chip-btn" data-act="infl">Ohýbat</button>
      </div>
    `;
    card.querySelector('[data-act="add"]').onclick = () => appendFormula(w);
    card.querySelector('[data-act="infl"]').onclick = () => {
      _selectedWord = entry;
      renderInflector();
    };
    grid.appendChild(card);
  });
}
