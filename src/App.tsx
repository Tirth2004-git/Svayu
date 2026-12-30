import {
  Activity,
  Bell,
  BookOpen,
  Building2,
  Check,
  ClipboardList,
  Clock,
  Droplets,
  FileText,
  Home,
  Loader2,
  Menu,
  PhoneCall,
  Pill,
  Shield,
  Stethoscope,
  User,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AssistantView } from './components/AssistantView';
import { AdminView, DoctorView } from './components/DoctorAdminViews';
import { FamilyView } from './components/FamilyView';
import { HomeView } from './components/HomeView';
import { HospitalsView } from './components/HospitalsView';
import { LibraryView } from './components/LibraryView';
import { MedicinesView } from './components/MedicinesView';
import { NutritionView } from './components/NutritionView';
import { OfflineIndicator } from './components/PWAInstallButton';
import { ProfileView } from './components/ProfileView';
import { DANGER, Modal, SECONDARY } from './components/profile/ui';
import { RemindersView } from './components/RemindersView';
import { ReportsView } from './components/ReportsView';
import { ResetPasswordView } from './components/ResetPasswordView';
import { SignInView } from './components/SignInView';
import { SummaryView } from './components/SummaryView';
import { TimelineView } from './components/TimelineView';
import { VitalsView } from './components/VitalsView';
import { useReminderEngine } from './hooks/useReminderEngine';
import { pausePushOnSignOut } from './lib/push';
import {
  apiFetch,
  claimLocalHealthData,
  clearLocalHealthData,
  restoreSessions,
  setAccount,
  setSessionEndedHandler,
  signOutEverything,
} from './lib/api';
import { LANGUAGES, STATUS_TEXT, T } from './lib/i18n';
import { NOTIF_TEXT } from './lib/notifications';
import { PROFILE_TEXT } from './lib/profileI18n';
import type { AuthStatus, AuthUser, DashboardPayload, Language, NavSection, UserRole } from './types';

const EMPTY_DATA: DashboardPayload = {
  profile: {
    id: '',
    fullName: '',
    age: 0,
    sex: '',
    bloodGroup: '',
    district: 'Ahmedabad',
    phone: '',
    heightCm: null,
    weightKg: null,
    allergies: [],
    existingConditions: [],
    emergencyContactName: '',
    emergencyContactPhone: '',
    doctorAccessConsent: false,
    shareReportsConsent: false,
    analyticsConsent: false,
    language: 'en',
    updatedAt: '',
  },
  symptomHistory: [],
  medicalReports: [],
  medicines: [],
  medicationLogs: [],
  foodLogs: [],
  dietPlans: [],
  vitals: [],
  timelineEvents: [],
  doctorSummaries: [],
  dietReminders: [],
  dietReminderLogs: [],
  waterConfig: {
    patientId: '',
    enabled: false, // no reminders until a patient has signed in
    intervalMinutes: 120,
    startTime: '07:00',
    endTime: '21:00',
    dailyGoalGlasses: 8,
    glassMl: 250,
    updatedAt: '',
  },
  waterLogs: [],
  notificationPrefs: {
    patientId: '',
    medicineChannelEnabled: true,
    dietChannelEnabled: true,
    waterChannelEnabled: true,
    medicineSound: 'bell',
    dietSound: 'chime',
    waterSound: 'drop',
    vibrationEnabled: true,
    voiceEnabled: true,
    missedAlertAfterMinutes: 30,
    defaultSnoozeMinutes: 10,
    timezone: 'Asia/Kolkata',
    language: 'en',
    updatedAt: '',
  },
};

const SIDEBAR_ITEMS: Array<{ id: NavSection; icon: typeof Home }> = [
  { id: 'home', icon: Home },
  { id: 'assistant', icon: Stethoscope },
  { id: 'vitals', icon: Activity },
  { id: 'reports', icon: FileText },
  { id: 'library', icon: BookOpen },
  { id: 'medicines', icon: Pill },
  { id: 'reminders', icon: Bell },
  { id: 'family', icon: Users },
  { id: 'nutrition', icon: Utensils },
  { id: 'hospitals', icon: Building2 },
  { id: 'timeline', icon: Clock },
  { id: 'summary', icon: ClipboardList },
  { id: 'profile', icon: User },
  { id: 'doctor', icon: Stethoscope },
  { id: 'admin', icon: Shield },
];

// Sections that work without an account. Family members have their own sign-in.
const OPEN_SECTIONS: NavSection[] = ['hospitals', 'family'];
const EVERYDAY_SECTIONS = SIDEBAR_ITEMS.map(({ id }) => id).filter((id) => id !== 'doctor' && id !== 'admin');
/** Only decides what is shown. The server checks the saved role again for every request. */
const SECTIONS: Record<UserRole, NavSection[]> = {
  user: EVERYDAY_SECTIONS,
  doctor: ['doctor', 'hospitals', 'family'],
  super_admin: ['admin', 'hospitals'],
};
/** The dashboard that opens after signing in. */
const DASHBOARD: Record<UserRole, NavSection> = { user: 'home', doctor: 'doctor', super_admin: 'admin' };
const TAB_BAR: NavSection[] = ['home', 'assistant', 'vitals', 'medicines'];

/**
 * The section in the address, such as #/admin, so that reloading the page stays on it. #/dashboard is the home page.
 * The link in a family invitation ends in #family, without the slash.
 */
function sectionInAddress(): NavSection | undefined {
  const name = /^#\/?([a-z]+)\/?$/.exec(window.location.hash)?.[1];
  return name === 'dashboard' ? 'home' : SIDEBAR_ITEMS.find(({ id }) => id === name)?.id;
}
const showInAddress = (section: NavSection) =>
  window.history.replaceState(null, '', `${window.location.pathname}#/${section === 'home' ? 'dashboard' : section}`);

// Not health data, so signing out keeps it
const LANGUAGE_KEY = 'app-language';
function savedLanguage(): Language {
  try {
    const saved = localStorage.getItem(LANGUAGE_KEY);
    return saved === 'gu' || saved === 'hi' ? saved : 'en';
  } catch {
    return 'en';
  }
}
function hasSavedLanguage(): boolean {
  try {
    return localStorage.getItem(LANGUAGE_KEY) !== null;
  } catch {
    return false;
  }
}

export default function App() {
  const [language, setLanguageState] = useState<Language>(savedLanguage);
  const setLanguage = useCallback((next: Language) => {
    setLanguageState(next);
    try {
      localStorage.setItem(LANGUAGE_KEY, next);
    } catch {
      // storage unavailable
    }
  }, []);
  const [active, setActive] = useState<NavSection>(() => sectionInAddress() ?? 'home');
  const [hospitalSpecialtyHint, setHospitalSpecialtyHint] = useState('all');
  const [libraryTopic, setLibraryTopic] = useState<string | undefined>();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [data, setData] = useState<DashboardPayload>(EMPTY_DATA);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatus>('loading');
  const [unreachable, setUnreachable] = useState(false);
  const [loadError, setLoadError] = useState('');
  // Apart from loadError, which every reload clears
  const [notice, setNotice] = useState<'' | 'answerRejected' | 'savedOffline'>('');
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 12_000);
    return () => window.clearTimeout(timer);
  }, [notice]);
  const [resetToken, setResetToken] = useState(() => /^#reset=(.+)$/.exec(window.location.hash)?.[1] ?? '');
  // This also takes a reset link out of the address bar, which works only once
  useEffect(() => {
    showInAddress(active);
  }, [active]);

  const t = T[language];

  const userId = user?.role === 'user' ? user.id : undefined; // Only they have health records
  const loadDashboard = useCallback(async () => {
    if (!userId) return;
    try {
      const res = await apiFetch<DashboardPayload>('/api/patient/dashboard');
      setData(res);
      setLoadError('');
      // The language chosen on this device wins; on a new device, the one in the profile is used
      if (!hasSavedLanguage() && res.profile.language) setLanguage(res.profile.language);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load health records');
    }
  }, [userId, setLanguage]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const openFor = (nextUser: AuthUser) => {
    if (nextUser.role === 'user') claimLocalHealthData(nextUser.id);
    setUser(nextUser);
    setAuthStatus('authenticated');
    setActive((section) => (section === 'home' ? DASHBOARD[nextUser.role] : section));
  };

  const handleSignedIn = (token: string, nextUser: AuthUser) => {
    setAccount({ role: nextUser.role, token });
    setLoadError('');
    openFor(nextUser);
    // Whatever page the form was opened on, nobody lands on one of another role
    if (!SECTIONS[nextUser.role].includes(active)) setActive(DASHBOARD[nextUser.role]);
  };

  const handleSignedOut = useCallback(() => {
    setAccount(null);
    setUser(null);
    setAuthStatus('unauthenticated');
    setData(EMPTY_DATA);
  }, []);

  const signOutAccount = (message?: string) => {
    signOutEverything();
    handleSignedOut();
    setActive('home');
    setLoadError(message || '');
  };

  // Whoever was signed in when the page was closed or reloaded still is, if the server agrees
  useEffect(() => {
    let timer: number | undefined;
    let stopped = false;
    const restore = async () => {
      try {
        const { patient, doctor, admin, family } = await restoreSessions();
        if (stopped) return;
        const account = patient ?? doctor ?? admin;
        if (account) {
          setAccount({ role: account.user.role, token: account.token });
          openFor(account.user);
        } else {
          if (family) setActive((section) => (section === 'home' ? 'family' : section));
          setAuthStatus('unauthenticated');
        }
      } catch {
        // Not knowing is no reason to show the sign-in form
        if (stopped) return;
        setUnreachable(true);
        timer = window.setTimeout(restore, 4000);
      }
    };
    void restore();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    const accounts = ['patient', 'doctor', 'admin'] as const;
    for (const audience of accounts) {
      setSessionEndedHandler(audience, () => {
        handleSignedOut();
        setLoadError(STATUS_TEXT[language].sessionEnded);
      });
    }
    return () => accounts.forEach((audience) => setSessionEndedHandler(audience, null));
  }, [handleSignedOut, language]);

  // A reset link comes first, also for someone who is still signed in
  const signedIn = userId !== undefined && !resetToken;
  const allowed = user === null || SECTIONS[user.role].includes(active);
  const navItems = SIDEBAR_ITEMS.filter(({ id }) => (user ? SECTIONS[user.role] : EVERYDAY_SECTIONS).includes(id));
  const tabs = navItems.length > 5 ? navItems.filter(({ id }) => TAB_BAR.includes(id)) : navItems;
  const moreItems = navItems.filter((item) => !tabs.includes(item));
  const checking = authStatus === 'loading';

  const { activeAlerts, performAction, dismissAlert } = useReminderEngine(data, loadDashboard, setNotice);
  // Reminder pop-ups name medicines, so drop them as soon as the patient signs out
  useEffect(() => {
    if (!signedIn) activeAlerts.forEach((alert) => dismissAlert(alert.key));
  }, [signedIn, activeAlerts, dismissAlert]);

  const alertCopy = NOTIF_TEXT[data.notificationPrefs?.language || language];

  // Changes on the profile page that are not saved yet
  const unsaved = useRef(false);
  const setUnsaved = useCallback((dirty: boolean) => {
    unsaved.current = dirty;
  }, []);
  const [leaveTo, setLeaveTo] = useState<{ section: NavSection; hint?: string } | null>(null);

  /** `hint` is a medical specialty for hospitals, or a topic for the library. */
  const navigate = (to: NavSection, hint?: string) => {
    const section = to === 'home' && user ? DASHBOARD[user.role] : to;
    if (unsaved.current && section !== active) {
      setDrawerOpen(false);
      setLeaveTo({ section, hint });
      return;
    }
    if (section === 'library') setLibraryTopic(hint);
    else if (hint) setHospitalSpecialtyHint(hint);
    setActive(section);
    setDrawerOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  // An address that is typed in, or a link such as #family, while the app is open
  useEffect(() => {
    const open = () => {
      const section = sectionInAddress();
      showInAddress(active);
      if (section) navigate(section);
    };
    window.addEventListener('hashchange', open);
    return () => window.removeEventListener('hashchange', open);
  });

  return (
    <div className="min-h-screen bg-[#f6faf7] text-[#112217] flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white border-r border-[#dce6df] sticky top-0 h-screen no-print">
        <div className="px-6 py-5 border-b border-[#dce6df]">
          <button
            type="button"
            onClick={() => navigate('home')}
            className="flex items-center gap-2.5 text-left cursor-pointer"
          >
            <img src="/icon.svg" alt="" className="w-8 h-8 rounded-lg" />
            <span className="text-xl font-bold tracking-tight text-[#0e3a20] whitespace-nowrap">
              {t.brand}
            </span>
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navItems.map(({ id, icon: Icon }) => {
            const isActive = active === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => navigate(id)}
                className={`w-full min-h-[42px] px-3.5 py-2 rounded-xl text-sm font-medium flex items-center gap-3 transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-[#dcfce7]/80 text-[#0e3a20]'
                    : 'text-[#4b6353] hover:bg-[#f6faf7] hover:text-[#112217]'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#15803d]' : ''}`} />
                <span className="truncate">{t.nav[id]}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#dce6df] space-y-3">
          <div className="grid grid-cols-3 gap-1 p-1 bg-[#f0fdf4] rounded-xl border border-[#dce6df]">
            {LANGUAGES.map((l) => (
              <button
                key={l.code}
                type="button"
                onClick={() => setLanguage(l.code)}
                className={`py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                  language === l.code ? 'bg-white text-[#0e3a20]' : 'text-[#4b6353]'
                }`}
              >
                {l.code === 'en' ? 'EN' : l.code === 'gu' ? 'ગુ' : 'हि'}
              </button>
            ))}
          </div>

          <a
            href="tel:108"
            className="w-full min-h-[44px] rounded-xl bg-red-600 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-red-700 transition-colors"
          >
            <PhoneCall className="w-4 h-4" />
            <span>{t.emergencyBtn}</span>
          </a>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Compact Mobile Top Bar (Height <= 56px to respect 15% sticky cap) */}
        <header className="lg:hidden sticky top-0 z-30 h-14 px-4 bg-white/95 backdrop-blur-md border-b border-[#dce6df] flex items-center justify-between gap-3 no-print">
          <button
            type="button"
            onClick={() => navigate('home')}
            className="flex items-center gap-2 shrink-0 cursor-pointer"
          >
            <img src="/icon.svg" alt="" className="w-7 h-7 rounded-lg" />
            <span className="text-lg font-bold tracking-tight text-[#0e3a20] whitespace-nowrap">
              {t.brand}
            </span>
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <select
              aria-label="Language"
              value={language}
              onChange={(e) => setLanguage(e.target.value as Language)}
              className="h-9 rounded-lg border border-[#dce6df] bg-[#f6faf7] px-2 text-xs font-medium text-[#0e3a20]"
            >
              <option value="en">EN</option>
              <option value="gu">ગુજરાતી</option>
              <option value="hi">हिन्दी</option>
            </select>
            <a
              href="tel:108"
              aria-label="Emergency 108"
              className="h-9 px-3 rounded-lg bg-red-600 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
            >
              <PhoneCall className="w-3.5 h-3.5" />
              <span>108</span>
            </a>
          </div>
        </header>

        <main
          className={
            signedIn && active === 'assistant' && !resetToken
              ? 'flex-1 w-full max-w-[1480px] mx-auto px-3 sm:px-5 lg:px-6 pb-[60px] lg:pb-0' // A conversation fills the window
              : 'flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-10'
          }
        >
          {loadError && (
            <div className="mb-4 rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-900">
              {loadError}
            </div>
          )}

          {notice && (
            <p role="status" className="mb-4 rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-900">
              {STATUS_TEXT[language][notice]}
            </p>
          )}

          {signedIn && data === EMPTY_DATA && !loadError && (
            <p role="status" className="mb-4 text-sm text-[#4b6353]">
              {STATUS_TEXT[language].loading}
            </p>
          )}

          {resetToken && (
            <ResetPasswordView
              token={resetToken}
              onDone={(message) => {
                setResetToken('');
                handleSignedOut(); // A new password ends every session
                setLoadError(message);
              }}
            />
          )}
          {checking && !resetToken && active !== 'hospitals' && (
            <p role="status" className="py-16 flex items-center justify-center gap-2.5 text-sm text-[#4b6353]">
              <Loader2 className="w-5 h-5 animate-spin text-[#15803d]" />
              {STATUS_TEXT[language][unreachable ? 'cannotConnect' : 'checkingSession']}
            </p>
          )}
          {authStatus === 'unauthenticated' && !resetToken && !OPEN_SECTIONS.includes(active) && (
            <SignInView language={language} onSignedIn={handleSignedIn} />
          )}
          {!allowed && !resetToken && (
            <div role="alert" className="max-w-md mx-auto mt-6 rounded-2xl bg-white border border-[#dce6df] p-6 space-y-4">
              <h1 className="text-xl font-bold text-[#0e3a20]">You do not have access to this page</h1>
              <p className="text-sm text-[#4b6353]">Your account is not allowed to open it.</p>
              <button type="button" onClick={() => navigate('home')} className="min-h-[44px] px-5 rounded-xl bg-[#15803d] text-white text-sm font-semibold cursor-pointer">
                Go to my dashboard
              </button>
            </div>
          )}
          {signedIn && active === 'home' && <HomeView language={language} data={data} onNavigate={navigate} />}
          {signedIn && active === 'assistant' && (
            <AssistantView
              language={language}
              timezone={data.notificationPrefs?.timezone || 'Asia/Kolkata'}
              data={data}
              onNavigate={navigate}
              onRefresh={loadDashboard}
            />
          )}
          {signedIn && active === 'vitals' && (
            <VitalsView
              language={language}
              vitals={data.vitals}
              profile={data.profile}
              onRefresh={loadDashboard}
            />
          )}
          {signedIn && active === 'reports' && (
            <ReportsView language={language} reports={data.medicalReports} onRefresh={loadDashboard} />
          )}
          {signedIn && active === 'medicines' && (
            <MedicinesView
              language={language}
              timezone={data.notificationPrefs?.timezone || 'Asia/Kolkata'}
              medicines={data.medicines}
              logs={data.medicationLogs}
              onRefresh={loadDashboard}
              onOpenReminders={() => navigate('reminders')}
            />
          )}
          {signedIn && active === 'reminders' && (
            <RemindersView language={language} data={data} onRefresh={loadDashboard} />
          )}
          {active === 'family' && allowed && (
            <FamilyView
              language={language}
              timezone={data.notificationPrefs?.timezone || 'Asia/Kolkata'}
            />
          )}
          {signedIn && active === 'nutrition' && (
            <NutritionView
              language={language}
              profile={data.profile}
              timezone={data.notificationPrefs?.timezone || 'Asia/Kolkata'}
              foodLogs={data.foodLogs}
              dietPlans={data.dietPlans}
              onRefresh={loadDashboard}
              onOpenReminders={() => navigate('reminders')}
            />
          )}
          {active === 'hospitals' && (
            <HospitalsView language={language} initialSpecialty={hospitalSpecialtyHint} />
          )}
          {signedIn && active === 'library' && (
            <LibraryView key={libraryTopic} language={language} initialDisease={libraryTopic} />
          )}
          {signedIn && active === 'timeline' && (
            <TimelineView language={language} events={data.timelineEvents} />
          )}
          {signedIn && active === 'summary' && (
            <SummaryView
              language={language}
              profile={data.profile}
              summaries={data.doctorSummaries}
              onRefresh={loadDashboard}
            />
          )}
          {user && signedIn && active === 'profile' && (
            <ProfileView
              language={language}
              onLanguageChange={setLanguage}
              profile={data.profile}
              user={user}
              onSignOut={(message) => {
                pausePushOnSignOut().catch(() => {});
                clearLocalHealthData();
                signOutAccount(message);
              }}
              onRefresh={loadDashboard}
              onDirtyChange={setUnsaved}
            />
          )}
          {user?.role === 'doctor' && !resetToken && active === 'doctor' && <DoctorView language={language} onSignOut={signOutAccount} />}
          {user?.role === 'super_admin' && !resetToken && active === 'admin' && <AdminView language={language} onSignOut={signOutAccount} />}
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation (Height 60px + safe area) */}
      <nav
        aria-label="Primary navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#dce6df] grid h-[60px] pb-safe no-print"
        style={{ gridTemplateColumns: `repeat(${tabs.length + (moreItems.length > 0 ? 1 : 0)}, minmax(0, 1fr))` }}
      >
        {tabs.map(({ id, icon: Icon }) => {
          const isActive = active === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => navigate(id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer ${
                isActive ? 'text-[#15803d]' : 'text-[#4b6353]'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="truncate max-w-full px-1">{t.nav[id]}</span>
            </button>
          );
        })}
        {moreItems.length > 0 && <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer ${
            drawerOpen ? 'text-[#15803d]' : 'text-[#4b6353]'
          }`}
        >
          <Menu className="w-5 h-5" />
          <span>More</span>
        </button>}
      </nav>

      {/* Mobile Slide-Up Drawer for remaining sections */}
      {drawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-black/50 flex items-end no-print" onClick={() => setDrawerOpen(false)}>
          <div
            className="w-full rounded-t-3xl bg-white p-5 pb-8 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="text-base font-semibold text-[#0e3a20]">{t.brand}</span>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="p-2 rounded-lg text-[#4b6353] cursor-pointer"
                aria-label="Close menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {moreItems.map(
                ({ id, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => navigate(id)}
                    className={`min-h-[48px] px-3.5 rounded-xl border text-sm font-medium flex items-center gap-2.5 cursor-pointer ${
                      active === id
                        ? 'bg-[#f0fdf4] border-[#15803d] text-[#0e3a20]'
                        : 'bg-white border-[#dce6df] text-[#112217]'
                    }`}
                  >
                    <Icon className="w-4 h-4 text-[#15803d] shrink-0" />
                    <span className="truncate">{t.nav[id]}</span>
                  </button>
                )
              )}
            </div>
          </div>
        </div>
      )}

      {signedIn && activeAlerts.length > 0 && (
        <div
          role="region"
          aria-live="assertive"
          aria-label="Active reminders"
          className="fixed bottom-[72px] lg:bottom-5 right-3 left-3 sm:left-auto sm:w-96 z-50 space-y-2.5 no-print"
        >
          {activeAlerts.map((alert) => {
            const isMissed = Boolean(alert.isMissed);
            const Icon =
              alert.channel === 'medicine' ? Pill : alert.channel === 'water' ? Droplets : Utensils;
            const confirmAction = alert.channel === 'medicine' ? 'taken' : 'completed';
            const confirmLabel =
              alert.channel === 'medicine'
                ? alertCopy.taken
                : alert.channel === 'water'
                  ? alertCopy.drank
                  : alertCopy.completed;
            return (
              <div
                key={alert.key}
                className={`rounded-2xl bg-white border p-4 shadow-lg space-y-3 ${
                  isMissed ? 'border-amber-400' : 'border-[#15803d]/40'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        isMissed
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-[#dcfce7] text-[#15803d]'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#0e3a20] leading-snug">
                        {alert.title}
                      </p>
                      <p className="text-xs text-[#4b6353] mt-0.5 line-clamp-2">{alert.body}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => dismissAlert(alert.key)}
                    aria-label="Dismiss reminder"
                    className="p-1 rounded-lg text-[#4b6353] hover:bg-[#f6faf7] cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => performAction(alert, confirmAction)}
                    className="min-h-[36px] px-3 rounded-lg bg-[#15803d] text-white text-xs font-semibold inline-flex items-center gap-1 hover:bg-[#166534] cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{confirmLabel}</span>
                  </button>
                  {([5, 10, 15] as const).map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() =>
                        performAction(alert, `snooze-${mins}` as 'snooze-5' | 'snooze-10' | 'snooze-15')
                      }
                      className="min-h-[36px] px-2.5 rounded-lg border border-[#dce6df] bg-[#f6faf7] text-[#112217] text-xs font-medium hover:bg-[#dcfce7]/50 cursor-pointer"
                    >
                      {alertCopy.snooze(mins)}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => performAction(alert, 'missed')}
                    className="min-h-[36px] px-2.5 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 text-xs font-medium hover:bg-amber-100 cursor-pointer"
                  >
                    Missed
                  </button>
                  <button
                    type="button"
                    onClick={() => performAction(alert, 'skip')}
                    className="min-h-[36px] px-2.5 rounded-lg border border-red-200 text-red-700 text-xs font-medium hover:bg-red-50 cursor-pointer"
                  >
                    {alertCopy.skip}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {leaveTo && (
        <Modal title={PROFILE_TEXT[language].leaveTitle} onClose={() => setLeaveTo(null)}>
          <p className="text-sm">{PROFILE_TEXT[language].leaveText}</p>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={() => setLeaveTo(null)} className={SECONDARY}>{PROFILE_TEXT[language].stay}</button>
            <button
              type="button"
              onClick={() => {
                unsaved.current = false;
                setLeaveTo(null);
                navigate(leaveTo.section, leaveTo.hint);
              }}
              className={DANGER}
            >
              {PROFILE_TEXT[language].leave}
            </button>
          </div>
        </Modal>
      )}

      <OfflineIndicator />
    </div>
  );
}
