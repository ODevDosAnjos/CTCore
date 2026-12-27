// Exceções da M1 (RNF-55): chave de título, aba, coluna ou botão que na tela é frase, pergunta ou tem escrita própria.
// Uma linha por chave, com o motivo. A lista só diminui.
const FRASE = "frase na tela (M2)";
const VAZIO = "título de estado vazio, lido como frase (M2)";
const ERRO = "título de erro, lido como frase (M2)";
const PERGUNTA = "pergunta de confirmação, lida como frase (M2)";

export const textosExcecoes: Record<string, string> = {
  "auth.submit": "tela de entrada, não janela: o botão e o título são o mesmo verbo",
  "auth.support.title": PERGUNTA,
  "areaUnavailable.title": FRASE,
  "chooseLink.title": PERGUNTA,
  "password.rules.classicTitle": "abre a lista de regras, termina em dois-pontos",
  "states.errorTitle": ERRO,
  "trial.closedTitle": VAZIO,
  "administrators.noMatchTitle": VAZIO,
  "administrators.emptyTitle": VAZIO,
  "teachers.panel.management.enable.title": FRASE,
  "teachers.panel.management.disable.title": FRASE,
  "agenda.new.emptyTitle": VAZIO,
  "plans.deactivateDialog.items.reactivate": FRASE,
  "units.deactivate.only.title": FRASE,
  "unitModalities.inUseTitle": FRASE,
  "dataSecurity.twoFactor.confirm.title": PERGUNTA,
  "enrollmentWizard.done.title": FRASE,
  "charges.errorTitle": ERRO,
  "announcements.new.fields.title": "mensagem de validação do campo título (frase)",
  "account.sessions.endAllTitle": PERGUNTA,
  "portalOwn.dialog.NEW_MODALITY.summary.confirm": FRASE,
  "portalFinance.states.errorTitle": ERRO,
  "portalHome.states.errorTitle": ERRO,
  "teacherNotices.announcements.emptyTitle": VAZIO,
  "editConflict.title": FRASE,
  "twoFactor.required.title": FRASE,
  "pixProof.noKeyTitle": ERRO,
  "pixProof.badSelectionTitle": ERRO,
  "pixProof.notPayableTitle": ERRO,
  "portalFinance.states.forbiddenTitle": ERRO,
  "charges.renegotiate.submit": "o título já é só o verbo: não há como encurtar",
};

// Chaves que ainda violam a régua e que a etapa seguinte do item #664 corrige. Termina vazia.
export const textosPendentes: Record<string, string> = {};

// #1200: o código só usa a chave com mais de um item e tem outra para o singular.
const SO_PLURAL = "usada só com mais de um; o singular é outra chave";
export const pluraisExcecoes: Record<string, string> = {
  "ageRanges.usedIn.many": SO_PLURAL,
  "unitModalities.studentMany": SO_PLURAL,
  "portalTerm.introMany": SO_PLURAL,
  "agenda.edit.saveFollowing": SO_PLURAL,
};
