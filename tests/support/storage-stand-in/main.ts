// The stand-in as its own process (Playwright): `npx tsx tests/support/storage-stand-in/main.ts`.
// Control: GET /__health, GET /__state, POST /__reset, POST /__settings, POST /__fail (JSON).
import { startStandIn } from "./server";

const standIn = await startStandIn({ port: Number(process.env.STORAGE_STAND_IN_PORT ?? 3390) });
console.log(`storage stand-in on ${standIn.origin}`);
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => void standIn.close().then(() => process.exit(0)));
}
