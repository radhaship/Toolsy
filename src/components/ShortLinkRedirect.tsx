import { useEffect, useState } from 'react';
import { AlertCircle, ArrowLeft, ExternalLink, Loader2 } from 'lucide-react';
import {
  formatFirebaseError,
  getShortLink,
  incrementShortLinkClick,
  type ShortLinkRecord,
} from '../lib/firebase';

interface ShortLinkRedirectProps {
  shortCode: string;
  onBackToApp: () => void;
}

export function ShortLinkRedirect({ shortCode, onBackToApp }: ShortLinkRedirectProps) {
  const [status, setStatus] = useState<'loading' | 'redirecting' | 'not-found' | 'error'>('loading');
  const [record, setRecord] = useState<ShortLinkRecord | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function resolveAndRedirect() {
      try {
        const found = await getShortLink(shortCode);
        if (cancelled) return;

        if (!found || !found.originalUrl) {
          setStatus('not-found');
          return;
        }

        // Validate destination protocol before redirecting
        let safeHref = found.originalUrl;
        try {
          const parsed = new URL(found.originalUrl);
          if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            throw new Error('Unsafe redirect protocol blocked.');
          }
          safeHref = parsed.href;
        } catch {
          setErrorMessage('The stored destination URL is invalid.');
          setStatus('error');
          return;
        }

        setRecord({ ...found, originalUrl: safeHref });
        setStatus('redirecting');

        try {
          await incrementShortLinkClick(shortCode);
        } catch {
          // Proceed with redirect even if click increment is blocked by rules
        }

        if (!cancelled) {
          window.location.replace(safeHref);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(formatFirebaseError(err));
          setStatus('error');
        }
      }
    }

    resolveAndRedirect();
    return () => {
      cancelled = true;
    };
  }, [shortCode]);

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 space-y-5 text-center">
        {status === 'loading' && (
          <>
            <Loader2 className="w-8 h-8 text-blue-600 animate-spin mx-auto" />
            <div>
              <h1 className="text-lg font-semibold text-slate-900">Resolving Short Link</h1>
              <p className="text-sm text-slate-500 mt-1 font-mono">/s/{shortCode}</p>
            </div>
          </>
        )}

        {status === 'redirecting' && record && (
          <>
            <Loader2 className="w-8 h-8 text-blue-600 animate-spin mx-auto" />
            <div className="space-y-1.5">
              <h1 className="text-lg font-semibold text-slate-900">Redirecting...</h1>
              <p className="text-xs text-slate-500 break-all">{record.originalUrl}</p>
            </div>
            <a
              href={record.originalUrl}
              className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
            >
              <span>Continue Now</span>
              <ExternalLink className="w-4 h-4" />
            </a>
          </>
        )}

        {status === 'not-found' && (
          <>
            <div className="w-11 h-11 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 mx-auto">
              <AlertCircle className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h1 className="text-lg font-semibold text-slate-900">Short Link Not Found</h1>
              <p className="text-sm text-slate-500">
                No destination is registered for <span className="font-mono">/s/{shortCode}</span>.
              </p>
            </div>
            <button
              type="button"
              onClick={onBackToApp}
              className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Open Toolsy Dashboard</span>
            </button>
          </>
        )}

        {status === 'error' && (
          <>
            <div className="w-11 h-11 rounded-xl bg-red-50 border border-red-200 flex items-center justify-center text-red-700 mx-auto">
              <AlertCircle className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h1 className="text-lg font-semibold text-slate-900">Redirect Error</h1>
              <p className="text-sm text-slate-600">{errorMessage}</p>
            </div>
            <button
              type="button"
              onClick={onBackToApp}
              className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Open Toolsy Dashboard</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
}
