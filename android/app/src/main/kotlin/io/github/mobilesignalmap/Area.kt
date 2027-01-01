package io.github.mobilesignalmap

import com.uber.h3core.H3Core
import java.security.SecureRandom
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

// Areas and tokens, the same as core/area.js and core/token.js.

/** The hexagon library. On a phone it is part of the app; tests on a computer take it out of its jar. */
val h3: H3Core by lazy { runCatching { H3Core.newSystemInstance() }.getOrElse { H3Core.newInstance() } }

/** Where a reading was taken. barangay and town are official codes, or null while we do not know them. */
data class Place(val cell: String, val barangay: String? = null, val town: String? = null) {
    /** What we vote for. The position itself never leaves the phone. */
    val areas: List<String>
        get() = listOfNotNull("h8:$cell", "h6:${h3.cellToParentAddress(cell, 6)}", barangay?.let { "ph:$it" }, town?.let { "ph:$it" })
}

fun cellAt(lat: Double, lon: Double): String = h3.latLngToCellAddress(lat, lon, 8)

/**
 * One phone has one voice per area and network. The secret never leaves the phone. The same phone in the same area gives
 * the same token, so a new vote replaces the old one, and tokens of different areas cannot be linked without the secret.
 */
fun makeToken(secret: String, area: String, network: String): String {
    val mac = Mac.getInstance("HmacSHA256")
    mac.init(SecretKeySpec(secret.chunked(2).map { it.toInt(16).toByte() }.toByteArray(), "HmacSHA256"))
    return mac.doFinal("mobile-signal-map/1|$area|$network".toByteArray()).copyOf(16).toHex()
}

fun newSecret(): String = ByteArray(32).also { SecureRandom().nextBytes(it) }.toHex()

private fun ByteArray.toHex() = joinToString("") { "%02x".format(it) }
