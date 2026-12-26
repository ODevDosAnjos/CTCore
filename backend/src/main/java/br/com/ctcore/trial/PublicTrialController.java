package br.com.ctcore.trial;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** RF-AEX-01: public routes of the trial class page (listed in SecurityConfig). The same answer with or without a session. */
@RestController
@RequestMapping("/api/v1/public/trial")
class PublicTrialController {
    private final TrialRequests trials;

    PublicTrialController(TrialRequests trials) {
        this.trials = trials;
    }

    @GetMapping("/{shortName}")
    TrialRequests.Page page(@PathVariable String shortName) {
        return trials.page(shortName);
    }

    @PostMapping("/{shortName}/requests")
    ResponseEntity<Void> create(@PathVariable String shortName, @RequestBody TrialRequests.Request body, HttpServletRequest request) {
        trials.create(shortName, body, request.getRemoteAddr());
        return ResponseEntity.status(HttpStatus.CREATED).build();
    }
}
