package com.docash.report

import android.content.Intent
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import android.graphics.pdf.PdfDocument
import androidx.core.content.FileProvider
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import java.io.File

/**
 * Exportación offline (P8-02): CSV UTF-8 y PDF paginado (android.graphics.pdf)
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
  fun exportPdf(lines: ReadableArray, filename: String, promise: Promise) {
    try {
      clearExports()
      val file = File(exportDir(), java.util.UUID.randomUUID().toString() + "-" + sanitize(filename))
      writePdf(lines, file)
      share(file, "application/pdf", promise)
    } catch (e: Exception) {
      promise.reject("export_pdf", e)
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

  private fun writePdf(lines: ReadableArray, file: File) {
    val pageWidth = 595
    val pageHeight = 842
    val margin = 40f
    val lineHeight = 16f
    val perPage = ((pageHeight - 2 * margin) / lineHeight).toInt() - 1
    val total = lines.size()
    val totalPages = maxOf(1, (total + perPage - 1) / perPage)
    val doc = PdfDocument()
    val ink = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      textSize = 11f
      typeface = Typeface.MONOSPACE
      color = Color.rgb(31, 33, 36)
    }
    try {
      var index = 0
      var pageNumber = 1
      while (index < total || pageNumber == 1) {
        val page = doc.startPage(
            PdfDocument.PageInfo.Builder(pageWidth, pageHeight, pageNumber).create())
        val canvas: Canvas = page.canvas
        var y = margin + 12f
        repeat(perPage) {
          if (index >= total) return@repeat
          canvas.drawText(lines.getString(index++), margin, y, ink)
          y += lineHeight
        }
        canvas.drawText("$pageNumber / $totalPages", margin, pageHeight - margin / 2, ink)
        doc.finishPage(page)
        pageNumber += 1
      }
      file.outputStream().use { doc.writeTo(it) }
    } finally {
      doc.close()
    }
  }

  companion object {
    const val NAME = "ReportExport"
    private const val EXPORT_DIR = "docash-exports"
  }
}
