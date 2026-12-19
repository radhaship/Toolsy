import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Clock,
  Download,
  Eye,
  EyeOff,
  FileText,
  Lock,
  Search,
  Send,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  deleteTempNote,
  formatFirebaseError,
  getTempNote,
  isPermissionDeniedError,
  saveTempNote,
  type TempNoteRecord,
} from '../../lib/firebase';
import {
  cn,
  formatRemainingTime,
  formatTimestamp,
  generateRandomCode,
  getTimestampMs,
  hashNotePin,
} from '../../lib/utils';
import { CopyButton } from '../CopyButton';
import { FirestoreRulesNotice } from '../FirestoreRulesNotice';

interface TempNoteToolProps {
  initialCode?: string;
}

type ExpiryOptionId = '10m' | '1h' | '24h' | 'none';

const EXPIRY_OPTIONS: Array<{
  id: ExpiryOptionId;
  label: string;
  durationMs: number | null;
}> = [
  { id: '10m', label: '10 minutes', durationMs: 10 * 60 * 1000 },
  { id: '1h', label: '1 hour', durationMs: 60 * 60 * 1000 },
  { id: '24h', label: '24 hours', durationMs: 24 * 60 * 60 * 1000 },
  { id: 'none', label: 'No expiry', durationMs: null },
];

const MAX_PIN_ATTEMPTS = 5;
const PIN_COOLDOWN_MS = 45 * 1000;
const PIN_GUARD_STORAGE_KEY = 'toolsy_note_pin_guard_v1';

interface PinAttemptState {
  attempts: number;
  lockedUntil: number | null;
}

function readPinGuard(code: string): PinAttemptState {
  try {
    const raw = sessionStorage.getItem(`${PIN_GUARD_STORAGE_KEY}:${code}`);
    if (!raw) return { attempts: 0, lockedUntil: null };
    const parsed = JSON.parse(raw) as Partial<PinAttemptState>;
    return {
      attempts: typeof parsed.attempts === 'number' ? parsed.attempts : 0,
      lockedUntil: typeof parsed.lockedUntil === 'number' ? parsed.lockedUntil : null,
    };
  } catch {
    return { attempts: 0, lockedUntil: null };
  }
}

function writePinGuard(code: string, state: PinAttemptState): void {
  try {
    sessionStorage.setItem(`${PIN_GUARD_STORAGE_KEY}:${code}`, JSON.stringify(state));
  } catch {
    // Ignore storage quota issues
  }
}

function clearPinGuard(code: string): void {
  try {
    sessionStorage.removeItem(`${PIN_GUARD_STORAGE_KEY}:${code}`);
  } catch {
    // Ignore
  }
}

export function TempNoteTool({ initialCode }: TempNoteToolProps) {
  const [mode, setMode] = useState<'create' | 'retrieve'>(initialCode ? 'retrieve' : 'create');

  // Create state
  const [noteText, setNoteText] = useState('');
  const [customCode, setCustomCode] = useState('');
  const [createPin, setCreatePin] = useState('');
  const [showCreatePin, setShowCreatePin] = useState(false);
  const [expiryOption, setExpiryOption] = useState<ExpiryOptionId>('1h');
  const [createdNote, setCreatedNote] = useState<TempNoteRecord | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Retrieve state
  const [lookupCode, setLookupCode] = useState(initialCode || '');
  const [fetchedNote, setFetchedNote] = useState<TempNoteRecord | null>(null);
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [unlockPin, setUnlockPin] = useState('');
  const [showUnlockPin, setShowUnlockPin] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [isVerifyingPin, setIsVerifyingPin] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState<number>(0);

  const [isFetching, setIsFetching] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [expiredNotice, setExpiredNotice] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needsRulesSetup, setNeedsRulesSetup] = useState(false);

  // Live countdown for PIN cooldown
  useEffect(() => {
    if (!fetchedNote || isUnlocked) {
      setCooldownSeconds(0);
      return;
    }

    const syncCooldown = () => {
      const guard = readPinGuard(fetchedNote.code);
      if (guard.lockedUntil && guard.lockedUntil > Date.now()) {
        setCooldownSeconds(Math.ceil((guard.lockedUntil - Date.now()) / 1000));
      } else {
        if (guard.lockedUntil && guard.lockedUntil <= Date.now()) {
          clearPinGuard(fetchedNote.code);
        }
        setCooldownSeconds(0);
      }
    };

    syncCooldown();
    const timer = setInterval(syncCooldown, 500);
    return () => clearInterval(timer);
  }, [fetchedNote, isUnlocked]);

  const fetchByCode = async (rawCode: string) => {
    const clean = rawCode.trim().toUpperCase();
    if (!clean) {
      setError('Enter a note share code first.');
      return;
    }

    setError(null);
    setStatusMessage(null);
    setExpiredNotice(null);
    setPinError(null);
    setUnlockPin('');
    setIsUnlocked(false);
    setNeedsRulesSetup(false);
    setIsFetching(true);

    try {
      const record = await getTempNote(clean);
      if (!record) {
        setFetchedNote(null);
        setError(`No note found for code "${clean}". It may have expired or been deleted.`);
        return;
      }

      // Check expiration before revealing anything (including PIN prompt)
      const expiresAtMs = getTimestampMs(record.expiresAt);
      if (expiresAtMs !== null && Date.now() > expiresAtMs) {
        setFetchedNote(null);
        setIsUnlocked(false);
        setExpiredNotice(
          `Temp note "${record.code}" expired on ${formatTimestamp(record.expiresAt)} and is no longer available.`
        );
        // Clean up expired note from Firestore in background
        deleteTempNote(record.code).catch(() => {});
        return;
      }

      setFetchedNote(record);
      if (!record.hasPin || !record.pinHash) {
        setIsUnlocked(true);
      } else {
        setIsUnlocked(false);
      }
    } catch (err) {
      if (isPermissionDeniedError(err)) setNeedsRulesSetup(true);
      setError(formatFirebaseError(err));
    } finally {
      setIsFetching(false);
    }
  };

  useEffect(() => {
    if (initialCode) {
      setMode('retrieve');
      setLookupCode(initialCode.toUpperCase());
      fetchByCode(initialCode);
    }
  }, [initialCode]);

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusMessage(null);
    setExpiredNotice(null);

    if (!noteText.trim()) {
      setError('Please enter some text, a note, or a code snippet before generating a share code.');
      return;
    }

    const cleanedCustom = customCode.trim().toUpperCase();
    if (cleanedCustom && !/^[A-Z0-9_-]{3,20}$/.test(cleanedCustom)) {
      setError('Custom code must be 3–20 letters, numbers, hyphens, or underscores.');
      return;
    }

    const trimmedPin = createPin.trim();
    if (trimmedPin && !/^\d{4,6}$/.test(trimmedPin)) {
      setError('Optional PIN must be 4 to 6 numeric digits (0–9).');
      return;
    }

    const code = cleanedCustom || generateRandomCode(6, true);
    const chosenExpiry = EXPIRY_OPTIONS.find((opt) => opt.id === expiryOption);
    const expiresAt =
      chosenExpiry && chosenExpiry.durationMs !== null
        ? new Date(Date.now() + chosenExpiry.durationMs)
        : null;

    setIsSaving(true);
    setNeedsRulesSetup(false);
    try {
      const pinHash = trimmedPin ? await hashNotePin(code, trimmedPin) : null;
      const saved = await saveTempNote(code, noteText, {
        pinHash,
        expiresAt,
      });
      setCreatedNote(saved);
      setCreatePin('');
      setStatusMessage(
        trimmedPin
          ? `PIN-protected note saved under code ${saved.code}.`
          : `Note saved under code ${saved.code}.`
      );
    } catch (err) {
      if (isPermissionDeniedError(err)) setNeedsRulesSetup(true);
      setError(formatFirebaseError(err));
    } finally {
      setIsSaving(false);
    }
  };

  const handleUnlockNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fetchedNote || !fetchedNote.pinHash) return;

    // Re-check expiry at unlock time as well
    const expiresAtMs = getTimestampMs(fetchedNote.expiresAt);
    if (expiresAtMs !== null && Date.now() > expiresAtMs) {
      setFetchedNote(null);
      setIsUnlocked(false);
      setExpiredNotice(
        `Temp note "${fetchedNote.code}" has expired and is no longer available.`
      );
      deleteTempNote(fetchedNote.code).catch(() => {});
      return;
    }

    const guard = readPinGuard(fetchedNote.code);
    if (guard.lockedUntil && guard.lockedUntil > Date.now()) {
      const secs = Math.ceil((guard.lockedUntil - Date.now()) / 1000);
      setCooldownSeconds(secs);
      setPinError(`Too many incorrect attempts. Try again in ${secs}s.`);
      return;
    }

    const cleanedPin = unlockPin.trim();
    if (!/^\d{4,6}$/.test(cleanedPin)) {
      setPinError('Enter the 4 to 6 digit numeric PIN.');
      return;
    }

    setPinError(null);
    setIsVerifyingPin(true);
    try {
      const candidateHash = await hashNotePin(fetchedNote.code, cleanedPin);
      if (candidateHash === fetchedNote.pinHash) {
        clearPinGuard(fetchedNote.code);
        setUnlockPin('');
        setCooldownSeconds(0);
        setIsUnlocked(true);
      } else {
        const nextAttempts = guard.attempts + 1;
        if (nextAttempts >= MAX_PIN_ATTEMPTS) {
          const lockedUntil = Date.now() + PIN_COOLDOWN_MS;
          writePinGuard(fetchedNote.code, { attempts: 0, lockedUntil });
          const secs = Math.ceil(PIN_COOLDOWN_MS / 1000);
          setCooldownSeconds(secs);
          setPinError(`Too many incorrect PIN attempts. Paused for ${secs}s.`);
        } else {
          writePinGuard(fetchedNote.code, { attempts: nextAttempts, lockedUntil: null });
          const remaining = MAX_PIN_ATTEMPTS - nextAttempts;
          setPinError(
            `Incorrect PIN. ${remaining} ${remaining === 1 ? 'attempt' : 'attempts'} remaining.`
          );
        }
      }
    } finally {
      setIsVerifyingPin(false);
    }
  };

  const handleDeleteNote = async (code: string, target: 'created' | 'fetched') => {
    setError(null);
    setStatusMessage(null);
    setExpiredNotice(null);
    setNeedsRulesSetup(false);
    setIsDeleting(true);
    try {
      await deleteTempNote(code);
      clearPinGuard(code);
      if (target === 'created') {
        setCreatedNote(null);
        setNoteText('');
        setCustomCode('');
        setCreatePin('');
      } else {
        setFetchedNote(null);
        setLookupCode('');
        setUnlockPin('');
        setIsUnlocked(false);
      }
      setStatusMessage(`Note "${code}" permanently deleted from Firestore.`);
    } catch (err) {
      if (isPermissionDeniedError(err)) setNeedsRulesSetup(true);
      setError(formatFirebaseError(err));
    } finally {
      setIsDeleting(false);
    }
  };

  const getDirectNoteUrl = (code: string) =>
    `${window.location.origin}/?note=${encodeURIComponent(code)}`;

  const fetchedExpiryMs = fetchedNote ? getTimestampMs(fetchedNote.expiresAt) : null;
  const createdExpiryMs = createdNote ? getTimestampMs(createdNote.expiresAt) : null;

  return (
    <div className="space-y-6">
      <div className="inline-flex p-1 bg-slate-200/70 rounded-lg">
        <button
          type="button"
          onClick={() => {
            setError(null);
            setStatusMessage(null);
            setExpiredNotice(null);
            setMode('create');
          }}
          className={cn(
            'inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap',
            mode === 'create'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          )}
        >
          <Send className="w-4 h-4" />
          <span>Share a Note</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setError(null);
            setStatusMessage(null);
            setExpiredNotice(null);
            setMode('retrieve');
          }}
          className={cn(
            'inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap',
            mode === 'retrieve'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          )}
        >
          <Download className="w-4 h-4" />
          <span>Retrieve by Code</span>
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 p-4 rounded-xl bg-red-50 border border-red-200 text-red-900 text-sm"
        >
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {expiredNotice && (
        <div
          role="status"
          className="flex items-start gap-3 p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-sm"
        >
          <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <span>{expiredNotice}</span>
        </div>
      )}

      {needsRulesSetup && <FirestoreRulesNotice />}

      {statusMessage && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm">
          {statusMessage}
        </div>
      )}

      {mode === 'create' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSaveNote}
            className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Write or Paste Text</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Saved in Firestore under a short code with optional PIN lock and expiry.
                </p>
              </div>
              <span className="text-xs font-mono text-slate-400 tabular-nums">
                {noteText.length} chars
              </span>
            </div>

            <textarea
              rows={8}
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder="Paste text, links, meeting notes, or code snippets here..."
              className="w-full p-3 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-600"
            />

            {/* Expiry Selector */}
            <div className="space-y-2">
              <span className="block text-xs font-medium text-slate-700">Expiry</span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-slate-100 rounded-lg">
                {EXPIRY_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setExpiryOption(opt.id)}
                    className={cn(
                      'min-h-[38px] px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap',
                      expiryOption === opt.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Optional Custom Code & Optional PIN */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-6">
                <label htmlFor="note-code" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Custom Code <span className="text-slate-400 font-normal">(optional)</span>
                </label>
                <input
                  id="note-code"
                  type="text"
                  value={customCode}
                  onChange={(e) => setCustomCode(e.target.value.toUpperCase())}
                  placeholder="Auto 6-char code"
                  maxLength={20}
                  className="w-full min-h-[44px] px-3 py-2 text-sm font-mono uppercase bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="sm:col-span-6">
                <label htmlFor="note-pin" className="block text-xs font-medium text-slate-700 mb-1.5">
                  PIN <span className="text-slate-400 font-normal">(optional, 4–6 digits)</span>
                </label>
                <div className="relative flex items-center">
                  <input
                    id="note-pin"
                    type={showCreatePin ? 'text' : 'password'}
                    inputMode="numeric"
                    autoComplete="off"
                    value={createPin}
                    onChange={(e) => setCreatePin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="Leave blank for unlocked"
                    maxLength={6}
                    className="w-full min-h-[44px] pl-3 pr-10 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCreatePin((v) => !v)}
                    aria-label={showCreatePin ? 'Hide PIN' : 'Show PIN'}
                    className="absolute right-1.5 min-w-[34px] min-h-[34px] flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
                  >
                    {showCreatePin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSaving || !noteText.trim()}
              className="w-full inline-flex items-center justify-center gap-2 min-h-[46px] px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <FileText className="w-4 h-4" />
              <span>{isSaving ? 'Saving...' : 'Generate Share Code'}</span>
            </button>
          </form>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Share Details</h3>

            {createdNote ? (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-center space-y-1.5">
                  <p className="text-xs text-slate-500">Your Note Share Code</p>
                  <p className="text-3xl font-mono font-bold tracking-widest text-slate-900">
                    {createdNote.code}
                  </p>
                  <p className="text-xs text-slate-500">
                    Saved {formatTimestamp(createdNote.createdAt)}
                    <span aria-hidden="true"> · </span>
                    {createdNote.hasPin ? 'PIN protected' : 'Unlocked'}
                    <span aria-hidden="true"> · </span>
                    {createdExpiryMs !== null
                      ? formatRemainingTime(createdExpiryMs)
                      : 'No expiry'}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <CopyButton
                    text={createdNote.code}
                    label="Copy Code"
                    variant="primary"
                    className="flex-1"
                  />
                  <CopyButton
                    text={getDirectNoteUrl(createdNote.code)}
                    label="Copy Direct Link"
                    className="flex-1"
                  />
                </div>

                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => handleDeleteNote(createdNote.code, 'created')}
                  className="w-full inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>{isDeleting ? 'Deleting...' : 'Clear & Delete Note from Cloud'}</span>
                </button>
              </div>
            ) : (
              <div className="py-8 text-center text-xs text-slate-500 space-y-1">
                <p>Save a note on the left to receive a short retrieval code.</p>
                <p>Add an optional PIN and expiry window to keep sensitive snippets private.</p>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              fetchByCode(lookupCode);
            }}
            className="flex flex-col sm:flex-row gap-3"
          >
            <input
              type="text"
              value={lookupCode}
              onChange={(e) => setLookupCode(e.target.value.toUpperCase())}
              placeholder="Enter share code (e.g. X7K9P2)"
              className="flex-1 min-h-[44px] px-3.5 py-2 text-sm font-mono uppercase bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
            />
            <button
              type="submit"
              disabled={isFetching || !lookupCode.trim()}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              <Search className="w-4 h-4" />
              <span>{isFetching ? 'Fetching...' : 'Retrieve Note'}</span>
            </button>
          </form>

          {fetchedNote && !isUnlocked && (
            <div className="pt-4 border-t border-slate-100">
              <form
                onSubmit={handleUnlockNote}
                className="max-w-md mx-auto bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-4"
              >
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-700 shrink-0">
                    <Lock className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      This note is PIN-protected
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Code <span className="font-mono font-semibold text-slate-700">{fetchedNote.code}</span>
                      {fetchedExpiryMs !== null && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span>{formatRemainingTime(fetchedExpiryMs)}</span>
                        </>
                      )}
                    </p>
                  </div>
                </div>

                {pinError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-red-900 text-xs"
                  >
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <span>{pinError}</span>
                  </div>
                )}

                <div>
                  <label htmlFor="unlock-pin" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Enter 4–6 Digit PIN
                  </label>
                  <div className="relative flex items-center">
                    <input
                      id="unlock-pin"
                      type={showUnlockPin ? 'text' : 'password'}
                      inputMode="numeric"
                      autoComplete="off"
                      disabled={cooldownSeconds > 0}
                      value={unlockPin}
                      onChange={(e) => setUnlockPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="••••"
                      maxLength={6}
                      className="w-full min-h-[44px] pl-3.5 pr-10 py-2 text-base font-mono tracking-widest bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600 disabled:bg-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => setShowUnlockPin((v) => !v)}
                      aria-label={showUnlockPin ? 'Hide PIN' : 'Show PIN'}
                      className="absolute right-1.5 min-w-[34px] min-h-[34px] flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
                    >
                      {showUnlockPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isVerifyingPin || cooldownSeconds > 0 || unlockPin.length < 4}
                  className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <Unlock className="w-4 h-4" />
                  <span>
                    {cooldownSeconds > 0
                      ? `Paused (${cooldownSeconds}s)`
                      : isVerifyingPin
                        ? 'Verifying...'
                        : 'Unlock Note'}
                  </span>
                </button>
              </form>
            </div>
          )}

          {fetchedNote && isUnlocked && (
            <div className="space-y-3 pt-2 border-t border-slate-100">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-slate-500">
                  <span className="font-mono font-semibold text-slate-900">
                    Code: {fetchedNote.code}
                  </span>
                  <span className="mx-2" aria-hidden="true">
                    ·
                  </span>
                  <span>Created {formatTimestamp(fetchedNote.createdAt)}</span>
                  <span className="mx-2" aria-hidden="true">
                    ·
                  </span>
                  <span>
                    {fetchedExpiryMs !== null
                      ? formatRemainingTime(fetchedExpiryMs)
                      : 'No expiry'}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <CopyButton text={fetchedNote.content} label="Copy Note" variant="primary" />
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={() => handleDeleteNote(fetchedNote.code, 'fetched')}
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 text-sm font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>

              <pre className="w-full p-4 rounded-lg bg-slate-50 border border-slate-200 text-sm font-mono text-slate-900 whitespace-pre-wrap break-words max-h-[400px] overflow-auto">
                {fetchedNote.content}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
