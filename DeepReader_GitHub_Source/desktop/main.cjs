const { app, BrowserWindow, session, dialog, Menu } = require('electron');
const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

const port = 18765; // stable origin preserves Chromium localStorage between launches
const origin = `http://127.0.0.1:${port}`;
const secret = randomBytes(32).toString('hex');
let child, mainWindow, log, closing = false, exited = false;
app.setName('DeepReader');
const profile = path.join(app.getPath('appData'), 'DeepReader');
fs.mkdirSync(profile, { recursive: true });
app.setPath('userData', profile);
const primary = app.requestSingleInstanceLock();
if (!primary) app.quit();
else {
  app.on('second-instance', () => { if (mainWindow && !mainWindow.isDestroyed()) { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.focus(); } });
  app.whenReady().then(start).catch(fatal);
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', event => {
    if (closing || !child || exited) return;
    event.preventDefault(); closing = true;
    try { child.stdin.end(); } catch (_) {}
    const timer = setTimeout(() => { if (!exited) child.kill(); app.quit(); }, 4500);
    child.once('exit', () => { clearTimeout(timer); app.quit(); });
  });
}
function fatal(error) {
  if (closing) return;
  dialog.showErrorBox('DeepReader could not start', `${error.message || error}\n\nIf another process uses port ${port}, stop it first.\nLogs: ${path.join(app.getPath('userData'), 'backend.log')}`);
  app.quit();
}
function probe() {
  return new Promise(resolve => {
    const req = http.get(`${origin}/health`, { headers: { 'X-DeepReader-Token': secret }, timeout: 1000 }, res => {
      res.resume(); resolve(res.statusCode === 200);
    });
    req.on('error', () => resolve(false)); req.on('timeout', () => { req.destroy(); resolve(false); });
  });
}
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function start() {
  const root = app.isPackaged ? process.resourcesPath : path.join(__dirname, 'build');
  const executable = path.join(root, 'backend', 'DeepReaderBackend.exe');
  const staticDir = path.join(root, 'frontend');
  if (!fs.existsSync(executable) || !fs.existsSync(path.join(staticDir, 'index.html'))) throw new Error('Missing production files. Run Build-DeepReader.ps1 first.');
  const userData = app.getPath('userData');
  const dataDir = path.join(userData, 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  log = fs.createWriteStream(path.join(userData, 'backend.log'), { flags: 'w' });
  log.on('error', () => {});
  child = spawn(executable, [], { cwd: dataDir, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, DEEPREADER_SESSION_TOKEN: secret, DEEPREADER_DATA_DIR: dataDir, DEEPREADER_STATIC_DIR: staticDir, DEEPREADER_PORT: String(port), PYTHONUNBUFFERED: '1' } });
  child.stdin.on('error', () => {});
  child.stdout.pipe(log, { end: false }); child.stderr.pipe(log, { end: false });
  let launchError, listenerBound = false, startupBuffer = '';
  child.stdout.on('data', chunk => {
    if (listenerBound) return;
    startupBuffer = (startupBuffer + chunk.toString('utf8')).slice(-4096);
    if (startupBuffer.includes('DEEPREADER_LISTENER_BOUND')) listenerBound = true;
  });
  child.once('error', error => { launchError = error; exited = true; log.end(); });
  child.once('exit', code => { exited = true; log.end(); if (mainWindow && !closing) fatal(new Error(`Backend stopped (exit ${code}).`)); });
  let ready = false;
  for (let attempt = 0; attempt < 120 && !exited; attempt++) { if (listenerBound && await probe()) { ready = true; break; } await sleep(500); }
  if (!ready || exited) throw launchError || new Error('Backend failed its startup health check. Check the log and port availability.');
  const ses = session.fromPartition('persist:deepreader');
  // Only requests from this dedicated Electron session to the exact loopback origin receive the token.
  ses.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (details, callback) => {
    callback({ cancel: new URL(details.url).origin !== origin });
  });
  ses.webRequest.onBeforeSendHeaders({ urls: ['http://127.0.0.1/*'] }, (details, callback) => {
    if (new URL(details.url).origin !== origin) return callback({});
    const headers = { ...details.requestHeaders };
    for (const name of Object.keys(headers)) if (name.toLowerCase() === 'x-deepreader-token') delete headers[name];
    headers['X-DeepReader-Token'] = secret;
    callback({ requestHeaders: headers });
  });
  ses.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  ses.setPermissionCheckHandler(() => false);
  const prefs = { session: ses, nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true, webviewTag: false };
  const safeURL = value => { try { return new URL(value).origin === origin; } catch { return false; } };
  const isPDF = value => { try { const u = new URL(value); return safeURL(value) && /^\/library\/[^/]+\/pdf$/.test(u.pathname); } catch { return false; } };
  function secureWindow(win) {
    win.webContents.on('will-navigate', (event, url) => { if (!safeURL(url)) event.preventDefault(); });
    win.webContents.on('will-redirect', (event, url) => { if (!safeURL(url)) event.preventDefault(); });
    win.webContents.setWindowOpenHandler(({ url }) => isPDF(url) ? { action: 'allow', overrideBrowserWindowOptions: { webPreferences: prefs, autoHideMenuBar: true } } : { action: 'deny' });
    win.webContents.on('did-create-window', secureWindow);
  }
  Menu.setApplicationMenu(null);
  mainWindow = new BrowserWindow({ title: 'DeepReader', width: 1450, height: 950, minWidth: 850, minHeight: 600, show: false, webPreferences: prefs });
  secureWindow(mainWindow);
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('closed', () => { mainWindow = null; app.quit(); });
  await mainWindow.loadURL(`${origin}/app/`);
}
