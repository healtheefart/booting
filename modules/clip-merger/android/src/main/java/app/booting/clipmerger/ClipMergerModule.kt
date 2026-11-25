package app.booting.clipmerger

import android.net.Uri
import android.os.Handler
import android.os.Looper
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
import androidx.media3.transformer.Transformer
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import java.io.File

// 스파이크: 클립을 순서대로 이어 붙여 720x1280 H.264 mp4 하나로 만든다(ADR-0003, REEL-R5).
// 오디오가 없는 클립은 무음으로 채운다(experimentalSetForceAudioTrack).

class MergeOptions : Record {
  @Field val width: Int = 720
  @Field val height: Int = 1280
  @Field val outputDir: String = ""
  @Field val outputName: String = ""
}

// Media3 Transformer·Effect API는 UnstableApi다. 클래스 안에서만 쓰고 바깥으로 전파하지 않는다.
@OptIn(markerClass = [UnstableApi::class])
class ClipMergerModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("ClipMerger")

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

      val outputFile = File(options.outputDir.removePrefix("file://"), options.outputName)

      // Transformer는 만든 스레드의 Looper에서 돌고 콜백도 그 스레드로 온다. 메인 스레드에서 만든다.
      Handler(Looper.getMainLooper()).post {
        try {
          outputFile.parentFile?.mkdirs()
          if (outputFile.exists()) outputFile.delete()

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

          val transformer = Transformer.Builder(context)
            .setVideoMimeType(MimeTypes.VIDEO_H264)
            .setAudioMimeType(MimeTypes.AUDIO_AAC)
            .addListener(object : Transformer.Listener {
              override fun onCompleted(composition: Composition, exportResult: ExportResult) {
                promise.resolve(mapOf("uri" to Uri.fromFile(outputFile).toString()))
              }

              override fun onError(
                composition: Composition,
                exportResult: ExportResult,
                exportException: ExportException
              ) {
                outputFile.delete()
                promise.reject(E_MERGE_FAILED, exportException.message ?: "내보내기에 실패했어요", exportException)
              }
            })
            .build()

          transformer.start(composition, outputFile.absolutePath)
        } catch (e: Exception) {
          promise.reject(E_MERGE_FAILED, e.message ?: "합치기를 시작하지 못했어요", e)
        }
      }
    }
  }

  // file:// URI와 경로를 모두 받는다
  private fun toUri(uriOrPath: String): Uri =
    if (uriOrPath.contains("://")) Uri.parse(uriOrPath) else Uri.fromFile(File(uriOrPath))

  companion object {
    private const val E_MERGE_FAILED = "E_MERGE_FAILED"
  }
}
