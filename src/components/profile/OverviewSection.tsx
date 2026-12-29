import { Camera, User } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { apiFetch, fetchFile } from '../../lib/api';
import type { ProfileText } from '../../lib/profileI18n';
import type { AuthUser, PatientProfile } from '../../types';
import { Card, DANGER, messageOf, Modal, type Notify, PRIMARY, SECONDARY } from './ui';

const MAX_PHOTO = 10 * 1024 * 1024;

export function OverviewSection({ profile, user, t, notify, onRefresh }: { profile: PatientProfile; user: AuthUser; t: ProfileText; notify: Notify; onRefresh: () => Promise<void> | void }) {
  const [photo, setPhoto] = useState('');
  const [picked, setPicked] = useState<{ file: File; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const { photoUploadId } = profile;

  useEffect(() => {
    if (!photoUploadId) return setPhoto('');
    let url = '';
    let gone = false;
    fetchFile('/api/patient/photo').then(
      (blob) => {
        if (gone) return;
        url = URL.createObjectURL(blob);
        setPhoto(url);
      },
      () => {}, // The initial is shown instead
    );
    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [photoUploadId]);
  useEffect(() => () => {
    if (picked) URL.revokeObjectURL(picked.url);
  }, [picked]);

  const run = async (action: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await action();
      await onRefresh();
      notify(done);
      setPicked(null);
    } catch (err) {
      notify(messageOf(err, t.failed), 'error');
    } finally {
      setBusy(false);
      setRemoving(false);
    }
  };
  const upload = (file: File) => {
    const body = new FormData();
    body.append('file', file);
    return apiFetch('/api/uploads/profile', { method: 'POST', body });
  };

  const parts: Array<[string, unknown, string]> = [
    [t.fullName, profile.fullName, 'personal'],
    [t.dob, profile.dateOfBirth, 'personal'],
    [t.gender, profile.sex, 'personal'],
    [t.bloodGroup, profile.bloodGroup, 'medical'],
    [t.mobile, profile.phone, 'contact'],
    [t.address, profile.address, 'address'],
    [t.emergency, profile.emergencyContactName && profile.emergencyContactPhone, 'emergency'],
    [t.photo, photoUploadId, 'overview'],
  ];
  const missing = parts.filter(([, filled]) => !filled);
  const percent = Math.round(((parts.length - missing.length) / parts.length) * 100);
  const picture = picked?.url || photo;

  return (
    <Card id="overview" icon={<User className="w-5 h-5" />} title={t.overview}>
      <div className="flex flex-col sm:flex-row gap-5">
        <div className="shrink-0 w-24 h-24 rounded-full bg-[#dcfce7] text-[#15803d] overflow-hidden flex items-center justify-center text-3xl font-bold">
          {picture ? <img src={picture} alt={t.photo} className="w-full h-full object-cover" /> : (profile.fullName || user.name).trim().charAt(0).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1 space-y-3">
          <div>
            <p className="text-lg font-semibold text-[#0e3a20] break-words">{profile.fullName || user.name}</p>
            <p className="text-sm text-[#4b6353] break-all">{user.email}</p>
          </div>
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label={t.photo}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              if (file.size > MAX_PHOTO) return notify(t.photoTooBig, 'error');
              setPicked({ file, url: URL.createObjectURL(file) });
            }}
          />
          <div className="flex flex-wrap gap-2">
            {picked ? (
              <>
                <button type="button" disabled={busy} onClick={() => run(() => upload(picked.file), t.photoSaved)} className={PRIMARY}>{busy ? t.saving : t.photoUse}</button>
                <button type="button" disabled={busy} onClick={() => setPicked(null)} className={SECONDARY}>{t.cancel}</button>
              </>
            ) : (
              <>
                <button type="button" onClick={() => input.current?.click()} className={`${SECONDARY} inline-flex items-center gap-2`}>
                  <Camera className="w-4 h-4" /> {photoUploadId ? t.photoChange : t.photoUpload}
                </button>
                {photoUploadId && <button type="button" onClick={() => setRemoving(true)} className={SECONDARY}>{t.photoRemove}</button>}
              </>
            )}
          </div>
          <p className="text-xs text-[#4b6353]">{picked ? t.photoNew : t.photoHint}</p>
        </div>
        <div className="sm:w-64 space-y-2">
          <p className="text-sm font-semibold text-[#0e3a20]">{t.complete(percent)}</p>
          <div role="progressbar" aria-label={t.overview} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} className="h-2 rounded-full bg-[#dce6df] overflow-hidden">
            <div className="h-full bg-[#15803d]" style={{ width: `${percent}%` }} />
          </div>
          {missing.length === 0 ? (
            <p className="text-xs text-[#4b6353]">{t.allDone}</p>
          ) : (
            <p className="text-xs text-[#4b6353]">
              {t.stillMissing}:{' '}
              {missing.map(([name, , section], i) => (
                <span key={name}>
                  {i > 0 && ', '}
                  <a href={`#profile-${section}`} className="underline">{name}</a>
                </span>
              ))}
            </p>
          )}
        </div>
      </div>
      {removing && (
        <Modal title={t.photoRemoveAsk} onClose={() => setRemoving(false)}>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRemoving(false)} className={SECONDARY}>{t.cancel}</button>
            <button type="button" disabled={busy} onClick={() => run(() => apiFetch(`/api/uploads/${photoUploadId}`, { method: 'DELETE' }), t.photoRemoved)} className={DANGER}>{t.photoRemove}</button>
          </div>
        </Modal>
      )}
    </Card>
  );
}
