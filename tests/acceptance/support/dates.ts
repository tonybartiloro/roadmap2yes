import { todayInRome } from "@/lib/dates/plain-date";

/** Today's Europe/Rome calendar day (the app and the jobs reason in Rome days, not UTC ones). */
export const romeToday = (): string => todayInRome(new Date());

/** The Europe/Rome calendar day `offset` days from today. */
export const romeDay = (offset: number): string => {
  const d = new Date(`${romeToday()}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};
