// Limites de campo iguais aos do servidor (issue 647). Cada constante cita a classe que confere no back-end.
export const LIMITS = {
  /** PlanWrite (centavos). */
  planCents: 99_999_999,
  /** OneOffCharges.MAX_CENTS e renegociação em ChargeActions (centavos). */
  chargeCents: 10_000_000,
  /** UnitUpdate: taxa por meio de pagamento (centavos). */
  paymentFeeCents: 100_000,
  /** UnitUpdate: taxa de matrícula (centavos). */
  enrollmentFeeCents: 100_000_000,
  /** TrainingClassWrite: capacidade da turma. */
  capacity: { min: 1, max: 30 },
  /** Graduation: grau máximo do nível. */
  maxDegree: { min: 0, max: 10 },
  /** Graduation: idade mínima e máxima do nível. */
  age: { min: 0, max: 120 },
  /** BenefitWrite: percentual de desconto. */
  percent: { min: 1, max: 100 },
} as const;
