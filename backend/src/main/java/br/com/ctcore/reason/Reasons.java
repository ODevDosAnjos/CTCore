package br.com.ctcore.reason;

import br.com.ctcore.api.error.ApiValidationException;
import java.util.List;
import java.util.Map;

/**
 * RNF-47: the one catalog of reasons and the one validation. A reason is a code of the context; the text exists only for {@code OTHER} (3 to 200 characters).
 * A new context is one more enum line (the front mirrors it in {@code features/reasons/reasons.ts}).
 */
public final class Reasons {
    public static final String OTHER = "OTHER";
    public static final int MIN_TEXT = 3;
    public static final int MAX_TEXT = 200;

    public enum Context {
        CANCEL_CHARGE("ENTERED_BY_MISTAKE", "NOT_OWED", "AGREEMENT", "DUPLICATE"),
        RENEGOTIATE("FINANCIAL_DIFFICULTY", "INSTALLMENT_AGREEMENT", "VALUE_CORRECTION", "DUE_DATE_CHANGE"),
        FEE_EXEMPT("PROMOTION", "RETURNING_STUDENT", "PARTNERSHIP", "COURTESY"),
        GRANT_BENEFIT("ATHLETE_SCHOLARSHIP", "ACADEMY_TEACHER", "FAMILY", "PARTNERSHIP", "FINANCIAL_SITUATION", "PROMOTION"),
        END_BENEFIT("AGREED_TERM_ENDED", "CONDITION_CHANGED"),
        CANCEL_LESSON("TEACHER_UNAVAILABLE", "HOLIDAY", "ACADEMY_EVENT"),
        NO_CLASS_DAY("YEAR_END_BREAK", "VACATION", "EVENT", "MAINTENANCE", "LOCAL_HOLIDAY"),
        REFUSE_PROOF("UNREADABLE", "WRONG_VALUE", "WRONG_CHARGE", "NOT_RECEIVED"),
        REFUSE_REQUEST("NOT_ELIGIBLE", "HAS_OVERDUE", "NO_VACANCY", "SCHEDULE_CONFLICT"),
        CORRECT_TEACHER("WRONG_TEACHER_RECORDED", "SUBSTITUTE_NOT_RECORDED"),
        DEACTIVATE_TEACHER("RESIGNED", "DISMISSED", "CONTRACT_ENDED", "LEAVE"),
        LINK_GUARDIAN("GUARDIAN_ADDED", "GUARDIAN_REPLACED", "DATA_CORRECTION"),
        UNLINK_GUARDIAN("GUARDIAN_REMOVED", "ADDED_BY_MISTAKE", "NO_LONGER_RESPONSIBLE"),
        CHANGE_ENROLLMENT("SCHEDULE_CHANGE", "STUDENT_REQUEST", "LEVEL_CHANGE", "PLAN_CHANGE", "MOVED"),
        /** RN-INA-06 (issue 1277): viagem e lesão são motivos de pausa, não de bloqueio. */
        BLOCK("STUDENT_REQUEST", "FINANCIAL"),
        /** RN-INA-13 (issue 1277): lesão e gestação são dado de saúde, só a gestão lê. */
        PAUSE("INJURY", "TRAVEL", "PREGNANCY", "WORK_STUDY"),
        REACTIVATE("AGREEMENT", "STUDENT_REQUEST", "ENTERED_BY_MISTAKE"),
        END_MODALITY("CITY_CHANGE", "FINANCIAL", "SCHEDULE", "INJURY", "DISSATISFACTION"),
        SKIP_GRADUATION_STEP("PREVIOUS_EXPERIENCE", "COMPETITION_RESULT", "ABOVE_LEVEL_SKILL", "UNRECORDED_GRADUATION"),
        CORRECT_GRADUATION("WRONG_LEVEL_OR_DEGREE", "WRONG_DATE", "DUPLICATE_RECORD"),
        REFUND("STUDENT_REQUEST", "DUPLICATE_PAYMENT", "WRONG_VALUE", "AGREEMENT", "SERVICE_NOT_PROVIDED"),
        /** RF-PNL-14: the platform Owner turns off the two-step of an account. */
        RESET_TWO_FACTOR("DEVICE_LOST", "DEVICE_REPLACED"),
        CANCEL_PAYABLE("ENTERED_BY_MISTAKE", "DUPLICATE", "NOT_OWED", "SERVICE_CANCELED"),
        /** RN-CPG-07: own codes, because WRONG_VALUE already means "Valor diferente do devido". */
        UNDO_PAYABLE_PAYMENT("PAID_WRONG_ACCOUNT", "PAID_WRONG_VALUE", "PAID_WRONG_DATE_OR_METHOD");

        private final List<String> codes;

        Context(String... codes) {
            this.codes = List.of(codes);
        }

        public List<String> codes() {
            return codes;
        }
    }

    /** A validated reason: {@code text} is not null only when {@code code} is OTHER. */
    public record Clean(String code, String text) {
        /** What people read: the text of OTHER, or the label of the code. */
        public String display() {
            return text != null ? text : label(code);
        }
    }

    private static final Map<String, String> LABELS = Map.ofEntries(
            Map.entry("OTHER", "Outro"), Map.entry("ENTERED_BY_MISTAKE", "Lançada por engano"), Map.entry("NOT_OWED", "Não é devida"),
            Map.entry("AGREEMENT", "Acordo com o aluno"), Map.entry("DUPLICATE", "Duplicada"),
            Map.entry("FINANCIAL_DIFFICULTY", "Dificuldade financeira"), Map.entry("INSTALLMENT_AGREEMENT", "Acordo de parcelamento"),
            Map.entry("VALUE_CORRECTION", "Correção de valor"), Map.entry("DUE_DATE_CHANGE", "Mudança de vencimento"),
            Map.entry("STUDENT_BLOCKED", "Modalidade bloqueada"), Map.entry("STUDENT_PAUSED", "Modalidade pausada"),
            Map.entry("PREGNANCY", "Gestação"), Map.entry("WORK_STUDY", "Trabalho ou estudo"),
            Map.entry("PROMOTION", "Promoção"), Map.entry("RETURNING_STUDENT", "Aluno que voltou"), Map.entry("PARTNERSHIP", "Parceria ou convênio"),
            Map.entry("COURTESY", "Cortesia"), Map.entry("ATHLETE_SCHOLARSHIP", "Bolsa atleta"), Map.entry("ACADEMY_TEACHER", "Professor da academia"),
            Map.entry("FAMILY", "Desconto Familiar"), Map.entry("FINANCIAL_SITUATION", "Situação financeira"),
            Map.entry("AGREED_TERM_ENDED", "Fim do prazo combinado"), Map.entry("CONDITION_CHANGED", "Mudança de condição"),
            Map.entry("TEACHER_UNAVAILABLE", "Professor indisponível"), Map.entry("HOLIDAY", "Feriado"), Map.entry("ACADEMY_EVENT", "Evento na academia"),
            Map.entry("YEAR_END_BREAK", "Recesso de fim de ano"), Map.entry("VACATION", "Férias"), Map.entry("EVENT", "Evento"),
            Map.entry("MAINTENANCE", "Manutenção"), Map.entry("LOCAL_HOLIDAY", "Feriado estadual ou municipal"),
            Map.entry("UNREADABLE", "Comprovante ilegível"), Map.entry("WRONG_VALUE", "Valor diferente do devido"), Map.entry("WRONG_CHARGE", "Cobrança errada"),
            Map.entry("NOT_RECEIVED", "Pagamento não localizado"),
            Map.entry("NOT_ELIGIBLE", "Não se enquadra"), Map.entry("HAS_OVERDUE", "Há cobrança em atraso"), Map.entry("NO_VACANCY", "Sem vaga"),
            Map.entry("SCHEDULE_CONFLICT", "Conflito de horário"),
            Map.entry("WRONG_TEACHER_RECORDED", "Professor registrado errado"), Map.entry("SUBSTITUTE_NOT_RECORDED", "Substituto não registrado"),
            Map.entry("RESIGNED", "Pediu desligamento"), Map.entry("DISMISSED", "Dispensado"), Map.entry("CONTRACT_ENDED", "Fim do contrato"), Map.entry("LEAVE", "Afastamento"),
            Map.entry("GUARDIAN_ADDED", "Responsável incluído"), Map.entry("GUARDIAN_REPLACED", "Responsável substituído"), Map.entry("DATA_CORRECTION", "Correção de dados"),
            Map.entry("GUARDIAN_REMOVED", "Responsável retirado"), Map.entry("ADDED_BY_MISTAKE", "Incluído por engano"), Map.entry("NO_LONGER_RESPONSIBLE", "Deixou de ser responsável"),
            Map.entry("SCHEDULE_CHANGE", "Mudança de horário"), Map.entry("STUDENT_REQUEST", "Pedido do aluno"), Map.entry("LEVEL_CHANGE", "Mudança de nível"),
            Map.entry("PLAN_CHANGE", "Mudança de plano"), Map.entry("MOVED", "Mudou de endereço"),
            Map.entry("CITY_CHANGE", "Mudança de cidade"), Map.entry("FINANCIAL", "Motivo financeiro"), Map.entry("SCHEDULE", "Horário"),
            Map.entry("INJURY", "Lesão"), Map.entry("TRAVEL", "Viagem"), Map.entry("DISSATISFACTION", "Insatisfação"),
            Map.entry("PREVIOUS_EXPERIENCE", "Experiência anterior"), Map.entry("COMPETITION_RESULT", "Resultado em competição"),
            Map.entry("ABOVE_LEVEL_SKILL", "Nível técnico acima do atual"), Map.entry("UNRECORDED_GRADUATION", "Graduação anterior não registrada"),
            Map.entry("DUPLICATE_PAYMENT", "Pagamento em duplicidade"), Map.entry("SERVICE_NOT_PROVIDED", "Serviço não prestado"),
            Map.entry("DEVICE_LOST", "Perdeu o celular ou foi roubado"), Map.entry("DEVICE_REPLACED", "Trocou de celular ou apagou o aplicativo"),
            Map.entry("SERVICE_CANCELED", "Serviço cancelado"),
            Map.entry("PAID_WRONG_ACCOUNT", "Paguei a conta errada"), Map.entry("PAID_WRONG_VALUE", "Valor errado"), Map.entry("PAID_WRONG_DATE_OR_METHOD", "Data ou meio errado"),
            Map.entry("WRONG_LEVEL_OR_DEGREE", "Nível ou grau errado"), Map.entry("WRONG_DATE", "Data errada"), Map.entry("DUPLICATE_RECORD", "Registro em duplicidade"));

    private Reasons() {}

    /** Portuguese label of a code; the code itself when unknown. */
    public static String label(String code) {
        return LABELS.getOrDefault(code, code);
    }

    /** Required reason; errors name the fields {@code reason} and {@code reasonText}. */
    public static Clean validate(Context context, String code, String text) {
        return validate(context, code, text, "reason", "reasonText");
    }

    public static Clean validate(Context context, String code, String text, String codeField, String textField) {
        String c = code == null ? "" : code.strip();
        if (c.isEmpty()) throw new ApiValidationException(codeField, "obrigatório");
        if (!OTHER.equals(c) && !context.codes.contains(c)) throw new ApiValidationException(codeField, "motivo inválido");
        if (!OTHER.equals(c)) return new Clean(c, null);
        String t = text == null ? "" : text.strip();
        if (t.length() < MIN_TEXT || t.length() > MAX_TEXT) throw new ApiValidationException(textField, "de " + MIN_TEXT + " a " + MAX_TEXT + " caracteres");
        return new Clean(c, t);
    }

    /** Optional reason: absent is valid and gives null; present has to be valid. */
    public static Clean optional(Context context, String code, String text) {
        return code == null || code.isBlank() ? null : validate(context, code, text);
    }
}
