import qrcode from 'qrcode-generator';

const App = window.App;
const key = new URLSearchParams(location.search).get('key');
async function api(body) {
  const res = await fetch('/api/phones', {
    method: body ? 'POST' : 'GET',
    headers: { 'X-Frame-Key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (!res.ok) throw Error();
  return res.json();
}

function qr(url) {
  try {
    const code = qrcode(0, 'M');
    code.addData(url);
    code.make();
    return code.createSvgTag(4, 16);
  } catch { return 'Address too long for a QR code.'; }
}

App.directions = function (event) {
  const maps = 'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=' + encodeURIComponent(event.loc);
  App.sheet('<div class="sheet-pad routes"><div class="label">Google Maps · Driving</div>' +
    '<h2 class="serif">' + App.esc(event.loc) + '</h2><section></section></div>', {
    onMount(sheet) {
      const panel = sheet.querySelector('section');
      function button(label, action, solid = false) {
        const el = document.createElement('button');
        el.className = 'btn' + (solid ? ' btn--solid' : '');
        el.textContent = label;
        el.onclick = async () => {
          if (el.disabled) return;
          panel.querySelectorAll('button').forEach(b => b.disabled = true);
          try { await action(); }
          catch { await menu('Could not complete that request. Try again.'); }
        };
        panel.append(el);
      }
      function back() { button('Back', () => menu()); }
      async function pair() {
        const { code } = await api({ action: 'invite' });
        panel.innerHTML = '<div data-pair-until="' + (Date.now() + 300000) + '">' + qr(location.origin + '/phone/') +
          '<p>Scan with your iPhone. In Safari, tap Share → Add to Home Screen. Open Home HQ and enter this code.</p>' +
          '<strong>' + code.slice(0,4) + ' ' + code.slice(4) + '</strong><p>One phone · Valid for 5 minutes</p></div>';
        button('Done', () => menu(), true);
        button('New code', pair);
      }
      async function send(list) {
        panel.textContent = 'Sending…';
        const { sent, expired } = await api({ action: 'send', ids: list.map(p => p.id), title: event.title, location: event.loc });
        await menu((sent === list.length ? 'Sent to ' + list.map(p => p.name).join(' and ') + '.' :
          'Sent to ' + sent + ' of ' + list.length + ' phones.') + (expired ? ' Pair expired phones again.' : ''));
      }
      async function menu(message = '') {
        panel.innerHTML = '<p></p>';
        const status = panel.firstChild;
        status.textContent = message;
        let list = [];
        if (key) {
          try { list = (await api()).phones; }
          catch { status.textContent = 'Phones unavailable. Scan for directions instead.'; }
        }
        list.forEach(p => button('Send to ' + p.name, () => send([p]), true));
        if (list.length === 2) button('Send to both', () => send(list), true);
        button('Show directions QR', () => {
          panel.innerHTML = qr(maps) + '<p>Scan to open driving directions in Google Maps.</p>';
          back();
        });
        if (key && list.length < 2) button('Pair an iPhone', pair);
        if (list.length) button('Manage phones', () => {
          panel.innerHTML = '';
          list.forEach(p => button('Remove ' + p.name, () => {
            panel.textContent = 'Stop sending directions to ' + p.name + '?';
            button('Remove phone', async () => { await api({ action: 'remove', id: p.id }); await menu(); });
            back();
          }));
          back();
        });
        button('Back to event', () => App.eventSheet(event));
      }
      menu();
    }
  });
};
