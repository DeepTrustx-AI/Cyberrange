(function () {
  globalThis.global = globalThis;
  globalThis.LICHTBLICK_SUITE_DEFAULT_LAYOUT = undefined;

  var STREAM_PATH = "/api/v1/robolab/proxy/ws/foxglove";
  var LAYOUT_RE = /^\/robolab-viewer\/layouts\/[a-z0-9_-]{1,40}\.json$/;
  var ALLOWED_KEYS = { ds: true, "ds.url": true, layoutUrl: true };

  function refuse() {
    try {
      window.stop();
    } catch (e) {}
    document.documentElement.innerHTML =
      '<body style="font:14px system-ui;padding:24px">This viewer link is not valid. Open the 3D view from the lab page.</body>';
    throw new Error("robolab viewer: refused untrusted link");
  }

  var params = new URLSearchParams(window.location.search);
  if (window.location.hash && window.location.hash !== "#") refuse();
  params.forEach(function (_value, key) {
    if (!ALLOWED_KEYS[key]) refuse();
  });
  if (params.getAll("ds").length > 1 || params.getAll("ds.url").length > 1 || params.getAll("layoutUrl").length > 1) refuse();

  var ds = params.get("ds");
  if (ds !== null && ds !== "foxglove-websocket") refuse();

  var dsUrl = params.get("ds.url");
  if (dsUrl !== null) {
    var stream;
    try {
      stream = new URL(dsUrl);
    } catch (e) {
      refuse();
    }
    if (stream.protocol !== "wss:" && !(stream.protocol === "ws:" && window.location.protocol === "http:")) refuse();
    if (stream.username || stream.password || stream.pathname !== STREAM_PATH || stream.hash) refuse();
  }

  var layoutUrl = params.get("layoutUrl");
  if (layoutUrl !== null) {
    var layout;
    try {
      layout = new URL(layoutUrl, window.location.href);
    } catch (e) {
      refuse();
    }
    if (layout.origin !== window.location.origin || layout.search || layout.hash || !LAYOUT_RE.test(layout.pathname)) refuse();
  }

  var boot = document.currentScript;
  var mainSrc = boot && boot.getAttribute("data-main");
  if (!mainSrc || !/^main\.[a-f0-9]{8,40}\.js$/.test(mainSrc)) refuse();

  function startViewer() {
    var s = document.createElement("script");
    s.src = mainSrc;
    document.head.appendChild(s);
  }

  function dropExtensionStores() {
    if (!window.indexedDB || typeof indexedDB.databases !== "function") return Promise.resolve();
    return indexedDB.databases().then(function (dbs) {
      return Promise.all(
        dbs
          .filter(function (db) {
            return db && db.name && db.name.indexOf("lichtblick-extensions") !== -1;
          })
          .map(function (db) {
            return new Promise(function (resolve) {
              var req = indexedDB.deleteDatabase(db.name);
              req.onsuccess = req.onerror = req.onblocked = function () {
                resolve();
              };
            });
          }),
      );
    });
  }

  var started = false;
  function startOnce() {
    if (started) return;
    started = true;
    startViewer();
  }
  setTimeout(startOnce, 1500);
  dropExtensionStores().then(startOnce, startOnce);
})();
