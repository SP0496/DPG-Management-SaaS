// Keep monetary calculations in integer paise through the final display boundary.
export function paise(input: string) {
  const parts = /^(\d{1,10})(?:\.(\d{1,2}))?$/.exec(input.trim());
  return parts ? Number(parts[1]) * 100 + Number((parts[2] ?? '').padEnd(2, '0')) : NaN;
}

export function currency(amount: number) {
  return '₹' + Math.floor(amount / 100).toLocaleString('en-IN') + '.' + String(amount % 100).padStart(2, '0');
}

export function joiningQuote(date: string, rent: number, includeJoiningDay: boolean) {
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isSafeInteger(rent) || rent <= 0) return null;
  const day = new Date(date + 'T00:00:00Z');
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0,10) !== date) return null;
  const monthDays = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth()+1, 0)).getUTCDate();
  const days = monthDays - day.getUTCDate() + Number(includeJoiningDay);
  const amount = Math.floor((rent * days + Math.floor(monthDays/2)) / monthDays);
  return { days, monthDays, amount };
}
