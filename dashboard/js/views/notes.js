// Notes: short household messages. The newest one also shows on Today.
(function () {
  'use strict';
  var D = window.DATA, App = window.App, V = {};
  D.notes = []; // live.js replaces this with null until the server answers
  var draft = '', draftTitle = ''; // survive a stray tap or the idle timer
  // Preserve an unfinished note across an update, only in this tab.
  try {
    var saved = JSON.parse(sessionStorage.getItem('hq-note-draft'));
    sessionStorage.removeItem('hq-note-draft');
    if (saved) { draft = saved.text; draftTitle = saved.title; }
  } catch (e) {}
  App.on('beforeReload', function () {
    if (!draft && !draftTitle) return;
    try { sessionStorage.setItem('hq-note-draft', JSON.stringify({ text: draft, title: draftTitle })); } catch (e) {}
  });

  // Without ?key= (mock prototype) notes only live in memory; live.js overrides both.
  App.addNote = function (text, title) {
    D.notes.unshift({ id: String(Date.now()), title: title, text: text, at: Date.now() });
    App.rerender();
    return Promise.resolve();
  };
  App.deleteNote = function (id) {
    D.notes = D.notes.filter(function (n) { return n.id !== id; });
    App.rerender();
  };

  App.noteWhen = function (at) {
    var d = new Date(at), now = App.now();
    var day = App.sameDay(d, now) ? 'Today' : App.sameDay(d, App.addDays(now, -1)) ? 'Yesterday' : App.fmt.monthShort(d) + ' ' + d.getDate();
    return day + ' · ' + App.fmt.time(d);
  };

  function render() {
    var notes = D.notes || [];
    var scroll = V.el.querySelector('.n-grid');
    var top = scroll ? scroll.scrollTop : 0;
    V.el.innerHTML = '<div class="notes">' +
      '<header class="n-head"><h1 class="serif">Notes</h1>' +
      '<button class="btn btn--solid" data-new-note>' + App.icon('plus', 24) + 'New note</button></header>' +
      (notes.length ? '<div class="n-grid">' + notes.map(function (n) {
        return '<button class="n-card" data-note="' + App.esc(n.id) + '">' +
          (n.title ? '<span class="n-title serif">' + App.esc(n.title) + '</span>' : '') +
          '<span class="n-text">' + App.esc(n.text) + '</span><small>' + App.noteWhen(n.at) + '</small></button>';
      }).join('') + '</div>' : '<div class="n-none serif"><i>' + (D.notes ? 'No notes yet' : 'Loading notes…') + '</i></div>') +
      '</div>';
    if (top) V.el.querySelector('.n-grid').scrollTop = top;
  }

  // The frame's keyboard can overlay the 800px stage from y=390 without a resize.
  // Also respect smaller viewports when Android does report the keyboard.
  function fitEditor() {
    var sheet = document.querySelector('.n-editor');
    if (!sheet) return;
    var stage = sheet.parentElement.getBoundingClientRect(), scale = stage.height / 800;
    var viewport = window.visualViewport;
    var top = viewport ? viewport.offsetTop : 0;
    var bottom = top + (viewport ? viewport.height : window.innerHeight);
    top = Math.max(top, stage.top);
    bottom = Math.min(bottom, stage.bottom);
    if (navigator.maxTouchPoints) bottom = Math.min(bottom, top + 380 * scale);
    sheet.classList.toggle('is-compact', (bottom - top) / scale <= 440);
    sheet.style.top = ((top + bottom) / 2 - stage.top) / scale + 'px';
    sheet.style.height = Math.min(540, (bottom - top) / scale - 32) + 'px';
    followEnd(sheet.querySelector('textarea'));
  }

  // Leave mid-note edits and manual scrolling to the native textarea.
  function followEnd(input) {
    requestAnimationFrame(function () {
      if (document.activeElement === input && input.selectionStart === input.value.length) {
        input.scrollTop = input.scrollHeight;
      }
    });
  }

  function newNoteSheet() {
    var viewport = window.visualViewport;
    App.sheet('<form class="n-compose">' +
      '<header><label for="noteText" class="serif">New note</label>' +
      '<span class="n-status" role="status"></span><span class="n-count"></span>' +
      '<button class="btn btn--solid" type="submit">' + App.icon('check', 24) + '<span>Save note</span></button></header>' +
      '<input class="n-subject serif" aria-label="Title (optional)" placeholder="Title (optional)" maxlength="80" enterkeyhint="next" autocapitalize="sentences">' +
      '<textarea id="noteText" class="n-input" maxlength="1000" placeholder="Leave a message…" autocapitalize="sentences"></textarea></form>', {
      cls: 'n-editor',
      onClose: function () {
        window.removeEventListener('resize', fitEditor);
        if (viewport) {
          viewport.removeEventListener('resize', fitEditor);
          viewport.removeEventListener('scroll', fitEditor);
        }
      },
      onMount: function (s, close) {
        var form = s.querySelector('form'), input = form.querySelector('textarea'), button = form.querySelector('[type=submit]');
        var status = form.querySelector('.n-status'), count = form.querySelector('.n-count');
        var action = button.querySelector('span');
        var title = form.querySelector('.n-subject');
        title.value = draftTitle;
        title.addEventListener('input', function () { draftTitle = title.value; });
        title.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' && !e.isComposing) {
            e.preventDefault();
            input.focus();
          }
        });
        function update() {
          draft = input.value;
          button.disabled = !draft.trim() || input.readOnly;
          count.textContent = draft.length ? draft.length + ' / ' + input.maxLength : '';
          status.textContent = draft.length === input.maxLength ? 'Character limit reached' : '';
        }
        input.value = draft;
        update();
        input.addEventListener('input', function () { update(); followEnd(input); });
        form.addEventListener('submit', function (e) {
          e.preventDefault();
          var text = input.value.trim();
          if (!text || button.disabled) return;
          input.readOnly = title.readOnly = true;
          button.disabled = true;
          action.textContent = 'Saving…';
          status.textContent = '';
          App.addNote(text, title.value.trim()).then(function () {
            if (draft === input.value && draftTitle === title.value) draft = draftTitle = '';
            if (form.isConnected) { input.blur(); close(); }
          }).catch(function () {
            input.readOnly = title.readOnly = false;
            button.disabled = false;
            action.textContent = 'Retry';
            status.textContent = 'Couldn’t save. Your draft is here.';
            if (form.isConnected) input.focus();
            else App.toast('Couldn’t save the note', { tone: 'error', icon: 'bolt' });
          });
        });
        window.addEventListener('resize', fitEditor);
        if (viewport) {
          viewport.addEventListener('resize', fitEditor);
          viewport.addEventListener('scroll', fitEditor);
        }
        fitEditor();
        input.focus({ preventScroll: true });
        input.setSelectionRange(draft.length, draft.length);
      }
    });
  }

  function noteSheet(id) {
    var n = (D.notes || []).filter(function (x) { return x.id === id; })[0];
    if (!n) return;
    App.sheet('<div class="sheet-pad"><div class="label">' + App.noteWhen(n.at) + '</div>' +
      '<div class="n-full serif">' + (n.title ? '<h2>' + App.esc(n.title) + '</h2>' : '') + App.esc(n.text) + '</div>' +
      '<div class="sheet-actions"><button class="btn btn--ghost" data-delete>Delete note</button></div></div>', {
      cls: 'sheet--wide',
      onMount: function (s, close) {
        s.querySelector('[data-delete]').addEventListener('click', function () { close(); App.deleteNote(id); });
      }
    });
  }

  App.register('notes', {
    show: function (el) {
      if (!V.el) {
        V.el = el;
        el.addEventListener('click', function (e) {
          var t;
          if (e.target.closest('[data-new-note]')) return newNoteSheet();
          if ((t = e.target.closest('[data-note]'))) noteSheet(t.dataset.note);
        });
      }
      render();
    }
  });
})();
