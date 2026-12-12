import { parentPort, workerData } from "node:worker_threads";
import { PDFParse } from "pdf-parse";
let parser;
try {
  parser = new PDFParse({
    data: workerData.data,
    isEvalSupported: false,
    useSystemFonts: false,
    disableFontFace: true,
  });
  const info = await parser.getInfo();
  if (info.total > 100) throw Error("pages");
  const result = await parser.getText({ pageJoiner: "" });
  const pages = result.pages.map((p) => ({
    page: p.num,
    text: p.text.replaceAll("\u0000", "").trim(),
  }));
  if (pages.reduce((n, p) => n + p.text.length, 0) > 120000)
    throw Error("text");
  if (!pages.some((p) => p.text.trim())) throw Error("empty");
  parentPort.postMessage({ pages });
} catch (e) {
  parentPort.postMessage({
    error: ["pages", "text", "empty"].includes(e.message)
      ? e.message
      : "invalid",
  });
} finally {
  await parser?.destroy();
}
