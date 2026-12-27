package org.ogmara.app

import android.content.Context
import com.facebook.react.modules.network.OkHttpClientProvider
import com.facebook.react.modules.websocket.WebSocketModule
import java.io.File
import java.net.Inet4Address
import java.net.InetAddress
import java.util.concurrent.TimeUnit
import okhttp3.Cache
import okhttp3.Dns

/**
 * Keeps the app usable on a network whose IPv6 is broken.
 *
 * React Native's HTTP client tries a host's addresses one after the other and has no connect
 * timeout, so one address that never answers used up the whole time limit of every request.
 * Here the address families alternate, IPv4 first, and each address gets [CONNECT_TIMEOUT_S]
 * seconds to connect before OkHttp moves on to the next one.
 *
 * Known limit: with broken IPv4 and working IPv6 every new connection costs [CONNECT_TIMEOUT_S]
 * seconds (OkHttp does not remember the dead address between them), and requests with a shorter
 * limit, such as the node pings, fail.
 *
 * Copied into the generated Android project by plugins/withNetworkFallback.js.
 */
object NetworkFallback {
  /** Long enough for two repeated SYNs on a slow mobile network, short enough for a second address
   *  within the limits of the wallet requests (10 s for balances, 15 s for transactions). */
  private const val CONNECT_TIMEOUT_S = 5L

  /** Same place and size as React Native's own HTTP cache. */
  private const val CACHE_BYTES = 10L * 1024 * 1024

  private val alternatingDns = object : Dns {
    override fun lookup(hostname: String): List<InetAddress> = alternate(Dns.SYSTEM.lookup(hostname))
  }

  /** Must run before React Native creates its first HTTP client. */
  fun install(context: Context) {
    val appContext = context.applicationContext
    // One cache object for all clients: OkHttp forbids two on the same directory.
    val cache by lazy { Cache(File(appContext.cacheDir, "http-cache"), CACHE_BYTES) }
    OkHttpClientProvider.setOkHttpClientFactory {
      OkHttpClientProvider.createClientBuilder()
        .cache(cache)
        .connectTimeout(CONNECT_TIMEOUT_S, TimeUnit.SECONDS)
        .dns(alternatingDns)
        .build()
    }
    // The WebSocket module takes the client above but sets its own connect timeout.
    WebSocketModule.setCustomClientBuilder { builder ->
      builder.connectTimeout(CONNECT_TIMEOUT_S, TimeUnit.SECONDS)
    }
  }

  /** IPv4, IPv6, IPv4, ...; the order within a family stays, and no address is dropped. */
  internal fun alternate(addresses: List<InetAddress>): List<InetAddress> {
    val (v4, v6) = addresses.partition { it is Inet4Address }
    return buildList(addresses.size) {
      for (i in 0 until maxOf(v4.size, v6.size)) {
        v4.getOrNull(i)?.let(::add)
        v6.getOrNull(i)?.let(::add)
      }
    }
  }
}
