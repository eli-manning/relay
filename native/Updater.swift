import Cocoa
import Security

/// Keeps Relay up to date from its GitHub releases. A new version is downloaded in the background, checked to be signed by the
/// same developer as this copy, and swapped in when you ask or the next time Relay quits.
final class Updater {
  private let folder: URL, report: (String) -> Void, app = Bundle.main.bundleURL
  private var auto = true, busy = false, timer: Timer?, ready: (app: URL, version: String)?, replaced = false
  let current = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0"
  /// RELAY_UPDATE_URL points a test at its own list of releases. What it offers still has to carry the same signature.
  private let feed = URL(string: ProcessInfo.processInfo.environment["RELAY_UPDATE_URL"] ?? "https://api.github.com/repos/eli-manning/relay/releases/latest")!

  init(folder: URL, report: @escaping (String) -> Void) { self.folder = folder.appendingPathComponent("Update"); self.report = report }

  private func say(_ state: String, version: String = "", message: String = "") {
    let text = String(decoding: (try? JSONSerialization.data(withJSONObject: ["state": state, "current": current, "version": version, "message": message])) ?? Data(), as: UTF8.self)
    DispatchQueue.main.async { self.report(text) }
  }
  func start(auto on: Bool) {
    auto = on
    guard team != nil else { return say("off") }                       // built from source without a developer's signature
    if let r = ready { say("idle"); return say("ready", version: r.version) }
    say("idle"); if auto { check(asked: false) }
    timer?.invalidate(); timer = Timer.scheduledTimer(withTimeInterval: 4 * 3600, repeats: true) { [weak self] _ in if self?.auto == true { self?.check(asked: false) } }
  }
  func setAuto(_ on: Bool) { auto = on; if on { check(asked: false) } }

  /// The developer team this copy is signed by.
  private lazy var team: String? = {
    var code: SecStaticCode?, info: CFDictionary?
    guard SecStaticCodeCreateWithPath(app as CFURL, [], &code) == errSecSuccess, let code,
          SecCodeCopySigningInformation(code, SecCSFlags(rawValue: kSecCSSigningInformation), &info) == errSecSuccess else { return nil }
    return (info as? [String: Any])?[kSecCodeInfoTeamIdentifier as String] as? String
  }()
  private func trusted(_ url: URL) -> Bool {
    guard let team, team.range(of: #"^[A-Z0-9]{10}$"#, options: .regularExpression) != nil, let id = Bundle.main.bundleIdentifier else { return false }
    var code: SecStaticCode?, rule: SecRequirement?
    guard SecStaticCodeCreateWithPath(url as CFURL, [], &code) == errSecSuccess, let code,
          SecRequirementCreateWithString("identifier \"\(id)\" and anchor apple generic and certificate leaf[subject.OU] = \"\(team)\"" as CFString, [], &rule) == errSecSuccess else { return false }
    return SecStaticCodeCheckValidity(code, SecCSFlags(rawValue: kSecCSCheckAllArchitectures | kSecCSCheckNestedCode | kSecCSStrictValidate), rule) == errSecSuccess
  }
  private func newer(_ a: String, than b: String) -> Bool { a.compare(b, options: .numeric) == .orderedDescending }
  private func run(_ tool: String, _ args: [String]) throws {
    let p = Process(); p.executableURL = URL(fileURLWithPath: tool); p.arguments = args; p.standardOutput = FileHandle.nullDevice; p.standardError = FileHandle.nullDevice
    try p.run(); p.waitUntilExit()
    if p.terminationStatus != 0 { throw Problem("The download could not be opened.") }
  }
  private struct Problem: LocalizedError { let errorDescription: String?; init(_ s: String) { errorDescription = s } }

  /// `asked`: someone pressed the button, so say what happened even when it's nothing.
  func check(asked: Bool) {
    guard team != nil else { return say("off") }
    if let r = ready { return say("ready", version: r.version) }
    guard !busy else { return }
    busy = true; if asked { say("checking") }
    Task.detached { [self] in
      defer { DispatchQueue.main.async { self.busy = false } }
      do {
        var ask = URLRequest(url: feed, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 20); ask.setValue("application/vnd.github+json", forHTTPHeaderField: "Accept"); ask.setValue("Relay", forHTTPHeaderField: "User-Agent")
        let (data, reply) = try await URLSession.shared.data(for: ask)
        guard (reply as? HTTPURLResponse)?.statusCode == 200, let o = try JSONSerialization.jsonObject(with: data) as? [String: Any], let tag = o["tag_name"] as? String else { throw Problem("GitHub didn’t answer. Try again later.") }
        let version = tag.hasPrefix("v") ? String(tag.dropFirst()) : tag
        guard version.range(of: #"^\d+(\.\d+){1,3}$"#, options: .regularExpression) != nil, newer(version, than: current) else { return say("none") }
        guard let file = (o["assets"] as? [[String: Any]])?.first(where: { $0["name"] as? String == "Relay-Mac.dmg" }), let link = (file["browser_download_url"] as? String).flatMap(URL.init(string:)) else { return say("none") }
        // Opened from the disk image or a protected copy, there is nothing to replace.
        guard !app.path.hasPrefix("/Volumes/"), !app.path.contains("/AppTranslocation/"), FileManager.default.isWritableFile(atPath: app.deletingLastPathComponent().path) else {
          return say("manual", version: version, message: "Version \(version) is out. Move Relay to your Applications folder and it can update itself.") }
        say("downloading", version: version)
        let (tmp, got) = try await URLSession.shared.download(from: link)
        guard (got as? HTTPURLResponse)?.statusCode == 200 else { throw Problem("The download failed. Try again later.") }
        let fm = FileManager.default; try? fm.removeItem(at: folder); try fm.createDirectory(at: folder, withIntermediateDirectories: true)
        let dmg = folder.appendingPathComponent("Relay.dmg"), mount = folder.appendingPathComponent("disk"), fresh = folder.appendingPathComponent("Relay.app")
        try fm.moveItem(at: tmp, to: dmg); try fm.createDirectory(at: mount, withIntermediateDirectories: true)
        try run("/usr/bin/hdiutil", ["attach", dmg.path, "-nobrowse", "-readonly", "-noautoopen", "-mountpoint", mount.path])
        defer { try? run("/usr/bin/hdiutil", ["detach", mount.path, "-force"]); try? fm.removeItem(at: dmg) }
        try run("/usr/bin/ditto", [mount.appendingPathComponent("Relay.app").path, fresh.path])
        guard trusted(fresh) else { try? fm.removeItem(at: fresh); throw Problem("The download isn’t signed by Relay’s developer, so it wasn’t used.") }
        let info = NSDictionary(contentsOf: fresh.appendingPathComponent("Contents/Info.plist")), has = info?["CFBundleShortVersionString"] as? String ?? "0"
        guard newer(has, than: current) else { throw Problem("The download was an older version, so it wasn’t used.") }
        if let need = info?["LSMinimumSystemVersion"] as? String { let v = ProcessInfo.processInfo.operatingSystemVersion
          if newer(need, than: "\(v.majorVersion).\(v.minorVersion)") { return say("manual", version: has, message: "Version \(has) needs macOS \(need) or later.") } }
        await MainActor.run { self.ready = (fresh, has) }
        say("ready", version: has)
        if ProcessInfo.processInfo.environment["RELAY_UPDATE_TEST"] != nil { DispatchQueue.main.async { self.install(reopen: true) } }
      } catch { asked ? say("error", message: error.localizedDescription) : say("idle") }
    }
  }

  /// Swaps the new copy in. The running one keeps working until it quits.
  private func swap() -> Bool {
    guard let r = ready, !replaced, trusted(r.app) else { return false }
    do { _ = try FileManager.default.replaceItemAt(app, withItemAt: r.app); replaced = true; ready = nil; try? FileManager.default.removeItem(at: folder); return true }
    catch { say("manual", version: r.version, message: "Relay couldn’t replace itself. Download the new version instead."); return false }
  }
  func install(reopen: Bool) {
    guard let v = ready?.version else { return }
    say("installing", version: v)
    guard swap() else { return }
    if reopen {
      let p = Process(); p.executableURL = URL(fileURLWithPath: "/bin/sh")
      // A copy with its own data folder (the demo) comes back with the same one.
      let own = ProcessInfo.processInfo.environment["RELAY_DATA"].map { ["--env", "RELAY_DATA=" + $0] } ?? []
      p.arguments = ["-c", "p=$1; shift; while kill -0 \"$p\" 2>/dev/null; do sleep 0.2; done; exec /usr/bin/open -n \"$@\"", "relay", String(ProcessInfo.processInfo.processIdentifier)] + own + [app.path]
      try? p.run()
    }
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { NSApp.terminate(nil) }
  }
  func quitting() { if auto { _ = swap() } }
}
