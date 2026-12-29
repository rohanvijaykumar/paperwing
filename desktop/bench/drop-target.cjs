/**
 * A window that takes files dropped on it, for check-page-drag-real.mjs: it
 * stands in for a folder, an email or another app.
 *   electron bench/drop-target.cjs --at=x,y,width,height [--shot=file.png]
 * It prints one JSON line when it's shown ({ ready }), when files are over
 * it ({ over }) and for each drop ({ files }). --shot: the first time files
 * are over it, a picture of the screen, what's under the pointer included.
 */
'use strict';

const { app, BrowserWindow, desktopCapturer, ipcMain } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const say = (what) => console.log(JSON.stringify(what));
const at = (
  process.argv.find((a) => a.startsWith('--at=')) ?? '--at=0,0,300,300'
)
  .slice(5)
  .split(',')
  .map(Number);
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'pw-drop-')));

// (the page can't read a dropped file's path: its preload can)
const preload = path.join(app.getPath('userData'), 'preload.cjs');
fs.writeFileSync(
  preload,
  `const { ipcRenderer, webUtils } = require('electron');
let over = false;
addEventListener('dragover', (e) => {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'copy';
  if (!over) ipcRenderer.send('say', { over: [...e.dataTransfer.types] });
  over = true;
});
addEventListener('dragleave', () => (over = false));
addEventListener('drop', (e) => {
  e.preventDefault();
  over = false;
  ipcRenderer.send('say', {
    files: [...e.dataTransfer.files].map((f) => webUtils.getPathForFile(f)),
  });
});`
);
let shot = process.argv.find((a) => a.startsWith('--shot='))?.slice(7);
ipcMain.on('say', (_e, what) => {
  say(what);
  if (!what.over || !shot) return;
  const file = shot;
  shot = undefined;
  setTimeout(async () => {
    const [screen] = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: 1600, height: 1000 },
    });
    if (screen) fs.writeFileSync(file, screen.thumbnail.toPNG());
  }, 250);
});

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    x: at[0],
    y: at[1],
    width: at[2],
    height: at[3],
    frame: false,
    show: false,
    alwaysOnTop: true,
    backgroundColor: '#dfe8ff',
    webPreferences: { preload, sandbox: true },
  });
  await win.loadURL('data:text/html,<h1>Drop here</h1>');
  win.setBounds({ x: at[0], y: at[1], width: at[2], height: at[3] });
  // (Paperwing stays the app in front)
  win.showInactive();
  say({ ready: win.getBounds() });
});
app.on('window-all-closed', () => app.quit());
