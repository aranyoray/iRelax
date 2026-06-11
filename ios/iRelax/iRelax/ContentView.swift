import SwiftUI
import Charts

struct ContentView: View {
    @EnvironmentObject var monitor: BlinkMonitor
    @State private var showSettings = false
    @State private var hideVideo = false

    private let accent = Color(red: 0.35, green: 0.66, blue: 1.0)

    var body: some View {
        ZStack {
            Color(red: 0.043, green: 0.071, blue: 0.125).ignoresSafeArea()

            ScrollView {
                VStack(spacing: 16) {
                    header
                    cameraCard
                    bpmHero
                    statGrid
                    chartCard
                    tipsCard
                }
                .padding()
            }

            if monitor.cueActive { CueBorder() }
            if monitor.onBreak { BreakOverlayView() }
        }
        .sheet(isPresented: $showSettings) { SettingsView() }
    }

    // MARK: - Header

    private var header: some View {
        HStack {
            VStack(alignment: .leading, spacing: 2) {
                Text("iRelax").font(.title.bold())
                Text("Blink-rate & eye-strain monitor")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            Spacer()
            Label("On-device", systemImage: "lock.fill")
                .font(.caption2)
                .padding(.horizontal, 10)
                .padding(.vertical, 5)
                .background(accent.opacity(0.15), in: Capsule())
                .foregroundStyle(accent)
            Button { showSettings = true } label: {
                Image(systemName: "gearshape.fill")
                    .font(.title3)
                    .foregroundStyle(.secondary)
            }
        }
    }

    // MARK: - Camera

    private var cameraCard: some View {
        VStack(spacing: 12) {
            ZStack {
                if monitor.isRunning {
                    CameraPreviewView(session: monitor.camera.session)
                        .blur(radius: hideVideo ? 28 : 0)
                        .overlay(alignment: .topLeading) { trackingBadges }
                } else {
                    idlePlaceholder
                }
            }
            .frame(height: 280)
            .frame(maxWidth: .infinity)
            .background(Color.black.opacity(0.4))
            .clipShape(RoundedRectangle(cornerRadius: 16))

            if monitor.isRunning {
                HStack {
                    Button(role: .destructive) { monitor.stop() } label: {
                        Label("Stop session", systemImage: "stop.fill")
                    }
                    .buttonStyle(.bordered)
                    Spacer()
                    Toggle("Hide video", isOn: $hideVideo)
                        .toggleStyle(.button)
                        .font(.caption)
                }
            }

            if let error = monitor.errorMessage {
                Text(error)
                    .font(.caption)
                    .foregroundStyle(.orange)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        .padding()
        .background(cardBackground)
    }

    private var trackingBadges: some View {
        HStack(spacing: 6) {
            badge(monitor.faceFound ? "Face tracked" : "No face",
                  color: monitor.faceFound ? .mint : .orange)
            if monitor.faceFound {
                badge(monitor.eyesClosed ? "Eyes closed" : "Eyes open", color: .secondary)
            }
        }
        .padding(8)
    }

    private func badge(_ text: String, color: Color) -> some View {
        Text(text)
            .font(.caption2)
            .padding(.horizontal, 8)
            .padding(.vertical, 4)
            .background(.black.opacity(0.55), in: Capsule())
            .foregroundStyle(color)
    }

    private var idlePlaceholder: some View {
        VStack(spacing: 12) {
            Image(systemName: "eye")
                .font(.system(size: 44))
                .foregroundStyle(accent)
                .symbolEffect(.pulse)
            Text("Protect your eyes while you study")
                .font(.headline)
            Text("Screen time can cut your blink rate in half, drying out your eyes. iRelax counts your blinks and gently nudges you — entirely on this device.")
                .font(.caption)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
                .padding(.horizontal)
            Button {
                Task { await monitor.start() }
            } label: {
                Label("Start monitoring", systemImage: "play.fill")
                    .padding(.horizontal, 12)
                    .padding(.vertical, 4)
            }
            .buttonStyle(.borderedProminent)
            .tint(accent)
        }
        .padding()
    }

    // MARK: - BPM hero

    private var bpmHero: some View {
        HStack(spacing: 20) {
            VStack(alignment: .leading, spacing: 6) {
                HStack(alignment: .firstTextBaseline, spacing: 4) {
                    Text(monitor.isRunning && monitor.sessionSeconds > 15
                         ? "\(Int(monitor.blinksPerMinute.rounded()))" : "–")
                        .font(.system(size: 46, weight: .bold, design: .rounded))
                        .contentTransition(.numericText())
                    Text("blinks/min")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                Text(monitor.statusText)
                    .font(.footnote)
                    .foregroundStyle(monitor.statusColor)
            }
            Spacer()
            gauge
        }
        .padding()
        .background(cardBackground)
        .overlay(
            RoundedRectangle(cornerRadius: 16)
                .stroke(monitor.cueActive ? accent.opacity(0.7) : .clear, lineWidth: 1.5)
        )
        .animation(.easeInOut(duration: 0.6), value: monitor.cueActive)
    }

    private var gauge: some View {
        let frac = min(max(monitor.blinksPerMinute / 20, 0), 1)
        let healthy = monitor.blinksPerMinute >= Double(monitor.threshold)
        return ZStack {
            Circle()
                .trim(from: 0, to: 0.75)
                .stroke(Color.white.opacity(0.08), style: .init(lineWidth: 10, lineCap: .round))
            Circle()
                .trim(from: 0, to: 0.75 * frac)
                .stroke(healthy ? Color.mint : accent,
                        style: .init(lineWidth: 10, lineCap: .round))
                .animation(.easeOut(duration: 0.8), value: frac)
            Image(systemName: "eye.fill")
                .foregroundStyle(healthy ? Color.mint : accent)
        }
        .rotationEffect(.degrees(135))
        .frame(width: 84, height: 84)
    }

    // MARK: - Stats

    private var statGrid: some View {
        LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 12) {
            statCard(value: "\(monitor.totalBlinks)", label: "Blinks this session")
            statCard(value: monitor.sessionClock, label: "Session time")
            statCard(value: "\(monitor.alertCount)", label: "Low-blink alerts")
            statCard(value: monitor.breaksEnabled ? monitor.breakClock : "Off",
                     label: "Next 20-20-20 break")
        }
    }

    private func statCard(value: String, label: String) -> some View {
        VStack(spacing: 4) {
            Text(value)
                .font(.title2.bold())
                .monospacedDigit()
            Text(label)
                .font(.caption2)
                .foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 14)
        .background(cardBackground)
    }

    // MARK: - Chart

    private var chartCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Blink rate over time").font(.headline)
            if monitor.history.count < 2 {
                Text("Start a session to see your blink rate…")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity, minHeight: 120)
            } else {
                Chart {
                    RectangleMark(
                        xStart: .value("Start", monitor.history.first!.minute),
                        xEnd: .value("End", monitor.history.last!.minute),
                        yStart: .value("Low", monitor.threshold),
                        yEnd: .value("High", 20)
                    )
                    .foregroundStyle(Color.mint.opacity(0.08))

                    RuleMark(y: .value("Target", monitor.threshold))
                        .lineStyle(.init(lineWidth: 1, dash: [4, 4]))
                        .foregroundStyle(Color.mint.opacity(0.5))

                    ForEach(monitor.history) { sample in
                        LineMark(x: .value("Minutes", sample.minute),
                                 y: .value("Blinks/min", sample.bpm))
                            .foregroundStyle(accent)
                            .interpolationMethod(.catmullRom)
                        AreaMark(x: .value("Minutes", sample.minute),
                                 y: .value("Blinks/min", sample.bpm))
                            .foregroundStyle(accent.opacity(0.08))
                            .interpolationMethod(.catmullRom)
                    }
                }
                .chartYScale(domain: 0...25)
                .chartXAxisLabel("minutes", alignment: .trailing)
                .frame(height: 160)
            }
        }
        .padding()
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(cardBackground)
    }

    // MARK: - Tips

    private var tipsCard: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Why this matters").font(.headline)
            tip("Normal blink rate is 15–20 per minute.")
            tip("On screens it often drops below 7 — over a 50% reduction.")
            tip("Low blink rates dry the tear film, causing Computer Vision Syndrome: dry eyes, blurry vision, headaches.")
            tip("When the screen edge glows blue, blink fully a few times.")
        }
        .padding()
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(cardBackground)
    }

    private func tip(_ text: String) -> some View {
        HStack(alignment: .top, spacing: 8) {
            Circle().fill(accent).frame(width: 5, height: 5).padding(.top, 6)
            Text(text).font(.caption).foregroundStyle(.secondary)
        }
    }

    private var cardBackground: some View {
        RoundedRectangle(cornerRadius: 16)
            .fill(Color(red: 0.082, green: 0.122, blue: 0.2))
    }
}

/// Soothing pulsing blue border shown when the blink rate is too low.
struct CueBorder: View {
    @State private var pulsing = false

    var body: some View {
        RoundedRectangle(cornerRadius: 38)
            .stroke(Color(red: 0.35, green: 0.66, blue: 1.0), lineWidth: pulsing ? 22 : 8)
            .blur(radius: pulsing ? 26 : 12)
            .opacity(pulsing ? 0.85 : 0.45)
            .ignoresSafeArea()
            .allowsHitTesting(false)
            .animation(.easeInOut(duration: 1.6).repeatForever(autoreverses: true), value: pulsing)
            .onAppear { pulsing = true }
            .transition(.opacity)
    }
}

#Preview {
    ContentView().environmentObject(BlinkMonitor())
}
