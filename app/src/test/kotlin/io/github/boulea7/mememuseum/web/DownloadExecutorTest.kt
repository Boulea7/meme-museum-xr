package io.github.boulea7.mememuseum.web

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

// Pure-JVM coverage for the download executor lifecycle extracted from
// HostDownloadListener (the Android listener itself needs the mockable
// android.jar and is covered by HostDownloadPolicyTest for its pure parsing).
class DownloadExecutorTest {

    @Test
    fun runsSubmittedTaskOnTheNamedDaemonWorker() {
        val executor = DownloadExecutor()
        val latch = CountDownLatch(1)
        val observed = arrayOfNulls<String>(2)
        executor.submit(Runnable {
            observed[0] = Thread.currentThread().name
            observed[1] = if (Thread.currentThread().isDaemon) "daemon" else "user"
            latch.countDown()
        })
        assertTrue("download task did not run within 2s", latch.await(2, TimeUnit.SECONDS))
        assertTrue("worker should be the mm-host-download thread, got ${observed[0]}",
            observed[0]?.startsWith("mm-host-download") == true)
        assertEquals("daemon", observed[1])
        executor.shutdown()
        assertTrue(executor.isShutdown)
    }

    @Test
    fun shutdownIsObservableAndAllowsQueuedWorkToFinish() {
        val executor = DownloadExecutor()
        val latch = CountDownLatch(1)
        executor.submit(Runnable { latch.countDown() })
        executor.shutdown()
        assertTrue(executor.isShutdown)
        // shutdown() does not interrupt queued/running work.
        assertTrue(latch.await(2, TimeUnit.SECONDS))
        assertTrue(executor.awaitTermination(2000))
    }
}
