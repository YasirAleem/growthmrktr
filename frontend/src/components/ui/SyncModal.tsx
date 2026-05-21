import { useState, useEffect } from 'react';
import { X, RefreshCw, ChevronDown, AlertCircle } from 'lucide-react';
import { get } from '../../api/client';
import type { Integration } from '../../types';

interface AdAccount {
  id: string;
  name: string;
  account_id: string;
}

interface Props {
  clientId: string;
  onClose: () => void;
  onSync: (adAccountId: string, since: string, until: string) => Promise<void>;
}

export default function SyncModal({ clientId, onClose, onSync }: Props) {
  const today = new Date();
  const yyyy = today.getFullYear();
  const mm = String(today.getMonth() + 1).padStart(2, '0');
  const dd = String(today.getDate()).padStart(2, '0');

  const [adAccountId, setAdAccountId] = useState('');
  const [since, setSince] = useState(`${yyyy}-${mm}-01`);
  const [until, setUntil] = useState(`${yyyy}-${mm}-${dd}`);
  const [syncing, setSyncing] = useState(false);
  const [connected, setConnected] = useState(false);
  const [accounts, setAccounts] = useState<AdAccount[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(false);
  const [dateError, setDateError] = useState('');
  const [syncError, setSyncError] = useState('');

  useEffect(() => {
    get<Integration>(`/integrations/meta?clientId=${clientId}`)
      .then(data => {
        if (data.ad_account_id) setAdAccountId(data.ad_account_id);
        setConnected(data.connected);

        if (data.connected) {
          setLoadingAccounts(true);
          get<{ accounts: AdAccount[] }>(`/meta/accounts?clientId=${clientId}`)
            .then(res => {
              setAccounts(res.accounts || []);
              // Pre-select saved account if it's in the list
              if (data.ad_account_id && res.accounts?.length) {
                const match = res.accounts.find(a => a.id === data.ad_account_id);
                if (match) setAdAccountId(match.id);
                else setAdAccountId(data.ad_account_id);
              } else if (res.accounts?.length) {
                setAdAccountId(res.accounts[0].id);
              }
            })
            .catch(() => {})
            .finally(() => setLoadingAccounts(false));
        }
      })
      .catch(() => {});
  }, [clientId]);

  const handleSinceChange = (value: string) => {
    setSince(value);
    setDateError('');
    if (value && until && value > until) {
      setDateError('"From" date cannot be after "To" date');
    }
  };

  const handleUntilChange = (value: string) => {
    setUntil(value);
    setDateError('');
    if (since && value && since > value) {
      setDateError('"From" date cannot be after "To" date');
    }
  };

  const handleSync = async () => {
    if (!adAccountId || dateError) return;
    setSyncing(true);
    setSyncError('');
    try {
      await onSync(adAccountId, since, until);
      onClose();
    } catch (err: any) {
      setSyncError(err?.message || 'Sync failed. Check your credentials and try again.');
    } finally {
      setSyncing(false);
    }
  };

  const canSync = adAccountId && since && until && !dateError && !syncing;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />

      {/* Modal */}
      <div className="relative bg-dark-card border border-dark-border rounded-xl w-full max-w-md mx-4 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-dark-border">
          <h2 className="text-text-primary font-semibold text-base">Sync Meta Ads Data</h2>
          <button
            onClick={onClose}
            className="text-text-muted hover:text-text-primary transition-colors p-1 rounded"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Not connected warning */}
          {!connected && (
            <div className="flex items-start gap-2 bg-brand-yellow/10 border border-brand-yellow/30 rounded-lg px-4 py-3">
              <AlertCircle size={15} className="text-brand-yellow flex-shrink-0 mt-0.5" />
              <p className="text-brand-yellow text-xs leading-relaxed">
                No Meta Ads integration connected. Go to{' '}
                <a href="/integrations" className="underline font-medium" onClick={onClose}>Integrations</a>{' '}
                to add your credentials. Syncing without credentials will return demo data.
              </p>
            </div>
          )}

          {/* Sync error */}
          {syncError && (
            <div className="flex items-start gap-2 bg-red-500/10 border border-red-500/30 rounded-lg px-4 py-3">
              <AlertCircle size={15} className="text-red-400 flex-shrink-0 mt-0.5" />
              <p className="text-red-400 text-xs leading-relaxed">{syncError}</p>
            </div>
          )}

          {/* Ad Account dropdown */}
          <div>
            <label className="text-text-secondary text-sm mb-2 block">Ad Account</label>
            {loadingAccounts ? (
              <div className="flex items-center gap-3 bg-dark-bg border border-dark-border rounded-lg px-4 py-3">
                <RefreshCw size={14} className="animate-spin text-text-muted" />
                <span className="text-text-muted text-sm">Loading accounts…</span>
              </div>
            ) : accounts.length > 0 ? (
              <div className="relative">
                <select
                  value={adAccountId}
                  onChange={e => setAdAccountId(e.target.value)}
                  className="w-full appearance-none bg-dark-bg border border-dark-border rounded-lg px-4 py-3 pr-10 text-text-primary text-sm outline-none focus:border-brand-green transition-colors cursor-pointer"
                >
                  {accounts.map(acc => (
                    <option key={acc.id} value={acc.id} className="bg-dark-card">
                      {acc.name} ({acc.id})
                    </option>
                  ))}
                </select>
                <ChevronDown
                  size={15}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none"
                />
              </div>
            ) : (
              /* Fallback: text input if not connected or accounts fetch failed */
              <input
                type="text"
                value={adAccountId}
                onChange={e => setAdAccountId(e.target.value)}
                placeholder="e.g. act_1234567890"
                className="w-full bg-dark-bg border border-dark-border rounded-lg px-4 py-3 text-text-primary text-sm outline-none focus:border-brand-green transition-colors placeholder:text-text-muted"
              />
            )}
            {!connected && (
              <p className="text-text-muted text-xs mt-1.5">
                Connect Meta Ads in <strong className="text-text-secondary">Integrations</strong> to auto-load accounts.
              </p>
            )}
          </div>

          {/* Date Range */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-text-secondary text-sm mb-2 block">From</label>
              <input
                type="date"
                value={since}
                max={until || undefined}
                onChange={e => handleSinceChange(e.target.value)}
                style={{ colorScheme: 'dark' }}
                className="w-full bg-dark-bg border border-dark-border rounded-lg px-4 py-3 text-text-primary text-sm outline-none focus:border-brand-green transition-colors"
              />
            </div>
            <div>
              <label className="text-text-secondary text-sm mb-2 block">To</label>
              <input
                type="date"
                value={until}
                min={since || undefined}
                onChange={e => handleUntilChange(e.target.value)}
                style={{ colorScheme: 'dark' }}
                className="w-full bg-dark-bg border border-dark-border rounded-lg px-4 py-3 text-text-primary text-sm outline-none focus:border-brand-green transition-colors"
              />
            </div>
          </div>

          {dateError && (
            <div className="flex items-center gap-2 text-brand-red text-xs">
              <AlertCircle size={13} />
              {dateError}
            </div>
          )}

          {/* Sync button */}
          <button
            onClick={handleSync}
            disabled={!canSync}
            className="w-full flex items-center justify-center gap-2 py-3.5 rounded-lg bg-brand-green text-dark-bg font-semibold text-sm hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <RefreshCw size={15} className={syncing ? 'animate-spin' : ''} />
            {syncing ? 'Syncing...' : 'Sync Now'}
          </button>
        </div>
      </div>
    </div>
  );
}
