import { useMemo, useState } from 'react';
import { ExternalLink, MessageCircle } from 'lucide-react';
import { CopyButton } from '../CopyButton';

const COUNTRY_PRESETS = [
  { label: 'India (+91)', code: '+91' },
  { label: 'United States (+1)', code: '+1' },
  { label: 'United Kingdom (+44)', code: '+44' },
  { label: 'UAE (+971)', code: '+971' },
  { label: 'Singapore (+65)', code: '+65' },
  { label: 'Australia (+61)', code: '+61' },
];

const MESSAGE_TEMPLATES = [
  'Hello! I am reaching out regarding...',
  'Hi, sharing the document link with you:',
  'Good morning, is this a good time to connect?',
];

export function WhatsAppTool() {
  const [countryCode, setCountryCode] = useState('+91');
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');

  const { cleanNumber, waUrl, isValid } = useMemo(() => {
    const ccDigits = countryCode.replace(/\D/g, '');
    const phoneDigits = phone.replace(/\D/g, '').replace(/^0+/, '');
    const combined = `${ccDigits}${phoneDigits}`;
    const valid = ccDigits.length >= 1 && phoneDigits.length >= 6 && combined.length <= 15;
    const base = `https://wa.me/${combined}`;
    const trimmedMsg = message.trim();
    const url = trimmedMsg ? `${base}?text=${encodeURIComponent(trimmedMsg)}` : base;
    return { cleanNumber: combined, waUrl: url, isValid: valid };
  }, [countryCode, phone, message]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Compose WhatsApp Message</h2>
          <p className="text-xs text-slate-500 mt-1">
            Message any WhatsApp number directly without saving it to your phone contacts.
          </p>
        </div>

        <div className="space-y-2">
          <span className="block text-xs font-medium text-slate-700">Quick Country Codes</span>
          <div className="flex flex-wrap gap-1.5">
            {COUNTRY_PRESETS.map((preset) => (
              <button
                key={preset.code}
                type="button"
                onClick={() => setCountryCode(preset.code)}
                className={`min-h-[36px] px-2.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                  countryCode === preset.code
                    ? 'border-blue-600 bg-blue-50 text-blue-800'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-4">
            <label htmlFor="wa-cc" className="block text-xs font-medium text-slate-700 mb-1.5">
              Country Code
            </label>
            <input
              id="wa-cc"
              type="text"
              value={countryCode}
              onChange={(e) => setCountryCode(e.target.value)}
              placeholder="+91"
              className="w-full min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>
          <div className="sm:col-span-8">
            <label htmlFor="wa-phone" className="block text-xs font-medium text-slate-700 mb-1.5">
              Phone Number
            </label>
            <input
              id="wa-phone"
              type="tel"
              inputMode="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="98765 43210"
              className="w-full min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label htmlFor="wa-msg" className="block text-xs font-medium text-slate-700">
              Pre-filled Message <span className="text-slate-400 font-normal">(optional)</span>
            </label>
            <span className="text-[11px] font-mono text-slate-400 tabular-nums">
              {message.length} chars
            </span>
          </div>
          <textarea
            id="wa-msg"
            rows={4}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Write an optional greeting or note..."
            className="w-full p-3 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
          />
          <div className="flex flex-wrap gap-1.5 pt-1">
            {MESSAGE_TEMPLATES.map((tpl) => (
              <button
                key={tpl}
                type="button"
                onClick={() => setMessage(tpl)}
                className="text-[11px] px-2.5 py-1.5 rounded-md bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-600 cursor-pointer transition-colors"
              >
                {tpl}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Direct Chat Link</h2>
          <p className="text-xs text-slate-500 mt-1">
            Verify the formatted number and launch WhatsApp in one tap.
          </p>
        </div>

        <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-500">Target Number</span>
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {cleanNumber ? `+${cleanNumber}` : 'Not entered'}
            </span>
          </div>
          <div className="pt-2 border-t border-slate-200/70">
            <span className="block text-[11px] text-slate-500 mb-1">Generated wa.me URL</span>
            <p className="text-xs font-mono text-slate-800 break-all">
              {isValid ? waUrl : 'Enter a valid country code and phone number (min 6 digits).'}
            </p>
          </div>
        </div>

        <div className="space-y-2.5">
          {isValid ? (
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full inline-flex items-center justify-center gap-2 min-h-[46px] px-4 py-2.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Open in WhatsApp</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          ) : (
            <button
              type="button"
              disabled
              className="w-full inline-flex items-center justify-center gap-2 min-h-[46px] px-4 py-2.5 text-sm font-semibold text-white bg-slate-300 rounded-lg cursor-not-allowed"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Enter Phone Number to Open</span>
            </button>
          )}

          <CopyButton
            text={isValid ? waUrl : ''}
            disabled={!isValid}
            label="Copy WhatsApp Link"
            className="w-full"
          />
        </div>
      </div>
    </div>
  );
}
