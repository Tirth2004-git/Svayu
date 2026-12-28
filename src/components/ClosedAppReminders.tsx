import { useEffect, useState } from 'react';
import { disablePush, enablePush, getPushStatus, type PushStatus, sendTestPush } from '../lib/push';

const STATUS_TEXT: Record<PushStatus, string> = {
  on: 'On. Medicine reminders reach this device while Svayu is closed.',
  off: 'Off. Medicine reminders appear only while Svayu is open.',
  blocked: 'Notifications are blocked for Svayu. Allow them in your browser or phone settings, then come back here.',
  not_configured: 'Not available yet. Whoever runs the Svayu server needs to add the push notification settings.',
  needs_install:
    'On iPhone and iPad, tap Share, choose Add to Home Screen, then open Svayu from the new icon. This needs iOS 16.4 or later.',
  unsupported: 'This browser cannot receive reminders while Svayu is closed.',
};

export function ClosedAppReminders({
  permission,
  onMessage,
  onError,
}: {
  permission: string;
  onMessage: (text: string) => void;
  onError: (text: string) => void;
}) {
  const [status, setStatus] = useState<PushStatus | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getPushStatus()
      .then(setStatus)
      .catch(() => setStatus(null));
  }, [permission]);

  const run = async (work: () => Promise<string>) => {
    setBusy(true);
    try {
      onMessage(await work());
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not change closed-app reminders.');
    } finally {
      setStatus(await getPushStatus().catch(() => null));
      setBusy(false);
    }
  };

  const buttonClass = 'min-h-[42px] px-5 rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-60';

  return (
    <section className="rounded-2xl bg-white border border-[#dce6df] p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="max-w-xl">
          <h2 className="text-base font-semibold text-[#0e3a20]">Medicine reminders when Svayu is closed</h2>
          <p className="text-xs text-[#4b6353]" role="status">
            {status ? STATUS_TEXT[status] : 'Checking this device…'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {status === 'off' && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await enablePush();
                  return 'Closed-app medicine reminders are on for this device.';
                })
              }
              className={`${buttonClass} bg-[#15803d] text-white`}
            >
              Turn on
            </button>
          )}
          {status === 'on' && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  run(async () => `Close Svayu now. A test arrives in about ${await sendTestPush()} seconds.`)
                }
                className={`${buttonClass} bg-[#15803d] text-white`}
              >
                Test with app closed
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await disablePush();
                    return 'Closed-app medicine reminders are off for this device.';
                  })
                }
                className={`${buttonClass} bg-white border border-[#dce6df] text-[#0e3a20]`}
              >
                Turn off
              </button>
            </>
          )}
        </div>
      </div>
      <p className="text-xs text-[#4b6353]">
        Medicine names can show on your lock screen. Meal and water reminders still need Svayu to be open. A phone that is
        off or offline can get a reminder late or not at all, so do not rely on Svayu alone for critical medicines.
      </p>
    </section>
  );
}
