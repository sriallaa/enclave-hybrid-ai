package expo.modules.enclavecore

import android.os.SystemClock
import com.google.firebase.Firebase
import com.google.firebase.ai.Chat
import com.google.firebase.ai.DownloadStatus
import com.google.firebase.ai.GenerativeModel
import com.google.firebase.ai.InferenceMode
import com.google.firebase.ai.InferenceSource
import com.google.firebase.ai.OnDeviceConfig
import com.google.firebase.ai.OnDeviceModelStatus
import com.google.firebase.ai.ai
import com.google.firebase.ai.type.FunctionDeclaration
import com.google.firebase.ai.type.FunctionResponsePart
import com.google.firebase.ai.type.GenerativeBackend
import com.google.firebase.ai.type.PublicPreviewAPI
import com.google.firebase.ai.type.Schema
import com.google.firebase.ai.type.Tool
import com.google.firebase.ai.type.content
import com.google.firebase.ai.type.generationConfig
import kotlinx.coroutines.delay
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/**
 * All model access goes through Firebase AI Logic.
 *  - "Device brain": hybrid GenerativeModel with an OnDeviceConfig (Gemini Nano via ML Kit Prompt API).
 *  - "Cloud brain": Gemini with function calling, held in native Chat sessions so thought signatures
 *    and tool-call ids survive across turns.
 *  - Grounded helpers: separate cloud models with Google Search / Google Maps tools.
 */
@OptIn(PublicPreviewAPI::class)
class AiEngine {

    private val ai by lazy { Firebase.ai(backend = GenerativeBackend.googleAI()) }
    private val hybridModels = HashMap<String, GenerativeModel>()
    private val sessions = HashMap<String, Chat>()

    private fun mode(name: String): InferenceMode = when (name) {
        "ONLY_ON_DEVICE" -> InferenceMode.ONLY_ON_DEVICE
        "PREFER_IN_CLOUD" -> InferenceMode.PREFER_IN_CLOUD
        "ONLY_IN_CLOUD" -> InferenceMode.ONLY_IN_CLOUD
        else -> InferenceMode.PREFER_ON_DEVICE
    }

    private fun hybrid(modeName: String, maxTokens: Int?, temperature: Float?): GenerativeModel {
        val key = "$modeName/$maxTokens/$temperature"
        return hybridModels.getOrPut(key) {
            ai.generativeModel(
                modelName = CLOUD_MODEL,
                generationConfig = generationConfig {
                    if (maxTokens != null) maxOutputTokens = maxTokens
                    if (temperature != null) this.temperature = temperature
                },
                onDeviceConfig = OnDeviceConfig(
                    mode = mode(modeName),
                    maxOutputTokens = maxTokens,
                    temperature = temperature,
                ),
            )
        }
    }

    private fun probeModel() = hybrid("PREFER_ON_DEVICE", null, null)

    suspend fun status(): String {
        val ext = probeModel().onDeviceExtension ?: return "unsupported"
        return when (ext.checkStatus()) {
            OnDeviceModelStatus.AVAILABLE -> "available"
            OnDeviceModelStatus.DOWNLOADABLE -> "downloadable"
            OnDeviceModelStatus.DOWNLOADING -> "downloading"
            OnDeviceModelStatus.UNAVAILABLE -> "unavailable"
            else -> "unknown"
        }
    }

    suspend fun onDeviceModelName(): String? = runCatching { probeModel().onDeviceExtension?.getModelName() }.getOrNull()

    suspend fun download(emit: (Map<String, Any?>) -> Unit) {
        val ext = probeModel().onDeviceExtension ?: throw IllegalStateException("On-device inference is not supported on this device")
        ext.download().collect { s ->
            when (s) {
                is DownloadStatus.DownloadStarted -> emit(mapOf("state" to "started", "total" to s.bytesToDownload.toDouble()))
                is DownloadStatus.DownloadInProgress -> emit(mapOf("state" to "progress", "downloaded" to s.totalBytesDownloaded.toDouble()))
                is DownloadStatus.DownloadFailed -> emit(mapOf("state" to "failed", "error" to (s.exception.message ?: "unknown")))
                else -> emit(mapOf("state" to "completed"))
            }
        }
    }

    suspend fun warmUp() {
        probeModel().onDeviceExtension?.warmUp()
    }

    /** Single-turn generation with an explicit inference mode. Reports which brain actually answered. */
    suspend fun generate(prompt: String, mode: String, maxTokens: Int?, temperature: Float?): Map<String, Any?> {
        val model = hybrid(mode, maxTokens, temperature)
        var attempt = 0
        while (true) {
            val t0 = SystemClock.elapsedRealtime()
            try {
                val response = model.generateContent(prompt)
                val source = if (response.inferenceSource == InferenceSource.ON_DEVICE) "on_device" else "in_cloud"
                return mapOf(
                    "text" to (runCatching { response.text }.getOrNull() ?: ""),
                    "source" to source,
                    "ms" to (SystemClock.elapsedRealtime() - t0).toDouble(),
                )
            } catch (e: Exception) {
                val busy = (e.message ?: "").contains("BUSY", ignoreCase = true)
                if (busy && attempt < 3) {
                    attempt++
                    delay(400L shl attempt)
                    continue
                }
                throw e
            }
        }
    }

    // ---- Cloud planner (function calling) -------------------------------------------------

    fun agentStart(id: String, system: String, toolsJson: String, modelName: String) {
        val declarations = declarations(toolsJson)
        val model = ai.generativeModel(
            modelName = modelName.ifBlank { CLOUD_MODEL },
            systemInstruction = content { text(system) },
            tools = listOf(Tool.functionDeclarations(declarations)),
            generationConfig = generationConfig { temperature = 0.3f },
        )
        sessions[id] = model.startChat()
    }

    fun agentEnd(id: String) {
        sessions.remove(id)
    }

    /**
     * kind = "text": payload is the user's message.
     * kind = "tool": payload is a JSON array of {name, id?, response: {...}} function results.
     */
    suspend fun agentSend(id: String, kind: String, payload: String): Map<String, Any?> {
        val chat = sessions[id] ?: throw IllegalStateException("No agent session $id")
        val t0 = SystemClock.elapsedRealtime()
        val response = if (kind == "text") {
            chat.sendMessage(payload)
        } else {
            val results = Json.parseToJsonElement(payload).jsonArray
            chat.sendMessage(
                content("user") {
                    results.forEach { el ->
                        val o = el.jsonObject
                        part(
                            FunctionResponsePart(
                                o["name"]!!.jsonPrimitive.content,
                                o["response"]?.jsonObject ?: JsonObject(emptyMap()),
                                o["id"]?.jsonPrimitive?.contentOrNull,
                            ),
                        )
                    }
                },
            )
        }
        val calls = response.functionCalls.map { call ->
            mapOf("name" to call.name, "args" to JsonObject(call.args).toString(), "id" to call.id)
        }
        return mapOf(
            "text" to (runCatching { response.text }.getOrNull() ?: ""),
            "calls" to calls,
            "ms" to (SystemClock.elapsedRealtime() - t0).toDouble(),
        )
    }

    // ---- Grounded cloud helpers ------------------------------------------------------------

    suspend fun grounded(kind: String, query: String, modelName: String): Map<String, Any?> {
        val t0 = SystemClock.elapsedRealtime()
        val tool = if (kind == "maps") Tool.googleMaps() else Tool.googleSearch()
        val model = ai.generativeModel(modelName = modelName.ifBlank { HELPER_MODEL }, tools = listOf(tool))
        val response = model.generateContent(query)
        val gm = response.candidates.firstOrNull()?.groundingMetadata
        val sources = gm?.groundingChunks?.mapNotNull { chunk ->
            chunk.web?.let { mapOf("title" to (it.title ?: it.uri ?: "Source"), "uri" to (it.uri ?: ""), "kind" to "web") }
                ?: chunk.maps?.let { mapOf("title" to (it.title ?: "Place"), "uri" to (it.uri ?: ""), "kind" to "maps") }
        } ?: emptyList()
        return mapOf(
            "text" to (runCatching { response.text }.getOrNull() ?: ""),
            "sources" to sources,
            "entryPoint" to gm?.searchEntryPoint?.renderedContent,
            "ms" to (SystemClock.elapsedRealtime() - t0).toDouble(),
        )
    }

    // ---- JSON tool spec → Firebase Schema ----------------------------------------------------

    private fun declarations(toolsJson: String): List<FunctionDeclaration> {
        val arr = Json.parseToJsonElement(toolsJson) as JsonArray
        return arr.map { el ->
            val o = el.jsonObject
            val params = o["parameters"]?.jsonObject ?: JsonObject(emptyMap())
            val optional = o["optional"]?.jsonArray?.map { it.jsonPrimitive.content } ?: emptyList()
            FunctionDeclaration(
                o["name"]!!.jsonPrimitive.content,
                o["description"]?.jsonPrimitive?.content ?: "",
                params.mapValues { (_, v) -> schema(v.jsonObject) },
                optional,
            )
        }
    }

    private fun schema(o: JsonObject): Schema {
        val d = o["description"]?.jsonPrimitive?.contentOrNull
        val enumValues = o["enum"]?.jsonArray?.map { it.jsonPrimitive.content }
        return when (o["type"]?.jsonPrimitive?.content) {
            "integer" -> Schema.integer(description = d)
            "number" -> Schema.double(description = d)
            "boolean" -> Schema.boolean(description = d)
            "array" -> Schema.array(items = schema(o["items"]!!.jsonObject), description = d)
            "object" -> Schema.obj(
                properties = o["properties"]!!.jsonObject.mapValues { (_, v) -> schema(v.jsonObject) },
                optionalProperties = o["optional"]?.jsonArray?.map { it.jsonPrimitive.content } ?: emptyList(),
                description = d,
            )
            else -> if (enumValues != null) Schema.enumeration(values = enumValues, description = d) else Schema.string(description = d)
        }
    }

    companion object {
        const val CLOUD_MODEL = "gemini-4-hydrogen"
        const val HELPER_MODEL = "gemini-3.8-flash"
    }
}
