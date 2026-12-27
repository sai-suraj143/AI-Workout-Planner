import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { SpinnerIcon } from '../components/icons';
import {
  exportMyDataAPI,
  useAcceptPrivacyNotice,
  useDeleteAccount,
  usePrivacyStatus,
  useUpdateModelTrainingConsent,
} from '../services/privacyService';

const formatDate = (value: string | null | undefined): string => {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleString();
};

const Privacy = () => {
  const navigate = useNavigate();
  const { data: status, isLoading, error } = usePrivacyStatus();
  const acceptNotice = useAcceptPrivacyNotice();
  const updateConsent = useUpdateModelTrainingConsent();
  const deleteAccount = useDeleteAccount();

  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const handleExport = async () => {
    setExporting(true);
    setExportError(null);
    try {
      const blob = await exportMyDataAPI();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'adaptivefit-data-export.json';
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setActionMessage('Your data export download has started.');
    } catch {
      setExportError('Could not export your data. Please try again.');
    } finally {
      setExporting(false);
    }
  };

  const handleAcceptNotice = async () => {
    if (!status) return;
    setActionMessage(null);
    await acceptNotice.mutateAsync(status.privacyNoticeVersion);
    setActionMessage(`Accepted privacy notice version ${status.privacyNoticeVersion}.`);
  };

  const handleToggleConsent = async () => {
    if (!status) return;
    const nextValue = !status.user.modelTrainingConsent.granted;
    setActionMessage(null);
    await updateConsent.mutateAsync(nextValue);
    setActionMessage(
      nextValue
        ? 'Model-training consent enabled.'
        : 'Model-training consent withdrawn.',
    );
  };

  const handleDeleteAccount = async () => {
    if (!confirmDelete) return;
    setDeleteError(null);
    try {
      await deleteAccount.mutateAsync();
      navigate('/login');
    } catch {
      setDeleteError('Could not delete your account right now. Please try again.');
    }
  };

  if (isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-ink-secondary">
        <SpinnerIcon className="mr-2 h-4 w-4 text-ink-muted" />
        <span className="text-sm">Loading privacy settings</span>
      </div>
    );
  }

  if (error || !status) {
    return (
      <div className="af-alert-error" role="alert">
        Unable to load privacy settings right now. Please try again later.
      </div>
    );
  }

  const consentGranted = status.user.modelTrainingConsent.granted;

  return (
    <div className="af-enter space-y-6">
      <header className="border-b border-hairline pb-6">
        <p className="text-sm font-medium text-accent-ink">Privacy</p>
        <h1 className="mt-1 text-3xl font-medium tracking-tight text-ink">
          Privacy &amp; data controls
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-ink-secondary">
          Manage your privacy notice acceptance, optional model-training consent, data export,
          and account deletion.
        </p>
      </header>

      {actionMessage && (
        <div role="status" className="af-card border-positive/30 bg-positive-tint/50 py-3 text-sm text-ink">
          {actionMessage}
        </div>
      )}

      {/* Notice & Consent */}
      <section className="grid gap-6 lg:grid-cols-2">
        <div className="af-panel space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-medium text-ink">Privacy notice</h2>
            <span className="af-meta">v{status.privacyNoticeVersion}</span>
          </div>
          <p className="text-sm text-ink-secondary">
            {status.user.privacyNotice
              ? `Accepted version ${status.user.privacyNotice.version} on ${formatDate(status.user.privacyNotice.acceptedAt)}.`
              : 'Not yet accepted.'}
          </p>
          <p className="text-xs text-ink-muted">
            18+ confirmed:{' '}
            {status.user.ageConfirmed
              ? `Yes (${formatDate(status.user.ageConfirmedAt)})`
              : 'Not recorded'}
          </p>
          {status.requiresPrivacyNoticeAcceptance && (
            <button
              type="button"
              onClick={() => void handleAcceptNotice()}
              disabled={acceptNotice.isPending}
              className="af-btn-primary"
            >
              {acceptNotice.isPending ? 'Saving…' : 'Accept current privacy notice'}
            </button>
          )}
        </div>

        <div className="af-panel space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-medium text-ink">Model-training consent</h2>
            <span className={consentGranted ? 'af-status-positive' : 'af-status-neutral'}>
              {consentGranted ? 'Granted' : 'Off'}
            </span>
          </div>
          <p className="text-sm text-ink-secondary">
            Optional and off by default. Controls whether de-identified training records may be
            used to improve future models. You can withdraw consent at any time.
          </p>
          <p className="text-xs text-ink-muted">
            Last updated: {formatDate(status.user.modelTrainingConsent.updatedAt)}
            {status.user.modelTrainingConsent.withdrawnAt
              ? ` · Withdrawn: ${formatDate(status.user.modelTrainingConsent.withdrawnAt)}`
              : ''}
          </p>
          <button
            type="button"
            onClick={() => void handleToggleConsent()}
            disabled={updateConsent.isPending}
            className="af-btn-secondary"
          >
            {updateConsent.isPending
              ? 'Updating…'
              : consentGranted
                ? 'Withdraw consent'
                : 'Grant optional consent'}
          </button>
        </div>
      </section>

      {/* Export & Delete */}
      <section className="grid gap-6 lg:grid-cols-2">
        <div className="af-panel space-y-3">
          <h2 className="text-base font-medium text-ink">Export your data</h2>
          <p className="text-sm text-ink-secondary">
            Download a JSON file containing your account record (excluding password hash),
            fitness profile, workout plans, workout logs, and coaching recommendations.
          </p>
          {exportError && (
            <p className="af-field-error" role="alert">
              {exportError}
            </p>
          )}
          <button
            type="button"
            onClick={() => void handleExport()}
            disabled={exporting}
            className="af-btn-secondary"
          >
            {exporting ? 'Preparing export…' : 'Download JSON export'}
          </button>
        </div>

        <div className="af-panel space-y-3 border-negative/20">
          <h2 className="text-base font-medium text-negative">Delete account</h2>
          <p className="text-sm text-ink-secondary">
            Permanently removes your user account, fitness profile, workout plans, workout logs,
            and coaching recommendations. This cannot be undone.
          </p>
          <label className="flex cursor-pointer items-start gap-2.5 text-sm text-ink">
            <input
              type="checkbox"
              checked={confirmDelete}
              onChange={(e) => setConfirmDelete(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-hairline-strong text-negative focus:ring-negative/40"
            />
            <span>I understand my account and all associated data will be permanently deleted.</span>
          </label>
          {deleteError && (
            <p className="af-field-error" role="alert">
              {deleteError}
            </p>
          )}
          <button
            type="button"
            onClick={() => void handleDeleteAccount()}
            disabled={!confirmDelete || deleteAccount.isPending}
            className="af-btn-danger"
          >
            {deleteAccount.isPending ? 'Deleting account…' : 'Delete my account'}
          </button>
        </div>
      </section>

      {/* Inventory */}
      <section className="af-panel space-y-4">
        <div>
          <h2 className="text-base font-medium text-ink">Collections holding data</h2>
          <p className="mt-0.5 text-sm text-ink-secondary">
            Every MongoDB collection in this application and whether it stores user data.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead>
              <tr className="border-b border-hairline text-xs text-ink-muted">
                <th className="pb-2 pr-4 font-medium">Collection</th>
                <th className="pb-2 pr-4 font-medium">User data</th>
                <th className="pb-2 pr-4 font-medium">Deleted on removal</th>
                <th className="pb-2 font-medium">Contents</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {status.collections.map((col) => (
                <tr key={col.collection}>
                  <td className="py-2.5 pr-4 font-mono text-xs text-ink">{col.collection}</td>
                  <td className="py-2.5 pr-4 text-xs text-ink-secondary">
                    {col.holdsUserData ? 'Yes' : 'No (shared catalog)'}
                  </td>
                  <td className="py-2.5 pr-4 text-xs text-ink-secondary">
                    {col.deletedOnAccountRemoval ? 'Yes' : 'N/A'}
                  </td>
                  <td className="py-2.5 text-xs text-ink-secondary">{col.dataStored}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="af-panel space-y-4">
        <div>
          <h2 className="text-base font-medium text-ink">Third parties</h2>
          <p className="mt-0.5 text-sm text-ink-secondary">
            External services that may process or host application data.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead>
              <tr className="border-b border-hairline text-xs text-ink-muted">
                <th className="pb-2 pr-4 font-medium">Service</th>
                <th className="pb-2 pr-4 font-medium">Purpose</th>
                <th className="pb-2 pr-4 font-medium">Data shared</th>
                <th className="pb-2 font-medium">When active</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {status.thirdParties.map((tp) => (
                <tr key={tp.name}>
                  <td className="py-2.5 pr-4 font-medium text-ink">{tp.name}</td>
                  <td className="py-2.5 pr-4 text-xs text-ink-secondary">{tp.purpose}</td>
                  <td className="py-2.5 pr-4 text-xs text-ink-secondary">{tp.dataShared}</td>
                  <td className="py-2.5 text-xs text-ink-secondary">{tp.conditions}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

export default Privacy;
