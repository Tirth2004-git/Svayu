import { useCallback, useState } from 'react';
import { LANGUAGES, T } from '../lib/i18n';
import { PROFILE_TEXT } from '../lib/profileI18n';
import type { AuthUser, Language, PatientProfile } from '../types';
import { DoctorAccessPanel } from './DoctorAccessPanel';
import { DataSection } from './profile/DataSection';
import { DetailsForm } from './profile/DetailsForm';
import { OverviewSection } from './profile/OverviewSection';
import { PrivacySection } from './profile/PrivacySection';
import { SecuritySection } from './profile/SecuritySection';
import { type Notify, Toast } from './profile/ui';

export function ProfileView({
  language,
  onLanguageChange,
  profile,
  user,
  onSignOut,
  onRefresh,
  onDirtyChange,
}: {
  language: Language;
  onLanguageChange: (lang: Language) => void;
  profile: PatientProfile;
  user: AuthUser;
  onSignOut: (message?: string) => void;
  onRefresh: () => Promise<void> | void;
  /** Tells the app whether leaving this page would lose something. */
  onDirtyChange: (dirty: boolean) => void;
}) {
  const t = PROFILE_TEXT[language];
  const [toast, setToast] = useState<{ message: string; kind: 'success' | 'error' } | null>(null);
  const notify = useCallback<Notify>((message, kind = 'success') => setToast({ message, kind }), []);
  const closeToast = useCallback(() => setToast(null), []);
  const shared = { profile, t, notify, onRefresh };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#0e3a20]">{T[language].profile.title}</h1>
        <p className="mt-1 text-sm text-[#4b6353]">{T[language].profile.subtitle}</p>
      </div>

      <OverviewSection {...shared} user={user} />

      <section className="rounded-2xl bg-white border border-[#dce6df] p-5 space-y-3">
        <h2 className="text-base font-semibold text-[#0e3a20]">Language / ભાષા / भाषा</h2>
        <div className="flex flex-wrap gap-2">
          {LANGUAGES.map((l) => (
            <button
              key={l.code}
              type="button"
              aria-pressed={language === l.code}
              onClick={() => onLanguageChange(l.code)}
              className={`min-h-[44px] px-5 rounded-xl text-sm font-medium border cursor-pointer ${
                language === l.code ? 'bg-[#15803d] text-white border-[#15803d]' : 'bg-[#f6faf7] text-[#112217] border-[#dce6df]'
              }`}
            >
              {l.native}
            </button>
          ))}
        </div>
      </section>

      <DetailsForm {...shared} user={user} onDirtyChange={onDirtyChange} />
      <PrivacySection {...shared} language={language} />
      <DoctorAccessPanel {...shared} language={language} />
      <SecuritySection language={language} t={t} notify={notify} onSignOut={onSignOut} />
      <DataSection t={t} notify={notify} onSignOut={onSignOut} />
      <Toast toast={toast} closeLabel={t.close} onClose={closeToast} />
    </div>
  );
}
