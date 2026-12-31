const form = document.querySelector('form');
const statusLine = document.querySelector('[role=status]');
const button = form.querySelector('button');

async function setup() {
  if (!navigator.standalone && !matchMedia('(display-mode: standalone)').matches) return;
  document.querySelector('#install').hidden = true;
  if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) {
    statusLine.textContent = 'Web Push requires iOS 16.4 or later and the Home Screen app.';
    return;
  }
  await navigator.serviceWorker.register('/phone/sw.js');
  const registration = await navigator.serviceWorker.ready;
  form.hidden = false;
  button.disabled = false;
  if (localStorage.paired) {
    statusLine.textContent = 'Last paired as ' + localStorage.paired + '. Only pair again if needed.';
  }
  form.onsubmit = async e => {
    e.preventDefault();
    button.disabled = true;
    statusLine.textContent = 'Connecting…';
    try {
      if (await Notification.requestPermission() !== 'granted') {
        statusLine.textContent = 'Allow Home HQ notifications in iPhone Settings, then try again.';
        return;
      }
      let sub = await registration.pushManager.getSubscription();
      if (!sub) {
        const { publicKey } = await (await fetch('/api/pair')).json();
        if (!publicKey) throw Error();
        const key = Uint8Array.from(atob(publicKey.replaceAll('-', '+').replaceAll('_', '/') + '='), c => c.charCodeAt(0));
        sub = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      }
      const name = form.elements.device.value.trim();
      const res = await fetch('/api/pair', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, code: form.elements.code.value, subscription: sub })
      });
      const result = await res.json();
      if (!result.ok) { statusLine.textContent = result.error; return; }
      localStorage.paired = name;
      form.hidden = true;
      statusLine.textContent = 'Paired as ' + name + '. Tap Done on the frame, then send directions to this phone.';
    } catch {
      statusLine.textContent = 'Could not pair. Check your connection and request a new code on the frame.';
    } finally { button.disabled = false; }
  };
}
setup().catch(() => { statusLine.textContent = 'Could not start. Reopen Home HQ and try again.'; });
