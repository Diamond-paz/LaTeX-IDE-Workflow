/* Runs the real reader scripts and styles in a headless Chrome or Edge, with
   input sent through the browser's own input pipeline (key repeat, pen hover,
   button masks). The PDF.js objects the scripts talk to are small stand-ins.
   Tests skip when no browser is installed; set CHROME_PATH to choose one. */
'use strict';

const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const THEMES_DIR = path.resolve(__dirname, '..', '..', 'pdf-themes');
const PORT_IN_VIEWER = 'const INK_WS_PORT = 41937';

function findBrowser() {
  const roots = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean);
  const list = [
    process.env.CHROME_PATH,
    ...roots.map((r) => path.join(r, 'Google', 'Chrome', 'Application', 'chrome.exe')),
    ...roots.map((r) => path.join(r, 'Microsoft', 'Edge', 'Application', 'msedge.exe')),
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ];
  return list.find((p) => p && fs.existsSync(p)) || null;
}

const PAGE = `<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0;height:100%;overflow:hidden}
#toolbarContainer{height:32px}#toolbarViewerRight{display:flex;justify-content:flex-end}
#viewerContainer{position:absolute;inset:32px 0 0 0;overflow:auto;outline:none}
.pdfViewer .page{position:relative;width:600px;height:800px;margin:10px auto;background:#fff}</style>
<link rel="stylesheet" href="/doq-themes.css"><link rel="stylesheet" href="/doq-ink.css"></head><body>
<div id="toolbarContainer"><button id="viewsManagerToggleButton" onclick="window.sidebarClicks = (window.sidebarClicks || 0) + 1"></button><div id="toolbarViewerRight"></div></div>
<input id="field" style="position:fixed;left:0;top:0;width:60px;z-index:5">
<div id="viewerContainer" tabindex="-1"><div class="pdfViewer">
${[1, 2, 3, 4, 5].map((n) => `<div class="page" data-page-number="${n}"></div>`).join('')}
</div></div><script>
const tools = { activeTool: 1, switchTool(t) { this.activeTool = t; } };
window.PDFViewerApplication = {
  initializedPromise: Promise.resolve(), pdfCursorTools: tools,
  eventBus: { handlers: {}, on(name, handler) { (this.handlers[name] ||= []).push(handler); }, off() {}, dispatch() {} },
  pdfViewer: { currentScale: 1, currentPageNumber: 1, pagesCount: 5, _pages: [], container: document.getElementById('viewerContainer'), getPageView() { return null; } },
};
</script><script type="module" src="/doq-themes.js"></script><script type="module" src="/doq-ink.js"></script>
<script type="module" src="/doq-stylus.js"></script></body></html>`;

/**
 * Start the page and return input and state helpers. Everything closes with the test.
 * With `ink`, the port of an ink server and the uri of a PDF, the page shows and saves the ink of that PDF.
 */
async function openViewer(t, { ink } = {}) {
  const exe = findBrowser();
  if (!exe) {
    t.skip('no Chrome or Edge found');
    return null;
  }
  const web = http.createServer((req, res) => {
    const name = req.url.split('?')[0].slice(1);
    if (/^doq-[a-z]+\.(js|css)$/.test(name)) {
      let text = fs.readFileSync(path.join(process.env.READER_SRC || THEMES_DIR, name), 'utf8');
      // Never reach a running ink service: most tests are only about input.
      if (name === 'doq-ink.js') {
        if (!text.includes(PORT_IN_VIEWER)) throw new Error('ink port line changed');
        text = text.replace(PORT_IN_VIEWER, `const INK_WS_PORT = ${ink ? ink.port : 9}`);
      }
      res.setHeader('Content-Type', name.endsWith('.js') ? 'text/javascript' : 'text/css');
      res.end(text);
    } else if (name === 'viewer.html') {
      res.setHeader('Content-Type', 'text/html');
      res.end(PAGE);
    } else {
      res.statusCode = 404;
      res.end();
    }
  });
  await new Promise((r) => web.listen(0, '127.0.0.1', r));

  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'viewer-test-'));
  const proc = spawn(exe, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
    '--window-size=1000,800', `--user-data-dir=${profile}`, '--remote-debugging-pipe', 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });

  let nextId = 0;
  const waiting = new Map();
  const errors = [];
  let buffered = '';
  proc.stdio[4].setEncoding('utf8');
  proc.stdio[4].on('data', (chunk) => {
    const parts = (buffered + chunk).split('\0');
    buffered = parts.pop();
    for (const part of parts) {
      const msg = JSON.parse(part);
      if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
      const w = waiting.get(msg.id);
      if (!w) continue;
      waiting.delete(msg.id);
      if (msg.error) w.reject(new Error(msg.error.message));
      else w.resolve(msg.result);
    }
  });
  proc.stdio[3].on('error', () => {});
  proc.stdio[4].on('error', () => {});
  let sessionId;
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextId;
    waiting.set(id, { resolve, reject });
    proc.stdio[3].write(`${JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })}\0`);
  });

  t.after(async () => {
    const gone = new Promise((r) => proc.once('exit', r));
    sessionId = undefined;
    send('Browser.close').catch(() => {});
    await Promise.race([gone, new Promise((r) => setTimeout(r, 4000))]);
    if (proc.exitCode === null) proc.kill();
    web.close();
    web.closeAllConnections?.();
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  });

  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  sessionId = (await send('Target.attachToTarget', { targetId, flatten: true })).sessionId;
  await send('Runtime.enable');
  await send('Page.enable');
  const file = ink ? `?file=pdf..${Buffer.from(encodeURIComponent(ink.uri)).toString('base64url')}` : '';
  await send('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/viewer.html${file}` });

  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  for (let i = 0; ; i++) {
    if (await evaluate('Boolean(window.__doqInkApi && window.__doqNavApi)').catch(() => false)) break;
    if (i > 200) throw new Error(`viewer did not start: ${errors.join('; ')}`);
    await new Promise((r) => setTimeout(r, 25));
  }
  // The theme, the toolbar and the tooltips follow a little later, on a busy computer noticeably so.
  await evaluate(`new Promise((resolve, reject) => {
    const root = document.documentElement, start = performance.now();
    let last = start;
    const watch = new MutationObserver(() => { last = performance.now(); });
    watch.observe(root, { subtree: true, childList: true, attributes: true });
    const timer = setInterval(() => {
      const now = performance.now(), ready = root.hasAttribute('data-doq-theme') && now - last > 600;
      if (!ready && now - start < 15000) return;
      clearInterval(timer);
      watch.disconnect();
      if (ready) resolve(true); else reject(new Error('the viewer does not come to rest'));
    }, 50);
  })`);

  const KEYS = { e: ['e', 'KeyE', 69], p: ['p', 'KeyP', 80], t: ['t', 'KeyT', 84], h: ['h', 'KeyH', 72], space: [' ', 'Space', 32], Control: ['Control', 'ControlLeft', 17], Alt: ['Alt', 'AltLeft', 18], x: ['x', 'KeyX', 88], c: ['c', 'KeyC', 67], b: ['b', 'KeyB', 66], Escape: ['Escape', 'Escape', 27] };
  const key = (type, name, extra = {}) => {
    const [k, code, vk] = KEYS[name];
    return send('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, ...extra });
  };
  const pointer = (type, x, y, { button = 'none', buttons = 0, pen = false, force = buttons & 1 ? 0.5 : 0, modifiers = 0 } = {}) =>
    send('Input.dispatchMouseEvent', { type, x, y, button, buttons, clickCount: button === 'none' ? 0 : 1, pointerType: pen ? 'pen' : 'mouse', force, modifiers });

  return {
    evaluate,
    errors,
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    keyDown: (name, extra) => key('rawKeyDown', name, extra),
    keyRepeat: (name) => key('rawKeyDown', name, { autoRepeat: true }),
    keyUp: (name, extra) => key('keyUp', name, extra),
    move: (x, y, o) => pointer('mouseMoved', x, y, o),
    down: (x, y, o) => pointer('mousePressed', x, y, { button: 'left', buttons: 1, ...o }),
    up: (x, y, o) => pointer('mouseReleased', x, y, { button: 'left', buttons: 0, ...o }),
    /** Two animation frames, so queued cursor and scroll updates have been applied. */
    frames: () => evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))'),
    screenshot: async () => Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'),
    state: () => evaluate(`(() => { const r = document.documentElement, c = document.getElementById('viewerContainer'), s = window.__doqInkApi.getActiveState();
      return { ink: s.inkModeActive, tool: s.currentTool, shownTool: r.getAttribute('data-doq-ink-tool'), tempEraser: r.getAttribute('data-doq-temp-eraser') === 'true',
        popover: r.getAttribute('data-doq-pen-popover-open') === 'true', spacePan: r.getAttribute('data-doq-space-pan') === 'true',
        grabbing: r.classList.contains('doq-hand-grabbing'), zooming: r.classList.contains('doq-middle-zooming'),
        scrollX: c.scrollLeft, scrollY: c.scrollTop, cursorTool: PDFViewerApplication.pdfCursorTools.activeTool }; })()`),
  };
}

module.exports = { openViewer };
