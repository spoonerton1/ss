import { promises as fs } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { FileBlob, SpreadsheetFile } from "@oai/artifact-tool";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.join(__dirname, "..");
const inputPath = process.argv[2] || "D:\\Users\\PC\\Downloads\\산삼 길드 길드전 족보.xlsx";
const outputPath = path.join(rootDir, "data", "data.json");

function normalizeText(value) {
  if (value === null || value === undefined) return "";
  return String(value).replace(/\s*\/\s*/g, " / ").replace(/\s+/g, " ").trim();
}

await fs.mkdir(path.dirname(outputPath), { recursive: true });

const workbook = await SpreadsheetFile.importXlsx(await FileBlob.load(inputPath));
const sheet = workbook.worksheets.getItem("시트1");
const rows = sheet.getRange("A1:F120").values;

const items = [];
let currentOpponent = "";

for (const row of rows.slice(2)) {
  const [opponent, myDeck, skillOrder, itemSetting, speedStatus, detail] = row;
  const hasAny = row.some((cell) => cell !== null && cell !== undefined && String(cell).trim() !== "");
  if (!hasAny) continue;
  if (opponent) currentOpponent = normalizeText(opponent);
  if (!myDeck && !skillOrder && !itemSetting && !speedStatus && !detail) continue;

  items.push({
    id: crypto.randomUUID(),
    displayOrder: items.length + 1,
    opponentDeck: currentOpponent,
    myDeck: normalizeText(myDeck),
    skillOrder: normalizeText(skillOrder),
    itemSetting: normalizeText(itemSetting),
    speedStatus: normalizeText(speedStatus),
    detail: normalizeText(detail),
    updatedAt: new Date().toISOString(),
  });
}

await fs.writeFile(outputPath, JSON.stringify({
  updatedAt: new Date().toISOString(),
  items,
}, null, 2), "utf8");

console.log(`Imported ${items.length} items to ${outputPath}`);
