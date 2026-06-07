import React, { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { X, ArrowRight, DollarSign, AlertCircle } from 'lucide-react';

interface Profile {
  id: string;
  display_name: string;
  split_id: string;
}

interface Member {
  user_id: string;
  profiles: Profile;
}

interface SettleUpModalProps {
  isOpen: boolean;
  onClose: () => void;
  groupId: string;
  members: Member[];
  initialPayerId?: string;
  initialPayeeId?: string;
  initialAmount?: number;
  onSettlementAdded: () => void;
}

export const SettleUpModal: React.FC<SettleUpModalProps> = ({
  isOpen,
  onClose,
  groupId,
  members,
  initialPayerId = '',
  initialPayeeId = '',
  initialAmount = 0,
  onSettlementAdded,
}) => {
  const [payerId, setPayerId] = useState('');
  const [payeeId, setPayeeId] = useState('');
  const [amount, setAmount] = useState('');
  
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (isOpen) {
      setPayerId(initialPayerId);
      setPayeeId(initialPayeeId);
      setAmount(initialAmount > 0 ? initialAmount.toFixed(2) : '');
      setErrorMsg('');
    }
  }, [isOpen, initialPayerId, initialPayeeId, initialAmount]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!payerId || !payeeId) {
      setErrorMsg('Please select both payer and recipient.');
      return;
    }

    if (payerId === payeeId) {
      setErrorMsg('Payer and Recipient must be different members.');
      return;
    }

    const numericAmount = parseFloat(amount);
    if (isNaN(numericAmount) || numericAmount <= 0) {
      setErrorMsg('Please enter a valid settlement amount greater than 0.');
      return;
    }

    setSubmitting(true);
    try {
      const { error } = await supabase
        .from('settlements')
        .insert({
          group_id: groupId,
          from_user: payerId,
          to_user: payeeId,
          amount: numericAmount,
        });

      if (error) throw error;

      onSettlementAdded();
      onClose();
    } catch (err: any) {
      console.error('Error adding settlement:', err);
      setErrorMsg(err.message || 'Failed to record settlement.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm animate-fadeIn">
      <div className="glass-card max-w-md w-full p-6 md:p-8 rounded-3xl relative">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/5 pb-4 mb-6">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-indigo-500/10 rounded-lg text-indigo-400">
              <DollarSign className="h-5 w-5" />
            </div>
            <h3 className="text-2xl font-bold text-white">Record Settlement</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white bg-white/5 border border-white/10 rounded-xl"
            disabled={submitting}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Error notification */}
        {errorMsg && (
          <div className="mb-6 p-4 rounded-xl bg-rose-500/10 border border-rose-500/25 flex items-start gap-2 text-rose-300 text-sm">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Members dropdown grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                Payer (Who Paid)
              </label>
              <select
                value={payerId}
                onChange={(e) => setPayerId(e.target.value)}
                className="w-full glass-input px-3 py-2.5 text-sm bg-slate-900 border border-white/10 rounded-xl"
                disabled={submitting}
                required
              >
                <option value="" disabled>Select payer...</option>
                {members.map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.profiles.display_name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                Recipient (Who Got Paid)
              </label>
              <select
                value={payeeId}
                onChange={(e) => setPayeeId(e.target.value)}
                className="w-full glass-input px-3 py-2.5 text-sm bg-slate-900 border border-white/10 rounded-xl"
                disabled={submitting}
                required
              >
                <option value="" disabled>Select recipient...</option>
                {members.map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.profiles.display_name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Amount input */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
              Amount Settled ($)
            </label>
            <div className="relative">
              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 font-bold">$</span>
              <input
                type="number"
                step="0.01"
                min="0.01"
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full glass-input pl-8 pr-4 py-2.5 text-sm font-semibold"
                disabled={submitting}
                required
              />
            </div>
          </div>

          {/* Visual confirmation arrow */}
          {payerId && payeeId && payerId !== payeeId && amount && parseFloat(amount) > 0 && (
            <div className="bg-emerald-500/10 border border-emerald-500/20 p-4 rounded-2xl flex items-center justify-center gap-3 text-emerald-300 text-sm">
              <span className="font-semibold">{members.find(m => m.user_id === payerId)?.profiles.display_name}</span>
              <ArrowRight className="h-4 w-4" />
              <span>pays</span>
              <span className="font-bold text-white">${parseFloat(amount).toFixed(2)}</span>
              <span>to</span>
              <span className="font-semibold">{members.find(m => m.user_id === payeeId)?.profiles.display_name}</span>
            </div>
          )}

          {/* Action buttons */}
          <div className="flex items-center justify-end gap-3 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="glass-btn-secondary px-4 py-2 rounded-xl text-sm font-semibold"
              disabled={submitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="glass-btn-primary px-5 py-2 rounded-xl text-sm font-semibold text-white"
              disabled={submitting}
            >
              {submitting ? 'Recording...' : 'Settle Up'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
