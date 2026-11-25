import AVFoundation
import ExpoModulesCore

// 스파이크: 클립을 순서대로 이어 붙여 720x1280 mp4 하나로 만든다(ADR-0003, REEL-R5).
// 오디오 트랙이 없는 클립은 그 구간의 오디오를 비워 둔다(무음). 모든 클립에 오디오가 없으면 오디오 트랙을 뺀다.

struct MergeOptions: Record {
  @Field var width: Int = 720
  @Field var height: Int = 1280
  @Field var outputDir: String = ""
  @Field var outputName: String = ""
}

enum ClipMergerError: LocalizedError {
  case noInput
  case invalidOutput
  case noVideoTrack(String)
  case cannotCreateTrack
  case cannotCreateExportSession
  case exportFailed(String)

  var errorDescription: String? {
    switch self {
    case .noInput: return "합칠 클립이 없어요"
    case .invalidOutput: return "결과 파일 경로가 비어 있어요"
    case .noVideoTrack(let uri): return "영상 트랙이 없는 클립이에요: \(uri)"
    case .cannotCreateTrack: return "합치기 트랙을 만들지 못했어요"
    case .cannotCreateExportSession: return "내보내기 세션을 만들지 못했어요"
    case .exportFailed(let reason): return "내보내기에 실패했어요: \(reason)"
    }
  }
}

public class ClipMergerModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ClipMerger")

    AsyncFunction("merge") { (uris: [String], options: MergeOptions, promise: Promise) in
      Task {
        do {
          let uri = try await ClipMergerModule.merge(uris: uris, options: options)
          promise.resolve(["uri": uri])
        } catch {
          promise.reject("E_MERGE_FAILED", error.localizedDescription)
        }
      }
    }
  }

  // file:// URI와 경로를 모두 받는다
  static func fileURL(_ uriOrPath: String) -> URL {
    if uriOrPath.hasPrefix("file://"), let url = URL(string: uriOrPath) {
      return url
    }
    return URL(fileURLWithPath: uriOrPath)
  }

  static func merge(uris: [String], options: MergeOptions) async throws -> String {
    guard !uris.isEmpty else { throw ClipMergerError.noInput }
    guard !options.outputDir.isEmpty, !options.outputName.isEmpty else { throw ClipMergerError.invalidOutput }

    let renderSize = CGSize(width: options.width, height: options.height)
    let composition = AVMutableComposition()
    guard
      let videoTrack = composition.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid),
      let audioTrack = composition.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid)
    else { throw ClipMergerError.cannotCreateTrack }

    var instructions: [AVMutableVideoCompositionInstruction] = []
    var cursor = CMTime.zero

    for uri in uris {
      let asset = AVURLAsset(url: fileURL(uri))
      guard let sourceVideo = try await asset.loadTracks(withMediaType: .video).first else {
        throw ClipMergerError.noVideoTrack(uri)
      }
      let (clipRange, naturalSize, preferredTransform) = try await sourceVideo.load(
        .timeRange, .naturalSize, .preferredTransform)
      try videoTrack.insertTimeRange(clipRange, of: sourceVideo, at: cursor)

      // 오디오가 없는 클립은 건너뛴다. 그 구간은 무음으로 남는다.
      if let sourceAudio = try await asset.loadTracks(withMediaType: .audio).first {
        let audioRange = try await sourceAudio.load(.timeRange)
        let overlap = audioRange.intersection(clipRange)
        if overlap.duration > .zero {
          try audioTrack.insertTimeRange(overlap, of: sourceAudio, at: cursor + (overlap.start - clipRange.start))
        }
      }

      let layer = AVMutableVideoCompositionLayerInstruction(assetTrack: videoTrack)
      layer.setTransform(
        fitTransform(naturalSize: naturalSize, preferredTransform: preferredTransform, renderSize: renderSize),
        at: cursor)
      let instruction = AVMutableVideoCompositionInstruction()
      instruction.timeRange = CMTimeRange(start: cursor, duration: clipRange.duration)
      instruction.layerInstructions = [layer]
      instructions.append(instruction)

      cursor = cursor + clipRange.duration
    }

    if audioTrack.segments.isEmpty {
      composition.removeTrack(audioTrack)
    }

    let videoComposition = AVMutableVideoComposition()
    videoComposition.renderSize = renderSize
    videoComposition.frameDuration = CMTime(value: 1, timescale: 30)
    videoComposition.instructions = instructions

    let outputURL = fileURL(options.outputDir).appendingPathComponent(options.outputName)
    try FileManager.default.createDirectory(
      at: outputURL.deletingLastPathComponent(), withIntermediateDirectories: true)
    if FileManager.default.fileExists(atPath: outputURL.path) {
      try FileManager.default.removeItem(at: outputURL)
    }

    guard let session = AVAssetExportSession(asset: composition, presetName: AVAssetExportPresetHighestQuality) else {
      throw ClipMergerError.cannotCreateExportSession
    }
    session.videoComposition = videoComposition
    session.outputURL = outputURL
    session.outputFileType = .mp4
    session.shouldOptimizeForNetworkUse = true

    try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
      session.exportAsynchronously {
        switch session.status {
        case .completed:
          continuation.resume()
        default:
          let reason = session.error?.localizedDescription ?? "status \(session.status.rawValue)"
          try? FileManager.default.removeItem(at: outputURL)
          continuation.resume(throwing: ClipMergerError.exportFailed(reason))
        }
      }
    }

    return outputURL.absoluteString
  }

  // preferredTransform으로 방향을 바로잡은 뒤 renderSize 안에 비율을 지켜 맞추고 가운데에 둔다(남는 곳은 검은 여백)
  static func fitTransform(naturalSize: CGSize, preferredTransform: CGAffineTransform, renderSize: CGSize)
    -> CGAffineTransform
  {
    let oriented = CGRect(origin: .zero, size: naturalSize).applying(preferredTransform)
    let width = abs(oriented.width)
    let height = abs(oriented.height)
    guard width > 0, height > 0 else { return preferredTransform }
    let scale = min(renderSize.width / width, renderSize.height / height)
    let offsetX = (renderSize.width - width * scale) / 2
    let offsetY = (renderSize.height - height * scale) / 2
    return preferredTransform
      .concatenating(CGAffineTransform(translationX: -oriented.minX, y: -oriented.minY))
      .concatenating(CGAffineTransform(scaleX: scale, y: scale))
      .concatenating(CGAffineTransform(translationX: offsetX, y: offsetY))
  }
}
