// No follow-up message at night.

import { HOUR, MINUTE } from "../constants.ts";

/** If `now` is in the quiet hours of the shop's timezone, when they end; otherwise null. */
export function quietHoursEnd(now: number, timezone: string, from: number, until: number): number | null {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const hour = part("hour");
  const isQuiet = from <= until ? hour >= from && hour < until : hour >= from || hour < until;
  if (!isQuiet) return null;
  const hoursLeft = (until - hour + 24) % 24;
  return now + hoursLeft * HOUR - part("minute") * MINUTE;
}
