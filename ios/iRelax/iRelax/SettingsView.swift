import SwiftUI

struct SettingsView: View {
    @EnvironmentObject var monitor: BlinkMonitor
    @Environment(\.dismiss) private var dismiss

    private let sensitivityLabels = [1: "Very low", 2: "Low", 3: "Normal", 4: "High", 5: "Very high"]

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Stepper(value: $monitor.threshold, in: 6...16) {
                        LabeledContent("Healthy blink threshold", value: "\(monitor.threshold)/min")
                    }
                } footer: {
                    Text("Alert me when my blink rate stays below this. Eye doctors suggest 10–12+ blinks per minute.")
                }

                Section {
                    Picker("Detection sensitivity", selection: $monitor.sensitivity) {
                        ForEach(1...5, id: \.self) { level in
                            Text(sensitivityLabels[level] ?? "\(level)").tag(level)
                        }
                    }
                } footer: {
                    Text("Raise this if your blinks are being missed — for example with glasses or in dim lighting.")
                }

                Section {
                    Stepper(value: $monitor.breakIntervalMinutes, in: 5...40, step: 5) {
                        LabeledContent("Break interval", value: "\(monitor.breakIntervalMinutes) min")
                    }
                    Toggle("20-20-20 break reminders", isOn: $monitor.breaksEnabled)
                } header: {
                    Text("Breaks")
                }

                Section {
                    Toggle("Blue border blink cue", isOn: $monitor.cueEnabled)
                    Toggle("Gentle haptics with cues", isOn: $monitor.hapticsEnabled)
                } header: {
                    Text("Cues")
                }

                Section {
                    Text("iRelax analyzes camera frames in memory using Apple's on-device Vision framework. No video, images, or statistics ever leave your device.")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                } header: {
                    Text("Privacy")
                }
            }
            .navigationTitle("Settings")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }
                }
            }
        }
        .preferredColorScheme(.dark)
    }
}

#Preview {
    SettingsView().environmentObject(BlinkMonitor())
}
