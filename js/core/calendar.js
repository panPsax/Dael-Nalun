import { EPOCH_YEAR, MONTHS } from "./data.js";

export const RILA_NUMS = {
  1: "un", 2: "do", 3: "tri", 4: "kar", 5: "go",
  6: "ses", 7: "sep", 8: "ok", 9: "nev", 10: "des", 20: "dodes"
};

export function numToRila(n) {
  if (RILA_NUMS[n]) return RILA_NUMS[n];
  if (n > 10 && n < 20) return `des en ${RILA_NUMS[n - 10]}`;
  if (n > 20 && n < 30) return `dodes en ${RILA_NUMS[n - 20]}`;
  if (n === 30) return "tri-des";
  if (n === 31) return "tri-des en un";
  return String(n);
}

export function isLeapYear(y) {
  return (y % 4 === 0 && y % 100 !== 0) || (y % 400 === 0);
}

// Přestupný den připadá na Ravienvar (31 dní v přestupném roce), Kyriavar má vždy 5 dní.
export function getMonthLengths(arbStartYear) {
  return [30, 30, isLeapYear(arbStartYear + 1) ? 31 : 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 5];
}

export function gregorianDateToArbion(y, m, d) {
  const utc = Date.UTC(y, m, d);
  const dec21ThisYear = Date.UTC(y, 11, 21);
  const arbStartYear = utc >= dec21ThisYear ? y : y - 1;
  const startUTC = Date.UTC(arbStartYear, 11, 21);
  let rem = Math.round((utc - startUTC) / 86400000);
  const lengths = getMonthLengths(arbStartYear);

  let monthIdx = 0;
  while (monthIdx < 12 && rem >= lengths[monthIdx]) {
    rem -= lengths[monthIdx];
    monthIdx++;
  }
  const monthObj = MONTHS[monthIdx];
  return {
    arbStartYear,
    monthIdx,
    monthObj,
    dayNum: rem + 1,
    monthLength: lengths[monthIdx],
    dayOfArbYear: Math.round((utc - startUTC) / 86400000) + 1,
    totalYearDays: lengths.reduce((a, b) => a + b, 0)
  };
}

export function arbionToGregorianUTC(arbStartYear, monthIdx, dayNum) {
  const lengths = getMonthLengths(arbStartYear);
  const clampedDay = Math.max(1, Math.min(dayNum, lengths[monthIdx]));
  let offset = 0;
  for (let i = 0; i < monthIdx; i++) offset += lengths[i];
  return new Date(Date.UTC(arbStartYear, 11, 21 + offset + clampedDay - 1));
}

export function getLongCycles(arbStartYear) {
  const elapsed = arbStartYear - EPOCH_YEAR;
  const year7 = ((elapsed % 7) + 7) % 7 + 1;
  const year13 = ((elapsed % 13) + 13) % 13 + 1;
  const year91 = ((elapsed % 91) + 91) % 91 + 1;
  const greatEpochNum = Math.floor(elapsed / 91) + 1;
  const rila7 = year7 === 1 ? "Aeldir-Jad" : (year7 === 7 ? "Aeldir-Sim" : `Larnach-${numToRila(year7)}`);
  return { elapsed, year7, year13, year91, greatEpochNum, rila7 };
}
