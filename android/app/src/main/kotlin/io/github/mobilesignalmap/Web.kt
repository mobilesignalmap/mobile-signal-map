package io.github.mobilesignalmap

import java.net.HttpURLConnection
import java.net.URI

/** An answer from a server. waitS is how long it asks us to wait, or null. */
class Answer(val status: Int, val body: String, val waitS: Long?)

private const val DAY_S = 24 * 60 * 60L

/** One request, a POST when there is a body. Fails with IOException when there is no answer. */
fun ask(url: String, body: String? = null): Answer {
    val connection = URI(url).toURL().openConnection() as HttpURLConnection
    try {
        connection.connectTimeout = 15_000
        connection.readTimeout = 30_000
        connection.setRequestProperty("User-Agent", "mobile-signal-map") // the usual one names the phone's model
        if (body != null) {
            connection.doOutput = true
            connection.setRequestProperty("Content-Type", "application/json")
            connection.outputStream.use { it.write(body.toByteArray()) }
        }
        val status = connection.responseCode
        val stream = if (status < 400) connection.inputStream else connection.errorStream
        val text = stream?.use { it.readBytes().decodeToString() }.orEmpty()
        return Answer(status, text, connection.getHeaderField("Retry-After")?.toLongOrNull()?.coerceIn(0, DAY_S))
    } finally {
        connection.disconnect()
    }
}

/** An address as we keep it: https, ends with a slash. Null when it is not one. Tests on a computer may use http there. */
fun webAddress(typed: String): String? {
    val uri = runCatching { URI(typed.trim()) }.getOrNull() ?: return null
    val local = uri.host == "127.0.0.1" || uri.host == "localhost"
    if (uri.host == null || uri.rawQuery != null || uri.rawFragment != null || uri.scheme != "https" && !(uri.scheme == "http" && local)) return null
    return "$uri".trimEnd('/') + "/"
}
