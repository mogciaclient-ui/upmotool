import { unzipSync } from "fflate";
import { SaxesParser } from "saxes";
const WORD = new Set([
  "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
  "http://purl.oclc.org/ooxml/wordprocessingml/main",
]);
function xmlText(data) {
  const utf16 =
    data[0] === 255 && data[1] === 254
      ? "utf-16le"
      : data[0] === 254 && data[1] === 255
        ? "utf-16be"
        : "utf-8";
  return new TextDecoder(utf16, { fatal: true }).decode(data);
}
function parser() {
  const xml = new SaxesParser({ xmlns: true });
  xml.on("doctype", () => {
    throw Error("invalid");
  });
  xml.on("error", () => {
    throw Error("invalid");
  });
  return xml;
}
export function extractDocx(data) {
  if (
    data.length < 4 ||
    data[0] !== 80 ||
    data[1] !== 75 ||
    data[2] !== 3 ||
    data[3] !== 4
  )
    throw Error("invalid");
  let count = 0,
    expanded = 0;
  const seen = new Set();
  const entries = unzipSync(data, {
    filter(file) {
      count++;
      expanded += file.originalSize;
      if (
        count > 1000 ||
        !Number.isSafeInteger(expanded) ||
        expanded > 32 * 1024 * 1024 ||
        file.originalSize > 16 * 1024 * 1024
      )
        throw Error("size");
      if (
        seen.has(file.name) ||
        file.name.includes("..") ||
        /vbaProject\.bin$/i.test(file.name)
      )
        throw Error("invalid");
      seen.add(file.name);
      if (
        file.name === "word/document.xml" &&
        file.originalSize > 4 * 1024 * 1024
      )
        throw Error("size");
      if (file.name === "[Content_Types].xml" && file.originalSize > 128 * 1024)
        throw Error("size");
      return (
        file.name === "word/document.xml" || file.name === "[Content_Types].xml"
      );
    },
  });
  if (!entries["word/document.xml"] || !entries["[Content_Types].xml"])
    throw Error("invalid");
  let correctType = false;
  const types = parser();
  types.on("opentag", (tag) => {
    if (
      tag.local === "Override" &&
      tag.uri === "http://schemas.openxmlformats.org/package/2006/content-types"
    ) {
      const attrs = Object.values(tag.attributes);
      const attr = (name) => attrs.find((a) => a.local === name)?.value;
      if (
        attr("PartName") === "/word/document.xml" &&
        attr("ContentType") ===
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"
      )
        correctType = true;
    }
  });
  types.write(xmlText(entries["[Content_Types].xml"])).close();
  if (!correctType) throw Error("invalid");
  let output = "",
    depth = 0,
    textDepth = 0,
    deleted = 0,
    document = false,
    body = 0;
  const append = (text) => {
    output += text;
    if (output.length > 120000) throw Error("text");
  };
  const xml = parser();
  xml.on("opentag", (tag) => {
    if (++depth > 128) throw Error("invalid");
    if (depth === 1) {
      document = tag.local === "document" && WORD.has(tag.uri);
      if (!document) throw Error("invalid");
    }
    if (!WORD.has(tag.uri)) return;
    if (tag.local === "body") body++;
    if (tag.local === "del") deleted++;
    if (body && !deleted && tag.local === "t") textDepth++;
    if (body && !deleted && ["br", "cr"].includes(tag.local)) append("\n");
    if (body && !deleted && tag.local === "tab") append("\t");
  });
  xml.on("text", (text) => {
    if (body && textDepth && !deleted) append(text);
  });
  xml.on("cdata", (text) => {
    if (body && textDepth && !deleted) append(text);
  });
  xml.on("closetag", (tag) => {
    if (WORD.has(tag.uri)) {
      if (body && !deleted && tag.local === "t") textDepth--;
      if (body && !deleted && ["p", "tr"].includes(tag.local)) append("\n");
      if (body && !deleted && tag.local === "tc") append("\t");
      if (tag.local === "del") deleted--;
      if (tag.local === "body") body--;
    }
    depth--;
  });
  xml.write(xmlText(entries["word/document.xml"])).close();
  const text = output
    .replace(/\t+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!document || !text) throw Error("empty");
  return [{ page: 1, text }];
}
