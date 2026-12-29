export function formatINR(value: number | null | undefined): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return '₹0';
  return `₹${num.toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: Number.isInteger(num) ? 0 : 2 })}`;
}

export function formatDateShort(iso?: string | null): string {
  if (!iso) return '-';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return iso.slice(0, 10);
  }
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function currentBillingMonthIso(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}-01`;
}

export function formatBillingPeriod(period: {
  billingMonth?: string | null;
  billingPeriodStart?: string | null;
  billingPeriodEnd?: string | null;
}): string {
  if (period.billingPeriodStart && period.billingPeriodEnd) {
    return `${formatDateShort(period.billingPeriodStart)} - ${formatDateShort(period.billingPeriodEnd)}`;
  }
  return formatDateShort(period.billingMonth);
}

export function getResidentRentStatusLabel(params: {
  status?: string | null;
  dueDate?: string | null;
  overdueCount?: number;
}): 'UPCOMING' | 'DUE' | 'OVERDUE' | 'PAID' | 'CANCELLED' {
  if (params.status === 'PAID') return 'PAID';
  if (params.status === 'CANCELLED') return 'CANCELLED';
  if (params.status === 'OVERDUE' || (params.overdueCount ?? 0) > 0) return 'OVERDUE';
  const dueIso = params.dueDate ? params.dueDate.slice(0, 10) : '';
  const today = todayIsoDate();
  if (dueIso && dueIso < today) return 'OVERDUE';
  if (dueIso && dueIso > today) return 'UPCOMING';
  return 'DUE';
}

/**
 * Normalizes backend property amenities from either a comma-separated string
 * (ResidentAssignedRoomResponse.propertyAmenities) or a string array into
 * a deduplicated array of non-empty labels.
 */
export function normalizePropertyAmenities(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return Array.from(
      new Set(
        raw
          .filter((item): item is string => typeof item === 'string')
          .map((item) => item.trim())
          .filter((item) => item.length > 0)
      )
    );
  }
  if (typeof raw === 'string') {
    return Array.from(
      new Set(
        raw
          .split(',')
          .map((item) => item.trim())
          .filter((item) => item.length > 0)
      )
    );
  }
  return [];
}
