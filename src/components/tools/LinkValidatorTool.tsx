import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Globe,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { cn } from '../../lib/utils';

type LinkStatus = 'Safe' | 'Warning' | 'Invalid';

interface ValidationResult {
  raw: string;
  normalized: string;
  status: LinkStatus;
  protocol: string;
  hostname: string;
  reachability: string;
  reasons: string[];
}

const SUSPICIOUS_TLDS = new Set([
  'zip',
  'mov',
  'tk',
  'ml',
  'ga',
  'cf',
  'gq',
  'top',
  'xyz',
  'click',
  'work',
]);

const PHISHING_KEYWORDS = [
  'login',
  'verify',
  'update-account',
  'secure-login',
  'signin',
  'webscr',
  'banking',
  'wallet-connect',
  'confirm-identity',
  'password-reset',
];

function isIpHostname(host: string): boolean {
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return true;
  if (host.startsWith('[') && host.endsWith(']')) return true;
  return false;
}

async function checkReachability(url: string): Promise<string> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  try {
    await fetch(url, {
      method: 'HEAD',
      mode: 'no-cors',
      cache: 'no-store',
      signal: controller.signal,
    });
    return 'Reachable (host responded)';
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return 'Timed out after 4.5s';
    }
    if (window.location.protocol === 'https:' && url.startsWith('http://')) {
      return 'Blocked by browser mixed-content policy (HTTP on HTTPS page)';
    }
    return 'Unreachable or blocked by browser CORS/network policy';
  } finally {
    clearTimeout(timeout);
  }
}

async function inspectUrl(rawInput: string): Promise<ValidationResult> {
  const raw = rawInput.trim();
  const reasons: string[] = [];

  if (!raw) {
    return {
      raw,
      normalized: '',
      status: 'Invalid',
      protocol: 'None',
      hostname: '-',
      reachability: 'Not checked',
      reasons: ['Empty URL entry.'],
    };
  }

  if (/\s/.test(raw)) {
    return {
      raw,
      normalized: raw,
      status: 'Invalid',
      protocol: 'Unknown',
      hostname: '-',
      reachability: 'Not checked',
      reasons: ['URL contains whitespace characters.'],
    };
  }

  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw);
  const candidate = hasScheme ? raw : `https://${raw}`;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return {
      raw,
      normalized: raw,
      status: 'Invalid',
      protocol: 'Invalid',
      hostname: '-',
      reachability: 'Not checked',
      reasons: ['Malformed URL syntax.'],
    };
  }

  const protocol = parsed.protocol.replace(':', '').toLowerCase();
  const hostname = parsed.hostname.toLowerCase();

  if (!['http', 'https'].includes(protocol)) {
    return {
      raw,
      normalized: parsed.href,
      status: 'Invalid',
      protocol,
      hostname: hostname || '-',
      reachability: 'Blocked (unsafe scheme)',
      reasons: [`Unsafe or unsupported protocol "${protocol}:". Only http:// and https:// are valid web links.`],
    };
  }

  if (!hostname || (!hostname.includes('.') && hostname !== 'localhost')) {
    return {
      raw,
      normalized: parsed.href,
      status: 'Invalid',
      protocol,
      hostname: hostname || '-',
      reachability: 'Not checked',
      reasons: ['Hostname is missing a valid domain extension.'],
    };
  }

  let warningCount = 0;

  if (!hasScheme) {
    reasons.push('No protocol specified; assumed https:// for inspection.');
    warningCount++;
  }

  if (protocol === 'http') {
    reasons.push('Uses unencrypted HTTP instead of HTTPS.');
    warningCount++;
  }

  if (parsed.username || parsed.password || raw.includes('@')) {
    reasons.push('Contains embedded credentials or "@" symbol, often used in URL spoofing.');
    warningCount++;
  }

  if (isIpHostname(hostname)) {
    reasons.push('Points directly to an IP address rather than a registered domain name.');
    warningCount++;
  }

  if (hostname.includes('xn--')) {
    reasons.push('Uses Punycode (xn--), which can indicate an IDN lookalike domain.');
    warningCount++;
  }

  const labels = hostname.split('.');
  if (labels.length > 4) {
    reasons.push(`Deep subdomain chain (${labels.length} levels) may mask the true root domain.`);
    warningCount++;
  }

  const tld = labels[labels.length - 1];
  if (SUSPICIOUS_TLDS.has(tld)) {
    reasons.push(`Top-level domain ".${tld}" is frequently associated with spam or phishing campaigns.`);
    warningCount++;
  }

  const lowerFull = parsed.href.toLowerCase();
  const matchedKeywords = PHISHING_KEYWORDS.filter((kw) => lowerFull.includes(kw));
  if (matchedKeywords.length > 0 && (hostname.split('-').length >= 3 || SUSPICIOUS_TLDS.has(tld))) {
    reasons.push(`Contains sensitive credential phrasing (${matchedKeywords.join(', ')}) on a suspicious domain pattern.`);
    warningCount++;
  }

  if (parsed.href.length > 220 && /%[0-9a-f]{2}/i.test(parsed.href)) {
    reasons.push('Unusually long URL with heavy percent-encoding.');
    warningCount++;
  }

  const reachability = await checkReachability(parsed.href);
  if (reachability.startsWith('Timed out') || reachability.startsWith('Unreachable')) {
    reasons.push(reachability);
    warningCount++;
  }

  if (reasons.length === 0) {
    reasons.push('Valid syntax, HTTPS encryption, clean domain structure, and host responded.');
  }

  const status: LinkStatus = warningCount > 0 ? 'Warning' : 'Safe';

  return {
    raw,
    normalized: parsed.href,
    status,
    protocol: protocol.toUpperCase(),
    hostname,
    reachability,
    reasons,
  };
}

export function LinkValidatorTool() {
  const [input, setInput] = useState(
    'https://developer.mozilla.org/en-US/docs/Web/API\nhttp://example.com\nhttps://secure-login-verify.example.tk/auth'
  );
  const [results, setResults] = useState<ValidationResult[]>([]);
  const [isChecking, setIsChecking] = useState(false);

  const handleValidate = async (e: React.FormEvent) => {
    e.preventDefault();
    const lines = input
      .split(/\n+/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length === 0) {
      setResults([]);
      return;
    }

    setIsChecking(true);
    try {
      const checked = await Promise.all(lines.map((line) => inspectUrl(line)));
      setResults(checked);
    } finally {
      setIsChecking(false);
    }
  };

  const counts = {
    safe: results.filter((r) => r.status === 'Safe').length,
    warning: results.filter((r) => r.status === 'Warning').length,
    invalid: results.filter((r) => r.status === 'Invalid').length,
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleValidate}
        className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Inspect One or Multiple URLs</h2>
            <p className="text-xs text-slate-500 mt-1">
              Paste one URL per line to check syntax, HTTPS protocol, phishing heuristics, and reachability.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setInput('');
              setResults([]);
            }}
            className="text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            Clear input
          </button>
        </div>

        <textarea
          rows={5}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="https://example.com&#10;http://unsecured-site.org&#10;nota-valid-url"
          className="w-full p-3 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-600"
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-slate-500">
            Note: Browsers restrict cross-origin status codes (CORS), so reachability checks verify host connectivity where allowed.
          </span>
          <button
            type="submit"
            disabled={isChecking || !input.trim()}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
          >
            {isChecking ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <ShieldCheck className="w-4 h-4" />
            )}
            <span>{isChecking ? 'Inspecting URLs...' : 'Validate Links'}</span>
          </button>
        </div>
      </form>

      {results.length > 0 && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 tabular-nums px-1">
            <span className="font-semibold text-slate-900">{results.length} URLs checked</span>
            <span aria-hidden="true">·</span>
            <span className="text-emerald-700 font-medium">{counts.safe} Safe</span>
            <span aria-hidden="true">·</span>
            <span className="text-amber-700 font-medium">{counts.warning} Warning</span>
            <span aria-hidden="true">·</span>
            <span className="text-red-700 font-medium">{counts.invalid} Invalid</span>
          </div>

          <div className="space-y-3">
            {results.map((item, idx) => (
              <div
                key={`${item.raw}-${idx}`}
                className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-mono font-medium text-slate-900 break-all">
                      {item.raw}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1">
                      <span className="inline-flex items-center gap-1">
                        <Globe className="w-3.5 h-3.5" />
                        {item.hostname}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>Protocol: {item.protocol}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.reachability}</span>
                    </div>
                  </div>

                  {/* Explicit text + icon status indicator (never color alone) */}
                  <span
                    className={cn(
                      'inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md border shrink-0',
                      item.status === 'Safe' && 'bg-emerald-50 text-emerald-800 border-emerald-200',
                      item.status === 'Warning' && 'bg-amber-50 text-amber-800 border-amber-200',
                      item.status === 'Invalid' && 'bg-red-50 text-red-800 border-red-200'
                    )}
                  >
                    {item.status === 'Safe' && <CheckCircle2 className="w-3.5 h-3.5" />}
                    {item.status === 'Warning' && <AlertTriangle className="w-3.5 h-3.5" />}
                    {item.status === 'Invalid' && <XCircle className="w-3.5 h-3.5" />}
                    <span>{item.status}</span>
                  </span>
                </div>

                <ul className="space-y-1 pt-2 border-t border-slate-100">
                  {item.reasons.map((reason, rIdx) => (
                    <li
                      key={rIdx}
                      className="flex items-start gap-2 text-xs text-slate-700 leading-relaxed"
                    >
                      <ShieldAlert className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                      <span>{reason}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
