package br.com.ctcore.payable;

import br.com.ctcore.api.page.MultiFilter;
import br.com.ctcore.api.page.PageRequest;
import br.com.ctcore.features.AcademyFunction;
import br.com.ctcore.features.RequiresFunction;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.payable.PayableRules.Input;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/** RF-CPG-01: contas a pagar da unidade (Coordenador e Administrador; os demais perfis têm 403). Quem fez vem sempre da sessão, nunca do corpo. Com a função desligada (RN-ORG-18), toda rota daqui recusa. */
@RestController
@RequestMapping("/api/v1/payables")
@RequiresFunction(AcademyFunction.PAYABLES)
class PayableController {
    record Body(UUID unitId, String description, String category, String categoryText, UUID teacherId, Long amountCents, LocalDate dueOn, String kind, String observation) {
        Input input() {
            return new Input(unitId, description, category, categoryText, teacherId, amountCents, dueOn, kind, observation);
        }
    }

    record AmountBody(Long amountCents) {}

    record CancelBody(String reason, String reasonText) {}

    record UndoPaymentBody(Instant paidAt, String reason, String reasonText) {}

    private final Payables payables;
    private final PayableWrite write;

    private final PayableSummaries summaries;

    PayableController(Payables payables, PayableWrite write, PayableSummaries summaries) {
        this.payables = payables;
        this.write = write;
        this.summaries = summaries;
    }

    @GetMapping
    Payables.PayableList list(@AuthenticationPrincipal AccountPrincipal who, @RequestParam(required = false) List<String> category,
            @RequestParam(required = false) String status, @RequestParam(required = false) String dueFrom, @RequestParam(required = false) String dueTo,
            @RequestParam(required = false) String paidFrom, @RequestParam(required = false) String paidTo, @RequestParam(required = false) Integer page,
            @RequestParam(required = false) Integer size) {
        return payables.list(who, category, status, dueFrom, dueTo, paidFrom, paidTo, PageRequest.of(page, size, null, Set.of()));
    }

    @GetMapping("/summary")
    PayableSummaries.Summary summary(@AuthenticationPrincipal AccountPrincipal who, @RequestParam(required = false) String month) {
        return summaries.summary(who, month);
    }

    @GetMapping("/{id}")
    Payables.PayableDetail get(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id) {
        return payables.get(who, id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    Payables.Payable create(@AuthenticationPrincipal AccountPrincipal who, @RequestBody Body body, HttpServletRequest request) {
        return write.create(who, body.input(), request.getRemoteAddr());
    }

    @PutMapping("/{id}")
    Payables.Payable update(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @RequestBody Body body, HttpServletRequest request) {
        return write.update(who, id, body.input(), request.getRemoteAddr());
    }

    @PostMapping("/{id}/confirm-amount")
    Payables.Payable confirmAmount(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @RequestBody AmountBody body, HttpServletRequest request) {
        return write.confirmAmount(who, id, body.amountCents(), request.getRemoteAddr());
    }

    @PostMapping(value = "/{id}/pay", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    Payables.Payable pay(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @RequestParam(required = false) String paidOn,
            @RequestParam(required = false) String method, @RequestPart(value = "file", required = false) MultipartFile file, HttpServletRequest request) throws IOException {
        return write.pay(who, id, MultiFilter.date("paidOn", paidOn), method, file == null ? null : file.getBytes(), request.getRemoteAddr());
    }

    @PostMapping("/{id}/undo-payment")
    Payables.Payable undoPayment(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @RequestBody(required = false) UndoPaymentBody body,
            HttpServletRequest request) {
        var in = body == null ? new UndoPaymentBody(null, null, null) : body;
        return write.undoPayment(who, id, in.paidAt(), in.reason(), in.reasonText(), request.getRemoteAddr());
    }

    @PostMapping("/{id}/cancel")
    Payables.Payable cancel(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @RequestBody(required = false) CancelBody body, HttpServletRequest request) {
        return write.cancel(who, id, body == null ? null : body.reason(), body == null ? null : body.reasonText(), request.getRemoteAddr());
    }

    @PostMapping("/{id}/stop-recurrence")
    Payables.Payable stopRecurrence(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, HttpServletRequest request) {
        return write.stopRecurrence(who, id, request.getRemoteAddr());
    }
}
