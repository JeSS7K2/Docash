package com.docash.backupcrypto

import android.os.Build
import android.util.Base64
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.PBEKeySpec

class BackupCryptoPackage : ReactPackage {
  override fun createNativeModules(
      reactContext: ReactApplicationContext
  ): List<NativeModule> = listOf(BackupCryptoModule(reactContext))

  override fun createViewManagers(
      reactContext: ReactApplicationContext
  ): List<ViewManager<*, *>> = emptyList()
}

private class BackupCryptoModule(context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context) {
  override fun getName(): String = "BackupCrypto"

  @ReactMethod
  fun deriveKey(passphrase: String, saltBase64: String, iterations: Int, promise: Promise) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
      promise.reject("unsupported", "PBKDF2-HMAC-SHA256 is unavailable")
      return
    }

    var spec: PBEKeySpec? = null
    try {
      val salt = Base64.decode(saltBase64, Base64.DEFAULT)
      if (passphrase.isEmpty() || salt.size != SALT_BYTES || iterations <= 0) {
        promise.reject("invalid_input", "Invalid PBKDF2 parameters")
        return
      }
      val password = passphrase.toCharArray()
      spec = PBEKeySpec(password, salt, iterations, KEY_BITS)
      password.fill('\u0000')
      val key = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")
          .generateSecret(spec).encoded
      if (key.size != KEY_BYTES) {
        promise.reject("derive_key_failed", "Unexpected derived key length")
        return
      }
      promise.resolve(Base64.encodeToString(key, Base64.NO_WRAP))
    } catch (error: IllegalArgumentException) {
      promise.reject("invalid_input", error)
    } catch (error: Exception) {
      promise.reject("derive_key_failed", error)
    } finally {
      spec?.clearPassword()
    }
  }

  private companion object {
    const val SALT_BYTES = 16
    const val KEY_BYTES = 32
    const val KEY_BITS = KEY_BYTES * 8
  }
}
