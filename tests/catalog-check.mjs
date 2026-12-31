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
  const versionIds = new Set();
  for (const version of item.versions) {
    versions += 1;
    if (versionIds.has(version.id)) errors.push("duplicate version id " + item.id + ":" + version.id);
    versionIds.add(version.id);
    if (typeof version.price !== "number" || !(version.price > 0)) {
      errors.push(item.title + " has an invalid price");
    }
    const ensemble = /full score|strings|brass|choir, strings/i.test(version.label) && version.price === 30;
    if (item.id === "carnival-of-the-animals") {
      if (version.price !== 25) errors.push("Carnival must be $25");
    } else if (item.id === "the-liberty-bell") {
      if (version.price !== 10) errors.push("Liberty Bell must be $10");
    } else if (ensemble) {
      if (version.price !== 30) errors.push(item.title + " ensemble must be $30");
    } else if (version.price !== 10 && version.price !== 30) {
      errors.push(item.title + " has an unexpected price " + version.price);
    }
  }
}

const sheet = fs.readFileSync(path.join(root, "sheet-music.html"), "utf8");
const contact = fs.readFileSync(path.join(root, "contact.html"), "utf8");
if (!sheet.includes("Carnival of the Animals") || !sheet.includes("$25")) {
  errors.push("sheet-music.html must list Carnival / Vol. 2 at $25");
}
if (sheet.includes("Vol. 2") && /Vol\. 2[\s\S]*\$15/.test(sheet.split("transcriptions-for-the-symphonic-organ-vol-2")[1] || "")) {
  errors.push("sheet-music.html still shows $15 for Vol. 2");
}
if (!contact.includes("Vol. 2 (PDF)</span><span class=\"price\">$25")) {
  errors.push("contact.html must list Vol. 2 at $25");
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
