import { AlertTriangle, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { ApiError, apiFetch } from '../../lib/api';
import type { HospitalRecord } from '../../types';
import { DANGER, Field, INPUT, messageOf, Modal, SECONDARY } from '../profile/ui';

const PHRASE = 'DELETE ALL HOSPITALS';
const Problem = ({ text }: { text: string }) =>
  text ? <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">{text}</p> : null;
const Busy = ({ text }: { text: string }) => (
  <span className="inline-flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" />{text}</span>
);

export function DeleteHospitalDialog({ hospital, onClose, onDeleted }: {
  hospital: HospitalRecord;
  onClose: () => void;
  onDeleted: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const remove = async () => {
    setBusy(true);
    setProblem('');
    try {
      await apiFetch(`/api/admin/hospitals/${hospital.id}`, { method: 'DELETE' }, true);
      onDeleted(`${hospital.name} was deleted.`);
    } catch (err) {
      setProblem(messageOf(err, 'Could not delete this hospital. Please try again.'));
      setBusy(false);
    }
  };
  return (
    <Modal title="Delete this hospital?" onClose={() => !busy && onClose()}>
      <div className="space-y-4 text-sm">
        <p><strong className="break-words">{hospital.name}</strong> ({hospital.district}) will be permanently deleted from the directory. This action cannot be undone.</p>
        <Problem text={problem} />
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onClose} disabled={busy} className={SECONDARY}>Cancel</button>
          <button type="button" onClick={remove} disabled={busy} className={DANGER}>{busy ? <Busy text="Deleting..." /> : 'Delete hospital'}</button>
        </div>
      </div>
    </Modal>
  );
}

/** Two steps: typing the words, and then a last warning. */
export function DeleteAllDialog({ total, onClose, onDeleted, onChanged, onExport }: {
  total: number;
  onClose: () => void;
  onDeleted: (message: string) => void;
  /** The directory is not what this dialog showed. */
  onChanged: () => void;
  onExport: () => void;
}) {
  // The number the admin agreed to. It must not follow a later refresh of the page
  const [count, setCount] = useState(total);
  const [typed, setTyped] = useState('');
  const [lastWarning, setLastWarning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  const removeAll = async () => {
    if (busy) return;
    setBusy(true);
    setProblem('');
    try {
      const { deletedCount } = await apiFetch<{ deletedCount: number }>(
        '/api/admin/hospitals/delete-all',
        { method: 'DELETE', body: JSON.stringify({ confirmation: typed, expectedCount: count }) },
        true,
      );
      onDeleted(`${deletedCount} hospitals were deleted.`);
    } catch (err) {
      setProblem(messageOf(err, 'Could not delete the hospitals. Please refresh the page to see what is there.'));
      if (err instanceof ApiError && typeof err.details.currentCount === 'number') {
        setCount(err.details.currentCount);
        onChanged();
      }
      setTyped('');
      setLastWarning(false);
      setBusy(false);
    }
  };

  return (
    <Modal title={lastWarning ? 'This is irreversible' : 'Delete All Hospitals?'} onClose={() => !busy && onClose()}>
      {lastWarning ? (
        <div className="space-y-4 text-sm">
          <p className="flex gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-red-800">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <span>Last warning: <strong>{count} hospitals</strong> will be gone for good, and patients will find none until you add or import new ones. There is no undo.</span>
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={onClose} disabled={busy} className={SECONDARY}>Cancel</button>
            <button type="button" onClick={removeAll} disabled={busy} className={DANGER}>{busy ? <Busy text="Deleting..." /> : `Yes, delete all ${count}`}</button>
          </div>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (typed === PHRASE && count > 0) setLastWarning(true);
          }}
          className="space-y-4 text-sm"
        >
          <p>You are about to permanently delete all hospital records from the directory. This action cannot be undone.</p>
          <p>Records to delete: <strong className="tabular-nums">{count}</strong>. Patients, doctors, reports and all other data are not affected.</p>
          <p>
            Want a copy first?{' '}
            <button type="button" onClick={onExport} className="font-medium text-[#15803d] underline cursor-pointer">Download all hospitals as CSV</button>
          </p>
          <Field label={`Type ${PHRASE} to confirm`}>
            {(field) => <input {...field} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} className={INPUT} />}
          </Field>
          <Problem text={problem} />
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={onClose} className={SECONDARY}>Cancel</button>
            <button type="submit" disabled={typed !== PHRASE || count === 0} className={DANGER}>Permanently Delete</button>
          </div>
        </form>
      )}
    </Modal>
  );
}
