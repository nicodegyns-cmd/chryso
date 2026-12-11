/**
 * Calcul des montants garde/sortie pour les lignes PDF facture.
 * Si remuneration_infi/med est absent ou incohérent avec les heures sortie,
 * recalcule depuis les taux activité (act_garde_*, act_sortie_*).
 */

const DEFAULT_INF = 20
const DEFAULT_MED = 30

function isMedRole(role) {
  return String(role || '').toUpperCase().includes('MED')
}

function getSortieRate(p, isMed) {
  const direct = isMed
    ? Number(p.remuneration_sortie_med || p.act_sortie_med || 0)
    : Number(p.remuneration_sortie_infi || p.act_sortie_infi || 0)
  if (direct > 0) return direct
  const cross = isMed
    ? Number(p.remuneration_sortie_infi || p.act_sortie_infi || 0)
    : Number(p.remuneration_sortie_med || p.act_sortie_med || 0)
  if (cross > 0) return cross
  const hasHours = Number(p.garde_hours || 0) + Number(p.sortie_hours || 0) + Number(p.hours_actual || 0) > 0
  return hasHours ? (isMed ? DEFAULT_MED : DEFAULT_INF) : 0
}

function getGardeRate(p, isMed) {
  const direct = isMed
    ? Number(p.act_garde_med || 0)
    : Number(p.act_garde_infi || 0)
  if (direct > 0) return direct
  const cross = isMed
    ? Number(p.act_garde_infi || 0)
    : Number(p.act_garde_med || 0)
  if (cross > 0) return cross
  const hasHours = Number(p.garde_hours || 0) + Number(p.sortie_hours || 0) + Number(p.hours_actual || 0) > 0
  return hasHours ? (isMed ? DEFAULT_MED : DEFAULT_INF) : 0
}

function getStoredTotal(p, isMed) {
  return isMed
    ? Number(p.remuneration_med || p.remuneration_infi || 0)
    : Number(p.remuneration_infi || p.remuneration_med || 0)
}

function calcGardeSortieAmounts(p, isMed) {
  const gardeH = Number(p.garde_hours || 0)
  const sortieH = Number(p.sortie_hours || 0)
  const sortieRate = getSortieRate(p, isMed)
  const gardeRate = getGardeRate(p, isMed)
  const storedTotal = getStoredTotal(p, isMed)

  const sAmtCalc = +(sortieRate * sortieH).toFixed(2)
  const computedGardeAmt = +(gardeRate * gardeH).toFixed(2)
  const computedTotal = +(computedGardeAmt + sAmtCalc).toFixed(2)

  let gAmtCalc = 0
  let combinedTotal = storedTotal

  if (gardeH > 0 || sortieH > 0) {
    const storedCoversSortie = storedTotal > 0 && storedTotal >= sAmtCalc - 0.01
    if (storedCoversSortie) {
      gAmtCalc = +(storedTotal - sAmtCalc).toFixed(2)
      if (gAmtCalc < -0.01) {
        gAmtCalc = computedGardeAmt >= 0 ? computedGardeAmt : 0
        combinedTotal = computedTotal > 0 ? computedTotal : Math.max(storedTotal, sAmtCalc)
      }
    } else {
      gAmtCalc = computedGardeAmt >= 0 ? computedGardeAmt : 0
      combinedTotal = computedTotal > 0 ? computedTotal : Math.max(storedTotal, sAmtCalc)
    }
  } else if (storedTotal <= 0) {
    const baseH = Number(p.hours_actual || 0)
    if (baseH > 0) {
      combinedTotal = +(gardeRate * baseH).toFixed(2)
    }
  }

  const gardeUnitPrice = gardeH > 0 ? Number((gAmtCalc / gardeH).toFixed(2)) : gardeRate

  return { sAmtCalc, gAmtCalc, gardeUnitPrice, sortieRate, combinedTotal, gardeH, sortieH }
}

/** Montant d'une prestation — même logique que export-single-invoice.js */
function computePrestationLineTotal(p, isMed) {
  const roleMed = isMed != null ? isMed : isMedRole(p.user_role)
  const combinedTotal = getStoredTotal(p, roleMed)
  if ((p.pay_type || '').toUpperCase() === 'AVOIR' || combinedTotal < 0) {
    return +combinedTotal.toFixed(2)
  }

  const { sAmtCalc, gAmtCalc, gardeUnitPrice, gardeH, sortieH, combinedTotal: computedCombined } = calcGardeSortieAmounts(p, roleMed)
  const overtimeH = Number(p.overtime_hours || 0)
  const expenses = Number(p.expense_amount || 0)
  const travelAllowance = Number(p.travel_allowance || 0)
  const baseH = Number(p.hours_actual || 0)

  let lineTotal = 0
  if (gardeH > 0 || sortieH > 0) {
    if (gardeH > 0 && gAmtCalc !== 0) lineTotal += gAmtCalc
    if (sortieH > 0) lineTotal += sAmtCalc
    if (overtimeH > 0) {
      // Excédent sortie (garde=0) → taux sortie ; sinon taux garde
      const otRate = (gardeH === 0 && sortieH > 0)
        ? getSortieRate(p, roleMed)
        : (gardeUnitPrice || getGardeRate(p, roleMed))
      lineTotal += +(otRate * overtimeH).toFixed(2)
    }
  } else {
    const baseAmount = combinedTotal > 0 ? combinedTotal : computedCombined
    lineTotal += +baseAmount.toFixed(2)
    if (overtimeH > 0) {
      const unit = baseH > 0 ? Number((baseAmount / baseH).toFixed(2)) : getGardeRate(p, roleMed)
      lineTotal += +(unit * overtimeH).toFixed(2)
    }
  }

  lineTotal += expenses + travelAllowance
  return +lineTotal.toFixed(2)
}

module.exports = {
  calcGardeSortieAmounts,
  computePrestationLineTotal,
  getStoredTotal,
  getSortieRate,
  getGardeRate,
  isMedRole,
}
