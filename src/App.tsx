import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  Language, 
  Theme, 
  TabType, 
  Room, 
  Tenant, 
  RentRecord, 
  Expense, 
  ShopDue, 
  UnpaidTenantItem 
} from './types';
import { 
  safeGetItem, 
  safeSetItem, 
  STORAGE_KEYS, 
  loadInitialData, 
  exportBackupJSON, 
  validateAndMergeBackup 
} from './lib/storage';
import { auth, db, isFirebaseInitialized, handleFirestoreError, OperationType, sanitizeForFirestore } from './lib/firebase';
import { onAuthStateChanged, User, signOut } from 'firebase/auth';
import { collection, onSnapshot, deleteDoc, doc, setDoc, query, limit } from 'firebase/firestore';
import {
  COLLECTION_LIMITS,
  commitChunkedWrites,
  computeBackupFingerprint,
  getShopDocId,
  isDummyDataset,
  restoreFromFirebaseCloud,
  runFullCloudBackup,
  writeCloudBackupSnapshot,
} from './lib/cloudBackup';

import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { MobileNav } from './components/MobileNav';
import { BriefDashboard } from './components/BriefDashboard';
import { RoomsSection } from './components/RoomsSection';
import { TenantsSection } from './components/TenantsSection';
import { RentSection } from './components/RentSection';
import { UnpaidSection } from './components/UnpaidSection';
import { ExpenseSection } from './components/ExpenseSection';
import { ShopDuesSection } from './components/ShopDuesSection';
import { AnalyticsCharts } from './components/AnalyticsCharts';
import { ReceiptModal } from './components/ReceiptModal';
import { AuthModal } from './components/AuthModal';
import { LockScreen } from './components/LockScreen';
import { Toast, ToastMessage } from './components/Toast';
import { Logo } from './components/Logo';
import { RoomMatrixGrid } from './components/RoomMatrixGrid';
import { BatchRentChecklistModal } from './components/BatchRentChecklistModal';
import { MonthlyReportModal } from './components/MonthlyReportModal';
import { TenantLedgerModal } from './components/TenantLedgerModal';
import { QuickActionBar } from './components/QuickActionBar';
import { ConfirmModal, ConfirmDialogOptions } from './components/ConfirmModal';
import { getTranslation } from './data/translations';
import { triggerPrint } from './lib/printHelper';
import { assignMissingReceiptNumbers, generateNextReceiptNo, normalizeReceiptNo } from './lib/receiptNumber';

export default function App() {
  // Application Settings State
  const [language, setLanguage] = useState<Language>(() => safeGetItem<Language>(STORAGE_KEYS.LANG, 'bn'));
  const [theme, setTheme] = useState<Theme>(() => safeGetItem<Theme>(STORAGE_KEYS.THEME, 'light'));
  const [activeTab, setActiveTab] = useState<TabType>('brief');
  const [ownerEmail, setOwnerEmail] = useState<string>(() => 
    safeGetItem<string>(STORAGE_KEYS.OWNER_EMAIL, 'nahidferdousemonema@gmail.com')
  );
  const [masterPin, setMasterPin] = useState<string>(() => 
    safeGetItem<string>('nk_master_pin', '1234')
  );
  const [isLocalUnlocked, setIsLocalUnlocked] = useState<boolean>(() => 
    safeGetItem<boolean>('nk_local_unlocked', false)
  );
  const [lastCloudBackupTime, setLastCloudBackupTime] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [isCloudHydrated, setIsCloudHydrated] = useState<boolean>(false);
  const hydratedCollectionsRef = useRef<Set<string>>(new Set());
  const lastSyncedFingerprintRef = useRef<string | null>(null);

  // Filters State
  const today = new Date();
  const [selectedYear, setSelectedYear] = useState<string>(String(today.getFullYear()));
  const [selectedMonth, setSelectedMonth] = useState<string>(String(today.getMonth() + 1).padStart(2, '0'));
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Core Data State
  const [rooms, setRooms] = useState<Room[]>([]);
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [rents, setRents] = useState<RentRecord[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [dokanDues, setDokanDues] = useState<ShopDue[]>([]);
  const [shopNames, setShopNames] = useState<string[]>([]);
  const [shopDocs, setShopDocs] = useState<{ id: string; name: string }[]>([]);

  // Auth & Modal States
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isBatchChecklistOpen, setIsBatchChecklistOpen] = useState(false);
  const [isMonthlyReportOpen, setIsMonthlyReportOpen] = useState(false);
  const [receiptRecord, setReceiptRecord] = useState<RentRecord | null>(null);
  const [ledgerTarget, setLedgerTarget] = useState<{ tenant: Tenant; room?: Room } | null>(null);
  const [quickPayTenantId, setQuickPayTenantId] = useState<string | null>(null);
  const [quickPayDueAmount, setQuickPayDueAmount] = useState<number | null>(null);
  const [quickPayRentRecordId, setQuickPayRentRecordId] = useState<string | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogOptions | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'success') => {
    setToast({ id: String(Date.now()), message, type });
  };

  const requestConfirm = (options: ConfirmDialogOptions) => {
    setConfirmDialog(options);
  };

  const handleSetOwnerEmail = (email: string) => {
    setOwnerEmail(email);
    safeSetItem(STORAGE_KEYS.OWNER_EMAIL, email);
  };

  // Initialize theme class on <body>
  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
      document.body.classList.add('dark-theme');
    } else {
      document.documentElement.classList.remove('dark');
      document.body.classList.remove('dark-theme');
    }
    safeSetItem(STORAGE_KEYS.THEME, theme);

    // Ensure clean light-mode print rendering during PDF export/printing
    const handleBeforePrint = () => {
      document.documentElement.classList.remove('dark');
      document.body.classList.remove('dark-theme');
    };
    const handleAfterPrint = () => {
      if (theme === 'dark') {
        document.documentElement.classList.add('dark');
        document.body.classList.add('dark-theme');
      }
    };

    window.addEventListener('beforeprint', handleBeforePrint);
    window.addEventListener('afterprint', handleAfterPrint);
    return () => {
      window.removeEventListener('beforeprint', handleBeforePrint);
      window.removeEventListener('afterprint', handleAfterPrint);
    };
  }, [theme]);

  // Save language preference
  useEffect(() => {
    safeSetItem(STORAGE_KEYS.LANG, language);
  }, [language]);

  // Load local data on boot
  useEffect(() => {
    const { rooms: r, tenants: t, rents: rt, expenses: e, dokan: d, shopNames: sn } = loadInitialData();
    setRooms(r);
    setTenants(t);
    setRents(rt);
    setExpenses(e);
    setDokanDues(d);
    if (Array.isArray(sn)) setShopNames(sn);
  }, []);

  // Save local data changes
  useEffect(() => { safeSetItem(STORAGE_KEYS.ROOMS, rooms); }, [rooms]);
  useEffect(() => { safeSetItem(STORAGE_KEYS.TENANTS, tenants); }, [tenants]);
  useEffect(() => { safeSetItem(STORAGE_KEYS.RENTS, rents); }, [rents]);
  useEffect(() => { safeSetItem(STORAGE_KEYS.EXPENSES, expenses); }, [expenses]);
  useEffect(() => { safeSetItem(STORAGE_KEYS.DOKAN, dokanDues); }, [dokanDues]);
  useEffect(() => { safeSetItem(STORAGE_KEYS.SHOPS, shopNames); }, [shopNames]);

  // Handle auto-print if opened via iframe workaround
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('print') === 'true') {
      const receiptId = params.get('receiptId');
      if (receiptId) {
        // Need to wait until data is fully loaded and then find the receipt.
        // We will do that in another useEffect that depends on rents array.
      } else {
        setTimeout(() => {
          window.print();
        }, 1500);
      }
    }
  }, []);

  // Handle auto-print for receipt specifically once data is loaded
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('print') === 'true' && params.get('receiptId') && rents.length > 0) {
      const receiptId = params.get('receiptId');
      const record = rents.find(r => r.id === receiptId);
      if (record) {
        setReceiptRecord(record);
        setTimeout(() => {
          window.print();
        }, 1500);
      }
    }
  }, [rents]);

  // Auth Listener
  useEffect(() => {
    if (auth) {
      const unsubscribe = onAuthStateChanged(auth, (user) => {
        setCurrentUser(user);
      });
      return () => unsubscribe();
    }
  }, []);

  // Check if owner is authenticated or locally unlocked
  const isOwnerAuthenticated =
    Boolean(currentUser && currentUser.email && currentUser.email.toLowerCase() === ownerEmail.toLowerCase()) ||
    isLocalUnlocked;

  // Automatic Real-Time Cloud Backup (Hydration-Gated, Fingerprint-Deduplicated, Debounced)
  useEffect(() => {
    if (!db || !isFirebaseInitialized || !isOwnerAuthenticated || !isCloudHydrated) return;
    if (isDummyDataset(rooms, tenants)) return;

    const payload = {
      rooms,
      tenants,
      rents,
      expenses,
      dokanDues,
      shopNames,
      ownerEmail,
    };

    const fingerprint = computeBackupFingerprint(payload);
    // Skip no-op write on initial hydration or when content is unchanged
    if (lastSyncedFingerprintRef.current === null) {
      lastSyncedFingerprintRef.current = fingerprint;
      return;
    }
    if (fingerprint === lastSyncedFingerprintRef.current) {
      return;
    }

    const syncTimer = setTimeout(async () => {
      setIsSyncing(true);
      try {
        await writeCloudBackupSnapshot(db, payload);
        lastSyncedFingerprintRef.current = fingerprint;

        const timeStr = new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        });
        setLastCloudBackupTime(timeStr);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'cloud_backups/latest');
      } finally {
        setIsSyncing(false);
      }
    }, 2500);

    return () => clearTimeout(syncTimer);
  }, [rooms, tenants, rents, expenses, dokanDues, shopNames, ownerEmail, isOwnerAuthenticated, isCloudHydrated]);

  // Firebase Console Full Cloud Backup (Atomic Chunked writeBatch + Consolidated Snapshot)
  const handleFirebaseCloudBackup = async () => {
    if (!db || !isFirebaseInitialized) {
      showToast(language === 'bn' ? 'ফায়ারবেস ক্লাউড কানেক্টেড নয়!' : 'Firebase Cloud is not initialized!', 'error');
      return;
    }
    setIsSyncing(true);
    try {
      const payload = {
        rooms,
        tenants,
        rents,
        expenses,
        dokanDues,
        shopNames,
        ownerEmail,
      };

      const result = await runFullCloudBackup(db, payload, shopDocs);
      lastSyncedFingerprintRef.current = computeBackupFingerprint(payload);

      const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setLastCloudBackupTime(timeStr);
      showToast(
        language === 'bn'
          ? `✓ ফায়ারবেস ক্লাউডে ${result.totalRecords}টি রেকর্ড সফলভাবে ব্যাকআপ হয়েছে!`
          : `✓ ${result.totalRecords} records backed up to Firebase Cloud!`
      );
    } catch (err: any) {
      handleFirestoreError(err, OperationType.WRITE, 'cloud_backups/latest');
      showToast(err?.message || 'Firebase cloud backup failed.', 'error');
    } finally {
      setIsSyncing(false);
    }
  };

  // Firebase Console Cloud Restore (Snapshot with Live-Collection Fallback + Atomic Collection Sync)
  const handleFirebaseCloudRestore = async () => {
    if (!db || !isFirebaseInitialized) {
      showToast(language === 'bn' ? 'ফায়ারবেস ক্লাউড কানেক্টেড নয়!' : 'Firebase Cloud is not initialized!', 'error');
      return;
    }
    setIsSyncing(true);
    try {
      const restored = await restoreFromFirebaseCloud(db, ownerEmail, shopDocs);
      if (restored) {
        setRooms(restored.rooms);
        setTenants(restored.tenants);
        setRents(restored.rents);
        setExpenses(restored.expenses);
        setDokanDues(restored.dokanDues);
        setShopNames(restored.shopNames);

        lastSyncedFingerprintRef.current = computeBackupFingerprint({
          rooms: restored.rooms,
          tenants: restored.tenants,
          rents: restored.rents,
          expenses: restored.expenses,
          dokanDues: restored.dokanDues,
          shopNames: restored.shopNames,
          ownerEmail,
        });

        const totalRestored =
          restored.rooms.length +
          restored.tenants.length +
          restored.rents.length +
          restored.expenses.length +
          restored.dokanDues.length;

        showToast(
          language === 'bn'
            ? `✓ ফায়ারবেস ক্লাউড থেকে ${totalRestored}টি রেকর্ড সফলভাবে রিস্টোর হয়েছে!`
            : `✓ Restored ${totalRestored} records from Firebase Cloud!`
        );
      } else {
        showToast(
          language === 'bn'
            ? 'ফায়ারবেস ক্লাউডে কোনো পূর্ববর্তী ব্যাকআপ ফাইল পাওয়া যায়নি!'
            : 'No backup found in Firebase Console Cloud.',
          'info'
        );
      }
    } catch (err: any) {
      handleFirestoreError(err, OperationType.GET, 'cloud_backups/latest');
      showToast(err?.message || 'Firebase cloud restore failed.', 'error');
    } finally {
      setIsSyncing(false);
    }
  };

  // Auto-restore on boot only if bundled sample/dummy dataset is detected
  const autoRestoreAttemptedRef = useRef<boolean>(false);
  useEffect(() => {
    if (db && isFirebaseInitialized && isOwnerAuthenticated && !autoRestoreAttemptedRef.current) {
      if (isDummyDataset(rooms, tenants)) {
        autoRestoreAttemptedRef.current = true;
        handleFirebaseCloudRestore();
      }
    }
  }, [db, isFirebaseInitialized, isOwnerAuthenticated]);

  const handleLockApp = async () => {
    setIsLocalUnlocked(false);
    safeSetItem('nk_local_unlocked', false);
    if (auth) {
      try { await signOut(auth); } catch (e) {}
    }
    showToast(
      language === 'bn' ? 'ওয়েবসাইটটি সফলভাবে লক করা হয়েছে।' : 'Website access locked.',
      'info'
    );
  };

  const handleUnlockOwner = (email?: string) => {
    if (email && email.trim()) {
      handleSetOwnerEmail(email.trim());
    }
    setIsLocalUnlocked(true);
    safeSetItem('nk_local_unlocked', true);
    showToast(
      language === 'bn' ? '✓ সফলভাবে মালিক হিসেবে সাইন-ইন করা হয়েছে!' : '✓ Owner logged in successfully!',
      'success'
    );
  };

  const handleVerifyPin = (enteredPin: string): boolean => {
    if (enteredPin.trim() === masterPin.trim()) {
      setIsLocalUnlocked(true);
      safeSetItem('nk_local_unlocked', true);
      showToast(
        language === 'bn' ? 'সিকিউরিটি পিন সঠিক! ওয়েবসাইট আনলক করা হয়েছে।' : 'Security PIN correct! Website unlocked.',
        'success'
      );
      return true;
    }
    return false;
  };

  const handleChangePin = (oldPin: string, newPin: string): boolean => {
    if (oldPin.trim() === masterPin.trim() && newPin.trim().length >= 3) {
      setMasterPin(newPin.trim());
      safeSetItem('nk_master_pin', newPin.trim());
      showToast(
        language === 'bn' ? 'নতুন পিন পাসকোড সেভ করা হয়েছে।' : 'New security PIN saved.',
        'success'
      );
      return true;
    }
    return false;
  };

  // Bounded Firestore Live Sync (gated on owner unlock/auth to conserve quota)
  useEffect(() => {
    if (!db || !isFirebaseInitialized || !isOwnerAuthenticated) return;

    hydratedCollectionsRef.current.clear();
    setIsCloudHydrated(false);

    const markHydrated = (name: string) => {
      hydratedCollectionsRef.current.add(name);
      if (hydratedCollectionsRef.current.size >= 6) {
        setIsCloudHydrated(true);
      }
    };

    const unsubRooms = onSnapshot(
      query(collection(db, 'rooms'), limit(COLLECTION_LIMITS.rooms)),
      (snap) => {
        const items: Room[] = [];
        snap.forEach((docSnap) => items.push({ id: docSnap.id, ...docSnap.data() } as Room));
        items.sort((a, b) => (a.roomNo || '').localeCompare(b.roomNo || '', undefined, { numeric: true }));
        setRooms(items);
        markHydrated('rooms');
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'rooms');
        markHydrated('rooms');
      }
    );

    const unsubTenants = onSnapshot(
      query(collection(db, 'tenants'), limit(COLLECTION_LIMITS.tenants)),
      (snap) => {
        const items: Tenant[] = [];
        snap.forEach((docSnap) => items.push({ id: docSnap.id, ...docSnap.data() } as Tenant));
        items.sort((a, b) => (a.room || '').localeCompare(b.room || '', undefined, { numeric: true }));
        setTenants(items);
        markHydrated('tenants');
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'tenants');
        markHydrated('tenants');
      }
    );

    const unsubRents = onSnapshot(
      query(collection(db, 'rents'), limit(COLLECTION_LIMITS.rents)),
      (snap) => {
        const items: RentRecord[] = [];
        snap.forEach((docSnap) => items.push({ id: docSnap.id, ...docSnap.data() } as RentRecord));
        items.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
        setRents(items);
        markHydrated('rents');
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'rents');
        markHydrated('rents');
      }
    );

    const unsubExp = onSnapshot(
      query(collection(db, 'expenses'), limit(COLLECTION_LIMITS.expenses)),
      (snap) => {
        const items: Expense[] = [];
        snap.forEach((docSnap) => items.push({ id: docSnap.id, ...docSnap.data() } as Expense));
        items.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
        setExpenses(items);
        markHydrated('expenses');
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'expenses');
        markHydrated('expenses');
      }
    );

    const unsubDok = onSnapshot(
      query(collection(db, 'dokanBaki'), limit(COLLECTION_LIMITS.dokanBaki)),
      (snap) => {
        const items: ShopDue[] = [];
        snap.forEach((docSnap) => items.push({ id: docSnap.id, ...docSnap.data() } as ShopDue));
        items.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
        setDokanDues(items);
        markHydrated('dokanBaki');
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'dokanBaki');
        markHydrated('dokanBaki');
      }
    );

    const unsubShops = onSnapshot(
      query(collection(db, 'shops'), limit(COLLECTION_LIMITS.shops)),
      (snap) => {
        const docs: { id: string; name: string }[] = [];
        snap.forEach((docSnap) => {
          const data = docSnap.data();
          if (data && typeof data.name === 'string' && data.name.trim()) {
            const cleanName = data.name.trim();
            if (cleanName === 'সাইফুল দোকান') return;
            docs.push({ id: docSnap.id, name: cleanName });
          }
        });

        setShopDocs(docs);
        if (docs.length > 0) {
          const remoteNames = docs.map((d) => d.name);
          setShopNames((prev) =>
            Array.from(
              new Set([
                ...remoteNames,
                ...prev.filter((s) => s.trim() && s.trim() !== 'সাইফুল দোকান'),
              ])
            )
          );
        }
        markHydrated('shops');
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'shops');
        markHydrated('shops');
      }
    );

    return () => {
      unsubRooms();
      unsubTenants();
      unsubRents();
      unsubExp();
      unsubDok();
      unsubShops();
    };
  }, [isOwnerAuthenticated]);

  // Dynamically calculate available years from records
  const availableYears = useMemo(() => {
    const years = new Set<string>();
    const thisYear = new Date().getFullYear();
    years.add(String(thisYear - 1));
    years.add(String(thisYear));
    years.add(String(thisYear + 1));

    [...(rents || []), ...(expenses || []), ...(dokanDues || [])].forEach((item) => {
      if (item && item.date) {
        const match = item.date.match(/^(\d{4})-/);
        if (match) years.add(match[1]);
      }
    });

    return Array.from(years).sort((a, b) => Number(b) - Number(a));
  }, [rents, expenses, dokanDues]);

  // Calculate Unpaid Tenants for Selected Period
  const unpaidTenantItems = useMemo<UnpaidTenantItem[]>(() => {
    const isAllY = selectedYear === 'all';
    const isAllM = selectedMonth === 'all';

    const roomDueMap = new Map<string, number>();
    const roomHasRecordMap = new Map<string, boolean>();
    const roomRecordIdMap = new Map<string, string>();

    (rents || [])
      .filter((r) => {
        if (!r || !r.date) return false;
        const [y, m] = r.date.split('-');
        const matchY = isAllY || y === selectedYear;
        const matchM = isAllM || m === selectedMonth;
        return matchY && matchM;
      })
      .forEach((r) => {
        const key = (r.room || '').trim().toLowerCase();
        roomHasRecordMap.set(key, true);
        roomRecordIdMap.set(key, r.id);
        const prev = roomDueMap.get(key) || 0;
        roomDueMap.set(key, prev + (r.due || 0));
      });

    const items: UnpaidTenantItem[] = [];

    (tenants || []).forEach((tn) => {
      if (!tn) return;
      const roomNoTrim = (tn.room || '').trim();
      const roomKey = roomNoTrim.toLowerCase();
      const hasRecord = roomHasRecordMap.get(roomKey) || false;
      const rentRecordId = roomRecordIdMap.get(roomKey);
      const due = roomDueMap.get(roomKey) || 0;
      const matchedRoom = (rooms || []).find((r) => r && (r.roomNo || '').trim().toLowerCase() === roomKey);

      if (hasRecord) {
        if (due > 0) {
          items.push({
            tenant: tn,
            room: matchedRoom,
            estimatedDue: due,
            hasRecord: true,
            rentRecordId,
          });
        }
      } else {
        // If tenant has no payment record in the selected month
        if (!isAllM) {
          let estDue = 0;
          if (matchedRoom) {
            estDue = (matchedRoom.rentAmount || 0) + (matchedRoom.gasBill || 0) + (matchedRoom.waterBill || 0) + (matchedRoom.wasteBill || 0);
          }
          
          const targetDateStr = `${selectedYear === 'all' ? new Date().getFullYear().toString() : selectedYear}-${selectedMonth.padStart(2, '0')}-01`;
          let priorRentSum = 0;
          let priorPaidSum = 0;
          const rRoom = roomNoTrim.toLowerCase();
          const rTenant = (tn.name || '').trim().toLowerCase();
          
          (rents || []).forEach((r) => {
             if (r.date && r.date < targetDateStr) {
                if ((r.room || '').trim().toLowerCase() === rRoom && (r.tenant || '').trim().toLowerCase() === rTenant) {
                   priorRentSum += (r.rent || 0);
                   priorPaidSum += (r.paid || 0);
                }
             }
          });
          const prevDues = priorRentSum - priorPaidSum;
          estDue += prevDues;

          if (estDue > 0) {
            items.push({
              tenant: tn,
              room: matchedRoom,
              estimatedDue: estDue,
              hasRecord: false,
            });
          }
        }
      }
    });

    return items;
  }, [rents, tenants, rooms, selectedYear, selectedMonth]);

  // Executive Dashboard Totals
  const filteredRentsForTotals = useMemo(() => {
    return (rents || []).filter((rt) => {
      if (!rt || !rt.date) return false;
      const [y, m] = rt.date.split('-');
      const matchY = selectedYear === 'all' || y === selectedYear;
      const matchM = selectedMonth === 'all' || m === selectedMonth;
      return matchY && matchM;
    });
  }, [rents, selectedYear, selectedMonth]);

  const filteredExpensesForTotals = useMemo(() => {
    return (expenses || []).filter((ex) => {
      if (!ex || !ex.date) return false;
      const [y, m] = ex.date.split('-');
      const matchY = selectedYear === 'all' || y === selectedYear;
      const matchM = selectedMonth === 'all' || m === selectedMonth;
      return matchY && matchM;
    });
  }, [expenses, selectedYear, selectedMonth]);

  const filteredDokanForTotals = useMemo(() => {
    return (dokanDues || []).filter((dk) => {
      if (!dk || !dk.date) return false;
      const [y, m] = dk.date.split('-');
      const matchY = selectedYear === 'all' || y === selectedYear;
      const matchM = selectedMonth === 'all' || m === selectedMonth;
      return matchY && matchM;
    });
  }, [dokanDues, selectedYear, selectedMonth]);

  const totalCollectedIncome = filteredRentsForTotals.reduce((acc, r) => acc + (r.paid || 0), 0);
  
  const totalOutstandingDue = useMemo(() => {
    return unpaidTenantItems.reduce((acc, item) => acc + (item.estimatedDue || 0), 0);
  }, [unpaidTenantItems]);

  const totalExpectedRent = totalCollectedIncome + totalOutstandingDue;

  const totalExpensesSum = filteredExpensesForTotals.reduce((acc, ex) => acc + (ex.amount || 0), 0);
  const totalShopDuesSum = filteredDokanForTotals.reduce((acc, dk) => acc + (dk.amount || 0), 0);
  const totalEntriesCount = filteredRentsForTotals.length + filteredExpensesForTotals.length + filteredDokanForTotals.length;

  // Handler Functions
  const handleAddRoom = async (roomData: Omit<Room, 'id'>) => {
    const newRoom: Room = sanitizeForFirestore({ id: `room-${Date.now()}`, ...roomData });
    setRooms((prev) => [...prev, newRoom]);
    showToast(language === 'bn' ? 'রুম সফলভাবে যুক্ত করা হয়েছে!' : 'Room added successfully!');

    if (db && isFirebaseInitialized) {
      try {
        await setDoc(doc(db, 'rooms', newRoom.id), newRoom);
      } catch (e) {
        handleFirestoreError(e, OperationType.WRITE, `rooms/${newRoom.id}`);
        showToast(language === 'bn' ? 'ফায়ারবেসে রুম সেভ করতে সমস্যা হয়েছে!' : 'Failed to save room to Firebase!', 'error');
      }
    }
  };

  const handleUpdateRoom = async (id: string, roomData: Omit<Room, 'id'>) => {
    const cleanData = sanitizeForFirestore(roomData);
    setRooms((prev) => prev.map((r) => (r.id === id ? { ...r, ...cleanData } : r)));
    showToast(language === 'bn' ? 'রুম আপডেট সম্পন্ন হয়েছে!' : 'Room updated successfully!');

    if (db && isFirebaseInitialized) {
      try {
        await setDoc(doc(db, 'rooms', id), { ...cleanData, id }, { merge: true });
      } catch (e) {
        handleFirestoreError(e, OperationType.UPDATE, `rooms/${id}`);
        showToast(language === 'bn' ? 'ফায়ারবেসে রুম আপডেট করতে সমস্যা হয়েছে!' : 'Failed to update room in Firebase!', 'error');
      }
    }
  };

  const handleDeleteRoom = async (id: string) => {
    setRooms((prev) => prev.filter((r) => r.id !== id));
    showToast(language === 'bn' ? 'রুম মুছে ফেলা হয়েছে!' : 'Room deleted.', 'info');

    if (db && isFirebaseInitialized) {
      try {
        await deleteDoc(doc(db, 'rooms', id));
      } catch (e) {
        handleFirestoreError(e, OperationType.DELETE, `rooms/${id}`);
        showToast(language === 'bn' ? 'ফায়ারবেস থেকে রুম মুছতে সমস্যা হয়েছে!' : 'Failed to delete room from Firebase!', 'error');
      }
    }
  };

  const handleAddTenant = async (tenantData: Omit<Tenant, 'id'>) => {
    const newTenant: Tenant = sanitizeForFirestore({ id: `tenant-${Date.now()}`, ...tenantData });
    setTenants((prev) => [...prev, newTenant]);
    showToast(language === 'bn' ? 'ভাড়াটিয়া যুক্ত করা হয়েছে!' : 'Tenant registered successfully!');

    if (db && isFirebaseInitialized) {
      try {
        await setDoc(doc(db, 'tenants', newTenant.id), newTenant);
      } catch (e) {
        handleFirestoreError(e, OperationType.WRITE, `tenants/${newTenant.id}`);
        showToast(language === 'bn' ? 'ফায়ারবেসে ভাড়াটিয়া সেভ করতে সমস্যা হয়েছে!' : 'Failed to save tenant to Firebase!', 'error');
      }
    }
  };

  const handleUpdateTenant = async (id: string, tenantData: Omit<Tenant, 'id'>) => {
    const cleanData = sanitizeForFirestore(tenantData);
    setTenants((prev) => prev.map((t) => (t.id === id ? { ...t, ...cleanData } : t)));
    showToast(language === 'bn' ? 'ভাড়াটিয়ার তথ্য আপডেট করা হয়েছে!' : 'Tenant profile updated!');

    if (db && isFirebaseInitialized) {
      try {
        await setDoc(doc(db, 'tenants', id), { ...cleanData, id }, { merge: true });
      } catch (e) {
        handleFirestoreError(e, OperationType.UPDATE, `tenants/${id}`);
        showToast(language === 'bn' ? 'ফায়ারবেসে ভাড়াটিয়া আপডেট করতে সমস্যা হয়েছে!' : 'Failed to update tenant in Firebase!', 'error');
      }
    }
  };

  const handleDeleteTenant = async (id: string) => {
    setTenants((prev) => prev.filter((t) => t.id !== id));
    showToast(language === 'bn' ? 'ভাড়াটিয়া মুছে ফেলা হয়েছে!' : 'Tenant removed.', 'info');

    if (db && isFirebaseInitialized) {
      try {
        await deleteDoc(doc(db, 'tenants', id));
      } catch (e) {
        handleFirestoreError(e, OperationType.DELETE, `tenants/${id}`);
        showToast(language === 'bn' ? 'ফায়ারবেস থেকে ভাড়াটিয়া মুছতে সমস্যা হয়েছে!' : 'Failed to delete tenant from Firebase!', 'error');
      }
    }
  };

  // Guarded one-time backfill to assign permanent unique receipt numbers to any existing rent records missing one
  const backfilledReceiptIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!rents || rents.length === 0) return;

    const { updatedRents, changedRecords } = assignMissingReceiptNumbers(rents);
    if (changedRecords.length === 0) return;

    const newlyPending = changedRecords.filter((r) => !backfilledReceiptIdsRef.current.has(r.id));
    if (newlyPending.length === 0) return;

    newlyPending.forEach((r) => backfilledReceiptIdsRef.current.add(r.id));
    setRents(updatedRents);

    if (db && isFirebaseInitialized) {
      commitChunkedWrites(
        db,
        newlyPending.map((rec) => ({
          collectionName: 'rents',
          id: rec.id,
          data: { receiptNo: rec.receiptNo },
          merge: true,
        }))
      ).catch((e) => {
        handleFirestoreError(e, OperationType.UPDATE, 'rents/receiptNo-backfill');
      });
    }
  }, [rents, db, isFirebaseInitialized]);

  const handleAddRent = async (rentData: Omit<RentRecord, 'id'>) => {
    const cleanData = sanitizeForFirestore(rentData);
    // Prevent duplicate entries for the same room in the same month
    const incomingParts = (cleanData.date || '').split('-');
    if (incomingParts.length >= 2) {
      const incomingY = incomingParts[0];
      const incomingM = incomingParts[1];
      const targetRoom = (cleanData.room || '').trim().toLowerCase();
      const existingRecord = rents.find((r) => {
        if (!r.date) return false;
        const [ey, em] = r.date.split('-');
        return ey === incomingY && em === incomingM && (r.room || '').trim().toLowerCase() === targetRoom;
      });

      if (existingRecord) {
        const preservedReceiptNo =
          normalizeReceiptNo(existingRecord.receiptNo) ||
          normalizeReceiptNo(cleanData.receiptNo) ||
          generateNextReceiptNo(rents, cleanData.date);
        await handleUpdateRent(existingRecord.id, { ...cleanData, receiptNo: preservedReceiptNo });
        return;
      }
    }

    const assignedReceiptNo =
      normalizeReceiptNo(cleanData.receiptNo) || generateNextReceiptNo(rents, cleanData.date);

    const newRent: RentRecord = sanitizeForFirestore({
      id: `rent-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
      createdAt: cleanData.createdAt || new Date().toISOString(),
      ...cleanData,
      receiptNo: assignedReceiptNo,
    });
    setRents((prev) => [...prev, newRent]);
    showToast(
      language === 'bn'
        ? `ভাড়া আদায় সংরক্ষিত হয়েছে! (রসিদ #${assignedReceiptNo})`
        : `Rent recorded! (Receipt #${assignedReceiptNo})`
    );

    if (db && isFirebaseInitialized) {
      try {
        await setDoc(doc(db, 'rents', newRent.id), newRent);
      } catch (e) {
        handleFirestoreError(e, OperationType.WRITE, `rents/${newRent.id}`);
        showToast(language === 'bn' ? 'ফায়ারবেসে ভাড়া সেভ করতে সমস্যা হয়েছে!' : 'Failed to save rent record to Firebase!', 'error');
      }
    }
  };

  const handleUpdateRent = async (id: string, rentData: Omit<RentRecord, 'id'>) => {
    const cleanData = sanitizeForFirestore(rentData);
    const existingRecord = rents.find((r) => r.id === id);
    const preservedReceiptNo =
      normalizeReceiptNo(cleanData.receiptNo) ||
      normalizeReceiptNo(existingRecord?.receiptNo) ||
      generateNextReceiptNo(rents, cleanData.date || existingRecord?.date);
    const updatedPayload = sanitizeForFirestore({ ...cleanData, receiptNo: preservedReceiptNo });

    setRents((prev) => prev.map((r) => (r.id === id ? { ...r, ...updatedPayload } : r)));
    showToast(language === 'bn' ? 'ভাড়ার এন্ট্রি আপডেট করা হয়েছে!' : 'Rent record updated!');

    if (db && isFirebaseInitialized) {
      try {
        await setDoc(doc(db, 'rents', id), { ...updatedPayload, id }, { merge: true });
      } catch (e) {
        handleFirestoreError(e, OperationType.UPDATE, `rents/${id}`);
        showToast(language === 'bn' ? 'ফায়ারবেসে ভাড়া আপডেট করতে সমস্যা হয়েছে!' : 'Failed to update rent record in Firebase!', 'error');
      }
    }
  };

  const handleDeleteRent = async (id: string) => {
    setRents((prev) => prev.filter((r) => r.id !== id));
    showToast(language === 'bn' ? 'ভাড়ার এন্ট্রি মুছে ফেলা হয়েছে!' : 'Rent record deleted.', 'info');

    if (db && isFirebaseInitialized) {
      try {
        await deleteDoc(doc(db, 'rents', id));
      } catch (e) {
        handleFirestoreError(e, OperationType.DELETE, `rents/${id}`);
        showToast(language === 'bn' ? 'ফায়ারবেস থেকে ভাড়া মুছতে সমস্যা হয়েছে!' : 'Failed to delete rent record from Firebase!', 'error');
      }
    }
  };

  const handleBatchRentSave = async (newRecords: Omit<RentRecord, 'id'>[]) => {
    let updateCount = 0;
    let addCount = 0;

    const updatedRents = [...rents];
    const recordsToWrite: { id: string; data: RentRecord; merge: boolean }[] = [];
    const batchTs = Date.now();
    const batchUsedReceiptNos = new Set<string>();

    newRecords.forEach((rawRec, i) => {
      const r = sanitizeForFirestore(rawRec);
      const incomingParts = (r.date || '').split('-');
      let existingIndex = -1;

      if (incomingParts.length >= 2) {
        const incomingY = incomingParts[0];
        const incomingM = incomingParts[1];
        const targetRoom = (r.room || '').trim().toLowerCase();
        existingIndex = updatedRents.findIndex((existing) => {
          if (!existing.date) return false;
          const [ey, em] = existing.date.split('-');
          return ey === incomingY && em === incomingM && (existing.room || '').trim().toLowerCase() === targetRoom;
        });
      }

      if (existingIndex !== -1) {
        const existingRecord = updatedRents[existingIndex];
        const resolvedReceiptNo =
          normalizeReceiptNo(existingRecord.receiptNo) ||
          normalizeReceiptNo(r.receiptNo) ||
          generateNextReceiptNo(updatedRents, r.date || existingRecord.date, batchUsedReceiptNos);
        const updatedRecord: RentRecord = sanitizeForFirestore({
          ...existingRecord,
          ...r,
          receiptNo: resolvedReceiptNo,
        });
        updatedRents[existingIndex] = updatedRecord;
        updateCount++;
        recordsToWrite.push({ id: existingRecord.id, data: updatedRecord, merge: true });
      } else {
        const assignedReceiptNo =
          normalizeReceiptNo(r.receiptNo) ||
          generateNextReceiptNo(updatedRents, r.date, batchUsedReceiptNos);
        const newRecord: RentRecord = sanitizeForFirestore({
          id: `rent-${batchTs}-${i}`,
          createdAt: r.createdAt || new Date().toISOString(),
          ...r,
          receiptNo: assignedReceiptNo,
        });
        updatedRents.push(newRecord);
        addCount++;
        recordsToWrite.push({ id: newRecord.id, data: newRecord, merge: false });
      }
    });

    setRents(updatedRents);

    showToast(
      language === 'bn'
        ? `✓ ${addCount} টি নতুন এন্ট্রি এবং ${updateCount} টি পূর্বের এন্ট্রি সফলভাবে সংরক্ষিত হয়েছে!`
        : `✓ ${addCount} new records saved, ${updateCount} records updated!`,
      'success'
    );

    if (db && isFirebaseInitialized && recordsToWrite.length > 0) {
      try {
        await commitChunkedWrites(
          db,
          recordsToWrite.map((item) => ({
            collectionName: 'rents',
            id: item.id,
            data: item.data as unknown as Record<string, unknown>,
            merge: item.merge,
          }))
        );
      } catch (e) {
        handleFirestoreError(e, OperationType.WRITE, 'rents/batch');
        showToast(language === 'bn' ? 'ফায়ারবেসে ব্যাচ ডাটা সেভ করতে সমস্যা হয়েছে!' : 'Failed to sync batch records to Firebase!', 'error');
      }
    }
  };

  const handleAddExpense = async (expenseData: Omit<Expense, 'id'>) => {
    const newExpense: Expense = sanitizeForFirestore({ id: `exp-${Date.now()}`, ...expenseData });
    setExpenses((prev) => [...prev, newExpense]);
    showToast(language === 'bn' ? 'খরচ রেকর্ড করা হয়েছে!' : 'Expense logged!');

    if (db && isFirebaseInitialized) {
      try {
        await setDoc(doc(db, 'expenses', newExpense.id), newExpense);
      } catch (e) {
        handleFirestoreError(e, OperationType.WRITE, `expenses/${newExpense.id}`);
        showToast(language === 'bn' ? 'ফায়ারবেসে খরচ সেভ করতে সমস্যা হয়েছে!' : 'Failed to save expense to Firebase!', 'error');
      }
    }
  };

  const handleUpdateExpense = async (id: string, expenseData: Omit<Expense, 'id'>) => {
    const cleanData = sanitizeForFirestore(expenseData);
    setExpenses((prev) => prev.map((e) => (e.id === id ? { ...e, ...cleanData } : e)));
    showToast(language === 'bn' ? 'খরচ আপডেট করা হয়েছে!' : 'Expense updated!');

    if (db && isFirebaseInitialized) {
      try {
        await setDoc(doc(db, 'expenses', id), { ...cleanData, id }, { merge: true });
      } catch (e) {
        handleFirestoreError(e, OperationType.UPDATE, `expenses/${id}`);
        showToast(language === 'bn' ? 'ফায়ারবেসে খরচ আপডেট করতে সমস্যা হয়েছে!' : 'Failed to update expense in Firebase!', 'error');
      }
    }
  };

  const handleDeleteExpense = async (id: string) => {
    setExpenses((prev) => prev.filter((e) => e.id !== id));
    showToast(language === 'bn' ? 'খরচ মুছে ফেলা হয়েছে!' : 'Expense deleted.', 'info');

    if (db && isFirebaseInitialized) {
      try {
        await deleteDoc(doc(db, 'expenses', id));
      } catch (e) {
        handleFirestoreError(e, OperationType.DELETE, `expenses/${id}`);
        showToast(language === 'bn' ? 'ফায়ারবেস থেকে খরচ মুছতে সমস্যা হয়েছে!' : 'Failed to delete expense from Firebase!', 'error');
      }
    }
  };

  const handleAddDokanDue = async (dueData: Omit<ShopDue, 'id'>) => {
    const newDue: ShopDue = sanitizeForFirestore({ id: `dok-${Date.now()}`, ...dueData });
    setDokanDues((prev) => [...prev, newDue]);
    showToast(language === 'bn' ? 'দোকান বাকি যোগ করা হয়েছে!' : 'Shop credit logged!');

    if (db && isFirebaseInitialized) {
      try {
        await setDoc(doc(db, 'dokanBaki', newDue.id), newDue);
      } catch (e) {
        handleFirestoreError(e, OperationType.WRITE, `dokanBaki/${newDue.id}`);
        showToast(
          language === 'bn' ? 'ফায়ারবেসে সেভ করতে সমস্যা হয়েছে!' : 'Failed to save to Firebase!',
          'error'
        );
      }
    }
  };

  const handleUpdateDokanDue = async (id: string, dueData: Omit<ShopDue, 'id'>) => {
    const cleanData = sanitizeForFirestore(dueData);
    setDokanDues((prev) => prev.map((d) => (d.id === id ? { ...d, ...cleanData } : d)));
    showToast(language === 'bn' ? 'দোকান বাকি আপডেট করা হয়েছে!' : 'Shop credit updated!');

    if (db && isFirebaseInitialized) {
      try {
        await setDoc(doc(db, 'dokanBaki', id), { ...cleanData, id }, { merge: true });
      } catch (e) {
        handleFirestoreError(e, OperationType.UPDATE, `dokanBaki/${id}`);
        showToast(
          language === 'bn' ? 'ফায়ারবেসে আপডেট করতে সমস্যা হয়েছে!' : 'Failed to update in Firebase!',
          'error'
        );
      }
    }
  };

  const handleDeleteDokanDue = async (id: string) => {
    setDokanDues((prev) => prev.filter((d) => d.id !== id));
    showToast(language === 'bn' ? 'দোকান বাকি মুছে ফেলা হয়েছে!' : 'Shop credit deleted.', 'info');

    if (db && isFirebaseInitialized) {
      try {
        await deleteDoc(doc(db, 'dokanBaki', id));
      } catch (e) {
        handleFirestoreError(e, OperationType.DELETE, `dokanBaki/${id}`);
        showToast(
          language === 'bn' ? 'ফায়ারবেস থেকে মুছতে সমস্যা হয়েছে!' : 'Failed to delete from Firebase!',
          'error'
        );
      }
    }
  };

  const handleQuickPay = (item: UnpaidTenantItem) => {
    setQuickPayTenantId(item.tenant.id);
    setQuickPayDueAmount(item.estimatedDue);
    setQuickPayRentRecordId(item.rentRecordId || null);
    setActiveTab('rent');
    showToast(
      language === 'bn'
        ? `ভাড়া ফর্ম প্রস্তুত: ${item.tenant.name}`
        : `Ready to record rent for ${item.tenant.name}`,
      'info'
    );
  };

  const handleAddShopName = async (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setShopNames((prev) => {
      if (prev.some((s) => s.trim().toLowerCase() === trimmed.toLowerCase())) return prev;
      return [...prev, trimmed];
    });
    showToast(
      language === 'bn'
        ? `নতুন দোকান যুক্ত হয়েছে: ${trimmed}`
        : `New shop added: ${trimmed}`
    );

    if (db && isFirebaseInitialized) {
      const existingDoc = shopDocs.find(
        (s) => s.name.trim().toLowerCase() === trimmed.toLowerCase()
      );
      const shopId = existingDoc?.id || getShopDocId(trimmed);
      try {
        await setDoc(
          doc(db, 'shops', shopId),
          {
            id: shopId,
            name: trimmed,
            createdAt: new Date().toISOString(),
          },
          { merge: true }
        );
      } catch (e) {
        handleFirestoreError(e, OperationType.WRITE, `shops/${shopId}`);
        showToast(
          language === 'bn'
            ? 'ফায়ারবেসে নতুন দোকান সেভ করতে সমস্যা হয়েছে!'
            : 'Failed to save new shop to Firebase!',
          'error'
        );
      }
    }
  };

  const handleDeleteShopName = async (name: string) => {
    const trimmed = name.trim();
    setShopNames((prev) => prev.filter((s) => s.trim().toLowerCase() !== trimmed.toLowerCase()));
    showToast(
      language === 'bn'
        ? `দোকানের নাম তালিকা থেকে সরানো হয়েছে`
        : `Shop removed from saved list`,
      'info'
    );

    if (db && isFirebaseInitialized) {
      const matchingDocs = shopDocs.filter(
        (s) => s.name.trim().toLowerCase() === trimmed.toLowerCase()
      );
      const idsToDelete = matchingDocs.length > 0 ? matchingDocs.map((d) => d.id) : [getShopDocId(trimmed)];
      for (const shopId of idsToDelete) {
        try {
          await deleteDoc(doc(db, 'shops', shopId));
        } catch (e) {
          handleFirestoreError(e, OperationType.DELETE, `shops/${shopId}`);
        }
      }
    }
  };

  const handleTriggerBackup = () => {
    exportBackupJSON(rooms, tenants, rents, expenses, dokanDues, shopNames);
    showToast(language === 'bn' ? 'ব্যাকআপ ফাইল ডাউনলোড হয়েছে!' : 'Backup JSON downloaded successfully!');
  };

  const handleTriggerRestore = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const content = event.target?.result as string;
        if (!content || !content.trim()) {
          showToast(language === 'bn' ? 'ফাইলটি খালি!' : 'File is empty!', 'error');
          return;
        }

        const json = JSON.parse(content);
        const {
          mergedRooms,
          mergedTenants,
          mergedRents,
          mergedExpenses,
          mergedDokan,
          mergedShopNames,
          addedCount,
          updatedCount,
          totalImportedCount
        } = validateAndMergeBackup(json, rooms, tenants, rents, expenses, dokanDues, shopNames);

        if (totalImportedCount === 0) {
          showToast(
            language === 'bn'
              ? 'ফাইলের ফরম্যাট সঠিক নয় বা কোনো ডাটা পাওয়া যায়নি!'
              : 'Invalid file format or no data found!',
            'error'
          );
          return;
        }

        setRooms(mergedRooms);
        setTenants(mergedTenants);
        setRents(mergedRents);
        setExpenses(mergedExpenses);
        setDokanDues(mergedDokan);
        setShopNames(mergedShopNames);

        safeSetItem(STORAGE_KEYS.ROOMS, mergedRooms);
        safeSetItem(STORAGE_KEYS.TENANTS, mergedTenants);
        safeSetItem(STORAGE_KEYS.RENTS, mergedRents);
        safeSetItem(STORAGE_KEYS.EXPENSES, mergedExpenses);
        safeSetItem(STORAGE_KEYS.DOKAN, mergedDokan);
        safeSetItem(STORAGE_KEYS.SHOPS, mergedShopNames);

        const totalMerged = addedCount + updatedCount;
        showToast(
          language === 'bn'
            ? `রিস্টোর সম্পূর্ণ! ${totalMerged}টি ডাটা আপডেট/যুক্ত হয়েছে।`
            : `Restore complete! ${totalMerged} items processed (${addedCount} added, ${updatedCount} updated).`,
          'success'
        );

        // Persist imported JSON records atomically to Firebase Console collections + snapshot
        if (db && isFirebaseInitialized) {
          const mergedPayload = {
            rooms: mergedRooms,
            tenants: mergedTenants,
            rents: mergedRents,
            expenses: mergedExpenses,
            dokanDues: mergedDokan,
            shopNames: mergedShopNames,
            ownerEmail,
          };
          setIsSyncing(true);
          runFullCloudBackup(db, mergedPayload, shopDocs)
            .then(() => {
              lastSyncedFingerprintRef.current = computeBackupFingerprint(mergedPayload);
              const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
              setLastCloudBackupTime(timeStr);
            })
            .catch((cloudErr) => {
              handleFirestoreError(cloudErr, OperationType.WRITE, 'cloud_backups/latest');
            })
            .finally(() => setIsSyncing(false));
        }
      } catch (err) {
        showToast(
          language === 'bn' ? 'সঠিক ব্যাকআপ JSON ফাইল নির্বাচন করুন!' : 'Invalid backup JSON file!',
          'error'
        );
      }
    };
    reader.readAsText(file);

    // Reset input value so same file can be selected again
    e.target.value = '';
  };

  // If not authenticated as the owner, render the LockScreen
  if (!isOwnerAuthenticated) {
    return (
      <>
        <LockScreen
          language={language}
          ownerEmail={ownerEmail}
          onUnlockOwner={handleUnlockOwner}
        />
        <Toast toast={toast} onClose={() => setToast(null)} />
      </>
    );
  }

  const t = getTranslation(language);
  const activeUserEmail = currentUser?.email || (isLocalUnlocked ? (ownerEmail || 'nahidferdousemonema@gmail.com') : null);

  return (
    <div className="flex h-screen overflow-hidden bg-[#F4F6FA] dark:bg-[#090D16] text-slate-900 dark:text-slate-100 font-sans transition-colors duration-300">
      
      {/* Sidebar (Desktop Only) */}
      <Sidebar 
        activeTab={activeTab} 
        onTabChange={setActiveTab} 
        language={language} 
        unpaidCount={unpaidTenantItems.length} 
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col h-full overflow-y-auto w-full relative pb-[80px] lg:pb-0">
        <div className="w-full max-w-[1720px] 2xl:max-w-[1860px] mx-auto p-3 sm:p-5 md:p-8 space-y-4">
          
          {/* Printable Document Report Header (Only visible on PDF / Print) */}
          <div className="hidden print:block mb-6 pb-4 border-b-2 border-slate-900">
            <div className="flex justify-between items-start">
              <div className="flex items-center gap-3">
                <Logo className="w-12 h-12" />
                <div>
                  <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                    {t.appName}
                  </h1>
                  <p className="text-xs text-slate-600 mt-1">
                    {language === 'bn' ? 'মালিকানা ব্যবস্থাপনা ও হিসাব রিপোর্ট' : 'Property Management & Financial Statement'}
                  </p>
                </div>
              </div>
              <div className="text-right text-xs text-slate-600">
                <p><strong>{language === 'bn' ? 'তারিখ:' : 'Date:'}</strong> {new Date().toLocaleDateString(language === 'bn' ? 'bn-BD' : 'en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</p>
                {(selectedYear !== 'all' || selectedMonth !== 'all') && (
                  <p className="mt-0.5">
                    <strong>{language === 'bn' ? 'সময়কাল:' : 'Period:'}</strong> {selectedYear !== 'all' ? selectedYear : ''} {selectedMonth !== 'all' ? (t.months ? t.months[parseInt(selectedMonth, 10) - 1] : selectedMonth) : ''}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Header containing Branding, Menu, Date Picker, and Search */}
          <Header
            language={language}
            theme={theme}
            activeTab={activeTab}
            onTabChange={setActiveTab}
            onLanguageToggle={() => setLanguage(language === 'bn' ? 'en' : 'bn')}
            onThemeToggle={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            onTriggerBackup={handleTriggerBackup}
            onTriggerRestore={handleTriggerRestore}
            onFirebaseCloudBackup={handleFirebaseCloudBackup}
            onFirebaseCloudRestore={handleFirebaseCloudRestore}
            onPrint={() => triggerPrint(language, undefined, showToast)}
            onOpenAuthModal={() => setIsAuthModalOpen(true)}
            onLockApp={handleLockApp}
            userEmail={activeUserEmail}
            ownerEmail={ownerEmail}
            isFirebaseActive={isFirebaseInitialized && (!!currentUser || isLocalUnlocked)}
            isSyncing={isSyncing}
            lastCloudBackupTime={lastCloudBackupTime}
            selectedYear={selectedYear}
            selectedMonth={selectedMonth}
            searchQuery={searchQuery}
            availableYears={availableYears}
            onYearChange={setSelectedYear}
            onMonthChange={setSelectedMonth}
            onSearchChange={setSearchQuery}
            onClearFilters={() => {
              setSelectedYear('all');
              setSelectedMonth('all');
              setSearchQuery('');
            }}
          />

          {/* TAB CONTENTS */}
          <main className="space-y-6">
          {/* 1. Brief Dashboard */}
          {activeTab === 'brief' && (
            <>
              {/* Core Financial Metrics Dashboard */}
              <BriefDashboard
                language={language}
                totalExpectedRent={totalExpectedRent}
                totalCollectedIncome={totalCollectedIncome}
                totalOutstandingDue={totalOutstandingDue}
                totalExpenses={totalExpensesSum}
                totalShopDues={totalShopDuesSum}
                totalEntriesCount={totalEntriesCount}
                selectedYear={selectedYear}
                selectedMonth={selectedMonth}
                onOpenBatchChecklist={() => setIsBatchChecklistOpen(true)}
                onOpenMonthlyReport={() => setIsMonthlyReportOpen(true)}
                onNavigateTab={setActiveTab}
              />

              {/* Visual Room Status Matrix Grid */}
              <RoomMatrixGrid
                rooms={rooms}
                tenants={tenants}
                rents={rents}
                language={language}
                selectedYear={selectedYear}
                selectedMonth={selectedMonth}
                onQuickPay={(tenantId, dueAmount, rentRecordId) => {
                  setQuickPayTenantId(tenantId);
                  setQuickPayDueAmount(dueAmount ?? null);
                  setQuickPayRentRecordId(rentRecordId || null);
                  setActiveTab('rent');
                }}
                onMarkVacant={(roomNo, tenantName) => {
                  requestConfirm({
                    title: language === 'bn' ? 'রুম খালি চিহ্নিত করুন' : 'Mark Room Vacant',
                    message:
                      language === 'bn'
                        ? `আপনি কি নিশ্চিত যে ${roomNo} ফ্লাটটি এই মাসে খালি হিসেবে চিহ্নিত করতে চান?`
                        : `Are you sure you want to mark room ${roomNo} as vacant this month?`,
                    confirmLabel: language === 'bn' ? 'হ্যাঁ, খালি দেখান' : 'Mark Vacant',
                    variant: 'primary',
                    onConfirm: async () => {
                      const yy = selectedYear === 'all' ? new Date().getFullYear().toString() : selectedYear;
                      const mm =
                        selectedMonth === 'all'
                          ? String(new Date().getMonth() + 1).padStart(2, '0')
                          : selectedMonth.padStart(2, '0');

                      await handleAddRent({
                        date: `${yy}-${mm}-01`,
                        tenant: tenantName || (language === 'bn' ? 'খালি ফ্লাট' : 'Vacant Flat'),
                        phone: '',
                        room: roomNo,
                        rent: 0,
                        paid: 0,
                        due: 0,
                        previousDue: 0,
                        isVacant: true,
                        note: language === 'bn' ? 'খালি ফ্লাট' : 'Vacant Flat',
                        createdAt: new Date().toISOString(),
                      });
                    },
                  });
                }}
                onUndoVacant={(rentRecordId) => {
                  requestConfirm({
                    title: language === 'bn' ? 'খালি স্ট্যাটাস বাতিল' : 'Undo Vacant Status',
                    message:
                      language === 'bn'
                        ? 'আপনি কি নিশ্চিত যে এই ফ্লাটটির খালি স্ট্যাটাস বাতিল করতে চান?'
                        : 'Are you sure you want to undo the vacant status for this room?',
                    confirmLabel: language === 'bn' ? 'হ্যাঁ, বাতিল করুন' : 'Undo Vacant',
                    variant: 'primary',
                    onConfirm: async () => {
                      await handleDeleteRent(rentRecordId);
                    },
                  });
                }}
                onSelectReceipt={(rec) => setReceiptRecord(rec)}
                onSelectTenantLedger={(tenant, room) => setLedgerTarget({ tenant, room })}
                onNavigateTab={(tab) => setActiveTab(tab)}
              />

              {/* Overdue Alert Tracker with Days Counter & Instant Sorting */}
              {unpaidTenantItems.length > 0 && (
                <UnpaidSection
                  unpaidItems={unpaidTenantItems}
                  language={language}
                  selectedYear={selectedYear}
                  selectedMonth={selectedMonth}
                  searchQuery={searchQuery}
                  onQuickPay={handleQuickPay}
                  onSelectTenantLedger={(item) => setLedgerTarget({ tenant: item.tenant, room: item.room })}
                />
              )}
            </>
          )}

          {/* 2. Rooms Management */}
          {activeTab === 'rooms' && (
            <RoomsSection
              rooms={rooms}
              tenants={tenants}
              language={language}
              searchQuery={searchQuery}
              onAddRoom={handleAddRoom}
              onUpdateRoom={handleUpdateRoom}
              onDeleteRoom={handleDeleteRoom}
              onRequestConfirm={requestConfirm}
            />
          )}

          {/* 3. Tenants Management */}
          {activeTab === 'tenants' && (
            <TenantsSection
              tenants={tenants}
              rooms={rooms}
              rents={rents}
              language={language}
              searchQuery={searchQuery}
              onAddTenant={handleAddTenant}
              onUpdateTenant={handleUpdateTenant}
              onDeleteTenant={handleDeleteTenant}
              onSelectTenantLedger={(tenant, room) => setLedgerTarget({ tenant, room })}
              onRequestConfirm={requestConfirm}
            />
          )}

          {/* 4. Rent Collection */}
          {activeTab === 'rent' && (
            <RentSection
              rents={rents}
              tenants={tenants}
              rooms={rooms}
              language={language}
              searchQuery={searchQuery}
              selectedYear={selectedYear}
              selectedMonth={selectedMonth}
              initialTenantId={quickPayTenantId}
              initialDueAmount={quickPayDueAmount}
              initialRentRecordId={quickPayRentRecordId}
              onClearQuickPay={() => {
                setQuickPayTenantId(null);
                setQuickPayDueAmount(null);
                setQuickPayRentRecordId(null);
              }}
              onAddRent={handleAddRent}
              onUpdateRent={handleUpdateRent}
              onDeleteRent={handleDeleteRent}
              onSelectReceipt={(rec) => setReceiptRecord(rec)}
              onRequestConfirm={requestConfirm}
            />
          )}

          {/* 5. Unpaid Dues */}
          {activeTab === 'unpaid' && (
            <UnpaidSection
              unpaidItems={unpaidTenantItems}
              language={language}
              selectedYear={selectedYear}
              selectedMonth={selectedMonth}
              searchQuery={searchQuery}
              onQuickPay={handleQuickPay}
              onSelectTenantLedger={(item) => setLedgerTarget({ tenant: item.tenant, room: item.room })}
            />
          )}

          {/* 6. Expenses */}
          {activeTab === 'expense' && (
            <ExpenseSection
              expenses={expenses}
              language={language}
              searchQuery={searchQuery}
              selectedYear={selectedYear}
              selectedMonth={selectedMonth}
              onAddExpense={handleAddExpense}
              onUpdateExpense={handleUpdateExpense}
              onDeleteExpense={handleDeleteExpense}
              onRequestConfirm={requestConfirm}
            />
          )}

          {/* 7. Shop Dues */}
          {activeTab === 'dokan' && (
            <ShopDuesSection
              dokanDues={dokanDues}
              shopNames={shopNames}
              language={language}
              searchQuery={searchQuery}
              selectedYear={selectedYear}
              selectedMonth={selectedMonth}
              onAddDokanDue={handleAddDokanDue}
              onUpdateDokanDue={handleUpdateDokanDue}
              onDeleteDokanDue={handleDeleteDokanDue}
              onAddShopName={handleAddShopName}
              onDeleteShopName={handleDeleteShopName}
              onRequestConfirm={requestConfirm}
            />
          )}

          {/* 8. Analytics */}
          {activeTab === 'analytics' && (
            <AnalyticsCharts
              rents={rents}
              expenses={expenses}
              dokanDues={dokanDues}
              language={language}
              selectedYear={selectedYear}
              selectedMonth={selectedMonth}
            />
          )}
        </main>
        </div>
      </div>

      {/* Mobile Bottom Navigation */}
      <MobileNav 
        activeTab={activeTab} 
        onTabChange={setActiveTab} 
        language={language} 
        unpaidCount={unpaidTenantItems.length} 
      />

      {/* Modals & Toasts */}
      <TenantLedgerModal
        tenant={ledgerTarget?.tenant || null}
        room={ledgerTarget?.room}
        rents={rents}
        language={language}
        onClose={() => setLedgerTarget(null)}
        onSelectReceipt={(rec) => {
          setLedgerTarget(null);
          setReceiptRecord(rec);
        }}
        onQuickPay={(tenantId, dueAmount, rentRecordId) => {
          setLedgerTarget(null);
          setQuickPayTenantId(tenantId);
          setQuickPayDueAmount(dueAmount ?? null);
          setQuickPayRentRecordId(rentRecordId || null);
          setActiveTab('rent');
        }}
        showToast={showToast}
      />

      <ReceiptModal
        rentRecord={receiptRecord}
        rooms={rooms}
        rents={rents}
        language={language}
        onClose={() => setReceiptRecord(null)}
        showToast={showToast}
      />

      <BatchRentChecklistModal
        isOpen={isBatchChecklistOpen}
        onClose={() => setIsBatchChecklistOpen(false)}
        rooms={rooms}
        tenants={tenants}
        rents={rents}
        language={language}
        selectedYear={selectedYear}
        selectedMonth={selectedMonth}
        onBatchCollectAll={handleBatchRentSave}
        onSingleCollect={handleAddRent}
        onSelectReceipt={(rec) => setReceiptRecord(rec)}
        showToast={showToast}
      />

      <MonthlyReportModal
        isOpen={isMonthlyReportOpen}
        onClose={() => setIsMonthlyReportOpen(false)}
        rooms={rooms}
        tenants={tenants}
        rents={rents}
        expenses={expenses}
        dokanDues={dokanDues}
        language={language}
        selectedYear={selectedYear}
        selectedMonth={selectedMonth}
        showToast={showToast}
      />

      <AuthModal
        isOpen={isAuthModalOpen}
        userEmail={activeUserEmail}
        language={language}
        onClose={() => setIsAuthModalOpen(false)}
        onLogout={handleLockApp}
        onUnlockOwner={handleUnlockOwner}
      />

      {/* Floating Speed Dial Action Bar */}
      <QuickActionBar
        language={language}
        unpaidCount={unpaidTenantItems.length}
        onNavigateTab={setActiveTab}
        onOpenBatchChecklist={() => setIsBatchChecklistOpen(true)}
        onOpenMonthlyReport={() => setIsMonthlyReportOpen(true)}
      />

      <ConfirmModal
        dialog={confirmDialog}
        language={language}
        onClose={() => setConfirmDialog(null)}
      />

      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
