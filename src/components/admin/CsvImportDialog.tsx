import { useState } from 'react';
import { Modal, PRIMARY, SECONDARY } from '../profile/ui';

export interface CsvRequest {
  csvText: string;
  defaultVerificationStatus: 'pending' | 'verified';
  updateDuplicates: boolean;
}

export interface CsvPreview {
  totalRows: number;
  ignoredRows: number;
  newCount: number;
  existingCount: number;
  repeatedInFile: number;
  possibleDuplicateCount: number;
  possibleDuplicates: Array<{ name: string; district: string; similarTo: string }>;
  errorCount: number;
  errors: Array<{ row: number; reason: string }>;
  currentTotal: number;
}

/** Nothing is saved until the admin has seen these numbers and agreed. */
export function CsvImportDialog({ fileName, preview, initialUpdate, busy, onCancel, onConfirm }: {
  fileName: string;
  preview: CsvPreview;
  initialUpdate: boolean;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (updateDuplicates: boolean) => void;
}) {
  const [update, setUpdate] = useState(initialUpdate);
  const changes = preview.newCount + (update ? preview.existingCount : 0);
  const rows: Array<[string, number]> = [
    ['Rows in the file', preview.totalRows],
    ['New hospitals to add', preview.newCount],
    ['Already in the directory', preview.existingCount],
    ['Repeated inside the file (skipped)', preview.repeatedInFile],
    ['Possible duplicates among the new ones', preview.possibleDuplicateCount],
    ['Rows that cannot be used', preview.errorCount],
  ];
  return (
    <Modal title="Check this import" onClose={() => !busy && onCancel()}>
      <div className="space-y-4 text-sm">
        <p className="text-[#4b6353] break-words">{fileName}: nothing has been saved yet.</p>
        <dl className="divide-y divide-[#dce6df] rounded-xl border border-[#dce6df]">
          {rows.map(([label, count]) => (
            <div key={label} className="flex justify-between gap-3 px-3 py-2">
              <dt>{label}</dt>
              <dd className="font-semibold tabular-nums">{count}</dd>
            </div>
          ))}
        </dl>
        {preview.ignoredRows > 0 && (
          <p className="text-amber-800">Only the first 1,000 rows are read. {preview.ignoredRows} rows will be left out.</p>
        )}
        {preview.possibleDuplicates.length > 0 && (
          <details>
            <summary className="cursor-pointer font-medium">Show possible duplicates</summary>
            <ul className="mt-2 max-h-40 overflow-y-auto space-y-1 text-xs text-[#4b6353]">
              {preview.possibleDuplicates.map((d, i) => (
                <li key={i}>{d.name} ({d.district}) looks like {d.similarTo}</li>
              ))}
            </ul>
          </details>
        )}
        {preview.errors.length > 0 && (
          <details>
            <summary className="cursor-pointer font-medium">Show rows that cannot be used</summary>
            <ul className="mt-2 max-h-40 overflow-y-auto space-y-1 text-xs text-amber-800">
              {preview.errors.map((e, i) => <li key={i}>Row {e.row}: {e.reason}</li>)}
            </ul>
          </details>
        )}
        {preview.existingCount > 0 && (
          <label className="flex items-start gap-2 cursor-pointer">
            <input type="checkbox" checked={update} disabled={busy} onChange={(e) => setUpdate(e.target.checked)} className="mt-0.5 accent-[#15803d]" />
            <span>
              Overwrite the {preview.existingCount} existing hospitals with the file's details
              <span className="block text-xs text-[#4b6353]">Otherwise they stay exactly as they are.</span>
            </span>
          </label>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onCancel} disabled={busy} className={SECONDARY}>Cancel</button>
          <button type="button" onClick={() => onConfirm(update)} disabled={busy || changes === 0} className={PRIMARY}>
            {busy ? 'Importing...' : changes === 0 ? 'Nothing to import' : `Import ${changes} hospitals`}
          </button>
        </div>
      </div>
    </Modal>
  );
}
