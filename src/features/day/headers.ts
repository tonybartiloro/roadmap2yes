/** Headers of `/giorno` that the service worker (`public/sw.js`, which repeats these names) reads. */
export const DAY_COPY_HEADER = "X-R2Y-Giorno";
/** `YYYY-MM-DD` of a chosen wedding date: the copy is wiped 3 days later. */
export const DAY_DATE_HEADER = "X-R2Y-Day";
/** `from-until` in epoch milliseconds: the hours of the day, when the Home does not wait long. */
export const DAY_HOURS_HEADER = "X-R2Y-The-Day";
