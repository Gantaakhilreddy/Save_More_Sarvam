import { copyFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const dest = process.env.LIFEOS_NITRO_PRESET === "node-server"
  ? ".output/server/_libs"
  : ".vercel/output/functions/__server.func/_libs";
if (!existsSync(dest)) {
  console.log("[pglite] no server bundle yet, skip");
  process.exit(0);
}
const src = "node_modules/@electric-sql/pglite/dist";
for (const file of ["pglite.data", "pglite.wasm", "initdb.wasm"]) {
  copyFileSync(join(src, file), join(dest, file));
}
console.log("[pglite] copied data and wasm next to the server bundle");
