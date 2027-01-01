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

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function withLinks(base) {
  const copy = clone(base);
  copy.items.forEach((item, i) => {
    item.paymentUrl = "https://www.paypal.com/ncp/payment/PLB-TEST" + i;
  });
  return copy;
}

const gate = loadGate();
const errors = [];

const disabledNull = clone(catalog);
disabledNull.shopEnabled = false;
disabledNull.items.forEach((item) => { item.paymentUrl = null; });
if (gate.shopReady(disabledNull)) errors.push("disabled fixture with null URLs must stay hidden");

const disabledConfigured = withLinks(catalog);
disabledConfigured.shopEnabled = false;
if (gate.shopReady(disabledConfigured)) errors.push("disabled fixture must stay hidden even when every URL is present");

const enabledMissing = withLinks(catalog);
enabledMissing.shopEnabled = true;
enabledMissing.items[0].paymentUrl = null;
if (gate.shopReady(enabledMissing)) errors.push("enabled fixture must stay hidden while any paymentUrl is missing");

const enabledValid = withLinks(catalog);
enabledValid.shopEnabled = true;
if (!gate.shopReady(enabledValid)) errors.push("enabled fixture should open when every URL is valid and unique");

const committedReady = gate.shopReady(catalog);
if (catalog.shopEnabled === true && !committedReady) {
  errors.push("committed enabled catalog must be fully configured");
}
if (catalog.shopEnabled !== true && committedReady) {
  errors.push("committed disabled catalog must stay hidden");
}

const duplicate = clone(enabledValid);
duplicate.items[1].paymentUrl = duplicate.items[0].paymentUrl;
if (gate.shopReady(duplicate)) errors.push("duplicate payment URLs must keep the shop hidden");

const homepage = clone(enabledValid);
homepage.items[0].paymentUrl = "https://www.paypal.com/";
if (gate.shopReady(homepage)) errors.push("PayPal homepage is not a payment link");

const arrayUrl = clone(enabledValid);
arrayUrl.items[0].paymentUrl = ["https://www.paypal.com/ncp/payment/PLB-TEST0"];
if (gate.shopReady(arrayUrl)) errors.push("paymentUrl must be a string");

const creds = clone(enabledValid);
creds.items[0].paymentUrl = "https://user:pass@www.paypal.com/ncp/payment/PLB-TEST0";
if (gate.shopReady(creds)) errors.push("payment URLs must not include credentials");

const port = clone(enabledValid);
port.items[0].paymentUrl = "https://www.paypal.com:444/ncp/payment/PLB-TEST0";
if (gate.shopReady(port)) errors.push("payment URLs must not use a custom port");

const badHost = clone(enabledValid);
badHost.items[0].paymentUrl = "https://paypal.com/ncp/payment/PLB-TEST0";
if (gate.shopReady(badHost)) errors.push("shop must reject payment URLs that are not https://www.paypal.com/...");

const httpUrl = clone(enabledValid);
httpUrl.items[0].paymentUrl = "http://www.paypal.com/ncp/payment/PLB-TEST0";
if (gate.shopReady(httpUrl)) errors.push("shop must reject non-HTTPS payment URLs");

const hosted = clone(enabledValid);
hosted.items[0].paymentUrl = "https://www.paypal.com/cgi-bin/webscr?cmd=_s-xclick&hosted_button_id=ABC123XYZ";
if (!gate.shopReady(hosted)) errors.push("hosted-button payment links should be accepted");

const missingPrice = clone(enabledValid);
delete missingPrice.items[0].versions[0].price;
if (gate.shopReady(missingPrice)) errors.push("missing prices must keep the shop hidden");

const tinyPrice = clone(enabledValid);
tinyPrice.items[0].versions[0].price = 0.001;
if (gate.shopReady(tinyPrice)) errors.push("prices that are not whole cents must keep the shop hidden");

const emptyVersions = clone(enabledValid);
emptyVersions.items[0].versions = [];
if (gate.shopReady(emptyVersions)) errors.push("titles without versions must keep the shop hidden");

const objectVersions = clone(enabledValid);
objectVersions.items[0].versions = { id: "organ", label: "Organ", price: 10 };
if (gate.shopReady(objectVersions)) errors.push("versions must be an array");

const euro = clone(enabledValid);
euro.currency = "EUR";
if (gate.shopReady(euro)) errors.push("non-USD catalogs must keep the shop hidden");

const duplicateId = clone(enabledValid);
duplicateId.items[1].id = duplicateId.items[0].id;
if (gate.shopReady(duplicateId)) errors.push("duplicate item ids must keep the shop hidden");

if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("shop-gate ok");
