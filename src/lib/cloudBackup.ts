import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  writeBatch,
  Firestore,
} from 'firebase/firestore';
import { Room, Tenant, RentRecord, Expense, ShopDue } from '../types';
import { sanitizeForFirestore } from './firebase';
import { assignMissingReceiptNumbers } from './receiptNumber';

export interface CloudBackupPayload {
  rooms: Room[];
  tenants: Tenant[];
  rents: RentRecord[];
  expenses: Expense[];
  dokanDues: ShopDue[];
  shopNames: string[];
  ownerEmail: string;
}

export interface CloudBackupResult {
  totalRecords: number;
  batchCount: number;
  updatedAt: string;
  snapshotBytes: number;
  snapshotMode: 'full' | 'metadata_only';
}

export interface CloudRestoreResult {
  rooms: Room[];
  tenants: Tenant[];
  rents: RentRecord[];
  expenses: Expense[];
  dokanDues: ShopDue[];
  shopNames: string[];
  source: 'snapshot' | 'collections';
  updatedAt?: string;
}

export const COLLECTION_LIMITS = {
  rooms: 500,
  tenants: 500,
  shops: 500,
  rents: 2000,
  expenses: 2000,
  dokanBaki: 2000,
} as const;

const MAX_BATCH_OPS = 450; // Safe margin below Firestore's 500-write batch limit
const MAX_SNAPSHOT_BYTES = 900_000; // Safe margin below Firestore's 1 MiB document limit

export function getShopDocId(name: string): string {
  const clean = name.trim().toLowerCase();
  let hash = 5381;
  for (let i = 0; i < clean.length; i++) {
    hash = ((hash << 5) + hash) ^ clean.charCodeAt(i);
  }
  return `shop-${(hash >>> 0).toString(36)}`;
}

/**
 * Detects the bundled starter/sample dataset so it never overwrites a real cloud backup.
 */
export function isDummyDataset(rooms: Room[], tenants: Tenant[]): boolean {
  return (
    rooms.length === 2 &&
    rooms[0]?.rentAmount === 3745 &&
    tenants.length === 18 &&
    tenants[0]?.name === 'খালেদা বেগম'
  );
}

/**
 * Computes a deterministic content fingerprint so auto-sync skips no-op writes
 * when data has not actually changed (e.g. immediately after cloud hydration).
 */
export function computeBackupFingerprint(payload: CloudBackupPayload): string {
  const normalized = {
    ownerEmail: payload.ownerEmail || '',
    rooms: [...payload.rooms].sort((a, b) => (a.id || '').localeCompare(b.id || '')),
    tenants: [...payload.tenants].sort((a, b) => (a.id || '').localeCompare(b.id || '')),
    rents: [...payload.rents].sort((a, b) => (a.id || '').localeCompare(b.id || '')),
    expenses: [...payload.expenses].sort((a, b) => (a.id || '').localeCompare(b.id || '')),
    dokanDues: [...payload.dokanDues].sort((a, b) => (a.id || '').localeCompare(b.id || '')),
    shopNames: [...payload.shopNames].map((s) => s.trim()).filter(Boolean).sort(),
  };
  return JSON.stringify(normalized);
}

interface BatchWriteOp {
  collectionName: string;
  id: string;
  data: Record<string, unknown>;
  merge?: boolean;
}

/**
 * Commits an arbitrary number of Firestore writes atomically in chunks of <= 450 ops.
 */
export async function commitChunkedWrites(
  db: Firestore,
  ops: BatchWriteOp[]
): Promise<number> {
  if (ops.length === 0) return 0;

  let batchCount = 0;
  for (let i = 0; i < ops.length; i += MAX_BATCH_OPS) {
    const chunk = ops.slice(i, i + MAX_BATCH_OPS);
    const batch = writeBatch(db);
    for (const op of chunk) {
      const ref = doc(db, op.collectionName, op.id);
      if (op.merge) {
        batch.set(ref, op.data, { merge: true });
      } else {
        batch.set(ref, op.data);
      }
    }
    await batch.commit();
    batchCount += 1;
  }
  return batchCount;
}

/**
 * Writes the consolidated backup snapshot document to `cloud_backups/latest`,
 * guarding cleanly against Firestore's 1 MiB document size limit.
 */
export async function writeCloudBackupSnapshot(
  db: Firestore,
  payload: CloudBackupPayload
): Promise<{ updatedAt: string; snapshotBytes: number; snapshotMode: 'full' | 'metadata_only' }> {
  const updatedAt = new Date().toISOString();
  const { updatedRents } = assignMissingReceiptNumbers(payload.rents);

  const counts = {
    rooms: payload.rooms.length,
    tenants: payload.tenants.length,
    rents: updatedRents.length,
    expenses: payload.expenses.length,
    dokanDues: payload.dokanDues.length,
    shopNames: payload.shopNames.length,
  };

  const fullDoc = sanitizeForFirestore({
    version: '3.0',
    rooms: payload.rooms,
    tenants: payload.tenants,
    rents: updatedRents,
    expenses: payload.expenses,
    dokanDues: payload.dokanDues,
    shopNames: payload.shopNames,
    ownerEmail: payload.ownerEmail,
    counts,
    truncated: false,
    updatedAt,
  });

  const serialized = JSON.stringify(fullDoc);
  const snapshotBytes =
    typeof TextEncoder !== 'undefined'
      ? new TextEncoder().encode(serialized).length
      : serialized.length * 2;

  if (snapshotBytes <= MAX_SNAPSHOT_BYTES) {
    await setDoc(doc(db, 'cloud_backups', 'latest'), fullDoc);
    return { updatedAt, snapshotBytes, snapshotMode: 'full' };
  }

  // Fallback if dataset ever grows beyond 900 KB: keep snapshot metadata safe while collections hold all docs
  const metadataOnlyDoc = sanitizeForFirestore({
    version: '3.0',
    ownerEmail: payload.ownerEmail,
    counts,
    truncated: true,
    updatedAt,
  });
  await setDoc(doc(db, 'cloud_backups', 'latest'), metadataOnlyDoc);
  return { updatedAt, snapshotBytes, snapshotMode: 'metadata_only' };
}

/**
 * Commits all 6 collections (`rooms`, `tenants`, `rents`, `expenses`, `dokanBaki`, `shops`)
 * using chunked atomic writeBatches, ensuring every record is persisted in Firebase Console.
 */
export async function syncCollectionsToFirestore(
  db: Firestore,
  payload: CloudBackupPayload,
  existingShopDocs: { id: string; name: string }[] = []
): Promise<{ totalRecords: number; batchCount: number }> {
  const { updatedRents } = assignMissingReceiptNumbers(payload.rents);
  const ops: BatchWriteOp[] = [];
  const nowIso = new Date().toISOString();

  for (const r of payload.rooms) {
    if (r && r.id) {
      ops.push({ collectionName: 'rooms', id: r.id, data: sanitizeForFirestore(r) as unknown as Record<string, unknown>, merge: true });
    }
  }
  for (const t of payload.tenants) {
    if (t && t.id) {
      ops.push({ collectionName: 'tenants', id: t.id, data: sanitizeForFirestore(t) as unknown as Record<string, unknown>, merge: true });
    }
  }
  for (const rt of updatedRents) {
    if (rt && rt.id) {
      ops.push({ collectionName: 'rents', id: rt.id, data: sanitizeForFirestore(rt) as unknown as Record<string, unknown>, merge: true });
    }
  }
  for (const e of payload.expenses) {
    if (e && e.id) {
      ops.push({ collectionName: 'expenses', id: e.id, data: sanitizeForFirestore(e) as unknown as Record<string, unknown>, merge: true });
    }
  }
  for (const d of payload.dokanDues) {
    if (d && d.id) {
      ops.push({ collectionName: 'dokanBaki', id: d.id, data: sanitizeForFirestore(d) as unknown as Record<string, unknown>, merge: true });
    }
  }

  const seenShopIds = new Set<string>();
  for (const sName of payload.shopNames) {
    const clean = (sName || '').trim();
    if (!clean || clean === 'সাইফুল দোকান') continue;
    const existingDoc = existingShopDocs.find(
      (s) => s.name.trim().toLowerCase() === clean.toLowerCase()
    );
    const shopId = existingDoc?.id || getShopDocId(clean);
    if (seenShopIds.has(shopId)) continue;
    seenShopIds.add(shopId);
    ops.push({
      collectionName: 'shops',
      id: shopId,
      data: { id: shopId, name: clean, createdAt: nowIso },
      merge: true,
    });
  }

  const batchCount = await commitChunkedWrites(db, ops);
  return { totalRecords: ops.length, batchCount };
}

/**
 * Full optimized Firebase Console backup:
 * 1. Writes consolidated `cloud_backups/latest` snapshot with counts & size guard.
 * 2. Atomically batch-commits all 6 individual collections (`rooms`, `tenants`, `rents`, `expenses`, `dokanBaki`, `shops`).
 */
export async function runFullCloudBackup(
  db: Firestore,
  payload: CloudBackupPayload,
  existingShopDocs: { id: string; name: string }[] = []
): Promise<CloudBackupResult> {
  const [snapshotMeta, collectionMeta] = await Promise.all([
    writeCloudBackupSnapshot(db, payload),
    syncCollectionsToFirestore(db, payload, existingShopDocs),
  ]);

  return {
    totalRecords: collectionMeta.totalRecords,
    batchCount: collectionMeta.batchCount,
    updatedAt: snapshotMeta.updatedAt,
    snapshotBytes: snapshotMeta.snapshotBytes,
    snapshotMode: snapshotMeta.snapshotMode,
  };
}

/**
 * Restores data from Firebase Cloud:
 * - Prefers `cloud_backups/latest` snapshot when available and non-truncated.
 * - Falls back automatically to reading all 6 live Firestore collections if snapshot is absent or truncated.
 * - Re-syncs restored snapshot documents into individual collections via chunked writeBatch so live listeners stay consistent.
 */
export async function restoreFromFirebaseCloud(
  db: Firestore,
  ownerEmail: string,
  existingShopDocs: { id: string; name: string }[] = []
): Promise<CloudRestoreResult | null> {
  const backupSnap = await getDoc(doc(db, 'cloud_backups', 'latest'));

  if (backupSnap.exists()) {
    const data = backupSnap.data();
    const hasEmbeddedData =
      !data?.truncated &&
      (Array.isArray(data?.rooms) ||
        Array.isArray(data?.tenants) ||
        Array.isArray(data?.rents) ||
        Array.isArray(data?.expenses) ||
        Array.isArray(data?.dokanDues));

    if (hasEmbeddedData) {
      const rooms: Room[] = Array.isArray(data.rooms) ? data.rooms : [];
      const tenants: Tenant[] = Array.isArray(data.tenants) ? data.tenants : [];
      const rawRents: RentRecord[] = Array.isArray(data.rents) ? data.rents : [];
      const { updatedRents: rents } = assignMissingReceiptNumbers(rawRents);
      const expenses: Expense[] = Array.isArray(data.expenses) ? data.expenses : [];
      const dokanDues: ShopDue[] = Array.isArray(data.dokanDues) ? data.dokanDues : [];
      const shopNames: string[] = Array.isArray(data.shopNames)
        ? data.shopNames.filter((s: string) => (s || '').trim() !== 'সাইফুল দোকান')
        : [];

      // Ensure individual collections match the restored snapshot so live onSnapshot stays in sync
      await syncCollectionsToFirestore(
        db,
        { rooms, tenants, rents, expenses, dokanDues, shopNames, ownerEmail },
        existingShopDocs
      );

      return {
        rooms,
        tenants,
        rents,
        expenses,
        dokanDues,
        shopNames,
        source: 'snapshot',
        updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : undefined,
      };
    }
  }

  // Fallback: read directly from the 6 individual bounded Firestore collections
  const [roomsSnap, tenantsSnap, rentsSnap, expSnap, dokSnap, shopsSnap] = await Promise.all([
    getDocs(query(collection(db, 'rooms'), limit(COLLECTION_LIMITS.rooms))),
    getDocs(query(collection(db, 'tenants'), limit(COLLECTION_LIMITS.tenants))),
    getDocs(query(collection(db, 'rents'), limit(COLLECTION_LIMITS.rents))),
    getDocs(query(collection(db, 'expenses'), limit(COLLECTION_LIMITS.expenses))),
    getDocs(query(collection(db, 'dokanBaki'), limit(COLLECTION_LIMITS.dokanBaki))),
    getDocs(query(collection(db, 'shops'), limit(COLLECTION_LIMITS.shops))),
  ]);

  const rooms = roomsSnap.docs.map((d) => ({ id: d.id, ...d.data() } as Room));
  const tenants = tenantsSnap.docs.map((d) => ({ id: d.id, ...d.data() } as Tenant));
  const rawRents = rentsSnap.docs.map((d) => ({ id: d.id, ...d.data() } as RentRecord));
  const { updatedRents: rents } = assignMissingReceiptNumbers(rawRents);
  const expenses = expSnap.docs.map((d) => ({ id: d.id, ...d.data() } as Expense));
  const dokanDues = dokSnap.docs.map((d) => ({ id: d.id, ...d.data() } as ShopDue));
  const shopNames = Array.from(
    new Set(
      shopsSnap.docs
        .map((d) => String(d.data()?.name || '').trim())
        .filter((n) => Boolean(n) && n !== 'সাইফুল দোকান')
    )
  );

  const totalFound =
    rooms.length + tenants.length + rents.length + expenses.length + dokanDues.length + shopNames.length;
  if (totalFound === 0) {
    return null;
  }

  return {
    rooms,
    tenants,
    rents,
    expenses,
    dokanDues,
    shopNames,
    source: 'collections',
  };
}
