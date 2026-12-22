import Cocoa
import WebKit
import AVFoundation
import Vision
import UniformTypeIdentifiers

final class Relay: NSObject, NSApplicationDelegate, NSWindowDelegate, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate {
  var w: NSWindow!, web: WKWebView!, server = Process(), tap = AudioTap(), watch: Timer?, heardSound = false, silentTicks = 0
  var challenge = "", verified = false, base = "", folder: URL?, lastSnippet = "", lastFeedback = "", poll: Timer?, feedbackDir: URL?
  let transcriber = Transcriber(), voiceStart = VoiceStart()
  var muted = false, source = "", phones = false, outputWatch: Timer?
  // Some providers activate themselves after receiving a deep link despite
  // activates=false. Only correct that handoff, never a switch to a third app.
  private var openingObserver: NSObjectProtocol?
  private func finishOpening() {
    if let observer = openingObserver {
      NSWorkspace.shared.notificationCenter.removeObserver(observer)
      openingObserver = nil
    }
  }
  private func keepInterviewVisible(_ bundle: String) {
    finishOpening()
    guard NSApp.isActive, w.isKeyWindow else { return }
    openingObserver = NSWorkspace.shared.notificationCenter.addObserver(
      forName: NSWorkspace.didActivateApplicationNotification, object: nil, queue: .main
    ) { [weak self] notification in
      guard let self, let app = notification.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication,
            app.processIdentifier != ProcessInfo.processInfo.processIdentifier else { return }
      self.finishOpening()
      guard app.bundleIdentifier == bundle, app.isActive, !self.w.isMiniaturized else { return }
      NSApp.activate(ignoringOtherApps: true)
      self.w.makeKeyAndOrderFront(nil)
    }
    DispatchQueue.main.asyncAfter(deadline: .now() + 3) { [weak self] in self?.finishOpening() }
  }
  private var codeBusy = false
  private func runCode(_ text: String) {
    let o = json(text)
    guard let id = o["id"] as? String, UUID(uuidString: id) != nil,
          let lang = o["lang"] as? String, let code = o["code"] as? String else { return }
    guard !codeBusy, code.utf8.count <= 256000 else {
      emit("codeResult", id + "\nRunner busy or source larger than 256 KB."); return
    }
    codeBusy = true
    let p = Process(), input = Pipe(), output = Pipe()
    p.executableURL = URL(fileURLWithPath: nodePath)
    p.arguments = [Bundle.main.resourceURL!.appendingPathComponent("runner.mjs").path, lang]
    p.standardInput = input; p.standardOutput = output; p.standardError = output
    DispatchQueue.global(qos: .userInitiated).async {
      var result = ""
      do {
        try p.run()
        try input.fileHandleForWriting.write(contentsOf: Data(code.utf8))
        try input.fileHandleForWriting.close()
        result = String(decoding: output.fileHandleForReading.readDataToEndOfFile(), as: UTF8.self)
        p.waitUntilExit()
      } catch { result = error.localizedDescription }
      let message = id + "\n" + result
      DispatchQueue.main.async { self.codeBusy = false; self.emit("codeResult", message) }
    }
  }
  var lastData = ""
  var nodePath: String {
    // Relay carries its own Node, so nothing else has to be installed. The others help when running a build without it.
    let own = Bundle.main.bundleURL.appendingPathComponent("Contents/MacOS/relay-node").path
    for p in [own, "/opt/homebrew/bin/node", "/usr/local/bin/node"] where FileManager.default.isExecutableFile(atPath: p) { return p }
    return own
  }
  var cliPath: String { support.appendingPathComponent("relay-cli.mjs").path }
  var shimPath: String { support.appendingPathComponent("relay").path }
  /// Keep a stable copy of the CLI/MCP server outside the app bundle so AI apps can point at it.
  func installCLI() {
    guard let src = Bundle.main.resourceURL?.appendingPathComponent("relay-cli.mjs") else { return }
    try? FileManager.default.removeItem(atPath: cliPath)
    try? FileManager.default.copyItem(at: src, to: URL(fileURLWithPath: cliPath))
    try? "#!/bin/sh\nexec \"\(nodePath)\" \"\(cliPath)\" \"$@\"\n".write(toFile: shimPath, atomically: true, encoding: .utf8)
    chmod(shimPath, 0o755)
  }
  /// Everything about AI apps lives in `relay connect` (src/connect.mjs), so the Mac, Windows and Linux do the same thing.
  func cli(_ args: [String], _ done: @escaping (Bool, String) -> Void) {
    let p = Process(), out = Pipe(), err = Pipe()
    p.executableURL = URL(fileURLWithPath: nodePath); p.arguments = [cliPath] + args; p.standardOutput = out; p.standardError = err
    DispatchQueue.global(qos: .userInitiated).async {
      do { try p.run() } catch { return DispatchQueue.main.async { done(false, error.localizedDescription) } }
      let text = String(decoding: out.fileHandleForReading.readDataToEndOfFile(), as: UTF8.self), bad = String(decoding: err.fileHandleForReading.readDataToEndOfFile(), as: UTF8.self)
      p.waitUntilExit(); let ok = p.terminationStatus == 0
      DispatchQueue.main.async { done(ok, (ok ? text : bad).trimmingCharacters(in: .whitespacesAndNewlines)) }
    }
  }
  func aiStatus() { cli(["connect", "--status", "--json"]) { [weak self] ok, text in self?.emit(ok ? "aiStatus" : "error", text) } }
  /// RELAY_DATA points a test copy at its own folder, the same variable the local server reads.
  let support = ProcessInfo.processInfo.environment["RELAY_DATA"].map { URL(fileURLWithPath: $0) } ?? FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("Relay")

  lazy var updater = Updater(folder: support) { [weak self] state in self?.emit("update", state) }

  func applicationDidFinishLaunching(_ n: Notification) {
    let menu = NSMenu(), a = menu.addItem(withTitle: "Relay", action: nil, keyEquivalent: ""), b = menu.addItem(withTitle: "Edit", action: nil, keyEquivalent: "")
    a.submenu = NSMenu(); a.submenu?.addItem(withTitle: "Check for Updates…", action: #selector(checkForUpdates), keyEquivalent: ""); a.submenu?.addItem(.separator()); a.submenu?.addItem(withTitle: "Quit Relay", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
    let edit = NSMenu(title: "Edit"); b.submenu = edit
    for (name, key, sel) in [("Undo", "z", "undo:"), ("Redo", "Z", "redo:"), ("Cut", "x", "cut:"), ("Copy", "c", "copy:"), ("Paste", "v", "paste:"), ("Select All", "a", "selectAll:")] { edit.addItem(withTitle: name, action: Selector(sel), keyEquivalent: key) }
    NSApp.mainMenu = menu
    try? FileManager.default.createDirectory(at: support, withIntermediateDirectories: true)
    let c = WKWebViewConfiguration()
    c.preferences.inactiveSchedulingPolicy = .none; c.mediaTypesRequiringUserActionForPlayback = []
    c.userContentController.add(self, name: "relay")
    c.userContentController.addUserScript(WKUserScript(source: nativeLook(), injectionTime: .atDocumentStart, forMainFrameOnly: true))
    web = WKWebView(frame: .zero, configuration: c); web.navigationDelegate = self; web.uiDelegate = self
    if #available(macOS 13.3, *) { web.isInspectable = true }
    w = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1440, height: 920), styleMask: [.titled, .closable, .resizable, .miniaturizable, .fullSizeContentView], backing: .buffered, defer: false)
    // The page runs under a clear title bar. The sidebar shows the window's own translucent material.
    let glass = NSVisualEffectView(); glass.material = .sidebar; glass.blendingMode = .behindWindow; glass.state = .followsWindowActiveState
    web.setValue(false, forKey: "drawsBackground"); web.frame = glass.bounds; web.autoresizingMask = [.width, .height]; glass.addSubview(web)
    w.titlebarAppearsTransparent = true; w.titleVisibility = .hidden
    w.toolbar = NSToolbar(); w.toolbarStyle = .unified; w.titlebarSeparatorStyle = .none; w.minSize = NSSize(width: 1000, height: 660)
    w.title = "Relay"; w.contentView = glass; w.delegate = self; w.center(); w.setFrameAutosaveName("RelayMain"); w.makeKeyAndOrderFront(nil); NSApp.activate(ignoringOtherApps: true)
    transcriber.onText = { [weak self] who, text, final, start, end in
      guard let data = try? JSONSerialization.data(withJSONObject: ["who": who, "text": text, "final": final, "at": start, "end": end]) else { return }
      self?.emit("said", String(decoding: data, as: UTF8.self))
    }
    transcriber.onError = { [weak self] err in self?.emit("transcribeError", err) }
    let pipe = Pipe()
    installCLI()
    server.executableURL = URL(fileURLWithPath: nodePath)
    server.currentDirectoryURL = Bundle.main.resourceURL
    server.arguments = [Bundle.main.resourceURL!.appendingPathComponent("server.mjs").path, "native"]
    server.standardInput = Pipe(); server.standardOutput = pipe
    do {
      try server.run()
      var poller = pollfd(fd: pipe.fileHandleForReading.fileDescriptor, events: Int16(POLLIN), revents: 0)
      guard Darwin.poll(&poller, 1, 6000) > 0 else { throw CocoaError(.executableNotLoadable) }
      let port = String(decoding: pipe.fileHandleForReading.availableData, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
      guard Int(port) != nil else { throw CocoaError(.fileReadUnknown) }
      base = "http://127.0.0.1:" + port
      web.load(URLRequest(url: URL(string: base + "/")!))
    } catch { NSAlert(error: error).runModal(); NSApp.terminate(nil) }
    // Watch the shared folder for the interviewer's replies.
    poll = Timer.scheduledTimer(withTimeInterval: 0.7, repeats: true) { [weak self] _ in self?.readFolder() }
  }

  func webView(_ view: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
    guard let url = action.request.url else { return decisionHandler(.cancel) }
    if url.absoluteString.hasPrefix(base + "/") || url.scheme == "blob" || url.scheme == "about" { return decisionHandler(.allow) }
    decisionHandler(.cancel)
  }
  // The page uses confirm() and alert(); WKWebView shows nothing (and answers "no") unless these exist.
  func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
    let a = NSAlert(); a.messageText = message; a.addButton(withTitle: "OK"); a.addButton(withTitle: "Cancel")
    a.beginSheetModal(for: w) { completionHandler($0 == .alertFirstButtonReturn) }
  }
  func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
    let a = NSAlert(); a.messageText = message; a.beginSheetModal(for: w) { _ in completionHandler() }
  }
  // The local Whisper fallback records the microphone from the page. macOS still asks for Relay itself.
  func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
    decisionHandler(type == .microphone && origin.host == "127.0.0.1" && origin.port == URL(string: base)?.port ? .grant : .deny)
  }
  // The empty toolbar only makes room for the window buttons. In full screen macOS would draw it as an opaque bar over the page.
  func windowWillEnterFullScreen(_ n: Notification) { fullScreen(true) }
  func windowDidFailToEnterFullScreen(_ window: NSWindow) { fullScreen(false) }
  func windowWillExitFullScreen(_ n: Notification) { fullScreen(false) }
  func windowDidFailToExitFullScreen(_ window: NSWindow) { fullScreen(true) }
  func fullScreen(_ on: Bool) {
    w.toolbar = on ? nil : NSToolbar()
    web.evaluateJavaScript("document.documentElement.classList.toggle('full', \(on))", completionHandler: nil)
  }
  func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
  func applicationWillTerminate(_ n: Notification) { stopListening(); transcriber.stop(); if server.isRunning { server.terminate() }; updater.quitting() }

  @objc func checkForUpdates() { emit("showUpdates"); updater.check(asked: true) }

  func emit(_ name: String, _ data: String = "") {
    let encoded = try! JSONEncoder().encode([name, data])
    web.evaluateJavaScript("window.nativeEvent?.(..." + String(decoding: encoded, as: UTF8.self) + ")", completionHandler: nil)
  }
  /// Gives the page Apple's own symbols and the accent color chosen in System Settings.
  func nativeLook() -> String {
    let names = ["house": "house", "circle-plus": "plus.circle", "briefcase": "briefcase", "clock": "clock", "book-open": "book", "settings": "gearshape", "tablet": "ipad.landscape",
                 "chevron-left": "chevron.left", "chevron-right": "chevron.right", "pause": "pause.fill", "play": "play.fill", "x": "xmark", "check": "checkmark"]
    var out: [String: String] = [:]
    for (key, name) in names {
      let config = NSImage.SymbolConfiguration(pointSize: name.hasPrefix("chevron") || name.hasSuffix("mark") ? 13 : 15, weight: name.hasPrefix("chevron") ? .semibold : .regular)
      guard let image = NSImage(systemSymbolName: name, accessibilityDescription: nil)?.withSymbolConfiguration(config),
            let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: 80, pixelsHigh: 80, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0) else { continue }
      rep.size = NSSize(width: 20, height: 20)
      NSGraphicsContext.saveGraphicsState(); NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
      image.draw(in: NSRect(x: (20 - image.size.width) / 2, y: (20 - image.size.height) / 2, width: image.size.width, height: image.size.height))
      NSGraphicsContext.restoreGraphicsState()
      if let png = rep.representation(using: .png, properties: [:]) { out[key] = "data:image/png;base64," + png.base64EncodedString() }
    }
    let accent = NSColor.controlAccentColor.usingColorSpace(.sRGB) ?? .systemBlue
    let symbols = String(decoding: (try? JSONSerialization.data(withJSONObject: out)) ?? Data("{}".utf8), as: UTF8.self)
    return "window.__symbols = \(symbols); document.documentElement.style.setProperty('--accent', 'rgb(\(Int(accent.redComponent * 255)) \(Int(accent.greenComponent * 255)) \(Int(accent.blueComponent * 255)))')"
  }
  func json(_ text: String) -> [String: Any] { (try? JSONSerialization.jsonObject(with: Data(text.utf8))) as? [String: Any] ?? [:] }
  /// Only plain file names inside the shared folder.
  func safeName(_ s: String) -> Bool { s.range(of: #"^[\w.-]{1,64}$"#, options: .regularExpression) != nil && !s.hasPrefix(".") }

  func userContentController(_ controller: WKUserContentController, didReceive msg: WKScriptMessage) {
    guard msg.frameInfo.isMainFrame, msg.frameInfo.securityOrigin.host == "127.0.0.1", msg.frameInfo.securityOrigin.port == URL(string: base)?.port, let m = msg.body as? [String: String] else { return }
    let text = m["text"] ?? ""
    switch m["op"] {
    case "get":
      guard text.range(of: #"^[\w:-]{1,80}$"#, options: .regularExpression) != nil else { return }
      let file = support.appendingPathComponent(text.replacingOccurrences(of: ":", with: "-") + ".json")
      let got = (try? String(contentsOf: file, encoding: .utf8)) ?? ""
      if text == "data" { lastData = got }
      emit("got", text + "\n" + got)
    case "put":
      guard let nl = text.firstIndex(of: "\n") else { return }
      let key = String(text[..<nl]), body = String(text[text.index(after: nl)...])
      guard key.range(of: #"^[\w:-]{1,80}$"#, options: .regularExpression) != nil else { return }
      let file = support.appendingPathComponent(key.replacingOccurrences(of: ":", with: "-") + ".json")
      if key == "data" { lastData = body }
      if body == "null" { try? FileManager.default.removeItem(at: file) } else { do { try body.write(to: file, atomically: true, encoding: .utf8) } catch { emit("error", error.localizedDescription) } }
    case "start": listen(text)
    case "output": phones = AudioTap.onHeadphones(); emit("output", phones ? "headphones" : "speakers")
      outputWatch?.invalidate()
      outputWatch = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in
        guard let self else { return }
        let now = AudioTap.onHeadphones(); if now != self.phones { self.phones = now; self.emit("output", now ? "headphones" : "speakers") }
      }
    case "outputStop": outputWatch?.invalidate(); outputWatch = nil
    case "stop": stopListening(); muted = false; transcriber.playDelay = 0
    // Relay plays the voice itself, a moment later, so it lands with the video. Muting ends when Relay stops listening.
    case "takeOver": muted = !text.isEmpty; transcriber.playDelay = (Double(text) ?? 0) * 1000; if watch != nil { listen(source) }
    case "connect":
      let o = json(text), provider = o["provider"] as? String ?? "chat", brief = o["brief"] as? String ?? ""
      guard let info = VoiceStart.apps[provider], NSWorkspace.shared.urlForApplication(withBundleIdentifier: info.bundle) != nil else { return openVoiceApp(provider) }
      // The apps ask once whether to trust a folder, so give them the one that holds every session.
      let dir = o["files"] as? Bool == true ? ((try? documents().path) ?? "") : ""
      keepInterviewVisible(info.bundle)
      voiceStart.show = { [weak self] bundle in
        self?.finishOpening()
        guard let at = NSWorkspace.shared.urlForApplication(withBundleIdentifier: bundle) else { return }
        let config = NSWorkspace.OpenConfiguration(); config.activates = true
        NSWorkspace.shared.openApplication(at: at, configuration: config) { _, _ in }
      }
      voiceStart.back = { [weak self] in NSApp.activate(ignoringOtherApps: true); self?.w.makeKeyAndOrderFront(nil) }
      voiceStart.start(provider, brief: brief, folder: dir, voice: o["voice"] as? String ?? "") { [weak self] step, detail in
        if step != .opening { self?.finishOpening() }
        self?.emit("connect", step.rawValue + "\n" + detail)
      }
    case "connectCancel": finishOpening(); voiceStart.cancel()
    case "hangUp": voiceStart.hangUp(text) { [weak self] ended in
      if !ended { self?.emit("error", "The voice app may still be listening. End the call there.") }
    }
    case "askPress": VoiceStart.askPermission()
    case "transcribe":
      if text == "on" { transcriber.start { [weak self] err in if let err { self?.emit("transcribeError", err); self?.emit("transcribe", "off") } else { self?.emit("transcribe", "on") } } }
      else { transcriber.stop(); emit("transcribe", "off") }
    case "permissions": NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_AudioCapture")!)
    case "open":
      openVoiceApp(text)
    case "openChrome":
      if let u = URL(string: text), u.scheme == "https" {
        NSWorkspace.shared.open([u], withApplicationAt: URL(fileURLWithPath: "/Applications/Google Chrome.app"), configuration: NSWorkspace.OpenConfiguration())
      }
    case "openUrl":
      if let u = URL(string: text), u.scheme == "https" { NSWorkspace.shared.open(u) }
    case "reveal": if let dir = folder ?? feedbackDir { NSWorkspace.shared.open(dir) }
    case "theme": w.appearance = text == "light" ? NSAppearance(named: .aqua) : text == "dark" ? NSAppearance(named: .darkAqua) : nil   // nil follows the Mac
    case "copy": NSPasteboard.general.clearContents(); NSPasteboard.general.setString(text, forType: .string)
    case "save":
      let o = json(text); let p = NSSavePanel(); p.nameFieldStringValue = o["name"] as? String ?? "Relay.txt"
      if p.runModal() == .OK, let u = p.url { try? (o["text"] as? String ?? "").write(to: u, atomically: true, encoding: .utf8) }
    case "aiStatus": aiStatus()
    case "aiConnect":
      let ids = text.split(separator: " ").map(String.init).filter { $0.range(of: #"^[a-z-]{1,20}$"#, options: .regularExpression) != nil }
      cli(["connect"] + ids + ["--json"]) { [weak self] ok, text in self?.emit(ok ? "aiConnected" : "error", text); self?.aiStatus() }
    case "aiCommand": cli(["install-command"]) { [weak self] ok, text in self?.emit(ok ? "aiCommand" : "error", text); self?.aiStatus() }
    case "updateStart": updater.start(auto: text == "on")
    case "updateAuto": updater.setAuto(text == "on")
    case "updateCheck": updater.check(asked: true)
    case "updateInstall": updater.install(reopen: true)
    case "runCode": runCode(text)
    case "folder": makeFolder(text)
    case "write":
      let o = json(text)
      guard let dir = folder, let name = o["name"] as? String, safeName(name), let body = o["text"] as? String else { return }
      try? body.write(to: dir.appendingPathComponent(name), atomically: true, encoding: .utf8)
    case "writeb64":
      let o = json(text)
      guard let dir = folder, let name = o["name"] as? String, safeName(name), let b64 = o["b64"] as? String, let data = Data(base64Encoded: b64) else { return }
      let url = dir.appendingPathComponent(name)
      try? data.write(to: url)
      if o["ocr"] as? Bool == true { recognize(url) }
    case "off": folder = nil
    case "feedbackFile":
      do {
        let dir = try documents().appendingPathComponent("Feedback " + stamp())
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        try text.write(to: dir.appendingPathComponent("feedback-request.md"), atomically: true, encoding: .utf8)
        feedbackDir = dir; lastFeedback = ""; NSWorkspace.shared.open(dir)
      } catch { emit("error", error.localizedDescription) }
    default: break
    }
  }

  func documents() throws -> URL {
    let d = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("Relay Sessions")
    try FileManager.default.createDirectory(at: d, withIntermediateDirectories: true); return d
  }
  func stamp() -> String { let f = DateFormatter(); f.dateFormat = "yyyy-MM-dd HHmm"; return f.string(from: Date()) }

  func makeFolder(_ rawTitle: String) {
    let quiet = rawTitle.hasPrefix("quiet\n")
    let title = quiet ? String(rawTitle.dropFirst(6)) : rawTitle
    do {
      let clean = title.replacingOccurrences(of: #"[^\w &-]"#, with: "", options: .regularExpression)
      let dir = try documents().appendingPathComponent(stamp() + " " + clean)
      try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
      challenge = UUID().uuidString; verified = false
      try challenge.write(to: dir.appendingPathComponent("check.txt"), atomically: true, encoding: .utf8)
      for f in ["snippet.txt", "draw.txt"] { try "".write(to: dir.appendingPathComponent(f), atomically: true, encoding: .utf8) }
      try """
      # Relay interview session
      Files the candidate shares: solution.* (code), doc.md (written design), board.png + board.txt (whiteboard; board-text.txt has handwriting), transcript.md.
      Files you may write: reply.txt (access check), snippet.txt (small examples on request), draw.txt (append drawing commands), feedback.json (only when asked).
      Never edit the candidate's files.
      """.write(to: dir.appendingPathComponent("README.md"), atomically: true, encoding: .utf8)
      folder = dir; lastSnippet = ""
      emit("folder", dir.path)
      if !quiet { NSWorkspace.shared.open(dir) }
    } catch { emit("error", error.localizedDescription) }
  }

  func small(_ u: URL) -> String? {
    guard let info = try? u.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey, .fileSizeKey]), info.isRegularFile == true, info.isSymbolicLink != true, (info.fileSize ?? 0) < 200000 else { return nil }
    return try? String(contentsOf: u, encoding: .utf8)
  }
  func readFolder() {
    if !lastData.isEmpty, let now = try? String(contentsOf: support.appendingPathComponent("data.json"), encoding: .utf8), now != lastData { lastData = now; emit("dataChanged") }
    if let dir = folder {
      if !verified, let answer = small(dir.appendingPathComponent("reply.txt")), answer.trimmingCharacters(in: .whitespacesAndNewlines) == challenge { verified = true; emit("verified") }
      for name in ["snippet.txt", "snippet.py"] {
        if let s = small(dir.appendingPathComponent(name)), !s.isEmpty, s != lastSnippet { lastSnippet = s; emit("snippet", s) }
      }
    }
    for dir in [feedbackDir, folder].compactMap({ $0 }) {
      if let s = small(dir.appendingPathComponent("feedback.json")), !s.isEmpty, s != lastFeedback { lastFeedback = s; emit("feedback", s) }
    }
  }

  /// Read handwriting and text from the whiteboard so the interviewer can follow it.
  func recognize(_ url: URL) {
    let target = folder
    DispatchQueue.global(qos: .utility).async { [weak self] in
      guard let image = NSImage(contentsOf: url)?.cgImage(forProposedRect: nil, context: nil, hints: nil) else { return }
      let req = VNRecognizeTextRequest()
      req.recognitionLevel = .accurate; req.usesLanguageCorrection = true
      try? VNImageRequestHandler(cgImage: image).perform([req])
      let text = (req.results ?? []).compactMap { $0.topCandidates(1).first?.string }.joined(separator: "\n")
      if let dir = target { try? text.write(to: dir.appendingPathComponent("board-text.txt"), atomically: true, encoding: .utf8) }
      DispatchQueue.main.async { self?.emit("ocr", text) }
    }
  }

  static let voiceApps = ["claude": ["com.anthropic.claudefordesktop"], "gemini": ["com.google.antigravity", "com.google.GeminiMacOS"], "gemini-web": ["com.google.Chrome"], "chat": ["com.openai.chat", "com.openai.codex"], "mac": ["com.openai.chat", "com.openai.codex"]]
  func openVoiceApp(_ key: String) {
    let meta: [String: (name: String, path: String, bundles: [String], download: String)] = [
      "claude": ("Claude", "/Applications/Claude.app", ["com.anthropic.claudefordesktop"], "https://claude.ai/download"),
      "gemini": ("Antigravity", "/Applications/Antigravity.app", ["com.google.antigravity", "com.google.GeminiMacOS"], "https://antigravity.google"),
      "chat": ("ChatGPT", "/Applications/ChatGPT.app", ["com.openai.chat", "com.openai.codex"], "https://chatgpt.com/download"),
    ]
    let info = meta[key] ?? meta["chat"]!
    let byPath = FileManager.default.fileExists(atPath: info.path) ? URL(fileURLWithPath: info.path) : nil
    let byBundle = info.bundles.compactMap { NSWorkspace.shared.urlForApplication(withBundleIdentifier: $0) }.first
    guard let appUrl = byPath ?? byBundle else {
      let payload = try? JSONSerialization.data(withJSONObject: ["provider": key, "name": info.name, "download": info.download])
      emit("appMissing", String(decoding: payload ?? Data(), as: UTF8.self))
      return
    }
    NSWorkspace.shared.openApplication(at: appUrl, configuration: NSWorkspace.OpenConfiguration()) { [weak self] _, err in
      if let err { DispatchQueue.main.async { self?.emit("error", "Couldn’t open \(info.name): \(err.localizedDescription)") } }
    }
  }
  func stopListening() { watch?.invalidate(); watch = nil; tap.stop() }
  /// Follows the voice app's audio. Helpers can appear only once Voice starts, so keep checking.
  func listen(_ source: String) {
    stopListening(); heardSound = false; silentTicks = 0
    // For testing: `open Relay.app --args -RelaySource gemini` forces which app to follow.
    self.source = source
    let source = UserDefaults.standard.string(forKey: "RelaySource") ?? source
    let bundles = Self.voiceApps[source] ?? Self.voiceApps["chat"]!
    emit("linked")
    let check = { [weak self] in
      guard let self else { return }
      let found = AudioTap.matching(bundles)
      if found != self.tap.processes {
        if found.isEmpty { self.tap.stop() } else {
          do {
            try self.tap.start(found, mute: self.muted) { rate, data in
              let loud = data.withUnsafeBytes { $0.bindMemory(to: Float.self).contains { abs($0) > 0.00001 } }
              let packet = "\(Int(rate))|" + data.base64EncodedString()
              self.transcriber.feedThem(rate: rate, data: data)
              DispatchQueue.main.async { if loud { self.heardSound = true; self.silentTicks = 0 }; self.emit("audio", packet) }
            }
          } catch { self.stopListening(); self.emit("failed", error.localizedDescription); return }
        }
      }
      // Without permission macOS delivers pure silence instead of an error.
      if !self.heardSound, AudioTap.playing(found) { self.silentTicks += 1; if self.silentTicks == 6 { self.emit("silent") } }
    }
    check(); watch = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { _ in check() }
  }
}
let app = NSApplication.shared, delegate = Relay()
app.delegate = delegate; app.setActivationPolicy(.regular); app.run()
