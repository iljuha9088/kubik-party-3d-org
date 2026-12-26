const { app, BrowserWindow, dialog } = require('electron');
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');

let server = null;
let win = null;
let shuttingDown = false;
const GAME_URL = 'http://127.0.0.1:3000';

function waitForServer(timeoutMs = 15000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      if (shuttingDown) return reject(new Error('Запуск игры отменён'));
      const req = http.get(GAME_URL, (res) => {
        res.resume();
        if (res.statusCode >= 200 && res.statusCode < 400) return resolve();
        retry();
      });
      req.setTimeout(1000, () => req.destroy());
      req.on('error', retry);
    };
    const retry = () => {
      if (Date.now() - started > timeoutMs) {
        reject(new Error('Игровой сервер не ответил на порту 3000. Возможно, порт занят другой программой.'));
      } else {
        setTimeout(check, 250);
      }
    };
    check();
  });
}

function showStartupError(error) {
  dialog.showErrorBox('Не удалось запустить Кубик Party 3D',
    `${error.message}\n\nЗакрой другие копии игры и попробуй запустить её снова.`);
  app.quit();
}

async function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    show: false,
    backgroundColor: '#101820',
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false }
  });
  win.once('ready-to-show', () => win && win.show());
  win.on('closed', () => { win = null; });
  try {
    await win.loadURL(GAME_URL);
  } catch (error) {
    showStartupError(new Error(`Не удалось открыть игровую страницу: ${error.message}`));
  }
}

app.whenReady().then(async () => {
  // Electron's executable must be explicitly switched to Node mode when it runs server.js.
  server = spawn(process.execPath, [path.join(__dirname, 'server.js')], {
    cwd: __dirname,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    stdio: 'ignore',
    windowsHide: true
  });
  server.once('error', (error) => showStartupError(error));
  server.once('exit', (code) => {
    if (!shuttingDown && code !== 0 && !win) {
      showStartupError(new Error(`Игровой сервер завершился с кодом ${code}.`));
    }
  });
  try {
    await waitForServer();
    if (!shuttingDown) await createWindow();
  } catch (error) {
    if (!shuttingDown) showStartupError(error);
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
app.on('before-quit', () => {
  shuttingDown = true;
  if (server && !server.killed) server.kill();
});
