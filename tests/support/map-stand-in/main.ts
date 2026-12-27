// The stand-in as its own process (Playwright): `npx tsx tests/support/map-stand-in/main.ts`.
import { startMapStandIn } from "./server";

const standIn = await startMapStandIn({ port: Number(process.env.MAP_STAND_IN_PORT ?? 3391) });
console.log(`map stand-in on ${standIn.origin}`);
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => void standIn.close().then(() => process.exit(0)));
}
