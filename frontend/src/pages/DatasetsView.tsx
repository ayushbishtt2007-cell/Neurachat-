import React, { useState, useRef } from 'react';
import {
  Database,
  Upload,
  FileText,
  Trash2,
  Eye,
  CheckCircle2,
  AlertCircle,
  FileCheck,
  Layers,
  Sparkles,
  Loader2,
  Copy
} from 'lucide-react';
import { DatasetInfo, DatasetPreview, DatasetValidationResult } from '../types';
import { api } from '../services/api';

interface DatasetsViewProps {
  datasets: DatasetInfo[];
  onRefreshDatasets: () => void;
}

export const DatasetsView: React.FC<DatasetsViewProps> = ({ datasets, onRefreshDatasets }) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [validationResult, setValidationResult] = useState<DatasetValidationResult | null>(null);
  const [previewData, setPreviewData] = useState<DatasetPreview | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setErrorMsg(null);
      setIsUploading(true);
      const res = await api.uploadDataset(file);
      setValidationResult(res);
      onRefreshDatasets();
    } catch (err: any) {
      setErrorMsg(err.message || 'Dataset upload failed.');
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handlePreview = async (fileName: string) => {
    try {
      setErrorMsg(null);
      const p = await api.previewDataset(fileName);
      setPreviewData(p);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to preview dataset.');
    }
  };

  const handleDelete = async (fileName: string) => {
    if (!confirm(`Are you sure you want to delete dataset '${fileName}'?`)) return;
    try {
      await api.deleteDataset(fileName);
      if (previewData?.name === fileName) setPreviewData(null);
      onRefreshDatasets();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to delete dataset.');
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-6">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-text-main flex items-center gap-2">
              <Database className="w-5 h-5 text-purple-400" />
              <span>Dataset Studio & Validation</span>
            </h2>
            <p className="text-xs text-text-muted">
              Import, validate, deduplicate, and preview conversational or instruction datasets for fine-tuning.
            </p>
          </div>

          <div>
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileUpload}
              accept=".jsonl,.json,.csv"
              className="hidden"
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-purple-500 hover:bg-purple-600 text-white font-semibold text-xs transition-all shadow-md shadow-purple-500/20 disabled:opacity-40"
            >
              {isUploading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Uploading & Validating...</span>
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4" />
                  <span>Upload Dataset (.jsonl, .json, .csv)</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Error notification */}
        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs flex items-center gap-3">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Validation Result Banner (after upload) */}
        {validationResult && (
          <div className="glass-panel p-5 rounded-2xl border border-purple-500/40 bg-purple-500/5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-text-main">
                <FileCheck className="w-5 h-5 text-accent-secondary" />
                <span>Upload Validation Report</span>
              </div>
              <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full ${
                validationResult.is_valid ? 'bg-accent-secondary/20 text-accent-secondary' : 'bg-red-500/20 text-red-400'
              }`}>
                {validationResult.is_valid ? 'Valid Format' : 'Contains Errors'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
              <div className="bg-surface-secondary p-2.5 rounded-xl border border-border-card">
                <span className="text-[10px] text-text-dim block">Format</span>
                <span className="font-mono font-semibold text-text-main">{validationResult.format_detected}</span>
              </div>
              <div className="bg-surface-secondary p-2.5 rounded-xl border border-border-card">
                <span className="text-[10px] text-text-dim block">Total Records</span>
                <span className="font-mono font-semibold text-text-main">{validationResult.total_records}</span>
              </div>
              <div className="bg-surface-secondary p-2.5 rounded-xl border border-border-card">
                <span className="text-[10px] text-text-dim block">Valid Examples</span>
                <span className="font-mono font-semibold text-accent-secondary">{validationResult.valid_records}</span>
              </div>
              <div className="bg-surface-secondary p-2.5 rounded-xl border border-border-card">
                <span className="text-[10px] text-text-dim block">Duplicates Cleaned</span>
                <span className="font-mono font-semibold text-amber-400">{validationResult.duplicates_removed}</span>
              </div>
              <div className="bg-surface-secondary p-2.5 rounded-xl border border-border-card">
                <span className="text-[10px] text-text-dim block">Empty / Malformed</span>
                <span className="font-mono font-semibold text-text-muted">{validationResult.empty_records + validationResult.invalid_records}</span>
              </div>
            </div>

            {validationResult.warnings.length > 0 && (
              <div className="text-xs text-amber-300 space-y-1">
                {validationResult.warnings.map((w, i) => (
                  <div key={i}>• {w}</div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Datasets Table & Preview Side-by-Side */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Datasets List */}
          <div className="glass-panel rounded-2xl p-5 border border-border-card space-y-4">
            <h3 className="font-semibold text-sm text-text-main flex items-center justify-between">
              <span>Available Datasets ({datasets.length})</span>
              <span className="text-xs text-text-dim font-normal font-mono">Folder: data/datasets/</span>
            </h3>

            <div className="space-y-3">
              {datasets.map((d) => (
                <div
                  key={d.name}
                  className="p-3.5 rounded-xl bg-surface-secondary border border-border-card hover:border-border-light flex items-center justify-between transition-all"
                >
                  <div className="space-y-1 truncate pr-3">
                    <div className="flex items-center gap-2">
                      <FileText className="w-4 h-4 text-purple-400 shrink-0" />
                      <span className="font-medium text-xs text-text-main truncate">{d.name}</span>
                    </div>
                    <div className="flex items-center gap-3 text-[11px] text-text-dim font-mono">
                      <span>{d.total_examples} examples</span>
                      <span>{d.file_size_kb} KB</span>
                      <span className="text-accent-secondary">{d.format}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => handlePreview(d.file_name)}
                      className="p-1.5 rounded-lg bg-surface-main hover:bg-surface-hover text-text-muted hover:text-white transition-colors"
                      title="Preview Records"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDelete(d.file_name)}
                      className="p-1.5 rounded-lg bg-surface-main hover:bg-red-500/20 text-text-muted hover:text-red-400 transition-colors"
                      title="Delete Dataset"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Records Preview Panel */}
          <div className="glass-panel rounded-2xl p-5 border border-border-card space-y-4">
            <h3 className="font-semibold text-sm text-text-main flex items-center justify-between">
              <span>Dataset Preview</span>
              {previewData && (
                <span className="text-xs text-accent-secondary font-mono">
                  {previewData.name} ({previewData.total_count} records)
                </span>
              )}
            </h3>

            {!previewData ? (
              <div className="h-64 flex flex-col items-center justify-center text-text-dim text-xs">
                <FileText className="w-8 h-8 opacity-30 mb-2" />
                <span>Select a dataset on the left to inspect records</span>
              </div>
            ) : (
              <div className="space-y-3 max-h-[500px] overflow-y-auto pr-1">
                {previewData.preview_items.map((item, idx) => {
                  const msgs = item.messages || [];
                  const userMsg = msgs.find((m: any) => m.role === 'user')?.content || '';
                  const asstMsg = msgs.find((m: any) => m.role === 'assistant')?.content || '';

                  return (
                    <div key={idx} className="p-3.5 rounded-xl bg-surface-secondary border border-border-card space-y-2 text-xs">
                      <div className="font-semibold text-accent-primary flex items-center justify-between">
                        <span>Sample #{idx + 1}</span>
                      </div>
                      <div className="space-y-1.5">
                        <div className="p-2 rounded bg-background text-text-main font-mono text-[11px]">
                          <span className="text-text-dim mr-1.5">[User]:</span>
                          {userMsg}
                        </div>
                        <div className="p-2 rounded bg-background text-text-muted font-mono text-[11px] leading-relaxed">
                          <span className="text-accent-secondary mr-1.5">[Assistant]:</span>
                          {asstMsg}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

