import { MONTHS, CATEGORIES } from "../core/data.js";

export function getMonthGlyphInner(idx, theme = "forest") {
  const org = theme === "organic";
  const col = org ? "#f2dfd9" : "#e6e2d3";
  const accent = org ? "#df9c76" : "#d4a656";
  const water = org ? "#8ca5b5" : "#5e97a8";
  const fog = org ? "#d9a6ad" : "#98a396";
  const kyr = org ? "#fff0e6" : "#d4a656";

  switch (idx) {
    case 0: return `<g stroke="${col}" fill="none" stroke-width="1.35">
      <line x1="0" y1="2" x2="0" y2="-6"/><path d="M0,-3 L-4,-6 M0,-3 L4,-6"/><path d="M0,2 C-4,5 -5,8 -7,9 M0,2 C4,5 5,8 7,9 M0,2 L0,10"/>
    </g>`;
    case 1: return `<g stroke="${col}" fill="none" stroke-width="1.35">
      <polygon points="-5,2 -3,-4 3,-4 5,2"/><path d="M-7,5 C-3,1 3,1 7,5 M-5,8 L5,8"/>
    </g>`;
    case 2: return `<g stroke="${col}" fill="none" stroke-width="1.35">
      <line x1="-6" y1="6" x2="6" y2="6"/><path d="M0,6 L0,-2 C0,-6 4,-7 5,-4 C3,-3 1,-2 0,-2"/>
    </g>`;
    case 3: return `<g stroke="${col}" fill="none" stroke-width="1.35">
      <line x1="-4" y1="-6" x2="-4" y2="7"/><line x1="4" y1="-6" x2="4" y2="7"/><line x1="-6" y1="-5" x2="6" y2="5" stroke="${accent}"/>
    </g>`;
    case 4: return `<g stroke="${col}" fill="none" stroke-width="1.35">
      <line x1="0" y1="7" x2="0" y2="-1"/><circle cx="0" cy="-4" r="3.5"/><circle cx="-4" cy="-2" r="2"/><circle cx="4" cy="-2" r="2"/>
    </g>`;
    case 5: return `<g stroke="${col}" fill="none" stroke-width="1.35">
      <circle cx="0" cy="-4" r="3" fill="${accent}" stroke="none"/><path d="M-7,6 Q-3,1 0,5 Q3,1 7,6"/>
    </g>`;
    case 6: return `<g stroke="${accent}" fill="none" stroke-width="1.35">
      <line x1="0" y1="8" x2="0" y2="-4"/><path d="M-5,-7 C-4,-3 -2,-2 0,-2 C2,-2 4,-3 5,-7 M-3,-5 L-5,-3 M3,-5 L5,-3"/>
    </g>`;
    case 7: return `<g stroke="${col}" fill="none" stroke-width="1.35">
      <circle cx="-3" cy="-2" r="2.3"/><circle cx="3" cy="2" r="2.3"/><circle cx="2" cy="-4" r="1.4" fill="${col}"/>
    </g>`;
    case 8: return `<g stroke="${col}" fill="none" stroke-width="1.35">
      <path d="M-4,4 C-4,-2 0,-6 5,-5 C5,0 1,4 -4,4 Z"/><line x1="-5" y1="5" x2="2" y2="-2"/>
    </g>`;
    case 9: return `<g stroke="${water}" fill="none" stroke-width="1.35">
      <line x1="-4" y1="-5" x2="-6" y2="1"/><line x1="0" y1="-6" x2="-2" y2="2"/><line x1="4" y1="-5" x2="2" y2="1"/><path d="M-6,6 L6,6" stroke="${col}"/>
    </g>`;
    case 10: return `<g stroke="${col}" fill="none" stroke-width="1.35">
      <path d="M-3,-2 C2,-5 5,-2 2,3 C-1,5 -4,2 -3,-2 Z"/><path d="M-3,-5 C-1,-3 0,-4 1,-6" stroke-dasharray="1.5,1.5"/>
    </g>`;
    case 11: return `<g stroke="${col}" fill="none" stroke-width="1.35">
      <line x1="-5" y1="-6" x2="-5" y2="6"/><line x1="5" y1="-6" x2="5" y2="6"/><path d="M-7,0 Q0,-3 7,0 M-7,3 Q0,6 7,3" stroke="${fog}"/>
    </g>`;
    case 12: return `<g stroke="${kyr}" fill="none" stroke-width="1.45">
      <path d="M0,0 C2,0 2,2.5 0,2.5 C-3,2.5 -3,-2.5 0,-2.5 C4.5,-2.5 4.5,5 0,5 C-5.5,5 -5.5,-5 0,-5"/>
    </g>`;
    default: return "";
  }
}

export function getMonthGlyph(idx, cx, cy, theme = "forest", clickable = true) {
  const org = theme === "organic";
  const fill = org ? "rgba(26,10,16,0.68)" : "rgba(11,16,13,0.62)";
  const stroke = org ? "rgba(223,156,118,0.34)" : "rgba(42,58,46,0.68)";
  const r = org ? 13.5 : 13;
  const attrs = clickable ? `data-jump-month="${idx}" style="cursor:pointer;"` : "";
  return `<g transform="translate(${cx},${cy})" ${attrs}>
    <circle r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="0.9"/>
    <title>${idx + 1}. ${MONTHS[idx].rila}: ${MONTHS[idx].symbolDesc}</title>
    ${getMonthGlyphInner(idx, theme)}
  </g>`;
}

export function getCategorySVG(cat, obj = null, size = 28, theme = "forest") {
  const org = theme === "organic";
  const cfg = CATEGORIES[cat] || CATEGORIES.focus;
  const col = org ? cfg.organicColor : cfg.color;
  const bg = org ? "#150b0f" : "#121a15";
  let inner = "";

  switch (cat) {
    case "focus": {
      const hasDot = !obj || (obj.mFactor || 5) >= 7;
      inner = `<polygon points="16,4 28,16 16,28 4,16" fill="${bg}" stroke="${col}" stroke-width="2.2"/>` +
              (hasDot ? `<circle cx="16" cy="16" r="3" fill="${col}"/>` : "");
      break;
    }
    case "transform":
      inner = `<circle cx="16" cy="16" r="11" fill="${bg}" stroke="${col}" stroke-width="2"/>
               <path d="M 16 16 L 16 26 M 16 16 L 9 9 M 16 16 L 23 9" fill="none" stroke="${col}" stroke-width="2" stroke-linecap="round"/>`;
      break;
    case "ruptura": {
      const grade = obj ? obj.rupturaGrade : "";
      let detail = `<line x1="16" y1="6" x2="16" y2="26" stroke="${col}" stroke-width="1.4"/>`;
      if (grade === "II") detail = `<line x1="9" y1="16" x2="23" y2="16" stroke="${col}" stroke-width="1.7"/>`;
      else if (grade === "III") detail = `<line x1="10" y1="13" x2="22" y2="13" stroke="${col}" stroke-width="1.6"/><line x1="10" y1="19" x2="22" y2="19" stroke="${col}" stroke-width="1.6"/>`;
      else if (grade === "IV") detail = `<path d="M 16 8 C 19 12, 13 20, 16 24" fill="none" stroke="${col}" stroke-width="1.8"/>`;
      inner = `<path d="M 16 4 C 24 10, 24 22, 16 28 C 8 22, 8 10, 16 4 Z" fill="${bg}" stroke="${col}" stroke-width="2"/>${detail}`;
      break;
    }
    case "shadow":
      inner = `<circle cx="16" cy="16" r="11" fill="${bg}" stroke="${col}" stroke-width="2"/>
               <line x1="8" y1="8" x2="24" y2="24" stroke="${col}" stroke-width="2"/>
               <line x1="24" y1="8" x2="8" y2="24" stroke="${col}" stroke-width="2"/>`;
      break;
    case "nature":
      inner = `<circle cx="16" cy="16" r="11" fill="${bg}" stroke="${col}" stroke-width="1.8"/>
               <path d="M 16 23 L 16 9 M 16 14 L 11 10 M 16 14 L 21 10 M 16 20 L 12 24 M 16 20 L 20 24" fill="none" stroke="${col}" stroke-width="1.8" stroke-linecap="round"/>`;
      break;
    case "signum":
      inner = `<circle cx="16" cy="18" r="7.5" fill="${bg}" stroke="${col}" stroke-width="1.9"/>
               <path d="M 12 12 C 9 9, 8 6, 9 4 M 20 12 C 23 9, 24 6, 23 4 M 16 15 L 16 22 M 13.5 19.5 L 16 22 L 18.5 19.5" fill="none" stroke="${col}" stroke-width="1.6" stroke-linecap="round"/>`;
      break;
    case "note":
    default:
      inner = `<rect x="7" y="5" width="18" height="22" rx="3" fill="${bg}" stroke="${col}" stroke-width="1.9"/>
               <line x1="11" y1="11" x2="21" y2="11" stroke="${col}" stroke-width="1.5"/>
               <line x1="11" y1="16" x2="21" y2="16" stroke="${col}" stroke-width="1.5"/>
               <line x1="11" y1="21" x2="17" y2="21" stroke="${col}" stroke-width="1.5"/>`;
      break;
  }

  return `<svg width="${size}" height="${size}" viewBox="0 0 32 32" style="display:block; filter:drop-shadow(0 2px 4px rgba(0,0,0,0.65));">${inner}</svg>`;
}
