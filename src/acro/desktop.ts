/**
 * Bridge to the Electron shell (desktop/preload.cjs). Undefined when the app
 * runs in a normal browser, where the File System Access API is used instead.
 */

/** Share ▸ email (attached), sheet (the system's sharing), copy (the
 *  file on the clipboard), reveal (in File Explorer / Finder) */
export type ShareAction = 'email' | 'sheet' | 'copy' | 'reveal';
export interface ShareAbilities {
  sheet: boolean;
  copy: boolean;
  email: boolean;
}
export interface ShareResult {
  ok: boolean;
  /** Why not: no-mail-app, no-share-sheet, no-helper, clipboard-busy… */
  code?: string;
  /** How the email went: mapi / app (attached), mailto (PDF copied, to
   *  paste into it) */
  via?: 'mapi' | 'app' | 'mailto';
  cancelled?: boolean;
  /** (mailto) the PDF was copied to paste */
  copied?: boolean;
  /** (a signature request) the email app took only the PDF: the message
   *  is copied to paste */
  messageCopied?: boolean;
  /** The file shared */
  file?: string;
}

/** A PDF sent to be signed, whose copy is kept (desktop/requests.cjs) */
export interface SentRequest {
  id: string;
  /** The PDF's name */
  name: string;
  /** Who it went to ('' if no address was given) */
  to: string;
  /** ISO */
  sent: string;
}

/** A file the shell read: its bytes, or, for a large one, what to read it
 *  by, a piece at a time (pieces.ts) */
export type DiskContents = Uint8Array | { id: string; size: number };

/** Contents for the shell: the bytes, or, for a large document, the name of
 *  the file it was put in, a piece at a time (pieces.ts) */
export type Handed = Uint8Array | { staged: string };

export interface DesktopFile {
  path: string;
  name: string;
  data: DiskContents;
}

export interface Printer {
  name: string;
  displayName: string;
  isDefault: boolean;
}

export type PrintRequest =
  | {
      destination: 'printer';
      printer: string;
      copies: number;
      color: boolean;
      duplex: 'simplex' | 'longEdge' | 'shortEdge';
      /** The paper the sheets were laid out for, in points (portrait) */
      paper?: { width: number; height: number };
      /** Every sheet is landscape */
      landscape?: boolean;
    }
  | { destination: 'pdf'; name: string };

export interface PrintResult {
  ok: boolean;
  /** Save as PDF: the user closed the save dialog */
  cancelled?: boolean;
  error?: 'busy' | 'no-printers' | 'printer-missing' | 'invalid' | 'failed';
  message?: string;
}

/** A certificate the certificate helper found (Windows store, smart card,
 *  Keychain); see desktop/certs.cjs */
export interface InstalledCert {
  id: string;
  source: 'windows-store' | 'smart-card' | 'keychain' | 'token';
  provider: string;
  /** base64 DER */
  certDer: string;
  chainDer: string[];
  hasPrivateKey: boolean;
  keyAlg: 'rsa' | 'ec' | null;
  keyBits: number;
  curve: 'P-256' | 'P-384' | 'P-521' | null;
}

export type CertError =
  | 'cancelled'
  | 'wrong-pin'
  | 'pin-blocked'
  | 'card-removed'
  | 'key-unusable'
  | 'failed'
  | 'timeout'
  | 'no-helper';

export interface CertsBridge {
  list(): Promise<{ ok: boolean; error?: CertError; certs: InstalledCert[] }>;
  /** Signs a digest (base64) with the certificate's key */
  sign(
    id: string,
    hash: string,
    alg: 'sha256' | 'sha384'
  ): Promise<{ ok: boolean; sig?: string; error?: CertError }>;
  /** The system's trusted root certificates (base64 DER) */
  roots(): Promise<{ ok: boolean; certs: string[] }>;
  /** A request to a timestamp or certificate server */
  fetch(
    url: string,
    init: { method: 'GET' | 'POST'; contentType?: string; body?: Uint8Array }
  ): Promise<{
    status: number;
    contentType?: string;
    body?: Uint8Array;
    error?: string;
  }>;
  /** Save a new Digital ID file (.pfx) where the user chooses */
  saveId?(name: string, data: Uint8Array): Promise<boolean>;
}

/** A custom timestamp server and its login, as the page may know it (the
 *  password stays in the main process: desktop/tsa-logins.cjs) */
export interface TimestampServer {
  url: string;
  username: string;
  hasPassword: boolean;
  remembered: boolean;
}

export interface TimestampServersBridge {
  /** Use this server (and login) from now on; a blank password keeps the
   *  saved one for the same username */
  set(login: {
    url: string;
    username: string;
    password: string | null;
    remember: boolean;
    allowHttp: boolean;
  }): Promise<
    | (TimestampServer & { ok: true; notRemembered?: boolean })
    | { ok: false; error: string; needsPassword?: boolean }
  >;
  get(url: string): Promise<TimestampServer | null>;
  forget(url: string): Promise<boolean>;
  /** How the server last answered: an HTTP status, 'redirect' or
   *  'unreachable' (null: not asked yet) */
  status(url: string): Promise<number | 'redirect' | 'unreachable' | null>;
  /** Whether the system can encrypt a saved password */
  canRemember(): Promise<boolean>;
}

/** How a scanner is reached (desktop/scan.cjs) */
export type ScanDriver = 'twain' | 'wia' | 'escl' | 'twain32' | 'wia1' | 'ica';

/** One way to reach a scanner (Options ▸ Driver) */
export interface ScanDevice {
  /** "<driver>:<the helper's id>" */
  id: string;
  driver: ScanDriver;
  label: string;
  name: string;
}

/** One physical scanner, however many drivers reach it (best first) */
export interface Scanner {
  key: string;
  name: string;
  make: string;
  model: string;
  connection: 'usb' | 'network' | 'unknown';
  devices: ScanDevice[];
}

export interface ScanRange {
  min: number;
  max: number;
  step: number;
  default: number;
}

/** What a scanner's flatbed or document feeder can do (sizes in inches) */
export interface ScanSource {
  id: 'flatbed' | 'feeder';
  /** Both sides in one pass (a feeder) */
  duplex: boolean;
  resolutions: number[];
  /** Set when any resolution in a range works (a custom value) */
  resolutionRange: ScanRange | null;
  colors: ('color' | 'gray' | 'bw')[];
  maxWidth: number;
  maxHeight: number;
  minWidth: number;
  minHeight: number;
  canPreview: boolean;
  paperSizes: { name: string; width: number; height: number }[];
  autoSize: boolean;
  autoDeskew: boolean;
  autoCrop: boolean;
  blankPageSkip: boolean;
  doubleFeed: boolean;
  invert: boolean;
  brightness: ScanRange | null;
  contrast: ScanRange | null;
  threshold: ScanRange | null;
  /** The scanner's own sharpening (network scanners) */
  sharpen: ScanRange | null;
  feederLoaded: boolean | null;
}

export interface ScanCaps {
  driver: ScanDriver;
  /** It has a window of its own (TWAIN, WIA) */
  nativeUi: boolean;
  sources: ScanSource[];
}

/** What the scanner is asked for (the contract's scan options; absent:
 *  the scanner's default) */
export interface ScanRequest {
  source: 'flatbed' | 'feeder';
  duplex: boolean;
  color: 'color' | 'gray' | 'bw';
  dpi: number;
  area?: { x: number; y: number; width: number; height: number };
  paper?: { width: number; height: number } | 'auto';
  brightness?: number;
  contrast?: number;
  threshold?: number;
  sharpen?: number;
  autoDeskew?: boolean;
  blankPageSkip?: boolean;
  doubleFeedStop?: boolean;
  invert?: boolean;
  nativeUi?: boolean;
  transfer?: 'native' | 'memory';
  /** Seconds a slow network scanner gets */
  timeout?: number;
}

export type ScanError =
  | 'no-scanner'
  | 'offline'
  | 'busy'
  | 'paper-jam'
  | 'feeder-empty'
  | 'double-feed'
  | 'cover-open'
  | 'unsupported'
  | 'blocked'
  | 'invalid'
  | 'failed';

export interface ScanResult {
  ok: boolean;
  pages?: number;
  /** Stopped by Cancel (the pages before it came) */
  cancelled?: boolean;
  error?: ScanError;
  message?: string;
}

/** A page as the scanner sent it */
export interface ScanPageInfo {
  index: number;
  dpi: number;
  /** Pixels */
  width?: number;
  height?: number;
  side: 'front' | 'back';
  mime: string;
  /** A picture nothing can open (a JPEG with no height, #55) */
  unreadable?: boolean;
}

/** A file a scanner's own app saved in the watched folder */
export interface ScanImport {
  name: string;
  path: string;
  data: Uint8Array;
  mime: string;
}

/** A frame of a screen recording (desktop/report.cjs) */
export interface ReportFrame {
  /** Milliseconds since recording started */
  t: number;
  /** A new picture of the page, if it repainted since the last frame */
  jpeg: Uint8Array | null;
  width: number | null;
  height: number | null;
  /** The page's size in CSS pixels (the cursor and clicks are in these) */
  viewWidth: number;
  viewHeight: number;
  cursor: { x: number; y: number } | null;
  clicks: { x: number; y: number }[];
}

export type ReportSendResult =
  | {
      ok: true;
      issue: number;
      url: string;
      reportId: string;
      comment?: boolean;
    }
  | {
      ok: false;
      kind: 'limit' | 'paused' | 'rejected' | 'offline' | 'cancelled';
      error?: string;
      retryAfter?: number | null;
      /** Saved in the outbox, to send when the connection is back */
      queued?: boolean;
    };

export interface SentReport {
  issue: number;
  url: string;
  reportId: string;
  comment: boolean;
  summary: string;
  category: string;
  sentAt: number;
  /** The maintainer's replies, oldest first, as last read (none yet:
   *  never read, the online check is off or the relay is older) */
  replies?: import('./report/logic').ReportReply[];
  /** This many older replies are only on GitHub */
  olderReplies?: number;
  /** Earlier comments weren't read: replies may be on GitHub too */
  earlierOnGithub?: boolean;
  /** The issue is no longer on GitHub (deleted): the replies are as they
   *  were */
  gone?: boolean;
  /** When GitHub says a "Same problem" comment was posted */
  commentedAt?: string;
  /** Replies (ids) the user has seen in My reports */
  seen?: number[];
  /** Replies (ids) the app has told the user about */
  notified?: number[];
  /** The reporter's own replies, sent from My reports, oldest first */
  mine?: MyReply[];
  /** The report can be replied to from the app (sent from 2.2 on: the
   *  relay gave it a reply token, which stays in the main process) */
  canReply?: boolean;
}

/** A reply the reporter sent from My reports */
export interface MyReply {
  id: number;
  createdAt: string;
  text: string;
  url: string | null;
}

export type ReplySendResult =
  | { ok: true; reply: MyReply }
  | {
      ok: false;
      kind: 'limit' | 'paused' | 'rejected' | 'offline';
      error?: string;
      retryAfter?: number | null;
      /** The issue takes no more replies (closed long ago, or locked) */
      closed?: boolean;
      /** The issue is no longer on GitHub */
      gone?: boolean;
    };

export interface WaitingReport {
  id: string;
  summary: string;
  category: string;
  savedAt: number;
  /** The relay turned it down (it can't go as it is) */
  failed: string | null;
}

/** Report a problem (desktop/report.cjs) */
export interface ReportBridge {
  details(): Promise<{
    version: string;
    install: string;
    system: string;
    display: string;
  }>;
  /** A PNG of the window's page */
  capture(): Promise<Uint8Array>;
  startRecording(): Promise<{
    ok: boolean;
    error?: string;
    fps?: number;
    maxSeconds?: number;
  }>;
  stopRecording(): Promise<void>;
  onFrame(callback: (frame: ReportFrame) => void): () => void;
  onRecordingStopped(
    callback: (info: {
      reason: 'stopped' | 'limit' | 'closed';
      seconds: number;
    }) => void
  ): () => void;
  send(
    input: unknown,
    files: { name: string; data: Uint8Array }[]
  ): Promise<ReportSendResult>;
  cancel(): Promise<void>;
  onProgress(callback: (fraction: number) => void): () => void;
  outbox(): Promise<WaitingReport[]>;
  sendOutbox(): Promise<{ sent: number }>;
  discardOutbox(id: string): Promise<void>;
  onSent(
    callback: (result: { issue: number; url: string; summary: string }) => void
  ): () => void;
  history(): Promise<SentReport[]>;
  forget(reportId: string): Promise<void>;
  /** The user opened the report: its replies are seen */
  markSeen(reportId: string): Promise<void>;
  /** The reporter's reply to the maintainer, posted on the report's issue */
  reply(reportId: string, text: string): Promise<ReplySendResult>;
  /** The app told the user about these reports' replies */
  markNotified(reportIds: string[]): Promise<void>;
  status(
    numbers: number[]
  ): Promise<Record<string, import('./report/logic').IssueStatus> | null>;
  search(
    q: string
  ): Promise<
    { number: number; title: string; url: string; comments: number }[]
  >;
  /** Saves the pictures to a new folder in Downloads and shows it */
  saveFiles(files: { name: string; data: Uint8Array }[]): Promise<string>;
  /** The crash from last time, once */
  lastCrash(): Promise<{
    reason: string;
    exitCode: number | null;
    at: number;
  } | null>;
}

export interface DesktopBridge {
  platform: string;
  /** The system's languages, the user's first */
  languages?: string[];
  /** Linux AppImage started without Chromium's sandbox (see main.cjs) */
  unsandboxed?: boolean;
  /** What an organization turned off (see policy.ts) */
  policies?: import('./policy').Policies;
  ready(): Promise<void>;
  setTheme(pref: 'system' | 'light' | 'dark'): Promise<void>;
  openDialog(): Promise<DesktopFile[]>;
  readFile(path: string): Promise<DiskContents | null>;
  /** Large files, a piece at a time (desktop/pieces.cjs; use pieces.ts) */
  pieces?: {
    /** `target`: the file it's to be saved as (null: not one of ours) */
    begin(target?: string): Promise<string | null>;
    add(id: string, piece: Uint8Array): Promise<boolean>;
    end(id: string): Promise<{ hash: string; size: number } | null>;
    drop(id: string): Promise<void>;
    read(id: string, at: number, length: number): Promise<Uint8Array | null>;
    /** The SHA-256 of what was read, if that was all of it, in order */
    closeFile(id: string): Promise<string | null>;
  };
  /** Read a recent file for its Home preview (doesn't allow writing it) */
  readPreview?(path: string): Promise<Uint8Array | null>;
  /** Path on disk of a dropped file ('' if it has none) */
  pathForFile?(file: File): string;
  /** Let "Save" write back to a dropped file */
  allowPath?(path: string): Promise<boolean>;
  /** Show a file in File Explorer / Finder */
  showInFolder?(path: string): Promise<void>;
  /** Share ▸ (desktop/share.cjs) */
  share?: {
    abilities(): Promise<ShareAbilities | null>;
    run(
      action: ShareAction,
      doc: { path: string } | { name: string; data: Handed },
      at?: { x: number; y: number }
    ): Promise<ShareResult>;
  };
  /** Pages dragged out of the window (desktop/drag-out.cjs) */
  dragOut?: {
    /** Their PDF, ready to drag: its id, and its path to know it by when
     *  it's dragged back. `png`: the picture under the pointer, drawn at
     *  `scale` pixels per CSS pixel. null: another was asked for since */
    prepare(
      name: string,
      data: Handed,
      png: Uint8Array | null,
      scale: number
    ): Promise<{ id: string; file: string } | null>;
    /** The system's drag. `ended`: it's over (a Mac doesn't say when) */
    start(id: string): Promise<{ ok: boolean; ended: boolean }>;
    /** It stayed in the window after all */
    discard(id: string): Promise<void>;
  };
  /** A file saved through a dialog (an image, a ZIP): its address, and
   *  whether it was saved (false: cancelled) */
  onDownloadDone?(callback: (url: string, saved: boolean) => void): () => void;
  /** Preferences ▸ Default PDF app (desktop/default-app.cjs); absent where
   *  the system needs no help. `next`: what's left for the user to do */
  makeDefaultApp?(): Promise<{
    ok: boolean;
    next?: 'windows-10' | 'windows-11' | null;
  }>;
  /** Request signature (desktop/requests.cjs): exactly what's sent is kept,
   *  then attached to an email */
  requests?: {
    keep(
      id: string,
      /** `path`: the sender's own document, if it's saved */
      about: { name: string; to: string; path?: string },
      data: Handed
    ): Promise<boolean>;
    email(
      id: string,
      mail: { to: string; subject: string; body: string }
    ): Promise<ShareResult>;
    /** The sent PDF on the clipboard, as a file */
    copy(id: string): Promise<ShareResult>;
    /** The copy, to check the PDF at `path` that has its id (null: it isn't
     *  here); `own`: that's the sender's own document; `beside`: the folder
     *  that one is in, when `path` is in another */
    open(
      id: string,
      path?: string
    ): Promise<{
      name: string;
      data: DiskContents;
      own: boolean;
      beside: string | null;
    } | null>;
    /** The sender saved the document it went out from */
    savedAs(id: string, path: string): Promise<boolean>;
    /** A signed PDF into that folder, under a free name */
    saveBeside(
      id: string,
      doc: { name: string; data: Handed }
    ): Promise<{ path: string; name: string } | null>;
    list(): Promise<SentRequest[]>;
    delete(id: string): Promise<boolean>;
    clear(): Promise<boolean>;
  };
  /** SHA-256 (hex) of an open file as it is on disk now; null if it's gone */
  fileHash?(path: string): Promise<string | null>;
  /** The open files to watch for changes made by other apps */
  watchFiles?(paths: string[]): Promise<void>;
  /** A watched file changed on disk */
  onFileChanged?(callback: (path: string) => void): () => void;
  /** Clears the OS's recent documents (jump list, Dock, Open Recent) */
  clearRecentDocuments?(): Promise<void>;
  /** Self-updating install (Windows installer): auto is false otherwise.
   *  Only checks: nothing downloads until downloadUpdate */
  checkUpdate?(): Promise<{
    auto: boolean;
    available?: boolean;
    /** Downloaded already (the restart notice is shown again) */
    ready?: boolean;
    /** Being downloaded (the user chose Update) */
    downloading?: boolean;
    version?: string | null;
    error?: string;
    /** When auto is false: what to download (see updates.ts) */
    platform?: string;
    arch?: string;
    portable?: boolean;
    /** Linux: how it was installed ('AppImage', 'deb', 'rpm') */
    package?: string | null;
    /** An organization manages updates (a policy): nothing was checked */
    managed?: boolean;
  }>;
  /** The user chose Update: download it (self-updating builds) */
  downloadUpdate?(): Promise<{ ok: boolean; error?: string }>;
  /** Download progress of an update the user chose */
  onUpdateProgress?(
    callback: (info: { percent: number | null }) => void
  ): () => void;
  /** Quit and install the downloaded update, then restart */
  installUpdate?(): Promise<boolean>;
  /** A downloaded update is ready to install */
  onUpdateReady?(callback: (info: { version: string }) => void): () => void;
  /** The window went into or out of full screen (sent once on load too) */
  onFullScreen?(callback: (on: boolean) => void): () => void;
  /** Recovery copies of unsaved documents (see main.cjs) */
  recovery?: {
    save(id: string, name: string, data: Handed): Promise<boolean>;
    list(): Promise<{ id: string; name: string; savedAt: number }[]>;
    read(id: string): Promise<DiskContents | null>;
    delete(id: string): Promise<void>;
  };
  /** Save back to a file the user opened (false: not one). Whole or not at
   *  all; a failure's message starts with why, "[save:in-use]",
   *  "[save:read-only]"… (desktop/save-file.cjs), as Save As's does */
  writeFile(path: string, data: Handed): Promise<boolean>;
  /** Save As, starting in the folder of `near` (the document's own file)
   *  or else the last folder used */
  saveAs(
    name: string,
    data: Handed,
    near?: string
  ): Promise<{ path: string; name: string } | null>;
  /** Save As's dialog alone: writeFile then takes that path (for a large
   *  document: use saveTo in pieces.ts) */
  pickSave?(
    name: string,
    near?: string
  ): Promise<{ path: string; name: string } | null>;
  /** Printers to print to, and the one to preselect (the last one used,
   *  else the system default) */
  printers?(): Promise<{ printers: Printer[]; selected: string | null }>;
  /** Print a document (one at a time), or save it as a PDF file */
  printPages?(data: Handed, request: PrintRequest): Promise<PrintResult>;
  /** A complete HTML document, styled for print, made into a PDF by the
   *  print engine (scripts don't run) */
  /** The user manual in its own window, at a page ('tools/compress-pdf',
   *  maybe with '#anchor') or its start */
  openManual?(page?: string): Promise<void>;
  /** The manual as a PDF: saved where the user chooses, then opened */
  saveManualPdf?(): Promise<void>;
  htmlToPdf?(html: string): Promise<{
    ok: boolean;
    data?: Uint8Array;
    error?: string;
    message?: string;
  }>;
  /** Certificates installed on this computer (Windows and macOS) */
  certs?: CertsBridge;
  timestampServers?: TimestampServersBridge;
  /** The scanners connected or on the network, one entry each */
  scanners?(): Promise<{
    ok: boolean;
    scanners: Scanner[];
    error?: ScanError;
    message?: string;
  }>;
  /** A network scanner that doesn't announce itself, by its address */
  addScanner?(address: string): Promise<{
    ok: boolean;
    scanner?: Scanner;
    error?: ScanError;
    message?: string;
  }>;
  /** What one device (ScanDevice.id) can do */
  scannerCaps?(id: string): Promise<{
    ok: boolean;
    caps?: ScanCaps;
    error?: ScanError;
    message?: string;
  }>;
  /** A quick low-resolution scan of the whole glass */
  scanPreview?(
    id: string,
    request: ScanRequest
  ): Promise<ScanResult & { page?: ScanPageInfo & { data: Uint8Array } }>;
  /** Scans; each page arrives through onScanPage as it's scanned */
  scan?(id: string, request: ScanRequest): Promise<ScanResult>;
  /** Stops the scan after the page being scanned, and lets the scanner go */
  cancelScan?(): Promise<boolean>;
  onScanPage?(
    callback: (data: Uint8Array, info: ScanPageInfo) => void
  ): () => void;
  onScanStatus?(callback: (message: string) => void): () => void;
  /** Watches a chosen folder for scans a scanner's own app saves (null
   *  stops) */
  watchScanFolder?(
    dir: string | null
  ): Promise<{ ok: boolean; error?: string; message?: string }>;
  onScanImport?(callback: (file: ScanImport) => void): () => void;
  /** Asks for a folder; new files may then be saved into it */
  chooseFolder?(title?: string): Promise<{ path: string; name: string } | null>;
  /** Saves new PDFs into a chosen folder (never over a file) */
  saveFiles?(
    dir: string,
    files: { name: string; data: Handed }[]
  ): Promise<{ path: string; name: string }[] | null>;
  /** Batch actions' files and folders (desktop/batch.cjs) */
  batch?: BatchBridge;
  /** Report a problem */
  report?: ReportBridge;
  onOpenFile(callback: (file: DesktopFile) => void): () => void;
  /** Writes localStorage to disk now (see keep-storage.ts) */
  keepStorage?(): void;
  /** The window is about to close; call confirmClose() to let it */
  onCloseRequested?(callback: () => void): () => void;
  confirmClose(): Promise<void>;
  /** The user chose to keep the window open */
  cancelClose(): Promise<void>;
  /** Close the window as if its close button was clicked */
  requestClose(): Promise<void>;
  /** Quit the app (on a Mac, closing the window doesn't) */
  requestQuit(): Promise<void>;
  /** Application-menu commands (macOS menu bar) */
  onMenuCommand?(callback: (command: string) => void): () => void;
  /** First-use download of the Office conversion engine */
  onEngineProgress?(
    callback: (progress: { percent?: number; error?: boolean }) => void
  ): () => void;
}

/** A file a batch action may process (desktop/batch.cjs) */
export interface BatchFileInfo {
  path: string;
  name: string;
  size: number;
}

export interface BatchWritten {
  ok: boolean;
  path?: string;
  name?: string;
  replaced?: boolean;
  error?: string;
  message?: string;
}

/** A saved action's file: there, gone, or to be picked again (not one
 *  picked in Paperwing, or no longer the file that was) */
export type BatchFileState =
  | ({ state: 'ok' } & BatchFileInfo)
  | { state: 'missing' }
  | { state: 'pick' };

export interface BatchBridge {
  /** Add files… (any file a step takes) */
  pickFiles(): Promise<BatchFileInfo[]>;
  /** A folder to process ('source': listed and read) or to save in
   *  ('output': saved in only) */
  pickFolder(
    purpose: 'source' | 'output'
  ): Promise<{ path: string; name: string } | null>;
  /** The files in a folder picked to process (and its subfolders) */
  listFolder(
    dir: string,
    subfolders: boolean
  ): Promise<{ ok: boolean; files?: BatchFileInfo[]; error?: string } | null>;
  checkFiles(paths: string[]): Promise<BatchFileState[]>;
  read(path: string): Promise<Uint8Array | null>;
  /** Which of these files Same folder may save beside */
  beside(paths: string[]): Promise<boolean[]>;
  /** A saved action's folder: may it still save there (else ask again) */
  canSave(dir: string): Promise<boolean>;
  /** A run starts: when it would replace files, the app asks (its own
   *  dialog); the token lets this run's writes replace */
  runStart(opts: {
    action: string;
    replace: boolean;
    originals: boolean;
  }): Promise<{ replace: boolean; token: string | null }>;
  runEnd(token: string | null): Promise<void>;
  /** Saves a made file; a number is added to the name unless the run may
   *  replace (its token) */
  write(
    dir: string,
    name: string,
    data: Uint8Array,
    overwrite: boolean,
    token: string | null
  ): Promise<BatchWritten>;
  /** One ZIP, written as the files come */
  zipOpen(
    dir: string,
    name: string
  ): Promise<{ ok: boolean; id?: string; error?: string; message?: string }>;
  zipAdd(id: string, data: Uint8Array): Promise<boolean>;
  zipClose(
    id: string,
    keep: boolean,
    overwrite: boolean,
    token: string | null
  ): Promise<BatchWritten>;
  /** The files and folders saved actions use, kept across restarts */
  keep(use: {
    files: string[];
    sources: string[];
    outputs: string[];
  }): Promise<boolean>;
  /** Shows a saved file in its folder */
  show(path: string): Promise<boolean>;
}

export const desktop: DesktopBridge | undefined = (window as any).paperwing;

export const isMac = desktop
  ? desktop.platform === 'darwin'
  : /Mac|iPhone|iPad/.test(navigator.platform);

export const isLinux = desktop?.platform === 'linux';

/** Showing a file where it is: in Finder, File Explorer or (Linux) the
 *  file manager */
export const revealLabel = isMac
  ? 'Show in Finder'
  : isLinux
    ? 'Show in folder'
    : 'Show in File Explorer';

/** Shortcut label helpers: "Ctrl+S" on Windows, "⌘S" on macOS */
export const key = (combo: string) =>
  isMac
    ? combo
        .replace(/Shift\+/g, '⇧')
        .replace(/Ctrl\+/g, '⌘')
        .replace(/Alt\+/g, '⌥')
    : combo;
