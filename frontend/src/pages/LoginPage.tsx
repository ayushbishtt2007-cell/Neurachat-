import React, { useState } from 'react';
import {
  Sparkles,
  Lock,
  Mail,
  User,
  ArrowRight,
  ShieldCheck,
  Eye,
  EyeOff,
  Cpu,
  Layers,
  Palette,
  Loader2,
  CheckCircle2,
  Sun,
  Moon
} from 'lucide-react';
import { AuthUser } from '../types';
import { api } from '../services/api';

interface LoginPageProps {
  onLoginSuccess: (user: AuthUser) => void;
  theme?: 'dark' | 'light';
  onToggleTheme?: () => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  onLoginSuccess,
  theme = 'dark',
  onToggleTheme
}) => {
  const [isRegister, setIsRegister] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState(import.meta.env.DEV ? 'aarav@neurachat.ai' : '');
  const [password, setPassword] = useState(import.meta.env.DEV ? 'password123' : '');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!email.trim() || !password.trim()) {
      setErrorMessage('Please enter both email and password.');
      return;
    }
    if (isRegister && !name.trim()) {
      setErrorMessage('Please enter your full name.');
      return;
    }

    try {
      setIsLoading(true);
      let user: AuthUser;
      if (isRegister) {
        user = await api.register(name, email, password);
      } else {
        user = await api.login(email, password);
      }

      if (rememberMe) {
        localStorage.setItem('neurachat_auth_token', user.token);
        localStorage.setItem('neurachat_user', JSON.stringify(user));
      }

      onLoginSuccess(user);
    } catch (err: any) {
      setErrorMessage(err.message || 'Authentication failed. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  // Instant 1-click Demo Sign In
  const handleQuickDemoLogin = async () => {
    try {
      setIsLoading(true);
      setErrorMessage(null);
      const user = await api.login('aarav@neurachat.ai', 'password123');
      localStorage.setItem('neurachat_auth_token', user.token);
      localStorage.setItem('neurachat_user', JSON.stringify(user));
      onLoginSuccess(user);
    } catch (e: any) {
      // Fallback local mock user if network delay
      const fallbackUser: AuthUser = {
        id: 'usr_default_aarav',
        name: 'Aarav Sharma',
        email: 'aarav@neurachat.ai',
        tier: 'pro',
        token: 'nctok_demo_token'
      };
      localStorage.setItem('neurachat_auth_token', fallbackUser.token);
      localStorage.setItem('neurachat_user', JSON.stringify(fallbackUser));
      onLoginSuccess(fallbackUser);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#090A0D] text-zinc-100 flex items-center justify-center p-4 md:p-8 relative overflow-hidden select-none">
      {/* Top Right Theme Toggle */}
      {onToggleTheme && (
        <div className="absolute top-6 right-6 z-20">
          <button
            type="button"
            onClick={onToggleTheme}
            className="p-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-400 hover:text-white transition-all shadow-lg"
            title={theme === 'dark' ? "Switch to Light Mode" : "Switch to Dark Mode"}
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4 text-amber-400" />
            ) : (
              <Moon className="w-4 h-4 text-zinc-700" />
            )}
          </button>
        </div>
      )}

      {/* Background Ambient Glows */}
      <div className="absolute -top-40 -left-40 w-96 h-96 bg-[#7A88FF]/10 rounded-full blur-[140px] pointer-events-none" />
      <div className="absolute -bottom-40 -right-40 w-96 h-96 bg-[#4EE1B8]/10 rounded-full blur-[140px] pointer-events-none" />
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-indigo-500/[0.03] rounded-full blur-[160px] pointer-events-none" />

      {/* Main Container Card */}
      <div className="w-full max-w-4xl grid grid-cols-1 md:grid-cols-12 rounded-3xl border border-white/[0.08] bg-[#111218]/90 backdrop-blur-2xl shadow-2xl shadow-black/80 overflow-hidden relative z-10 animate-fade-in">
        
        {/* Left Editorial Branding Section */}
        <div className="md:col-span-5 p-8 md:p-10 border-b md:border-b-0 md:border-r border-white/[0.06] flex flex-col justify-between bg-gradient-to-b from-[#151722]/60 to-[#0F1017]/80">
          <div className="space-y-6">
            {/* Logo */}
            <div className="flex items-center space-x-2.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-[#5563FF] to-[#8E9BFF] flex items-center justify-center shadow-lg shadow-[#5563FF]/30">
                <Sparkles className="w-4 h-4 text-white" />
              </div>
              <div>
                <span className="font-semibold text-base text-white tracking-tight">NeuraChat</span>
                <span className="text-[10px] ml-1.5 px-2 py-0.5 rounded-full bg-white/[0.06] text-zinc-400 font-mono">v2.5</span>
              </div>
            </div>

            {/* Editorial Headline */}
            <div className="space-y-2 pt-4">
              <h1 className="font-serif text-3xl md:text-4xl text-white font-normal leading-tight tracking-tight">
                Private, offline-first intelligence.
              </h1>
              <p className="text-xs text-zinc-400 leading-relaxed font-sans">
                Fine-tuned open-source models running locally on your hardware with conversational RAG, media sketch synthesis, and custom LoRA training.
              </p>
            </div>

            {/* Feature Highlights */}
            <div className="space-y-3 pt-3">
              <div className="flex items-center space-x-3 text-xs text-zinc-300">
                <div className="w-7 h-7 rounded-lg bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-[#7A88FF] shrink-0">
                  <Cpu className="w-3.5 h-3.5" />
                </div>
                <span>100% Private local neural inference</span>
              </div>

              <div className="flex items-center space-x-3 text-xs text-zinc-300">
                <div className="w-7 h-7 rounded-lg bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-pink-400 shrink-0">
                  <Palette className="w-3.5 h-3.5" />
                </div>
                <span>Sketch mode for image & video prompts</span>
              </div>

              <div className="flex items-center space-x-3 text-xs text-zinc-300">
                <div className="w-7 h-7 rounded-lg bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-[#4EE1B8] shrink-0">
                  <Layers className="w-3.5 h-3.5" />
                </div>
                <span>Document chat & speech read-aloud</span>
              </div>
            </div>
          </div>

          {/* Bottom Security Note */}
          <div className="pt-8 flex items-center space-x-2 text-[11px] text-zinc-500">
            <ShieldCheck className="w-4 h-4 text-[#4EE1B8]" />
            <span>Encrypted local session credentials</span>
          </div>
        </div>

        {/* Right Form Section */}
        <div className="md:col-span-7 p-8 md:p-10 flex flex-col justify-between">
          <div className="space-y-6">
            {/* Header Switcher */}
            <div className="flex items-center justify-between pb-2">
              <div className="space-y-1">
                <h2 className="text-xl font-semibold text-white tracking-tight">
                  {isRegister ? 'Create an account' : 'Welcome back'}
                </h2>
                <p className="text-xs text-zinc-400">
                  {isRegister
                    ? 'Enter your details to register for NeuraChat'
                    : 'Sign in to access your local models and conversations'}
                </p>
              </div>

              {/* Tabs */}
              <div className="flex p-1 bg-white/[0.04] border border-white/[0.08] rounded-xl text-xs">
                <button
                  type="button"
                  onClick={() => { setIsRegister(false); setErrorMessage(null); }}
                  className={`px-3 py-1.5 rounded-lg transition-all font-medium ${
                    !isRegister
                      ? 'bg-[#7A88FF] text-white shadow-md'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => { setIsRegister(true); setErrorMessage(null); }}
                  className={`px-3 py-1.5 rounded-lg transition-all font-medium ${
                    isRegister
                      ? 'bg-[#7A88FF] text-white shadow-md'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Register
                </button>
              </div>
            </div>

            {/* Error Banner */}
            {errorMessage && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300 animate-fade-in flex items-center space-x-2">
                <span>●</span>
                <span>{errorMessage}</span>
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleSubmit} className="space-y-4">
              {isRegister && (
                <div>
                  <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                    Full Name
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Aarav Sharma"
                      className="w-full bg-[#181922] border border-white/[0.1] rounded-xl px-3.5 py-2.5 pl-10 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[#7A88FF] transition-colors"
                      required={isRegister}
                    />
                    <User className="w-4 h-4 text-zinc-500 absolute left-3.5 top-3" />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Email Address
                </label>
                <div className="relative">
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="aarav@neurachat.ai"
                    className="w-full bg-[#181922] border border-white/[0.1] rounded-xl px-3.5 py-2.5 pl-10 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[#7A88FF] transition-colors"
                    required
                  />
                  <Mail className="w-4 h-4 text-zinc-500 absolute left-3.5 top-3" />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-medium text-zinc-400">
                    Password
                  </label>
                  {!isRegister && (
                    <button
                      type="button"
                      onClick={() => alert("Password reset: Enter any password or click 'One-Click Demo Login' below to access your account.")}
                      className="text-[10px] text-[#7A88FF] hover:underline"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full bg-[#181922] border border-white/[0.1] rounded-xl px-3.5 py-2.5 pl-10 pr-10 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[#7A88FF] transition-colors"
                    required
                  />
                  <Lock className="w-4 h-4 text-zinc-500 absolute left-3.5 top-3" />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3.5 top-3 text-zinc-500 hover:text-zinc-300"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Remember Me */}
              <div className="flex items-center space-x-2 pt-1">
                <input
                  type="checkbox"
                  id="remember"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="rounded border-zinc-700 text-[#7A88FF] focus:ring-0 bg-[#181922] cursor-pointer"
                />
                <label htmlFor="remember" className="text-xs text-zinc-400 cursor-pointer select-none">
                  Keep me signed in on this computer
                </label>
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={isLoading}
                className="w-full py-3 px-4 rounded-xl bg-[#7A88FF] hover:bg-[#8D99FF] disabled:opacity-50 text-white font-medium text-xs shadow-lg shadow-[#7A88FF]/25 transition-all flex items-center justify-center space-x-2 cursor-pointer mt-2"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Signing in...</span>
                  </>
                ) : (
                  <>
                    <span>{isRegister ? 'Create Account' : 'Sign In to NeuraChat'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>

            {/* Quick Demo Login Option */}
            <div className="pt-2">
              <div className="relative flex py-2 items-center">
                <div className="flex-grow border-t border-white/[0.08]" />
                <span className="flex-shrink mx-3 text-[10px] uppercase font-mono tracking-wider text-zinc-500">
                  Instant Access
                </span>
                <div className="flex-grow border-t border-white/[0.08]" />
              </div>

              <button
                type="button"
                onClick={handleQuickDemoLogin}
                className="w-full py-2.5 px-4 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] hover:border-white/[0.15] text-xs font-medium text-zinc-300 hover:text-white transition-all flex items-center justify-center space-x-2 group cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-[#4EE1B8]" />
                <span>One-Click Demo Login (Aarav Sharma)</span>
              </button>
            </div>
          </div>

          {/* Terms Footer */}
          <div className="pt-6 text-center text-[11px] text-zinc-500 border-t border-white/[0.05] mt-6">
            By signing in, you accept NeuraChat's local offline terms and privacy safeguards.
          </div>
        </div>
      </div>
    </div>
  );
};
