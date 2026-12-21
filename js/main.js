import { getStore, saveStore, subscribeStore, runtime, notifyRuntime } from "./core/store.js";
import { fetchCurrentWeather } from "./core/weather.js";
import { showToast } from "./ui/toast.js";
import { mountOrloj, renderOrlojView, refreshPresetOptions } from "./views/orloj.js";
import { mountZapisnik, renderZapisnikView, openNewEntryForPlace } from "./views/zapisnik.js";
import { mountMapa, renderMapaFeatures, onMapaActivate } from "./views/mapa.js";
import { mountEtheiea, onEtheieaActivate, onEtheieaRefresh } from "./views/etheiea.js";
import { mountRila } from "./views/rila.js";

const ROUTE_TITLES = {
  orloj: "Dael-Nalun",
  zapisnik: "Zápisník",
  mapa: "Mapa",
  etheiea: "Etheiea",
  rila: "Ríla"
};

function applyTheme(themeName) {
  const st = getStore();
  st.settings.theme = themeName === "organic" ? "organic" : "forest";
  document.body.classList.toggle("theme-organic", st.settings.theme === "organic");
  const meta = document.getElementById("metaThemeColor");
  if (meta) meta.setAttribute("content", st.settings.theme === "organic" ? "#10080b" : "#0e1410");
}

function updateHeader(arbState) {
  const titleEl = document.getElementById("headerTitle");
  const subEl = document.getElementById("headerSubtitle");
  titleEl.textContent = ROUTE_TITLES[runtime.route] || "Arbion";
  if (arbState) {
    subEl.textContent = `${arbState.monthObj.rila} ${arbState.arb.dayNum} · ${arbState.cycles.rila7} · Velký rok ${arbState.cycles.year91}/91`;
  }
}

function navigate(route) {
  if (!ROUTE_TITLES[route]) route = "orloj";
  runtime.route = route;

  document.querySelectorAll(".view").forEach(v => v.classList.toggle("active", v.id === `view-${route}`));
  document.querySelectorAll("[data-route]").forEach(b => b.classList.toggle("active", b.dataset.route === route));

  document.getElementById("headerTitle").textContent = ROUTE_TITLES[route];
  document.title = `Arbion — ${ROUTE_TITLES[route]}`;

  if (route === "orloj") renderOrlojView();
  if (route === "zapisnik") renderZapisnikView();
  if (route === "mapa") { renderMapaFeatures(); onMapaActivate(); }
  if (route === "etheiea") onEtheieaActivate();

  window.scrollTo({ top: 0, behavior: "instant" });
}

async function refreshWeather(showFeedback = false) {
  const st = getStore();
  const loc = st.settings.location;
  const key = `${loc.lat.toFixed(3)},${loc.lon.toFixed(3)}`;
  try {
    const res = await fetchCurrentWeather(loc.lat, loc.lon);
    runtime.weather = res.current;
    runtime.weatherCoordsKey = key;
    if (res.timezone && st.settings.location.tz !== res.timezone) {
      st.settings.location.tz = res.timezone;
      saveStore("settings");
    }
    if (showFeedback) showToast("Počasí aktualizováno.", "success", 1600);
  } catch {
    runtime.weather = null;
    if (showFeedback) showToast("Počasí se nepodařilo načíst.", "error");
  }
  notifyRuntime("weather");
}

function boot() {
  applyTheme(getStore().settings.theme);

  const ctx = { navigate, refreshWeather, updateHeader };

  mountOrloj(document.getElementById("view-orloj"), ctx);
  mountZapisnik(document.getElementById("view-zapisnik"), ctx);
  mountMapa(document.getElementById("view-mapa"), ctx);
  mountEtheiea(document.getElementById("view-etheiea"), ctx);
  mountRila(document.getElementById("view-rila"), ctx);

  // Navigace (horní lišta + mobilní spodní lišta)
  document.querySelectorAll("[data-route]").forEach(btn => {
    btn.addEventListener("click", () => navigate(btn.dataset.route));
  });

  // Rychlé tlačítko „Nyní“ v hlavičce
  document.getElementById("quickNowBtn").onclick = () => {
    runtime.selectedTimeMs = Date.now();
    notifyRuntime("time");
    showToast("Čas srovnán na Nyní.", "success", 1500);
  };

  // Přepínač tématu (Lesní / Organická)
  document.getElementById("themeToggleBtn").onclick = () => {
    const next = getStore().settings.theme === "organic" ? "forest" : "organic";
    applyTheme(next);
    saveStore("theme");
  };

  // Centrální reaktivita napříč všemi pohledy
  subscribeStore((topic) => {
    if (topic === "open-new-entry") {
      openNewEntryForPlace(null);
      return;
    }
    if (topic === "places" || topic === "all") {
      refreshPresetOptions();
      renderMapaFeatures();
      renderZapisnikView();
    }
    if (topic === "entries" || topic === "lines" || topic === "pheno") {
      renderZapisnikView();
      renderMapaFeatures();
    }
    if (topic === "theme" || topic === "time" || topic === "location" || topic === "settings" || topic === "weather" || topic === "all") {
      renderOrlojView();
      renderZapisnikView();
      renderMapaFeatures();
      onEtheieaRefresh();
    }
  });

  // Počáteční načtení počasí pro uloženou polohu
  refreshWeather(false);

  // Výchozí pohled (nebo podle #hash)
  const initialHash = location.hash.replace("#", "");
  navigate(ROUTE_TITLES[initialHash] ? initialHash : "orloj");
}

boot();
