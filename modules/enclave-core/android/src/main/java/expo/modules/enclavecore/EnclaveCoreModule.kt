package expo.modules.enclavecore

import android.os.Build
import android.util.Log
import com.google.firebase.Firebase
import com.google.firebase.FirebaseApp
import com.google.firebase.appcheck.appCheck
import com.google.firebase.appcheck.debug.DebugAppCheckProviderFactory
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class EnclaveCoreModule : Module() {

    /**
     * Judge builds can ship one pre-registered App Check debug token (from the build environment)
     * instead of a random per-install secret. Written where the debug provider looks for it.
     */
    private fun seedDebugToken(c: android.content.Context) {
        val token = BuildConfig.APPCHECK_DEBUG_TOKEN
        if (token.isBlank()) return
        val prefs = c.getSharedPreferences(
            "com.google.firebase.appcheck.debug.store." + FirebaseApp.getInstance().persistenceKey,
            android.content.Context.MODE_PRIVATE,
        )
        val key = "com.google.firebase.appcheck.debug.DEBUG_SECRET"
        if (prefs.getString(key, null) != token) prefs.edit().putString(key, token).apply()
    }

    private val engine = AiEngine()
    private var store: SecureStore? = null
    private var phone: PhoneControl? = null

    private fun ctx() = appContext.reactContext ?: throw IllegalStateException("No React context")
    private fun store(): SecureStore = store ?: SecureStore(ctx()).also { store = it }
    private fun phone(): PhoneControl = phone ?: PhoneControl(ctx()) { appContext.currentActivity }.also { phone = it }

    override fun definition() = ModuleDefinition {
        Name("EnclaveCore")

        Events("onModelDownload")

        OnCreate {
            val c = appContext.reactContext ?: return@OnCreate
            try {
                if (FirebaseApp.getApps(c).isEmpty()) FirebaseApp.initializeApp(c)
                seedDebugToken(c)
                // App Check is enforced for Firebase AI Logic. Debug provider for development builds;
                // the debug secret is printed to logcat (tag DebugAppCheckProvider) on first launch.
                Firebase.appCheck.installAppCheckProviderFactory(DebugAppCheckProviderFactory.getInstance())
            } catch (e: Exception) {
                Log.e("EnclaveCore", "Firebase init failed", e)
            }
        }

        // ---- Device brain ---------------------------------------------------------------

        AsyncFunction("modelStatus") Coroutine { ->
            runCatching { engine.status() }.getOrElse { "error:" + (it.message ?: it.javaClass.simpleName) }
        }

        AsyncFunction("onDeviceModelName") Coroutine { ->
            engine.onDeviceModelName()
        }

        AsyncFunction("downloadModel") Coroutine { ->
            engine.download { sendEvent("onModelDownload", it) }
            true
        }

        AsyncFunction("warmUp") Coroutine { ->
            runCatching { engine.warmUp() }.isSuccess
        }

        AsyncFunction("generate") Coroutine { prompt: String, mode: String, maxTokens: Int?, temperature: Double? ->
            engine.generate(prompt, mode, maxTokens, temperature?.toFloat())
        }

        // ---- Cloud brain ----------------------------------------------------------------
        AsyncFunction("agentStart") { id: String, system: String, toolsJson: String, model: String ->
            engine.agentStart(id, system, toolsJson, model)
        }

        AsyncFunction("agentSend") Coroutine { id: String, kind: String, payload: String ->
            engine.agentSend(id, kind, payload)
        }

        AsyncFunction("agentEnd") { id: String ->
            engine.agentEnd(id)
        }

        AsyncFunction("grounded") Coroutine { kind: String, query: String, model: String ->
            engine.grounded(kind, query, model)
        }

        // ---- Sealed storage (Android Keystore, AES-256-GCM) -----------------------------
        AsyncFunction("seal") { name: String, text: String ->
            store().write(name, text)
        }

        AsyncFunction("unseal") { name: String ->
            store().read(name)
        }

        AsyncFunction("sealInfo") { name: String ->
            mapOf(
                "bytes" to store().sizeOnDisk(name).toDouble(),
                "preview" to store().cipherPreview(name, 20),
                "hardware" to store().isHardwareBacked(),
                "algorithm" to "AES-256-GCM",
                "keystore" to "AndroidKeyStore",
            )
        }

        Function("deviceInfo") {
            mapOf(
                "manufacturer" to Build.MANUFACTURER,
                "model" to Build.MODEL,
                "sdk" to Build.VERSION.SDK_INT,
            )
        }

        // ---- Guarded phone capabilities --------------------------------------------------
        AsyncFunction("listApps") { phone().listApps() }
        AsyncFunction("openApp") { pkg: String -> phone().openApp(pkg) }
        AsyncFunction("torch") { on: Boolean -> phone().torch(on) }
        AsyncFunction("setAlarm") { hour: Int, minute: Int, label: String -> phone().setAlarm(hour, minute, label) }
        AsyncFunction("setTimer") { seconds: Int, label: String -> phone().setTimer(seconds, label) }
        AsyncFunction("composeSms") { numbers: List<String>, body: String -> phone().composeSms(numbers, body) }
        AsyncFunction("dial") { number: String -> phone().dial(number) }
        AsyncFunction("insertEvent") { title: String, beginMs: Double, endMs: Double, location: String, description: String ->
            phone().insertEvent(title, beginMs.toLong(), endMs.toLong(), location, description)
        }
        AsyncFunction("navigate") { destination: String -> phone().navigate(destination) }
        AsyncFunction("openSettings") { panel: String -> phone().openSettings(panel) }
        AsyncFunction("mediaVolume") { percent: Int -> phone().mediaVolume(percent) }
    }
}
