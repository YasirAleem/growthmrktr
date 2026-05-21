import { useState, useEffect } from 'react';
import { Eye, EyeOff, Save, Trash2, Info } from 'lucide-react';
import Header from '../components/layout/Header';
import Badge from '../components/ui/Badge';
import { get, post, del } from '../api/client';
import type { Integration } from '../types';

interface FieldProps {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}

function SecretField({ label, value, onChange, placeholder }: FieldProps) {
  const [show, setShow] = useState(false);
  return (
    <div>
      <label className="block text-text-secondary text-sm mb-2">{label}</label>
      <div className="flex items-center bg-dark-bg border border-dark-border rounded-md px-3 py-2.5 gap-2">
        <input
          type={show ? 'text' : 'password'}
          value={value}
          onChange={e => onChange(e.target.value)}
          placeholder={placeholder}
          className="bg-transparent text-text-primary flex-1 outline-none text-sm font-mono"
        />
        <button
          type="button"
          onClick={() => setShow(s => !s)}
          className="text-text-muted hover:text-text-secondary transition-colors"
        >
          {show ? <EyeOff size={15} /> : <Eye size={15} />}
        </button>
      </div>
    </div>
  );
}

const clientId = 'cheeky-denver';

export default function Integrations() {
  // ── Meta Ads state ──
  const [metaIntegration, setMetaIntegration] = useState<Integration | null>(null);
  const [appId, setAppId] = useState('');
  const [appSecret, setAppSecret] = useState('');
  const [accessToken, setAccessToken] = useState('');
  const [adAccountId, setAdAccountId] = useState('');
  const [metaSaving, setMetaSaving] = useState(false);
  const [metaRemoving, setMetaRemoving] = useState(false);

  // ── GoHighLevel state ──
  const [ghlIntegration, setGhlIntegration] = useState<Integration | null>(null);
  const [ghlToken, setGhlToken] = useState('');
  const [ghlLocationId, setGhlLocationId] = useState('');
  const [ghlSaving, setGhlSaving] = useState(false);
  const [ghlRemoving, setGhlRemoving] = useState(false);

  useEffect(() => {
    get<Integration>(`/integrations/meta?clientId=${clientId}`).then(data => {
      setMetaIntegration(data);
      if (data.app_id) setAppId(data.app_id);
      if (data.ad_account_id) setAdAccountId(data.ad_account_id);
    });
    get<Integration & { location_id?: string }>(`/integrations/ghl?clientId=${clientId}`).then(data => {
      setGhlIntegration(data);
      if (data.location_id) setGhlLocationId(data.location_id);
    });
  }, []);

  // ── Meta handlers ──
  const handleMetaSave = async () => {
    if (!appId || !appSecret || !accessToken) return;
    setMetaSaving(true);
    try {
      const result = await post<Integration>('/integrations/meta', {
        clientId, app_id: appId, app_secret: appSecret, access_token: accessToken, ad_account_id: adAccountId,
      });
      setMetaIntegration(result);
      setAppSecret('');
    } finally {
      setMetaSaving(false);
    }
  };

  const handleMetaRemove = async () => {
    if (!window.confirm('Remove Meta Ads integration? This will disconnect your account.')) return;
    setMetaRemoving(true);
    try {
      await del<Integration>(`/integrations/meta?clientId=${clientId}`);
      setMetaIntegration({ connected: false });
      setAppId(''); setAppSecret(''); setAccessToken(''); setAdAccountId('');
    } finally {
      setMetaRemoving(false);
    }
  };

  // ── GHL handlers ──
  const handleGhlSave = async () => {
    if (!ghlToken || !ghlLocationId) return;
    setGhlSaving(true);
    try {
      const result = await post<Integration>('/integrations/ghl', { clientId, private_token: ghlToken, location_id: ghlLocationId });
      setGhlIntegration(result);
      setGhlToken('');
    } finally {
      setGhlSaving(false);
    }
  };

  const handleGhlRemove = async () => {
    if (!window.confirm('Remove GoHighLevel integration?')) return;
    setGhlRemoving(true);
    try {
      await del<Integration>(`/integrations/ghl?clientId=${clientId}`);
      setGhlIntegration({ connected: false });
      setGhlToken(''); setGhlLocationId('');
    } finally {
      setGhlRemoving(false);
    }
  };

  const metaConnected = metaIntegration?.connected ?? false;
  const ghlConnected = ghlIntegration?.connected ?? false;

  return (
    <div className="flex flex-col h-screen">
      <Header breadcrumb={[]} showActions={false} />
      <div className="flex-1 overflow-y-auto p-8 ml-[200px]">
        <div className="mb-8">
          <h1 className="text-2xl font-semibold text-text-primary">Integrations</h1>
          <p className="text-text-secondary text-sm mt-1">Connect your ad platforms to automatically sync campaign data.</p>
        </div>

        <div className="max-w-3xl space-y-6">
          {/* ── Meta Ads Card ── */}
          <div className="bg-dark-card border border-dark-border rounded-lg p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-[#1877F2] flex items-center justify-center text-white font-bold text-lg">f</div>
                <div>
                  <p className="text-text-primary font-medium">Meta Ads</p>
                  <p className="text-text-secondary text-xs">Facebook & Instagram Ads API</p>
                </div>
              </div>
              <Badge status={metaConnected ? 'Connected' : 'Disconnected'} />
            </div>

            <div className="flex items-start gap-3 bg-dark-bg border border-dark-border rounded-md px-4 py-3">
              <Info size={14} className="text-text-muted mt-0.5 shrink-0" />
              <p className="text-text-secondary text-xs leading-relaxed">
                You'll need a Meta Developer App with <code className="text-text-primary bg-dark-hover px-1 rounded text-[11px]">ads_read</code> permission.
                Get your credentials from{' '}
                <a href="https://developers.facebook.com" target="_blank" rel="noreferrer" className="text-brand-blue underline hover:no-underline">
                  developers.facebook.com
                </a>
              </p>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-text-secondary text-sm mb-2">App ID</label>
                <div className="flex items-center bg-dark-bg border border-dark-border rounded-md px-3 py-2.5 gap-2">
                  <input
                    type="text"
                    value={appId}
                    onChange={e => setAppId(e.target.value)}
                    placeholder="123456789012345"
                    className="bg-transparent text-text-primary flex-1 outline-none text-sm font-mono"
                  />
                </div>
              </div>
              <SecretField label="App Secret" value={appSecret} onChange={setAppSecret} placeholder="••••••••••••••••••••••••••" />
              <SecretField label="Access Token" value={accessToken} onChange={setAccessToken} placeholder="EAAxxxxxxxxxxxxxxxxx..." />
              <div>
                <label className="block text-text-secondary text-sm mb-2">Ad Account ID <span className="text-text-muted">(optional, e.g. act_1234567890)</span></label>
                <div className="flex items-center bg-dark-bg border border-dark-border rounded-md px-3 py-2.5 gap-2">
                  <input
                    type="text"
                    value={adAccountId}
                    onChange={e => setAdAccountId(e.target.value)}
                    placeholder="act_1234567890"
                    className="bg-transparent text-text-primary flex-1 outline-none text-sm font-mono"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3 pt-1">
              <button
                onClick={handleMetaSave}
                disabled={metaSaving || !appId || !appSecret || !accessToken}
                className="flex items-center gap-2 px-4 py-2 bg-brand-green text-dark-bg rounded-md text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Save size={14} />
                {metaSaving ? 'Saving...' : 'Update Credentials'}
              </button>
              {metaConnected && (
                <button
                  onClick={handleMetaRemove}
                  disabled={metaRemoving}
                  className="flex items-center gap-2 px-4 py-2 bg-brand-red/90 hover:bg-brand-red text-white rounded-md text-sm font-medium transition-colors disabled:opacity-50"
                >
                  <Trash2 size={14} />
                  {metaRemoving ? 'Removing...' : 'Remove'}
                </button>
              )}
            </div>
          </div>

          {/* ── GoHighLevel Card ── */}
          <div className="bg-dark-card border border-dark-border rounded-lg p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-[#16a34a] flex items-center justify-center text-white font-bold text-base">G</div>
                <div>
                  <p className="text-text-primary font-medium">GoHighLevel</p>
                  <p className="text-text-secondary text-xs">CRM & Pipeline Data</p>
                </div>
              </div>
              <Badge status={ghlConnected ? 'Connected' : 'Disconnected'} />
            </div>

            <div className="flex items-start gap-3 bg-dark-bg border border-dark-border rounded-md px-4 py-3">
              <Info size={14} className="text-text-muted mt-0.5 shrink-0" />
              <p className="text-text-secondary text-xs leading-relaxed">
                You'll need a Private Integration with <strong className="text-text-primary">Contacts</strong>, <strong className="text-text-primary">Opportunities</strong>, <strong className="text-text-primary">Pipelines</strong>, and <strong className="text-text-primary">Locations</strong> scopes.
                Create one in <strong className="text-text-primary">Settings → Private Integrations</strong> in your GHL agency view.
              </p>
            </div>

            <div className="space-y-4">
              <SecretField
                label="Private Integration Token"
                value={ghlToken}
                onChange={setGhlToken}
                placeholder="••••••••••••••••••••••••••••••••••••••"
              />
              <div>
                <label className="block text-text-secondary text-sm mb-2">Location ID <span className="text-text-muted text-xs">(found in Settings → Business Profile)</span></label>
                <div className="flex items-center bg-dark-bg border border-dark-border rounded-md px-3 py-2.5 gap-2">
                  <input
                    type="text"
                    value={ghlLocationId}
                    onChange={e => setGhlLocationId(e.target.value)}
                    placeholder="xxxxxxxxxxxxxxxxxxxxxxxx"
                    className="bg-transparent text-text-primary flex-1 outline-none text-sm font-mono"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3 pt-1">
              <button
                onClick={handleGhlSave}
                disabled={ghlSaving || !ghlToken || !ghlLocationId}
                className="flex items-center gap-2 px-4 py-2 bg-brand-green text-dark-bg rounded-md text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Save size={14} />
                {ghlSaving ? 'Saving...' : 'Update Credentials'}
              </button>
              {ghlConnected && (
                <button
                  onClick={handleGhlRemove}
                  disabled={ghlRemoving}
                  className="flex items-center gap-2 px-4 py-2 bg-brand-red/90 hover:bg-brand-red text-white rounded-md text-sm font-medium transition-colors disabled:opacity-50"
                >
                  <Trash2 size={14} />
                  {ghlRemoving ? 'Removing...' : 'Remove'}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
