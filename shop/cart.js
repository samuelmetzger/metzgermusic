/* Shared cart storage, badge count, and shop-link visibility. */
(function () {
  var CART_KEY = "metzgermusic-shop-cart";
  var MAX_QTY = 1;
  var catalog = null;
  var catalogPromise = null;

  function shopPublic() {
    return window.METZGER_SHOP_PUBLIC === true;
  }

  function storageAvailable() {
    try {
      var probe = "__metzgermusic_shop_probe__";
      localStorage.setItem(probe, "1");
      localStorage.removeItem(probe);
      return true;
    } catch (e) {
      return false;
    }
  }

  function readRaw() {
    try {
      var raw = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
      return Array.isArray(raw) ? raw : [];
    } catch (e) {
      return [];
    }
  }

  function findItem(id) {
    if (!catalog || !catalog.items) return null;
    for (var i = 0; i < catalog.items.length; i++) {
      if (catalog.items[i].id === id) return catalog.items[i];
    }
    return null;
  }

  function findVersion(item, versionId) {
    if (!item || !item.versions) return null;
    for (var i = 0; i < item.versions.length; i++) {
      if (item.versions[i].id === versionId) return item.versions[i];
    }
    return null;
  }

  function validPrice(price) {
    return typeof price === "number" && isFinite(price) && price > 0;
  }

  function normalize(raw, cat) {
    var seen = {};
    var lines = [];
    var dropped = [];
    (raw || []).forEach(function (line) {
      if (!line || typeof line.id !== "string" || typeof line.versionId !== "string") {
        dropped.push(line);
        return;
      }
      var key = line.id + ":" + line.versionId;
      if (seen[key]) return;
      seen[key] = true;
      if (cat) {
        var item = null;
        (cat.items || []).forEach(function (entry) {
          if (entry.id === line.id) item = entry;
        });
        var version = null;
        if (item && item.versions) {
          item.versions.forEach(function (entry) {
            if (entry.id === line.versionId) version = entry;
          });
        }
        if (!item || !version || !validPrice(version.price)) {
          dropped.push(line);
          return;
        }
      }
      lines.push({ id: line.id, versionId: line.versionId, qty: MAX_QTY });
    });
    return { lines: lines, dropped: dropped };
  }

  function write(lines) {
    localStorage.setItem(CART_KEY, JSON.stringify(lines));
    try {
      window.dispatchEvent(new CustomEvent("metzger-cart-changed"));
    } catch (e) {}
    refreshBadge();
  }

  function readNormalized() {
    return normalize(readRaw(), catalog);
  }

  function persistNormalized() {
    var result = readNormalized();
    var raw = readRaw();
    var same = raw.length === result.lines.length && raw.every(function (line, i) {
      return result.lines[i] && line.id === result.lines[i].id &&
        line.versionId === result.lines[i].versionId && Number(line.qty) === 1;
    });
    if (!same && storageAvailable()) {
      try { write(result.lines); } catch (e) {}
    }
    return result;
  }

  function count() {
    return persistNormalized().lines.length;
  }

  function refreshBadge() {
    if (!shopPublic()) {
      document.querySelectorAll("[data-cart-count]").forEach(function (el) {
        el.textContent = "";
        el.hidden = true;
      });
      return;
    }
    var n = 0;
    try { n = count(); } catch (e) { n = 0; }
    document.querySelectorAll("[data-cart-count]").forEach(function (el) {
      el.textContent = n ? "(" + n + ")" : "";
      el.hidden = !n;
    });
  }

  function applyNav() {
    var show = shopPublic();
    document.querySelectorAll("[data-shop-nav]").forEach(function (el) {
      el.hidden = !show;
    });
    refreshBadge();
  }

  function catalogUrl() {
    var scripts = document.getElementsByTagName("script");
    for (var i = 0; i < scripts.length; i++) {
      var src = scripts[i].getAttribute("src") || "";
      if (src.indexOf("shop/cart.js") !== -1) {
        return src.replace(/shop\/cart\.js.*$/, "shop/catalog.json");
      }
    }
    return "shop/catalog.json";
  }

  function loadCatalog() {
    if (catalog) return Promise.resolve(catalog);
    if (catalogPromise) return catalogPromise;
    catalogPromise = fetch(catalogUrl(), { cache: "no-store" }).then(function (res) {
      if (!res.ok) throw new Error("Catalog could not be loaded");
      return res.json();
    }).then(function (data) {
      catalog = data && data.items ? data : { items: [], currency: "USD" };
      persistNormalized();
      refreshBadge();
      return catalog;
    }).catch(function (err) {
      catalogPromise = null;
      throw err;
    });
    return catalogPromise;
  }

  window.MetzgerShopCart = {
    KEY: CART_KEY,
    MAX_QTY: MAX_QTY,
    shopPublic: shopPublic,
    storageAvailable: storageAvailable,
    readRaw: readRaw,
    normalize: normalize,
    readNormalized: readNormalized,
    persistNormalized: persistNormalized,
    write: write,
    count: count,
    refreshBadge: refreshBadge,
    applyNav: applyNav,
    loadCatalog: loadCatalog,
    getCatalog: function () { return catalog; },
    setCatalog: function (data) { catalog = data; },
    findItem: findItem,
    findVersion: findVersion,
    validPrice: validPrice
  };
  window.MetzgerCartBadge = { refresh: refreshBadge };

  applyNav();
  if (shopPublic()) loadCatalog().catch(function () {});
  window.addEventListener("storage", function (event) {
    if (!event || event.key === CART_KEY || event.key === null) {
      persistNormalized();
      refreshBadge();
    }
  });
  window.addEventListener("pageshow", function () {
    persistNormalized();
    refreshBadge();
  });
  window.addEventListener("metzger-cart-changed", refreshBadge);
})();
