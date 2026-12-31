package br.com.ctcore.subscription;

import java.util.UUID;

/** A organização voltou de um período sem acesso (RN-ASS-08): a cobrança dos alunos pula os vencimentos que passaram parados (#1269). */
public record AccessRestored(UUID organizationId) {}
