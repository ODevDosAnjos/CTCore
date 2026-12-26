// RF-CAD-05: primeiros passos fictícios do simulado, em parte feitos.
const ADMINISTRATOR_STEPS = ["UNIT_DATA", "PLANS", "TEACHERS", "CLASSES", "STUDENTS", "PIX_KEY"];
const ORGANIZATION_STEPS = ["LOGO", "MODALITIES"];
const DONE = ["UNIT_DATA", "LOGO", "MODALITIES", "PLANS", "TEACHERS"];

export const gettingStartedSteps = (role: string, unitId: string) =>
  ["UNIT_DATA", "LOGO", "MODALITIES", "PLANS", "TEACHERS", "CLASSES", "STUDENTS", "PAYMENT_ACCOUNT", "PIX_KEY", "ADMINISTRATORS"]
    .filter((id) => role === "COORDINATOR" || ADMINISTRATOR_STEPS.includes(id))
    .map((id) => {
      const done = DONE.includes(id);
      return { id, done, unitId: done || ORGANIZATION_STEPS.includes(id) ? null : unitId };
    });
