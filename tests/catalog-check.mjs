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

function validPrice(price) {
  if (typeof price !== "number" || !Number.isFinite(price) || price <= 0) return false;
  const cents = Math.round(price * 100);
  return cents > 0 && cents / 100 === price;
}

function paymentKey(value) {
  if (value == null) return null;
  if (typeof value !== "string") return "";
  try {
    const url = new URL(value.trim());
    if (url.origin !== "https://www.paypal.com" || url.username || url.password || url.port) return "";
    if (/^\/ncp\/payment\/[A-Za-z0-9_-]+\/?$/.test(url.pathname)) {
      return url.origin + url.pathname.replace(/\/$/, "");
    }
    if (url.pathname === "/cgi-bin/webscr") {
      const cmd = url.searchParams.get("cmd");
      const buttonId = url.searchParams.get("hosted_button_id");
      if (cmd === "_s-xclick" && buttonId && /^[A-Za-z0-9]+$/.test(buttonId)) {
        return url.origin + url.pathname + "?hosted_button_id=" + buttonId;
      }
    }
    return "";
  } catch {
    return "";
  }
}

const errors = [];
if (catalog.currency !== "USD") errors.push("catalog currency must be USD");
if (catalog.shopEnabled !== false && catalog.shopEnabled !== true) {
  errors.push("shopEnabled must be true or false");
}
if (!Array.isArray(catalog.items) || catalog.items.length < 1) {
  errors.push("catalog must contain at least one title");
}
const ids = new Set();
const paymentKeys = new Set();
let versions = 0;
let configuredLinks = 0;
for (const item of catalog.items || []) {
  if (!item || typeof item.id !== "string" || !item.id) errors.push("each title needs an id");
  if (ids.has(item.id)) errors.push("duplicate item id " + item.id);
  ids.add(item.id);
  if (typeof item.title !== "string" || !item.title.trim()) errors.push((item.id || "item") + " needs a title");
  const blob = JSON.stringify(item);
  for (const word of forbidden) {
    if (blob.includes(word)) errors.push((item.title || item.id) + " contains forbidden text: " + word);
  }
  if (!Object.prototype.hasOwnProperty.call(item, "paymentUrl")) {
    errors.push((item.title || item.id) + " needs paymentUrl");
  } else {
    const key = paymentKey(item.paymentUrl);
    if (key === "") errors.push((item.title || item.id) + " paymentUrl must be null or a PayPal payment link");
    if (key) {
      configuredLinks += 1;
      if (paymentKeys.has(key)) errors.push("duplicate paymentUrl " + key);
      paymentKeys.add(key);
    }
  }
  if (item.previewImage) errors.push((item.title || item.id) + " should not use a preview image");
  if (!Array.isArray(item.versions) || !item.versions.length) {
    errors.push((item.title || item.id) + " needs at least one version");
  }
  const versionIds = new Set();
  for (const version of item.versions || []) {
    versions += 1;
    if (!version || typeof version.id !== "string" || !version.id) errors.push((item.title || item.id) + " has a version without an id");
    if (versionIds.has(version.id)) errors.push("duplicate version id " + item.id + ":" + version.id);
    versionIds.add(version.id);
    if (!version || typeof version.label !== "string" || !version.label.trim()) {
      errors.push((item.title || item.id) + " has a version without a label");
    }
    if (!version || !validPrice(version.price)) {
      errors.push((item.title || item.id) + " / " + ((version && version.id) || "?") + " needs a positive USD price in cents");
    }
  }
}

const carnivalItems = (catalog.items || []).filter((item) => item.id === "carnival-of-the-animals");
if (carnivalItems.length !== 1) errors.push("catalog must contain exactly one Carnival of the Animals item");
const carnival = carnivalItems[0];
if (carnival) {
  if (!Array.isArray(carnival.versions) || carnival.versions.length !== 1) {
    errors.push("Carnival of the Animals must be sold only as one complete-set PDF");
  }
  const version = carnival.versions && carnival.versions[0];
  if (!version || version.kind !== "complete-set") {
    errors.push("Carnival of the Animals version must be the complete set");
  }
  if (version && !/complete set/i.test(version.label || "")) {
    errors.push("Carnival of the Animals label must say complete set");
  }
}

const carnivalPrice = carnival && carnival.versions && carnival.versions[0] && carnival.versions[0].price;
const sheet = fs.readFileSync(path.join(root, "sheet-music.html"), "utf8");
const contact = fs.readFileSync(path.join(root, "contact.html"), "utf8");
if (!carnivalPrice) {
  errors.push("Carnival price check cannot run without the Carnival catalog item");
} else {
  const priceText = "$" + carnivalPrice;
  const vol2 = sheet.split('id="transcriptions-for-the-symphonic-organ-vol-2"')[1] || "";
  if (!vol2.includes("Carnival of the Animals") || !vol2.includes(priceText)) {
    errors.push("sheet-music.html Vol. 2 article must list Carnival at the catalog price");
  }
  if (!contact.includes("Vol. 2 (PDF)</span><span class=\"price\">" + priceText)) {
    errors.push("contact.html must list Vol. 2 at the catalog price");
  }
}

if (catalog.shopEnabled === true && configuredLinks !== (catalog.items || []).length) {
  errors.push("an enabled shop needs a unique PayPal payment link for every title");
}

const hymnIds = new Set([
  "when-i-survey-the-wondrous-cross-hamburg",
  "a-mighty-fortress-is-our-god",
  "glorious-things-of-thee-are-spoken",
  "it-is-well-with-my-soul",
  "now-thank-we-all-our-god",
  "praise-to-the-lord-the-almighty",
  "silent-night",
  "gloria-patri",
  "doxology"
]);
for (const item of catalog.items || []) {
  const description = item.description || "";
  for (const version of item.versions || []) {
    if (hymnIds.has(item.id) && version.kind === "organ") {
      if (version.price !== 15) errors.push(item.title + " organ edition must be $15");
      if (!/choir descant/i.test(version.label || "") || !/choir descant/i.test(description)) {
        errors.push(item.title + " organ edition must say it includes the choir descant");
      }
    }
    if (version.kind === "ensemble") {
      if (version.price !== 28) errors.push(item.title + " orchestration must be $28");
      if (!/full score/i.test(version.label || "") || !/instrumental parts/i.test(version.label || "")) {
        errors.push(item.title + " orchestration label must say full score and all instrumental parts");
      }
      if (!/full score/i.test(description) || !/instrumental parts/i.test(description)) {
        errors.push(item.title + " description must say the orchestration includes the full score and all instrumental parts");
      }
    }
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
if (!fs.existsSync(path.join(root, "shop/index.html"))) errors.push("shop/index.html is missing");

if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("catalog-check ok:", catalog.items.length, "titles,", versions, "versions");
