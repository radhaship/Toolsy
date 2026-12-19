import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  increment,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';

/**
 * Firebase configuration for Toolsy.
 * Replace these values with your own Firebase project keys if needed,
 * or provide VITE_FIREBASE_* environment variables.
 */
export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyB-ZxFEWUlXkcV4cSwo4UimO-rQvxPnO74',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'toolsy-107b2.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'toolsy-107b2',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'toolsy-107b2.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '588623258125',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:588623258125:web:6bf76ababa19fcf636b44',
};

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const db = getFirestore(app);

export interface ShortLinkRecord {
  shortCode: string;
  originalUrl: string;
  createdAt: Timestamp | Date | null;
  clicks: number;
}

export interface TempNoteRecord {
  code: string;
  content: string;
  createdAt: Timestamp | Date | null;
  hasPin?: boolean;
  pinHash?: string | null;
  expiresAt?: Timestamp | Date | null;
}

export const FIRESTORE_RULES_SNIPPET = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /links/{shortCode} {
      allow get: if true;
      allow list: if false;
      allow create: if request.resource.data.keys().hasOnly(['shortCode', 'originalUrl', 'createdAt', 'clicks'])
                    && request.resource.data.shortCode == shortCode
                    && request.resource.data.originalUrl is string
                    && request.resource.data.originalUrl.size() > 0
                    && request.resource.data.originalUrl.size() <= 2048
                    && request.resource.data.originalUrl.matches('^https?://.*')
                    && request.resource.data.clicks == 0;
      allow update: if request.resource.data.diff(resource.data).affectedKeys().hasOnly(['clicks'])
                    && request.resource.data.clicks is number
                    && (!('clicks' in resource.data)
                        ? request.resource.data.clicks == 1
                        : request.resource.data.clicks == resource.data.clicks + 1);
      allow delete: if false;
    }

    match /notes/{code} {
      allow get: if true;
      allow list: if false;
      allow create: if request.resource.data.keys().hasAll(['code', 'content', 'createdAt'])
                    && request.resource.data.keys().hasOnly(['code', 'content', 'createdAt', 'hasPin', 'pinHash', 'expiresAt'])
                    && request.resource.data.code == code
                    && request.resource.data.content is string
                    && request.resource.data.content.size() > 0
                    && request.resource.data.content.size() <= 500000
                    && (!('hasPin' in request.resource.data) || request.resource.data.hasPin is bool)
                    && (!('pinHash' in request.resource.data) || request.resource.data.pinHash is string)
                    && (!('expiresAt' in request.resource.data) || request.resource.data.expiresAt is timestamp || request.resource.data.expiresAt == null);
      allow update: if false;
      allow delete: if true;
    }
  }
}`;

export function isPermissionDeniedError(error: unknown): boolean {
  const err = error as { code?: string };
  return err?.code === 'permission-denied';
}

export function formatFirebaseError(error: unknown): string {
  const err = error as { code?: string; message?: string };
  const code = err?.code || '';
  if (code === 'permission-denied') {
    return 'Firestore permission denied. Check your Firestore Security Rules for the "links" and "notes" collections in the Firebase Console.';
  }
  if (code === 'unavailable' || code === 'failed-precondition') {
    return 'Unable to reach Firestore right now. Please check your internet connection and verify Firestore Database is enabled in your Firebase project.';
  }
  if (code === 'not-found') {
    return 'Requested record was not found in Firestore.';
  }
  return err?.message || 'An unexpected Firebase error occurred.';
}

export async function createShortLink(
  shortCode: string,
  originalUrl: string
): Promise<ShortLinkRecord> {
  const ref = doc(db, 'links', shortCode);
  const existing = await getDoc(ref);
  if (existing.exists()) {
    throw new Error(`The short code "${shortCode}" is already taken. Please pick another.`);
  }

  await setDoc(ref, {
    shortCode,
    originalUrl,
    createdAt: serverTimestamp(),
    clicks: 0,
  });

  return {
    shortCode,
    originalUrl,
    createdAt: new Date(),
    clicks: 0,
  };
}

export async function getShortLink(shortCode: string): Promise<ShortLinkRecord | null> {
  const ref = doc(db, 'links', shortCode);
  const snap = await getDoc(ref);
  if (!snap.exists()) return null;
  const data = snap.data();
  return {
    shortCode: data.shortCode || shortCode,
    originalUrl: data.originalUrl,
    createdAt: data.createdAt || null,
    clicks: typeof data.clicks === 'number' ? data.clicks : 0,
  };
}

export async function incrementShortLinkClick(shortCode: string): Promise<void> {
  const ref = doc(db, 'links', shortCode);
  await updateDoc(ref, {
    clicks: increment(1),
  });
}

export interface SaveTempNoteOptions {
  pinHash?: string | null;
  expiresAt?: Date | null;
}

export async function saveTempNote(
  code: string,
  content: string,
  options?: SaveTempNoteOptions
): Promise<TempNoteRecord> {
  const normalizedCode = code.trim().toUpperCase();
  const ref = doc(db, 'notes', normalizedCode);
  const existing = await getDoc(ref);
  if (existing.exists()) {
    throw new Error(`Code "${normalizedCode}" already exists. Generate a new code or use a different one.`);
  }

  const hasPin = Boolean(options?.pinHash);
  const payload: Record<string, unknown> = {
    code: normalizedCode,
    content,
    createdAt: serverTimestamp(),
    hasPin,
  };

  if (options?.pinHash) {
    payload.pinHash = options.pinHash;
  }
  if (options?.expiresAt) {
    payload.expiresAt = Timestamp.fromDate(options.expiresAt);
  }

  await setDoc(ref, payload);

  return {
    code: normalizedCode,
    content,
    createdAt: new Date(),
    hasPin,
    pinHash: options?.pinHash || null,
    expiresAt: options?.expiresAt || null,
  };
}

export async function getTempNote(code: string): Promise<TempNoteRecord | null> {
  const normalizedCode = code.trim().toUpperCase();
  const ref = doc(db, 'notes', normalizedCode);
  const snap = await getDoc(ref);
  if (!snap.exists()) return null;
  const data = snap.data();
  return {
    code: data.code || normalizedCode,
    content: data.content || '',
    createdAt: data.createdAt || null,
    hasPin: Boolean(data.hasPin),
    pinHash: typeof data.pinHash === 'string' ? data.pinHash : null,
    expiresAt: data.expiresAt || null,
  };
}

export async function deleteTempNote(code: string): Promise<void> {
  const normalizedCode = code.trim().toUpperCase();
  const ref = doc(db, 'notes', normalizedCode);
  await deleteDoc(ref);
}
