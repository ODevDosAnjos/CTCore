package br.com.ctcore.identity;

import jakarta.annotation.PreDestroy;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.Executor;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

/**
 * RN-ACE-30 (issue 1286): the part of a code request that depends on the account runs off the request, so the answer and its time do not
 * tell whether the account exists. With the queue full the request is dropped and the person asks again. Not a bean of type
 * {@link Executor}, to leave the one of Spring Boot alone.
 */
@Component
public class LoginCodeQueue {
    private static final Logger LOG = LoggerFactory.getLogger(LoginCodeQueue.class);
    private static final int THREADS = 2;
    private static final int WAITING = 100;

    private final Executor executor;

    @Autowired
    public LoginCodeQueue() {
        this(new ThreadPoolExecutor(THREADS, THREADS, 0L, TimeUnit.MILLISECONDS, new ArrayBlockingQueue<>(WAITING),
                Thread.ofPlatform().name("login-code-", 0).factory()));
    }

    /** For the tests, to run the work at once or to hold it. */
    public LoginCodeQueue(Executor executor) {
        this.executor = executor;
    }

    /** Never throws, and never logs the e-mail: the message of an error may carry it. */
    void submit(Runnable work) {
        try {
            executor.execute(() -> {
                try {
                    work.run();
                } catch (RuntimeException e) {
                    LOG.warn("login code request failed: {}", e.getClass().getSimpleName());
                }
            });
        } catch (RejectedExecutionException e) {
            LOG.warn("login code request dropped: the queue is full");
        }
    }

    @PreDestroy
    void stop() throws InterruptedException {
        if (executor instanceof ExecutorService pool) {
            pool.shutdown();
            pool.awaitTermination(10, TimeUnit.SECONDS);
        }
    }
}
