package app.booting.clipmerger

import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.system.ErrnoException
import android.system.OsConstants
import androidx.annotation.OptIn
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.Presentation
import androidx.media3.transformer.Composition
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.ProgressHolder
import androidx.media3.transformer.Transformer
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import java.io.File
import java.util.concurrent.atomic.AtomicBoolean

// 클립을 순서대로 이어 붙여 720x1280 H.264 mp4 하나로 만든다(ADR-0003, REEL-R5).
// - 해상도·방향이 다른 클립은 비율을 지켜 맞추고 남는 곳은 검은 여백(LAYOUT_SCALE_TO_FIT, 레터박스)으로 둔다.
// - 오디오가 없는 클립은 무음으로 채운다(강제 오디오 트랙).
// - 합치는 동안 약 0.1초마다 onProgress({ progress: 0~1 })를 보낸다(Transformer.getProgress).
// - cancel()은 진행 중인 합치기를 멈추고 만들던 파일을 지운 뒤 E_CANCELED로 거부한다.
// - 저장 공간이 모자라면 E_NO_SPACE, 그 밖의 실패와 이미 합치는 중이면 E_MERGE_FAILED로 거부한다.
// 내보내기는 Transformer가 파일로 흘려 쓴다(전체를 메모리에 올리지 않음).

class MergeOptions : Record {
  @Field val width: Int = 720
  @Field val height: Int = 1280
  @Field val outputDir: String = ""
  @Field val outputName: String = ""
}

// Media3 Transformer·Effect API는 UnstableApi다. 클래스 안에서만 쓰고 바깥으로 전파하지 않는다.
@OptIn(markerClass = [UnstableApi::class])
class ClipMergerModule : Module() {
  // Transformer는 만든 스레드의 Looper에서 돌고 콜백도 그 스레드로 온다. 아래 상태는 메인 스레드에서만 읽고 쓴다.
  private val mainHandler = Handler(Looper.getMainLooper())
  private var transformer: Transformer? = null
  private var pending: Promise? = null
  private var outputFile: File? = null
  private var progressTick: Runnable? = null

  // 한 번에 하나만 합친다. merge 호출 스레드에서 바로 판정하려고 원자 값으로 둔다.
  private val running = AtomicBoolean(false)

  override fun definition() = ModuleDefinition {
    Name("ClipMerger")

    Events("onProgress")

    AsyncFunction("merge") { uris: List<String>, options: MergeOptions, promise: Promise ->
      if (uris.isEmpty()) {
        promise.reject(E_MERGE_FAILED, "합칠 클립이 없어요", null)
        return@AsyncFunction
      }
      if (options.outputDir.isEmpty() || options.outputName.isEmpty()) {
        promise.reject(E_MERGE_FAILED, "결과 파일 경로가 비어 있어요", null)
        return@AsyncFunction
      }
      val context = appContext.reactContext
      if (context == null) {
        promise.reject(E_MERGE_FAILED, "앱 컨텍스트가 없어요", null)
        return@AsyncFunction
      }
      if (!running.compareAndSet(false, true)) {
        promise.reject(E_MERGE_FAILED, "이미 합치는 중이에요", null)
        return@AsyncFunction
      }

      val output = File(options.outputDir.removePrefix("file://"), options.outputName)

      mainHandler.post {
        pending = promise
        outputFile = output
        try {
          output.parentFile?.mkdirs()
          if (output.exists()) output.delete()

          val effects = Effects(
            emptyList(),
            listOf(
              Presentation.createForWidthAndHeight(
                options.width,
                options.height,
                Presentation.LAYOUT_SCALE_TO_FIT
              )
            )
          )
          val items = uris.map { uri ->
            EditedMediaItem.Builder(MediaItem.fromUri(toUri(uri)))
              .setEffects(effects)
              .build()
          }
          @Suppress("DEPRECATION")
          val sequence = EditedMediaItemSequence(items)
          @Suppress("DEPRECATION")
          val composition = Composition.Builder(sequence)
            .experimentalSetForceAudioTrack(true)
            .build()

          val t = Transformer.Builder(context)
            .setVideoMimeType(MimeTypes.VIDEO_H264)
            .setAudioMimeType(MimeTypes.AUDIO_AAC)
            .addListener(object : Transformer.Listener {
              override fun onCompleted(composition: Composition, exportResult: ExportResult) {
                sendEvent("onProgress", mapOf("progress" to 1.0))
                finish()?.resolve(mapOf("uri" to Uri.fromFile(output).toString()))
              }

              override fun onError(
                composition: Composition,
                exportResult: ExportResult,
                exportException: ExportException
              ) {
                output.delete()
                val code = if (isNoSpace(exportException)) E_NO_SPACE else E_MERGE_FAILED
                finish()?.reject(code, exportException.message ?: "내보내기에 실패했어요", exportException)
              }
            })
            .build()

          transformer = t
          t.start(composition, output.absolutePath)
          startProgress(t)
        } catch (e: Exception) {
          output.delete()
          val code = if (isNoSpace(e)) E_NO_SPACE else E_MERGE_FAILED
          finish()?.reject(code, e.message ?: "합치기를 시작하지 못했어요", e)
        }
      }
    }

    Function("cancel") {
      // merge의 시작 작업보다 먼저 돌 수 있어 순서는 보장되지 않는다. 그 경우 이 취소는 무시되고,
      // JS 어댑터(native-deps)가 첫 onProgress 이벤트를 받을 때 cancel을 한 번 더 보낸다.
      postToMain { cancelOnMain() }
    }
  }

  private fun postToMain(block: () -> Unit) {
    mainHandler.post(block)
  }

  // 메인 스레드. 0.1초마다 진행률(0~100)을 읽어 0~1로 보낸다.
  private fun startProgress(t: Transformer) {
    val holder = ProgressHolder()
    val tick = object : Runnable {
      override fun run() {
        if (transformer !== t) return
        if (t.getProgress(holder) == Transformer.PROGRESS_STATE_AVAILABLE) {
          sendEvent("onProgress", mapOf("progress" to holder.progress / 100.0))
        }
        mainHandler.postDelayed(this, PROGRESS_INTERVAL_MS)
      }
    }
    progressTick = tick
    mainHandler.post(tick)
  }

  // 메인 스레드. 합치는 중이 아니면 아무것도 하지 않는다.
  private fun cancelOnMain() {
    val t = transformer ?: return
    t.cancel()
    val output = outputFile
    val promise = finish()
    output?.delete()
    promise?.reject(E_CANCELED, "합치기를 취소했어요", null)
  }

  // 메인 스레드. 상태를 비우고 기다리던 promise를 돌려준다(한 번만, 이미 끝났으면 null).
  private fun finish(): Promise? {
    progressTick?.let { mainHandler.removeCallbacks(it) }
    progressTick = null
    transformer = null
    outputFile = null
    val promise = pending
    pending = null
    running.set(false)
    return promise
  }

  // 저장 공간 부족인지 원인 사슬까지 본다(ENOSPC, "No space left on device")
  private fun isNoSpace(error: Throwable?): Boolean {
    var current = error
    var depth = 0
    while (current != null && depth < 10) {
      if (current is ErrnoException && current.errno == OsConstants.ENOSPC) return true
      val message = current.message
      if (message != null && (message.contains("ENOSPC") || message.contains("No space left"))) return true
      current = current.cause
      depth++
    }
    return false
  }

  // file:// URI와 경로를 모두 받는다
  private fun toUri(uriOrPath: String): Uri =
    if (uriOrPath.contains("://")) Uri.parse(uriOrPath) else Uri.fromFile(File(uriOrPath))

  companion object {
    private const val E_MERGE_FAILED = "E_MERGE_FAILED"
    private const val E_NO_SPACE = "E_NO_SPACE"
    private const val E_CANCELED = "E_CANCELED"
    private const val PROGRESS_INTERVAL_MS = 100L
  }
}
