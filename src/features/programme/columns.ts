/**
 * Two columns from 1024 px, shared by the page and its loading skeleton. NOT in a "use client" module: a server
 * component would receive a client reference instead of the string (REV-1).
 */
export const PROGRAMME_COLUMNS =
  "lg:grid lg:grid-cols-[minmax(0,1fr)_384px] lg:items-start lg:gap-6 xl:grid-cols-[minmax(0,1fr)_420px]";
