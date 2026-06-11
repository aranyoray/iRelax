import Foundation
import Combine
import SwiftUI
import UIKit

/// Session brain: turns raw blink events into blinks-per-minute, decides when
/// to show the soothing blue cue, and runs the 20-20-20 break schedule.
@MainActor
final class BlinkMonitor: ObservableObject {

    // MARK: - Published state for the UI

    @Published var isRunning = false
    @Published var faceFound = false
    @Published var eyesClosed = false
    @Published var blinksPerMinute: Double = 0
    @Published var totalBlinks = 0
    @Published var alertCount = 0
    @Published var sessionSeconds = 0
    @Published var cueActive = false
    @Published var onBreak = false
    @Published var breakSecondsRemaining = 20
    @Published var secondsUntilBreak = 0
    @Published var isWarmedUp = false
    @Published var errorMessage: String?
    @Published var history: [RateSample] = []

    struct RateSample: Identifiable {
        let id = UUID()
        let minute: Double
        let bpm: Double
    }

    // MARK: - Settings (persisted)

    @AppStorage("threshold") var threshold = 11 {
        didSet { objectWillChange.send() }
    }
    @AppStorage("sensitivity") var sensitivity = 3 {
        didSet {
            detector.sensitivity = sensitivity
            objectWillChange.send()
        }
    }
    @AppStorage("breakIntervalMinutes") var breakIntervalMinutes = 20 {
        didSet { objectWillChange.send() }
    }
    @AppStorage("cueEnabled") var cueEnabled = true {
        didSet { objectWillChange.send() }
    }
    @AppStorage("breaksEnabled") var breaksEnabled = true {
        didSet { objectWillChange.send() }
    }
    @AppStorage("hapticsEnabled") var hapticsEnabled = true {
        didSet { objectWillChange.send() }
    }

    // MARK: - Internals

    let camera = CameraManager()
    private let detector = BlinkDetector()

    private var blinkTimes: [Date] = []
    private var sessionStart = Date()
    private var lowSince: Date?
    private var cueShownAt: Date?
    private var breakDueAt = Date()
    private var ticker: AnyCancellable?

    private let warmupSeconds = 75
    private let alertSustainSeconds: TimeInterval = 20
    private let cueMinimumSeconds: TimeInterval = 8

    init() {
        detector.sensitivity = sensitivity
        detector.onBlink = { [weak self] time in
            Task { @MainActor in self?.recordBlink(at: time) }
        }
        detector.onFrame = { [weak self] frame in
            Task { @MainActor in
                self?.faceFound = frame.faceFound
                self?.eyesClosed = frame.eyesClosed
            }
        }
    }

    // MARK: - Session control

    func start() async {
        errorMessage = nil
        do {
            try await camera.start { [detector] buffer in
                detector.process(pixelBuffer: buffer)
            }
        } catch {
            errorMessage = error.localizedDescription
            return
        }

        sessionStart = Date()
        blinkTimes = []
        totalBlinks = 0
        alertCount = 0
        sessionSeconds = 0
        history = []
        lowSince = nil
        isWarmedUp = false
        cueActive = false
        onBreak = false
        breakDueAt = Date().addingTimeInterval(Double(breakIntervalMinutes) * 60)
        isRunning = true
        UIApplication.shared.isIdleTimerDisabled = true

        ticker = Timer.publish(every: 1, on: .main, in: .common)
            .autoconnect()
            .sink { [weak self] _ in self?.tick() }
    }

    func stop() {
        camera.stop()
        ticker?.cancel()
        isRunning = false
        cueActive = false
        onBreak = false
        faceFound = false
        UIApplication.shared.isIdleTimerDisabled = false
    }

    // MARK: - Blink accounting

    private func recordBlink(at time: Date) {
        guard isRunning else { return }
        blinkTimes.append(time)
        totalBlinks += 1
    }

    private func currentBpm(now: Date) -> Double {
        blinkTimes.removeAll { now.timeIntervalSince($0) > 60 }
        let elapsed = now.timeIntervalSince(sessionStart)
        if elapsed < 60 {
            // Scale up during the first minute so the reading means something early.
            return Double(blinkTimes.count) * 60 / max(elapsed, 5)
        }
        return Double(blinkTimes.count)
    }

    private func tick() {
        let now = Date()
        sessionSeconds = Int(now.timeIntervalSince(sessionStart))
        isWarmedUp = sessionSeconds >= warmupSeconds
        blinksPerMinute = currentBpm(now: now)

        if breaksEnabled && !onBreak {
            secondsUntilBreak = max(0, Int(breakDueAt.timeIntervalSince(now)))
            if secondsUntilBreak == 0 { startBreak() }
        }

        if onBreak {
            breakSecondsRemaining -= 1
            if breakSecondsRemaining <= 0 { endBreak() }
        }

        evaluateCue(now: now)

        if isWarmedUp && sessionSeconds % 5 == 0 {
            history.append(RateSample(minute: Double(sessionSeconds) / 60,
                                      bpm: min(blinksPerMinute, 25)))
            if history.count > 1500 { history.removeFirst() }
        }
    }

    // MARK: - Soothing cue

    private func evaluateCue(now: Date) {
        guard isWarmedUp, faceFound, !onBreak, cueEnabled else {
            cueActive = false
            lowSince = nil
            return
        }

        if blinksPerMinute < Double(threshold) {
            if lowSince == nil { lowSince = now }
            if let since = lowSince,
               now.timeIntervalSince(since) >= alertSustainSeconds,
               !cueActive {
                cueActive = true
                cueShownAt = now
                alertCount += 1
                if hapticsEnabled {
                    UIImpactFeedbackGenerator(style: .soft).impactOccurred()
                }
            }
        } else {
            lowSince = nil
            // Hysteresis: drop the cue only once clearly recovered.
            if cueActive,
               blinksPerMinute >= Double(threshold + 2),
               let shown = cueShownAt,
               now.timeIntervalSince(shown) >= cueMinimumSeconds {
                cueActive = false
            }
        }
    }

    // MARK: - 20-20-20 breaks

    private func startBreak() {
        onBreak = true
        cueActive = false
        breakSecondsRemaining = 20
        if hapticsEnabled {
            UINotificationFeedbackGenerator().notificationOccurred(.success)
        }
    }

    func endBreak() {
        onBreak = false
        breakDueAt = Date().addingTimeInterval(Double(breakIntervalMinutes) * 60)
    }

    // MARK: - Derived display helpers

    var statusText: String {
        if !isRunning { return "Not monitoring" }
        if !faceFound { return "Position your face in view of the camera" }
        if !isWarmedUp { return "Calibrating — keep studying as usual…" }
        if blinksPerMinute >= Double(threshold) { return "Healthy blink rate — nice!" }
        return "Below your \(threshold)/min target — remember to blink"
    }

    var statusColor: Color {
        if !isRunning || !isWarmedUp { return .secondary }
        if !faceFound { return .orange }
        return blinksPerMinute >= Double(threshold) ? .mint : Color(red: 0.35, green: 0.66, blue: 1.0)
    }

    var sessionClock: String { Self.clock(sessionSeconds) }
    var breakClock: String { Self.clock(secondsUntilBreak) }

    static func clock(_ seconds: Int) -> String {
        String(format: "%d:%02d", seconds / 60, seconds % 60)
    }
}
