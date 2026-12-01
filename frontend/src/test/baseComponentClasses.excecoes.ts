export interface Excecao {
  arquivo: string; // relativo a src/
  componente: string;
  classes: string[];
  motivo: string;
  issue: string; // issue que remove a exceção
}

// A lista só pode diminuir: uso novo reprova, e exceção que não é mais achada tem de sair (issue 817 converte em variantes).
const MOTIVO = "espaçamento ou cor ao lado do vizinho; vira variante do componente ou gap do pai";

export const EXCECOES: Excecao[] = [
  { arquivo: "components/layout/Topbar.tsx", componente: "Button", classes: ["gap-2","lg:px-3","max-md:bg-transparent","max-md:border-transparent","md:px-3","px-0","text-muted-foreground"], motivo: MOTIVO, issue: "817" },
  { arquivo: "components/query/Pagination.tsx", componente: "Select", classes: ["py-0","text-foreground"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/account/SessionsSection.tsx", componente: "Button", classes: ["mt-3"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/age-ranges/AgeRangeDialog.tsx", componente: "Button", classes: ["mr-auto"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/agenda/AgendaPage.tsx", componente: "Button", classes: ["p-0","px-3"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/agenda/AgendaPage.tsx", componente: "SegmentedChoice", classes: ["[&_label]:px-3","bg-surface-soft","gap-0.5","p-[3px]"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/agenda/LessonPanelPage.tsx", componente: "Button", classes: ["sm:ml-auto"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/announcements/BodyEditor.tsx", componente: "Textarea", classes: ["p-3"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/auth/InvitePage.tsx", componente: "Input", classes: ["bg-muted"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/auth/PasswordFields.tsx", componente: "Input", classes: ["pr-20"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/benefits/BenefitsPage.tsx", componente: "Button", classes: ["px-2"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/benefits/GrantBenefitDialog.tsx", componente: "Input", classes: ["pr-8"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/classes/ClassFormDialog.tsx", componente: "Input", classes: ["pl-9"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/modalities/ModalitiesTab.tsx", componente: "Card", classes: ["gap-2","gap-3","p-0","px-4","py-3"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/noClassDays/NoClassDayDialog.tsx", componente: "Checkbox", classes: ["ml-2"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/notifications/NotificationPanel.tsx", componente: "Button", classes: ["-ml-2"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/organization/CoordinationCard.tsx", componente: "Button", classes: ["ml-auto"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/organization/RulesCard.tsx", componente: "Input", classes: ["pr-16"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/organization/TransferCoordinationDialog.tsx", componente: "Banner", classes: ["ml-6"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/plans/PlansPage.tsx", componente: "Button", classes: ["px-2"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/portal-requests/PortalRequestsPage.tsx", componente: "ComingSoon", classes: ["px-1"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/portal/ModalityConfirmations.tsx", componente: "Card", classes: ["mt-6"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/portal/ModalityConfirmations.tsx", componente: "Checkbox", classes: ["mt-3"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/portal/PixProofDialog.tsx", componente: "FileField", classes: ["gap-3"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/portal/PortalAgendaDayList.tsx", componente: "Button", classes: ["p-0"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/portal/PortalAgendaPage.tsx", componente: "Button", classes: ["p-0"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/portal/PortalAgendaPage.tsx", componente: "SegmentedChoice", classes: ["[&_label]:px-3","bg-surface-soft","gap-0.5","p-[3px]"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/portal/PortalAutoDebitCard.tsx", componente: "Card", classes: ["gap-3"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/portal/PortalCardPage.tsx", componente: "Banner", classes: ["mb-4"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/portal/PortalChargeCard.tsx", componente: "Button", classes: ["mt-3"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/portal/PortalReceiptsCard.tsx", componente: "Card", classes: ["gap-3"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/portal/PortalRequestsPage.tsx", componente: "Button", classes: ["-ml-3","mb-2","text-muted-foreground"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/students/StudentEditDialog.tsx", componente: "Select", classes: ["mt-1"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/students/StudentSimpleList.tsx", componente: "Badge", classes: ["ml-auto"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/students/StudentSimpleList.tsx", componente: "Button", classes: ["mt-1"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/students/enrollment-wizard/StepStudent.tsx", componente: "Button", classes: ["sm:mt-6"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/teachers/TeacherFormDialog.tsx", componente: "Textarea", classes: ["mt-1"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/teachers/TeacherPanel.tsx", componente: "Button", classes: ["ml-auto"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/teachers/TeacherPanel.tsx", componente: "StatusBadge", classes: ["mr-2"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/terms/TermsTab.tsx", componente: "Textarea", classes: ["py-3"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/units/NewUnitPage.tsx", componente: "Card", classes: ["gap-5"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/units/UnitModalitiesSection.tsx", componente: "Banner", classes: ["mt-3"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/units/UnitModalitiesSection.tsx", componente: "BlockedNotice", classes: ["mt-3"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/units/UnitModalitiesSection.tsx", componente: "Checkbox", classes: ["mt-[3px]"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/units/UnitRemindersTab.tsx", componente: "Field", classes: ["mt-2"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/units/UnitsPage.tsx", componente: "Card", classes: ["p-0"], motivo: MOTIVO, issue: "817" },
];
