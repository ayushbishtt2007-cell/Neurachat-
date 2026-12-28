import React, { useState, useEffect, useRef } from 'react';
import {
  FileText,
  Upload,
  Search,
  Trash2,
  Eye,
  Layers,
  Sparkles,
  GitCompare,
  FileCode2,
  FileSpreadsheet,
  FileArchive,
  Image as ImageIcon,
  CheckCircle2,
  BookOpen,
  Quote,
  Sliders,
  RefreshCw,
  X,
  ExternalLink,
  ChevronRight,
  ShieldCheck
} from 'lucide-react';
import { DocumentItem, DocumentChunkItem, DocumentComparisonResult, ProjectWorkspace } from '../types';
import { api } from '../services/api';

interface DocumentIntelligenceViewProps {
  projects: ProjectWorkspace[];
  activeProjectId: string;
  onSelectProject?: (id: string) => void;
  onOpenChatWithPrompt?: (prompt: string) => void;
}

export const DocumentIntelligenceView: React.FC<DocumentIntelligenceViewProps> = ({
  projects,
  activeProjectId,
  onOpenChatWithPrompt
}) => {
  const [activeTab, setActiveTab] = useState<'library' | 'inspector' | 'search' | 'compare'>('library');
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [selectedProject, setSelectedProject] = useState<string>(activeProjectId || 'all');
  const [searchFilter, setSearchFilter] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Inspector State
  const [inspectedDoc, setInspectedDoc] = useState<(DocumentItem & { content: string; chunks: DocumentChunkItem[] }) | null>(null);

  // Semantic Search State
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchScopeDocId, setSearchScopeDocId] = useState<string>('all');

  // Compare State
  const [compareDocId1, setCompareDocId1] = useState<string>('');
  const [compareDocId2, setCompareDocId2] = useState<string>('');
  const [comparisonResult, setComparisonResult] = useState<DocumentComparisonResult | null>(null);
  const [isComparing, setIsComparing] = useState(false);

  const fetchDocuments = async () => {
    try {
      setIsLoading(true);
      const docs = await api.getDocuments(
        selectedProject !== 'all' ? selectedProject : undefined,
        searchFilter.trim() || undefined
      );
      setDocuments(docs);
      if (docs.length >= 2 && !compareDocId1 && !compareDocId2) {
        setCompareDocId1(docs[0].id);
        setCompareDocId2(docs[1].id);
      }
    } catch (err) {
      console.error('Failed to load documents', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchDocuments();
  }, [selectedProject, searchFilter]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setIsUploading(true);
      await api.uploadDocument(file, selectedProject !== 'all' ? selectedProject : 'proj_default');
      await fetchDocuments();
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (err: any) {
      alert(err.message || 'Failed to upload and index document.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleDelete = async (docId: string, filename: string) => {
    if (!confirm(`Are you sure you want to delete "${filename}" and its vector index?`)) return;
    try {
      await api.deleteDocument(docId);
      if (inspectedDoc?.id === docId) setInspectedDoc(null);
      await fetchDocuments();
    } catch (err: any) {
      alert(err.message || 'Failed to delete document');
    }
  };

  const handleInspect = async (docId: string) => {
    try {
      setIsLoading(true);
      const fullDoc = await api.getDocument(docId);
      setInspectedDoc(fullDoc);
      setActiveTab('inspector');
    } catch (err: any) {
      alert(err.message || 'Failed to load document details');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRunSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!searchQuery.trim()) return;

    try {
      setIsSearching(true);
      const res = await api.searchDocuments(
        searchQuery.trim(),
        selectedProject !== 'all' ? selectedProject : undefined,
        searchScopeDocId !== 'all' ? searchScopeDocId : undefined,
        5
      );
      setSearchResults(res.results || []);
    } catch (err: any) {
      alert(err.message || 'Search failed');
    } finally {
      setIsSearching(false);
    }
  };

  const handleRunCompare = async () => {
    if (!compareDocId1 || !compareDocId2) {
      alert('Please select two distinct documents to compare.');
      return;
    }
    if (compareDocId1 === compareDocId2) {
      alert('Please choose two different documents to compare.');
      return;
    }

    try {
      setIsComparing(true);
      const res = await api.compareDocuments(compareDocId1, compareDocId2);
      setComparisonResult(res);
    } catch (err: any) {
      alert(err.message || 'Comparison failed');
    } finally {
      setIsComparing(false);
    }
  };

  const getFileIcon = (fileType: string) => {
    switch (fileType.toLowerCase()) {
      case 'pdf':
        return <FileText className="w-4 h-4 text-rose-400" />;
      case 'docx':
        return <BookOpen className="w-4 h-4 text-blue-400" />;
      case 'code':
        return <FileCode2 className="w-4 h-4 text-emerald-400" />;
      case 'csv':
        return <FileSpreadsheet className="w-4 h-4 text-amber-400" />;
      case 'archive':
        return <FileArchive className="w-4 h-4 text-yellow-400" />;
      case 'image':
        return <ImageIcon className="w-4 h-4 text-cyan-400" />;
      default:
        return <FileText className="w-4 h-4 text-purple-400" />;
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-6">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header Bar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-text-main flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-purple-400" />
              <span>Document Intelligence & Vector RAG</span>
            </h2>
            <p className="text-xs text-text-muted mt-0.5">
              Multiformat ingestion, semantic chunking, vector embeddings, and verified citation QA.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileUpload}
              className="hidden"
              accept=".pdf,.docx,.txt,.md,.csv,.tsv,.json,.py,.js,.ts,.tsx,.jsx,.html,.css,.sql,.zip,.png,.jpg,.jpeg"
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#7A88FF] hover:bg-[#6875EE] text-white text-xs font-medium transition-colors shadow-sm disabled:opacity-50"
            >
              {isUploading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              <span>{isUploading ? 'Indexing...' : 'Upload & Index Document'}</span>
            </button>
          </div>
        </div>

        {/* Navigation Tabs Bar */}
        <div className="flex items-center gap-2 border-b border-white/[0.08] pb-2 text-xs">
          <button
            onClick={() => setActiveTab('library')}
            className={`px-3 py-1.5 rounded-lg font-medium transition-colors flex items-center gap-1.5 ${
              activeTab === 'library'
                ? 'bg-purple-500/15 text-purple-300 border border-purple-500/30'
                : 'text-zinc-400 hover:text-white hover:bg-white/[0.04]'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Document Library ({documents.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('inspector')}
            className={`px-3 py-1.5 rounded-lg font-medium transition-colors flex items-center gap-1.5 ${
              activeTab === 'inspector'
                ? 'bg-purple-500/15 text-purple-300 border border-purple-500/30'
                : 'text-zinc-400 hover:text-white hover:bg-white/[0.04]'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Chunk Inspector {inspectedDoc ? `(${inspectedDoc.filename})` : ''}</span>
          </button>

          <button
            onClick={() => setActiveTab('search')}
            className={`px-3 py-1.5 rounded-lg font-medium transition-colors flex items-center gap-1.5 ${
              activeTab === 'search'
                ? 'bg-purple-500/15 text-purple-300 border border-purple-500/30'
                : 'text-zinc-400 hover:text-white hover:bg-white/[0.04]'
            }`}
          >
            <Search className="w-3.5 h-3.5" />
            <span>Semantic Search & Citations</span>
          </button>

          <button
            onClick={() => setActiveTab('compare')}
            className={`px-3 py-1.5 rounded-lg font-medium transition-colors flex items-center gap-1.5 ${
              activeTab === 'compare'
                ? 'bg-purple-500/15 text-purple-300 border border-purple-500/30'
                : 'text-zinc-400 hover:text-white hover:bg-white/[0.04]'
            }`}
          >
            <GitCompare className="w-3.5 h-3.5" />
            <span>Document Comparison</span>
          </button>
        </div>

        {/* TAB 1: Document Library */}
        {activeTab === 'library' && (
          <div className="space-y-4">
            {/* Search & Project Filter Controls */}
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={searchFilter}
                  onChange={e => setSearchFilter(e.target.value)}
                  placeholder="Filter documents by filename..."
                  className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-black/20 border border-white/[0.08] text-xs text-text-main placeholder-zinc-500 focus:outline-none focus:border-[#7A88FF]"
                />
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[11px] text-text-muted font-medium whitespace-nowrap">Workspace:</span>
                <select
                  value={selectedProject}
                  onChange={e => setSelectedProject(e.target.value)}
                  className="bg-black/20 border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-text-main focus:outline-none focus:border-[#7A88FF]"
                >
                  <option value="all">All Workspaces</option>
                  {projects.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Document Cards Grid */}
            {isLoading ? (
              <div className="text-center py-12 text-zinc-500 text-xs">
                <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-purple-400" />
                <span>Loading document index...</span>
              </div>
            ) : documents.length === 0 ? (
              <div className="text-center py-14 border border-dashed border-white/[0.08] rounded-2xl p-6">
                <BookOpen className="w-8 h-8 text-zinc-600 mx-auto mb-2" />
                <h3 className="text-sm font-semibold text-text-main">No documents indexed yet</h3>
                <p className="text-xs text-text-muted mt-1 max-w-md mx-auto">
                  Upload a PDF, Word document, Markdown file, code repository zip, or CSV to automatically generate semantic vector embeddings.
                </p>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-4 px-3.5 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs text-zinc-200 transition-colors"
                >
                  Browse Files
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {documents.map(doc => (
                  <div
                    key={doc.id}
                    className="p-4 rounded-xl border border-white/[0.06] bg-white/[0.02] hover:border-white/[0.12] transition-all flex flex-col justify-between space-y-3"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 truncate">
                          <div className="p-1.5 rounded-lg bg-white/[0.04] shrink-0">
                            {getFileIcon(doc.file_type)}
                          </div>
                          <span className="text-xs font-bold text-text-main truncate" title={doc.filename}>
                            {doc.filename}
                          </span>
                        </div>

                        <button
                          onClick={() => handleDelete(doc.id, doc.filename)}
                          title="Delete Document"
                          className="p-1 rounded hover:bg-red-500/10 text-zinc-500 hover:text-red-400 transition-colors shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <p className="text-xs text-text-muted line-clamp-3 leading-relaxed">
                        {doc.preview}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-white/[0.04] space-y-2.5">
                      <div className="flex items-center justify-between text-[10px] text-zinc-500 font-mono">
                        <span className="flex items-center gap-1">
                          <Layers className="w-3 h-3 text-[#7A88FF]" />
                          <span>{doc.total_chunks} Chunks</span>
                        </span>
                        <span>{doc.file_size_kb} KB</span>
                        <span>{new Date(doc.created_at).toLocaleDateString()}</span>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleInspect(doc.id)}
                          className="flex-1 py-1 px-2 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] text-[11px] text-zinc-300 transition-colors flex items-center justify-center gap-1"
                        >
                          <Eye className="w-3 h-3" />
                          <span>Inspect Chunks</span>
                        </button>

                        <button
                          onClick={() => {
                            setSearchScopeDocId(doc.id);
                            setActiveTab('search');
                          }}
                          className="py-1 px-2.5 rounded-lg bg-purple-500/10 hover:bg-purple-500/20 text-[11px] text-purple-300 font-medium transition-colors"
                        >
                          Query
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: Chunk Inspector & Document Reader */}
        {activeTab === 'inspector' && (
          <div className="space-y-4">
            {inspectedDoc ? (
              <div className="space-y-4">
                {/* Inspector Header */}
                <div className="p-4 rounded-xl border border-white/[0.08] bg-white/[0.02] flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <div className="p-2 rounded-lg bg-purple-500/10">
                      {getFileIcon(inspectedDoc.file_type)}
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-text-main">{inspectedDoc.filename}</h3>
                      <div className="flex items-center gap-3 text-[11px] text-text-muted mt-0.5">
                        <span>Type: {inspectedDoc.file_type}</span>
                        <span>Size: {inspectedDoc.file_size_kb} KB</span>
                        <span>Total Characters: {inspectedDoc.char_count}</span>
                        <span className="text-purple-400 font-semibold">{inspectedDoc.chunks?.length || 0} Vector Chunks</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => {
                        setSearchScopeDocId(inspectedDoc.id);
                        setActiveTab('search');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-purple-500/15 border border-purple-500/30 text-purple-300 text-xs font-medium hover:bg-purple-500/25 transition-colors"
                    >
                      Semantic Query This Doc
                    </button>
                    <button
                      onClick={() => setInspectedDoc(null)}
                      className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Chunks List */}
                <div className="space-y-3">
                  <h4 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">
                    Indexed Semantic Chunks & Metadata
                  </h4>

                  <div className="space-y-3">
                    {inspectedDoc.chunks?.map((chk) => (
                      <div
                        key={chk.id}
                        className="p-3.5 rounded-xl border border-white/[0.06] bg-black/20 hover:border-white/[0.12] transition-colors space-y-2"
                      >
                        <div className="flex items-center justify-between text-[11px] text-zinc-400">
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 font-mono font-semibold">
                              Chunk #{chk.chunk_index + 1}
                            </span>
                            {chk.page_number > 1 && (
                              <span className="px-2 py-0.5 rounded bg-blue-500/20 text-blue-300 font-medium">
                                Page {chk.page_number}
                              </span>
                            )}
                            <span className="text-zinc-300 font-semibold truncate max-w-xs">
                              {chk.section_header}
                            </span>
                          </div>

                          <span className="font-mono text-zinc-500 text-[10px]">
                            ~{chk.token_count_est} tokens
                          </span>
                        </div>

                        <p className="text-xs text-text-muted leading-relaxed whitespace-pre-wrap font-sans">
                          {chk.content}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-center py-12 border border-dashed border-white/[0.08] rounded-2xl p-6">
                <Eye className="w-8 h-8 text-zinc-600 mx-auto mb-2" />
                <h3 className="text-sm font-semibold text-text-main">No document selected for inspection</h3>
                <p className="text-xs text-text-muted mt-1">
                  Select "Inspect Chunks" on any document in your Library to examine its section headers, page numbers, and embeddings.
                </p>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: Semantic Search & Citations */}
        {activeTab === 'search' && (
          <div className="space-y-4">
            <form onSubmit={handleRunSearch} className="space-y-3">
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-purple-400 absolute left-3 top-3" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder="Ask a technical question or search across indexed passages..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-black/30 border border-white/[0.1] text-xs text-text-main placeholder-zinc-500 focus:outline-none focus:border-purple-400"
                  />
                </div>

                <select
                  value={searchScopeDocId}
                  onChange={e => setSearchScopeDocId(e.target.value)}
                  className="bg-black/30 border border-white/[0.1] rounded-xl px-3 py-2 text-xs text-text-main focus:outline-none focus:border-purple-400"
                >
                  <option value="all">Entire Document Library</option>
                  {documents.map(d => (
                    <option key={d.id} value={d.id}>
                      {d.filename}
                    </option>
                  ))}
                </select>

                <button
                  type="submit"
                  disabled={isSearching}
                  className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold shadow-sm transition-colors flex items-center justify-center gap-1.5"
                >
                  {isSearching ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                  <span>Run Search</span>
                </button>
              </div>
            </form>

            {/* Results */}
            {isSearching ? (
              <div className="text-center py-10 text-zinc-500 text-xs">
                <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-purple-400" />
                <span>Running vector and keyword hybrid retrieval...</span>
              </div>
            ) : searchResults.length > 0 ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span className="font-semibold text-white">Retrieved Citations ({searchResults.length})</span>
                  {onOpenChatWithPrompt && (
                    <button
                      onClick={() => onOpenChatWithPrompt(`Based on the document citations, ${searchQuery}`)}
                      className="flex items-center gap-1 text-[#7A88FF] hover:underline"
                    >
                      <span>Ask in Chat with Citations</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  )}
                </div>

                <div className="space-y-3">
                  {searchResults.map((res, i) => (
                    <div
                      key={res.chunk_id || i}
                      className="p-4 rounded-xl border border-purple-500/20 bg-purple-500/[0.02] hover:border-purple-500/40 transition-colors space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-md bg-purple-500/20 text-purple-300 font-mono text-[10px] font-bold">
                            [{i + 1}]
                          </span>
                          <span className="text-xs font-bold text-white">{res.filename}</span>
                          {res.page_number > 1 && (
                            <span className="text-[10px] px-2 py-0.5 rounded bg-white/[0.06] text-zinc-300">
                              Page {res.page_number}
                            </span>
                          )}
                          <span className="text-[11px] text-zinc-400 italic">
                            Section: {res.section_header}
                          </span>
                        </div>

                        <div className="flex items-center gap-1 text-[10px] text-emerald-400 font-mono">
                          <span>Score:</span>
                          <span className="font-bold">{Math.round(res.score * 100)}%</span>
                        </div>
                      </div>

                      <p className="text-xs text-text-muted leading-relaxed whitespace-pre-wrap pl-3 border-l-2 border-purple-500/30">
                        "{res.content}"
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ) : searchQuery ? (
              <div className="text-center py-10 text-zinc-500 text-xs border border-dashed border-white/[0.08] rounded-xl p-4">
                No matching passages found for "{searchQuery}". Try different keywords.
              </div>
            ) : null}
          </div>
        )}

        {/* TAB 4: Document Comparison Mode */}
        {activeTab === 'compare' && (
          <div className="space-y-4">
            <div className="p-4 rounded-xl border border-white/[0.08] bg-white/[0.02] space-y-3">
              <h3 className="text-sm font-bold text-text-main flex items-center gap-2">
                <GitCompare className="w-4 h-4 text-purple-400" />
                <span>Side-by-Side Lexical & Structural Comparison</span>
              </h3>
              <p className="text-xs text-text-muted">
                Select two documents from your library to compute vocabulary overlap, common anchors, and unique sections.
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1 font-medium">Document A</label>
                  <select
                    value={compareDocId1}
                    onChange={e => setCompareDocId1(e.target.value)}
                    className="w-full bg-black/30 border border-white/[0.1] rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-purple-400"
                  >
                    <option value="">Select Document A</option>
                    {documents.map(d => (
                      <option key={d.id} value={d.id}>
                        {d.filename} ({d.file_size_kb} KB)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1 font-medium">Document B</label>
                  <select
                    value={compareDocId2}
                    onChange={e => setCompareDocId2(e.target.value)}
                    className="w-full bg-black/30 border border-white/[0.1] rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-purple-400"
                  >
                    <option value="">Select Document B</option>
                    {documents.map(d => (
                      <option key={d.id} value={d.id}>
                        {d.filename} ({d.file_size_kb} KB)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  onClick={handleRunCompare}
                  disabled={isComparing || !compareDocId1 || !compareDocId2}
                  className="px-4 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold shadow-sm transition-colors disabled:opacity-50 flex items-center gap-1.5"
                >
                  {isComparing ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <GitCompare className="w-3.5 h-3.5" />}
                  <span>Compare Documents</span>
                </button>
              </div>
            </div>

            {/* Comparison Results */}
            {comparisonResult && (
              <div className="p-5 rounded-2xl border border-white/[0.08] bg-white/[0.02] space-y-4">
                <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
                  <h4 className="text-sm font-bold text-white">Comparative Synthesis Report</h4>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-zinc-400">Vocabulary Overlap:</span>
                    <span className="text-sm font-bold text-emerald-400 font-mono">
                      {comparisonResult.similarity_score_pct}%
                    </span>
                  </div>
                </div>

                {/* Summary Quote */}
                <p className="text-xs text-zinc-300 italic leading-relaxed p-3 rounded-lg bg-black/20 border border-white/[0.04]">
                  "{comparisonResult.summary}"
                </p>

                {/* Common Anchors */}
                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold text-purple-300 uppercase tracking-wider">
                    Common Key Topics & Lexical Anchors:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {comparisonResult.common_key_topics.map(t => (
                      <span key={t} className="px-2 py-0.5 rounded-md bg-purple-500/10 border border-purple-500/20 text-purple-300 text-[10px] font-mono">
                        {t}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Side by Side Unique Matrix */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                  <div className="p-3.5 rounded-xl border border-white/[0.06] bg-black/20 space-y-2">
                    <h5 className="text-xs font-bold text-blue-300">{comparisonResult.doc1.filename}</h5>
                    <div className="text-[10px] text-zinc-400 space-y-1">
                      <div>Size: {comparisonResult.doc1.char_count} chars</div>
                      <div>Chunks: {comparisonResult.doc1.total_chunks} passages</div>
                    </div>
                    <div className="text-[10px] text-zinc-400 font-semibold pt-1">Unique Key Terms:</div>
                    <div className="flex flex-wrap gap-1">
                      {comparisonResult.doc1.unique_terms_sample.map(term => (
                        <span key={term} className="px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-300 text-[9px] font-mono">
                          {term}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl border border-white/[0.06] bg-black/20 space-y-2">
                    <h5 className="text-xs font-bold text-amber-300">{comparisonResult.doc2.filename}</h5>
                    <div className="text-[10px] text-zinc-400 space-y-1">
                      <div>Size: {comparisonResult.doc2.char_count} chars</div>
                      <div>Chunks: {comparisonResult.doc2.total_chunks} passages</div>
                    </div>
                    <div className="text-[10px] text-zinc-400 font-semibold pt-1">Unique Key Terms:</div>
                    <div className="flex flex-wrap gap-1">
                      {comparisonResult.doc2.unique_terms_sample.map(term => (
                        <span key={term} className="px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-300 text-[9px] font-mono">
                          {term}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
