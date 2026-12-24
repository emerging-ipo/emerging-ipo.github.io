const STRICT_CURRENT_DAY_SCHEDULES = new Set([
  "40 9 * * 1-5"
]);

const TAIPEI_MARKET_OPEN_HOUR = 9;
const MIN_MARKET_ROWS = 300;
const WEEKLY_CHANGE_TOLERANCE = 0.000001;

export function verifyStaticData({ market, tracker, today, taipeiHour, schedule = "" }) {
  if (!Array.isArray(market?.rows) || market.rows.length < MIN_MARKET_ROWS) {
    throw new Error(`市場資料不完整：${market?.rows?.length || 0} 筆`);
  }
  if (!Array.isArray(tracker?.radar) || tracker.radar.length < 1) {
    throw new Error("IPO／進度資料不完整");
  }
  if (!String(market.generatedAt || "").startsWith(today) || !String(tracker.generatedAt || "").startsWith(today)) {
    throw new Error(`產生日期不是今日 ${today}`);
  }
  if (STRICT_CURRENT_DAY_SCHEDULES.has(schedule)) {
    const expectedQuoteDate = expectedFormalQuoteDate(today, taipeiHour);
    if (market.quoteDate !== expectedQuoteDate) {
      throw new Error(`盤後行情日期仍為 ${market.quoteDate || "空白"}，預期 ${expectedQuoteDate}`);
    }
  }

  for (const row of market.rows) {
    const latest = numberValue(row?.latest);
    const lastWeekClose = numberValue(row?.lastWeekClose);
    const weeklyChange = numberValue(row?.change);

    if (
      latest === null ||
      lastWeekClose === null ||
      lastWeekClose === 0 ||
      weeklyChange === null
    ) {
      continue;
    }

    const expectedWeeklyChange = round(latest / lastWeekClose - 1, 6);
    if (Math.abs(weeklyChange - expectedWeeklyChange) > WEEKLY_CHANGE_TOLERANCE) {
      throw new Error(`週漲跌幅計算不一致：${row?.code || "未知代號"}`);
    }
  }

  return { marketRows: market.rows.length, trackerRows: tracker.radar.length, quoteDate: market.quoteDate };
}

function expectedFormalQuoteDate(today, taipeiHour) {
  if (!Number.isInteger(taipeiHour) || taipeiHour < 0 || taipeiHour > 23) return today;

  // Work with the Taipei calendar date supplied by the CLI, not the runner timezone.
  const date = new Date(`${today}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return today;
  const isWeekday = day => day >= 1 && day <= 5;

  if (isWeekday(date.getUTCDay()) && taipeiHour >= TAIPEI_MARKET_OPEN_HOUR) return today;

  // A scheduled close build that arrives overnight cannot expect today's close yet.
  // Allow exactly the previous weekday; never guess exchange holidays or accept older data.
  do {
    date.setUTCDate(date.getUTCDate() - 1);
  } while (!isWeekday(date.getUTCDay()));

  return date.toISOString().slice(0, 10);
}

function numberValue(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function round(value, digits) {
  const factor = 10 ** digits;
  return Math.round((Number(value) + Number.EPSILON) * factor) / factor;
}
