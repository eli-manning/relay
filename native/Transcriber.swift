import Foundation
import Speech
import AVFoundation

/// On-device speech-to-text for both sides of the interview.
/// "you" comes from the microphone; "them" comes from the voice app's tapped audio.
/// Nothing leaves the Mac: recognition is forced on-device when the Mac supports it.
final class Transcriber {
  /// who, text, isFinal, start (ms since 1970), end (ms)
  var onText: (String, String, Bool, Double, Double) -> Void = { _, _, _, _, _ in }
  var onError: (String) -> Void = { _ in }
  private let recognizer = SFSpeechRecognizer(locale: Locale(identifier: "en-US"))
  private let engine = AVAudioEngine()
  private let queue = DispatchQueue(label: "relay.transcriber")
  private var lanes: [String: Lane] = [:]
  private var themLoud: [(from: Double, to: Double)] = []
  /// How much later (ms) the interviewer is heard than tapped, while Relay plays the voice itself.
  var playDelay = 0.0
  private var idle: Timer?
  private var errorCount = 0
  private var didReportError = false
  private(set) var running = false

  final class Lane {
    let who: String
    var request: SFSpeechAudioBufferRecognitionRequest?
    var task: SFSpeechRecognitionTask?
    var text = "", began = 0.0, updated = 0.0
    init(_ who: String) { self.who = who }
  }

  static func now() -> Double { Date().timeIntervalSince1970 * 1000 }

  func start(_ done: @escaping (String?) -> Void) {
    SFSpeechRecognizer.requestAuthorization { status in
      guard status == .authorized else { DispatchQueue.main.async { done("Allow Relay under System Settings → Privacy & Security → Speech Recognition.") }; return }
      AVCaptureDevice.requestAccess(for: .audio) { ok in
        DispatchQueue.main.async {
          guard ok else { done("Allow Relay under System Settings → Privacy & Security → Microphone."); return }
          guard let r = self.recognizer, r.isAvailable else { done("Speech recognition is not available right now."); return }
          do { try self.startMic(); self.running = true; self.errorCount = 0; self.didReportError = false
            self.idle = Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { [weak self] _ in self?.flushIdle() }
            done(nil)
          } catch { done("Microphone failed: \(error.localizedDescription)") }
        }
      }
    }
  }

  func stop() {
    running = false; idle?.invalidate(); idle = nil
    engine.inputNode.removeTap(onBus: 0); engine.stop()
    queue.sync { for lane in lanes.values { finish(lane, emit: true) }; lanes = [:] }
  }

  private func startMic() throws {
    let input = engine.inputNode, format = input.outputFormat(forBus: 0)
    input.removeTap(onBus: 0)
    input.installTap(onBus: 0, bufferSize: 2048, format: format) { [weak self] buffer, _ in
      guard let self else { return }
      // Half-duplex: while the interviewer is audible, the mic mostly hears the speakers. Feed silence instead.
      if self.themAudible(), let data = buffer.floatChannelData {
        for c in 0..<Int(buffer.format.channelCount) { memset(data[c], 0, Int(buffer.frameLength) * 4) }
      }
      self.append(buffer, to: "you")
    }
    engine.prepare(); try engine.start()
  }

  private func themAudible() -> Bool { let t = Self.now(); return queue.sync { themLoud.removeAll { $0.to < t }; return themLoud.contains { $0.from <= t } } }

  /// Interviewer audio from the process tap: mono Float32 at `rate`.
  func feedThem(rate: Double, data: Data) {
    guard running, let format = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: rate, channels: 1, interleaved: false) else { return }
    let frames = data.count / 4
    guard frames > 0, let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(frames)) else { return }
    buffer.frameLength = AVAudioFrameCount(frames)
    var energy: Float = 0
    data.withUnsafeBytes { raw in
      let src = raw.bindMemory(to: Float.self)
      for i in 0..<frames { let x = src[i]; buffer.floatChannelData![0][i] = x; energy += x * x }
    }
    if energy / Float(frames) > 0.0002 { let t = Self.now() + playDelay; queue.async { if let last = self.themLoud.last, t <= last.to { self.themLoud[self.themLoud.count - 1].to = t + 350 } else { self.themLoud.append((t, t + 350)) } } }
    append(buffer, to: "them")
  }

  private func append(_ buffer: AVAudioPCMBuffer, to who: String) {
    queue.async {
      let lane = self.lanes[who] ?? { let l = Lane(who); self.lanes[who] = l; return l }()
      if lane.request == nil { self.begin(lane) }
      lane.request?.append(buffer)
    }
  }

  private func begin(_ lane: Lane) {
    guard let recognizer else { return }
    let req = SFSpeechAudioBufferRecognitionRequest()
    req.shouldReportPartialResults = true
    if recognizer.supportsOnDeviceRecognition { req.requiresOnDeviceRecognition = true }
    if #available(macOS 13, *) { req.addsPunctuation = true }
    req.taskHint = .dictation
    lane.request = req; lane.text = ""; lane.began = 0
    lane.task = recognizer.recognitionTask(with: req) { [weak self, weak lane] result, error in
      guard let self, let lane else { return }
      self.queue.async {
        guard lane.request === req else { return }
        if let result {
          let text = result.bestTranscription.formattedString
          if !text.isEmpty && text != lane.text {
            let t = Self.now(); if lane.began == 0 { lane.began = t }
            lane.text = text; lane.updated = t
            let b = lane.began
            DispatchQueue.main.async { self.onText(lane.who, text, false, b, t) }
          }
          if result.isFinal { self.errorCount = 0; self.finish(lane, emit: true) }
        } else if let error = error as NSError? {
          let benign = [216, 301, 1110].contains(error.code) // canceled / no speech detected
          if !benign {
            self.errorCount += 1
            if self.errorCount >= 2 && !self.didReportError {
              self.didReportError = true
              let msg = "On-device Speech error (\(error.domain) \(error.code)): \(error.localizedDescription)"
              DispatchQueue.main.async { self.onError(msg) }
            }
          }
          self.finish(lane, emit: true)
        }
      }
    }
  }

  /// End the current utterance: emit it as final and start a fresh request on the next audio.
  private func finish(_ lane: Lane, emit: Bool) {
    let text = lane.text, b = lane.began, e = lane.updated
    lane.request?.endAudio(); lane.task?.cancel(); lane.request = nil; lane.task = nil; lane.text = ""; lane.began = 0
    if emit && !text.isEmpty { DispatchQueue.main.async { self.onText(lane.who, text, true, b, e) } }
  }

  /// A pause of ~1.3 s (or a very long utterance) closes the current sentence group.
  private func flushIdle() {
    queue.async {
      let now = Self.now()
      for lane in self.lanes.values where !lane.text.isEmpty && (now - lane.updated > 1600 || now - lane.began > 45000) { self.finish(lane, emit: true) }
    }
  }
}
