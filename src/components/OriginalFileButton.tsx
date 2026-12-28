import { FileSearch, Loader2 } from 'lucide-react';
import { useState } from 'react';
import type { Language } from '../types';

const TEXT: Record<Language, { open: string; failed: string }> = {
  en: { open: 'View original', failed: 'Could not open the file. Please try again.' },
  gu: { open: 'મૂળ ફાઇલ જુઓ', failed: 'ફાઇલ ખૂલી નહીં. ફરી પ્રયાસ કરો.' },
  hi: { open: 'मूल फ़ाइल देखें', failed: 'फ़ाइल नहीं खुली। फिर से कोशिश करें।' },
};

/** Opens a private file through a link that the server makes on request and that soon stops working. */
export function OriginalFileButton({
  language,
  getLink,
}: {
  language: Language;
  getLink: () => Promise<{ url: string }>;
}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const text = TEXT[language];

  const open = async () => {
    // Opened before waiting for the server, because browsers block a window that opens later
    const tab = window.open('', '_blank');
    setBusy(true);
    setFailed(false);
    try {
      const { url } = await getLink();
      if (tab) {
        tab.opener = null;
        tab.location.replace(url);
      } else window.location.assign(url);
    } catch {
      tab?.close();
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={open}
        disabled={busy}
        className="min-h-[36px] px-3 rounded-lg border border-[#15803d]/40 text-xs font-semibold text-[#15803d] inline-flex items-center gap-1.5 hover:bg-[#f0fdf4] disabled:opacity-50 cursor-pointer"
      >
        {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileSearch className="w-3.5 h-3.5" />}
        {text.open}
      </button>
      {failed && <span className="text-xs text-red-700">{text.failed}</span>}
    </span>
  );
}
