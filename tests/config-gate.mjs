import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = fs.readFileSync(path.join(root, "shop/config.js"), "utf8");

function evaluate(hostname, config) {
  const context = {
    window: {},
    location: { hostname },
    document: { documentElement: { classList: { add() {} } } }
  };
  context.window.METZGER_SHOP_CONFIG = config;
  vm.createContext(context);
  const rewritten = source.replace(
    /window\.METZGER_SHOP_CONFIG = \{[\s\S]*?\};/,
    "window.METZGER_SHOP_CONFIG = " + JSON.stringify(config) + ";"
  );
  vm.runInContext(rewritten, context);
  return context.window.METZGER_SHOP_PUBLIC === true;
}

const errors = [];
if (evaluate("www.metzgermusic.com", { paypalClientId: "sb", currency: "USD", environment: "live" })) {
  errors.push("production must reject PayPal sandbox shortcut sb even with environment live");
}
if (evaluate("www.metzgermusic.com", { paypalClientId: "sb", currency: "USD", environment: "sandbox" })) {
  errors.push("production must reject sandbox checkout");
}
if (evaluate("www.metzgermusic.com", { paypalClientId: "YOUR_SANDBOX_CLIENT_ID", currency: "USD", environment: "unconfigured" })) {
  errors.push("placeholder must keep the shop hidden");
}
if (!evaluate("localhost", { paypalClientId: "sb", currency: "USD", environment: "sandbox" })) {
  errors.push("localhost sandbox shortcut should enable local testing");
}
if (!evaluate("www.metzgermusic.com", { paypalClientId: "live-client-id", currency: "USD", environment: "live" })) {
  errors.push("live client ID with environment live should enable the shop");
}

if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("config-gate ok");
