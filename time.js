(() => {
  "use strict";

  const MINUTE = 60000;
  const DAY = 1440 * MINUTE;
  const FIRST = Date.UTC(2000, 0, 1);
  const END = Date.UTC(2051, 0, 1);
  const formatters = new Map();

  function formatter(zone) {
    // An omitted timeZone would silently use the device's zone. Recent
    // runtimes also accept numeric offsets, which have no named-zone rules.
    if (formatters.has(zone)) return formatters.get(zone);
    // Avoid ambiguous abbreviations like CST, which ICU may map to Chicago.
    if (typeof zone !== "string" || !/^(?:UTC|GMT|[A-Z][A-Z0-9_+-]*(?:\/[A-Z0-9_+-]+)+)$/i.test(zone)) {
      throw new RangeError("请输入区域时区名（如 Asia/Shanghai）、UTC 或 GMT");
    }
    try {
      const format = new Intl.DateTimeFormat("en-GB", {
        timeZone: zone, calendar: "gregory", numberingSystem: "latn",
        year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", hourCycle: "h23"
      });
      formatters.set(zone, format);
      return format;
    } catch (error) {
      if (error instanceof RangeError) throw new RangeError("当前环境不支持此时区：" + zone);
      throw error;
    }
  }

  function local(zone, epochMs) {
    // Allow neighbouring calendar years for cross-date meetings and probes.
    if (!Number.isSafeInteger(epochMs) || epochMs < FIRST - 2 * DAY || epochMs >= END + 2 * DAY) {
      throw new RangeError("时间戳超出支持范围");
    }
    const parts = {};
    for (const { type, value } of formatter(zone).formatToParts(epochMs)) {
      if (type !== "literal") parts[type] = value;
    }
    const { year, month, day, hour, minute } = parts;
    const wall = Date.UTC(+year, +month - 1, +day, +hour, +minute);
    return {
      date: `${year}-${month}-${day}`,
      time: `${hour}:${minute}`,
      day: new Date(wall).getUTCDay() || 7,
      offset: wall / MINUTE - Math.floor(epochMs / MINUTE)
    };
  }

  function midnight(date) {
    if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      const [year, month, day] = date.split("-").map(Number);
      const stamp = Date.UTC(year, month - 1, day);
      if (stamp >= FIRST && stamp < END && new Date(stamp).toISOString().slice(0, 10) === date) {
        return stamp;
      }
    }
    throw new RangeError("请输入 2000 至 2050 年间有效的日期");
  }

  function resolve(zone, date, time) {
    if (typeof time !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
      throw new RangeError("请使用 24 小时制 HH:mm");
    }
    const [hour, minute] = time.split(":").map(Number);
    const wall = midnight(date) + (hour * 60 + minute) * MINUTE;
    // Modern IANA offsets lie within 14 hours of UTC. Probe both sides
    // of a possible transition and round-trip each offset independently.
    // This makes no assumption about the size or local hour of a change.
    const offsets = new Set([wall - DAY, wall, wall + DAY].map(t => local(zone, t).offset));
    const matches = [];
    for (const offset of offsets) {
      const stamp = wall - offset * MINUTE;
      const check = local(zone, stamp);
      if (check.date === date && check.time === time) matches.push(stamp);
    }
    return matches.sort((a, b) => a - b);
  }

  function addWeeks(date, n) {
    if (!Number.isSafeInteger(n)) throw new RangeError("周数必须是整数");
    const stamp = midnight(date) + n * 7 * DAY;
    if (stamp < FIRST || stamp >= END) throw new RangeError("日期超出 2000 至 2050 年范围");
    return new Date(stamp).toISOString().slice(0, 10);
  }

  globalThis.WeekTime = { local, resolve, addWeeks };
  if (typeof module !== "undefined" && module.exports) module.exports = globalThis.WeekTime;
})();
