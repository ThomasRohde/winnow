export type ClockHourCycle = "h12" | "h23";

export interface ClockEnvironment {
  locales?: readonly string[] | string;
  timeZone?: string;
}

export interface FormattedClock {
  time: string;
  date: string;
  zone: string;
  timeZone: string;
  offset: string;
  hourCycle: ClockHourCycle;
  uses24HourClock: boolean;
  ariaLabel: string;
  title: string;
}

const TWENTY_FOUR_HOUR_TIME_ZONE_PREFIXES = ["Europe/", "Africa/"];
const TWENTY_FOUR_HOUR_TIME_ZONES = new Set([
  "Asia/Bangkok",
  "Asia/Brunei",
  "Asia/Dubai",
  "Asia/Ho_Chi_Minh",
  "Asia/Hong_Kong",
  "Asia/Jakarta",
  "Asia/Kuala_Lumpur",
  "Asia/Macau",
  "Asia/Seoul",
  "Asia/Shanghai",
  "Asia/Singapore",
  "Asia/Taipei",
  "Asia/Tokyo",
  "Etc/GMT",
  "Etc/UTC",
  "UTC"
]);

const TWELVE_HOUR_TIME_ZONE_PREFIXES = ["Australia/"];
const TWELVE_HOUR_TIME_ZONES = new Set([
  "America/Anchorage",
  "America/Chicago",
  "America/Denver",
  "America/Detroit",
  "America/Halifax",
  "America/Honolulu",
  "America/Los_Angeles",
  "America/New_York",
  "America/Phoenix",
  "America/St_Johns",
  "America/Toronto",
  "America/Vancouver",
  "America/Winnipeg",
  "Pacific/Auckland",
  "Pacific/Chatham"
]);

export function formatClock(date: Date, environment: ClockEnvironment = {}): FormattedClock {
  const locales = normalizeLocales(environment.locales);
  const localeArgument = locales.length > 0 ? locales : undefined;
  const timeZone = environment.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const hourCycle = resolveClockHourCycle({ locales, timeZone });
  const uses24HourClock = hourCycle === "h23";
  const time = new Intl.DateTimeFormat(localeArgument, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle,
    timeZone
  }).format(date);
  const dateLabel = new Intl.DateTimeFormat(localeArgument, {
    weekday: "short",
    day: "2-digit",
    month: "short",
    timeZone
  }).format(date);
  const zone = formatTimeZoneName(date, localeArgument, timeZone);
  const offset = formatUtcOffset(date, timeZone);
  const clockMode = uses24HourClock ? "24-hour clock" : "12-hour clock";
  const fullDate = new Intl.DateTimeFormat(localeArgument, {
    dateStyle: "full",
    timeStyle: "medium",
    hourCycle,
    timeZone
  }).format(date);

  return {
    time,
    date: dateLabel,
    zone,
    timeZone,
    offset,
    hourCycle,
    uses24HourClock,
    ariaLabel: `Local time ${time}, ${dateLabel}, ${zone} ${offset}, ${timeZone}, ${clockMode}`,
    title: `${fullDate} | ${timeZone} | ${offset} | ${clockMode}`
  };
}

export function resolveClockHourCycle(environment: ClockEnvironment = {}): ClockHourCycle {
  const locales = normalizeLocales(environment.locales);
  const timeZone = environment.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  if (isTwentyFourHourTimeZone(timeZone)) return "h23";
  if (isTwelveHourTimeZone(timeZone)) return "h12";

  const localeArgument = locales.length > 0 ? locales : undefined;
  const resolvedHourCycle = new Intl.DateTimeFormat(localeArgument, { hour: "numeric" }).resolvedOptions().hourCycle;
  return resolvedHourCycle === "h11" || resolvedHourCycle === "h12" ? "h12" : "h23";
}

function normalizeLocales(locales: ClockEnvironment["locales"]): string[] {
  if (!locales) return [];
  if (typeof locales === "string") return [locales];
  return locales.filter(Boolean);
}

function isTwentyFourHourTimeZone(timeZone: string): boolean {
  return TWENTY_FOUR_HOUR_TIME_ZONES.has(timeZone) || TWENTY_FOUR_HOUR_TIME_ZONE_PREFIXES.some((prefix) => timeZone.startsWith(prefix));
}

function isTwelveHourTimeZone(timeZone: string): boolean {
  return TWELVE_HOUR_TIME_ZONES.has(timeZone) || TWELVE_HOUR_TIME_ZONE_PREFIXES.some((prefix) => timeZone.startsWith(prefix));
}

function formatTimeZoneName(date: Date, locales: string[] | undefined, timeZone: string): string {
  const timeZonePart = new Intl.DateTimeFormat(locales, {
    hour: "numeric",
    minute: "numeric",
    timeZone,
    timeZoneName: "short"
  })
    .formatToParts(date)
    .find((part) => part.type === "timeZoneName")?.value;
  return timeZonePart || timeZone;
}

function formatUtcOffset(date: Date, timeZone: string): string {
  const offsetPart = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    timeZone,
    timeZoneName: "longOffset"
  })
    .formatToParts(date)
    .find((part) => part.type === "timeZoneName")?.value;
  if (!offsetPart || offsetPart === "GMT") return "UTC+00:00";
  return offsetPart.replace("GMT", "UTC");
}
