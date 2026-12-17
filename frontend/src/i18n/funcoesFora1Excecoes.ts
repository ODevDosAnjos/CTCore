// R10 (RNF-57): texto que ainda cita função de fora da 1.0 porque a tela inteira sai em outra issue.
// Uma linha por chave, com o motivo e a issue que remove. A lista só diminui.
const U921 = "#921: Divulgação e Nome curto saem das telas de Unidade";
const C920 = "#920: Configurações › Visão geral e Termos sem versão saem da tela";

export const funcoesFora1Excecoes: Record<string, string> = {
  "administrators.total": "#902: custo e Vagas ativas saem da lista de Administradores",
  "terms.history.emptyText": C920,
  "settingsOverview.rows.directory": C920,
  "settingsOverview.rows.trialLimit": C920,
  "units.shortName": U921,
  "units.adjust": U921,
  "units.new.shortName": U921,
  "units.dialog.title": U921,
  "units.dialog.current": U921,
  "units.dialog.label": U921,
  "units.dialog.conflict": U921,
  "units.dialog.error": U921,
  "units.dialog.done": U921,
  "unitSettings.photos.coverRemoveSummary": U921,
  "unitSettings.photos.removeSummary": U921,
  "unitSettings.aboutHelp": U921,
  "unitSettings.shortName": U921,
  "unitSettings.shortNameHelp": U921,
  "unitSettings.fees.automaticDebit": U921,
  "unitSettings.trialLink": U921,
  "unitSettings.selfRegistrationLink": U921,
  "unitSettings.links.trialLimit": U921,
};
