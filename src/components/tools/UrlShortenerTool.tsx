import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ExternalLink,
  Link2,
  MousePointerClick,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  createShortLink,
  formatFirebaseError,
  getShortLink,
  isPermissionDeniedError,
  type ShortLinkRecord,
} from '../../lib/firebase';
import { formatTimestamp, generateRandomCode } from '../../lib/utils';
import { CopyButton } from '../CopyButton';
import { FirestoreRulesNotice } from '../FirestoreRulesNotice';

const RECENT_LINKS_KEY = 'toolsy_recent_short_codes_v1';

function normalizeUrlInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      parsed.hostname.includes('.')
    );
  } catch {
    return false;
  }
}

export function UrlShortenerTool() {
  const [longUrl, setLongUrl] = useState('');
  const [customSlug, setCustomSlug] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsRulesSetup, setNeedsRulesSetup] = useState(false);
  const [activeLink, setActiveLink] = useState<ShortLinkRecord | null>(null);
  const [recentLinks, setRecentLinks] = useState<ShortLinkRecord[]>([]);

  const loadRecentCodes = (): string[] => {
    try {
      const raw = localStorage.getItem(RECENT_LINKS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
    } catch {
      return [];
    }
  };

  const saveRecentCode = (code: string) => {
    const existing = loadRecentCodes().filter((c) => c !== code);
    const updated = [code, ...existing].slice(0, 12);
    localStorage.setItem(RECENT_LINKS_KEY, JSON.stringify(updated));
  };

  const refreshRecentLinks = async () => {
    const codes = loadRecentCodes();
    if (codes.length === 0) {
      setRecentLinks([]);
      return;
    }
    setIsRefreshing(true);
    try {
      const results = await Promise.all(
        codes.map(async (c) => {
          try {
            return await getShortLink(c);
          } catch {
            return null;
          }
        })
      );
      const valid = results.filter((r): r is ShortLinkRecord => r !== null);
      setRecentLinks(valid);
      if (activeLink) {
        const updatedActive = valid.find((v) => v.shortCode === activeLink.shortCode);
        if (updatedActive) setActiveLink(updatedActive);
      }
    } finally {
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    refreshRecentLinks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const normalized = normalizeUrlInput(longUrl);
    if (!normalized || !isValidHttpUrl(normalized)) {
      setError('Please enter a valid web URL (e.g. https://example.com/article).');
      return;
    }

    const cleanedSlug = customSlug.trim();
    if (cleanedSlug) {
      if (!/^[a-zA-Z0-9_-]{3,32}$/.test(cleanedSlug)) {
        setError('Custom slug must be 3–32 characters using only letters, numbers, hyphens, or underscores.');
        return;
      }
    }

    const shortCode = cleanedSlug || generateRandomCode(6);
    setIsCreating(true);
    setNeedsRulesSetup(false);

    try {
      const created = await createShortLink(shortCode, normalized);
      setActiveLink(created);
      saveRecentCode(created.shortCode);
      setRecentLinks((prev) => [created, ...prev.filter((p) => p.shortCode !== created.shortCode)]);
      setLongUrl('');
      setCustomSlug('');
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        setNeedsRulesSetup(true);
      }
      setError(formatFirebaseError(err));
    } finally {
      setIsCreating(false);
    }
  };

  const getShareUrl = (code: string) => `${window.location.origin}/s/${code}`;

  const removeFromLocalHistory = (code: string) => {
    const updated = loadRecentCodes().filter((c) => c !== code);
    localStorage.setItem(RECENT_LINKS_KEY, JSON.stringify(updated));
    setRecentLinks((prev) => prev.filter((item) => item.shortCode !== code));
    if (activeLink?.shortCode === code) setActiveLink(null);
  };

  return (
    <div className="space-y-6">
      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 p-4 rounded-xl bg-red-50 border border-red-200 text-red-900 text-sm"
        >
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {needsRulesSetup && <FirestoreRulesNotice />}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Form Card */}
        <form
          onSubmit={handleCreate}
          className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-900">Shorten a Long URL</h2>
            <p className="text-xs text-slate-500 mt-1">
              Links and click counts are stored in Firestore so short URLs work across devices.
            </p>
          </div>

          <div>
            <label htmlFor="long-url" className="block text-xs font-medium text-slate-700 mb-1.5">
              Destination URL
            </label>
            <input
              id="long-url"
              type="text"
              value={longUrl}
              onChange={(e) => setLongUrl(e.target.value)}
              placeholder="https://example.com/very/long/path?utm_source=campaign"
              className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>

          <div>
            <label htmlFor="custom-slug" className="block text-xs font-medium text-slate-700 mb-1.5">
              Custom Short Code <span className="text-slate-400 font-normal">(optional)</span>
            </label>
            <div className="flex items-center border border-slate-200 rounded-lg overflow-hidden focus-within:border-blue-600 bg-white">
              <span className="px-3 py-2.5 text-xs font-mono text-slate-500 bg-slate-50 border-r border-slate-200 shrink-0">
                /s/
              </span>
              <input
                id="custom-slug"
                type="text"
                value={customSlug}
                onChange={(e) => setCustomSlug(e.target.value)}
                placeholder="leave blank to auto-generate"
                maxLength={32}
                className="w-full min-h-[42px] px-3 py-2 text-sm font-mono bg-white focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isCreating}
            className="w-full inline-flex items-center justify-center gap-2 min-h-[46px] px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Link2 className="w-4 h-4" />
            <span>{isCreating ? 'Creating Short Link...' : 'Create Short Link'}</span>
          </button>
        </form>

        {/* Result & Recent Links */}
        <div className="lg:col-span-6 space-y-5">
          {activeLink && (
            <div className="bg-white border border-blue-200 rounded-xl p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-blue-700">Short Link Ready</span>
                <span className="inline-flex items-center gap-1.5 text-xs font-mono text-slate-600 tabular-nums">
                  <MousePointerClick className="w-3.5 h-3.5 text-slate-400" />
                  {activeLink.clicks} {activeLink.clicks === 1 ? 'click' : 'clicks'}
                </span>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 break-all">
                <p className="text-sm font-mono font-medium text-slate-900">
                  {getShareUrl(activeLink.shortCode)}
                </p>
                <p className="text-xs text-slate-500 truncate mt-1">
                  Redirects to: {activeLink.originalUrl}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <CopyButton
                  text={getShareUrl(activeLink.shortCode)}
                  label="Copy Short Link"
                  variant="primary"
                  className="flex-1"
                />
                <a
                  href={getShareUrl(activeLink.shortCode)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>Open</span>
                </a>
              </div>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">Your Recent Links</h3>
              <button
                type="button"
                onClick={refreshRecentLinks}
                disabled={isRefreshing}
                className="inline-flex items-center gap-1.5 min-h-[34px] px-2.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                <span>Refresh Clicks</span>
              </button>
            </div>

            {recentLinks.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                No recent short links on this browser yet. Create one on the left to track clicks.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {recentLinks.map((item) => {
                  const fullShort = getShareUrl(item.shortCode);
                  return (
                    <li key={item.shortCode} className="py-3 first:pt-1 last:pb-1 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <a
                          href={fullShort}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sm font-mono font-medium text-blue-700 hover:underline truncate"
                        >
                          /s/{item.shortCode}
                        </a>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-xs font-mono text-slate-600 tabular-nums">
                            {item.clicks} {item.clicks === 1 ? 'click' : 'clicks'}
                          </span>
                          <CopyButton text={fullShort} label="Copy" className="min-h-[32px] px-2.5 text-xs" />
                          <button
                            type="button"
                            onClick={() => removeFromLocalHistory(item.shortCode)}
                            aria-label="Hide from history"
                            className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <p className="text-xs text-slate-500 truncate">
                        {item.originalUrl} · {formatTimestamp(item.createdAt)}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
