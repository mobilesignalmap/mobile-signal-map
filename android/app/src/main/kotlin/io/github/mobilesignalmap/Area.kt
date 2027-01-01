package io.github.mobilesignalmap

import com.uber.h3core.H3Core
import java.security.SecureRandom
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

// Areas and tokens. Has to match core/area.js and core/token.js.

/** H3 is a system library on Android. Unit tests on a computer load it from the jar. */
val h3: H3Core by lazy { runCatching { H3Core.newSystemInstance() }.getOrElse { H3Core.newInstance() } }

/** Where a reading was taken. `barangay` and `town` are official codes, or null if not known yet. */
data class Place(val cell: String, val barangay: String? = null, val town: String? = null) {
    /** Areas that get a vote. The exact position never leaves the phone. */
    val areas: List<String>
        get() = listOfNotNull("h8:$cell", "h6:${h3.cellToParentAddress(cell, 6)}", barangay?.let { "ph:$it" }, town?.let { "ph:$it" })
}

fun cellAt(lat: Double, lon: Double): String = h3.latLngToCellAddress(lat, lon, 8)

/**
 * Token for one phone, area and network. It's always the same, so a new vote replaces the old one. Tokens of different areas
 * can't be linked without the secret, which never leaves the phone.
 */
fun makeToken(secret: String, area: String, network: String): String {
    val mac = Mac.getInstance("HmacSHA256")
    mac.init(SecretKeySpec(secret.chunked(2).map { it.toInt(16).toByte() }.toByteArray(), "HmacSHA256"))
    return mac.doFinal("mobile-signal-map/1|$area|$network".toByteArray()).copyOf(16).toHex()
}

fun newSecret(): String = ByteArray(32).also { SecureRandom().nextBytes(it) }.toHex()

private fun ByteArray.toHex() = joinToString("") { "%02x".format(it) }
