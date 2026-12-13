import { RentRecord } from '../types';

/**
 * Strips leading '#' and trims whitespace so stored receipt numbers are canonical (e.g. "NK-2026-0001").
 */
export function normalizeReceiptNo(value?: string | null): string {
  return String(value || '')
    .trim()
    .replace(/^#+/, '')
    .toUpperCase();
}

/**
 * Formats a canonical receipt number for display with a leading '#' (e.g. "#NK-2026-0001").
 */
export function formatReceiptNo(value?: string | null): string {
  const clean = normalizeReceiptNo(value);
  return clean ? `#${clean}` : '';
}

function extractYear(dateStr?: string): string {
  const match = String(dateStr || '').trim().match(/^(\d{4})/);
  if (match && match[1]) {
    return match[1];
  }
  return String(new Date().getFullYear());
}

/**
 * Generates the next unique sequential receipt number for the record's year (e.g. "NK-2026-0001").
 * Guarantees uniqueness across all existing rent records and any in-flight batch numbers.
 */
export function generateNextReceiptNo(
  existingRents: RentRecord[],
  recordDate?: string,
  extraUsed?: Set<string>
): string {
  const year = extractYear(recordDate);
  const yearPattern = new RegExp(`^NK-${year}-(\\d+)$`, 'i');

  const usedSet = new Set<string>();
  let maxSeq = 0;

  const inspectCode = (raw?: string | null) => {
    const clean = normalizeReceiptNo(raw);
    if (!clean) return;
    usedSet.add(clean);
    const m = clean.match(yearPattern);
    if (m && m[1]) {
      const seq = parseInt(m[1], 10);
      if (!Number.isNaN(seq) && seq > maxSeq) {
        maxSeq = seq;
      }
    }
  };

  (existingRents || []).forEach((r) => inspectCode(r?.receiptNo));
  if (extraUsed) {
    extraUsed.forEach((code) => inspectCode(code));
  }

  let nextSeq = maxSeq + 1;
  let candidate = `NK-${year}-${String(nextSeq).padStart(4, '0')}`;
  while (usedSet.has(candidate)) {
    nextSeq += 1;
    candidate = `NK-${year}-${String(nextSeq).padStart(4, '0')}`;
  }

  if (extraUsed) {
    extraUsed.add(candidate);
  }

  return candidate;
}

/**
 * Ensures every rent record in the list has its own unique, deterministic sequential receiptNo.
 * - Existing records with valid unique receiptNo are untouched.
 * - Missing or duplicate receiptNos are assigned chronologically by date, createdAt, room, and id.
 * - Returns both the full updated list and the subset of changed records for minimal Firestore writes.
 */
export function assignMissingReceiptNumbers(rents: RentRecord[]): {
  updatedRents: RentRecord[];
  changedRecords: RentRecord[];
} {
  if (!Array.isArray(rents) || rents.length === 0) {
    return { updatedRents: rents || [], changedRecords: [] };
  }

  // Track already-claimed valid receipt numbers (keeping the earliest record if duplicates ever existed)
  const sortedIndices = rents
    .map((r, idx) => ({ r, idx }))
    .sort((a, b) => {
      const dateCmp = (a.r.date || '').localeCompare(b.r.date || '');
      if (dateCmp !== 0) return dateCmp;
      const createdCmp = (a.r.createdAt || '').localeCompare(b.r.createdAt || '');
      if (createdCmp !== 0) return createdCmp;
      const roomCmp = (a.r.room || '').localeCompare(b.r.room || '', undefined, { numeric: true });
      if (roomCmp !== 0) return roomCmp;
      return (a.r.id || '').localeCompare(b.r.id || '');
    });

  const claimed = new Set<string>();
  const needsAssignment: number[] = [];

  // First pass: register all unique existing receipt numbers
  for (const { r, idx } of sortedIndices) {
    const clean = normalizeReceiptNo(r.receiptNo);
    if (clean && !claimed.has(clean)) {
      claimed.add(clean);
    } else {
      needsAssignment.push(idx);
    }
  }

  if (needsAssignment.length === 0) {
    return { updatedRents: rents, changedRecords: [] };
  }

  const updatedRents = [...rents];
  const changedRecords: RentRecord[] = [];

  for (const idx of needsAssignment) {
    const rec = updatedRents[idx];
    const nextCode = generateNextReceiptNo(updatedRents, rec.date, claimed);
    const updatedRec: RentRecord = {
      ...rec,
      receiptNo: nextCode,
    };
    updatedRents[idx] = updatedRec;
    changedRecords.push(updatedRec);
  }

  return { updatedRents, changedRecords };
}

/**
 * Deterministic unique fallback code if a record is rendered before its receiptNo is persisted.
 */
function deterministicUniqueFallback(record: RentRecord): string {
  const year = extractYear(record.date);
  const seed = `${record.id}|${record.date}|${record.room}|${record.tenant}`;
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const suffix = String((hash % 9000) + 1000);
  return `NK-${year}-${suffix}`;
}

/**
 * Returns the canonical receipt number (without '#') for a record, checking synced rents state first.
 */
export function getCanonicalReceiptNo(record: RentRecord, allRents?: RentRecord[]): string {
  const direct = normalizeReceiptNo(record?.receiptNo);
  if (direct) return direct;

  if (allRents && allRents.length > 0) {
    const synced = allRents.find((r) => r.id === record.id);
    const syncedNo = normalizeReceiptNo(synced?.receiptNo);
    if (syncedNo) return syncedNo;
  }

  return deterministicUniqueFallback(record);
}

/**
 * Returns the formatted receipt number with leading '#' (e.g. "#NK-2026-0001").
 */
export function getDisplayReceiptNo(record: RentRecord, allRents?: RentRecord[]): string {
  return formatReceiptNo(getCanonicalReceiptNo(record, allRents));
}
