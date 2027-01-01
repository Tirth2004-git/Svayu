import { ExternalLink, Loader2, RotateCcw, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '../../lib/api';

interface Numbers {
  requests: number;
  successful: number;
  failed: number;
  inputTokens: number;
  outputTokens: number;
  averageMs: number | null;
  costUsd: number;
  withoutCost: number;
}
interface AiUsage {
  days: number;
  keyConfigured: boolean;
  configuredModels: { text: string; speech: string };
  pricesCheckedOn: string;
  totals: Numbers;
  models: Array<Numbers & { model: string }>;
  failures: Array<{ category: string; requests: number; lastAt: string }>;
  recent: Array<{
    at: string;
    model: string;
    ok: boolean;
    ms: number;
    inputTokens?: number;
    outputTokens?: number;
    costUsd?: number;
  }>;
}

const PERIODS = [
  [1, 'Last 24 hours'],
  [7, 'Last 7 days'],
  [30, 'Last 30 days'],
  [90, 'Last 90 days'],
] as const;

const REASONS: Record<string, [reason: string, whatToDo: string]> = {
  quota: ['Google quota exceeded', 'See your limits in AI Studio. A higher usage tier raises them.'],
  billing: ['Billing not active', 'Check the prepaid credit, spending cap and billing account. Also check that the Gemini API is enabled for the project.'],
  invalid_key: ['Invalid API key', 'Create a new key in AI Studio, replace GEMINI_API_KEY on the server and restart it.'],
  permission: ['Key has no permission', 'Check the restrictions of the key: it must allow the Gemini API.'],
  model_unavailable: ['Model not available', 'Google does not offer this model to the project. The models are set in server/gemini/config.ts.'],
  server_error: ['Google service problem', 'Usually passes by itself. See the Gemini API status page.'],
  network: ['Google could not be reached', "Check the server's internet connection."],
  timeout: ['No answer in time', 'If it happens often, raise GEMINI_REQUEST_TIMEOUT_MS.'],
  request_refused: ['Request refused by Google', 'Often a file that cannot be read.'],
  unknown: ['Unexpected error', 'Look for ai_request in the server log.'],
};

const LINKS = [
  ['Usage and limits', 'https://aistudio.google.com/usage'],
  ['Spending and caps', 'https://aistudio.google.com/spend'],
  ['Billing', 'https://aistudio.google.com/billing'],
  ['Google Cloud billing', 'https://console.cloud.google.com/billing'],
  ['API status', 'https://aistudio.google.com/status'],
] as const;

const whole = (n?: number | null) => Number(n ?? 0).toLocaleString('en-IN');
const seconds = (ms: number | null) => (ms === null ? '–' : `${(ms / 1000).toFixed(1)} s`);
/** An amount without a known price is not shown as free. */
function cost({ costUsd, successful, withoutCost }: Partial<Numbers>) {
  if ((successful ?? 0) > 0 && withoutCost === successful) return 'Not known';
  const amount = Number(costUsd ?? 0);
  return amount > 0 && amount < 0.01 ? '< $0.01' : `$${amount.toFixed(2)}`;
}
const singleCost = (amount?: number) => {
  if (amount === undefined || !Number.isFinite(amount)) return 'Not known';
  if (amount > 0 && amount < 0.0001) return '< $0.0001';
  return `$${amount.toFixed(6)}`;
};

/** What the app itself has counted. It never shows a remaining quota, because Google does not tell the app. */
export function AiUsagePanel() {
  const [days, setDays] = useState<number>(30);
  const [usage, setUsage] = useState<AiUsage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const latest = useRef(0);

  const load = async () => {
    const mine = ++latest.current; // An older answer must not replace a newer one
    setLoading(true);
    try {
      const res = await apiFetch<AiUsage>(`/api/admin/ai-usage?days=${days}`, {}, true);
      if (mine !== latest.current) return;
      setUsage(res);
      setError('');
    } catch (err) {
      if (mine === latest.current) setError(err instanceof Error ? err.message : 'Could not load AI usage.');
    } finally {
      if (mine === latest.current) setLoading(false);
    }
  };
  useEffect(() => {
    void load();
  }, [days]);

  const totals = usage?.totals;
  const failures = usage?.failures ?? [];
  const recent = usage?.recent ?? [];
  const tiles = totals && [
    ['Requests', whole(totals.requests)],
    ['Successful', whole(totals.successful)],
    ['Failed', whole(totals.failed)],
    ['Average response time', seconds(totals.averageMs)],
    ['Input tokens', whole(totals.inputTokens)],
    ['Output tokens', whole(totals.outputTokens)],
    ['Estimated cost', cost(totals)],
  ];

  return (
    <section aria-labelledby="ai-usage-title" className="rounded-2xl bg-white border border-[#dce6df] p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="ai-usage-title" className="text-base font-semibold text-[#0e3a20]">AI usage</h2>
          <p className="text-xs text-[#4b6353] mt-0.5">Requests from Svayu to Google Gemini. No patient or question is recorded here.</p>
        </div>
        <div className="flex gap-2">
          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            aria-label="Period"
            className="min-h-[40px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm"
          >
            {PERIODS.map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            aria-label="Refresh AI usage"
            className="min-h-[40px] min-w-[40px] grid place-items-center rounded-xl border border-[#dce6df] text-[#0e3a20] disabled:opacity-60 cursor-pointer"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {usage && !usage.keyConfigured && (
        <p role="alert" className="flex items-start gap-2 text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5">
          <TriangleAlert className="w-4 h-4 mt-0.5 shrink-0" />
          GEMINI_API_KEY is not set on the server, so all AI features are switched off.
        </p>
      )}

      {usage && tiles && (
        <div className={`space-y-4 ${loading ? 'opacity-60' : ''}`}>
          <dl className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {tiles.map(([label, value]) => (
              <div key={label} className="rounded-xl bg-[#f6faf7] p-3">
                <dt className="text-xs text-[#4b6353]">{label}</dt>
                <dd className="mt-1 text-xl font-bold text-[#0e3a20]">{value}</dd>
              </div>
            ))}
          </dl>

          {usage.models.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm whitespace-nowrap">
                <caption className="text-left text-sm font-semibold text-[#0e3a20] pb-2">By model</caption>
                <thead className="text-xs text-[#4b6353]">
                  <tr className="border-b border-[#dce6df]">
                    <th scope="col" className="text-left font-medium py-2 pr-4">Model</th>
                    {['Requests', 'Failed', 'Input tokens', 'Output tokens', 'Avg. time', 'Est. cost'].map((h) => (
                      <th key={h} scope="col" className="text-right font-medium py-2 pl-4">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {usage.models.map((m) => (
                    <tr key={m.model} className="border-b border-[#eef4f0]">
                      <th scope="row" className="text-left font-medium py-2 pr-4">{m.model}</th>
                      {[whole(m.requests), whole(m.failed), whole(m.inputTokens), whole(m.outputTokens), seconds(m.averageMs), cost(m)].map((v, i) => (
                        <td key={i} className="text-right py-2 pl-4">{v}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-[#4b6353]">
              No AI requests in this period. Configured models: {usage.configuredModels.text} and {usage.configuredModels.speech} (speech).
            </p>
          )}

          {failures.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-[#0e3a20]">Why requests failed</h3>
              <ul className="mt-2 space-y-2 text-sm">
                {failures.map((f) => {
                  const [reason, whatToDo] = REASONS[f.category] ?? REASONS.unknown;
                  return (
                    <li key={f.category}>
                      <strong className="font-semibold">{reason}: {whole(f.requests)}</strong>
                      <span className="text-[#4b6353]"> · last {new Date(f.lastAt).toLocaleString('en-IN')}. {whatToDo}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {recent.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm whitespace-nowrap">
                <caption className="text-left text-sm font-semibold text-[#0e3a20] pb-2">Recent request cost estimates</caption>
                <thead className="text-xs text-[#4b6353]">
                  <tr className="border-b border-[#dce6df]">
                    {['Time', 'Model', 'Result', 'Input tokens', 'Output tokens', 'Cost'].map((h, i) => (
                      <th key={h} scope="col" className={`${i < 2 ? 'text-left pr-4' : 'text-right pl-4'} font-medium py-2`}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {recent.map((r, i) => (
                    <tr key={`${r.at}-${i}`} className="border-b border-[#eef4f0]">
                      <td className="py-2 pr-4">{new Date(r.at).toLocaleString('en-IN')}</td>
                      <th scope="row" className="text-left font-medium py-2 pr-4">{r.model}</th>
                      <td className={`text-right py-2 pl-4 ${r.ok ? 'text-[#166534]' : 'text-red-700'}`}>{r.ok ? 'Success' : 'Failed'}</td>
                      <td className="text-right py-2 pl-4">{whole(r.inputTokens ?? 0)}</td>
                      <td className="text-right py-2 pl-4">{whole(r.outputTokens ?? 0)}</td>
                      <td className="text-right py-2 pl-4">{singleCost(r.costUsd)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <p className="text-xs text-[#4b6353]">
            Output tokens include thinking. The cost is an estimate from Google's paid-tier prices as of {usage.pricesCheckedOn}, without tax.
            {usage.totals.withoutCost > 0 && ` It leaves out ${whole(usage.totals.withoutCost)} answers without a known price or token count.`} Requests
            that failed or timed out are not in it, although Google may bill some. Google's own pages show the real bill and your limits:
          </p>
        </div>
      )}

      <nav aria-label="Google usage and billing" className="flex flex-wrap gap-2">
        {LINKS.map(([label, href]) => (
          <a
            key={href}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-[#dce6df] px-3 text-xs font-medium text-[#0e3a20] hover:bg-[#f0fdf4]"
          >
            {label} <ExternalLink className="w-3.5 h-3.5" />
          </a>
        ))}
      </nav>
    </section>
  );
}
