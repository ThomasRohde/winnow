import { describe, expect, it } from "vitest";
import { formatClock, resolveClockHourCycle } from "./clock";

describe("clock formatting", () => {
  const sample = new Date("2026-06-02T12:05:00.000Z");

  it("uses a 24-hour clock for Copenhagen even with an English browser locale", () => {
    const clock = formatClock(sample, { locales: ["en-US"], timeZone: "Europe/Copenhagen" });

    expect(clock.hourCycle).toBe("h23");
    expect(clock.uses24HourClock).toBe(true);
    expect(clock.time).toBe("14:05");
    expect(clock.timeZone).toBe("Europe/Copenhagen");
    expect(clock.offset).toBe("UTC+02:00");
    expect(clock.ariaLabel).toContain("24-hour clock");
  });

  it("uses a 12-hour clock for a US time zone", () => {
    const clock = formatClock(sample, { locales: ["en-DK"], timeZone: "America/New_York" });

    expect(clock.hourCycle).toBe("h12");
    expect(clock.uses24HourClock).toBe(false);
    expect(clock.time).toMatch(/AM|PM/i);
    expect(clock.ariaLabel).toContain("12-hour clock");
  });

  it("falls back to locale hour-cycle when the time zone does not have an override", () => {
    expect(resolveClockHourCycle({ locales: ["en-US"], timeZone: "Pacific/Tahiti" })).toBe("h12");
    expect(resolveClockHourCycle({ locales: ["da-DK"], timeZone: "Pacific/Tahiti" })).toBe("h23");
  });
});
