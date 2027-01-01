package io.github.mobilesignalmap

import com.sun.net.httpserver.HttpServer
import java.io.IOException
import java.net.InetAddress
import java.net.InetSocketAddress
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Test

class WebTest {
    @Test
    fun `asks, posts, and reads refusals`() {
        val server = HttpServer.create(InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0)
        val seen = mutableListOf<String>()
        server.createContext("/") { exchange ->
            seen += "${exchange.requestMethod} ${exchange.requestURI} ${exchange.requestHeaders.getFirst("User-Agent")} ${exchange.requestBody.readBytes().decodeToString()}"
            val busy = exchange.requestMethod == "POST"
            if (busy) exchange.responseHeaders.add("Retry-After", "60")
            val body = (if (busy) "later" else "Dasmariñas").toByteArray()
            exchange.sendResponseHeaders(if (busy) 429 else 200, body.size.toLong())
            exchange.responseBody.use { it.write(body) }
        }
        server.start()
        val address = "http://127.0.0.1:${server.address.port}/"
        try {
            assertEquals("Dasmariñas", ask("${address}a.json").body)
            val answer = ask("${address}v1/votes", "{}")
            assertEquals(Triple(429, "later", 60L), Triple(answer.status, answer.body, answer.waitS))
            assertEquals(listOf("GET /a.json mobile-signal-map ", "POST /v1/votes mobile-signal-map {}"), seen)
        } finally {
            server.stop(0)
        }
        assertThrows(IOException::class.java) { ask("${address}a.json") }
    }

    @Test
    fun `addresses`() {
        assertEquals("https://example.org/", webAddress(" https://example.org "))
        assertEquals("https://example.org/map/", webAddress("https://example.org/map//"))
        assertEquals("http://127.0.0.1:8080/", webAddress("http://127.0.0.1:8080"))
        for (bad in listOf("", "example.org", "http://example.org", "ftp://example.org", "https://", "https://example.org/?a=1", "https://exa mple.org")) {
            assertNull(bad, webAddress(bad))
        }
    }
}
