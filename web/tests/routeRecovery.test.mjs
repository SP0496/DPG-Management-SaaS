// Run after npm run build with node --test tests/routeRecovery.test.mjs.
// Set BROWSER_PATH to a Chromium executable if Edge is not installed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const browser = process.env.BROWSER_PATH ||
  (process.platform === 'win32' ? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' : 'chromium');
const dist = new URL('../dist/', import.meta.url);

// Exercise the production router without any API or remote asset requests.
async function visit(failure = '', action = '', path = '/privacy-policy') {
  let documents = 0;
  const server = createServer((req, res) => {
    const url = req.url.split('?')[0];
    res.setHeader('Cache-Control', 'no-store');
    if (url === path) {
      documents++;
      res.setHeader('Content-Type', 'text/html');
      const html = readFileSync(new URL('index.html', dist), 'utf8');
      // Interact at most once, even when the page is reloaded.
      if (documents !== 1 || !action) return res.end(html);
      const target = action === 'retry' ? 'main [role=alert] button' : 'footer a[href="/terms-and-conditions"]';
      return res.end(html + '<script>const tick=setInterval(()=>{' +
        'const el=document.querySelector(' + JSON.stringify(target) + ');' +
        'if(el && document.querySelector("main [role=alert]")){clearInterval(tick);el.click()}' +
        '},50)</script>');
    }
    if (!/^\/assets\/[\w.-]+$/.test(url)) return res.writeHead(404).end();
    res.setHeader('Content-Type', url.endsWith('.js') ? 'application/javascript' : 'text/css');
    if (url.startsWith('/assets/PrivacyPolicyPage-')) {
      if (failure === 'permanent' || (failure === 'once' && documents === 1)) {
        return res.writeHead(404).end();
      }
      if (failure === 'stale') return res.writeHead(410).end();
      if (failure === 'render') {
        return res.end('export function PrivacyPolicyPage(){throw Error("internal fixture error")}');
      }
      if (failure === 'guard') {
        return res.end('export function PrivacyPolicyPage(){return sessionStorage.getItem("allowed") ? "Private content" : "Sign in required"}');
      }
    }
    return res.end(readFileSync(new URL(url.slice(1), dist)));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const { stdout } = await promisify(execFile)(browser, [
      '--headless=new', '--no-first-run', '--disable-extensions', '--disable-background-networking',
      '--user-data-dir=' + mkdtempSync(join(tmpdir(), 'griha-route-')),
      '--virtual-time-budget=3000', '--dump-dom',
      'http://127.0.0.1:' + server.address().port + path,
    ], { windowsHide: true, timeout: 45000 });
    const main = stdout.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)?.[1] ?? '';
    assert.ok(stdout.includes('<nav') && stdout.includes('<footer'), 'navigation shell disappeared');
    return { main, documents };
  } finally {
    server.close();
  }
}

test('loads the real lazy route', async () => {
  assert.match((await visit()).main, /Privacy Policy/);
});
test('a failed download offers recovery without automatic reload', async () => {
  const { main, documents } = await visit('permanent');
  assert.match(main, /role="alert"/);
  assert.match(main, /Reload page/);
  assert.equal(documents, 1);
});
test('manual retry fetches a fresh document and recovers', async () => {
  const { main, documents } = await visit('once', 'retry');
  assert.equal(documents, 2);
  assert.match(main, /Privacy Policy/);
});
test('permanent failure does not start a reload loop', async () => {
  const { main, documents } = await visit('permanent', 'retry');
  assert.equal(documents, 2);
  assert.match(main, /Reload page/);
});
test('a retired chunk has a usable fallback', async () => {
  assert.match((await visit('stale')).main, /Reload page/);
});
test('ordinary component failures are contained without exposing error internals', async () => {
  const { main } = await visit('render');
  assert.match(main, /role="alert"/);
  assert.doesNotMatch(main, /internal fixture error/);
});
test('a working route remains reachable within the same document', async () => {
  const { main, documents } = await visit('permanent', 'navigate');
  assert.equal(documents, 1);
  assert.match(main, /Terms and Conditions/);
});
test('a child access guard retains its decision', async () => {
  const { main } = await visit('guard');
  assert.match(main, /Sign in required/);
  assert.doesNotMatch(main, /Private content/);
});
test('direct login still presents the sign-in form', async () => {
  assert.match((await visit('', '', '/login')).main, /Admin Sign In/);
});
