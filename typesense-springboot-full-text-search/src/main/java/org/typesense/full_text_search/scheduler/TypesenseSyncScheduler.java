package org.typesense.full_text_search.scheduler;

import java.util.concurrent.atomic.AtomicBoolean;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.typesense.full_text_search.service.TypesenseService;

@Component
public class TypesenseSyncScheduler {

    private static final Logger log = LoggerFactory.getLogger(TypesenseSyncScheduler.class);

    private final TypesenseService typesenseService;
    private final AtomicBoolean startupAttempted = new AtomicBoolean(false);

    public TypesenseSyncScheduler(TypesenseService typesenseService) {
        this.typesenseService = typesenseService;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void onApplicationReady() {
        typesenseService.setSyncWorkerRunning(true);

        try {
            var result = typesenseService.runSync();
            log.info("Initial sync completed at {}", result.startedAt());
        } catch (Exception e) {
            log.error("Initial sync failed: {}", e.getMessage());
        }

        startupAttempted.set(true);
    }

    @Scheduled(fixedDelayString = "${typesense.sync.interval-ms}")
    public void periodicSync() {
        if (!startupAttempted.get()) return;

        log.info("Running periodic sync...");
        try {
            typesenseService.runSync();
        } catch (Exception e) {
            log.error("Periodic sync failed: {}", e.getMessage());
        }
    }
}
