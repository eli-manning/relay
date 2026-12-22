import Cocoa

/// Opens a new chat in the voice app with the interviewer's brief in it, sends it and turns voice on.
/// The new chat needs no permission: each app has a link for it. Pressing Send and Voice needs Accessibility,
/// and goes through the apps' own labelled buttons, never screen positions.
final class VoiceStart {
  enum Step: String { case opening, trust, sending, voice, inCall, done, needsPermission, manual }
  struct App { let bundle: String, link: (_ text: String, _ folder: String) -> String, shortcut: (key: CGKeyCode, flags: CGEventFlags)? }
  static let apps: [String: App] = [
    // Opened where the apps can work with files, in the session folder, so the interviewer can read code and draw.
    "chat": App(bundle: "com.openai.codex", link: { $1.isEmpty ? "codex://new?mode=chat&prompt=" + $0 : "codex://new?mode=codex&path=\($1)&prompt=" + $0 }, shortcut: (9, [.maskControl, .maskShift])),  // ⌃⇧V, its "start voice" shortcut
    "claude": App(bundle: "com.anthropic.claudefordesktop", link: { $1.isEmpty ? "claude://claude.ai/new?surface=chat&q=" + $0 : "claude://code/new?folder=\($1)&q=" + $0 }, shortcut: nil),
    "gemini": App(bundle: "com.google.antigravity", link: { text, _ in "antigravity://open?prompt=" + text }, shortcut: nil),
  ]
  static let send = #"^(send|send message|send prompt)$"#
  static let voice = #"(voice mode|start voice|use voice|voice chat|gemini live|go live|start live|talk to)"#
  static let stop = #"^(stop|cancel|stop (generating|streaming|response|answering)|interrupt)"#
  static let ending = #"(end (voice|call|session|live|conversation)|exit voice|stop voice|leave voice|hang up|^turn off microphone$|^mute mic)"#

  static let trust = #"^(yes, )?(i )?trust\b"#
  /// Only ever send the text Relay put there, not a draft that was already waiting.
  static func same(_ field: String, _ brief: String) -> Bool {
    let a = field.filter { $0.isLetter || $0.isNumber }, b = brief.filter { $0.isLetter || $0.isNumber }
    return a.prefix(80) == b.prefix(80) && abs(a.count - b.count) < max(12, b.count / 12)
  }
  /// Apps whose standard accessibility switch Relay turned on. It can slow window animations, so it goes off again after the call.
  private static let wokenLock = NSLock(); private static var wokenApps = Set<pid_t>()
  static var woken: Set<pid_t> { get { wokenLock.withLock { wokenApps } } set { wokenLock.withLock { wokenApps = newValue } } }
  static func quiet() {
    for pid in woken { AXUIElementSetAttributeValue(AXUIElementCreateApplication(pid), "AXEnhancedUserInterface" as CFString, kCFBooleanFalse) }
    woken = []
  }
  static let hang = #"(^(end|stop) (voice|call|session|live|conversation)|^(exit|leave) voice|^hang up)"#
  private var run = 0
  private let queue = DispatchQueue(label: "Relay.VoiceStart", qos: .userInitiated)
  static var allowed: Bool { AXIsProcessTrusted() }
  static func askPermission() { _ = AXIsProcessTrustedWithOptions([kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: true] as CFDictionary) }
  func cancel() { run += 1; Self.quiet() }
  /// Brings the voice app forward, then Relay again. Set by the app window.
  var show: (_ bundle: String) -> Void = { _ in }, back: () -> Void = {}

  /// `report` arrives on the main thread. `manual` carries what is left for the person to do.
  func start(_ key: String, brief: String, folder: String = "", voice: String = "", report: @escaping (Step, String) -> Void) {
    run += 1; let turn = run
    func tell(_ s: Step, _ text: String = "") { DispatchQueue.main.async { if self.run == turn { report(s, text) } } }
    var ok = CharacterSet.alphanumerics; ok.insert(charactersIn: "-._~")
    guard let app = Self.apps[key], let at = NSWorkspace.shared.urlForApplication(withBundleIdentifier: app.bundle),
          let text = brief.addingPercentEncoding(withAllowedCharacters: ok), let dir = folder.addingPercentEncoding(withAllowedCharacters: ok), let url = URL(string: app.link(text, dir)) else { return tell(.manual, "open") }
    tell(.opening)
    let alive = { self.run == turn }
    let open = { (then: @escaping (Bool) -> Void) in
      let config = NSWorkspace.OpenConfiguration()
      config.activates = false
      config.addsToRecentItems = false
      NSWorkspace.shared.open([url], withApplicationAt: at, configuration: config) { _, error in then(error == nil) }
    }
    queue.async {
      if Self.allowed, !self.clearOld(app, brief) { return tell(.manual, "send") }
      guard alive() else { return }
      open { opened in
        guard opened else { return tell(.manual, "open") }
        self.queue.async {
          // Carry on by itself once the person allows it.
          if !Self.allowed {
            tell(.needsPermission)
            let end = Date().addingTimeInterval(300)
            while !Self.allowed { guard alive(), Date() < end else { return }; Thread.sleep(forTimeInterval: 0.5) }
          }
          self.press(app, brief: brief, voice: voice, again: { open { _ in } }, alive: alive, tell: tell)
        }
      }
    }
  }

  /// Antigravity adds a link's text to whatever is already in its message box. Take out a brief left from an earlier try,
  /// never something the person wrote. True when the box is clear of it.
  @discardableResult private func clearOld(_ app: App, _ brief: String) -> Bool {
    guard app.bundle == "com.google.antigravity", let running = NSRunningApplication.runningApplications(withBundleIdentifier: app.bundle).first else { return true }
    func old() -> AXUIElement? { Screen(app.bundle)?.boxes.first { $0.0.trimmingCharacters(in: .whitespacesAndNewlines).hasPrefix(brief.prefix(40)) }?.1 }
    guard let box = old() else { return true }
    if AXUIElementSetAttributeValue(box, "AXValue" as CFString, "" as CFString) == .success, old() == nil { return true }
    AXUIElementSetAttributeValue(box, "AXFocused" as CFString, kCFBooleanTrue); Thread.sleep(forTimeInterval: 0.3)
    guard Screen.get(box, "AXFocused") as? Bool == true else { return false }
    for (key, flags) in [(CGKeyCode(0), CGEventFlags.maskCommand), (51, [])] {   // ⌘A, delete
      for down in [true, false] { let e = CGEvent(keyboardEventSource: nil, virtualKey: key, keyDown: down); e?.flags = flags; e?.postToPid(running.processIdentifier) }
      Thread.sleep(forTimeInterval: 0.3)
    }
    return old() == nil
  }

  private func press(_ app: App, brief: String, voice: String, again: () -> Void, alive: () -> Bool, tell: (Step, String) -> Void) {
    func until(_ seconds: Double, _ test: (Screen) -> AXUIElement?) -> AXUIElement? {
      let end = Date().addingTimeInterval(seconds)
      while Date() < end, alive() { if let s = Screen(app.bundle), let found = test(s) { return found }; Thread.sleep(forTimeInterval: 0.3) }
      return nil
    }
    // The first time, the app may ask whether to trust the session folder. That is the person's call: say so and wait.
    var asked = false, deadline = Date().addingTimeInterval(20), send: AXUIElement?, filled: Date?, retried = false
    // Newer apps keep their controls to themselves until their window has been on screen once, so a window on another desktop
    // or behind a full-screen app looks empty. Show it just long enough to read, then come back to Relay.
    let began = Date(); var shown = false, returned = false
    while send == nil, Date() < deadline, alive() {
      let now = Screen(app.bundle)
      if !shown, !asked, now?.boxes.isEmpty ?? true, Date().timeIntervalSince(began) > 3.5 { shown = true; deadline = max(deadline, Date().addingTimeInterval(25)); DispatchQueue.main.async { self.show(app.bundle) } }
      if shown, !returned, let now, !now.boxes.isEmpty { returned = true; DispatchQueue.main.async { self.back() } }
      if let s = now {
        if s.fields.contains(where: { Self.same($0, brief) }) { send = s.button(Self.send); filled = filled ?? Date() }
        // Antigravity can show the text while still taking its box for empty, when it is starting up: no Send appears. Put it in afresh.
        if send == nil, !retried, let since = filled, Date().timeIntervalSince(since) > 2.5 {
          retried = true
          if app.bundle == "com.google.antigravity", clearOld(app, brief) { deadline = Date().addingTimeInterval(20); again(); Thread.sleep(forTimeInterval: 1) }
        }
        if send == nil, !asked, s.button(Self.trust) != nil { asked = true; deadline = Date().addingTimeInterval(180); tell(.trust, "") }
      }
      if send == nil { Thread.sleep(forTimeInterval: 0.3) }
    }
    guard let send else { return tell(.manual, "send") }   // still in front if it was shown, ready for the person to press
    guard alive() else { return }
    tell(.sending, "")
    AXUIElementPerformAction(send, kAXPressAction as CFString)
    guard until(8, { s in s.fields.contains { Self.same($0, brief) } ? nil : s.root }) != nil else { return tell(.manual, "send") }
    // Voice can start once the reply to the brief has finished.
    Thread.sleep(forTimeInterval: 1.2)
    _ = until(45, { s in s.button(Self.stop) == nil ? s.root : nil })
    guard alive() else { return }
    var matched = false
    // Claude moved its voice list, and looking for it left Settings open over the voice button. Use the voice already chosen there.
    if app.bundle == "com.google.antigravity", !voice.isEmpty {
      matched = chooseProviderVoice(app, voice, until, alive)
    }
    guard alive() else { return }
    tell(.voice, "")
    // Claude sometimes carries voice into a new chat by itself. Then there is nothing to press.
    let already = { (s: Screen) in app.bundle == "com.anthropic.claudefordesktop" ? s.button(Self.ending) : nil }
    if let button = until(6, { already($0) ?? $0.button(Self.voice) }) { if Screen(app.bundle).flatMap(already) == nil { AXUIElementPerformAction(button, kAXPressAction as CFString) } }
    else if let keys = app.shortcut, let running = NSRunningApplication.runningApplications(withBundleIdentifier: app.bundle).first {
      for down in [true, false] { let e = CGEvent(keyboardEventSource: nil, virtualKey: keys.key, keyDown: down); e?.flags = keys.flags; e?.postToPid(running.processIdentifier) }
    } else { return tell(.manual, "voice") }
    guard until(12, { $0.button(Self.ending) }) != nil else { return tell(.manual, "voice") }
    tell(.inCall, "")
    if !voice.isEmpty, app.bundle == "com.openai.codex" {
      let result = choose(voice, until)
      matched = result != nil
      if result == true {
        // A new voice ends the call, so start it again. If it did not end, there is nothing to press.
        if let again = until(5, { $0.button(Self.ending) == nil ? $0.button(Self.voice) : nil }) { AXUIElementPerformAction(again, kAXPressAction as CFString) }
        guard until(12, { $0.button(Self.ending) }) != nil else { return tell(.manual, "voice") }
      }
    }
    tell(.done, matched ? voice : "")
  }

  /// ChatGPT lists its voices during a call: Voice settings, the current voice, the new one, Done.
  static let voices = "^(ember|cove|juniper|bubbie|maple|sol|breeze|spruce|santa|noor|opal|reef|avani|kavi|rowan|fern|ivy|flint|vale|arbor)$"
  /// Ends the voice call Relay started, so the app stops listening once the interview is over.
  /// Target the provider directly without taking keyboard focus away from Relay.
  func hangUp(_ key: String, done: @escaping (Bool) -> Void = { _ in }) {
    run += 1
    guard let app = Self.apps[key], Self.allowed else { return done(false) }
    queue.async {
      var ended = false
      for _ in 0..<3 where !ended {
        guard !NSRunningApplication.runningApplications(withBundleIdentifier: app.bundle).isEmpty else { ended = true; break }
        // Claude has no end button: turning its microphone off ends the call. Elsewhere that only mutes.
        guard let s = Screen(app.bundle), !s.buttons.isEmpty else { Thread.sleep(forTimeInterval: 0.5); continue }   // unreadable is not the same as ended
        guard let b = s.button(Self.hang) ?? s.button("^turn off microphone$") else {
          if s.button(Self.ending) == nil { ended = true; break }   // only ended when nothing on screen says otherwise
          Thread.sleep(forTimeInterval: 0.5); continue
        }
        AXUIElementPerformAction(b, kAXPressAction as CFString)
        for _ in 0..<8 where !ended { Thread.sleep(forTimeInterval: 0.3); if let now = Screen(app.bundle), !now.buttons.isEmpty, now.button(Self.ending) == nil { ended = true } }
      }
      Self.quiet()
      DispatchQueue.main.async { done(ended) }
    }
  }

  // Only send shortcuts to the provider process. Never use global keystrokes.
  private func chooseProviderVoice(_ app: App, _ voice: String,
      _ until: (Double, (Screen) -> AXUIElement?) -> AXUIElement?, _ alive: () -> Bool) -> Bool {
    let claude = app.bundle == "com.anthropic.claudefordesktop"
    let choices = claude ? ["Airy","Buttery","Mellow","Glassy","Rounded"] : ["Arlo","Fola","Finn","Cleo","Lora","Gero","Neno","Olin","Tari"]
    guard choices.contains(voice), alive(),
      let process = NSRunningApplication.runningApplications(withBundleIdentifier: app.bundle).first else { return false }
    func key(_ code: CGKeyCode, _ flags: CGEventFlags = []) {
      for down in [true,false] {
        let event = CGEvent(keyboardEventSource: nil, virtualKey: code, keyDown: down)
        event?.flags = flags
        event?.postToPid(process.processIdentifier)
      }
    }
    @discardableResult func press(_ el: AXUIElement?) -> Bool {
      guard alive(), let el else { return false }
      return AXUIElementPerformAction(el, kAXPressAction as CFString) == .success
    }
    let target = "^" + voice + "(?:$|[, •:–-])"
    let any = "^(" + choices.joined(separator:"|") + ")(?:$|[, •:–-])"
    key(43, .maskCommand)
    guard let section = until(3, { $0.button(claude ? "^capabilities$" : "^general$") ?? $0.button("^general$") }) else { return false }
    defer {
      if alive(), let page = Screen(app.bundle), page.button("^close settings$") != nil || page.button("^general$") != nil {
        if !press(page.button("^close settings$")) { key(53) }
      }
    }
    press(section)
    if claude {
      if until(1.5, { $0.radio(any) ?? $0.menu(any) ?? $0.button(any) }) == nil {
        press(Screen(app.bundle)?.button("^general$"))
      }
      if let selected = until(1, { $0.menu(any) }) {
        if Screen(app.bundle)?.menu(target) != nil { return true }
        guard press(selected) else { return false }
      }
      guard let option = until(2, { $0.radio(target) ?? $0.button(target) }) else { return false }
      if (Screen.get(option,"AXValue") as? NSNumber)?.boolValue == true { return true }
      guard press(option) else { return false }
      return until(1.5, { screen in
        if let radio = screen.radio(target), (Screen.get(radio,"AXValue") as? NSNumber)?.boolValue == true { return radio }
        return screen.menu(target) ?? screen.button("^" + voice + ".*selected")
      }) != nil
    }
    guard let page = Screen(app.bundle), page.containsLabel("voice mode") else { return false }
    if page.containsLabel(voice) { return true }
    guard press(page.rowButton(choices, "change")) else { return false }
    guard let use = until(3, { $0.rowButton([voice], "use") }), press(use) else {
      if alive() { key(53) }
      return false
    }
    return until(2, { $0.containsLabel(voice) && $0.rowButton([voice], "use") == nil ? $0.root : nil }) != nil
  }

  /// True when changed, false if already selected, nil when unconfirmed.
  private func choose(_ voice: String, _ until: (Double, (Screen) -> AXUIElement?) -> AXUIElement?) -> Bool? {
    func press(_ x: AXUIElement?) -> Bool { guard let x else { return false }; return AXUIElementPerformAction(x, kAXPressAction as CFString) == .success }
    guard voice.range(of: Self.voices, options: [.regularExpression,.caseInsensitive]) != nil else { return nil }
    guard press(until(1.5, { $0.button("^voice settings$") })) else { return nil }
    defer { _ = press(until(1.5, { $0.button("^close voice settings$") })) }
    guard let current = until(3, { $0.menu(Self.voices) }) else { return nil }
    if (Screen.get(current, "AXTitle") as? String)?.lowercased() == voice.lowercased() { return false }
    guard press(current), press(until(3, { $0.radio("^\(voice)$") })) else { return nil }
    Thread.sleep(forTimeInterval: 0.3)
    let changed = press(until(3, { $0.button("^done$") }))
    Thread.sleep(forTimeInterval: 0.8)
    return changed ? true : nil
  }

  /// The labelled controls of an app's front window.
  struct Screen {
    let root: AXUIElement, buttons: [(String, AXUIElement)], menus: [(String, AXUIElement)], radios: [(String, AXUIElement)], boxes: [(String, AXUIElement)]
    var labels: [(String,AXUIElement)] = []
    func containsLabel(_ name: String) -> Bool { labels.contains { $0.0.caseInsensitiveCompare(name) == .orderedSame } }
    func rowButton(_ names: [String], _ title: String) -> AXUIElement? {
      for (text, label) in labels where names.contains(text) {
        var row = label
        for _ in 0..<3 {
          guard let parent = Self.get(row,"AXParent") else { break }
          row = parent as! AXUIElement
          let group = buttons.filter { entry in
            guard entry.0.lowercased() == title else { return false }
            var item = entry.1
            for _ in 0..<3 {
              guard let p = Self.get(item,"AXParent") else { break }
              if CFEqual(row,p) { return true }
              item = p as! AXUIElement
            }
            return false
          }
          if group.count == 1 { return group[0].1 }
        }
      }
      return nil
    }
    var fields: [String] { boxes.map { $0.0 } }
    init?(_ bundle: String) {
      guard let app = NSRunningApplication.runningApplications(withBundleIdentifier: bundle).first else { return nil }
      let e = AXUIElementCreateApplication(app.processIdentifier); AXUIElementSetMessagingTimeout(e, 2)
      // Electron apps hide their controls until asked. ChatGPT stopped taking Electron's own switch and only knows the standard one,
      // which answers with an error even when it works.
      if AXUIElementSetAttributeValue(e, "AXManualAccessibility" as CFString, kCFBooleanTrue) != .success, !VoiceStart.woken.contains(app.processIdentifier) {
        AXUIElementSetAttributeValue(e, "AXEnhancedUserInterface" as CFString, kCFBooleanTrue); VoiceStart.woken.insert(app.processIdentifier)
      }
      guard let window = (Self.get(e, "AXFocusedWindow") ?? (Self.get(e, "AXWindows") as? [AnyObject])?.first) else { return nil }
      root = window as! AXUIElement
      var buttons: [(String, AXUIElement)] = [], menus = buttons, radios = buttons, boxes = buttons, texts = buttons, n = 0
      func walk(_ x: AXUIElement, _ depth: Int) {
        n += 1; if n > 6000 || depth > 80 { return }
        let role = Self.get(x, "AXRole") as? String ?? ""
        if role == "AXStaticText", let text = Self.get(x,"AXValue") as? String, text.count < 50 { texts.append((text,x)) }
        if ["AXButton", "AXCheckBox", "AXPopUpButton", "AXRadioButton","AXTab","AXMenuItem"].contains(role) {
          if (Self.get(x, "AXEnabled") as? Bool) ?? true { for k in ["AXTitle", "AXDescription", "AXHelp"] { if let t = Self.get(x, k) as? String, !t.isEmpty {
            if role == "AXPopUpButton" { menus.append((t, x)) } else if role == "AXRadioButton" { radios.append((t, x)) } else { buttons.append((t, x)) }
          } } }
        } else if role == "AXTextArea" || role == "AXTextField" { boxes.append((Self.get(x, "AXValue") as? String ?? "", x)) }
        for c in Self.get(x, "AXChildren") as? [AXUIElement] ?? [] { walk(c, depth + 1) }
      }
      walk(root, 0)
      // ChatGPT moves a call into a small floating window while its main one is behind others. Look there for the call's own buttons, and only those.
      let main = (buttons, menus, radios, boxes, texts)
      buttons = []
      for other in Self.get(e, "AXWindows") as? [AXUIElement] ?? [] where !CFEqual(other, root) { n = 0; walk(other, 0) }
      let call = buttons.filter { $0.0.range(of: VoiceStart.hang, options: [.regularExpression, .caseInsensitive]) != nil }
      (buttons, menus, radios, boxes, texts) = main; buttons += call
      self.buttons = buttons; self.menus = menus; self.radios = radios; self.boxes = boxes; self.labels = texts
    }
    func button(_ pattern: String) -> AXUIElement? { Self.first(buttons, pattern) }
    func menu(_ pattern: String) -> AXUIElement? { Self.first(menus, pattern) }
    func radio(_ pattern: String) -> AXUIElement? { Self.first(radios, pattern) }
    private static func first(_ list: [(String, AXUIElement)], _ pattern: String) -> AXUIElement? { list.first { $0.0.range(of: pattern, options: [.regularExpression, .caseInsensitive]) != nil }?.1 }
    static func get(_ x: AXUIElement, _ key: String) -> AnyObject? { var v: CFTypeRef?; return AXUIElementCopyAttributeValue(x, key as CFString, &v) == .success ? v : nil }
  }
}
