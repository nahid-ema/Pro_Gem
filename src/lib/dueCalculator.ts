import { Room, RentRecord } from '../types';

export interface TenantMonthSummary {
  isVacant: boolean;
  monthlyPackage: number;
  basePackage: number;
  previousDue: number;
  totalPayable: number;
  paidAmount: number;
  dueAmount: number;
  hasRecord: boolean;
  records: RentRecord[];
  latestRecord: RentRecord | null;
}

export function getRoomMonthlyPackage(room?: Room | null): number {
  if (!room) return 0;
  return (
    (Number(room.rentAmount) || 0) +
    (Number(room.gasBill) || 0) +
    (Number(room.waterBill) || 0) +
    (Number(room.wasteBill) || 0)
  );
}

export function toYearMonth(dateStr?: string): string | null {
  if (!dateStr) return null;
  const parts = String(dateStr).split('-');
  if (parts.length < 2) return null;
  const y = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  if (!Number.isFinite(y) || !Number.isFinite(m) || y < 2000 || y > 2100 || m < 1 || m > 12) {
    return null;
  }
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`;
}

export function getCurrentYearMonth(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function addMonths(ym: string, delta: number): string {
  const [yStr, mStr] = ym.split('-');
  const total = parseInt(yStr, 10) * 12 + (parseInt(mStr, 10) - 1) + delta;
  const y = Math.floor(total / 12);
  const m = (total % 12) + 1;
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`;
}

function matchesRoomTenant(record: RentRecord, roomKey: string, tenantKey: string): boolean {
  if (!record || !record.date) return false;
  const rRoom = (record.room || '').trim().toLowerCase();
  if (rRoom !== roomKey) return false;
  const rTenant = (record.tenant || '').trim().toLowerCase();
  // Avoid carrying dues over from a different former tenant in the same room
  if (tenantKey && rTenant && rTenant !== tenantKey) return false;
  return true;
}

/**
 * Computes previous due balance strictly before `targetYM` ('YYYY-MM').
 * - Sums actual (rent - paid) across all recorded months before `targetYM`.
 * - For months between the tenant's first record and `targetYM - 1` that have NO record:
 *   ONLY charges the room's monthly package if that month has already started/passed
 *   (`month <= currentCalendarYM`). Future months are NEVER counted as missed dues.
 */
export function computePreviousDueForMonth(
  rents: RentRecord[],
  room: Room | undefined | null,
  roomNo: string,
  tenantName: string,
  targetYM: string,
  now: Date = new Date()
): number {
  const roomKey = (roomNo || '').trim().toLowerCase();
  const tenantKey = (tenantName || '').trim().toLowerCase();
  if (!roomKey) return 0;

  const monthlyPackage = getRoomMonthlyPackage(room);
  const todayYM = getCurrentYearMonth(now);
  const prevTargetYM = addMonths(targetYM, -1);

  const recordsByMonth = new Map<string, RentRecord[]>();
  const vacantMonths = new Set<string>();
  let firstRecordYM: string | null = null;

  for (const r of rents || []) {
    if (!matchesRoomTenant(r, roomKey, tenantKey)) continue;
    const ym = toYearMonth(r.date);
    if (!ym || ym >= targetYM) continue;

    if (r.isVacant) {
      vacantMonths.add(ym);
      continue;
    }

    const list = recordsByMonth.get(ym) || [];
    list.push(r);
    recordsByMonth.set(ym, list);

    if (!firstRecordYM || ym < firstRecordYM) {
      firstRecordYM = ym;
    }
  }

  if (!firstRecordYM || firstRecordYM > prevTargetYM) {
    return 0;
  }

  // Sort records inside the tenant's earliest month to extract any explicit opening balance
  const firstMonthRecs = (recordsByMonth.get(firstRecordYM) || []).slice().sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return (a.createdAt || '').localeCompare(b.createdAt || '') || a.id.localeCompare(b.id);
  });
  let runningBalance = firstMonthRecs[0]?.previousDue ?? 0;

  let cursor = firstRecordYM;
  let steps = 0;
  while (cursor <= prevTargetYM && steps < 240) {
    const monthRecs = recordsByMonth.get(cursor);
    if (monthRecs && monthRecs.length > 0) {
      const recordedRent = monthRecs.reduce((sum, r) => sum + ((r.rent || 0) > 0 ? r.rent : 0), 0);
      const recordedPaid = monthRecs.reduce((sum, r) => sum + (r.paid || 0), 0);
      // If a stray record exists in a past/current month with rent=0 (e.g. only a due marker),
      // still count the full room monthly package so the real rent is never lost.
      const effectiveRent = recordedRent > 0 ? recordedRent : cursor <= todayYM ? monthlyPackage : 0;
      runningBalance += effectiveRent - recordedPaid;
    } else if (!vacantMonths.has(cursor) && cursor <= todayYM) {
      // Unrecorded month that has ALREADY started or passed -> add its monthly package
      runningBalance += monthlyPackage;
    }

    cursor = addMonths(cursor, 1);
    steps += 1;
  }

  return runningBalance;
}

/**
 * Unified single-source-of-truth monthly calculation for a tenant/room.
 * Guarantees that even if a target month has a stray `rent: 0, due: 100` record,
 * the UI still shows `full monthly package + previousDue - paid` cleanly.
 * Future months (> today) are never prematurely billed as missed prior dues.
 */
export function calculateTenantMonthSummary(params: {
  rents: RentRecord[];
  room: Room | undefined | null;
  roomNo: string;
  tenantName: string;
  targetYear: string;
  targetMonth: string;
  now?: Date;
}): TenantMonthSummary {
  const { rents, room, roomNo, tenantName, targetYear, targetMonth, now = new Date() } = params;
  const roomKey = (roomNo || '').trim().toLowerCase();
  const tenantKey = (tenantName || '').trim().toLowerCase();
  const monthlyPackage = getRoomMonthlyPackage(room);

  const safeYear = targetYear !== 'all' ? targetYear.padStart(4, '0') : String(now.getFullYear());
  const safeMonth =
    targetMonth !== 'all'
      ? targetMonth.padStart(2, '0')
      : String(now.getMonth() + 1).padStart(2, '0');
  const targetYM = `${safeYear}-${safeMonth}`;

  const monthRecords = (rents || []).filter((r) => {
    if (!matchesRoomTenant(r, roomKey, tenantKey)) return false;
    return toYearMonth(r.date) === targetYM;
  });

  const nonVacantRecords = monthRecords.filter((r) => !r.isVacant);
  const hasVacantRecord = monthRecords.some((r) => Boolean(r.isVacant));
  const latestRecord =
    nonVacantRecords.length > 0
      ? nonVacantRecords[nonVacantRecords.length - 1]
      : monthRecords.length > 0
      ? monthRecords[monthRecords.length - 1]
      : null;

  if (hasVacantRecord && nonVacantRecords.length === 0) {
    return {
      isVacant: true,
      monthlyPackage,
      basePackage: 0,
      previousDue: 0,
      totalPayable: 0,
      paidAmount: 0,
      dueAmount: 0,
      hasRecord: true,
      records: monthRecords,
      latestRecord,
    };
  }

  // Compute previous due dynamically up to the month before targetYM
  const computedPrevDue = computePreviousDueForMonth(rents, room, roomNo, tenantName, targetYM, now);

  // Check if there are any prior non-vacant records strictly before targetYM
  const hasPriorRecord = (rents || []).some((r) => {
    if (r.isVacant || !matchesRoomTenant(r, roomKey, tenantKey)) return false;
    const ym = toYearMonth(r.date);
    return ym !== null && ym < targetYM;
  });

  // Preserve manual opening balance if this target month is the tenant's very first record
  const sortedNonVacant = nonVacantRecords.slice().sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return (a.createdAt || '').localeCompare(b.createdAt || '') || a.id.localeCompare(b.id);
  });
  const previousDue =
    !hasPriorRecord && sortedNonVacant[0]?.previousDue !== undefined
      ? sortedNonVacant[0].previousDue
      : computedPrevDue;

  const recordedRent = nonVacantRecords.reduce((sum, r) => sum + ((r.rent || 0) > 0 ? r.rent : 0), 0);
  const paidAmount = nonVacantRecords.reduce((sum, r) => sum + (r.paid || 0), 0);
  const basePackage = recordedRent > 0 ? recordedRent : monthlyPackage;
  const totalPayable = Math.max(0, basePackage + previousDue);
  const dueAmount = totalPayable - paidAmount;

  return {
    isVacant: false,
    monthlyPackage,
    basePackage,
    previousDue,
    totalPayable,
    paidAmount,
    dueAmount,
    hasRecord: nonVacantRecords.length > 0,
    records: monthRecords,
    latestRecord,
  };
}
