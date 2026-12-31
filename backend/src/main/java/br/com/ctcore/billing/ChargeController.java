package br.com.ctcore.billing;

import br.com.ctcore.api.page.PageRequest;
import br.com.ctcore.identity.AccountPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** RF-COB-03: a organização vem da sessão; a unidade da modalidade é conferida na permissão. */
@RestController
class ChargeController {
    private final MonthlyGeneration generation;
    private final Charges charges;
    private final ChargeActions actions;

    private final OneOffCharges oneOff;
    private final OverdueCharges overdue;
    private final br.com.ctcore.payment.Refunds refunds;
    private final AccumulatedCharges accumulated;

    ChargeController(MonthlyGeneration generation, Charges charges, ChargeActions actions, OneOffCharges oneOff, OverdueCharges overdue,
            br.com.ctcore.payment.Refunds refunds, AccumulatedCharges accumulated) {
        this.accumulated = accumulated;
        this.refunds = refunds;
        this.overdue = overdue;
        this.oneOff = oneOff;
        this.actions = actions;
        this.generation = generation;
        this.charges = charges;
    }

    /** RF-COB-01: a lista de cobranças; só leitura. */
    @GetMapping("/api/v1/charges")
    Charges.ChargeList list(@AuthenticationPrincipal AccountPrincipal who, @RequestParam(required = false) String q,
            @RequestParam(required = false) String quick, @RequestParam(required = false) String from, @RequestParam(required = false) String to,
            @RequestParam(required = false) java.util.List<String> status, @RequestParam(required = false) java.util.List<String> type,
            @RequestParam(required = false) java.util.List<UUID> modalityId, @RequestParam(required = false) java.util.List<UUID> classId, @RequestParam(required = false) UUID studentId, @RequestParam(required = false) Integer page, @RequestParam(required = false) Integer size,
            @RequestParam(required = false) String sort) {
        return charges.list(who, new Charges.Filter(q, quick, from, to, status, type, modalityId, classId, studentId),
                PageRequest.of(page, size, sort, Charges.SORT_FIELDS));
    }

    /** RF-COB-06: cobranças em atraso, com dias de atraso, último lembrete e dias até o bloqueio. Antes de {@code /charges/{id}}. */
    @GetMapping("/api/v1/charges/overdue")
    OverdueCharges.OverdueList overdue(@AuthenticationPrincipal AccountPrincipal who, @RequestParam(required = false) String q,
            @RequestParam(required = false) Integer page, @RequestParam(required = false) Integer size,
            @RequestParam(required = false) String sort, @RequestParam(required = false) String faixa) {
        return overdue.list(who, new OverdueCharges.Filter(q, faixa), PageRequest.of(page, size, sort, OverdueCharges.SORT_FIELDS));
    }

    /** RF-COB-06: lembrete manual por e-mail de uma ou mais cobranças; o resultado vem por cobrança. */
    @PostMapping("/api/v1/charges/reminders")
    OverdueCharges.SendResults reminders(@AuthenticationPrincipal AccountPrincipal who, @RequestBody OverdueCharges.ReminderRequest input, HttpServletRequest request) {
        return overdue.send(who, input.chargeIds(), request.getRemoteAddr());
    }

    /** RF-COB-02: o painel da cobrança. */
    @GetMapping("/api/v1/charges/{id}")
    ChargeActions.Detail detail(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id) {
        return actions.detail(who, id);
    }

    public record CancelInput(String reason, String reasonText) {}

    @PostMapping("/api/v1/charges/{id}/cancel")
    ChargeActions.Detail cancel(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @RequestBody CancelInput input, HttpServletRequest request) {
        return actions.cancel(who, id, input.reason(), input.reasonText(), request.getRemoteAddr());
    }

    @PostMapping("/api/v1/charges/cancel")
    ChargeActions.BatchCanceled cancelBatch(@AuthenticationPrincipal AccountPrincipal who, @RequestBody ChargeActions.BatchCancelInput input, HttpServletRequest request) {
        return actions.cancelBatch(who, input, request.getRemoteAddr());
    }

    /** RF-PAG-08 (issue 104): estorno total ou parcial do pagamento da cobrança paga; devolve o painel. A mesma chave repetida não estorna de novo. */
    @PostMapping("/api/v1/charges/{id}/refund")
    ChargeActions.Detail refund(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @RequestBody br.com.ctcore.payment.Refunds.Input input,
            HttpServletRequest request) {
        refunds.refund(who, id, input, request.getRemoteAddr());
        return actions.detail(who, id);
    }

    @PostMapping("/api/v1/charges/renegotiate")
    @ResponseStatus(HttpStatus.CREATED)
    List<Charges.Row> renegotiate(@AuthenticationPrincipal AccountPrincipal who, @RequestBody ChargeActions.RenegotiateInput input, HttpServletRequest request) {
        return actions.renegotiate(who, input, request.getRemoteAddr());
    }

    @GetMapping("/api/v1/billing/generation-preview")
    MonthlyGeneration.Preview preview(@AuthenticationPrincipal AccountPrincipal who) {
        return generation.preview(who);
    }

    /** RN-COB-11: cobrança avulsa; 201 ao criar, 200 na repetição do mesmo requestId. */
    @PostMapping("/api/v1/students/{id}/charges")
    ResponseEntity<Charges.Row> createOneOff(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @RequestBody OneOffCharges.Input input,
            HttpServletRequest request) {
        var result = oneOff.create(who, id, input, request.getRemoteAddr());
        return ResponseEntity.status(result.created() ? HttpStatus.CREATED : HttpStatus.OK).body(result.row());
    }

    /** RN-COB-11, RNF-63: avulsa para vários alunos ou uma turma; 201 ao criar, 200 na repetição do mesmo requestId. */
    @PostMapping("/api/v1/charges/one-off")
    ResponseEntity<OneOffCharges.BatchCreated> createOneOffBatch(@AuthenticationPrincipal AccountPrincipal who, @RequestBody OneOffCharges.BatchInput input,
            HttpServletRequest request) {
        var result = oneOff.createBatch(who, input, request.getRemoteAddr());
        return ResponseEntity.status(result.created() ? HttpStatus.CREATED : HttpStatus.OK).body(result.body());
    }

    /** RF-INA-02 (issue 1277): o que vence e está em aberto de cada marcado, antes de cancelar. */
    @PostMapping("/api/v1/students/accumulated-charges/preview")
    AccumulatedCharges.Preview previewAccumulated(@AuthenticationPrincipal AccountPrincipal who, @RequestBody AccumulatedCharges.PreviewInput input) {
        return accumulated.preview(who, input);
    }

    @PostMapping("/api/v1/students/accumulated-charges/cancel")
    AccumulatedCharges.Canceled cancelAccumulated(@AuthenticationPrincipal AccountPrincipal who, @RequestBody AccumulatedCharges.CancelInput input,
            HttpServletRequest request) {
        return accumulated.cancel(who, input, request.getRemoteAddr());
    }

    @PostMapping("/api/v1/students/{id}/modalities/{modalityRowId}/next-charge/cancel")
    MonthlyGeneration.Canceled cancelNext(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @PathVariable UUID modalityRowId,
            @RequestBody MonthlyGeneration.CancelNext input, HttpServletRequest request) {
        return generation.cancelNext(who, id, modalityRowId, input, actions, request.getRemoteAddr());
    }
}
