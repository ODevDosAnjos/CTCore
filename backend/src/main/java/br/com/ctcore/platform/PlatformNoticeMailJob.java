package br.com.ctcore.platform;

import net.javacrumbs.shedlock.spring.annotation.SchedulerLock;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** RF-PNL-08 (R6): a cada 15 minutos manda o aviso importante que entrou no ar (agendado para hoje). */
@Component
public class PlatformNoticeMailJob {
    private final PlatformNoticeMail mail;

    public PlatformNoticeMailJob(PlatformNoticeMail mail) {
        this.mail = mail;
    }

    @Scheduled(fixedDelayString = "PT15M", initialDelayString = "PT1M")
    @SchedulerLock(name = "platform-notice-mail", lockAtMostFor = "PT10M")
    public void run() {
        mail.sendDue();
    }
}
