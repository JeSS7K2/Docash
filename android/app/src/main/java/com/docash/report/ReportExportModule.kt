package com.docash.report

import android.content.Intent
import android.util.Base64
import androidx.core.content.FileProvider
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File

/**
 * Exportación offline (P8-02): CSV UTF-8 y archivos binarios ya generados (PDF, Excel)
 * en caché privada de la app, compartidos vía FileProvider + share sheet del
 * sistema. Sin permisos amplios ni red. Limpia la carpeta antes de cada
 * exportación y en cleanup().
 */
class ReportExportModule(private val ctx: ReactApplicationContext) :
    ReactContextBaseJavaModule(ctx) {

  override fun getName(): String = NAME

  private fun exportDir(): File = File(ctx.cacheDir, EXPORT_DIR).apply { mkdirs() }

  private fun clearExports() {
    val cutoff = System.currentTimeMillis() - 3600000L
    exportDir().listFiles()?.filter { it.lastModified() < cutoff }?.forEach { it.delete() }
  }

  private fun sanitize(name: String): String =
      name.replace(Regex("[^A-Za-z0-9._-]"), "_").take(80)

  @ReactMethod
  fun cleanup(promise: Promise) {
    try {
      clearExports()
      promise.resolve(null)
    } catch (e: Exception) {
      promise.reject("cleanup", e)
    }
  }

  @ReactMethod
  fun exportCsv(csv: String, filename: String, promise: Promise) {
    try {
      clearExports()
      val file = File(exportDir(), java.util.UUID.randomUUID().toString() + "-" + sanitize(filename))
      file.writeText(csv, Charsets.UTF_8)
      share(file, "text/csv", promise)
    } catch (e: Exception) {
      promise.reject("export_csv", e)
    }
  }

  @ReactMethod
  fun exportFile(base64: String, filename: String, mime: String, promise: Promise) {
    try {
      clearExports()
      val file = File(exportDir(), java.util.UUID.randomUUID().toString() + "-" + sanitize(filename))
      file.writeBytes(Base64.decode(base64, Base64.DEFAULT))
      share(file, mime, promise)
    } catch (e: Exception) {
      promise.reject("export_file", e)
    }
  }

  private fun share(file: File, mime: String, promise: Promise) {
    val uri = FileProvider.getUriForFile(ctx, ctx.packageName + ".fileprovider", file)
    val intent = Intent(Intent.ACTION_SEND).apply {
      type = mime
      putExtra(Intent.EXTRA_STREAM, uri)
      addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }
    val chooser =
        Intent.createChooser(intent, null).apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) }
    ctx.startActivity(chooser)
    promise.resolve(file.absolutePath)
  }

  companion object {
    const val NAME = "ReportExport"
    private const val EXPORT_DIR = "docash-exports"
  }
}
