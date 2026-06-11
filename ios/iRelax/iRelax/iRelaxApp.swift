import SwiftUI

@main
struct iRelaxApp: App {
    @StateObject private var monitor = BlinkMonitor()

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environmentObject(monitor)
                .preferredColorScheme(.dark)
        }
    }
}
