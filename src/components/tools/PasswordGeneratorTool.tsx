import { useCallback, useEffect, useState } from 'react';
import { KeyRound, RefreshCw, Shield } from 'lucide-react';
import { cn } from '../../lib/utils';
import { CopyButton } from '../CopyButton';

type GeneratorMode = 'password' | 'pin';

const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const LOWER = 'abcdefghijklmnopqrstuvwxyz';
const NUMBERS = '0123456789';
const SYMBOLS = '!@#$%^&*()-_=+[]{};:,.<>?';

const AMBIGUOUS = new Set(['0', 'O', '1', 'l', 'I']);

function secureRandomInt(max: number): number {
  const array = new Uint32Array(1);
  const limit = Math.floor(0xffffffff / max) * max;
  let value = 0;
  do {
    window.crypto.getRandomValues(array);
    value = array[0];
  } while (value >= limit);
  return value % max;
}

function shuffleChars(chars: string[]): string[] {
  for (let i = chars.length - 1; i > 0; i--) {
    const j = secureRandomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars;
}

export function PasswordGeneratorTool() {
  const [mode, setMode] = useState<GeneratorMode>('password');
  const [pwLength, setPwLength] = useState<number>(16);
  const [pinLength, setPinLength] = useState<number>(6);

  const [useUpper, setUseUpper] = useState(true);
  const [useLower, setUseLower] = useState(true);
  const [useNumbers, setUseNumbers] = useState(true);
  const [useSymbols, setUseSymbols] = useState(true);
  const [excludeAmbiguous, setExcludeAmbiguous] = useState(false);

  const [generated, setGenerated] = useState('');
  const [history, setHistory] = useState<string[]>([]);

  const generateValue = useCallback(() => {
    if (mode === 'pin') {
      const digits: string[] = [];
      for (let i = 0; i < pinLength; i++) {
        digits.push(NUMBERS[secureRandomInt(NUMBERS.length)]);
      }
      const value = digits.join('');
      setGenerated(value);
      setHistory((prev) => [value, ...prev.filter((v) => v !== value)].slice(0, 6));
      return;
    }

    const filterSet = (str: string) =>
      excludeAmbiguous ? [...str].filter((c) => !AMBIGUOUS.has(c)).join('') : str;

    const activePools: string[] = [];
    if (useUpper) activePools.push(filterSet(UPPER));
    if (useLower) activePools.push(filterSet(LOWER));
    if (useNumbers) activePools.push(filterSet(NUMBERS));
    if (useSymbols) activePools.push(SYMBOLS);

    if (activePools.length === 0) {
      activePools.push(filterSet(LOWER));
    }

    const combinedPool = activePools.join('');
    const chars: string[] = [];

    // Guarantee at least 1 character from each selected character class
    for (const pool of activePools) {
      if (chars.length < pwLength) {
        chars.push(pool[secureRandomInt(pool.length)]);
      }
    }

    while (chars.length < pwLength) {
      chars.push(combinedPool[secureRandomInt(combinedPool.length)]);
    }

    const finalValue = shuffleChars(chars).join('');
    setGenerated(finalValue);
    setHistory((prev) => [finalValue, ...prev.filter((v) => v !== finalValue)].slice(0, 6));
  }, [mode, pwLength, pinLength, useUpper, useLower, useNumbers, useSymbols, excludeAmbiguous]);

  useEffect(() => {
    generateValue();
  }, [generateValue]);

  // Calculate cryptographic entropy in bits
  const entropyBits = (() => {
    if (mode === 'pin') {
      return Math.round(pinLength * Math.log2(10));
    }
    let poolSize = 0;
    if (useUpper) poolSize += excludeAmbiguous ? 24 : 26;
    if (useLower) poolSize += excludeAmbiguous ? 24 : 26;
    if (useNumbers) poolSize += excludeAmbiguous ? 8 : 10;
    if (useSymbols) poolSize += SYMBOLS.length;
    if (poolSize === 0) poolSize = 26;
    return Math.round(pwLength * Math.log2(poolSize));
  })();

  const strength = (() => {
    if (entropyBits < 36) {
      return { label: 'Weak', barPct: 25, color: 'bg-red-500', text: 'text-red-700' };
    }
    if (entropyBits < 60) {
      return { label: 'Fair', barPct: 50, color: 'bg-amber-500', text: 'text-amber-700' };
    }
    if (entropyBits < 85) {
      return { label: 'Strong', barPct: 78, color: 'bg-blue-600', text: 'text-blue-700' };
    }
    return { label: 'Very Strong', barPct: 100, color: 'bg-emerald-600', text: 'text-emerald-700' };
  })();

  const activeCount = [useUpper, useLower, useNumbers, useSymbols].filter(Boolean).length;

  const toggleOption = (current: boolean, setter: (v: boolean) => void) => {
    if (current && activeCount <= 1) return;
    setter(!current);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setMode('password')}
              className={cn(
                'min-h-[38px] px-4 text-xs font-medium rounded-md transition-colors cursor-pointer',
                mode === 'password'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              )}
            >
              Password
            </button>
            <button
              type="button"
              onClick={() => setMode('pin')}
              className={cn(
                'min-h-[38px] px-4 text-xs font-medium rounded-md transition-colors cursor-pointer',
                mode === 'pin'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              )}
            >
              Numeric PIN
            </button>
          </div>

          <span className="text-xs text-slate-500">Generated locally with Web Crypto API</span>
        </div>

        {/* Output Display Box */}
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-lg sm:text-xl font-mono font-semibold text-slate-900 break-all tracking-tight select-all">
              {generated}
            </p>
          </div>

          {/* Strength Meter */}
          <div className="space-y-1.5">
            <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
              <div
                className={cn('h-full transition-all duration-200', strength.color)}
                style={{ width: `${strength.barPct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className={cn('inline-flex items-center gap-1.5 font-semibold', strength.text)}>
                <Shield className="w-3.5 h-3.5" />
                {strength.label}
              </span>
              <span className="font-mono text-slate-500 tabular-nums">{entropyBits} bits entropy</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <CopyButton
            text={generated}
            label={mode === 'pin' ? 'Copy PIN' : 'Copy Password'}
            variant="primary"
            className="flex-1 min-h-[44px]"
          />
          <button
            type="button"
            onClick={generateValue}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Regenerate</span>
          </button>
        </div>

        {/* Configuration */}
        {mode === 'password' ? (
          <div className="space-y-4 pt-2 border-t border-slate-100">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="pw-len" className="font-medium text-slate-700">
                  Password Length
                </label>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {pwLength} characters
                </span>
              </div>
              <input
                id="pw-len"
                type="range"
                min={8}
                max={64}
                value={pwLength}
                onChange={(e) => setPwLength(Number(e.target.value))}
                className="w-full"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {[
                { label: 'Uppercase (A–Z)', checked: useUpper, onChange: () => toggleOption(useUpper, setUseUpper) },
                { label: 'Lowercase (a–z)', checked: useLower, onChange: () => toggleOption(useLower, setUseLower) },
                { label: 'Numbers (0–9)', checked: useNumbers, onChange: () => toggleOption(useNumbers, setUseNumbers) },
                { label: 'Symbols (!@#$%)', checked: useSymbols, onChange: () => toggleOption(useSymbols, setUseSymbols) },
              ].map((opt) => (
                <label
                  key={opt.label}
                  className="flex items-center justify-between gap-2 min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer"
                >
                  <span className="text-xs font-medium text-slate-700">{opt.label}</span>
                  <input
                    type="checkbox"
                    checked={opt.checked}
                    onChange={opt.onChange}
                    className="w-4 h-4 accent-blue-600 rounded cursor-pointer"
                  />
                </label>
              ))}
            </div>

            <label className="flex items-center justify-between gap-2 min-h-[44px] px-3 py-2 rounded-lg border border-slate-200 bg-slate-50/70 cursor-pointer">
              <div>
                <span className="block text-xs font-medium text-slate-800">
                  Exclude Ambiguous Characters
                </span>
                <span className="block text-[11px] text-slate-500">
                  Avoids lookalike characters (0, O, 1, l, I)
                </span>
              </div>
              <input
                type="checkbox"
                checked={excludeAmbiguous}
                onChange={(e) => setExcludeAmbiguous(e.target.checked)}
                className="w-4 h-4 accent-blue-600 rounded cursor-pointer"
              />
            </label>
          </div>
        ) : (
          <div className="space-y-4 pt-2 border-t border-slate-100">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="pin-len" className="font-medium text-slate-700">
                  PIN Length
                </label>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {pinLength} digits
                </span>
              </div>
              <input
                id="pin-len"
                type="range"
                min={4}
                max={16}
                value={pinLength}
                onChange={(e) => setPinLength(Number(e.target.value))}
                className="w-full"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              {[4, 6, 8, 10, 12].map((len) => (
                <button
                  key={len}
                  type="button"
                  onClick={() => setPinLength(len)}
                  className={cn(
                    'min-h-[38px] px-3.5 text-xs font-mono font-medium rounded-lg border cursor-pointer',
                    pinLength === len
                      ? 'border-blue-600 bg-blue-50 text-blue-800'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  )}
                >
                  {len} digits
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Session History */}
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-slate-500" />
            <h3 className="text-sm font-semibold text-slate-900">Session History</h3>
          </div>
          {history.length > 0 && (
            <button
              type="button"
              onClick={() => setHistory([])}
              className="text-xs text-slate-500 hover:text-red-600 cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>
        <p className="text-xs text-slate-500">
          Kept in temporary browser memory only and cleared on reload.
        </p>

        {history.length === 0 ? (
          <p className="text-xs text-slate-400 py-6 text-center">No recent items generated.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {history.map((item, idx) => (
              <li key={`${item}-${idx}`} className="py-2.5 flex items-center justify-between gap-2">
                <span className="text-xs font-mono text-slate-800 truncate">{item}</span>
                <CopyButton text={item} label="Copy" className="min-h-[32px] px-2.5 text-xs" />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
