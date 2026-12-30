package br.com.ctcore.identity;

import java.util.Queue;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.Executor;
import java.util.concurrent.RejectedExecutionException;

/** The work of a code request in the tests: at once by default, so the e-mail is there after the answer; a test may hold or refuse it. */
class HeldWork implements Executor {
    volatile boolean hold;
    volatile boolean refuse;
    final Queue<Runnable> held = new ConcurrentLinkedQueue<>();

    @Override
    public void execute(Runnable work) {
        if (refuse) {
            throw new RejectedExecutionException("full");
        }
        if (hold) {
            held.add(work);
        } else {
            work.run();
        }
    }

    void reset() {
        hold = false;
        refuse = false;
        held.clear();
    }
}
