import "server-only";

/** The same code that is on the screen (plan "Codes"): nothing of the request, the keys or the service's text. */
export function logCode(code: string): void {
  console.warn(`foto: ${code}`);
}
