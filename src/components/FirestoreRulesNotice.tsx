import { ExternalLink, ShieldAlert } from 'lucide-react';
import { FIRESTORE_RULES_SNIPPET, firebaseConfig } from '../lib/firebase';
import { CopyButton } from './CopyButton';

export function FirestoreRulesNotice() {
  const consoleUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/rules`;

  return (
    <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 sm:p-5 space-y-3 text-sm text-slate-900">
      <div className="flex items-start gap-3">
        <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-semibold text-amber-950">
            Update Firestore Security Rules in Firebase Console
          </p>
          <p className="text-xs text-amber-900 leading-relaxed">
            Your Firebase project (<span className="font-mono font-semibold">{firebaseConfig.projectId}</span>) is blocking read/write requests on the <span className="font-mono">links</span> and <span className="font-mono">notes</span> collections. Paste the rules below into your Firebase Console and click <strong>Publish</strong>.
          </p>
        </div>
      </div>

      <pre className="p-3 rounded-lg bg-slate-900 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed">
        {FIRESTORE_RULES_SNIPPET}
      </pre>

      <div className="flex flex-wrap items-center gap-2.5">
        <CopyButton text={FIRESTORE_RULES_SNIPPET} label="Copy Rules Snippet" variant="primary" />
        <a
          href={consoleUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 text-sm font-medium text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors whitespace-nowrap"
        >
          <span>Open Firebase Rules Console</span>
          <ExternalLink className="w-4 h-4" />
        </a>
      </div>
    </div>
  );
}
