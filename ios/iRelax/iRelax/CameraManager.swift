import AVFoundation
import UIKit

/// Owns the front-camera capture session and hands video frames to a consumer.
/// The feed never leaves the device — frames are analyzed in memory and discarded.
final class CameraManager: NSObject, AVCaptureVideoDataOutputSampleBufferDelegate {

    let session = AVCaptureSession()
    private let videoQueue = DispatchQueue(label: "irelax.camera", qos: .userInitiated)
    private var frameHandler: ((CVPixelBuffer) -> Void)?
    private var frameCount = 0

    enum CameraError: LocalizedError {
        case denied, unavailable

        var errorDescription: String? {
            switch self {
            case .denied:
                return "Camera access is denied. Enable it in Settings → iRelax. Video is analyzed on-device only and never recorded."
            case .unavailable:
                return "No front camera is available on this device."
            }
        }
    }

    func start(onFrame: @escaping (CVPixelBuffer) -> Void) async throws {
        frameHandler = onFrame

        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .authorized:
            break
        case .notDetermined:
            guard await AVCaptureDevice.requestAccess(for: .video) else { throw CameraError.denied }
        default:
            throw CameraError.denied
        }

        if session.inputs.isEmpty {
            try configureSession()
        }

        videoQueue.async { [session] in
            if !session.isRunning { session.startRunning() }
        }
    }

    func stop() {
        videoQueue.async { [session] in
            if session.isRunning { session.stopRunning() }
        }
    }

    private func configureSession() throws {
        guard let device = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .front),
              let input = try? AVCaptureDeviceInput(device: device)
        else { throw CameraError.unavailable }

        session.beginConfiguration()
        session.sessionPreset = .vga640x480 // plenty for landmark detection, easy on battery
        session.addInput(input)

        let output = AVCaptureVideoDataOutput()
        output.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA]
        output.alwaysDiscardsLateVideoFrames = true
        output.setSampleBufferDelegate(self, queue: videoQueue)
        session.addOutput(output)
        session.commitConfiguration()
    }

    // MARK: - AVCaptureVideoDataOutputSampleBufferDelegate

    func captureOutput(_ output: AVCaptureOutput,
                       didOutput sampleBuffer: CMSampleBuffer,
                       from connection: AVCaptureConnection) {
        // Analyze every other frame (~15 fps): blinks last 100–400 ms,
        // so this never misses one but halves the battery cost.
        frameCount += 1
        guard frameCount % 2 == 0,
              let pixelBuffer = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
        frameHandler?(pixelBuffer)
    }
}
