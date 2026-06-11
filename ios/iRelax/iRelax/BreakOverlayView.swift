import SwiftUI

/// Full-screen 20-20-20 break: look at something 20 feet away for 20 seconds.
struct BreakOverlayView: View {
    @EnvironmentObject var monitor: BlinkMonitor
    @State private var floating = false

    var body: some View {
        ZStack {
            Color(red: 0.024, green: 0.047, blue: 0.094)
                .opacity(0.96)
                .ignoresSafeArea()

            VStack(spacing: 16) {
                Image(systemName: "eye.fill")
                    .font(.system(size: 52))
                    .foregroundStyle(Color(red: 0.35, green: 0.66, blue: 1.0))
                    .offset(y: floating ? -8 : 8)
                    .animation(.easeInOut(duration: 1.5).repeatForever(autoreverses: true),
                               value: floating)
                    .onAppear { floating = true }

                Text("Time for a 20-20-20 break")
                    .font(.title2.bold())

                Text("Look at something **20 feet away** for **20 seconds**.\nLet your eyes refocus and blink naturally.")
                    .font(.callout)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)

                Text("\(monitor.breakSecondsRemaining)")
                    .font(.system(size: 64, weight: .bold, design: .rounded))
                    .foregroundStyle(Color(red: 0.35, green: 0.66, blue: 1.0))
                    .contentTransition(.numericText(countsDown: true))
                    .animation(.snappy, value: monitor.breakSecondsRemaining)

                Button("Skip break") { monitor.endBreak() }
                    .buttonStyle(.bordered)
            }
            .padding(32)
        }
        .transition(.opacity)
    }
}

#Preview {
    BreakOverlayView().environmentObject(BlinkMonitor())
}
