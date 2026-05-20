/**
 * S P Spices — Interest & Settlement Calculation Engine
 * Re-implemented in TypeScript for high-performance serverless execution.
 * Retains 100% precision equivalence with original Python calculations.
 */

export const INTEREST_RATE_PCT = 24.333; // single source of truth

export interface PaymentDetails {
  payment_id: number;
  date: Date;
  amount: number;
  method: string;
  note: string;
  days: number;
  days_from_start: number;
  within_grace: boolean;
  interest: number;
  running_principal: number;
}

export interface SettlementResult {
  start_date: Date;
  interest_start: Date;
  grace_days: number;
  total_bill: number;
  rate: number;
  settlement_date: Date;
  payments: PaymentDetails[];
  total_paid: number;
  total_interest: number;
  remaining_principal: number;
  overpayment: number;
  remaining_days: number;
  remaining_int_days: number;
  remaining_interest: number;
  discount_amount: number;
  brokerage_amount: number;
  final_balance_due: number;
}

/**
 * Checks if a given year is a leap year.
 */
export function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

/**
 * Returns integer days between two Date objects (safe from DST shifts).
 */
export function getDaysBetween(start: Date, end: Date): number {
  const utc1 = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate());
  const utc2 = Date.UTC(end.getFullYear(), end.getMonth(), end.getDate());
  return Math.max(Math.floor((utc2 - utc1) / (1000 * 60 * 60 * 24)), 0);
}

/**
 * Computes chronological interest accrual time-fraction between start (exclusive)
 * and end (inclusive) segmented by calendar year to handle leap-year denominators.
 */
export function getInterestFactor(start: Date, end: Date): number {
  if (end <= start) return 0.0;
  
  let total = 0.0;
  let cur = new Date(start.getTime());
  
  while (cur < end) {
    const year = cur.getFullYear();
    const yearEnd = new Date(year, 11, 31); // Dec 31
    const segmentEnd = end < yearEnd ? end : yearEnd;
    
    const days = getDaysBetween(cur, segmentEnd);
    const yearDays = isLeapYear(year) ? 366 : 365;
    
    total += days / yearDays;
    
    if (segmentEnd < end) {
      // Advance to Jan 1 of the next year
      cur = new Date(year + 1, 0, 1);
    } else {
      cur = end;
    }
  }
  
  return total;
}

/**
 * Computes a standard line item total.
 */
export function getLineTotal(bags: number, bagRate: number, qty: number, rate: number): number {
  return Math.round((bags * bagRate + qty * rate) * 100) / 100;
}

/**
 * Calculates interest settlement sheet for a transaction and its list of payments.
 */
export function calculateFinalSettlement(
  billDateStr: string,
  totalBill: number,
  discountPct: number,
  brokerageApplied: boolean,
  graceDays: number,
  paymentsList: Array<{
    payment_id: number;
    payment_date: string;
    amount: number;
    method?: string;
    note?: string;
  }>,
  settlementDate?: Date
): SettlementResult {
  const start_date = new Date(billDateStr);
  const settle_date = settlementDate || new Date();
  
  // Calculate when interest begins accumulating
  const interest_start = new Date(start_date.getTime());
  interest_start.setDate(interest_start.getDate() + graceDays);
  
  // Clean and sort payments chronologically
  const sortedPmts = paymentsList
    .map(p => {
      const pdate = new Date(p.payment_date);
      // Cap future-dated payments at settlement date
      const finalPdate = pdate < settle_date ? pdate : settle_date;
      return {
        ...p,
        finalPdate,
      };
    })
    .sort((a, b) => a.finalPdate.getTime() - b.finalPdate.getTime());
    
  let running_principal = totalBill;
  let total_paid = 0.0;
  let total_interest = 0.0;
  const payment_details: PaymentDetails[] = [];
  
  for (const p of sortedPmts) {
    const pdate = p.finalPdate;
    const amount = Number(p.amount);
    
    const interest_days = getDaysBetween(interest_start, pdate);
    const factor = getInterestFactor(interest_start, pdate);
    let interest = 0.0;
    
    // Interest accrues only if no discount was applied
    if (discountPct === 0) {
      interest = Math.round(amount * (INTEREST_RATE_PCT / 100) * factor * 100) / 100;
    }
    
    payment_details.push({
      payment_id: p.payment_id,
      date: pdate,
      amount: amount,
      method: p.method || "Cash",
      note: p.note || "",
      days: interest_days,
      days_from_start: getDaysBetween(start_date, pdate),
      within_grace: pdate < interest_start,
      interest: interest,
      running_principal: running_principal,
    });
    
    running_principal -= amount;
    total_paid += amount;
    total_interest += interest;
  }
  
  const remaining_principal = totalBill - total_paid;
  const overpayment = Math.round(Math.max(-remaining_principal, 0) * 100) / 100;
  
  const remaining_days = getDaysBetween(start_date, settle_date);
  const remaining_int_days = getDaysBetween(interest_start, settle_date);
  
  const rem_factor = getInterestFactor(interest_start, settle_date);
  let remaining_interest = 0.0;
  
  if (discountPct === 0) {
    remaining_interest = Math.round(Math.max(remaining_principal, 0) * (INTEREST_RATE_PCT / 100) * rem_factor * 100) / 100;
  }
  
  total_interest = Math.round((total_interest + remaining_interest) * 100) / 100;
  
  const discount_amount = Math.round((totalBill * discountPct / 100) * 100) / 100;
  const brokerage_amount = brokerageApplied ? Math.round((totalBill * 0.01) * 100) / 100 : 0.0;
  
  // Calculate final settlement amount due
  const final_balance_due = Math.round(
    (remaining_principal - discount_amount - brokerage_amount + total_interest) * 100
  ) / 100;
  
  return {
    start_date,
    interest_start,
    grace_days: graceDays,
    total_bill: totalBill,
    rate: INTEREST_RATE_PCT,
    settlement_date: settle_date,
    payments: payment_details,
    total_paid: Math.round(total_paid * 100) / 100,
    total_interest,
    remaining_principal,
    overpayment,
    remaining_days,
    remaining_int_days,
    remaining_interest,
    discount_amount,
    brokerage_amount,
    final_balance_due,
  };
}
