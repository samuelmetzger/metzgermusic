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

function validPaymentUrl(value) {
  if (value == null) return true;
  try {
    const url = new URL(String(value));
    return url.protocol === "https:" && url.hostname === "www.paypal.com";
  } catch {
    return false;
  }
}

const errors = [];
if (catalog.currency !== "USD") errors.push("catalog currency must be USD");
if (catalog.shopEnabled !== false && catalog.shopEnabled !== true) {
  errors.push("shopEnabled must be true or false");
}
if (!Array.isArray(catalog.items) || catalog.items.length !== 16) {
  errors.push("catalog must contain 16 titles");
}
const ids = new Set();
let versions = 0;
for (const item of catalog.items || []) {
  if (ids.has(item.id)) errors.push("duplicate item id " + item.id);
  ids.add(item.id);
  const blob = JSON.stringify(item);
  for (const word of forbidden) {
    if (blob.includes(word)) errors.push(item.title + " contains forbidden text: " + word);
  }
  if (!Object.prototype.hasOwnProperty.call(item, "paymentUrl") || !validPaymentUrl(item.paymentUrl)) {
    errors.push(item.title + " paymentUrl must be null or https://www.paypal.com/...");
  }
  if (item.previewImage) errors.push(item.title + " should not use a preview image");
  if (item.id === "carnival-of-the-animals") {
    if (!Array.isArray(item.versions) || item.versions.length !== 1) {
      errors.push("Carnival of the Animals must be sold only as one complete-set PDF");
    }
    const version = item.versions && item.versions[0];
    if (version && version.kind !== "complete-set") {
      errors.push("Carnival of the Animals version must be the complete set");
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

const carnival = (catalog.items || []).find((item) => item.id === "carnival-of-the-animals");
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

const banned = [
  /cart\.html/,
  /shop-thanks\.html/,
  /paypal\.com\/sdk/,
  /localStorage/,
  /Smart Buttons/,
  /paypalClientId/,
  /data-cart-count/
];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === ".git" || entry.name === "tests" || entry.name === "node_modules") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else {
      if (entry.name.toLowerCase().endsWith(".pdf")) errors.push("PDF committed: " + full);
      const buf = fs.readFileSync(full);
      if (buf.includes(Buffer.from("dropbox.com", "utf8")) || buf.includes(Buffer.from("/Dropbox", "utf8"))) {
        errors.push("Dropbox path in " + full);
      }
      if (/\.(html|js|css|md|json)$/.test(entry.name)) {
        const text = buf.toString("utf8");
        for (const pattern of banned) {
          if (pattern.test(text)) errors.push(full.replace(root + "/", "") + " still references " + pattern);
        }
      }
    }
  }
}
walk(root);

if (fs.existsSync(path.join(root, "cart.html"))) errors.push("cart.html should be removed");
if (fs.existsSync(path.join(root, "shop-thanks.html"))) errors.push("shop-thanks.html should be removed");
if (!fs.existsSync(path.join(root, "shop/thanks.html"))) errors.push("shop/thanks.html is missing");

if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("catalog-check ok:", catalog.items.length, "titles,", versions, "versions");
