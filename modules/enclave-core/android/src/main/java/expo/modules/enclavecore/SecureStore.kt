package expo.modules.enclavecore

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.io.File
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Everything Enclave keeps on disk (vault, long-term memory, outbound ledger) is sealed with
 * AES-256-GCM under a non-exportable key that lives in the Android Keystore (hardware-backed
 * where the device supports it). Plaintext only ever exists in memory.
 */
class SecureStore(private val context: Context) {

    private val keyStore: KeyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }

    private fun key(): SecretKey {
        (keyStore.getEntry(KEY_ALIAS, null) as? KeyStore.SecretKeyEntry)?.let { return it.secretKey }
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE)
        generator.init(
            KeyGenParameterSpec.Builder(
                KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .setRandomizedEncryptionRequired(true)
                .build(),
        )
        return generator.generateKey()
    }

    fun seal(plain: ByteArray): ByteArray {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, key())
        val iv = cipher.iv
        val body = cipher.doFinal(plain)
        return byteArrayOf(iv.size.toByte()) + iv + body
    }

    fun open(sealed: ByteArray): ByteArray {
        val ivLen = sealed[0].toInt()
        val iv = sealed.copyOfRange(1, 1 + ivLen)
        val body = sealed.copyOfRange(1 + ivLen, sealed.size)
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, iv))
        return cipher.doFinal(body)
    }

    fun write(name: String, text: String) {
        val file = File(context.filesDir, "$name.sealed")
        val tmp = File(context.filesDir, "$name.sealed.tmp")
        tmp.writeBytes(seal(text.toByteArray(Charsets.UTF_8)))
        tmp.renameTo(file)
    }

    fun read(name: String): String? {
        val file = File(context.filesDir, "$name.sealed")
        if (!file.exists()) return null
        return runCatching { String(open(file.readBytes()), Charsets.UTF_8) }.getOrNull()
    }

    fun sizeOnDisk(name: String): Long = File(context.filesDir, "$name.sealed").takeIf { it.exists() }?.length() ?: 0L

    /** First bytes of the ciphertext, shown in the Vault screen as proof that data is sealed at rest. */
    fun cipherPreview(name: String, bytes: Int = 24): String {
        val file = File(context.filesDir, "$name.sealed")
        if (!file.exists()) return "—"
        return file.readBytes().take(bytes).joinToString("") { "%02x".format(it) }
    }

    fun isHardwareBacked(): Boolean = runCatching {
        val factory = javax.crypto.SecretKeyFactory.getInstance(key().algorithm, ANDROID_KEYSTORE)
        val info = factory.getKeySpec(key(), android.security.keystore.KeyInfo::class.java) as android.security.keystore.KeyInfo
        if (android.os.Build.VERSION.SDK_INT >= 31) {
            info.securityLevel == KeyProperties.SECURITY_LEVEL_TRUSTED_ENVIRONMENT ||
                info.securityLevel == KeyProperties.SECURITY_LEVEL_STRONGBOX
        } else {
            @Suppress("DEPRECATION")
            info.isInsideSecureHardware
        }
    }.getOrDefault(false)

    companion object {
        private const val ANDROID_KEYSTORE = "AndroidKeyStore"
        private const val KEY_ALIAS = "enclave.vault.v1"
        private const val TRANSFORMATION = "AES/GCM/NoPadding"
    }
}
