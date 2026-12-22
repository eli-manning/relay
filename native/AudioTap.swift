import CoreAudio
import Foundation

/// Listens to the sound one app is playing, using a Core Audio process tap.
/// Needs only the "System Audio Recording" permission, never the screen.
final class AudioTap {
    struct Failure: LocalizedError {
        let step: String, code: OSStatus
        var errorDescription: String? { "Could not \(step) (error \(code))." }
    }
    private var tap = AudioObjectID(kAudioObjectUnknown)
    private var device = AudioObjectID(kAudioObjectUnknown)
    private var proc: AudioDeviceIOProcID?
    private let queue = DispatchQueue(label: "Relay.AudioTap", qos: .userInteractive)
    private var pending = Data()
    private(set) var processes: [AudioObjectID] = []

    static func address(_ s: AudioObjectPropertySelector) -> AudioObjectPropertyAddress {
        AudioObjectPropertyAddress(mSelector: s, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
    }
    static func string(_ id: AudioObjectID, _ s: AudioObjectPropertySelector) -> String? {
        var a = address(s), value: Unmanaged<CFString>?, size = UInt32(MemoryLayout<Unmanaged<CFString>?>.size)
        guard AudioObjectGetPropertyData(id, &a, 0, nil, &size, &value) == noErr else { return nil }
        return value?.takeRetainedValue() as String?
    }
    static func flag(_ id: AudioObjectID, _ s: AudioObjectPropertySelector) -> Bool {
        var a = address(s), v: UInt32 = 0, size = UInt32(4)
        return AudioObjectGetPropertyData(id, &a, 0, nil, &size, &v) == noErr && v != 0
    }
    static func all() -> [AudioObjectID] {
        let system = AudioObjectID(kAudioObjectSystemObject)
        var a = address(kAudioHardwarePropertyProcessObjectList), size: UInt32 = 0
        guard AudioObjectGetPropertyDataSize(system, &a, 0, nil, &size) == noErr, size > 0 else { return [] }
        var ids = [AudioObjectID](repeating: 0, count: Int(size) / MemoryLayout<AudioObjectID>.size)
        guard AudioObjectGetPropertyData(system, &a, 0, nil, &size, &ids) == noErr else { return [] }
        return Array(ids.prefix(Int(size) / MemoryLayout<AudioObjectID>.size))
    }
    /// The app itself plus its helper processes ("com.example.app.helper").
    static func matching(_ bundles: [String]) -> [AudioObjectID] {
        all().filter { id in
            guard let b = string(id, kAudioProcessPropertyBundleID) else { return false }
            return bundles.contains { b == $0 || b.hasPrefix($0 + ".") }
        }.sorted()
    }
    static func playing(_ ids: [AudioObjectID]) -> Bool { ids.contains { flag($0, kAudioProcessPropertyIsRunningOutput) } }

    /// Whether sound goes to someone's ears or into the room, where the microphone would pick it up again.
    static func onHeadphones() -> Bool {
        var a = address(kAudioHardwarePropertyDefaultOutputDevice), device = AudioObjectID(kAudioObjectUnknown), size = UInt32(MemoryLayout<AudioObjectID>.size)
        guard AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &a, 0, nil, &size, &device) == noErr else { return false }
        var t = address(kAudioDevicePropertyTransportType), transport: UInt32 = 0; size = 4
        AudioObjectGetPropertyData(device, &t, 0, nil, &size, &transport)
        let name = (string(device, kAudioObjectPropertyName) ?? "").lowercased()
        if ["speaker", "homepod", "soundbar", "display", "monitor", "tv"].contains(where: name.contains) { return false }
        switch transport {
        case kAudioDeviceTransportTypeBuiltIn:
            var s = AudioObjectPropertyAddress(mSelector: kAudioDevicePropertyDataSource, mScope: kAudioDevicePropertyScopeOutput, mElement: kAudioObjectPropertyElementMain), source: UInt32 = 0; size = 4
            return AudioObjectGetPropertyData(device, &s, 0, nil, &size, &source) == noErr ? source != 0x6973706B /* 'ispk' */ : name.contains("headphone")
        case kAudioDeviceTransportTypeBluetooth, kAudioDeviceTransportTypeBluetoothLE, kAudioDeviceTransportTypeUSB: return true
        default: return false
        }
    }
    func start(_ ids: [AudioObjectID], mute: Bool = false, onAudio: @escaping (Double, Data) -> Void) throws {
        stop()
        func check(_ code: OSStatus, _ step: String) throws { if code != noErr { stop(); throw Failure(step: step, code: code) } }
        let description = CATapDescription(monoMixdownOfProcesses: ids)
        description.name = "Relay"; description.isPrivate = true; description.muteBehavior = mute ? .mutedWhenTapped : .unmuted
        try check(AudioHardwareCreateProcessTap(description, &tap), "listen to the voice app")
        var a = Self.address(kAudioTapPropertyFormat), format = AudioStreamBasicDescription()
        var size = UInt32(MemoryLayout<AudioStreamBasicDescription>.size)
        try check(AudioObjectGetPropertyData(tap, &a, 0, nil, &size, &format), "read the audio format")
        let spec: [String: Any] = [
            kAudioAggregateDeviceNameKey: "Relay", kAudioAggregateDeviceUIDKey: UUID().uuidString,
            kAudioAggregateDeviceIsPrivateKey: true, kAudioAggregateDeviceTapAutoStartKey: false,
            kAudioAggregateDeviceTapListKey: [[kAudioSubTapUIDKey: description.uuid.uuidString, kAudioSubTapDriftCompensationKey: true]],
        ]
        try check(AudioHardwareCreateAggregateDevice(spec as CFDictionary, &device), "open the audio stream")
        let rate = format.mSampleRate, chunk = Int(rate * 0.02) * 4
        pending.removeAll()
        try check(AudioDeviceCreateIOProcIDWithBlock(&proc, device, queue) { [weak self] _, input, _, _, _ in
            guard let self, let buffer = UnsafeMutableAudioBufferListPointer(UnsafeMutablePointer(mutating: input)).first,
                  let bytes = buffer.mData else { return }
            self.pending.append(bytes.assumingMemoryBound(to: UInt8.self), count: Int(buffer.mDataByteSize))
            if self.pending.count >= chunk { let out = self.pending; self.pending = Data(); onAudio(rate, out) }
        }, "read the audio stream")
        try check(AudioDeviceStart(device, proc), "start listening")
        processes = ids
    }
    func stop() {
        if device != kAudioObjectUnknown {
            if let proc { AudioDeviceStop(device, proc); AudioDeviceDestroyIOProcID(device, proc) }
            AudioHardwareDestroyAggregateDevice(device)
        }
        if tap != kAudioObjectUnknown { AudioHardwareDestroyProcessTap(tap) }
        proc = nil; device = AudioObjectID(kAudioObjectUnknown); tap = AudioObjectID(kAudioObjectUnknown); processes = []
    }
    deinit { stop() }
}
