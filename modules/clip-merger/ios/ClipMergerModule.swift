import AVFoundation
import ExpoModulesCore

// 클립을 순서대로 이어 붙여 720x1280 mp4 하나로 만든다(ADR-0003, REEL-R5).
// - 해상도·방향이 다른 클립은 비율을 지켜 가운데에 두고 남는 곳은 검은 여백(레터박스)으로 둔다.
// - 오디오가 없는 클립은 그 길이만큼 빈 오디오 구간(무음)을 넣는다. 모든 클립에 오디오가 없으면 오디오 트랙을 뺀다.
// - 합치는 동안 약 0.1초마다 onProgress({ progress: 0~1 })를 보낸다.
// - cancel()은 진행 중인 합치기를 멈추고 만들던 파일을 지운 뒤 E_CANCELED로 거부한다.
// - 저장 공간이 모자라면 E_NO_SPACE, 그 밖의 실패와 이미 합치는 중이면 E_MERGE_FAILED로 거부한다.
// 내보내기는 AVAssetExportSession이 파일로 흘려 쓴다(전체를 메모리에 올리지 않음).

struct MergeOptions: Record {
  @Field var width: Int = 720
  @Field var height: Int = 1280
  @Field var outputDir: String = ""
  @Field var outputName: String = ""
}

enum ClipMergerError: LocalizedError {
  case noInput
  case invalidOutput
  case noVideoTrack(Int)
  case cannotCreateTrack
  case cannotCreateExportSession
  case exportFailed(String)
  case noSpace(String)
  case canceled

  var errorDescription: String? {
    switch self {
    case .noInput: return "합칠 클립이 없어요"
    case .invalidOutput: return "결과 파일 경로가 비어 있어요"
    case .noVideoTrack(let index): return "영상 트랙이 없는 클립이에요: \(index + 1)번째"
    case .cannotCreateTrack: return "합치기 트랙을 만들지 못했어요"
    case .cannotCreateExportSession: return "내보내기 세션을 만들지 못했어요"
    case .exportFailed(let reason): return "내보내기에 실패했어요: \(reason)"
    case .noSpace(let reason): return "저장 공간이 부족해요: \(reason)"
    case .canceled: return "합치기를 취소했어요"
    }
  }

  var code: String {
    switch self {
    case .noSpace: return "E_NO_SPACE"
    case .canceled: return "E_CANCELED"
    default: return "E_MERGE_FAILED"
    }
  }
}

// 한 번에 하나만 합친다. merge(작업 Task·내보내기 콜백)와 cancel(JS 스레드)이 함께 만지므로 잠금으로 지킨다.
final class MergeState: @unchecked Sendable {
  private let lock = NSLock()
  private var running = false
  private var canceled = false
  private var session: AVAssetExportSession?

  /// 합치기를 시작한다. 이미 합치는 중이면 false
  func begin() -> Bool {
    lock.lock()
    defer { lock.unlock() }
    if running { return false }
    running = true
    canceled = false
    session = nil
    return true
  }

  func end() {
    lock.lock()
    defer { lock.unlock() }
    running = false
    canceled = false
    session = nil
  }

  var isCanceled: Bool {
    lock.lock()
    defer { lock.unlock() }
    return canceled
  }

  /// 내보내기 세션을 붙인다. 이미 취소됐으면 false(세션을 시작하지 않는다)
  func attach(_ exportSession: AVAssetExportSession) -> Bool {
    lock.lock()
    defer { lock.unlock() }
    if canceled { return false }
    session = exportSession
    return true
  }

  /// 합치는 중이 아니면 아무것도 하지 않는다. merge가 시작(begin)되기 전에 온 취소는 무시되므로
  /// JS 어댑터(native-deps)가 첫 onProgress 이벤트를 받을 때 cancel을 한 번 더 보낸다.
  func cancel() {
    lock.lock()
    guard running else {
      lock.unlock()
      return
    }
    canceled = true
    let current = session
    lock.unlock()
    current?.cancelExport()
  }
}

public class ClipMergerModule: Module {
  private let state = MergeState()

  public func definition() -> ModuleDefinition {
    Name("ClipMerger")

    Events("onProgress")

    AsyncFunction("merge") { (uris: [String], options: MergeOptions, promise: Promise) in
      let state = self.state
      guard state.begin() else {
        promise.reject("E_MERGE_FAILED", "이미 합치는 중이에요")
        return
      }
      Task {
        do {
          let uri = try await self.merge(uris: uris, options: options, state: state)
          state.end()
          promise.resolve(["uri": uri])
        } catch let error as ClipMergerError {
          state.end()
          promise.reject(error.code, error.localizedDescription)
        } catch {
          state.end()
          let code = ClipMergerModule.isNoSpace(error) ? "E_NO_SPACE" : "E_MERGE_FAILED"
          promise.reject(code, error.localizedDescription)
        }
      }
    }

    Function("cancel") {
      self.state.cancel()
    }
  }

  // file:// URI와 경로를 모두 받는다
  static func fileURL(_ uriOrPath: String) -> URL {
    if uriOrPath.hasPrefix("file://"), let url = URL(string: uriOrPath) {
      return url
    }
    return URL(fileURLWithPath: uriOrPath)
  }

  func merge(uris: [String], options: MergeOptions, state: MergeState) async throws -> String {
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
    var anyAudio = false

    for (index, uri) in uris.enumerated() {
      if state.isCanceled { throw ClipMergerError.canceled }
      let asset = AVURLAsset(url: ClipMergerModule.fileURL(uri))
      guard let sourceVideo = try await asset.loadTracks(withMediaType: .video).first else {
        throw ClipMergerError.noVideoTrack(index)
      }
      let (clipRange, naturalSize, preferredTransform) = try await sourceVideo.load(
        .timeRange, .naturalSize, .preferredTransform)
      try videoTrack.insertTimeRange(clipRange, of: sourceVideo, at: cursor)

      // 오디오는 영상 구간에 맞춰 넣고, 비는 곳(오디오 없는 클립, 오디오가 짧은 앞뒤)은 빈 구간(무음)으로 채운다.
      // 그래야 다음 클립의 오디오가 앞당겨지지 않고 영상과 맞는다.
      let clipEnd = cursor + clipRange.duration
      var audioCursor = cursor
      if let sourceAudio = try await asset.loadTracks(withMediaType: .audio).first {
        let audioRange = try await sourceAudio.load(.timeRange)
        let overlap = audioRange.intersection(clipRange)
        if overlap.duration > .zero {
          let at = cursor + (overlap.start - clipRange.start)
          if at > audioCursor {
            audioTrack.insertEmptyTimeRange(CMTimeRange(start: audioCursor, end: at))
          }
          try audioTrack.insertTimeRange(overlap, of: sourceAudio, at: at)
          audioCursor = at + overlap.duration
          anyAudio = true
        }
      }
      if clipEnd > audioCursor {
        audioTrack.insertEmptyTimeRange(CMTimeRange(start: audioCursor, end: clipEnd))
      }

      let layer = AVMutableVideoCompositionLayerInstruction(assetTrack: videoTrack)
      layer.setTransform(
        ClipMergerModule.fitTransform(
          naturalSize: naturalSize, preferredTransform: preferredTransform, renderSize: renderSize),
        at: cursor)
      let instruction = AVMutableVideoCompositionInstruction()
      instruction.timeRange = CMTimeRange(start: cursor, duration: clipRange.duration)
      instruction.layerInstructions = [layer]
      instructions.append(instruction)

      cursor = clipEnd
    }

    // 모든 클립에 오디오가 없으면 빈 구간만 있는 오디오 트랙을 뺀다(소리 없는 mp4)
    if !anyAudio {
      composition.removeTrack(audioTrack)
    }

    let videoComposition = AVMutableVideoComposition()
    videoComposition.renderSize = renderSize
    videoComposition.frameDuration = CMTime(value: 1, timescale: 30)
    videoComposition.instructions = instructions

    let outputURL = ClipMergerModule.fileURL(options.outputDir).appendingPathComponent(options.outputName)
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

    // 붙이기 전에 취소됐으면 내보내기를 시작하지 않는다
    guard state.attach(session) else { throw ClipMergerError.canceled }

    // 0.1초마다 진행률을 보낸다(exportSession.progress, 0~1)
    let timer = DispatchSource.makeTimerSource(queue: DispatchQueue.global(qos: .utility))
    timer.schedule(deadline: .now(), repeating: .milliseconds(100))
    timer.setEventHandler { [weak self, weak session] in
      guard let self, let session else { return }
      self.sendEvent("onProgress", ["progress": Double(session.progress)])
    }
    timer.resume()
    defer { timer.cancel() }

    try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
      session.exportAsynchronously {
        switch session.status {
        case .completed:
          continuation.resume()
        case .cancelled:
          try? FileManager.default.removeItem(at: outputURL)
          continuation.resume(throwing: ClipMergerError.canceled)
        default:
          try? FileManager.default.removeItem(at: outputURL)
          let reason = session.error?.localizedDescription ?? "status \(session.status.rawValue)"
          if ClipMergerModule.isNoSpace(session.error) {
            continuation.resume(throwing: ClipMergerError.noSpace(reason))
          } else {
            continuation.resume(throwing: ClipMergerError.exportFailed(reason))
          }
        }
      }
    }

    // 끝나는 순간 취소가 들어왔으면 결과를 버린다(취소 뒤에 파일이 남지 않게)
    if state.isCanceled {
      try? FileManager.default.removeItem(at: outputURL)
      throw ClipMergerError.canceled
    }

    sendEvent("onProgress", ["progress": 1.0])
    return outputURL.absoluteString
  }

  // 저장 공간 부족인지 오류와 그 밑 오류(NSUnderlyingErrorKey)까지 본다
  static func isNoSpace(_ error: Error?) -> Bool {
    var current = error.map { $0 as NSError }
    var depth = 0
    while let err = current, depth < 8 {
      if err.domain == AVFoundationErrorDomain && err.code == AVError.Code.diskFull.rawValue { return true }
      if err.domain == NSCocoaErrorDomain && err.code == NSFileWriteOutOfSpaceError { return true }
      if err.domain == NSPOSIXErrorDomain && err.code == Int(ENOSPC) { return true }
      current = err.userInfo[NSUnderlyingErrorKey] as? NSError
      depth += 1
    }
    return false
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
