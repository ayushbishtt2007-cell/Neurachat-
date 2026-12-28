import React from 'react';
import {
  X,
  Check,
  Sparkles,
  Zap,
  Shield,
  Cpu,
  Layers,
  ArrowRight,
  HardDrive,
  BarChart,
  Server
} from 'lucide-react';
import { ModelTier } from '../types';

interface ModelTiersModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeTier: ModelTier;
  onSelectTier: (tier: ModelTier) => void;
  onRequestPayment: (itemId: string, itemType: 'subscription' | 'credits_pack') => void;
}

export const ModelTiersModal: React.FC<ModelTiersModalProps> = ({
  isOpen,
  onClose,
  activeTier,
  onSelectTier,
  onRequestPayment
}) => {
  if (!isOpen) return null;

  const tiers = [
    {
      id: 'standard' as ModelTier,
      name: 'Standard',
      tag: 'Local & Community',
      badge: 'Free Forever',
      badgeColor: 'text-zinc-400 bg-white/[0.05] border-white/10',
      price: '₹0',
      period: '/ month',
      avgTokenRate: '₹0.00 / 1K tokens',
      avgCostNote: 'Runs 100% locally on your computer hardware',
      context: '4,096 tokens',
      speed: '~15-25 tokens/s',
      compute: 'Standard CPU & 4GB RAM',
      models: [
        'Qwen 2.5 (0.5B Instruct) · Active',
        'TinyLlama (1.1B Chat)'
      ],
      features: [
        '100% Private Offline Inference',
        'Unlimited message generation',
        'Local SQLite storage on disk',
        'Single LoRA adapter training',
        'Standard & Fast chat modes'
      ]
    },
    {
      id: 'pro' as ModelTier,
      name: 'Pro',
      tag: 'Reasoning & Research',
      badge: 'Most Popular',
      badgeColor: 'text-[#828FF8] bg-[#828FF8]/10 border-[#828FF8]/30',
      price: '₹1,699',
      period: '/ month',
      avgTokenRate: '₹0.13 / 1K tokens',
      avgCostNote: 'Avg ~₹130 per 1M tokens · Pay-as-you-go available',
      context: '32,768 tokens',
      speed: '~65-90 tokens/s',
      compute: 'CUDA GPU (8GB+ VRAM) / Cloud Bridge',
      models: [
        'Qwen 2.5 (7B / 14B QLoRA)',
        'Llama 3.3 (8B Instruct)',
        'DeepSeek R1 Distill (7B Reasoning)'
      ],
      features: [
        'Deep Thinking reasoning chain engine',
        '32k ultra-long context window',
        'Multi-LoRA adapter concurrent hot-swap',
        'Comprehensive & Detailed modes unlocked',
        'Priority memory caching & 4x speed'
      ]
    },
    {
      id: 'enterprise' as ModelTier,
      name: 'Enterprise',
      tag: 'Air-Gapped & Teams',
      badge: 'Custom Volume',
      badgeColor: 'text-[#4EE1B8] bg-[#4EE1B8]/10 border-[#4EE1B8]/30',
      price: '₹19,999',
      period: '/ month / team',
      avgTokenRate: '₹0.07 / 1K tokens',
      avgCostNote: 'High-volume wholesale discount · Unlimited seats',
      context: '128,000+ tokens',
      speed: '~120+ tokens/s',
      compute: 'Multi-GPU Cluster / On-Premise Air-Gap',
      models: [
        'Qwen 2.5 (72B Cluster)',
        'Llama 3 (70B Large Scale)',
        'Domain-Specific Synthetic LoRA Ensemble'
      ],
      features: [
        'Air-gapped on-premise deployment',
        '128k+ full repository context window',
        'Multi-user collaborative workspace',
        'Automated synthetic dataset distillation',
        'Custom 99.99% SLA & dedicated support'
      ]
    }
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fade-in">
      <div className="relative w-full max-w-5xl bg-[#0E0F14] border border-white/[0.08] rounded-2xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden text-zinc-200">
        {/* Header */}
        <div className="p-6 border-b border-white/[0.06] flex items-start justify-between">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#4F55FF]/15 border border-[#4F55FF]/30 text-[11px] font-medium text-[#7A88FF] mb-1">
              <Sparkles className="w-3 h-3" />
              <span>Model Tiers & Cost Calculator</span>
            </div>
            <h2 className="font-serif text-2xl md:text-3xl text-white font-normal tracking-tight">
              Select Your Model Tier & Inference Engine
            </h2>
            <p className="text-xs text-zinc-400 max-w-2xl">
              Compare token processing rates, context windows, model architectures, and average running costs across Standard, Pro, and Enterprise configurations.
            </p>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-lg text-zinc-500 hover:text-white hover:bg-white/[0.05] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tier Cards Grid */}
        <div className="flex-1 overflow-y-auto p-6 grid grid-cols-1 md:grid-cols-3 gap-4">
          {tiers.map((tier) => {
            const isSelected = activeTier === tier.id;

            return (
              <div
                key={tier.id}
                className={`flex flex-col justify-between p-5 rounded-2xl border transition-all ${
                  isSelected
                    ? 'bg-[#141620] border-[#7A88FF] shadow-lg shadow-[#7A88FF]/10'
                    : 'bg-[#121318] border-white/[0.06] hover:border-white/[0.12]'
                }`}
              >
                {/* Top Section */}
                <div className="space-y-4">
                  {/* Badge & Title */}
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="text-[11px] font-mono text-zinc-500 uppercase tracking-wider">
                        {tier.tag}
                      </span>
                      <h3 className="text-xl font-bold text-white mt-0.5">
                        {tier.name}
                      </h3>
                    </div>
                    <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${tier.badgeColor}`}>
                      {tier.badge}
                    </span>
                  </div>

                  {/* Pricing */}
                  <div className="pt-1 pb-2 border-b border-white/[0.06]">
                    <div className="flex items-baseline space-x-1">
                      <span className="text-3xl font-extrabold text-white tracking-tight">
                        {tier.price}
                      </span>
                      <span className="text-xs text-zinc-400">
                        {tier.period}
                      </span>
                    </div>
                    <div className="mt-1 text-xs font-mono text-[#4EE1B8] flex items-center gap-1">
                      <span>Avg Rate:</span>
                      <span className="font-semibold">{tier.avgTokenRate}</span>
                    </div>
                    <p className="text-[11px] text-zinc-500 mt-0.5">
                      {tier.avgCostNote}
                    </p>
                  </div>

                  {/* Hardware & Token Specs */}
                  <div className="space-y-2 text-xs bg-black/30 p-3 rounded-xl border border-white/[0.04]">
                    <div className="flex items-center justify-between text-zinc-400">
                      <span className="flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5 text-zinc-500" />
                        <span>Context:</span>
                      </span>
                      <span className="text-white font-mono">{tier.context}</span>
                    </div>

                    <div className="flex items-center justify-between text-zinc-400">
                      <span className="flex items-center gap-1.5">
                        <Zap className="w-3.5 h-3.5 text-zinc-500" />
                        <span>Speed:</span>
                      </span>
                      <span className="text-white font-mono">{tier.speed}</span>
                    </div>

                    <div className="flex items-center justify-between text-zinc-400">
                      <span className="flex items-center gap-1.5">
                        <Cpu className="w-3.5 h-3.5 text-zinc-500" />
                        <span>Compute:</span>
                      </span>
                      <span className="text-white font-mono text-[11px] truncate max-w-[130px]">{tier.compute}</span>
                    </div>
                  </div>

                  {/* Included Models */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                      Included Models
                    </div>
                    <div className="space-y-1">
                      {tier.models.map((m, mIdx) => (
                        <div key={mIdx} className="text-xs text-zinc-300 font-mono flex items-center gap-1.5">
                          <span className="w-1 h-1 rounded-full bg-[#7A88FF]" />
                          <span>{m}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Features List */}
                  <div className="space-y-1.5 pt-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                      Features
                    </div>
                    <div className="space-y-1.5">
                      {tier.features.map((feat, fIdx) => (
                        <div key={fIdx} className="text-xs text-zinc-400 flex items-start gap-2">
                          <Check className="w-3.5 h-3.5 text-[#4EE1B8] shrink-0 mt-0.5" />
                          <span>{feat}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Bottom Action Button */}
                <div className="pt-6">
                  <button
                    onClick={() => {
                      if (tier.id === 'standard') {
                        onSelectTier(tier.id);
                        onClose();
                      } else {
                        onRequestPayment(tier.id, 'subscription');
                      }
                    }}
                    className={`w-full py-2.5 px-4 rounded-xl text-xs font-semibold transition-all flex items-center justify-center space-x-1.5 ${
                      isSelected
                        ? 'bg-[#7A88FF] hover:bg-[#8D99FF] text-white shadow-md shadow-[#7A88FF]/20'
                        : 'bg-white/[0.05] hover:bg-white/[0.1] text-white border border-white/[0.08]'
                    }`}
                  >
                    <span>
                      {isSelected 
                        ? 'Current Active Tier' 
                        : (tier.id === 'standard' ? 'Use Standard Free' : `Subscribe to ${tier.name} (${tier.price}${tier.period})`)}
                    </span>
                    {!isSelected && <ArrowRight className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Model Compute Token Credit Packs */}
        <div className="px-6 py-4 bg-white/[0.02] border-t border-white/[0.06] space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-[#4EE1B8]" />
                <span>Pay-As-You-Go Model Token Credits</span>
              </div>
              <div className="text-[11px] text-zinc-400">
                Top up inference token credits anytime without a monthly subscription.
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {[
              { id: 'pack_5', tokens: '2.5 Million Tokens', price: '₹399.00', note: 'Starter Compute Pack' },
              { id: 'pack_15', tokens: '10 Million Tokens', price: '₹1,249.00', note: 'Popular Developer Pack' },
              { id: 'pack_50', tokens: '50 Million Tokens', price: '₹4,199.00', note: 'High Scale Research Pack' }
            ].map(pack => (
              <div
                key={pack.id}
                className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.07] hover:border-[#7A88FF]/40 transition-all flex items-center justify-between"
              >
                <div>
                  <div className="text-xs font-semibold text-white">{pack.tokens}</div>
                  <div className="text-[10px] text-zinc-400">{pack.note}</div>
                </div>
                <button
                  type="button"
                  onClick={() => onRequestPayment(pack.id, 'credits_pack')}
                  className="px-2.5 py-1.5 rounded-lg bg-[#7A88FF]/15 hover:bg-[#7A88FF]/30 border border-[#7A88FF]/40 text-xs font-mono font-medium text-[#9AA5FF] hover:text-white transition-colors"
                >
                  Pay {pack.price}
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Footer Note */}
        <div className="p-4 px-6 border-t border-white/[0.06] bg-[#0A0B0F] flex items-center justify-between text-xs text-zinc-500">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#4EE1B8]" />
            <span>NeuraChat Standard tier runs 100% locally on your machine with zero data transmission or subscription cost.</span>
          </div>
          <button
            onClick={onClose}
            className="text-zinc-400 hover:text-white transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
