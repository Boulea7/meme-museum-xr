package io.github.boulea7.mememuseum.web

import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * Single background executor for host downloads (MediaStore writes must never
 * run on the WebView/UI thread). The worker is a daemon thread so a stuck
 * write cannot block process exit. [shutdown] is invoked from the WebView
 * composable's `DisposableEffect.onDispose`; without it, recreating the panel
 * (configuration / composition teardown) would leave an idle "mm-host-download"
 * worker thread per listener instance for the whole process lifetime.
 *
 * Extracted from [HostDownloadListener] so the lifecycle contract is covered
 * by a pure JVM unit test (no Android framework / Robolectric needed).
 */
internal class DownloadExecutor {
    private val executor = Executors.newSingleThreadExecutor { runnable ->
        Thread(runnable, "mm-host-download").apply { isDaemon = true }
    }

    fun submit(task: Runnable) {
        executor.execute(task)
    }

    /** Stops accepting new tasks; already queued/running writes are allowed to finish. */
    fun shutdown() {
        executor.shutdown()
    }

    fun awaitTermination(timeoutMs: Long): Boolean =
        executor.awaitTermination(timeoutMs, TimeUnit.MILLISECONDS)

    val isShutdown: Boolean get() = executor.isShutdown
}
