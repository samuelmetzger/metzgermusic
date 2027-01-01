import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const catalog = JSON.parse(fs.readFileSync(path.join(root, "shop/catalog.json"), "utf8"));
const forbidden = [
  "Lift High the Cross",
  "Guide Me, O Thou Great Jehovah",
  "For All the Saints",
  "Great Is Thy Faithfulness",
  "Feierlicher Einzug",
  "In Christ Alone",
  "How Great Thou Art",
  "MorningStar",
  "SINE NOMINE",
  "FAITHFULNESS"
];

const errors = [];
if (catalog.currency !== "USD") errors.push("catalog currency must be USD");
const ids = new Set();
let versions = 0;
for (const item of catalog.items) {
  if (ids.has(item.id)) errors.push("duplicate item id " + item.id);
  ids.add(item.id);
  const blob = JSON.stringify(item);
  for (const word of forbidden) {
    if (blob.includes(word)) errors.push(item.title + " contains forbidden text: " + word);
  }
  if (item.id === "carnival-of-the-animals") {
    if (!Array.isArray(item.versions) || item.versions.length !== 1) {
      errors.push("Carnival of the Animals must be sold only as one complete-set PDF");
    }
    const version = item.versions && item.versions[0];
    if (version && version.kind !== "complete-set") {
      errors.push("Carnival of the Animals version must be the complete set");
    }
    if (version && /movement(?!s)/i.test(version.label) && !/complete set/i.test(version.label)) {
      errors.push("Carnival of the Animals must not be sold as individual movements");
    }
  }
  const versionIds = new Set();
  for (const version of item.versions || []) {
    versions += 1;
    if (versionIds.has(version.id)) errors.push("duplicate version id " + item.id + ":" + version.id);
    versionIds.add(version.id);
    if (typeof version.price !== "number" || !Number.isFinite(version.price) || !(version.price > 0)) {
      errors.push(item.title + " / " + version.id + " needs a positive USD price");
    }
  }
}

const carnival = catalog.items.find((item) => item.id === "carnival-of-the-animals");
const carnivalPrice = carnival && carnival.versions && carnival.versions[0] && carnival.versions[0].price;
const sheet = fs.readFileSync(path.join(root, "sheet-music.html"), "utf8");
const contact = fs.readFileSync(path.join(root, "contact.html"), "utf8");
if (carnivalPrice) {
  const priceText = "$" + carnivalPrice;
  if (!sheet.includes("Carnival of the Animals") || !sheet.includes(priceText)) {
    errors.push("sheet-music.html must list Carnival / Vol. 2 at the catalog price");
  }
  if (!contact.includes("Vol. 2 (PDF)</span><span class=\"price\">" + priceText)) {
    errors.push("contact.html must list Vol. 2 at the catalog price");
  }
}

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === ".git" || entry.name === "tests" || entry.name === "node_modules") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else {
      if (entry.name.toLowerCase().endsWith(".pdf")) errors.push("PDF committed: " + full);
      const text = fs.readFileSync(full);
      if (text.includes(Buffer.from("dropbox.com", "utf8")) || text.includes(Buffer.from("/Dropbox", "utf8"))) {
        errors.push("Dropbox path in " + full);
      }
    }
  }
}
walk(root);

if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("catalog-check ok:", catalog.items.length, "items,", versions, "versions");
