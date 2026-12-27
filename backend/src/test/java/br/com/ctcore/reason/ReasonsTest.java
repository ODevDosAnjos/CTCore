package br.com.ctcore.reason;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.reason.Reasons.Context;
import java.util.Arrays;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

class ReasonsTest {
    @ParameterizedTest
    @EnumSource(Context.class)
    void everyCodeOfTheContextIsAcceptedWithoutTextAndOtherNeedsIt(Context context) {
        for (String code : context.codes()) {
            var clean = Reasons.validate(context, code, "texto ignorado");
            assertThat(clean.code()).isEqualTo(code);
            assertThat(clean.text()).isNull();
            assertThat(Reasons.label(code)).isNotEqualTo(code);
        }
        assertThat(Reasons.validate(context, "OTHER", "  abc  ").text()).isEqualTo("abc");
        assertThat(Reasons.validate(context, "OTHER", "x".repeat(200)).text()).hasSize(200);
        for (String bad : Arrays.asList(null, "", "ab", "  a  ", "x".repeat(201))) {
            assertThatThrownBy(() -> Reasons.validate(context, "OTHER", bad)).isInstanceOf(ApiValidationException.class);
        }
    }

    @Test
    void codeOutsideTheContextOrFreeTextIsRejected() {
        assertThatThrownBy(() -> Reasons.validate(Context.CANCEL_CHARGE, "HOLIDAY", null)).isInstanceOf(ApiValidationException.class);
        assertThatThrownBy(() -> Reasons.validate(Context.CANCEL_CHARGE, "Duplicada", null)).isInstanceOf(ApiValidationException.class);
        assertThatThrownBy(() -> Reasons.validate(Context.CANCEL_CHARGE, null, null)).isInstanceOf(ApiValidationException.class);
    }

    @Test
    void optionalAcceptsAbsentAndValidatesPresent() {
        assertThat(Reasons.optional(Context.CHANGE_ENROLLMENT, null, null)).isNull();
        assertThat(Reasons.optional(Context.CHANGE_ENROLLMENT, " ", null)).isNull();
        assertThat(Reasons.optional(Context.CHANGE_ENROLLMENT, "MOVED", null).display()).isEqualTo("Mudou de endereço");
        assertThat(Reasons.optional(Context.CHANGE_ENROLLMENT, "OTHER", "Outro texto").display()).isEqualTo("Outro texto");
        assertThatThrownBy(() -> Reasons.optional(Context.CHANGE_ENROLLMENT, "NOPE", null)).isInstanceOf(ApiValidationException.class);
    }
}
