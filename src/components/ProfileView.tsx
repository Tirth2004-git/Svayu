import { ShieldCheck, Trash2, User } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiFetch, setAuthToken } from '../lib/api';
import { LANGUAGES, T } from '../lib/i18n';
import type { AuthUser, Language, PatientProfile } from '../types';

export function ProfileView({
  language,
  onLanguageChange,
  profile,
  user,
  onAuthChange,
  onRefresh,
}: {
  language: Language;
  onLanguageChange: (lang: Language) => void;
  profile: PatientProfile;
  user: AuthUser | null;
  onAuthChange: (u: AuthUser | null) => void;
  onRefresh: () => void;
}) {
  const t = T[language];
  const [form, setForm] = useState(profile);
  const [allergiesText, setAllergiesText] = useState(profile.allergies.join(', '));
  const [conditionsText, setConditionsText] = useState(profile.existingConditions.join(', '));
  const [savedMsg, setSavedMsg] = useState('');
  const [error, setError] = useState('');
  const [confirmErase, setConfirmErase] = useState(false);

  // Optional sign in / register state
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authName, setAuthName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authMsg, setAuthMsg] = useState('');

  useEffect(() => {
    setForm(profile);
    setAllergiesText(profile.allergies.join(', '));
    setConditionsText(profile.existingConditions.join(', '));
  }, [profile]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavedMsg('');
    setError('');
    try {
      await apiFetch('/api/patient/profile', {
        method: 'PUT',
        body: JSON.stringify({
          fullName: form.fullName,
          age: Number(form.age) || 0,
          sex: form.sex,
          bloodGroup: form.bloodGroup,
          district: form.district,
          phone: form.phone,
          heightCm: form.heightCm ? Number(form.heightCm) : null,
          weightKg: form.weightKg ? Number(form.weightKg) : null,
          allergies: allergiesText.split(',').map((s) => s.trim()).filter(Boolean),
          existingConditions: conditionsText.split(',').map((s) => s.trim()).filter(Boolean),
          emergencyContactName: form.emergencyContactName,
          emergencyContactPhone: form.emergencyContactPhone,
          doctorAccessConsent: form.doctorAccessConsent,
          shareReportsConsent: form.shareReportsConsent,
          analyticsConsent: form.analyticsConsent,
          language,
        }),
      });
      setSavedMsg('Profile and consent preferences saved.');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save profile');
    }
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setAuthMsg('');
    try {
      const endpoint = authMode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const payload =
        authMode === 'login'
          ? { email: authEmail, password: authPassword }
          : { name: authName, email: authEmail, password: authPassword };
      const res = await apiFetch<{ token: string; user: AuthUser }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setAuthToken(res.token);
      onAuthChange(res.user);
      setAuthMsg(`Signed in as ${res.user.name}`);
      setAuthPassword('');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
    }
  };

  const handleLogout = () => {
    setAuthToken(null);
    onAuthChange(null);
    onRefresh();
  };

  const handleErase = async () => {
    await apiFetch('/api/patient/data', { method: 'DELETE' });
    setConfirmErase(false);
    setSavedMsg('All personal medical records were cleared.');
    onRefresh();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#0e3a20]">{t.profile.title}</h1>
        <p className="mt-1 text-sm text-[#4b6353]">{t.profile.subtitle}</p>
      </div>

      {savedMsg && (
        <p className="text-sm text-[#15803d] bg-[#f0fdf4] border border-[#dce6df] rounded-xl px-4 py-2.5">{savedMsg}</p>
      )}
      {error && (
        <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-2.5">{error}</p>
      )}

      {/* Language selector */}
      <section className="rounded-2xl bg-white border border-[#dce6df] p-5 space-y-3">
        <h2 className="text-base font-semibold text-[#0e3a20]">Language / ભાષા / भाषा</h2>
        <div className="flex flex-wrap gap-2">
          {LANGUAGES.map((l) => (
            <button
              key={l.code}
              type="button"
              onClick={() => onLanguageChange(l.code)}
              className={`min-h-[44px] px-5 rounded-xl text-sm font-medium border cursor-pointer ${
                language === l.code
                  ? 'bg-[#15803d] text-white border-[#15803d]'
                  : 'bg-[#f6faf7] text-[#112217] border-[#dce6df]'
              }`}
            >
              {l.native}
            </button>
          ))}
        </div>
      </section>

      {/* Personal Details & Privacy Consents */}
      <form onSubmit={handleSave} className="rounded-2xl bg-white border border-[#dce6df] p-5 sm:p-6 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs text-[#4b6353] mb-1">Full Name</label>
            <input value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm" />
          </div>
          <div>
            <label className="block text-xs text-[#4b6353] mb-1">Age</label>
            <input type="number" min={0} max={125} value={form.age} onChange={(e) => setForm({ ...form, age: Number(e.target.value) })} className="w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm tabular-nums" />
          </div>
          <div>
            <label className="block text-xs text-[#4b6353] mb-1">Sex</label>
            <select value={form.sex} onChange={(e) => setForm({ ...form, sex: e.target.value as PatientProfile['sex'] })} className="w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm">
              <option value="male">Male</option>
              <option value="female">Female</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-[#4b6353] mb-1">Blood Group</label>
            <input value={form.bloodGroup} onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })} placeholder="e.g., B+" className="w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm" />
          </div>
          <div>
            <label className="block text-xs text-[#4b6353] mb-1">District (Gujarat)</label>
            <input value={form.district} onChange={(e) => setForm({ ...form, district: e.target.value })} className="w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm" />
          </div>
          <div>
            <label className="block text-xs text-[#4b6353] mb-1">Emergency Contact Phone</label>
            <input value={form.emergencyContactPhone} onChange={(e) => setForm({ ...form, emergencyContactPhone: e.target.value })} className="w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm tabular-nums" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs text-[#4b6353] mb-1">Known Allergies (comma separated)</label>
            <input value={allergiesText} onChange={(e) => setAllergiesText(e.target.value)} placeholder="e.g., Penicillin, Peanuts" className="w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm" />
          </div>
          <div>
            <label className="block text-xs text-[#4b6353] mb-1">Existing Conditions</label>
            <input value={conditionsText} onChange={(e) => setConditionsText(e.target.value)} placeholder="e.g., Diabetes, Hypertension" className="w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm" />
          </div>
        </div>

        <div className="pt-4 border-t border-[#dce6df] space-y-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#15803d]" />
            <h2 className="text-base font-semibold text-[#0e3a20]">{t.profile.privacyTitle}</h2>
          </div>
          <label className="flex items-center gap-3 text-sm text-[#112217] cursor-pointer">
            <input type="checkbox" checked={form.doctorAccessConsent} onChange={(e) => setForm({ ...form, doctorAccessConsent: e.target.checked })} className="w-4 h-4 accent-[#15803d]" />
            <span>{t.profile.doctorConsent}</span>
          </label>
          <label className="flex items-center gap-3 text-sm text-[#112217] cursor-pointer">
            <input type="checkbox" checked={form.shareReportsConsent} onChange={(e) => setForm({ ...form, shareReportsConsent: e.target.checked })} className="w-4 h-4 accent-[#15803d]" />
            <span>{t.profile.shareConsent}</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <button
            type="button"
            onClick={() => setConfirmErase((v) => !v)}
            className="min-h-[42px] px-4 rounded-xl border border-red-200 text-red-700 text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            <span>{t.profile.eraseData}</span>
          </button>

          <button
            type="submit"
            className="min-h-[46px] px-6 rounded-xl bg-[#15803d] text-white text-sm font-semibold hover:bg-[#166534] cursor-pointer"
          >
            {t.profile.save}
          </button>
        </div>

        {confirmErase && (
          <div className="rounded-xl bg-red-50 border border-red-200 p-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-red-800">This clears all your symptoms, reports, medicines, vitals, and timeline entries permanently.</p>
            <button
              type="button"
              onClick={handleErase}
              className="min-h-[40px] px-4 rounded-lg bg-red-600 text-white text-sm font-semibold cursor-pointer"
            >
              Confirm Clear All
            </button>
          </div>
        )}
      </form>

      {/* Optional Account Login / Registration */}
      <section className="rounded-2xl bg-white border border-[#dce6df] p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <User className="w-5 h-5 text-[#15803d]" />
          <h2 className="text-base font-semibold text-[#0e3a20]">{t.profile.signInTitle}</h2>
        </div>

        {user ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-[#112217]">
              Signed in as <strong>{user.name}</strong> ({user.email})
            </p>
            <button
              type="button"
              onClick={handleLogout}
              className="min-h-[40px] px-4 rounded-xl border border-[#dce6df] text-sm font-medium cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        ) : (
          <form onSubmit={handleAuth} className="space-y-3">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setAuthMode('login')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                  authMode === 'login' ? 'bg-[#15803d] text-white' : 'bg-[#f0fdf4] text-[#4b6353]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => setAuthMode('register')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                  authMode === 'register' ? 'bg-[#15803d] text-white' : 'bg-[#f0fdf4] text-[#4b6353]'
                }`}
              >
                Create Account
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {authMode === 'register' && (
                <input
                  required
                  value={authName}
                  onChange={(e) => setAuthName(e.target.value)}
                  placeholder="Full Name"
                  className="min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm"
                />
              )}
              <input
                required
                type="email"
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                placeholder="Email"
                className="min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm"
              />
              <input
                required
                type="password"
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                placeholder="Password (6+ chars)"
                className="min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm"
              />
            </div>
            {authMsg && <p className="text-xs text-[#15803d]">{authMsg}</p>}
            <button
              type="submit"
              className="min-h-[42px] px-5 rounded-xl bg-[#15803d] text-white text-sm font-semibold cursor-pointer"
            >
              {authMode === 'login' ? 'Sign In' : 'Create Account'}
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
