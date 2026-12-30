// Recorridos por pantalla: la llave es la ruta. Una pantalla nueva es otro
// archivo como pos.js; el motor (TourOverlay, useTour) no cambia.
import accounting from './accounting.js';
import agenda from './agenda.js';
import audit from './audit.js';
import bankrec from './bankrec.js';
import banks from './banks.js';
import billing from './billing.js';
import cash from './cash.js';
import clients from './clients.js';
import config from './config.js';
import costcenters from './costcenters.js';
import cxc from './cxc.js';
import cxp from './cxp.js';
import dashboard from './dashboard.js';
import financials from './financials.js';
import fixedassets from './fixedassets.js';
import inventory from './inventory.js';
import ledger from './ledger.js';
import loyalty from './loyalty.js';
import maintenance from './maintenance.js';
import patients from './patients.js';
import payroll from './payroll.js';
import pos from './pos.js';
import postingtemplates from './postingtemplates.js';
import presupuestos from './presupuestos.js';
import pricelists from './pricelists.js';
import projects from './projects.js';
import promotions from './promotions.js';
import purchases from './purchases.js';
import quotes from './quotes.js';
import rawmaterials from './rawmaterials.js';
import reports from './reports.js';
import returns from './returns.js';
import saludBilling from './salud_billing.js';
import saludFollowup from './salud_followup.js';
import saludReports from './salud_reports.js';
import stockcount from './stockcount.js';
import transfers from './transfers.js';
import uom from './uom.js';
import users from './users.js';
import variants from './variants.js';

export const TOURS = {
  dashboard, pos, billing, returns, cash,
  inventory, rawmaterials, variants, stockcount, uom, purchases, transfers,
  reports, quotes, projects, promotions, pricelists,
  clients, loyalty, cxc, cxp,
  patients, agenda, salud_billing: saludBilling, salud_followup: saludFollowup, salud_reports: saludReports,
  accounting, postingtemplates, costcenters, presupuestos, ledger, financials, banks, bankrec,
  maintenance, users, payroll, fixedassets, audit, config,
};
