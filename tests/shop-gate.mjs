import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const catalog = JSON.parse(fs.readFileSync(path.join(root, "shop/catalog.json"), "utf8"));
const source = fs.readFileSync(path.join(root, "shop/gate.js"), "utf8");

function loadGate() {
  const context = {
    window: {},
    URL,
    document: {
      getElementsByTagName() { return []; },
      documentElement: { classList: { add() {}, remove() {} } },
      querySelectorAll() { return []; }
    },
    fetch() { return Promise.reject(new Error("unused")); }
  };
  vm.createContext(context);
  vm.runInContext(source, context);
  return context.window.MetzgerShopGate;
}

const gate = loadGate();
const errors = [];
if (catalog.shopEnabled !== false) errors.push("committed catalog must keep shopEnabled false");
if (gate.shopReady(catalog)) errors.push("shop must stay hidden while shopEnabled is false");

const enabledMissing = JSON.parse(JSON.stringify(catalog));
enabledMissing.shopEnabled = true;
if (gate.shopReady(enabledMissing)) errors.push("shop must stay hidden while any paymentUrl is missing");

const enabledValid = JSON.parse(JSON.stringify(catalog));
enabledValid.shopEnabled = true;
enabledValid.items.forEach((item, i) => {
  item.paymentUrl = "https://www.paypal.com/ncp/payment/TEST" + i;
});
if (!gate.shopReady(enabledValid)) errors.push("shop should open when enabled and every URL is valid");

const badHost = JSON.parse(JSON.stringify(enabledValid));
badHost.items[0].paymentUrl = "https://paypal.com/ncp/payment/TEST";
if (gate.shopReady(badHost)) errors.push("shop must reject payment URLs that are not https://www.paypal.com/...");

const httpUrl = JSON.parse(JSON.stringify(enabledValid));
httpUrl.items[0].paymentUrl = "http://www.paypal.com/ncp/payment/TEST";
if (gate.shopReady(httpUrl)) errors.push("shop must reject non-HTTPS payment URLs");

if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("shop-gate ok");
