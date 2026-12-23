// Puts MediaPipe's runtime next to the app, so it always matches the installed version.
import { copyFile, mkdir } from "node:fs/promises";

const from = "node_modules/@mediapipe/tasks-vision/wasm", to = "public/vendor/mediapipe";
await mkdir(to, { recursive: true });
await Promise.all(["vision_wasm_internal.js", "vision_wasm_internal.wasm"].map((f) => copyFile(`${from}/${f}`, `${to}/${f}`)));
