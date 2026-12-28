// La planilla de Guatemala: lo que se le paga a cada quien y lo que le cuesta a
// la empresa. Son las mismas cuentas que hace el ERP al procesarla (PayrollService).

// ── Constantes Guatemala ────────────────────────────────────────────────────
const IGSS_EMP   = 0.0483;   // Decreto 295 — cuota empleado
const IGSS_PAT   = 0.1067;   // Decreto 295 — cuota patronal
const BON_INC    = 250;      // Decreto 78-89 — bonificación incentivo mensual
const EXENTO_ISR = 48000;    // Q48,000 anuales exentos
const DED_GMED   = 12000;    // Gastos médicos deducibles anuales
const TASA_ISR_1 = 0.05;     // 5% hasta Q300,000
const TASA_ISR_2 = 0.07;     // 7% sobre exceso de Q300,000
const UMBRAL_ISR = 300000;

// ── Cálculo de planilla Guatemala ──────────────────────────────────────────
export function calcPayroll(emp) {
  const base   = emp.salary;
  const bon    = BON_INC;
  const igssE  = base * IGSS_EMP;
  const igssP  = base * IGSS_PAT;

  // ISR en relación de dependencia (régimen general)
  const salAnual   = base * 12;
  const igssAnual  = igssE * 12;
  const rentaGraba = Math.max(0, salAnual - EXENTO_ISR - igssAnual - DED_GMED);
  let isrAnual = 0;
  if (rentaGraba <= UMBRAL_ISR) {
    isrAnual = rentaGraba * TASA_ISR_1;
  } else {
    isrAnual = UMBRAL_ISR * TASA_ISR_1 + (rentaGraba - UMBRAL_ISR) * TASA_ISR_2;
  }
  const isrM = isrAnual / 12;

  const deducc  = igssE + isrM;
  const neto    = base + bon - deducc;
  const totalEmp = base + bon + igssP;

  return { base, bon, igssE, igssP, isrM, deducc, neto, totalEmp,
           isrAnual, rentaGraba };
}
