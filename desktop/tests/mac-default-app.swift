// Finder's Open with, and Get Info ▸ Change All: macOS offers Paperwing for
// PDFs, and it can be made the default. Run on the packaged app (CI only: it
// changes which app opens PDFs).
//
//   swift desktop/tests/mac-default-app.swift desktop/release/mac-arm64/Paperwing.app
import AppKit
import UniformTypeIdentifiers

guard ProcessInfo.processInfo.environment["CI"] != nil else {
  print("This changes the default PDF app: it runs in CI only.")
  exit(2)
}
let app = URL(fileURLWithPath: CommandLine.arguments[1]).standardizedFileURL
let workspace = NSWorkspace.shared
var failed = 0

func check(_ ok: Bool, _ what: String, _ detail: String = "") {
  if !ok { failed += 1 }
  print("\(ok ? "ok  " : "FAIL") \(what)\(detail.isEmpty ? "" : ": \(detail)")")
}
func until(_ seconds: Double, _ done: () -> Bool) -> Bool {
  let end = Date().addingTimeInterval(seconds)
  while Date() < end {
    if done() { return true }
    RunLoop.current.run(until: Date().addingTimeInterval(0.25))
  }
  return done()
}
func isPaperwing(_ url: URL?) -> Bool {
  guard let url = url else { return false }
  return url.resolvingSymlinksInPath().path == app.resolvingSymlinksInPath().path
}

// A PDF like any other, in a folder of its own
let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
let file = folder.appendingPathComponent("Letter.pdf")
try Data("%PDF-1.4\n%%EOF\n".utf8).write(to: file)

// (as when an app is put in Applications)
let status = LSRegisterURL(app as CFURL, true)
check(status == noErr, "macOS registers the app", "\(status)")
check(
  until(30) { workspace.urlsForApplications(toOpen: UTType.pdf).contains(where: isPaperwing) },
  "it's among the apps that open PDFs")
check(
  workspace.urlsForApplications(toOpen: file).contains(where: isPaperwing),
  "Open with offers it for a PDF")

var answer: String?
workspace.setDefaultApplication(at: app, toOpen: UTType.pdf) { error in
  answer = error.map { $0.localizedDescription } ?? ""
}
check(until(30) { answer != nil } && answer == "", "it can be made the default", answer ?? "no answer")
check(
  until(30) { isPaperwing(workspace.urlForApplication(toOpen: file)) },
  "then a PDF opens in it", workspace.urlForApplication(toOpen: file)?.path ?? "nothing")

try? FileManager.default.removeItem(at: folder)
print(failed == 0 ? "Paperwing can be the default PDF app on a Mac." : "\(failed) check(s) failed")
exit(failed == 0 ? 0 : 1)
