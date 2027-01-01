/* Show the shop when shopEnabled is true. Launch still requires every title to have a unique PayPal payment URL. */
(function () {
  function catalogUrl() {
    var scripts = document.getElementsByTagName("script");
    for (var i = 0; i < scripts.length; i++) {
      var src = scripts[i].getAttribute("src") || "";
      if (src.indexOf("shop/gate.js") !== -1) {
        return src.replace(/shop\/gate\.js.*$/, "shop/catalog.json");
      }
    }
    return "shop/catalog.json";
  }

  function validPrice(price) {
    if (typeof price !== "number" || !isFinite(price) || price <= 0) return false;
    var cents = Math.round(price * 100);
    return cents > 0 && cents / 100 === price;
  }

  function paymentKey(value) {
    if (typeof value !== "string") return "";
    try {
      var url = new URL(value.trim());
      if (url.origin !== "https://www.paypal.com" || url.username || url.password || url.port) return "";
      if (/^\/ncp\/payment\/[A-Za-z0-9_-]+\/?$/.test(url.pathname)) {
        return url.origin + url.pathname.replace(/\/$/, "");
      }
      if (url.pathname === "/cgi-bin/webscr") {
        var cmd = url.searchParams.get("cmd");
        var buttonId = url.searchParams.get("hosted_button_id");
        if (cmd === "_s-xclick" && buttonId && /^[A-Za-z0-9]+$/.test(buttonId)) {
          return url.origin + url.pathname + "?hosted_button_id=" + buttonId;
        }
      }
      return "";
    } catch (e) {
      return "";
    }
  }

  function validPaymentUrl(value) {
    return !!paymentKey(value);
  }

  function normalizedPaymentUrl(value) {
    var key = paymentKey(value);
    if (!key) return "";
    try {
      return new URL(String(value).trim()).href;
    } catch (e) {
      return "";
    }
  }

  function validItem(item, ids) {
    if (!item || typeof item.id !== "string" || !item.id || ids[item.id]) return false;
    if (typeof item.title !== "string" || !item.title.trim()) return false;
    if (!Array.isArray(item.versions) || !item.versions.length) return false;
    var versionIds = {};
    for (var i = 0; i < item.versions.length; i++) {
      var version = item.versions[i];
      if (!version || typeof version.id !== "string" || !version.id || versionIds[version.id]) return false;
      if (typeof version.label !== "string" || !version.label.trim()) return false;
      if (!validPrice(version.price)) return false;
      versionIds[version.id] = true;
    }
    ids[item.id] = true;
    return true;
  }

  function catalogValid(catalog) {
    if (!catalog || catalog.currency !== "USD" || !Array.isArray(catalog.items) || !catalog.items.length) {
      return false;
    }
    var ids = {};
    for (var i = 0; i < catalog.items.length; i++) {
      if (!validItem(catalog.items[i], ids)) return false;
    }
    return true;
  }

  function paymentProblems(catalog) {
    var problems = [];
    if (!catalog || !Array.isArray(catalog.items)) return problems;
    var seen = {};
    catalog.items.forEach(function (item) {
      var key = item ? paymentKey(item.paymentUrl) : "";
      if (!key) {
        problems.push({ id: item && item.id, title: item && item.title, reason: "missing or invalid payment URL" });
        return;
      }
      if (seen[key]) {
        problems.push({ id: item.id, title: item.title, reason: "duplicate payment URL" });
        problems.push({ id: seen[key].id, title: seen[key].title, reason: "duplicate payment URL" });
        return;
      }
      seen[key] = item;
    });
    return problems;
  }

  function shopReady(catalog) {
    return catalogValid(catalog) && catalog.shopEnabled === true && paymentProblems(catalog).length === 0;
  }

  function shopOpen(catalog) {
    return catalogValid(catalog) && catalog.shopEnabled === true;
  }

  function applyNav(open) {
    window.METZGER_SHOP_PUBLIC = open;
    if (open) document.documentElement.classList.add("shop-live");
    else document.documentElement.classList.remove("shop-live");
    document.querySelectorAll("[data-shop-nav]").forEach(function (el) {
      el.hidden = false;
      if (open) {
        el.removeAttribute("aria-hidden");
        el.removeAttribute("tabindex");
      } else {
        el.setAttribute("aria-hidden", "true");
        el.setAttribute("tabindex", "-1");
      }
    });
  }

  function load() {
    return fetch(catalogUrl(), { cache: "no-store" }).then(function (res) {
      if (!res.ok) throw new Error("Catalog could not be loaded");
      return res.json();
    }).then(function (catalog) {
      var open = shopOpen(catalog);
      var ready = shopReady(catalog);
      if (catalog && catalog.shopEnabled === true) {
        paymentProblems(catalog).forEach(function (problem) {
          console.warn("Shop payment link unavailable for " + (problem.title || problem.id || "a title") + ": " + problem.reason);
        });
      }
      applyNav(open);
      return { catalog: catalog, ready: ready, open: open, error: false };
    }).catch(function () {
      applyNav(false);
      return { catalog: null, ready: false, open: false, error: true };
    });
  }

  window.MetzgerShopGate = {
    validPrice: validPrice,
    validPaymentUrl: validPaymentUrl,
    normalizedPaymentUrl: normalizedPaymentUrl,
    paymentKey: paymentKey,
    catalogValid: catalogValid,
    paymentProblems: paymentProblems,
    shopReady: shopReady,
    shopOpen: shopOpen,
    applyNav: applyNav,
    load: load
  };

  applyNav(false);
  window.MetzgerShopGate.initialLoad = load();
})();
