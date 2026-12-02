// Copies the ZXing WebAssembly reader out of node_modules so the barcode scanner loads it from this
// origin (no CDN). Run after upgrading barcode-detector / zxing-wasm: node scripts/vendor-zxing.mjs
import { copyFileSync, mkdirSync } from "node:fs";
mkdirSync("public/vendor/zxing", { recursive: true });
copyFileSync("node_modules/zxing-wasm/dist/reader/zxing_reader.wasm", "public/vendor/zxing/zxing_reader.wasm");
console.log("vendored public/vendor/zxing/zxing_reader.wasm");
