import React, { useState, useEffect } from 'react';
import {
  Settings as SettingsIcon,
  Sliders,
  ShieldCheck,
  KeyRound,
  User,
  Sun,
  Moon,
  Save,
  Loader2,
  CheckCircle2,
  AlertCircle,
  LogOut,
  Trash2,
  Lock,
  Activity
} from 'lucide-react';
import { api } from '../services/api';
import {
  AuthUser,
  ModelInfo,
  ProviderConfigStatus,
  SecurityAuditLogItem,
  UserPreferences,
  UserSessionInfo
} from '../types';

interface SettingsViewProps {
  currentUser: AuthUser;
  onUserUpdated: (user: AuthUser) => void;
  onLogout: () => void;
  models: ModelInfo[];
  theme: 'dark' | 'light';
  onSetTheme: (t: 'dark' | 'light') => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  currentUser,
  onUserUpdated,
  onLogout,
  models,
  theme,
  onSetTheme
}) => {
  const [activeTab, setActiveTab] = useState<'personalization' | 'account' | 'security'>('personalization');

  // Personalization State
  const [prefs, setPrefs] = useState<UserPreferences>({
    user_id: currentUser.id,
    response_style: 'balanced',
    response_length: 'medium',
    preferred_language: 'English',
    default_model: 'Qwen/Qwen2.5-0.5B-Instruct',
    default_mode: 'balanced',
    auto_extract_memory: true,
    memory_retention_days: 0,
    theme
  });
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [prefsSavedMsg, setPrefsSavedMsg] = useState('');

  // Account & Password State
  const [profileName, setProfileName] = useState(currentUser.name);
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [accountMsg, setAccountMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [sessions, setSessions] = useState<UserSessionInfo[]>([]);

  // Security & Provider Keys State
  const [providers, setProviders] = useState<ProviderConfigStatus[]>([]);
  const [auditLogs, setAuditLogs] = useState<SecurityAuditLogItem[]>([]);
  const [selectedProvider, setSelectedProvider] = useState('gemini');
  const [newApiKey, setNewApiKey] = useState('');
  const [newBaseUrl, setNewBaseUrl] = useState('');
  const [keyStatusMsg, setKeyStatusMsg] = useState('');

  const loadAll = async () => {
    try {
      const [pRes, sessRes, provRes, logsRes] = await Promise.all([
        api.getPreferences(currentUser.id),
        api.getUserSessions(currentUser.id),
        api.getProvidersStatus(),
        api.getSecurityAuditLogs(50)
      ]);
      setPrefs(pRes);
      setSessions(sessRes.sessions || []);
      setProviders(provRes || []);
      setAuditLogs(logsRes.logs || []);
    } catch (e) {
      console.error('Failed to load settings:', e);
    }
  };

  useEffect(() => {
    loadAll();
  }, [currentUser.id]);

  const handleSavePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPrefs(true);
    setPrefsSavedMsg('');
    try {
      const saved = await api.updatePreferences({
        ...prefs,
        user_id: currentUser.id,
        theme
      });
      setPrefs(saved);
      setPrefsSavedMsg('Preferences saved & active in chat.');
      setTimeout(() => setPrefsSavedMsg(''), 3000);
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setAccountMsg(null);
    try {
      const upd = await api.updateUserProfile(currentUser.id, profileName);
      const merged = { ...currentUser, name: upd.name };
      localStorage.setItem('neurachat_user', JSON.stringify(merged));
      onUserUpdated(merged);
      setAccountMsg({ type: 'ok', text: 'Profile name updated.' });
    } catch (err: any) {
      setAccountMsg({ type: 'err', text: err.message });
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setAccountMsg(null);
    try {
      const res = await api.changePassword(currentUser.id, currentPw, newPw);
      setCurrentPw('');
      setNewPw('');
      setAccountMsg({ type: 'ok', text: res.message });
      loadAll();
    } catch (err: any) {
      setAccountMsg({ type: 'err', text: err.message });
    }
  };

  const handleRevokeSession = async (sessId: string) => {
    await api.revokeUserSession(sessId);
    loadAll();
  };

  const handleSaveProviderKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setKeyStatusMsg('');
    await api.updateProviderConfig(selectedProvider, newApiKey.trim(), newBaseUrl.trim(), true);
    setNewApiKey('');
    setNewBaseUrl('');
    setKeyStatusMsg(`Saved configuration securely for ${selectedProvider}.`);
    loadAll();
  };

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-[#090A0D] text-zinc-100">
      {/* Header */}
      <header className="px-6 py-4 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-4 bg-[#0B0C10]">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-white/[0.06] border border-white/[0.1] flex items-center justify-center">
            <SettingsIcon className="w-5 h-5 text-[#7A88FF]" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-white tracking-tight">
              Settings, Security &amp; Personalization
            </h1>
            <p className="text-xs text-zinc-400">
              AI persona preferences, memory privacy controls, PBKDF2 account security, sessions &amp; audit logs
            </p>
          </div>
        </div>

        <div className="flex items-center bg-white/[0.04] p-1 rounded-xl border border-white/[0.06]">
          <button
            onClick={() => setActiveTab('personalization')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium ${
              activeTab === 'personalization' ? 'bg-[#4F55FF] text-white' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Personalization</span>
          </button>
          <button
            onClick={() => setActiveTab('account')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium ${
              activeTab === 'account' ? 'bg-[#4F55FF] text-white' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <User className="w-3.5 h-3.5" />
            <span>Account &amp; Sessions</span>
          </button>
          <button
            onClick={() => setActiveTab('security')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium ${
              activeTab === 'security' ? 'bg-[#4F55FF] text-white' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Keys &amp; Audit Log</span>
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-6">
        {activeTab === 'personalization' && (
          <form onSubmit={handleSavePrefs} className="max-w-3xl mx-auto p-6 rounded-2xl bg-[#0F1117] border border-white/[0.07] space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-xs text-zinc-300">AI Response Style</label>
                <select
                  value={prefs.response_style}
                  onChange={(e) => setPrefs(p => ({ ...p, response_style: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.08] text-xs text-white"
                >
                  <option value="balanced" className="bg-[#0F1117]">Balanced</option>
                  <option value="concise" className="bg-[#0F1117]">Concise &amp; Direct</option>
                  <option value="technical" className="bg-[#0F1117]">Technical / Engineering</option>
                  <option value="friendly" className="bg-[#0F1117]">Friendly &amp; Conversational</option>
                  <option value="executive" className="bg-[#0F1117]">Executive Summary</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs text-zinc-300">Response Length</label>
                <select
                  value={prefs.response_length}
                  onChange={(e) => setPrefs(p => ({ ...p, response_length: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.08] text-xs text-white"
                >
                  <option value="short" className="bg-[#0F1117]">Short</option>
                  <option value="medium" className="bg-[#0F1117]">Medium</option>
                  <option value="detailed" className="bg-[#0F1117]">Detailed</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs text-zinc-300">Preferred Language</label>
                <select
                  value={prefs.preferred_language}
                  onChange={(e) => setPrefs(p => ({ ...p, preferred_language: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.08] text-xs text-white"
                >
                  {['English', 'Hindi', 'Spanish', 'French', 'German', 'Japanese'].map(lang => (
                    <option key={lang} value={lang} className="bg-[#0F1117]">{lang}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs text-zinc-300">Default AI Model</label>
                <select
                  value={prefs.default_model}
                  onChange={(e) => setPrefs(p => ({ ...p, default_model: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.08] text-xs text-white"
                >
                  {models.map(m => (
                    <option key={m.id} value={m.id} className="bg-[#0F1117]">{m.short_name || m.name}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs text-zinc-300">Memory Retention (Days, 0 = Indefinite)</label>
                <input
                  type="number"
                  min={0}
                  max={3650}
                  value={prefs.memory_retention_days}
                  onChange={(e) => setPrefs(p => ({ ...p, memory_retention_days: parseInt(e.target.value || '0', 10) }))}
                  className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.08] text-xs text-white"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs text-zinc-300">Interface Theme</label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onSetTheme('dark')}
                    className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl border text-xs ${
                      theme === 'dark' ? 'bg-[#4F55FF]/20 border-[#4F55FF] text-white' : 'bg-black/30 border-white/[0.08] text-zinc-400'
                    }`}
                  >
                    <Moon className="w-3.5 h-3.5" /> Dark
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetTheme('light')}
                    className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl border text-xs ${
                      theme === 'light' ? 'bg-[#4F55FF]/20 border-[#4F55FF] text-white' : 'bg-black/30 border-white/[0.08] text-zinc-400'
                    }`}
                  >
                    <Sun className="w-3.5 h-3.5" /> Light
                  </button>
                </div>
              </div>
            </div>

            <label className="flex items-center justify-between p-3.5 rounded-xl bg-black/30 border border-white/[0.06] text-xs text-zinc-300 cursor-pointer">
              <div>
                <div className="font-semibold text-white">Automatic Memory Extraction</div>
                <div className="text-[11px] text-zinc-500">Allow NeuraChat to remember preferences mentioned in conversations</div>
              </div>
              <input
                type="checkbox"
                checked={prefs.auto_extract_memory}
                onChange={(e) => setPrefs(p => ({ ...p, auto_extract_memory: e.target.checked }))}
              />
            </label>

            <div className="flex items-center justify-between pt-2">
              {prefsSavedMsg ? (
                <span className="flex items-center gap-1.5 text-xs text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" /> {prefsSavedMsg}
                </span>
              ) : (
                <span />
              )}
              <button
                type="submit"
                disabled={savingPrefs}
                className="flex items-center gap-2 px-5 py-2 rounded-xl bg-[#4F55FF] hover:bg-[#5F65FF] text-white text-xs font-semibold"
              >
                {savingPrefs ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>Save Preferences</span>
              </button>
            </div>
          </form>
        )}

        {activeTab === 'account' && (
          <div className="max-w-3xl mx-auto space-y-5">
            {accountMsg && (
              <div
                className={`p-3.5 rounded-xl border flex items-center gap-2 text-xs ${
                  accountMsg.type === 'ok'
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                }`}
              >
                {accountMsg.type === 'ok' ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
                <span>{accountMsg.text}</span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Profile Info */}
              <form onSubmit={handleUpdateProfile} className="p-5 rounded-2xl bg-[#0F1117] border border-white/[0.07] space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-white">Profile Details</span>
                  <span className="px-2 py-0.5 rounded bg-[#4F55FF]/15 text-[#8D99FF] text-[10px] capitalize">
                    {currentUser.tier} Tier
                  </span>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-zinc-400">Display Name</label>
                  <input
                    type="text"
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.08] text-xs text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-zinc-400">Account Email</label>
                  <input
                    type="email"
                    disabled
                    value={currentUser.email}
                    className="w-full px-3 py-2 rounded-xl bg-black/20 border border-white/[0.05] text-xs text-zinc-500"
                  />
                </div>
                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={onLogout}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 text-xs"
                  >
                    <LogOut className="w-3.5 h-3.5" /> Sign Out
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-[#4F55FF] hover:bg-[#5F65FF] text-white text-xs font-semibold"
                  >
                    Update Profile
                  </button>
                </div>
              </form>

              {/* Change Password */}
              <form onSubmit={handleChangePassword} className="p-5 rounded-2xl bg-[#0F1117] border border-white/[0.07] space-y-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <Lock className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Change Password (Salted PBKDF2)</span>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-zinc-400">Current Password</label>
                  <input
                    type="password"
                    required
                    value={currentPw}
                    onChange={(e) => setCurrentPw(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.08] text-xs text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-zinc-400">New Password (min 6 chars)</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newPw}
                    onChange={(e) => setNewPw(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.08] text-xs text-white"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                >
                  Update Password
                </button>
              </form>
            </div>

            {/* Active Sessions */}
            <div className="p-5 rounded-2xl bg-[#0F1117] border border-white/[0.07] space-y-3">
              <div className="text-xs font-semibold text-white">Session Management ({sessions.length})</div>
              <div className="space-y-2">
                {sessions.map(s => (
                  <div key={s.id} className="p-3 rounded-xl bg-black/30 border border-white/[0.05] flex items-center justify-between text-xs">
                    <div className="min-w-0">
                      <div className="font-mono text-zinc-200 truncate">
                        {s.ip_address || '127.0.0.1'} · {s.revoked ? 'REVOKED' : 'ACTIVE'}
                      </div>
                      <div className="text-[10px] text-zinc-500 truncate">
                        {s.user_agent || 'Browser Session'} · Expires {s.expires_at.slice(0, 10)}
                      </div>
                    </div>
                    {!s.revoked && (
                      <button
                        onClick={() => handleRevokeSession(s.id)}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 text-[11px]"
                      >
                        <Trash2 className="w-3 h-3" /> Revoke
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'security' && (
          <div className="max-w-4xl mx-auto space-y-5">
            {/* API Key Management */}
            <form onSubmit={handleSaveProviderKey} className="p-5 rounded-2xl bg-[#0F1117] border border-white/[0.07] space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <KeyRound className="w-4 h-4 text-amber-400" />
                  <span>Provider API Key Vault (Stored in Backend SQLite Only)</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {providers.map(p => (
                    <span
                      key={p.provider}
                      className={`px-2 py-0.5 rounded-full text-[10px] ${
                        p.configured ? 'bg-emerald-500/15 text-emerald-300' : 'bg-white/[0.04] text-zinc-500'
                      }`}
                    >
                      {p.provider}: {p.configured ? 'Configured' : 'Unset'}
                    </span>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <select
                  value={selectedProvider}
                  onChange={(e) => setSelectedProvider(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-black/40 border border-white/[0.08] text-xs text-white"
                >
                  <option value="gemini" className="bg-[#0F1117]">Google Gemini</option>
                  <option value="groq" className="bg-[#0F1117]">Groq API</option>
                  <option value="openai" className="bg-[#0F1117]">OpenAI / Compatible</option>
                  <option value="huggingface" className="bg-[#0F1117]">Hugging Face</option>
                  <option value="ollama" className="bg-[#0F1117]">Ollama URL</option>
                </select>
                <input
                  type="password"
                  value={newApiKey}
                  onChange={(e) => setNewApiKey(e.target.value)}
                  placeholder="Paste API key (masked)..."
                  className="px-3 py-2 rounded-xl bg-black/40 border border-white/[0.08] text-xs text-white"
                />
                <input
                  type="text"
                  value={newBaseUrl}
                  onChange={(e) => setNewBaseUrl(e.target.value)}
                  placeholder="Optional Base URL..."
                  className="px-3 py-2 rounded-xl bg-black/40 border border-white/[0.08] text-xs text-white"
                />
              </div>

              <div className="flex items-center justify-between">
                <span className="text-xs text-emerald-400">{keyStatusMsg}</span>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#4F55FF] hover:bg-[#5F65FF] text-white text-xs font-semibold"
                >
                  Save Provider Key
                </button>
              </div>
            </form>

            {/* Security Audit Log */}
            <div className="p-5 rounded-2xl bg-[#0F1117] border border-white/[0.07] space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <Activity className="w-4 h-4 text-[#7A88FF]" />
                <span>Security Audit Log ({auditLogs.length})</span>
              </div>
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {auditLogs.map(log => (
                  <div key={log.id} className="p-2.5 rounded-xl bg-black/30 border border-white/[0.05] flex items-center justify-between text-[11px] gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`px-1.5 py-0.5 rounded font-mono text-[10px] uppercase ${
                          log.severity === 'warning'
                            ? 'bg-amber-500/15 text-amber-300'
                            : 'bg-white/[0.06] text-zinc-300'
                        }`}
                      >
                        {log.event_type}
                      </span>
                      <span className="text-zinc-300 truncate">{log.detail}</span>
                    </div>
                    <span className="font-mono text-zinc-500 shrink-0">{log.created_at}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
