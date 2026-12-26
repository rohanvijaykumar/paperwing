// paperwing-share.exe: shares a PDF from Paperwing on Windows. Paperwing's
// main process runs one command per process and reads one JSON line from
// stdout:
//
//   share -File <path> -Window <HWND> -Title <name>
//          Windows' share sheet (Outlook, Mail, Teams, Phone Link, Nearby
//          sharing…) for the file, in front of Paperwing's window
//          → {"type":"shared","app":"…"} | {"type":"cancelled"}
//   mail -File <path> -Subject <text> [-To <address>] [-Body <text>]
//          a new email with the file attached, in the email app (Simple
//          MAPI: Outlook, Thunderbird, eM Client…). Prints {"type":"open"}
//          as soon as the email app takes it, and stays until its window
//          closes → {"type":"sent"} | {"type":"cancelled"}
//          {"type":"error","code":"no-mail-app"}: none that takes
//          attachments (a web mail, the new Outlook): Paperwing then copies
//          the file and opens a mailto: link
//   copy -File <path>
//          the file on the clipboard, as a file: pasted into an email, a
//          chat or a folder it's the PDF → {"type":"copied"}
//
// Errors: {"type":"error","code":…} and exit code 2.
//
// Built with the C# compiler that comes with .NET Framework 4.8 (build.ps1),
// so the language is C# 5.
using System;
using System.Collections.Specialized;
using System.IO;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.WindowsRuntime;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;
using Windows.ApplicationModel.DataTransfer;
using Windows.Storage;

namespace Paperwing.Share
{
    static class Program
    {
        static readonly object Gate = new object();
        /// <summary>A final result was printed (only one is)</summary>
        static bool done;
        static TextWriter Out;

        [STAThread]
        static int Main(string[] argv)
        {
            // (a window app: no console, stdout is the pipe Paperwing reads)
            Out = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false));
            string command = argv.Length > 0 ? argv[0] : "";
            string file = Arg(argv, "-File");
            try
            {
                if (command != "share" && command != "mail" && command != "copy")
                {
                    Console.Error.WriteLine("usage: paperwing-share share -File <path> -Window <hwnd> -Title <name> | mail -File <path> -Subject <text> [-To <address>] [-Body <text>] | copy -File <path>");
                    return Fail("usage");
                }
                if (string.IsNullOrEmpty(file) || !File.Exists(file)) return Fail("no-file");
                file = Path.GetFullPath(file);
                if (command == "copy") return Copy(file);
                if (command == "mail") return Mail(file, Arg(argv, "-Subject") ?? Path.GetFileNameWithoutExtension(file), Arg(argv, "-To") ?? "", Arg(argv, "-Body") ?? "");
                long window;
                long.TryParse(Arg(argv, "-Window") ?? "0", out window);
                return Share(file, new IntPtr(window), Arg(argv, "-Title") ?? Path.GetFileName(file));
            }
            catch (Exception e)
            {
                Console.Error.WriteLine(e);
                return Fail("failed");
            }
        }

        static string Arg(string[] argv, string name)
        {
            for (int i = 1; i + 1 < argv.Length; i++)
                if (string.Equals(argv[i], name, StringComparison.OrdinalIgnoreCase)) return argv[i + 1];
            return null;
        }

        /// <summary>Prints a JSON line: {"type":"open"} on the way, then
        /// one final result (any after it are dropped)</summary>
        static void Emit(string json)
        {
            lock (Gate)
            {
                if (done) return;
                if (json != "{\"type\":\"open\"}") done = true;
                Out.WriteLine(json);
                Out.Flush();
            }
        }

        static int Fail(string code)
        {
            Emit("{\"type\":\"error\",\"code\":\"" + code + "\"}");
            return 2;
        }

        internal static string Json(string s)
        {
            var sb = new StringBuilder("\"");
            foreach (char c in s ?? "")
            {
                if (c == '"' || c == '\\') sb.Append('\\').Append(c);
                else if (c < ' ') sb.AppendFormat("\\u{0:x4}", (int)c);
                else sb.Append(c);
            }
            return sb.Append('"').ToString();
        }

        /* Copy ------------------------------------------------------------ */

        static int Copy(string file)
        {
            var data = new DataObject();
            var files = new StringCollection();
            files.Add(file);
            data.SetFileDropList(files);
            // Pasting copies the file (it isn't moved out of where it is)
            data.SetData("Preferred DropEffect", new MemoryStream(BitConverter.GetBytes(5)));
            // (copy: true keeps it on the clipboard once this process ends;
            // retried as the clipboard can be held by another app a moment)
            for (int i = 0; ; i++)
            {
                try
                {
                    System.Windows.Forms.Clipboard.SetDataObject(data, true, 10, 100);
                    break;
                }
                catch (ExternalException)
                {
                    if (i >= 2) return Fail("clipboard-busy");
                    Thread.Sleep(200);
                }
            }
            Emit("{\"type\":\"copied\"}");
            return 0;
        }

        /* Email (Simple MAPI) ----------------------------------------------- */

        /// <summary>The email app Simple MAPI hands the email to, if it's one
        /// that takes it: the registered mail client, unless links to email
        /// open somewhere else (a web mail in a browser, a Store app)</summary>
        internal static string MailClient()
        {
            string client = null;
            foreach (var root in new[] { Registry.CurrentUser, Registry.LocalMachine })
            {
                using (var key = root.OpenSubKey(@"Software\Clients\Mail"))
                {
                    var name = key == null ? null : key.GetValue("") as string;
                    if (string.IsNullOrEmpty(name)) continue;
                    using (var sub = Registry.LocalMachine.OpenSubKey(@"Software\Clients\Mail\" + name))
                    using (var subUser = Registry.CurrentUser.OpenSubKey(@"Software\Clients\Mail\" + name))
                    {
                        if (sub == null && subUser == null) continue;
                    }
                    client = name;
                    break;
                }
            }
            if (client == null) return null;
            string progId = null;
            using (var choice = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\Shell\Associations\UrlAssociations\mailto\UserChoice"))
            {
                if (choice != null) progId = choice.GetValue("ProgId") as string;
            }
            return MailtoTakesMapi(client, progId) ? client : null;
        }

        /// <summary>Whether the app links to email open in (its ProgId) is
        /// the MAPI client, or at least not a browser or a Store app</summary>
        internal static bool MailtoTakesMapi(string client, string progId)
        {
            if (string.IsNullOrEmpty(progId)) return true;
            var p = progId.ToLowerInvariant();
            string[] elsewhere = { "appx", "chromehtml", "msedgehtm", "firefoxurl", "bravehtml", "operastable", "opera", "vivaldihtm", "chromiumhtm", "ie.mailto", "windows.mail" };
            foreach (var e in elsewhere)
                if (p.StartsWith(e)) return false;
            return true;
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        class MapiMessageW
        {
            public int ulReserved;
            public string lpszSubject;
            public string lpszNoteText;
            public string lpszMessageType;
            public string lpszDateReceived;
            public string lpszConversationID;
            public int flFlags;
            public IntPtr lpOriginator;
            public int nRecipCount;
            public IntPtr lpRecips;
            public int nFileCount;
            public IntPtr lpFiles;
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        class MapiFileDescW
        {
            public int ulReserved;
            public int flFlags;
            public int nPosition;
            public string lpszPathName;
            public string lpszFileName;
            public IntPtr lpFileType;
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        class MapiRecipDescW
        {
            public int ulReserved;
            public int ulRecipClass;
            public string lpszName;
            public string lpszAddress;
            public int ulEIDSize;
            public IntPtr lpEntryID;
        }

        [DllImport("MAPI32.DLL", CharSet = CharSet.Unicode)]
        static extern int MAPISendMailW(IntPtr session, IntPtr uiParam, MapiMessageW message, int flags, int reserved);

        const int MAPI_LOGON_UI = 0x1, MAPI_DIALOG = 0x8, MAPI_TO = 1;
        const int SUCCESS_SUCCESS = 0, MAPI_USER_ABORT = 1;

        static int Mail(string file, string subject, string to, string body)
        {
            if (MailClient() == null) return Fail("no-mail-app");
            var desc = new MapiFileDescW { nPosition = -1, lpszPathName = file, lpszFileName = Path.GetFileName(file) };
            IntPtr files = Marshal.AllocHGlobal(Marshal.SizeOf(typeof(MapiFileDescW)));
            IntPtr recips = IntPtr.Zero;
            try
            {
                Marshal.StructureToPtr(desc, files, false);
                var message = new MapiMessageW { lpszSubject = subject, lpszNoteText = body, nFileCount = 1, lpFiles = files };
                if (to != "")
                {
                    recips = Marshal.AllocHGlobal(Marshal.SizeOf(typeof(MapiRecipDescW)));
                    // (as if it were typed, for the email app to look up. With an address of its own, Outlook takes
                    // them for someone who reads its rich text, and adds a winmail.dat that Gmail shows as "noname")
                    Marshal.StructureToPtr(new MapiRecipDescW { ulRecipClass = MAPI_TO, lpszName = to }, recips, false);
                    message.nRecipCount = 1;
                    message.lpRecips = recips;
                }
                // The email app may keep this call until its window closes:
                // Paperwing hears that it took the email once it has had a
                // moment to say it couldn't
                bool open = false;
                var timer = new System.Threading.Timer(_ => { open = true; Emit("{\"type\":\"open\"}"); }, null, 2500, Timeout.Infinite);
                // (no parent window: a modal email would freeze Paperwing's)
                int result = MAPISendMailW(IntPtr.Zero, IntPtr.Zero, message, MAPI_LOGON_UI | MAPI_DIALOG, 0);
                timer.Dispose();
                Marshal.DestroyStructure(files, typeof(MapiFileDescW));
                if (recips != IntPtr.Zero) Marshal.DestroyStructure(recips, typeof(MapiRecipDescW));
                if (result == SUCCESS_SUCCESS)
                {
                    Emit("{\"type\":\"sent\"}");
                    return 0;
                }
                if (result == MAPI_USER_ABORT)
                {
                    Emit("{\"type\":\"cancelled\"}");
                    return 0;
                }
                Console.Error.WriteLine("MAPISendMailW: " + result);
                return Fail(open ? "failed" : "no-mail-app");
            }
            finally
            {
                Marshal.FreeHGlobal(files);
                Marshal.FreeHGlobal(recips);
            }
        }

        /* Windows' share sheet ---------------------------------------------- */

        [ComImport, Guid("3A3DCD6C-3EAB-43DC-BCDE-45671CE800C8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IDataTransferManagerInterop
        {
            IntPtr GetForWindow([In] IntPtr appWindow, [In] ref Guid riid);
            void ShowShareUIForWindow(IntPtr appWindow);
        }

        static readonly Guid DataTransferManagerIid = new Guid(0xa5caee9b, 0x8708, 0x49d1, 0x8d, 0x36, 0x67, 0xd2, 0x5a, 0x8d, 0xa0, 0x0c);

        [StructLayout(LayoutKind.Sequential)]
        struct Rect { public int Left, Top, Right, Bottom; }

        [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd, out Rect rect);
        [DllImport("user32.dll")] static extern bool IsWindow(IntPtr hwnd);
        [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
        [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hwnd);
        [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW")] static extern IntPtr SetWindowLongPtr(IntPtr hwnd, int index, IntPtr value);
        const int GWLP_HWNDPARENT = -8;

        /// <summary>A window of this process for the share sheet to belong
        /// to (Windows only shows it for one): a dot in the middle of
        /// Paperwing's window, owned by it, that nobody sees</summary>
        sealed class Anchor : Form
        {
            readonly IntPtr owner;

            public Anchor(IntPtr owner)
            {
                this.owner = owner;
                FormBorderStyle = FormBorderStyle.None;
                ShowInTaskbar = false;
                StartPosition = FormStartPosition.Manual;
                Opacity = 0;
                Size = new System.Drawing.Size(1, 1);
                Rect r;
                if (owner != IntPtr.Zero && GetWindowRect(owner, out r))
                    Location = new System.Drawing.Point((r.Left + r.Right) / 2, (r.Top + r.Bottom) / 3);
                else
                {
                    var area = Screen.PrimaryScreen.WorkingArea;
                    Location = new System.Drawing.Point(area.Left + area.Width / 2, area.Top + area.Height / 3);
                }
            }

            protected override CreateParams CreateParams
            {
                get
                {
                    var p = base.CreateParams;
                    // WS_EX_TOOLWINDOW: not in Alt+Tab; WS_EX_TRANSPARENT:
                    // clicks go through to Paperwing
                    p.ExStyle |= 0x80 | 0x20;
                    return p;
                }
            }

            protected override void OnHandleCreated(EventArgs e)
            {
                base.OnHandleCreated(e);
                if (owner != IntPtr.Zero) SetWindowLongPtr(Handle, GWLP_HWNDPARENT, owner);
            }
        }

        static int Share(string file, IntPtr owner, string title)
        {
            SetProcessDPIAware();
            Application.EnableVisualStyles();
            var opening = StorageFile.GetFileFromPathAsync(file);
            using (var opened = new ManualResetEvent(false))
            {
                opening.Completed = (op, status) => opened.Set();
                if (opening.Status == Windows.Foundation.AsyncStatus.Started && !opened.WaitOne(15000)) return Fail("failed");
            }
            StorageFile item = opening.GetResults();
            using (var anchor = new Anchor(owner))
            {
                bool requested = false;
                DataPackage package = null;
                // The app shared with says it's done (ShareCompleted) when
                // it has the package, and may read the file later, through
                // this process (WhatsApp sends it after): so it stays a while
                DateTime? completed = null;
                Action<string> finish = json =>
                {
                    Emit(json);
                    anchor.BeginInvoke((Action)(() => anchor.Close()));
                };
                anchor.Shown += (s, e) =>
                {
                    var interop = (IDataTransferManagerInterop)WindowsRuntimeMarshal.GetActivationFactory(typeof(DataTransferManager));
                    var iid = DataTransferManagerIid;
                    var manager = (DataTransferManager)Marshal.GetObjectForIUnknown(interop.GetForWindow(anchor.Handle, ref iid));
                    manager.DataRequested += (sender, args) =>
                    {
                        requested = true;
                        package = args.Request.Data;
                        package.Properties.Title = title;
                        package.Properties.Description = Path.GetFileName(file);
                        package.SetStorageItems(new IStorageItem[] { item });
                        package.ShareCompleted += (p, a) =>
                        {
                            string app = null;
                            try { app = a.ShareTarget.AppUserModelId; } catch (Exception) { }
                            Emit("{\"type\":\"shared\",\"app\":" + Json(app ?? "") + "}");
                            completed = DateTime.UtcNow;
                            anchor.BeginInvoke((Action)(() => anchor.Hide()));
                        };
                        // (released by the app shared with: it has read it)
                        package.Destroyed += (p, a) =>
                        {
                            if (completed != null) finish("{\"type\":\"shared\"}");
                        };
                        try
                        {
                            // (Windows 10 2004 and later)
                            package.ShareCanceled += (p, a) => finish("{\"type\":\"cancelled\"}");
                        }
                        catch (Exception) { }
                        Emit("{\"type\":\"open\"}");
                    };
                    SetForegroundWindow(anchor.Handle);
                    interop.ShowShareUIForWindow(anchor.Handle);
                };
                // Gone with Paperwing's window (unless shared: the app may be
                // reading the file still); given up on if the sheet never
                // asked for the file; 10 minutes after sharing; and after
                // 15 minutes of the sheet open at most
                var started = DateTime.UtcNow;
                var watch = new System.Windows.Forms.Timer { Interval = 1000 };
                watch.Tick += (s, e) =>
                {
                    var elapsed = DateTime.UtcNow - started;
                    if (completed != null)
                    {
                        if ((DateTime.UtcNow - completed.Value).TotalMinutes > 10) finish("{\"type\":\"shared\"}");
                    }
                    else if (owner != IntPtr.Zero && !IsWindow(owner)) finish("{\"type\":\"cancelled\"}");
                    else if (!requested && elapsed.TotalSeconds > 15) finish("{\"type\":\"error\",\"code\":\"no-share-sheet\"}");
                    else if (elapsed.TotalMinutes > 15) finish("{\"type\":\"cancelled\"}");
                };
                watch.Start();
                Application.Run(anchor);
                watch.Dispose();
                GC.KeepAlive(package);
            }
            Emit("{\"type\":\"cancelled\"}");
            return 0;
        }
    }
}
