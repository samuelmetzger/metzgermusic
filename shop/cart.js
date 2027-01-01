/* Shared cart storage, badge count, and shop-link visibility. */
(function () {
  var CART_KEY = "metzgermusic-shop-cart";
  var DROPPED_KEY = "metzgermusic-shop-dropped";
  var MAX_QTY = 1;
  var catalog = null;
  var catalogValid = false;
  var catalogPromise = null;
  var storageOk = null;

  function shopPublic() {
    return window.METZGER_SHOP_PUBLIC === true;
  }

  function storageAvailable() {
    if (storageOk !== null) return storageOk;
    try {
      localStorage.getItem(CART_KEY);
      storageOk = true;
    } catch (e) {
      storageOk = false;
    }
    return storageOk;
  }

  function readRaw() {
    try {
      var raw = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
      return Array.isArray(raw) ? raw : [];
    } catch (e) {
      return [];
    }
  }

  function validateCatalog(data) {
    if (!data || data.currency !== "USD" || !Array.isArray(data.items) || !data.items.length) {
      throw new Error("Catalog is invalid");
    }
    var itemIds = {};
    data.items.forEach(function (item) {
      if (!item || typeof item.id !== "string" || !item.id || itemIds[item.id]) {
        throw new Error("Catalog item ids must be unique");
      }
      itemIds[item.id] = true;
      if (!Array.isArray(item.versions) || !item.versions.length) throw new Error("Catalog item needs versions");
      var versionIds = {};
      item.versions.forEach(function (version) {
        if (!version || typeof version.id !== "string" || !version.id || versionIds[version.id]) {
          throw new Error("Catalog version ids must be unique");
        }
        versionIds[version.id] = true;
        if (!validPrice(version.price)) throw new Error("Catalog price is invalid");
      });
    });
    return data;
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
        var version = null;
        (cat.items || []).forEach(function (entry) {
          if (entry.id === line.id) item = entry;
        });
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
    var next = JSON.stringify(lines);
    var prev = null;
    try { prev = localStorage.getItem(CART_KEY); } catch (e) {}
    if (prev === next) {
      refreshBadge();
      return;
    }
    localStorage.setItem(CART_KEY, next);
    try {
      window.dispatchEvent(new CustomEvent("metzger-cart-changed"));
    } catch (e) {}
    refreshBadge();
  }

  function readNormalized() {
    return normalize(readRaw(), catalogValid ? catalog : null);
  }

  function rememberDropped(dropped) {
    if (!dropped || !dropped.length) return;
    try {
      var existing = JSON.parse(sessionStorage.getItem(DROPPED_KEY) || "[]");
      if (!Array.isArray(existing)) existing = [];
      dropped.forEach(function (line) {
        if (!line || !line.id) return;
        var key = line.id + ":" + (line.versionId || "");
        if (!existing.some(function (entry) { return entry.key === key; })) {
          existing.push({ key: key, id: line.id, versionId: line.versionId || "" });
        }
      });
      sessionStorage.setItem(DROPPED_KEY, JSON.stringify(existing));
    } catch (e) {}
  }

  function readDroppedNotice() {
    try {
      var existing = JSON.parse(sessionStorage.getItem(DROPPED_KEY) || "[]");
      return Array.isArray(existing) ? existing : [];
    } catch (e) {
      return [];
    }
  }

  function clearDroppedNotice() {
    try { sessionStorage.removeItem(DROPPED_KEY); } catch (e) {}
  }

  function persistNormalized() {
    var result = readNormalized();
    if (!catalogValid) return result;
    var raw = readRaw();
    var same = raw.length === result.lines.length && raw.every(function (line, i) {
      return result.lines[i] && line.id === result.lines[i].id &&
        line.versionId === result.lines[i].versionId && Number(line.qty) === 1;
    });
    if (result.dropped.length) rememberDropped(result.dropped);
    if (!same && storageAvailable()) {
      try { write(result.lines); } catch (e) {}
    }
    return result;
  }

  function count() {
    return readNormalized().lines.length;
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

  function setCatalog(data) {
    catalog = validateCatalog(data);
    catalogValid = true;
    return catalog;
  }

  function loadCatalog(force) {
    if (!force && catalogValid && catalog) return Promise.resolve(catalog);
    if (!force && catalogPromise) return catalogPromise;
    catalogPromise = fetch(catalogUrl(), { cache: "no-store" }).then(function (res) {
      if (!res.ok) throw new Error("Catalog could not be loaded");
      return res.json();
    }).then(function (data) {
      setCatalog(data);
      persistNormalized();
      refreshBadge();
      return catalog;
    }).catch(function (err) {
      catalogPromise = null;
      catalogValid = false;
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
    validateCatalog: validateCatalog,
    getCatalog: function () { return catalog; },
    catalogIsValid: function () { return catalogValid; },
    setCatalog: setCatalog,
    findItem: findItem,
    findVersion: findVersion,
    validPrice: validPrice,
    readDroppedNotice: readDroppedNotice,
    clearDroppedNotice: clearDroppedNotice
  };
  window.MetzgerCartBadge = { refresh: refreshBadge };

  applyNav();
  if (shopPublic()) loadCatalog().catch(function () {});
  window.addEventListener("storage", function (event) {
    if (!event || event.storageArea !== localStorage) return;
    if (event.key === CART_KEY || event.key === null) refreshBadge();
  });
  window.addEventListener("pageshow", refreshBadge);
  window.addEventListener("metzger-cart-changed", refreshBadge);
})();
