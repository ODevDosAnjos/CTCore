package br.com.ctcore.teacher;

import br.com.ctcore.api.error.ApiError;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.LinkService;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.modality.Modalities;
import br.com.ctcore.organization.ContactData;
import br.com.ctcore.organization.LogoImage;
import br.com.ctcore.payable.TeacherPay;
import br.com.ctcore.storage.FileStorage;
import br.com.ctcore.student.PersonalData;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-PRO-03: cadastro e edição de professor, foto e opções do formulário. Organização, perfil e alcance vêm da sessão. O
 * Administrador só mexe nas unidades dele (D4); consentimento exige a declaração da gestão (D5); a situação e a conta não mudam aqui.
 */
@Service
public class TeacherWrite {
    private static final Logger LOG = LoggerFactory.getLogger(TeacherWrite.class);

    private static final String NO_UNIT = "escolha ao menos uma unidade";

    public record ModalityInput(UUID modalityId, UUID levelId, Integer degree) {}

    public record Input(String name, String email, String phone, String bio, Boolean directoryConsent, Boolean consentDeclaredByManagement,
            List<UUID> unitIds, List<ModalityInput> modalities, String cpf, String postalCode, String street, String number, String complement,
            String district, String city, String state, TeacherPay.Remuneration remuneration) {}

    public record Level(UUID id, String name, int maxDegree) {}

    public record Option(UUID id, String name, boolean graduationEnabled, List<Level> levels) {}

    public record Options(List<Option> modalities) {}

    private record Clean(String name, String email, String phone, String bio, boolean consent, boolean declared, Set<UUID> unitIds,
            List<ModalityInput> modalities, String cpf, PersonalData.Address address) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Teachers teachers;
    private final AuditService audit;
    private final FileStorage storage;
    private final TeacherPay pay;
    private final TeacherAccess access;
    private final LinkService links;

    public TeacherWrite(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Teachers teachers, AuditService audit,
            FileStorage storage, TeacherPay pay, TeacherAccess access, LinkService links) {
        this.access = access;
        this.links = links;
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.teachers = teachers;
        this.audit = audit;
        this.storage = storage;
        this.pay = pay;
    }

    private static AuditActor actor(AccountPrincipal who) {
        return new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name());
    }

    private static boolean admin(AccountPrincipal who) {
        return who.role() == Role.ADMINISTRATOR;
    }

    private static Set<UUID> reach(AccountPrincipal who) {
        return who.units() == null ? Set.of() : who.units();
    }

    private static String blank(String s) {
        return s == null || s.isBlank() ? null : s.strip();
    }

    private static Clean clean(Input in) {
        if (in == null) throw new ApiValidationException("name", "obrigatório");
        String name = in.name() == null ? "" : in.name().strip();
        if (name.length() < 2 || name.length() > 80) throw new ApiValidationException("name", "de 2 a 80 caracteres");
        String bio = blank(in.bio());
        if (bio != null && bio.codePointCount(0, bio.length()) > 300) throw new ApiValidationException("bio", "no máximo 300 caracteres");
        boolean consent = Boolean.TRUE.equals(in.directoryConsent());
        boolean declared = Boolean.TRUE.equals(in.consentDeclaredByManagement());
        if (consent && !declared) throw new ApiValidationException("consentDeclaredByManagement", "declare que o professor autorizou");
        Set<UUID> units = new LinkedHashSet<>(in.unitIds() == null ? List.of() : in.unitIds());
        if (units.contains(null)) throw new ApiValidationException("unitIds", NO_UNIT);
        List<ModalityInput> modalities = in.modalities() == null ? List.of() : in.modalities();
        Set<UUID> seen = new HashSet<>();
        for (ModalityInput m : modalities) {
            if (m == null || m.modalityId() == null) throw new ApiValidationException("modalities", "modalidade obrigatória");
            if (!seen.add(m.modalityId())) throw new ApiValidationException("modalities", "modalidade repetida");
        }
        String cpf = PersonalData.cpf("cpf", in.cpf());
        PersonalData.Address address = PersonalData.optionalAddress(in.postalCode(), in.street(), in.number(), in.complement(), in.district(),
                in.city(), in.state());
        return new Clean(name, ContactData.email("email", blank(in.email())), ContactData.phone("phone", in.phone()), bio, consent, declared,
                units, modalities, cpf, address);
    }

    /** RN-PRO-10: só o Coordenador envia a remuneração. */
    private static void requirePayAccess(AccountPrincipal who, Input in) {
        if (in.remuneration() != null && who.role() != Role.COORDINATOR) throw new AccessDeniedException("Remuneration is for the coordinator");
    }

    /** Parâmetros de CPF e endereço (nulos quando não informados). */
    private static Map<String, Object> personal(Clean c) {
        PersonalData.Address a = c.address();
        Map<String, Object> m = new HashMap<>();
        m.put("cpf", c.cpf());
        m.put("postal", a == null ? null : a.postalCode());
        m.put("street", a == null ? null : a.street());
        m.put("number", a == null ? null : a.number());
        m.put("complement", a == null ? null : a.complement());
        m.put("district", a == null ? null : a.district());
        m.put("city", a == null ? null : a.city());
        m.put("state", a == null ? null : a.state());
        return m;
    }

    public Teachers.Detail create(AccountPrincipal who, Input input, String ip) {
        teachers.requireAccess(who);
        Clean c = clean(input);
        requirePayAccess(who, input);
        if (c.unitIds().isEmpty()) throw new ApiValidationException("unitIds", NO_UNIT);
        return transactions.execute(() -> {
            lock(who);
            checkUnits(who, c.unitIds());
            List<ModalityInput> modalities = checkModalities(who, c.modalities(), List.of());
            refuseDuplicates(who, null, c.cpf(), c.email());
            UUID id = UUID.randomUUID();
            jdbc.sql("insert into teacher (id, organization_id, name, name_key, email, phone, bio, directory_consent, "
                    + "consent_declared_by_management, cpf, postal_code, street, number, complement, district, city, state) values (:id, :org, "
                    + ":name, :key, :email, :phone, :bio, :consent, :declared, :cpf, :postal, :street, :number, :complement, :district, :city, :state)")
                    .param("id", id).param("org", who.organizationId()).param("name", c.name()).param("key", Modalities.normalize(c.name()))
                    .param("email", c.email()).param("phone", c.phone()).param("bio", c.bio()).param("consent", c.consent())
                    .param("declared", c.declared()).params(personal(c)).update();
            replaceUnits(who, id, c.unitIds());
            replaceModalities(who, id, modalities);
            Map<String, Object> after = fields(c.name(), c.bio(), c.consent(), c.declared(), c.unitIds(), modalities);
            if (c.email() != null) after.put("email", "informado");
            if (c.phone() != null) after.put("phone", "informado");
            if (c.cpf() != null) after.put("cpf", "informado");
            if (c.address() != null) after.put("address", "informado");
            audit.record(new AuditEntry(actor(who), "teacher.created", "teacher", id.toString(), null, null, after, null, ip));
            if (input.remuneration() != null) pay.save(who, id, input.remuneration(), ip);
            return teachers.detail(who, id);
        });
    }

    /** Nulo quando o Administrador tirou o professor de todas as unidades dele e deixou de alcançar o cadastro (RN-PRO-05). */
    public Teachers.Detail update(AccountPrincipal who, UUID id, Input input, String ip) {
        teachers.requireAccess(who);
        Clean c = clean(input);
        requirePayAccess(who, input);
        // O fim das sessões audita em outras organizações e por isso roda depois do commit desta.
        record Result(Teachers.Detail detail, LinkService.Before ended) {}
        Result r = transactions.execute(() -> {
            lock(who);
            Teachers.Basic old = teachers.find(who, id);
            Set<UUID> current = unitIds(who, id);
            checkUnits(who, c.unitIds());
            List<ModalityInput> previous = currentModalities(who, id);
            List<ModalityInput> modalities = keepHiddenLevels(checkModalities(who, c.modalities(), previous), previous);
            refuseDroppedModalities(id, previous, modalities);
            Set<UUID> next = new LinkedHashSet<>(current);
            if (admin(who)) next.removeAll(reach(who));
            else next.clear();
            next.addAll(c.unitIds());
            // RN-PRO-05: vazia só quando o Administrador tira o professor das unidades dele e sobra outra ativa, com quem o alcance.
            if (c.unitIds().isEmpty() && !(admin(who) && anyActive(who, next))) throw new ApiValidationException("unitIds", NO_UNIT);
            Set<UUID> lost = minus(current, next), gained = minus(next, current);
            boolean active = old.status().equals("ACTIVE");
            boolean newEmail = c.email() == null ? old.email() != null : !c.email().equalsIgnoreCase(old.email());
            boolean newCpf = !Objects.equals(old.cpf(), c.cpf());
            if ((newEmail || newCpf) && !teachers.inReach(who, id)) throw new AccessDeniedException("Identity is for who reaches every unit of the teacher");
            if (active) {
                refuseDroppedUnits(id, lost);
                refuseDuplicates(who, id, newCpf ? c.cpf() : null, newEmail ? c.email() : null);
            }
            Map<String, Object> before = fields(old.name(), old.bio(), old.consent(), old.declared(), current, previous);
            jdbc.sql("update teacher set name = :name, name_key = :key, email = :email, phone = :phone, bio = :bio, "
                    + "directory_consent = :consent, consent_declared_by_management = :declared, cpf = :cpf, postal_code = :postal, street = :street, "
                    + "number = :number, complement = :complement, district = :district, city = :city, state = :state, legacy_duplicate = :legacy "
                    + "where organization_id = :org and id = :id")
                    .param("name", c.name()).param("key", Modalities.normalize(c.name())).param("email", c.email()).param("phone", c.phone())
                    .param("bio", c.bio()).param("consent", c.consent()).param("declared", c.declared()).param("org", who.organizationId())
                    .param("id", id).param("legacy", active && repeats(who, id, c.cpf(), c.email())).params(personal(c)).update();
            replaceUnits(who, id, c.unitIds());
            LinkService.Before ended = active ? access.syncUnits(who, old, lost, gained) : null;
            if (active && newEmail) access.emailChanged(who, old);
            replaceModalities(who, id, modalities);
            Map<String, Object> after = fields(c.name(), c.bio(), c.consent(), c.declared(), unitIds(who, id), modalities);
            if (!Objects.equals(old.email(), c.email())) after.put("email", "alterado");
            if (!Objects.equals(old.phone(), c.phone())) after.put("phone", "alterado");
            if (!Objects.equals(old.cpf(), c.cpf())) after.put("cpf", "alterado");
            if (!Objects.equals(old.address(), c.address())) after.put("address", "alterado");
            audit.record(new AuditEntry(actor(who), "teacher.updated", "teacher", id.toString(), null, before, after, null, ip));
            if (input.remuneration() != null) pay.save(who, id, input.remuneration(), ip);
            else {
                UUID paying = pay.payingUnit(who.organizationId(), id);
                if (paying != null && !unitIds(who, id).contains(paying)) pay.stop(who, id, ip);
            }
            // Sem unidade em comum, quem salvou deixou de alcançar o cadastro: não há o que devolver.
            return new Result(c.unitIds().isEmpty() ? null : teachers.detail(who, id), ended);
        });
        if (r.ended() != null) links.sessionsAfter(actor(who), r.ended());
        return r.detail();
    }

    /** Primeira trava, a mesma de quem grava turma e acesso: organização, turma, aula. */
    private void lock(AccountPrincipal who) {
        jdbc.sql("select id from organization where id = :org for update").param("org", who.organizationId()).query(UUID.class).single();
    }

    private static Set<UUID> minus(Set<UUID> from, Set<UUID> what) {
        Set<UUID> left = new LinkedHashSet<>(from);
        left.removeAll(what);
        return left;
    }

    public Teachers.Detail replacePhoto(AccountPrincipal who, UUID id, byte[] content, String ip) {
        teachers.requireAccess(who);
        LogoImage image;
        try {
            image = LogoImage.parse(content);
        } catch (IllegalArgumentException e) {
            throw new ApiValidationException("file", e.getMessage());
        }
        // Sem alcance ou fora da organização: 404 antes de gravar o arquivo.
        transactions.execute(() -> teachers.find(who, id));
        String name = "teacher-" + UUID.randomUUID() + "." + image.extension();
        storage.put(name, image.bytes(), image.contentType());
        String previous;
        try {
            previous = transactions.execute(() -> setPhoto(who, id, name, ip));
        } catch (RuntimeException e) {
            discard(name);
            throw e;
        }
        if (previous != null) discard(previous);
        return transactions.execute(() -> teachers.detail(who, id));
    }

    public Teachers.Detail removePhoto(AccountPrincipal who, UUID id, String ip) {
        teachers.requireAccess(who);
        String previous = transactions.execute(() -> setPhoto(who, id, null, ip));
        if (previous != null) discard(previous);
        return transactions.execute(() -> teachers.detail(who, id));
    }

    /** Dentro da transação: troca a coluna e audita; devolve o arquivo anterior. */
    private String setPhoto(AccountPrincipal who, UUID id, String name, String ip) {
        Teachers.Basic before = teachers.find(who, id);
        if (Objects.equals(before.photo(), name)) return null;
        jdbc.sql("update teacher set photo = :photo where organization_id = :org and id = :id").param("photo", name)
                .param("org", who.organizationId()).param("id", id).update();
        Map<String, Object> old = new LinkedHashMap<>();
        old.put("photo", before.photo());
        Map<String, Object> next = new LinkedHashMap<>();
        next.put("photo", name);
        audit.record(new AuditEntry(actor(who), name == null ? "teacher.photo_removed" : "teacher.photo_updated", "teacher", id.toString(),
                null, old, next, null, ip));
        return before.photo();
    }

    // Arquivo antigo (ou novo, se a transação falhou): falha ao apagar vai para o log e não desfaz a troca.
    private void discard(String name) {
        try {
            storage.delete(name);
        } catch (RuntimeException e) {
            LOG.warn("Could not delete teacher file {}: {}", name, e.getClass().getSimpleName());
        }
    }

    /** RF-PRO-03 (D7): modalidades ativas da organização com os níveis, para o formulário. */
    public Options options(AccountPrincipal who) {
        teachers.requireAccess(who);
        return transactions.execute(() -> {
            Map<UUID, List<Level>> levels = new LinkedHashMap<>();
            jdbc.sql("select modality_id, id, name, max_degree from graduation_level where organization_id = :org order by modality_id, position")
                    .param("org", who.organizationId())
                    .query((rs, n) -> levels.computeIfAbsent(rs.getObject(1, UUID.class), k -> new ArrayList<>())
                            .add(new Level(rs.getObject(2, UUID.class), rs.getString(3), rs.getInt(4)))).list();
            return new Options(jdbc.sql("select m.id, m.name, o.graduation_enabled from organization_modality o join modality m on m.id = o.modality_id "
                    + "where o.organization_id = :org and o.active order by m.name, m.id").param("org", who.organizationId())
                    .query((rs, n) -> {
                        UUID id = rs.getObject(1, UUID.class);
                        boolean on = rs.getBoolean(3);
                        return new Option(id, rs.getString(2), on, on ? levels.getOrDefault(id, List.of()) : List.of());
                    }).list());
        });
    }

    /** 403 para unidade fora do alcance do Administrador; 400 para unidade de outra organização, inativa ou inexistente. */
    private void checkUnits(AccountPrincipal who, Set<UUID> asked) {
        if (asked.isEmpty()) return;
        if (admin(who) && !reach(who).containsAll(asked)) throw new AccessDeniedException("Unit out of reach");
        int found = jdbc.sql("select count(*) from unit where organization_id = :org and active and id in (:ids)")
                .param("org", who.organizationId()).param("ids", asked).query(Integer.class).single();
        if (found != asked.size()) throw new ApiValidationException("unitIds", "escolha unidades ativas da organização");
    }

    private boolean anyActive(AccountPrincipal who, Set<UUID> units) {
        return !units.isEmpty() && jdbc.sql("select exists (select 1 from unit where organization_id = :org and active and id in (:ids))")
                .param("org", who.organizationId()).param("ids", units).query(Boolean.class).single();
    }

    /** O Coordenador troca o conjunto inteiro; o Administrador, só as unidades dele: as de fora do alcance ficam (D4). */
    private void replaceUnits(AccountPrincipal who, UUID id, Set<UUID> asked) {
        var delete = jdbc.sql("delete from teacher_unit where organization_id = :org and teacher_id = :id"
                + (admin(who) ? " and unit_id in (:reach)" : "")).param("org", who.organizationId()).param("id", id);
        if (admin(who)) delete = delete.param("reach", reach(who));
        delete.update();
        for (UUID unit : asked) {
            jdbc.sql("insert into teacher_unit (organization_id, teacher_id, unit_id) values (:org, :id, :unit) on conflict do nothing")
                    .param("org", who.organizationId()).param("id", id).param("unit", unit).update();
        }
    }

    /** RN-PRO-01: quem mais, entre os professores ativos, tem este CPF ou este e-mail (no cadastro ou na conta). Com a trava da organização. */
    private void refuseDuplicates(AccountPrincipal who, UUID self, String cpf, String email) {
        List<ApiError.Field> taken = new ArrayList<>();
        if (cpf != null) taken(who, self, "t.cpf = :v", cpf).ifPresent(o -> taken.add(new ApiError.Field("cpf", takenBy(who, "Este CPF", o))));
        if (email != null) {
            taken(who, self, "(lower(btrim(t.email)) = lower(btrim(:v)) or t.account_id in (select id from account where lower(btrim(email)) = lower(btrim(:v))))", email)
                    .ifPresent(o -> taken.add(new ApiError.Field("email", takenBy(who, "Este e-mail", o))));
        }
        if (!taken.isEmpty()) throw new ApiStatusException(ErrorCode.CONFLICT, taken);
    }

    private Optional<UUID> taken(AccountPrincipal who, UUID self, String same, String value) {
        return jdbc.sql("select t.id from teacher t where t.organization_id = :org and t.status = 'ACTIVE' and (cast(:self as uuid) is null or t.id <> cast(:self as uuid)) and "
                + same + " order by t.created_at, t.id limit 1").param("org", who.organizationId()).param("self", self).param("v", value).query(UUID.class).optional();
    }

    /** O nome só para quem alcança o outro professor. */
    private String takenBy(AccountPrincipal who, String what, UUID other) {
        try {
            return what + " já é de " + teachers.find(who, other).name() + ". Edite o cadastro que já existe.";
        } catch (ApiStatusException e) {
            return what + " já é de outro professor da academia. Peça ao Coordenador para incluir a sua unidade no cadastro dele.";
        }
    }

    /** Repetido de antes da V142: fica fora do índice único enquanto outro cadastro ativo tiver o mesmo CPF ou e-mail. */
    private boolean repeats(AccountPrincipal who, UUID id, String cpf, String email) {
        return jdbc.sql("select count(*) from teacher where organization_id = :org and status = 'ACTIVE' and id <> :id "
                + "and (cpf = :cpf or lower(btrim(email)) = lower(btrim(:email)))").param("org", who.organizationId()).param("id", id)
                .param("cpf", cpf).param("email", email).query(Integer.class).single() > 0;
    }

    /**
     * RN-PRO-03 (D3): dentro da transação; devolve as entradas com o grau já definido (0 sem graduação). A modalidade desativada na organização que
     * ele já tinha fica como estava, venha ou não no pedido.
     */
    private List<ModalityInput> checkModalities(AccountPrincipal who, List<ModalityInput> asked, List<ModalityInput> previous) {
        Set<UUID> offered = new HashSet<>(jdbc.sql("select modality_id from organization_modality where organization_id = :org and active")
                .param("org", who.organizationId()).query(UUID.class).list());
        List<ModalityInput> out = new ArrayList<>(previous.stream().filter(p -> !offered.contains(p.modalityId())).toList());
        Set<UUID> kept = out.stream().map(ModalityInput::modalityId).collect(java.util.stream.Collectors.toSet());
        for (ModalityInput m : asked) {
            if (kept.contains(m.modalityId())) continue;
            Boolean graduation = jdbc.sql("select graduation_enabled from organization_modality where organization_id = :org "
                    + "and modality_id = :m and active").param("org", who.organizationId()).param("m", m.modalityId())
                    .query(Boolean.class).optional().orElse(null);
            if (graduation == null) throw new ApiValidationException("modalities", "modalidade inativa ou inexistente");
            if (!graduation) {
                if (m.levelId() != null || m.degree() != null && m.degree() != 0) {
                    throw new ApiValidationException("modalities", "a modalidade não tem graduação");
                }
                out.add(new ModalityInput(m.modalityId(), null, 0));
                continue;
            }
            if (m.levelId() == null) throw new ApiValidationException("modalities", "escolha o nível");
            Integer max = jdbc.sql("select max_degree from graduation_level where organization_id = :org and modality_id = :m and id = :l")
                    .param("org", who.organizationId()).param("m", m.modalityId()).param("l", m.levelId()).query(Integer.class)
                    .optional().orElse(null);
            if (max == null) throw new ApiValidationException("modalities", "nível inválido para a modalidade");
            if (m.degree() == null || m.degree() < 0 || m.degree() > max) throw new ApiValidationException("modalities", "grau de 0 a " + max);
            out.add(m);
        }
        return out;
    }

    /** Modalidade sem graduação não recebe nível do pedido, mas o gravado antes fica (some só da tela; volta ao religar). */
    private static List<ModalityInput> keepHiddenLevels(List<ModalityInput> asked, List<ModalityInput> previous) {
        return asked.stream().map(m -> m.levelId() != null ? m : previous.stream()
                .filter(p -> p.modalityId().equals(m.modalityId()) && p.levelId() != null).findFirst().orElse(m)).toList();
    }

    /** RN-PRO-09: tirar uma modalidade em que o professor é titular ou auxiliar de turma ativa é recusado, com as turmas na resposta. */
    private void refuseDroppedModalities(UUID teacherId, List<ModalityInput> previous, List<ModalityInput> next) {
        Set<UUID> kept = next.stream().map(ModalityInput::modalityId).collect(java.util.stream.Collectors.toSet());
        Set<UUID> dropped = previous.stream().map(ModalityInput::modalityId).filter(m -> !kept.contains(m)).collect(java.util.stream.Collectors.toSet());
        if (dropped.isEmpty()) return;
        List<ApiError.Field> classes = jdbc.sql("select c.name from training_class c where c.status = 'ACTIVE' and c.modality_id in (:dropped) "
                + "and (c.head_teacher_id = :id or exists (select 1 from training_class_assistant a where a.class_id = c.id and a.teacher_id = :id)) "
                + "order by c.name_key, c.id").param("dropped", dropped).param("id", teacherId)
                .query((rs, n) -> new ApiError.Field("class", rs.getString(1))).list();
        if (!classes.isEmpty()) throw new ApiStatusException(ErrorCode.TEACHER_MODALITY_IN_USE, classes);
    }

    /** RN-TUR-05: sair da unidade em que é titular ou auxiliar de turma ativa é recusado, com as turmas na resposta. */
    private void refuseDroppedUnits(UUID teacherId, Set<UUID> lost) {
        if (lost.isEmpty()) return;
        List<ApiError.Field> classes = jdbc.sql("select c.name || ' · ' || u.name from training_class c join unit u on u.id = c.unit_id "
                + "where c.status = 'ACTIVE' and c.unit_id in (:lost) "
                + "and (c.head_teacher_id = :id or exists (select 1 from training_class_assistant a where a.class_id = c.id and a.teacher_id = :id)) "
                + "order by c.name_key, c.id").param("lost", lost).param("id", teacherId)
                .query((rs, n) -> new ApiError.Field("class", rs.getString(1))).list();
        if (!classes.isEmpty()) throw new ApiStatusException(ErrorCode.TEACHER_UNIT_IN_USE, classes);
    }

    private void replaceModalities(AccountPrincipal who, UUID id, List<ModalityInput> modalities) {
        jdbc.sql("delete from teacher_modality where organization_id = :org and teacher_id = :id").param("org", who.organizationId())
                .param("id", id).update();
        for (ModalityInput m : modalities) {
            jdbc.sql("insert into teacher_modality (organization_id, teacher_id, modality_id, level_id, degree) values (:org, :id, :m, :l, :d)")
                    .param("org", who.organizationId()).param("id", id).param("m", m.modalityId()).param("l", m.levelId())
                    .param("d", m.degree()).update();
        }
    }

    private Set<UUID> unitIds(AccountPrincipal who, UUID id) {
        return new LinkedHashSet<>(jdbc.sql("select unit_id from teacher_unit where organization_id = :org and teacher_id = :id")
                .param("org", who.organizationId()).param("id", id).query(UUID.class).list());
    }

    private List<ModalityInput> currentModalities(AccountPrincipal who, UUID id) {
        return jdbc.sql("select modality_id, level_id, degree from teacher_modality where organization_id = :org and teacher_id = :id")
                .param("org", who.organizationId()).param("id", id)
                .query((rs, n) -> new ModalityInput(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getInt(3))).list();
    }

    // Sem e-mail, telefone, CPF nem endereço: esses entram só como "informado" ou "alterado".
    private static Map<String, Object> fields(String name, String bio, boolean consent, boolean declared, Set<UUID> units,
            List<ModalityInput> modalities) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("name", name);
        m.put("bio", bio);
        m.put("directoryConsent", consent);
        m.put("consentDeclaredByManagement", declared);
        m.put("unitIds", new TreeSet<>(units).stream().map(UUID::toString).toList());
        m.put("modalities", modalities.stream().map(x -> x.modalityId() + ":" + x.levelId() + ":" + x.degree()).sorted().toList());
        return m;
    }
}
