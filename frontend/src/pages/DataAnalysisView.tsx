import React, { useState, useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  BarChart3,
  Upload,
  Trash2,
  Download,
  RefreshCw,
  Sparkles,
  Table,
  TrendingUp,
  Sliders,
  PieChart,
  Loader2,
  AlertCircle,
  RotateCcw,
  FileSpreadsheet
} from 'lucide-react';
import { api, resolveApiUrl } from '../services/api';
import { AnalyticsDatasetProfile, AnalyticsDatasetSummary } from '../types';

interface DataAnalysisViewProps {
  activeProjectId: string;
}

export const DataAnalysisView: React.FC<DataAnalysisViewProps> = ({ activeProjectId }) => {
  const [datasets, setDatasets] = useState<AnalyticsDatasetSummary[]>([]);
  const [activeProfile, setActiveProfile] = useState<AnalyticsDatasetProfile | null>(null);
  const [activeTab, setActiveTab] = useState<'preview' | 'stats' | 'correlations' | 'transform' | 'charts'>('preview');
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Transform Controls State
  const [filterCol, setFilterCol] = useState('');
  const [filterOp, setFilterOp] = useState('>');
  const [filterVal, setFilterVal] = useState('');
  const [groupCol, setGroupCol] = useState('');
  const [aggCol, setAggCol] = useState('');
  const [aggFunc, setAggFunc] = useState('mean');

  // Chart Generator State
  const [chartType, setChartType] = useState<'histogram' | 'bar' | 'scatter' | 'line' | 'heatmap' | 'boxplot'>('histogram');
  const [chartX, setChartX] = useState('');
  const [chartY, setChartY] = useState('');
  const [chartTitle, setChartTitle] = useState('');
  const [reportMd, setReportMd] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadDatasets = async (selectId?: string) => {
    try {
      const res = await api.getAnalyticsDatasets(activeProjectId);
      const list = res.datasets || [];
      setDatasets(list);
      const targetId = selectId || (activeProfile?.id && list.some(d => d.id === activeProfile.id) ? activeProfile.id : list[0]?.id);
      if (targetId) {
        const prof = await api.getAnalyticsProfile(targetId);
        setActiveProfile(prof);
        initSelectorsFromProfile(prof);
      } else {
        setActiveProfile(null);
      }
    } catch (e) {
      console.error('Failed to load analytics datasets:', e);
    }
  };

  const initSelectorsFromProfile = (prof: AnalyticsDatasetProfile) => {
    const allCols = prof.columns.map(c => c.name);
    const numCols = prof.numeric_columns || [];
    const catCols = prof.categorical_columns || [];
    setFilterCol(allCols[0] || '');
    setGroupCol(catCols[0] || allCols[0] || '');
    setAggCol(numCols[0] || allCols[0] || '');
    setChartX(numCols[0] || allCols[0] || '');
    setChartY(numCols[1] || numCols[0] || '');
  };

  useEffect(() => {
    loadDatasets();
  }, [activeProjectId]);

  const handleUploadFile = async (file: File) => {
    setErrorMsg(null);
    setUploading(true);
    try {
      const prof = await api.uploadAnalyticsDataset(file, activeProjectId);
      setActiveProfile(prof);
      initSelectorsFromProfile(prof);
      await loadDatasets(prof.id);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to upload dataset.');
    } finally {
      setUploading(false);
    }
  };

  const handleTransform = async (operation: string, params: Record<string, any> = {}) => {
    if (!activeProfile || busy) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      const updated = await api.transformAnalyticsDataset(activeProfile.id, operation, params);
      setActiveProfile(updated);
      initSelectorsFromProfile(updated);
    } catch (err: any) {
      setErrorMsg(err.message || 'Transformation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    if (!activeProfile || busy) return;
    setBusy(true);
    try {
      const restored = await api.resetAnalyticsDataset(activeProfile.id);
      setActiveProfile(restored);
      initSelectorsFromProfile(restored);
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateChart = async () => {
    if (!activeProfile || busy) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      await api.generateAnalyticsChart(activeProfile.id, {
        chart_type: chartType,
        x_col: chartX || undefined,
        y_col: chartY || undefined,
        title: chartTitle.trim() || undefined
      });
      const updated = await api.getAnalyticsProfile(activeProfile.id);
      setActiveProfile(updated);
      setChartTitle('');
    } catch (err: any) {
      setErrorMsg(err.message || 'Chart generation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateReport = async () => {
    if (!activeProfile || busy) return;
    setBusy(true);
    try {
      const res = await api.getAnalyticsReport(activeProfile.id);
      setReportMd(res.report_markdown);
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteDataset = async (id: string) => {
    try {
      await api.deleteAnalyticsDataset(id);
      setReportMd('');
      await loadDatasets();
    } catch (e) {
      console.error('Delete failed:', e);
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-[#090A0D] text-zinc-100">
      {/* Header */}
      <header className="px-6 py-4 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-4 bg-[#0B0C10]">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
            <BarChart3 className="w-5 h-5 text-emerald-400" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-white tracking-tight">
              Advanced Data Analysis Studio
            </h1>
            <p className="text-xs text-zinc-400">
              CSV, XLSX & JSON profiling, cleaning, correlation matrices, Matplotlib charts & processed dataset export
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.xlsx,.xls,.json,.tsv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleUploadFile(f);
              e.target.value = '';
            }}
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#4F55FF] hover:bg-[#5F65FF] disabled:opacity-50 text-white text-xs font-semibold"
          >
            {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            <span>Upload CSV / XLSX / JSON</span>
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* Left Sidebar: Dataset List */}
        <aside className="lg:col-span-3 border-r border-white/[0.06] bg-[#0B0C10] p-4 overflow-y-auto space-y-2.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 px-1">
            Project Datasets ({datasets.length})
          </div>

          {datasets.length === 0 ? (
            <div className="p-6 text-center rounded-xl border border-dashed border-white/[0.08] text-xs text-zinc-500 space-y-2">
              <FileSpreadsheet className="w-6 h-6 text-zinc-600 mx-auto" />
              <p>Upload any CSV, Excel (.xlsx), or JSON dataset to start automated profiling & visualization.</p>
            </div>
          ) : (
            datasets.map(ds => (
              <div
                key={ds.id}
                onClick={async () => {
                  const prof = await api.getAnalyticsProfile(ds.id);
                  setActiveProfile(prof);
                  initSelectorsFromProfile(prof);
                  setReportMd('');
                }}
                className={`p-3 rounded-xl border cursor-pointer transition-all group ${
                  activeProfile?.id === ds.id
                    ? 'bg-[#4F55FF]/15 border-[#4F55FF]/40'
                    : 'bg-white/[0.02] hover:bg-white/[0.05] border-white/[0.05]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white truncate">{ds.filename}</span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteDataset(ds.id);
                    }}
                    className="opacity-0 group-hover:opacity-100 p-1 text-zinc-500 hover:text-rose-400"
                    title="Delete dataset"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400 mt-1">
                  <span>{ds.row_count} rows × {ds.col_count} cols</span>
                  <span className="uppercase">{ds.file_type}</span>
                </div>
              </div>
            ))
          )}
        </aside>

        {/* Main Analysis Canvas */}
        <div className="lg:col-span-9 overflow-y-auto p-6 space-y-5">
          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center gap-2 text-xs text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {!activeProfile ? (
            <div className="h-full flex flex-col items-center justify-center py-20 text-center text-zinc-500 space-y-3">
              <BarChart3 className="w-10 h-10 text-zinc-600" />
              <div className="text-sm text-zinc-300 font-medium">No dataset selected</div>
              <p className="text-xs max-w-md">
                Upload a CSV, XLSX, or JSON file using the button above to inspect statistics, missing values, correlations, clean transformations, and generate Matplotlib charts.
              </p>
            </div>
          ) : (
            <>
              {/* Metrics Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl bg-[#0F1117] border border-white/[0.06]">
                  <div className="text-[10px] text-zinc-500 uppercase">Shape</div>
                  <div className="text-sm font-semibold text-white mt-0.5">
                    {activeProfile.row_count} × {activeProfile.col_count}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#0F1117] border border-white/[0.06]">
                  <div className="text-[10px] text-zinc-500 uppercase">Missing Cells</div>
                  <div className="text-sm font-semibold text-amber-300 mt-0.5">
                    {activeProfile.total_missing_cells}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#0F1117] border border-white/[0.06]">
                  <div className="text-[10px] text-zinc-500 uppercase">Duplicates</div>
                  <div className="text-sm font-semibold text-zinc-200 mt-0.5">
                    {activeProfile.duplicate_rows}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#0F1117] border border-white/[0.06] flex items-center justify-between">
                  <div>
                    <div className="text-[10px] text-zinc-500 uppercase">Export Clean</div>
                    <div className="flex items-center gap-2 mt-1">
                      <a
                        href={resolveApiUrl(`/api/analytics/datasets/${activeProfile.id}/export?format=csv`)}
                        className="text-[11px] font-mono text-[#7A88FF] hover:underline"
                      >
                        CSV
                      </a>
                      <span className="text-zinc-600">·</span>
                      <a
                        href={resolveApiUrl(`/api/analytics/datasets/${activeProfile.id}/export?format=xlsx`)}
                        className="text-[11px] font-mono text-emerald-400 hover:underline"
                      >
                        XLSX
                      </a>
                    </div>
                  </div>
                  <Download className="w-4 h-4 text-zinc-500" />
                </div>
              </div>

              {/* Sub-Navigation Tabs */}
              <div className="flex flex-wrap items-center gap-1.5 bg-[#0F1117] p-1.5 rounded-xl border border-white/[0.06] w-fit">
                {[
                  { id: 'preview', label: 'Preview', icon: <Table className="w-3.5 h-3.5" /> },
                  { id: 'stats', label: 'Stats & Trends', icon: <TrendingUp className="w-3.5 h-3.5" /> },
                  { id: 'correlations', label: 'Correlations', icon: <Sparkles className="w-3.5 h-3.5" /> },
                  { id: 'transform', label: 'Clean & Transform', icon: <Sliders className="w-3.5 h-3.5" /> },
                  { id: 'charts', label: 'Charts & Report', icon: <PieChart className="w-3.5 h-3.5" /> },
                ].map(t => (
                  <button
                    key={t.id}
                    onClick={() => setActiveTab(t.id as any)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                      activeTab === t.id ? 'bg-[#4F55FF] text-white' : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {t.icon}
                    <span>{t.label}</span>
                  </button>
                ))}
              </div>

              {/* TAB 1: PREVIEW */}
              {activeTab === 'preview' && (
                <div className="rounded-2xl bg-[#0F1117] border border-white/[0.07] overflow-hidden">
                  <div className="overflow-x-auto max-h-[440px]">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-black/40 sticky top-0 text-zinc-300 font-mono text-[11px]">
                        <tr>
                          {activeProfile.columns.map(col => (
                            <th key={col.name} className="px-3 py-2.5 border-b border-white/[0.08] whitespace-nowrap">
                              {col.name}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.04]">
                        {activeProfile.preview_rows.map((row, idx) => (
                          <tr key={idx} className="hover:bg-white/[0.02]">
                            {activeProfile.columns.map(col => (
                              <td key={col.name} className="px-3 py-2 text-zinc-300 whitespace-nowrap font-mono text-[11px]">
                                {row[col.name] === null || row[col.name] === undefined ? (
                                  <span className="text-amber-400/60 italic">null</span>
                                ) : (
                                  String(row[col.name])
                                )}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* TAB 2: STATS & TRENDS */}
              {activeTab === 'stats' && (
                <div className="space-y-4">
                  <div className="rounded-2xl bg-[#0F1117] border border-white/[0.07] overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-black/40 text-zinc-400 text-[11px] uppercase">
                        <tr>
                          <th className="px-4 py-2.5">Column</th>
                          <th className="px-4 py-2.5">Type</th>
                          <th className="px-4 py-2.5">Missing</th>
                          <th className="px-4 py-2.5">Unique</th>
                          <th className="px-4 py-2.5">Statistical Summary</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.05]">
                        {activeProfile.columns.map(c => (
                          <tr key={c.name}>
                            <td className="px-4 py-2.5 font-mono font-semibold text-white">{c.name}</td>
                            <td className="px-4 py-2.5 font-mono text-zinc-400">{c.dtype}</td>
                            <td className="px-4 py-2.5">
                              <span className={c.missing_count > 0 ? 'text-amber-400' : 'text-emerald-400'}>
                                {c.missing_count} ({c.missing_pct}%)
                              </span>
                            </td>
                            <td className="px-4 py-2.5 text-zinc-300">{c.unique_count}</td>
                            <td className="px-4 py-2.5 font-mono text-[11px] text-zinc-300">
                              {c.is_numeric
                                ? `mean=${c.mean} | std=${c.std} | min=${c.min} | med=${c.median} | max=${c.max}`
                                : `top="${c.top_value}" (freq ${c.top_freq})`}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {activeProfile.trends.length > 0 && (
                    <div className="p-4 rounded-2xl bg-[#0F1117] border border-white/[0.07] space-y-2.5">
                      <div className="text-xs font-semibold text-zinc-200">Detected Numeric Trends</div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        {activeProfile.trends.map(t => (
                          <div key={t.column} className="p-3 rounded-xl bg-black/30 border border-white/[0.05] text-xs">
                            <div className="font-mono font-semibold text-white">{t.column}</div>
                            <div className="text-[11px] text-zinc-400 mt-0.5">
                              Direction: <span className="text-emerald-300 capitalize">{t.direction}</span> · Slope: `{t.slope}`
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: CORRELATIONS */}
              {activeTab === 'correlations' && (
                <div className="p-5 rounded-2xl bg-[#0F1117] border border-white/[0.07] space-y-4">
                  {activeProfile.numeric_columns.length < 2 ? (
                    <div className="text-xs text-zinc-500">At least 2 numeric columns are needed for correlation analysis.</div>
                  ) : (
                    <>
                      <div className="text-xs font-semibold text-zinc-200">Strongest Feature Pairs</div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        {activeProfile.top_correlations.map((pair, idx) => (
                          <div key={idx} className="p-3 rounded-xl bg-black/30 border border-white/[0.06] flex items-center justify-between text-xs">
                            <span className="font-mono text-zinc-200 truncate">{pair.col_a} ↔ {pair.col_b}</span>
                            <span className={`font-mono font-bold ${pair.correlation >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                              {pair.correlation}
                            </span>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* TAB 4: CLEAN & TRANSFORM */}
              {activeTab === 'transform' && (
                <div className="space-y-4">
                  <div className="p-5 rounded-2xl bg-[#0F1117] border border-white/[0.07] space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-zinc-200">Quick Data Cleaning</span>
                      <button
                        onClick={handleReset}
                        disabled={busy}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-xs text-zinc-300"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Reset Original
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {[
                        { op: 'drop_duplicates', label: 'Drop Duplicates' },
                        { op: 'drop_missing', label: 'Drop Missing Rows' },
                        { op: 'fill_missing_mean', label: 'Fill Missing (Mean)' },
                        { op: 'fill_missing_median', label: 'Fill Missing (Median)' },
                        { op: 'fill_missing_mode', label: 'Fill Missing (Mode)' },
                        { op: 'normalize_numeric', label: 'Min-Max Normalize' },
                      ].map(btn => (
                        <button
                          key={btn.op}
                          disabled={busy}
                          onClick={() => handleTransform(btn.op)}
                          className="px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-[#4F55FF]/20 border border-white/[0.08] text-xs text-zinc-200"
                        >
                          {btn.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Filter & Group */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="p-4 rounded-2xl bg-[#0F1117] border border-white/[0.07] space-y-3">
                      <div className="text-xs font-semibold text-zinc-200">Filter Rows</div>
                      <div className="grid grid-cols-3 gap-2">
                        <select value={filterCol} onChange={e => setFilterCol(e.target.value)} className="px-2 py-2 rounded-lg bg-black/40 border border-white/[0.08] text-xs">
                          {activeProfile.columns.map(c => <option key={c.name} value={c.name} className="bg-[#0F1117]">{c.name}</option>)}
                        </select>
                        <select value={filterOp} onChange={e => setFilterOp(e.target.value)} className="px-2 py-2 rounded-lg bg-black/40 border border-white/[0.08] text-xs">
                          <option value="==" className="bg-[#0F1117]">==</option>
                          <option value="!=" className="bg-[#0F1117]">!=</option>
                          <option value=">" className="bg-[#0F1117]">&gt;</option>
                          <option value="<" className="bg-[#0F1117]">&lt;</option>
                          <option value="contains" className="bg-[#0F1117]">contains</option>
                        </select>
                        <input value={filterVal} onChange={e => setFilterVal(e.target.value)} placeholder="Value..." className="px-2 py-2 rounded-lg bg-black/40 border border-white/[0.08] text-xs" />
                      </div>
                      <button
                        disabled={busy || !filterVal.trim()}
                        onClick={() => handleTransform('filter_rows', { column: filterCol, operator: filterOp, value: filterVal })}
                        className="px-4 py-1.5 rounded-lg bg-[#4F55FF] text-white text-xs font-semibold disabled:opacity-40"
                      >
                        Apply Filter
                      </button>
                    </div>

                    <div className="p-4 rounded-2xl bg-[#0F1117] border border-white/[0.07] space-y-3">
                      <div className="text-xs font-semibold text-zinc-200">Group & Aggregate</div>
                      <div className="grid grid-cols-3 gap-2">
                        <select value={groupCol} onChange={e => setGroupCol(e.target.value)} className="px-2 py-2 rounded-lg bg-black/40 border border-white/[0.08] text-xs">
                          {activeProfile.columns.map(c => <option key={c.name} value={c.name} className="bg-[#0F1117]">{c.name}</option>)}
                        </select>
                        <select value={aggCol} onChange={e => setAggCol(e.target.value)} className="px-2 py-2 rounded-lg bg-black/40 border border-white/[0.08] text-xs">
                          {activeProfile.columns.map(c => <option key={c.name} value={c.name} className="bg-[#0F1117]">{c.name}</option>)}
                        </select>
                        <select value={aggFunc} onChange={e => setAggFunc(e.target.value)} className="px-2 py-2 rounded-lg bg-black/40 border border-white/[0.08] text-xs">
                          {['mean', 'sum', 'count', 'min', 'max'].map(fn => <option key={fn} value={fn} className="bg-[#0F1117]">{fn}</option>)}
                        </select>
                      </div>
                      <button
                        disabled={busy}
                        onClick={() => handleTransform('group_aggregate', { group_by: groupCol, agg_column: aggCol, agg_func: aggFunc })}
                        className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold disabled:opacity-40"
                      >
                        Group & Summarize
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 5: CHARTS & REPORT */}
              {activeTab === 'charts' && (
                <div className="space-y-5">
                  <div className="p-5 rounded-2xl bg-[#0F1117] border border-white/[0.07] space-y-4">
                    <div className="text-xs font-semibold text-zinc-200">Generate Downloadable Chart</div>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                      <select value={chartType} onChange={e => setChartType(e.target.value as any)} className="px-3 py-2 rounded-xl bg-black/40 border border-white/[0.08] text-xs">
                        <option value="histogram" className="bg-[#0F1117]">Histogram</option>
                        <option value="bar" className="bg-[#0F1117]">Bar Chart</option>
                        <option value="scatter" className="bg-[#0F1117]">Scatter + Trend</option>
                        <option value="line" className="bg-[#0F1117]">Line Trend</option>
                        <option value="heatmap" className="bg-[#0F1117]">Correlation Heatmap</option>
                        <option value="boxplot" className="bg-[#0F1117]">Boxplot</option>
                      </select>

                      <select value={chartX} onChange={e => setChartX(e.target.value)} className="px-3 py-2 rounded-xl bg-black/40 border border-white/[0.08] text-xs">
                        {activeProfile.columns.map(c => <option key={c.name} value={c.name} className="bg-[#0F1117]">X: {c.name}</option>)}
                      </select>

                      <select value={chartY} onChange={e => setChartY(e.target.value)} className="px-3 py-2 rounded-xl bg-black/40 border border-white/[0.08] text-xs">
                        {activeProfile.columns.map(c => <option key={c.name} value={c.name} className="bg-[#0F1117]">Y: {c.name}</option>)}
                      </select>

                      <button
                        disabled={busy}
                        onClick={handleGenerateChart}
                        className="px-4 py-2 rounded-xl bg-[#4F55FF] hover:bg-[#5F65FF] text-white text-xs font-semibold"
                      >
                        {busy ? 'Rendering...' : 'Render Chart'}
                      </button>
                    </div>
                  </div>

                  {/* Rendered Charts Grid */}
                  {activeProfile.charts && activeProfile.charts.length > 0 && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {activeProfile.charts.map(ch => (
                        <div key={ch.id} className="rounded-2xl bg-[#0F1117] border border-white/[0.07] overflow-hidden">
                          <div className="px-4 py-2.5 border-b border-white/[0.05] flex items-center justify-between text-xs">
                            <span className="font-semibold text-white">{ch.title}</span>
                            <a href={ch.image_url} download={`${ch.id}.png`} className="text-[#7A88FF] hover:underline flex items-center gap-1">
                              <Download className="w-3.5 h-3.5" /> PNG
                            </a>
                          </div>
                          <img src={ch.image_url} alt={ch.title} className="w-full h-auto" />
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Executive Markdown Report */}
                  <div className="p-5 rounded-2xl bg-[#0F1117] border border-white/[0.07] space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-zinc-200">Automated Statistical Report</span>
                      <button
                        onClick={handleGenerateReport}
                        disabled={busy}
                        className="px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] text-xs text-zinc-200"
                      >
                        Generate Report
                      </button>
                    </div>
                    {reportMd && (
                      <div className="prose prose-invert prose-sm max-w-none text-xs text-zinc-200 pt-2">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{reportMd}</ReactMarkdown>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
