// Check the public HTML, without the private query string. Vite fingerprints both assets.
(function () {
  'use strict';
  var pending = false, checking = false, force = false;

  function assets(root) {
    return App.$$('script[type="module"][src], link[rel="stylesheet"][href^="/assets/"]', root)
      .map(function (el) { return el.getAttribute('src') || el.getAttribute('href'); });
  }

  async function check(manual) {
    var controller = new AbortController();
    var timeout = setTimeout(function () { controller.abort(); }, 10000);
    async function get(url) {
      var r = await fetch(url, { cache: 'no-store', redirect: 'error', signal: controller.signal, referrerPolicy: 'no-referrer' });
      if (!r.ok) throw new Error('Unavailable');
      return r;
    }
    try {
      var html = await (await get('/')).text();
      var template = document.createElement('template');
      template.innerHTML = html;
      var next = assets(template.content);
      if (!next.some(function (url) { return url.endsWith('.js'); }) ||
          !next.every(function (url) { return /^\/(assets|js)\/[\w.-]+\.(js|css)$/.test(url); })) return false;
      if (!manual && next.join() === assets(document).join()) return false;
      // During a rollout HTML can reach the edge before its new assets.
      await Promise.all(next.map(async function (url) {
        var r = await get(url);
        if ((r.headers.get('Content-Type') || '').includes('text/html')) throw new Error('Missing asset');
        await r.arrayBuffer();
      }));
      return true;
    } finally {
      clearTimeout(timeout);
    }
  }

  function safeToReload() {
    return App.isIdle() && !App.$('#sheetLayer.is-open, #takeover.is-open, #demo.is-open, .toast-undo') &&
      !document.querySelector('input:focus, textarea:focus');
  }

  function reload() {
    App.emit('beforeReload');
    try { sessionStorage.setItem('hq-reload-mode', App.mode); } catch (e) {}
    location.reload(); // retain the URL, including the active tab
  }

  async function whenIdle() {
    if (!pending || checking || !safeToReload()) return;
    checking = true;
    pending = false;
    try {
      if (await check(force)) {
        if (safeToReload()) reload();
        else pending = true;
      }
    } catch (e) { /* Offline: keep the current dashboard until the next hourly check. */ }
    finally { checking = false; }
  }

  function confirmReload() {
    if (App.$('#sheetLayer.is-open')) return;
    App.sheet('<div class="sheet-pad"><h2 class="sheet-h serif" id="reloadTitle">Reload dashboard?</h2>' +
      '<p class="sheet-p" role="status">You’ll return to this tab.</p>' +
      '<div class="sheet-actions"><button class="btn btn--ghost" data-close>Cancel</button>' +
      '<button class="btn btn--solid" data-reload>Reload</button></div></div>', {
      onMount: function (sheet) {
        sheet.setAttribute('role', 'dialog');
        sheet.setAttribute('aria-modal', 'true');
        sheet.setAttribute('aria-labelledby', 'reloadTitle');
        var button = sheet.querySelector('[data-reload]');
        button.onclick = async function () {
          button.disabled = true;
          button.textContent = 'Checking…';
          try {
            if (await check(true) && sheet.isConnected) return reload();
          } catch (e) { /* Leave the loaded dashboard usable. */ }
          sheet.querySelector('[role=status]').textContent = 'Can’t reach the dashboard. Try again when online.';
          button.disabled = false;
          button.textContent = 'Retry';
        };
      }
    });
  }

  App.on('ready', function () {
    App.hold(App.$('#railClock'), 1200, { done: confirmReload });
    try {
      var mode = sessionStorage.getItem('hq-reload-mode');
      sessionStorage.removeItem('hq-reload-mode');
      if (mode === 'night' || mode === 'ambient') App.setMode(App.idleMode());
    } catch (e) {}
    if (!App.live) return;
    setInterval(function () { pending = true; whenIdle(); }, 60 * 60 * 1000);
    App.on('second', function () { if (pending) whenIdle(); });
  });
  App.on('calendarRename', function () { pending = force = true; });
})();
