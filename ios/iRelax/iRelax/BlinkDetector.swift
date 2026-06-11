import Vision
import CoreVideo

/// Detects blinks from camera frames using Apple's Vision framework.
///
/// For each frame, `VNDetectFaceLandmarksRequest` returns the eye contours
/// (6 points per eye). We compute the classic Eye Aspect Ratio (EAR):
///
///     EAR = (‖p1−p5‖ + ‖p2−p4‖) / (2 · ‖p0−p3‖)
///
/// EAR is high (~0.25–0.35) while the eye is open and collapses toward 0 when
/// it closes. A blink is one open → closed → open transition, detected with
/// hysteresis so noise at the boundary never double-counts, and rejected if
/// the eyes stay closed too long (that's resting, not blinking).
final class BlinkDetector {

    struct FrameState {
        let faceFound: Bool
        let eyesClosed: Bool
        let ear: Double
    }

    /// Called on the camera queue when a complete blink is detected.
    var onBlink: ((Date) -> Void)?
    /// Called on the camera queue every analyzed frame.
    var onFrame: ((FrameState) -> Void)?

    /// Sensitivity 1...5; higher closes the thresholds gap so subtler blinks count.
    var sensitivity: Int = 3 {
        didSet { applySensitivity() }
    }

    private var closeThreshold = 0.16
    private var openThreshold = 0.21
    private let maxBlinkDuration: TimeInterval = 0.6

    private var eyesClosed = false
    private var closedAt = Date.distantPast

    private lazy var request: VNDetectFaceLandmarksRequest = {
        let request = VNDetectFaceLandmarksRequest()
        return request
    }()

    private func applySensitivity() {
        // Presets tuned so level 3 suits most faces; higher levels help with
        // glasses, hooded eyes, or dim light.
        let presets: [Int: (close: Double, open: Double)] = [
            1: (0.12, 0.17),
            2: (0.14, 0.19),
            3: (0.16, 0.21),
            4: (0.18, 0.24),
            5: (0.21, 0.27),
        ]
        let preset = presets[sensitivity] ?? presets[3]!
        closeThreshold = preset.close
        openThreshold = preset.open
    }

    func process(pixelBuffer: CVPixelBuffer) {
        let handler = VNImageRequestHandler(cvPixelBuffer: pixelBuffer,
                                            orientation: .leftMirrored)
        guard (try? handler.perform([request])) != nil,
              let face = request.results?.first,
              let landmarks = face.landmarks,
              let leftEye = landmarks.leftEye,
              let rightEye = landmarks.rightEye
        else {
            // Face lost — abandon any half-finished blink.
            eyesClosed = false
            onFrame?(FrameState(faceFound: false, eyesClosed: false, ear: 0))
            return
        }

        let size = CGSize(width: CVPixelBufferGetWidth(pixelBuffer),
                          height: CVPixelBufferGetHeight(pixelBuffer))
        let ear = (eyeAspectRatio(leftEye, imageSize: size)
                 + eyeAspectRatio(rightEye, imageSize: size)) / 2

        let now = Date()
        if !eyesClosed && ear <= closeThreshold {
            eyesClosed = true
            closedAt = now
        } else if eyesClosed && ear >= openThreshold {
            eyesClosed = false
            if now.timeIntervalSince(closedAt) <= maxBlinkDuration {
                onBlink?(now)
            }
        }

        onFrame?(FrameState(faceFound: true, eyesClosed: eyesClosed, ear: ear))
    }

    private func eyeAspectRatio(_ eye: VNFaceLandmarkRegion2D, imageSize: CGSize) -> Double {
        let points = eye.pointsInImage(imageSize: imageSize)
        guard points.count >= 6 else { return 0 }

        func distance(_ a: CGPoint, _ b: CGPoint) -> Double {
            Double(hypot(a.x - b.x, a.y - b.y))
        }

        // Vision orders the 6 eye points around the contour:
        // 0 and 3 are the corners; (1,5) and (2,4) are upper/lower lid pairs.
        let horizontal = distance(points[0], points[3])
        guard horizontal > 0 else { return 0 }
        let vertical = distance(points[1], points[5]) + distance(points[2], points[4])
        return vertical / (2 * horizontal)
    }
}
