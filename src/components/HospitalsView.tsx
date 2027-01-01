import { Building2, CheckCircle2, Clock, MapPin, Navigation, Phone, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import { T, STATUS_TEXT } from '../lib/i18n';
import type { HospitalRecord, Language } from '../types';

const HOSPITAL_IMG = '/src/assets/images/hospital_exterior_gujarat_1798128685244.jpg';

export function HospitalsView({
  language,
  initialSpecialty = 'all',
}: {
  language: Language;
  initialSpecialty?: string;
}) {
  const t = T[language];
  const [hospitals, setHospitals] = useState<HospitalRecord[]>([]);
  const [districts, setDistricts] = useState<string[]>([]);
  const [q, setQ] = useState('');
  const [district, setDistrict] = useState('all');
  const [type, setType] = useState('all');
  const [specialty, setSpecialty] = useState(initialSpecialty);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (initialSpecialty && initialSpecialty !== 'all') {
      setSpecialty(initialSpecialty);
    }
  }, [initialSpecialty]);

  useEffect(() => {
    const params = new URLSearchParams({
      q,
      district,
      type,
      specialty,
      verifiedOnly: String(verifiedOnly),
    });
    // Waits for a pause in typing, and ignores an answer that a newer search has overtaken
    let current = true;
    const controller = new AbortController();
    const timer = window.setTimeout(() => apiFetch<{ hospitals: HospitalRecord[]; districts: string[] }>(
      `/api/hospitals?${params.toString()}`,
      { signal: controller.signal },
    )
      .then((res) => {
        if (!current) return;
        setFailed(false);
        setHospitals(res.hospitals);
        setDistricts(res.districts);
      })
      .catch((err) => current && err?.name !== 'AbortError' && setFailed(true)), 350);
    return () => {
      current = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [q, district, type, specialty, verifiedOnly]);

  return (
    <div className="space-y-6">
      <section className="grid grid-cols-1 lg:grid-cols-12 rounded-3xl bg-white border border-[#dce6df] overflow-hidden items-stretch">
        <div className="lg:col-span-7 p-6 flex flex-col justify-center">
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0e3a20]">{t.hospitals.title}</h1>
          <p className="mt-2 text-sm text-[#4b6353] max-w-xl">{t.hospitals.subtitle}</p>
        </div>
        <div className="lg:col-span-5 min-h-[180px] bg-[#f0fdf4] relative overflow-hidden">
          <img
            src={HOSPITAL_IMG}
            alt="Modern green-framed multispecialty hospital building"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-bottom"
            onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
          />
        </div>
      </section>

      {failed && (
        <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-2.5">
          {STATUS_TEXT[language].loadFailed}
        </p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#4b6353] absolute left-3.5 top-3.5" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t.hospitals.searchPlaceholder}
            className="w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-white pl-10 pr-3 text-sm"
          />
        </div>
        <select value={district} onChange={(e) => setDistrict(e.target.value)} className="min-h-[44px] rounded-xl border border-[#dce6df] bg-white px-3 text-sm">
          <option value="all">{t.hospitals.allDistricts} (33)</option>
          {districts.map((d) => (
            <option key={d} value={d}>{d}</option>
          ))}
        </select>
        <select value={type} onChange={(e) => setType(e.target.value)} className="min-h-[44px] rounded-xl border border-[#dce6df] bg-white px-3 text-sm">
          <option value="all">{t.hospitals.allTypes}</option>
          <option value="Government">Government</option>
          <option value="Medical College">Medical College</option>
          <option value="Multispecialty">Multispecialty</option>
          <option value="Super-specialty">Super-specialty</option>
          <option value="CHC">CHC</option>
          <option value="PHC">PHC</option>
        </select>
        <button
          type="button"
          onClick={() => setVerifiedOnly((v) => !v)}
          className={`min-h-[44px] px-4 rounded-xl border text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer ${
            verifiedOnly
              ? 'bg-[#15803d] text-white border-[#15803d]'
              : 'bg-white text-[#112217] border-[#dce6df]'
          }`}
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>{t.hospitals.verifiedOnly}</span>
        </button>
      </div>

      {specialty !== 'all' && (
        <div className="flex items-center gap-3 text-sm text-[#15803d]">
          <span>Filtering by specialty: <strong>{specialty}</strong></span>
          <button
            type="button"
            onClick={() => setSpecialty('all')}
            className="underline text-xs cursor-pointer"
          >
            Clear
          </button>
        </div>
      )}

      {hospitals.length === 0 ? (
        <div className="rounded-2xl bg-white border border-[#dce6df] p-8 text-center text-sm text-[#4b6353]">
          No hospitals match this filter yet. Try choosing All Districts or clearing the search box.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {hospitals.map((h) => (
            <article key={h.id} className="rounded-2xl bg-white border border-[#dce6df] p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5">
                    <Building2 className="w-5 h-5 text-[#15803d] shrink-0 mt-0.5" />
                    <div>
                      <h2 className="text-base font-semibold text-[#0e3a20]">{h.name}</h2>
                      <p className="text-xs text-[#4b6353]">
                        {h.type} · {h.district}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`text-xs font-medium shrink-0 ${
                      h.verificationStatus === 'verified' ? 'text-[#15803d]' : 'text-amber-700'
                    }`}
                  >
                    {h.verificationStatus === 'verified' ? t.hospitals.verified : t.hospitals.pending}
                  </span>
                </div>

                <p className="text-xs text-[#4b6353] flex items-start gap-1.5">
                  <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{h.address}</span>
                </p>
                <p className="text-xs text-[#4b6353] flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  <span>{h.opdTimings}{h.emergencyAvailable ? ` · ${t.hospitals.emergency24}` : ''}</span>
                </p>
                <p className="text-xs text-[#112217]">
                  Specialties: {h.specialties.join(', ')}
                </p>
              </div>

              <div className="flex flex-wrap gap-2 pt-2 border-t border-[#dce6df]">
                <a
                  href={`tel:${h.phone}`}
                  className="flex-1 min-h-[42px] px-3 rounded-xl bg-[#15803d] text-white text-sm font-medium inline-flex items-center justify-center gap-1.5 hover:bg-[#166534]"
                >
                  <Phone className="w-4 h-4" />
                  <span>{t.hospitals.call}</span>
                </a>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(h.name + ' ' + h.address)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 min-h-[42px] px-3 rounded-xl border border-[#dce6df] bg-[#f6faf7] text-[#112217] text-sm font-medium inline-flex items-center justify-center gap-1.5 hover:bg-[#dcfce7]/50"
                >
                  <Navigation className="w-4 h-4 text-[#15803d]" />
                  <span>{t.hospitals.directions}</span>
                </a>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
