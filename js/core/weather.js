import { CZECH_CITIES } from "./data.js";

const DEG = Math.PI / 180;

export function normStr(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export async function fetchCurrentWeather(lat, lon) {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,is_day&timezone=auto`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  return {
    current: json.current || null,
    timezone: json.timezone || null
  };
}

export async function searchLocations(query) {
  const qRaw = String(query || "").trim();
  if (qRaw.length < 2) return [];
  const qNorm = normStr(qRaw);

  const localHits = CZECH_CITIES
    .filter(c => normStr(c.name).includes(qNorm))
    .map(c => ({
      name: c.name,
      lat: c.lat,
      lon: c.lon,
      tz: c.tz,
      defaultM: c.defaultM,
      meta: "Česko"
    }));

  let remoteHits = [];
  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(qRaw)}&count=6&language=cs&format=json`;
    const res = await fetch(url);
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.results)) {
        remoteHits = data.results.map(r => ({
          name: r.name,
          lat: r.latitude,
          lon: r.longitude,
          tz: r.timezone || null,
          defaultM: null,
          meta: [r.admin2, r.admin1, r.country_code].filter(Boolean).join(" · ")
        }));
      }
    }
  } catch {
    // online hledání selhalo, vrátíme alespoň lokální shody
  }

  const combined = [...localHits];
  for (const r of remoteHits) {
    const dup = combined.some(c =>
      normStr(c.name) === normStr(r.name) && Math.abs(c.lat - r.lat) < 0.02 && Math.abs(c.lon - r.lon) < 0.02
    );
    if (!dup) combined.push(r);
  }
  return combined.slice(0, 7);
}

export async function reverseGeocode(lat, lon) {
  try {
    const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=cs`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const geo = await res.json();
    return geo.city || geo.locality || geo.principalSubdivision || null;
  } catch {
    return null;
  }
}

export function computeVectorAndFlora(arbState, terrain, weather, isLiveTime) {
  const useWeather = Boolean(weather) && isLiveTime;
  const isDay = useWeather
    ? weather.is_day === 1
    : (arbState.dt >= arbState.sunToday.sunrise && arbState.dt < arbState.sunToday.sunset);
  const rain = useWeather ? weather.precipitation > 0.1 : false;
  const estTemp = Math.round(10 + 11 * Math.sin((arbState.sunLon - 20) * DEG));
  const temp = useWeather ? weather.temperature_2m : estTemp;

  let angle = 0, title = "", desc = "";
  if (terrain === "wetland") {
    angle = isDay ? 105 : 155;
    title = isDay ? "Plošná Mokřadní Síla (horizontálně-klesavý vektor)" : "Hluboké prosakování do rašeliniště";
    desc = "V otevřené nivě a rybnících se Síla rozlévá do plochy; vodiči jsou ostřice, rákosí a vodní hladina (Ruptura Humida).";
  } else if (!isDay) {
    angle = 180;
    title = "Noční sestupný vektor (stahování do kořenů)";
    desc = "Stromy přestávají uvolňovat kyslík, vzduch chladne. Lesní Síla klesá kůrou do kořenového systému a půdy.";
  } else if (rain) {
    angle = 35;
    title = "Tlumený vzestupný vektor (vliv deště)";
    desc = "Voda je mimořádný vodič – déšť stahuje část energie z korun zpět k půdě, kde ji kořeny znovu absorbují.";
  } else if (arbState.isAscent && temp >= 14) {
    angle = 0;
    title = "Silný vzestupný vektor (aktivní fotosyntéza)";
    desc = "Ohřátý vzduch a míza proudí od kořenů do korun. Vhodné pro práci s lípou, břízou a jasanem.";
  } else {
    angle = terrain === "ridge" ? 15 : (arbState.isAscent ? 25 : 140);
    title = arbState.isAscent ? "Mírný vzestupný vektor" : "Klidný podzimně-zimní vektor k zemi";
    desc = "Stabilní proudění lesního podrostu; pro kontakt se zemním proudem jsou ideální staré duby a buky.";
  }

  const trees = [];
  const herbs = [];
  if (terrain === "wetland") {
    trees.push({ n: "Vrba bílá", d: "hydromorfní vodič; u klidných tůní pro meditaci, v proudu pro práci s emocemi" });
    trees.push({ n: "Olše & Bříza", d: "rychlý kanál na rozhraní vody a půdy, snadná očista" });
    trees.push({ n: "Dub letní", d: "na suchých okrajích mokřadu jako stabilní kotva" });
    herbs.push({ n: "Heřmánek pravý", d: "zklidňuje roztěkanost a šum v proměnlivém mokřadním poli" });
    herbs.push({ n: "Třezalka tečkovaná", d: "chrání mysl před apatií a Falešnými Průvodci v mlze" });
    herbs.push({ n: "Bez černý (signální)", d: "indikuje lokální informační šum a oslabenou bariéru" });
  } else if (terrain === "ridge") {
    trees.push({ n: "Borovice lesní", d: "dynamická, pryskyřičná vzestupná Síla (pro zkušenější)" });
    trees.push({ n: "Dub zimní", d: "hluboké, odolné spojení na skalnatém podloží" });
    trees.push({ n: "Modřín opadavý", d: "přechod mezi cykly obnovy a suššími polohami" });
    herbs.push({ n: "Růže šípková", d: "ochranná hranice hřebene (Larnach v trnech, Nimae v květu)" });
    herbs.push({ n: "Jalovec obecný", d: "očišťuje prostor kouřem od starých myšlenkových nánosů" });
    herbs.push({ n: "Pelyněk pravý", d: "udržuje bdělost a vlastní integritu při dlouhém výstupu" });
  } else if (!isDay) {
    trees.push({ n: "Dub letní / zimní", d: "hlavní akumulátor pro noční sestupný proud do kořenů" });
    trees.push({ n: "Jedle bělokorá", d: "stabilní hloubkový zdroj vnímání lesa jako celku" });
    trees.push({ n: "Buk lesní", d: "vyrovnaný střední vodič při nočním klidu" });
    herbs.push({ n: "Pelyněk pravý", d: "brání energetickému vyčerpání v náročném nočním terénu" });
    herbs.push({ n: "Třezalka tečkovaná", d: "stabilizuje náladu a brání projekcím strachu ve tmě" });
    herbs.push({ n: "Tis červený (opatrnost)", d: "izolátor a absorbér – jen pro vědomé zastínění pole" });
  } else if (rain) {
    trees.push({ n: "Vrba bílá", d: "okamžitá reakce na srážkový tok a staženou energii" });
    trees.push({ n: "Buk lesní", d: "silné zemské proudění za deště (Siaravar-Lethet)" });
    trees.push({ n: "Habr obecný", d: "usnadňuje přechod mezi hladinami Pole na rozhraní porostů" });
    herbs.push({ n: "Jalovec obecný", d: "reset prostoru před rituálem ve vlhkém lese" });
    herbs.push({ n: "Heřmánek pravý", d: "stabilizace vnímání při silném, ale neklidném toku" });
  } else if (arbState.isAscent && temp >= 14) {
    trees.push({ n: "Jasan ztepilý", d: "transformace nebeské Síly, přemosťuje zemi a oblohu" });
    trees.push({ n: "Lípa srdčitá / velkolistá", d: "silný akumulátor středního proudu s květy a pylem" });
    trees.push({ n: "Bříza & Osika", d: "nejrychlejší kanály pro krátkodobé prudké kontaktování" });
    herbs.push({ n: "Jmelí z dubu", d: "katalyzátor s přímým přístupem k oběhové Síle hostitele" });
    herbs.push({ n: "Kopřiva dvoudomá", d: "šleh k okamžitému restartu při stagnaci nebo apatii" });
    herbs.push({ n: "Pelyněk pravý", d: "ostří vjem při vysoké intenzitě letního pole" });
  } else {
    trees.push({ n: "Dub letní", d: "stabilní akumulátor pro vyrovnanou práci bez přetížení" });
    trees.push({ n: "Javor klen / mléč", d: "vstřícný a otevřený vodič pro klidné naladění" });
    trees.push({ n: "Lípa srdčitá", d: "pomalé, hluboké a trpělivé proudění" });
    herbs.push({ n: "Třezalka tečkovaná", d: "obrana proti chladné Ruptuře Sicce a Vnitřní Pustině" });
    herbs.push({ n: "Heřmánek pravý", d: "harmonizuje mírné či proměnlivé proudění" });
    herbs.push({ n: "Kopřiva dvoudomá", d: "prolomení netečnosti v energeticky utlumeném porostu" });
  }

  let warn = "";
  if (arbState.arithKana >= 80 || arbState.arb.monthIdx === 11 || arbState.arb.monthIdx === 12) {
    warn = "Vysoká propustnost Pole: u černého bezu je bariéra labilní (riziko Ducēs Falsi). Pro jasnost vjemu mějte po ruce třezalku či jalovec; rulík zlomocný do praxe nepatří.";
  } else if (arbState.moon.phaseKey === "new" && arbState.arb.monthIdx === 4) {
    warn = "Novoluní ve Vienavaru: příhodný čas pro vrytí a aktivaci nového dubového sigilu (Esil Golril).";
  }

  return { angle, title, desc, trees, herbs, warn, isDay, rain, temp, estTemp, useWeather };
}
