// Home / Today: the glanceable overview. Never scrolls.
(function () {
  'use strict';
  var D = window.DATA, V = {};

  function clock() {
    var n = App.now();
    return '<div class="h-time num">' + App.fmt.time(n, false) + '<span class="h-ampm">' + App.fmt.ampm(n) + '</span></div>' +
      '<div class="h-date"><b>' + App.fmt.day(n) + '</b> ' + App.fmt.month(n) + ' ' + n.getDate() + '</div>';
  }

  function weather() {
    var w = App.weatherNow();
    var hours = App.hourly(7);
    return '<div class="h-wx-top">' +
      '<span class="h-wx-icon">' + App.icon(w.cond, 60) + '</span>' +
      '<span class="h-wx-temp num">' + w.temp + '°</span>' +
      '<span class="h-wx-meta"><b>' + w.label + '</b><span>H ' + w.hi + '°  L ' + w.lo + '°' + (w.feels != null && w.feels !== w.temp ? '  ·  Feels ' + w.feels + '°' : '') + '</span></span>' +
      '</div>' +
      '<div class="h-wx-say"><b>' + w.summary + '.</b>' + (w.advice ? ' ' + w.advice + '.' : '') + '</div>' +
      '<div class="h-wx-hours">' + hours.map(function (h) {
        return '<div class="h-hr' + (h.p >= 50 ? ' is-wet' : '') + '"><span class="h-hr-l">' + h.label + '</span>' +
          '<span class="h-hr-i">' + App.icon(h.c, 22) + '</span><b>' + h.t + '°</b></div>';
      }).join('') + '</div>';
  }

  function hero() {
    var e = App.nextEvent(), now = App.now();
    if (!e) {
      var tomorrow = App.timedOn(App.addDays(now, 1))[0];
      return '<div class="h-hero h-hero--empty" data-go="calendar">' +
        '<div class="label label--light">Rest of today</div>' +
        '<div class="h-hero-title serif">Nothing else scheduled.<br><i>Enjoy the quiet.</i></div>' +
        (tomorrow ? '<div class="h-hero-meta">Tomorrow starts with <b>' + App.esc(tomorrow.title) + '</b> at ' + App.fmt.time(tomorrow.start) + '</div>' : '') +
        '</div>';
    }
    var p = App.evColor(e);
    var mins = (e.start - now) / 60000;
    var leave = (App.leaveBy(e) - now) / 60000;
    var who = e.people.map(function (id) { return App.person(id).name; });
    var whoText = App.isFamily(e) ? 'Everyone' : who.join(' + ');
    var big = mins < 100
      ? '<div class="h-hero-count num">' + Math.round(mins) + '<small>min</small></div>'
      : '<div class="h-hero-count num">' + App.fmt.time(e.start, false) + '<small>' + App.fmt.ampm(e.start) + '</small></div>';
    var leavePill = '';
    if (e.travel) {
      leavePill = leave <= 0
        ? '<span class="pill pill--alert"><i class="pulse"></i>Leave now</span>'
        : '<span class="pill' + (leave <= 15 ? ' pill--soon' : '') + '">' + App.icon('car', 20) + 'Leave in ' + App.fmt.mins(leave) + '</span>';
    }
    return '<button class="h-hero" style="' + App.pstyle(p) + '" data-ev="' + e.id + '">' +
      '<div class="h-hero-main">' +
      '  <div class="label label--on">Next up · ' + App.esc(whoText) + '</div>' +
      '  <div class="h-hero-title serif">' + App.esc(e.title) + '</div>' +
      '  <div class="h-hero-meta">' + App.fmt.range(e.start, e.end) + (e.loc ? ' · ' + App.esc(e.loc) : '') + '</div>' +
      '  <div class="h-hero-foot">' + (e.people.length > 1 ? App.dots(e.people, 22) : '') + leavePill + '</div>' +
      '</div>' + big + '</button>';
  }

  function lanes() {
    var now = App.now();
    var rows = D.people.map(function () { return 2; }), more = 0;
    var html = D.people.map(function (p) {
      return '<div class="h-lane-head" style="' + App.pstyle(p) + '">' + App.avatar(p, 30) + '<b>' + App.esc(p.name) + '</b></div>';
    }).join('');
    App.timedOn(now).forEach(function (e) {
      if (e.end <= now) return;
      var shared = App.isFamily(e), cur = e.start <= now;
      // A shared card takes the next row available in every column.
      var row = shared ? Math.max.apply(null, rows) : 0;
      var hidden = false;
      D.people.forEach(function (p, i) {
        if (e.people.indexOf(p.id) < 0) return;
        var r = shared ? row : rows[i];
        rows[i] = r + 1;
        if (r > 4) { hidden = true; return; }
        if (shared && i > 0) return;
        var style = 'grid-row:' + r + ';grid-column:' + (shared ? '1 / -1' : i + 1) + ';' + App.pstyle(shared ? D.family : p);
        html += '<button class="h-ev' + (shared ? ' is-family' : '') + (cur ? ' is-now' : '') + '" data-ev="' + e.id + '" style="' + style + '">' +
          '<span class="h-ev-t">' + (cur ? 'Now' : App.fmt.time(e.start, false)) + '</span>' +
          '<span class="h-ev-n">' + App.esc(e.title) + '</span></button>';
      });
      if (hidden) more++;
    });
    rows.forEach(function (r, i) {
      if (r === 2) html += '<div class="h-free serif" style="grid-row:2;grid-column:' + (i + 1) + '"><i>Free</i> the rest of the day</div>';
    });
    return html + (more ? '<button class="h-more" data-go="calendar">+' + more + ' more</button>' : '');
  }

  function note() {
    var n = D.notes && D.notes[0];
    return '<div class="label">Latest note</div>' +
      (n ? (n.title ? '<div class="n-title serif">' + App.esc(n.title) + '</div>' : '') +
        '<div class="h-note-text serif">' + App.esc(n.text) + '</div><small>' + App.noteWhen(n.at) + '</small>'
        : '<div class="h-free serif">' + (D.notes ? '<i>No notes</i> yet' : '') + '</div>');
  }

  function ring(done, total, size) {
    var r = size / 2 - 5, c = 2 * Math.PI * r, f = total ? done / total : 0;
    return '<svg class="ring" width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '">' +
      '<circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" class="ring-bg"/>' +
      '<circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" class="ring-fg" stroke-dasharray="' + (c * f) + ' ' + c + '" transform="rotate(-90 ' + size / 2 + ' ' + size / 2 + ')"/></svg>';
  }
  App.ring = ring;

  function paint() {
    var el = V.el;
    el.querySelector('.h-clock').innerHTML = clock();
    el.querySelector('.h-weather').innerHTML = weather();
    el.querySelector('.h-hero-slot').innerHTML = hero();
    el.querySelector('.h-lanes').innerHTML = lanes();
    el.querySelector('.h-note').innerHTML = note();
  }

  function photoCaption(s) {
    var m = App.photoMeta(s.photos[0]);
    V.el.querySelector('.h-photo-cap').textContent = (m.onThisDay ? 'On this day · ' : '') + m.kicker;
  }

  App.register('home', {
    show: function (el) {
      V.el = el;
      if (!el.firstChild) {
        el.innerHTML = '<div class="home">' +
          '<div class="h-clock" data-go="calendar"></div>' +
          '<div class="h-weather"></div>' +
          '<div class="h-hero-slot"></div>' +
          '<button class="h-photo" data-go="photos"><div class="h-photo-stage"></div><div class="h-photo-cap"></div></button>' +
          '<div class="h-lanes" style="grid-template-columns:repeat(' + D.people.length + ',1fr)"></div>' +
          '<button class="h-note" data-go="notes"></button>' +
          '</div>';
        el.addEventListener('click', function (e) {
          var ev = e.target.closest('[data-ev]');
          if (ev) { App.eventSheet(App.findEvent(ev.dataset.ev)); return; }
          var g = e.target.closest('[data-go]');
          if (g && g.dataset.go === 'photos' && V.slides.visible) {
            App.go('photos', { rerender: true, slide: V.slides.visible });
            return;
          }
          if (g) App.go(g.dataset.go);
        });
        V.slides = new App.Slideshow(el.querySelector('.h-photo-stage'), { layout: 'cover', captions: false, interval: 12000, onChange: photoCaption });
      }
      paint();
      V.slides.start();
    },
    resume: function () { V.slides.start(); },
    hide: function () { if (V.slides) V.slides.stop(); }
  });
  // Every minute: just the clock and next-up countdown (cheap, even while hidden). Weather on the hour.
  App.on('minute', function (n) {
    if (!V.el || !V.el.firstChild) return;
    V.el.querySelector('.h-clock').innerHTML = clock();
    V.el.querySelector('.h-hero-slot').innerHTML = hero();
    if (n.getMinutes() === 0) { V.el.querySelector('.h-weather').innerHTML = weather(); V.el.querySelector('.h-lanes').innerHTML = lanes(); }
  });
  App.on('data', function () { if (App.current === 'home') paint(); });
})();
