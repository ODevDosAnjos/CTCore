import { render } from "@testing-library/react";
import { useState, type ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { ToastProvider } from "@/components/ui/toast";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { BlockFunction } from "@/test/BlockFunction";
import { toDraft, type Draft, type SetDraft, type TabProps } from "./unitDraft";
import type { UnitDetail } from "./useUnitSettings";

// Só para os testes das abas: um pai com o rascunho, como na página, para ver o que a aba grava nele.
export const unitFixture = (settings: Partial<UnitDetail["settings"]> = {}): UnitDetail => ({
  id: "00000000-0000-0000-0000-00000000000a",
  name: "Tijuca",
  postalCode: null,
  address: null,
  city: null,
  latitude: null,
  longitude: null,
  phone: null,
  email: null,
  cnpj: null,
  legalName: null,
  active: true,
  timezone: "America/Sao_Paulo",
  version: 0,
  lastChange: null,
  about: null,
  openingHours: [],
  coverPhoto: null,
  photos: [],
  settings: {
    dueDay: 10,
    enrollmentFeeEnabled: false,
    enrollmentFeeCents: 0,
    pixKey: null,
    paymentAccount: "NOT_CONNECTED",
    paymentAccountAt: null,
    paymentAccountBy: null,
    paymentChoice: "DEFAULT",
    paymentAccountId: null,
    paymentAccountName: null,
    reminders: {
      before: { enabled: true, days: 3 },
      due: { enabled: true },
      afterFirst: { enabled: true, days: 3 },
      afterSecond: { enabled: true, days: 10 },
    },
    remindersEnabled: true,
    remindersHour: 9,
    teacherPermissions: { agendaEdit: true, studentContacts: true, trialClasses: true, studentRecord: false },
    directoryEnabled: false,
    trialLinkEnabled: false,
    selfRegistrationLinkEnabled: true,
    trialLimit: 2,
    portalRequests: { classChange: true, newModality: true, planChange: true },
    onlineMethods: { pix: true, creditCard: true, debitCard: true, bankSlip: true },
    pixKeyFallbackEnabled: true,
    ...settings,
  },
});

export function renderTab(tab: (p: TabProps) => ReactNode, unit: UnitDetail = unitFixture(), errors: Record<string, string> = {}, problems: TabProps["problems"] = {}, blockOn = true) {
  let current: Draft = toDraft(unit);
  function Harness() {
    const [d, setD] = useState(current);
    current = d;
    const set: SetDraft = (k) => (v) => setD((p) => ({ ...p, [k]: v }));
    return <>{tab({ d, set, problems, errors })}</>;
  }
  const view = render(
    <ThemeProvider>
      <ToastProvider>
        <MemoryRouter>
          <BlockFunction on={blockOn}>
            <Harness />
          </BlockFunction>
        </MemoryRouter>
      </ToastProvider>
    </ThemeProvider>,
  );
  return { ...view, draft: () => current };
}
