// Real data. Active only when the page is opened with ?key=…; otherwise the mock prototype is untouched.
(function () {
  'use strict';
  var D = window.DATA, App = window.App;
  var key = new URLSearchParams(location.search).get('key');
  if (!key) return;
  App.live = true;

  var CACHE = 'hq-frame';
  var COLORS = [['#2D5BFF', '45 91 255', '#FFFFFF'], ['#E4007C', '228 0 124', '#FFFFFF'], ['#00A36C', '0 163 108', '#FFFFFF'], ['#FFB000', '255 176 0', '#111111']];

  var calendarNames, familyIndex;
  // Drop the mock data this feed replaces.
  D.events = []; D.busyExtras = []; D.photos = []; D.chores = []; D.stars = {}; D.week = {};
  D.weather = null; // never show the mock forecast as if it were real
  setCalendars(['Calendar']);
  D.devices = []; D.rooms = []; D.scenes = [];

  // ------------------------------------------------------------ tasks
  D.lists = null; // null until the first successful load
  var done = {}, tasksSeen = '';
  function tasksApi(init) {
    init = init || {};
    init.headers = { 'X-Frame-Key': key, 'Content-Type': 'application/json' };
    return fetch('/api/tasks', init).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  }
  function redraw() { if (App.current === 'tasks') App.rerender(); else App.emit('data'); }
  function loadTasks() {
    tasksApi().then(function (doc) {
      var sig = JSON.stringify(doc.lists);
      if (sig === tasksSeen) return;
      tasksSeen = sig;
      // A task waiting out its undo window must not reappear.
      D.lists = doc.lists.map(function (l) { return { id: l.id, name: l.name, tasks: l.tasks.filter(function (t) { return !done[t.id]; }) }; });
      redraw();
    }).catch(function (e) { console.warn('tasks:', e.message); });
  }
  App.addTask = function (listId, title) {
    return tasksApi({ method: 'POST', body: JSON.stringify({ list: listId, title: title }) }).then(function (r) {
      var list = D.lists.filter(function (l) { return l.id === listId; })[0];
      if (list && !list.tasks.some(function (t) { return t.id === r.task.id; })) list.tasks.unshift(r.task);
      tasksSeen = '';
      redraw();
    });
  };
  // Held for a few seconds so a stray tap can be undone before TickTick hears about it.
  App.completeTask = function (listId, taskId) {
    var list = D.lists.filter(function (l) { return l.id === listId; })[0];
    var task = list && list.tasks.filter(function (t) { return t.id === taskId; })[0];
    if (!task) return;
    var at = list.tasks.indexOf(task);
    list.tasks.splice(at, 1);
    done[taskId] = true;
    redraw();
    function restore() {
      delete done[taskId];
      var now = D.lists.filter(function (l) { return l.id === listId; })[0];
      if (now && !now.tasks.some(function (t) { return t.id === taskId; })) now.tasks.splice(at, 0, task);
      redraw();
    }
    var timer = setTimeout(send, 5000), sent = false;
    function send() {
      if (sent) return;
      sent = true;
      window.removeEventListener('pagehide', send);
      tasksApi({ method: 'POST', body: JSON.stringify({ list: listId, task: taskId }), keepalive: true })
        .catch(function () { restore(); App.toast('Couldn’t update TickTick', { tone: 'error', icon: 'bolt' }); });
    }
    window.addEventListener('pagehide', send);
    // A newer toast replaces this one and its Undo button; the timer still sends this task.
    App.toast('<b>' + App.esc(task.title) + '</b> done', {
      icon: 'check', ms: 4800,
      undo: function () { if (sent) return; sent = true; clearTimeout(timer); window.removeEventListener('pagehide', send); restore(); }
    });
  };

  // ------------------------------------------------------------ notes
  D.notes = null; // null until the first successful load
  var gone = {}, notesSeen = '';
  function notesApi(init) {
    init = init || {};
    init.headers = { 'X-Frame-Key': key, 'Content-Type': 'application/json' };
    return fetch('/api/notes', init).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  }
  function notesChanged() { if (App.current === 'notes') App.rerender(); App.emit('data'); }
  function loadNotes() {
    notesApi().then(function (doc) {
      var sig = JSON.stringify(doc.notes);
      if (sig === notesSeen) return;
      notesSeen = sig;
      D.notes = doc.notes.filter(function (n) { return !gone[n.id]; });
      notesChanged();
    }).catch(function (e) { console.warn('notes:', e.message); });
  }
  App.addNote = function (text, title) {
    return notesApi({ method: 'POST', body: JSON.stringify({ text: text, title: title }) }).then(function (r) {
      D.notes = [r.note].concat((D.notes || []).filter(function (n) { return n.id !== r.note.id; }));
      notesSeen = '';
      notesChanged();
    });
  };
  // Same undo window as completing a task.
  App.deleteNote = function (id) {
    var note = D.notes.filter(function (n) { return n.id === id; })[0];
    if (!note) return;
    gone[id] = true;
    D.notes = D.notes.filter(function (n) { return n.id !== id; });
    notesChanged();
    function restore() {
      delete gone[id];
      D.notes = D.notes.filter(function (n) { return n.id !== id; }).concat([note]).sort(function (a, b) { return b.at - a.at; });
      notesChanged();
    }
    var timer = setTimeout(send, 5000), sent = false;
    function send() {
      if (sent) return;
      sent = true;
      window.removeEventListener('pagehide', send);
      notesApi({ method: 'POST', body: JSON.stringify({ delete: id }), keepalive: true })
        .catch(function () { restore(); App.toast('Couldn’t delete the note', { tone: 'error', icon: 'bolt' }); });
    }
    window.addEventListener('pagehide', send);
    App.toast('Note deleted', {
      icon: 'check', ms: 4800,
      undo: function () { if (sent) return; sent = true; clearTimeout(timer); window.removeEventListener('pagehide', send); restore(); }
    });
  };

  // ------------------------------------------------------------ lights
  var lightsBusyUntil = 0, lightsSeen = '';
  function api(init) {
    init = init || {};
    init.headers = { 'X-Frame-Key': key, 'Content-Type': 'application/json' };
    return fetch('/api/lights', init).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  }
  function loadLights() {
    // Don't yank a tile out from under a finger, or show a state the bulb hasn't reached yet.
    if (Date.now() < lightsBusyUntil || document.querySelector('.tile.is-drag, #sheetLayer.is-open')) return;
    api().then(function (doc) {
      var sig = JSON.stringify(doc.lights);
      if (sig === lightsSeen || Date.now() < lightsBusyUntil) return;
      lightsSeen = sig;
      D.devices = doc.lights.map(function (l) { return { id: l.id, room: l.room, type: 'light', name: App.esc(l.name), on: l.on, level: l.level, online: l.online }; });
      D.rooms = doc.lights.map(function (l) { return l.room; })
        .filter(function (r, i, a) { return a.indexOf(r) === i; })
        .map(function (r) { return { id: r, name: App.esc(r) }; });
      D.scenes = [['allon', 'All on', 'sunrise', 100], ['dim', 'Dim', 'moon', 25], ['alloff', 'All off', 'bulb', 0]].map(function (s) {
        var set = {};
        D.devices.forEach(function (d) { set[d.id] = s[3]; });
        return { id: s[0], name: s[1], icon: s[2], set: set };
      });
      if (App.current === 'control') App.rerender(); else App.emit('data');
    }).catch(function (e) { console.warn('lights:', e.message); });
  }
  function failed(names) {
    App.toast('Couldn’t reach <b>' + App.esc(names) + '</b>', { tone: 'error', icon: 'bolt' });
    lightsSeen = ''; lightsBusyUntil = 0; loadLights();
  }
  App.pushLights = function (ids) {
    var list = D.devices.filter(function (d) { return ids.indexOf(d.id) > -1; })
      .map(function (d) { return { id: d.id, on: d.on, level: d.level }; });
    if (!list.length) return;
    lightsBusyUntil = Date.now() + 4000;
    lightsSeen = '';
    api({ method: 'POST', body: JSON.stringify({ lights: list }) })
      .then(function (r) { if (r.failed.length) failed(r.failed.join(', ')); })
      .catch(function () { failed('the lights'); });
  };

  function setCalendars(names) {
    // Keep source indices intact, including the shared feed, for refreshes and cached events.
    calendarNames = names;
    familyIndex = names.length >= 3 ? names.indexOf('Family') : -1;
    D.people = names.map(function (name, i) {
      var c = COLORS[i % COLORS.length];
      return { id: 'cal' + i, name: name, color: c[0], rgb: c[1], ink: c[2], home: true, status: '' };
    }).filter(function (_, i) { return i !== familyIndex; });
    D.ALL = D.people.map(function (p) { return p.id; });
  }
  function date(v) {
    if (typeof v === 'number') return new Date(v);
    var a = v.split('-');
    return new Date(+a[0], +a[1] - 1, +a[2]);
  }
  function ymd(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }

  // WMO weather code → icon, label, and what kind of precipitation it is.
  function sky(code, isDay) {
    if (code <= 1) return isDay ? ['sun', code ? 'Mostly sunny' : 'Sunny'] : ['moon', code ? 'Mostly clear' : 'Clear'];
    if (code === 2) return ['partly', 'Partly cloudy'];
    if (code === 3) return ['cloud', 'Overcast'];
    if (code <= 48) return ['cloud', 'Fog'];
    if (code === 56 || code === 57 || code === 66 || code === 67) return ['rain', 'Freezing rain', 'ice'];
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return ['snow', 'Snow', 'snow'];
    if (code >= 95) return ['rain', 'Thunderstorm', 'rain'];
    return ['rain', code <= 55 ? 'Drizzle' : 'Rain', 'rain'];
  }
  var MAX_AGE = 3 * 36e5;
  function weather(w) {
    if (Date.now() - w.at > MAX_AGE) return null;
    var round = Math.round;
    var hours = w.code.map(function (c, i) { return sky(c, w.isDay[i]); });
    var now = sky(w.now.code, w.now.isDay);
    var today = ymd(new Date()) === w.day ? 0 : 1;
    D.climate.outside = round(w.now.t);
    return {
      at: w.at, day: date(w.day),
      now: { temp: round(w.now.t), feels: round(w.now.feels), cond: now[0], label: now[1], kind: now[2] },
      hi: round(w.hi[today]), lo: round(w.lo[today]),
      t: w.t.map(round), p: w.p,
      c: hours.map(function (s) { return s[0]; }),
      // A likely but not yet coded shower is snow or rain depending on the temperature.
      kind: hours.map(function (s, i) { return s[2] || (w.t[i] <= 0 ? 'snow' : 'rain'); })
    };
  }

  function apply(doc) {
    if (doc.weather) D.weather = weather(doc.weather);
    else if (D.weather && Date.now() - D.weather.at > MAX_AGE) D.weather = null;
    if (doc.events) {
      D.events = doc.events.map(function (e) {
        return { id: e.id, allDay: e.allDay, start: date(e.start), end: date(e.end), title: e.title, loc: e.loc, notes: e.notes, people: e.cal === familyIndex ? D.ALL.slice() : ['cal' + e.cal] };
      });
    }
    if (doc.photos) {
      var old = {};
      D.photos.forEach(function (p) { old[p.id] = p; });
      // Keep object identity so queued slides pick up refreshed (expiring) URLs.
      D.photos = doc.photos.map(function (p) {
        var d = p.taken ? new Date(p.taken) : new Date();
        return Object.assign(old[p.id] || {}, { id: p.id, url: p.url, o: p.portrait ? 'p' : 'l', date: ymd(d), from: 'family', tag: ymd(d) });
      });
    }
  }
  function signature(doc) {
    var w = doc.weather && Object.assign({}, doc.weather, { at: 0 });
    return JSON.stringify([w, doc.events, (doc.photos || []).map(function (p) { return p.id; })]);
  }

  var seen = '', started = false;
  function load() {
    var ctl = new AbortController(), t = setTimeout(function () { ctl.abort(); }, 8000);
    return fetch('/api/frame', { headers: { 'X-Frame-Key': key }, signal: ctl.signal })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (doc) {
        clearTimeout(t);
        var renamed = JSON.stringify(doc.calendars) !== JSON.stringify(calendarNames);
        try { if (!doc.errors.length) localStorage.setItem(CACHE, JSON.stringify(doc)); } catch (e) {}
        // Lanes are laid out once at startup, so a changed calendar list needs a fresh page.
        if (renamed && started) return App.emit('calendarRename');
        if (renamed) setCalendars(doc.calendars);
        apply(doc);
        var sig = signature(doc), changed = sig !== seen;
        seen = sig;
        if (started && changed) {
          App.emit('data');
          if (App.current === 'calendar' && !document.querySelector('#sheetLayer.is-open')) App.rerender();
        }
      })
      .catch(function (e) { clearTimeout(t); console.warn('frame feed:', e.message); });
  }

  var start = App.start;
  App.start = function () {
    try {
      var doc = JSON.parse(localStorage.getItem(CACHE));
      if (doc) { setCalendars(doc.calendars); apply(doc); seen = signature(doc); }
    } catch (e) {}
    load().then(function () {
      start();
      started = true;
      loadLights();
      loadTasks();
      setInterval(loadTasks, 60000);
      loadNotes();
      setInterval(loadNotes, 30000);
      // Quick while someone is looking at the lights, slow otherwise (LIFX allows 120 calls a minute).
      var ticks = 0;
      setInterval(function () { if (App.current === 'control' || ++ticks % 6 === 0) loadLights(); }, 10000);
      document.getElementById('rail').addEventListener('pointerdown', function (e) { if (e.target.closest('[data-go="control"]')) loadLights(); if (e.target.closest('[data-go="tasks"]')) loadTasks(); if (e.target.closest('[data-go="notes"]')) loadNotes(); });
      setInterval(load, 10 * 60000);
    });
  };
})();
