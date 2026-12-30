// Notes: short household messages. The newest one also shows on Today.
(function () {
  'use strict';
  var D = window.DATA, App = window.App, V = {};
  D.notes = []; // live.js replaces this with null until the server answers
  var draft = ''; // survives the sheet being closed by a stray tap or the idle timer

  // Without ?key= (mock prototype) notes only live in memory; live.js overrides both.
  App.addNote = function (text) {
    D.notes.unshift({ id: String(Date.now()), text: text, at: Date.now() });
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
        return '<button class="n-card" data-note="' + App.esc(n.id) + '"><span class="n-text">' + App.esc(n.text) + '</span><small>' + App.noteWhen(n.at) + '</small></button>';
      }).join('') + '</div>' : '<div class="n-none serif"><i>' + (D.notes ? 'No notes yet' : 'Loading notes…') + '</i></div>') +
      '</div>';
    if (top) V.el.querySelector('.n-grid').scrollTop = top;
  }

  // Pinned to the top so the on-screen keyboard doesn't cover it.
  function newNoteSheet() {
    App.sheet('<form class="sheet-pad"><div class="label">New note</div>' +
      '<textarea class="n-input serif" rows="3" maxlength="1000" placeholder="Leave a note…" autocapitalize="sentences"></textarea>' +
      '<div class="n-actions"><button class="btn btn--solid" type="submit">Save</button></div></form>', {
      cls: 'sheet--wide sheet--top',
      onMount: function (s, close) {
        var form = s.querySelector('form'), input = form.querySelector('textarea'), button = form.querySelector('[type=submit]');
        input.value = draft;
        input.addEventListener('input', function () { draft = input.value; });
        form.addEventListener('submit', function (e) {
          e.preventDefault();
          var text = input.value.trim();
          if (!text || button.disabled) return;
          button.disabled = true;
          App.addNote(text).then(function () {
            draft = '';
            if (form.isConnected) { input.blur(); close(); }
          }).catch(function () {
            button.disabled = false; // keep what was typed
            App.toast('Couldn’t save the note', { tone: 'error', icon: 'bolt' });
          });
        });
        input.focus();
      }
    });
  }

  function noteSheet(id) {
    var n = (D.notes || []).filter(function (x) { return x.id === id; })[0];
    if (!n) return;
    App.sheet('<div class="sheet-pad"><div class="label">' + App.noteWhen(n.at) + '</div>' +
      '<div class="n-full serif">' + App.esc(n.text) + '</div>' +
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
