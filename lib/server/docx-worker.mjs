import { parentPort, workerData } from "node:worker_threads";
import { extractDocx } from "./docx-text.mjs";
try {
  parentPort.postMessage({ pages: extractDocx(workerData.data) });
} catch (error) {
  parentPort.postMessage({
    error: ["size", "text", "empty"].includes(error.message)
      ? error.message
      : "invalid",
  });
}
