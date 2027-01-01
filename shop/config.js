/* Public shop configuration. Only the PayPal client ID belongs here — never a secret.
   environment: "unconfigured" | "sandbox" | "live"
   - Leave the placeholder and "unconfigured" until launch. The Shop and Cart links stay hidden.
   - "sandbox" is for local testing only (localhost). Do not put a sandbox ID on the live site.
   - "live" plus the live client ID is required before the shop is linked on www.metzgermusic.com.
   - PayPal's sandbox shortcut "sb" is never treated as a live client ID. */
window.METZGER_SHOP_CONFIG = {
  paypalClientId: "YOUR_SANDBOX_CLIENT_ID",
  currency: "USD",
  environment: "unconfigured"
};

(function () {
  function trim(value) {
    return String(value == null ? "" : value).trim();
  }
  var cfg = window.METZGER_SHOP_CONFIG || {};
  var id = trim(cfg.paypalClientId);
  var env = trim(cfg.environment).toLowerCase();
  var host = String(location.hostname || "").toLowerCase();
  var local = host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
  var placeholder = !id || /^YOUR_/i.test(id);
  var sandboxShortcut = id.toLowerCase() === "sb";
  var isPublic = false;
  if (!placeholder && !(sandboxShortcut && !local)) {
    if (env === "live" && !sandboxShortcut) isPublic = true;
    else if ((env === "sandbox" || sandboxShortcut) && local) isPublic = true;
  }
  window.METZGER_SHOP_PUBLIC = isPublic;
  if (isPublic) document.documentElement.classList.add("shop-live");
})();
