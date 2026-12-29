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
  { arquivo: "features/announcements/BodyEditor.tsx", componente: "Textarea", classes: ["p-3"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/auth/InvitePage.tsx", componente: "Input", classes: ["bg-muted"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/auth/PasswordFields.tsx", componente: "Input", classes: ["pr-20"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/modalities/ModalitiesTab.tsx", componente: "Card", classes: ["gap-2","gap-3","p-0","px-4","py-3"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/portal/PixProofDialog.tsx", componente: "FileField", classes: ["gap-3"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/portal/PortalAgendaPage.tsx", componente: "SegmentedChoice", classes: ["[&_label]:px-3","bg-surface-soft","gap-0.5","p-[3px]"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/portal/PortalRequestsPage.tsx", componente: "Button", classes: ["-ml-3","mb-2","text-muted-foreground"], motivo: MOTIVO, issue: "817" },
  { arquivo: "features/terms/TermsTab.tsx", componente: "Textarea", classes: ["py-3"], motivo: MOTIVO, issue: "817" },
];
