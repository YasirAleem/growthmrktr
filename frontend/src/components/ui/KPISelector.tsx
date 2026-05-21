import { useState, useEffect, useRef } from 'react';
import { SlidersHorizontal, Check, GripVertical } from 'lucide-react';

export interface KPIDef {
  key: string;
  label: string;
  visible: boolean;
}

const DEFAULT_KPIS: KPIDef[] = [
  { key: 'spend',      label: 'Spend',       visible: true },
  { key: 'impressions',label: 'Impressions',  visible: true },
  { key: 'reach',      label: 'Reach',        visible: true },
  { key: 'frequency',  label: 'Frequency',    visible: true },
  { key: 'link_clicks',label: 'Link Clicks',  visible: true },
  { key: 'ctr',        label: 'CTR',          visible: true },
  { key: 'cpc',        label: 'CPC',          visible: true },
  { key: 'cpm',        label: 'CPM',          visible: true },
  { key: 'leads',      label: 'Leads',        visible: true },
  { key: 'cpl',        label: 'CPL',          visible: true },
  { key: 'cpa',        label: 'CPA',          visible: true },
  { key: 'adj_cpa',    label: 'Adj. CPA',     visible: true },
  { key: 'roas',       label: 'ROAS',         visible: true },
  { key: 'adj_roas',   label: 'Adj. ROAS',    visible: true },
  { key: 'hook_rate',  label: 'Hook Rate',    visible: true },
];

const STORAGE_KEY = 'kpi_config';

function loadKPIs(): KPIDef[] {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return DEFAULT_KPIS;
    const parsed: KPIDef[] = JSON.parse(stored);
    // Merge: add any new KPIs that aren't in storage yet
    const keys = new Set(parsed.map(k => k.key));
    const merged = [...parsed];
    for (const d of DEFAULT_KPIS) {
      if (!keys.has(d.key)) merged.push(d);
    }
    return merged;
  } catch {
    return DEFAULT_KPIS;
  }
}

function saveKPIs(kpis: KPIDef[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(kpis));
}

interface Props {
  onChange: (kpis: KPIDef[]) => void;
}

export default function KPISelector({ onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [kpis, setKpis] = useState<KPIDef[]>(loadKPIs);
  const panelRef = useRef<HTMLDivElement>(null);
  const dragIdx = useRef<number | null>(null);

  useEffect(() => { onChange(kpis); }, [kpis]);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const toggle = (key: string) => {
    const updated = kpis.map(k => k.key === key ? { ...k, visible: !k.visible } : k);
    setKpis(updated);
    saveKPIs(updated);
  };

  const selectAll = () => {
    const updated = kpis.map(k => ({ ...k, visible: true }));
    setKpis(updated);
    saveKPIs(updated);
  };

  // Drag-to-reorder
  const onDragStart = (idx: number) => { dragIdx.current = idx; };
  const onDragOver = (e: React.DragEvent, idx: number) => {
    e.preventDefault();
    if (dragIdx.current === null || dragIdx.current === idx) return;
    const updated = [...kpis];
    const [moved] = updated.splice(dragIdx.current, 1);
    updated.splice(idx, 0, moved);
    dragIdx.current = idx;
    setKpis(updated);
    saveKPIs(updated);
  };
  const onDragEnd = () => { dragIdx.current = null; };

  const visibleCount = kpis.filter(k => k.visible).length;

  return (
    <div className="relative" ref={panelRef}>
      <button
        onClick={() => setOpen(o => !o)}
        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-sm transition-colors ${
          open
            ? 'bg-dark-hover border-brand-green text-text-primary'
            : 'bg-dark-card border-dark-border text-text-secondary hover:text-text-primary hover:bg-dark-hover'
        }`}
        title="Customize visible KPIs"
      >
        <SlidersHorizontal size={13} />
        KPIs
        {visibleCount < kpis.length && (
          <span className="text-xs text-text-muted">({visibleCount}/{kpis.length})</span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-9 z-50 w-56 bg-dark-card border border-dark-border rounded-xl shadow-2xl overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-dark-border">
            <span className="text-text-primary text-sm font-semibold">Visible KPIs</span>
            <button
              onClick={selectAll}
              className="text-brand-green text-xs hover:opacity-80 transition-opacity"
            >
              Select all
            </button>
          </div>
          <p className="px-4 py-2 text-text-muted text-xs">Drag to reorder</p>

          {/* KPI list */}
          <div className="max-h-72 overflow-y-auto pb-2">
            {kpis.map((kpi, idx) => (
              <div
                key={kpi.key}
                draggable
                onDragStart={() => onDragStart(idx)}
                onDragOver={e => onDragOver(e, idx)}
                onDragEnd={onDragEnd}
                className="flex items-center gap-2 px-3 py-2 hover:bg-dark-hover cursor-grab active:cursor-grabbing"
              >
                <GripVertical size={13} className="text-text-muted flex-shrink-0" />
                <button
                  onClick={() => toggle(kpi.key)}
                  className={`w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0 transition-colors ${
                    kpi.visible
                      ? 'bg-brand-green text-dark-bg'
                      : 'bg-dark-bg border border-dark-border'
                  }`}
                >
                  {kpi.visible && <Check size={11} strokeWidth={3} />}
                </button>
                <span className={`text-sm ${kpi.visible ? 'text-text-primary' : 'text-text-muted'}`}>
                  {kpi.label}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
