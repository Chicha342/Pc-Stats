// Copies the release exe to portable/ under a friendly name. Run via `npm run portable`.
import { copyFileSync, mkdirSync, readFileSync, statSync } from "node:fs";

const { version } = JSON.parse(readFileSync("package.json", "utf8"));
const out = `portable/PC Stats ${version}.exe`;
mkdirSync("portable", { recursive: true });
copyFileSync("src-tauri/target/release/pc-stats.exe", out);
console.log(`Portable exe: ${out} (${(statSync(out).size / 1048576).toFixed(1)} MB)`);
