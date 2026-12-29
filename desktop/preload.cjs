/**
 * Paperwing preload: exposes a minimal, explicit file bridge to the app.
 * Only the top-level app page receives it (tool frames do not).
 */
const { contextBridge, ipcRenderer, webUtils } = require('electron');

/** What an organization turned off (policy.cjs): main.cjs passes them */
const policies = (() => {
  const arg = process.argv.find((a) => a.startsWith('--paperwing-policies='));
  try {
    const value = arg
      ? JSON.parse(
          decodeURIComponent(arg.slice('--paperwing-policies='.length))
        )
      : {};
    return value && typeof value === 'object' ? value : {};
  } catch {
    return {};
  }
})();

contextBridge.exposeInMainWorld('paperwing', {
  platform: process.platform,
  /** The system's languages, the user's first (navigator.language is the
   *  app's own, English: the build carries only that one) */
  languages: (() => {
    try {
      return ipcRenderer.sendSync('paperwing:languages');
    } catch {
      return [];
    }
  })(),
  /** Linux AppImage started without Chromium's sandbox (see main.cjs) */
  unsandboxed: process.argv.includes('--paperwing-unsandboxed'),
  policies: Object.freeze({ ...policies }),
  ready: () => ipcRenderer.invoke('paperwing:ready'),
  setTheme: (pref) => ipcRenderer.invoke('paperwing:set-theme', pref),
  openDialog: () => ipcRenderer.invoke('paperwing:open-dialog'),
  readFile: (path) => ipcRenderer.invoke('paperwing:read-file', path),
  pieces: {
    begin: (target) => ipcRenderer.invoke('paperwing:pieces-begin', target),
    add: (id, piece) => ipcRenderer.invoke('paperwing:pieces-add', id, piece),
    end: (id) => ipcRenderer.invoke('paperwing:pieces-end', id),
    drop: (id) => ipcRenderer.invoke('paperwing:pieces-drop', id),
    read: (id, at, length) =>
      ipcRenderer.invoke('paperwing:pieces-read', id, at, length),
    closeFile: (id) => ipcRenderer.invoke('paperwing:pieces-close', id),
  },
  readPreview: (path) => ipcRenderer.invoke('paperwing:read-preview', path),
  /** Path on disk of a dropped file ('' if it has none, e.g. from a browser) */
  pathForFile: (file) => webUtils.getPathForFile(file),
  allowPath: (path) => ipcRenderer.invoke('paperwing:allow-path', path),
  showInFolder: (path) => ipcRenderer.invoke('paperwing:show-in-folder', path),
  share: {
    abilities: () => ipcRenderer.invoke('paperwing:share-abilities'),
    run: (action, doc, at) =>
      ipcRenderer.invoke('paperwing:share', action, doc, at),
  },
  /** Pages dragged out of the window (drag-out.cjs) */
  dragOut: {
    prepare: (name, data, png, scale) =>
      ipcRenderer.invoke('paperwing:drag-prepare', name, data, png, scale),
    start: (id) => ipcRenderer.invoke('paperwing:drag-start', id),
    discard: (id) => ipcRenderer.invoke('paperwing:drag-discard', id),
  },
  /** A file saved through a dialog (an image, a ZIP): its address, and
   *  whether it was saved (false: cancelled) */
  onDownloadDone: (callback) => {
    const listener = (_e, url, saved) => callback(url, saved);
    ipcRenderer.on('paperwing:download-done', listener);
    return () =>
      ipcRenderer.removeListener('paperwing:download-done', listener);
  },
  /** Where Paperwing can help make itself the default PDF app */
  makeDefaultApp: process.argv.includes('--paperwing-default-app')
    ? () => ipcRenderer.invoke('paperwing:default-app')
    : undefined,
  requests: {
    keep: (id, about, data) =>
      ipcRenderer.invoke('paperwing:request-keep', id, about, data),
    email: (id, mail) =>
      ipcRenderer.invoke('paperwing:request-email', id, mail),
    copy: (id) => ipcRenderer.invoke('paperwing:request-copy', id),
    open: (id, path) => ipcRenderer.invoke('paperwing:request-open', id, path),
    savedAs: (id, path) =>
      ipcRenderer.invoke('paperwing:request-saved-as', id, path),
    saveBeside: (id, doc) =>
      ipcRenderer.invoke('paperwing:request-save-beside', id, doc),
    list: () => ipcRenderer.invoke('paperwing:request-list'),
    delete: (id) => ipcRenderer.invoke('paperwing:request-delete', id),
    clear: () => ipcRenderer.invoke('paperwing:request-clear'),
  },
  fileHash: (path) => ipcRenderer.invoke('paperwing:file-hash', path),
  watchFiles: (paths) => ipcRenderer.invoke('paperwing:watch-files', paths),
  onFileChanged: (callback) => {
    const listener = (_e, path) => callback(path);
    ipcRenderer.on('paperwing:file-changed', listener);
    return () => ipcRenderer.removeListener('paperwing:file-changed', listener);
  },
  clearRecentDocuments: () =>
    ipcRenderer.invoke('paperwing:clear-recent-documents'),
  checkUpdate: () => ipcRenderer.invoke('paperwing:update-check'),
  installUpdate: () => ipcRenderer.invoke('paperwing:update-install'),
  downloadUpdate: () => ipcRenderer.invoke('paperwing:update-download'),
  onUpdateProgress: (callback) => {
    const listener = (_e, info) => callback(info);
    ipcRenderer.on('paperwing:update-progress', listener);
    return () =>
      ipcRenderer.removeListener('paperwing:update-progress', listener);
  },
  onUpdateReady: (callback) => {
    const listener = (_e, info) => callback(info);
    ipcRenderer.on('paperwing:update-ready', listener);
    return () => ipcRenderer.removeListener('paperwing:update-ready', listener);
  },
  onFullScreen: (callback) => {
    const listener = (_e, on) => callback(on);
    ipcRenderer.on('paperwing:full-screen', listener);
    return () => ipcRenderer.removeListener('paperwing:full-screen', listener);
  },
  recovery: {
    save: (id, name, data) =>
      ipcRenderer.invoke('paperwing:recovery-save', id, name, data),
    list: () => ipcRenderer.invoke('paperwing:recovery-list'),
    read: (id) => ipcRenderer.invoke('paperwing:recovery-read', id),
    delete: (id) => ipcRenderer.invoke('paperwing:recovery-delete', id),
  },
  writeFile: (path, data) =>
    ipcRenderer.invoke('paperwing:write-file', path, data),
  saveAs: (name, data, near) =>
    ipcRenderer.invoke('paperwing:save-as', name, data, near),
  pickSave: (name, near) =>
    ipcRenderer.invoke('paperwing:pick-save', name, near),
  printers: () => ipcRenderer.invoke('paperwing:printers'),
  printPages: (data, request) =>
    ipcRenderer.invoke('paperwing:print-pages', data, request),
  htmlToPdf: (html) => ipcRenderer.invoke('paperwing:html-to-pdf', html),
  /** The user manual, in its own window: a page ('tools/compress-pdf',
   *  maybe with '#anchor'), or its start */
  openManual: (page) => ipcRenderer.invoke('paperwing:open-manual', page),
  /** The manual as a PDF: saved where the user chooses, then opened */
  saveManualPdf: () => ipcRenderer.invoke('paperwing:save-manual-pdf'),
  certs: {
    list: () => ipcRenderer.invoke('paperwing:certs-list'),
    sign: (id, hash, alg) =>
      ipcRenderer.invoke('paperwing:certs-sign', id, hash, alg),
    roots: () => ipcRenderer.invoke('paperwing:certs-roots'),
    fetch: (url, init) =>
      ipcRenderer.invoke('paperwing:certs-fetch', url, init),
    saveId: (name, data) =>
      ipcRenderer.invoke('paperwing:certs-save-id', name, data),
  },
  timestampServers: {
    set: (login) => ipcRenderer.invoke('paperwing:tsa-login-set', login),
    get: (url) => ipcRenderer.invoke('paperwing:tsa-login-get', url),
    forget: (url) => ipcRenderer.invoke('paperwing:tsa-login-forget', url),
    status: (url) => ipcRenderer.invoke('paperwing:tsa-status', url),
    canRemember: () => ipcRenderer.invoke('paperwing:tsa-can-remember'),
  },
  scanners: () => ipcRenderer.invoke('paperwing:scanners'),
  addScanner: (address) => ipcRenderer.invoke('paperwing:scanner-add', address),
  scannerCaps: (id) => ipcRenderer.invoke('paperwing:scanner-caps', id),
  scanPreview: (id, options) =>
    ipcRenderer.invoke('paperwing:scan-preview', id, options),
  scan: (id, options) => ipcRenderer.invoke('paperwing:scan', id, options),
  cancelScan: () => ipcRenderer.invoke('paperwing:scan-cancel'),
  onScanPage: (callback) => {
    const listener = (_e, data, info) => callback(data, info);
    ipcRenderer.on('paperwing:scan-page', listener);
    return () => ipcRenderer.removeListener('paperwing:scan-page', listener);
  },
  onScanStatus: (callback) => {
    const listener = (_e, message) => callback(message);
    ipcRenderer.on('paperwing:scan-status', listener);
    return () => ipcRenderer.removeListener('paperwing:scan-status', listener);
  },
  watchScanFolder: (dir) => ipcRenderer.invoke('paperwing:scan-watch', dir),
  onScanImport: (callback) => {
    const listener = (_e, file) => callback(file);
    ipcRenderer.on('paperwing:scan-import', listener);
    return () => ipcRenderer.removeListener('paperwing:scan-import', listener);
  },
  chooseFolder: (title) => ipcRenderer.invoke('paperwing:choose-folder', title),
  saveFiles: (dir, files) =>
    ipcRenderer.invoke('paperwing:save-files', dir, files),
  /** Batch actions' files and folders (batch.cjs) */
  batch: {
    pickFiles: () => ipcRenderer.invoke('paperwing:batch-pick-files'),
    pickFolder: (purpose) =>
      ipcRenderer.invoke('paperwing:batch-pick-folder', purpose),
    listFolder: (dir, subfolders) =>
      ipcRenderer.invoke('paperwing:batch-list-folder', dir, subfolders),
    checkFiles: (paths) =>
      ipcRenderer.invoke('paperwing:batch-check-files', paths),
    read: (path) => ipcRenderer.invoke('paperwing:batch-read', path),
    beside: (paths) => ipcRenderer.invoke('paperwing:batch-beside', paths),
    canSave: (dir) => ipcRenderer.invoke('paperwing:batch-can-save', dir),
    runStart: (opts) => ipcRenderer.invoke('paperwing:batch-run-start', opts),
    runEnd: (token) => ipcRenderer.invoke('paperwing:batch-run-end', token),
    write: (dir, name, data, overwrite, token) =>
      ipcRenderer.invoke(
        'paperwing:batch-write',
        dir,
        name,
        data,
        overwrite,
        token
      ),
    zipOpen: (dir, name) =>
      ipcRenderer.invoke('paperwing:batch-zip-open', dir, name),
    zipAdd: (id, data) =>
      ipcRenderer.invoke('paperwing:batch-zip-add', id, data),
    zipClose: (id, keep, overwrite, token) =>
      ipcRenderer.invoke(
        'paperwing:batch-zip-close',
        id,
        keep,
        overwrite,
        token
      ),
    keep: (use) => ipcRenderer.invoke('paperwing:batch-keep', use),
    show: (path) => ipcRenderer.invoke('paperwing:batch-show', path),
  },

  report: {
    details: () => ipcRenderer.invoke('paperwing:report-details'),
    capture: () => ipcRenderer.invoke('paperwing:report-capture'),
    startRecording: () => ipcRenderer.invoke('paperwing:report-record-start'),
    stopRecording: () => ipcRenderer.invoke('paperwing:report-record-stop'),
    send: (input, files) =>
      ipcRenderer.invoke('paperwing:report-send', input, files),
    cancel: () => ipcRenderer.invoke('paperwing:report-cancel'),
    outbox: () => ipcRenderer.invoke('paperwing:report-outbox'),
    sendOutbox: () => ipcRenderer.invoke('paperwing:report-outbox-send'),
    discardOutbox: (id) =>
      ipcRenderer.invoke('paperwing:report-outbox-discard', id),
    history: () => ipcRenderer.invoke('paperwing:report-history'),
    forget: (reportId) =>
      ipcRenderer.invoke('paperwing:report-forget', reportId),
    markSeen: (reportId) =>
      ipcRenderer.invoke('paperwing:report-seen', reportId),
    reply: (reportId, text) =>
      ipcRenderer.invoke('paperwing:report-reply', reportId, text),
    markNotified: (reportIds) =>
      ipcRenderer.invoke('paperwing:report-notified', reportIds),
    status: (numbers) => ipcRenderer.invoke('paperwing:report-status', numbers),
    search: (q) => ipcRenderer.invoke('paperwing:report-search', q),
    saveFiles: (files) =>
      ipcRenderer.invoke('paperwing:report-save-files', files),
    lastCrash: () => ipcRenderer.invoke('paperwing:report-last-crash'),
    onFrame: (callback) => {
      const listener = (_e, frame) => callback(frame);
      ipcRenderer.on('paperwing:report-frame', listener);
      return () =>
        ipcRenderer.removeListener('paperwing:report-frame', listener);
    },
    onRecordingStopped: (callback) => {
      const listener = (_e, info) => callback(info);
      ipcRenderer.on('paperwing:report-recording-stopped', listener);
      return () =>
        ipcRenderer.removeListener(
          'paperwing:report-recording-stopped',
          listener
        );
    },
    onProgress: (callback) => {
      const listener = (_e, fraction) => callback(fraction);
      ipcRenderer.on('paperwing:report-progress', listener);
      return () =>
        ipcRenderer.removeListener('paperwing:report-progress', listener);
    },
    onSent: (callback) => {
      const listener = (_e, result) => callback(result);
      ipcRenderer.on('paperwing:report-sent', listener);
      return () =>
        ipcRenderer.removeListener('paperwing:report-sent', listener);
    },
  },
  keepStorage: () => ipcRenderer.send('paperwing:keep-storage'),
  confirmClose: () => ipcRenderer.invoke('paperwing:confirm-close'),
  cancelClose: () => ipcRenderer.invoke('paperwing:cancel-close'),
  requestClose: () => ipcRenderer.invoke('paperwing:request-close'),
  requestQuit: () => ipcRenderer.invoke('paperwing:request-quit'),
  onCloseRequested: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('paperwing:close-requested', listener);
    return () =>
      ipcRenderer.removeListener('paperwing:close-requested', listener);
  },
  onMenuCommand: (callback) => {
    const listener = (_e, command) => callback(command);
    ipcRenderer.on('paperwing:menu', listener);
    return () => ipcRenderer.removeListener('paperwing:menu', listener);
  },
  onEngineProgress: (callback) => {
    const listener = (_e, progress) => callback(progress);
    ipcRenderer.on('paperwing:engine-progress', listener);
    return () =>
      ipcRenderer.removeListener('paperwing:engine-progress', listener);
  },
  onOpenFile: (callback) => {
    const listener = (_e, file) => callback(file);
    ipcRenderer.on('paperwing:open-file', listener);
    return () => ipcRenderer.removeListener('paperwing:open-file', listener);
  },
});
