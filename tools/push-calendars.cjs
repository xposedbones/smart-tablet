// Sends the calendars in secrets.txt ("Name=https://…ics", one per line) to the Worker.
// Usage: node tools/push-calendars.cjs      (then the frame picks them up within ~15 min)
const fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const root = path.join(__dirname, '..');
const lines = fs.readFileSync([process.env.SECRETS_FILE, path.join(__dirname, '..', 'secrets.txt'), path.join(__dirname, '..', '..', 'secrets.txt')].find((f) => f && fs.existsSync(f)), 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).map(l => l.trim()).filter(l => l && !/^(LIFX|TICKTICK_\w+)=/i.test(l));
const bad = lines.findIndex(l => !/^[^=<>"&]+=https:\/\/\S+$/.test(l));
if (!lines.length || bad >= 0) { console.error('secrets.txt line ' + (bad + 1) + ' is not Name=https://…'); process.exit(1); }
execSync('npx wrangler secret put ICS_URLS', { cwd: path.join(root, 'repo', 'dashboard'), input: lines.join('\n'), stdio: ['pipe', 'inherit', 'inherit'] });
console.log('Calendars sent:', lines.map(l => l.split('=')[0]).join(', '));
