import React, { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { X, DollarSign, FileText, Upload, AlertCircle, Sparkles } from 'lucide-react';

interface Profile {
  id: string;
  display_name: string;
  split_id: string;
}

interface Member {
  user_id: string;
  profiles: Profile;
}

interface AddExpenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  groupId: string;
  members: Member[];
  onExpenseAdded: () => void;
}

export const AddExpenseModal: React.FC<AddExpenseModalProps> = ({
  isOpen,
  onClose,
  groupId,
  members,
  onExpenseAdded,
}) => {
  const { user } = useAuth();

  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [paidBy, setPaidBy] = useState('');
  const [splitWith, setSplitWith] = useState<string[]>([]);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Default values when modal opens
  useEffect(() => {
    if (isOpen) {
      setTitle('');
      setAmount('');
      if (user) setPaidBy(user.id);
      // Split with all members by default
      setSplitWith(members.map((m) => m.user_id));
      setReceiptFile(null);
      setErrorMsg('');
    }
  }, [isOpen, members, user]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setReceiptFile(e.target.files[0]);
    }
  };

  const handleToggleSplit = (userId: string) => {
    setSplitWith((prev) =>
      prev.includes(userId)
        ? prev.filter((id) => id !== userId) // remove
        : [...prev, userId] // add
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!title.trim()) {
      setErrorMsg('Expense description is required.');
      return;
    }

    const numericAmount = parseFloat(amount);
    if (isNaN(numericAmount) || numericAmount <= 0) {
      setErrorMsg('Please enter a valid amount greater than 0.');
      return;
    }

    if (!paidBy) {
      setErrorMsg('Please select who paid.');
      return;
    }

    if (splitWith.length === 0) {
      setErrorMsg('Please select at least one member to split the expense with.');
      return;
    }

    setSubmitting(true);
    try {
      let receiptPath: string | null = null;

      // 1. Upload receipt to Supabase Storage if file exists
      if (receiptFile) {
        const fileExt = receiptFile.name.split('.').pop();
        const rand = Math.random().toString(36).substring(2, 8);
        const fileName = `${Date.now()}-${rand}.${fileExt}`;
        const path = `${groupId}/${fileName}`; // Folder is groupId for RLS compliance

        const { error: uploadError } = await supabase.storage
          .from('receipts')
          .upload(path, receiptFile);

        if (uploadError) {
          console.error('Upload error details:', uploadError);
          throw new Error('Failed to upload receipt. Please ensure the "receipts" bucket exists in your storage.');
        }

        receiptPath = path;
      }

      // 2. Insert into expenses table
      const { data: newExpense, error: expenseError } = await supabase
        .from('expenses')
        .insert({
          group_id: groupId,
          paid_by: paidBy,
          title: title.trim(),
          amount: numericAmount,
          receipt_path: receiptPath,
        })
        .select()
        .single();

      if (expenseError) throw expenseError;

      // 3. Compute splits equally
      const shareAmount = parseFloat((numericAmount / splitWith.length).toFixed(2));
      
      // Adjust last item split amount to avoid rounding issues
      const splitsData = splitWith.map((userId, index) => {
        let finalShare = shareAmount;
        if (index === splitWith.length - 1) {
          // Adjust last person's share to account for cents rounding issues
          const sumPrior = shareAmount * (splitWith.length - 1);
          finalShare = parseFloat((numericAmount - sumPrior).toFixed(2));
        }
        return {
          expense_id: newExpense.id,
          user_id: userId,
          amount: finalShare,
        };
      });

      // 4. Insert into expense_splits table
      const { error: splitsError } = await supabase
        .from('expense_splits')
        .insert(splitsData);

      if (splitsError) throw splitsError;

      onExpenseAdded();
      onClose();
    } catch (err: any) {
      console.error('Error adding expense:', err);
      setErrorMsg(err.message || 'Failed to add expense.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm animate-fadeIn overflow-y-auto">
      <div className="glass-card max-w-lg w-full p-6 md:p-8 rounded-3xl relative my-8">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/5 pb-4 mb-6">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-indigo-500/10 rounded-lg text-indigo-400">
              <DollarSign className="h-5 w-5" />
            </div>
            <h3 className="text-2xl font-bold text-white">Add Expense</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white bg-white/5 border border-white/10 rounded-xl"
            disabled={submitting}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Error Notification */}
        {errorMsg && (
          <div className="mb-6 p-4 rounded-xl bg-rose-500/10 border border-rose-500/25 flex items-start gap-2 text-rose-300 text-sm">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Title */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
              Description / Title
            </label>
            <input
              type="text"
              placeholder="e.g. Dinner, Uber, AirBnB"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full glass-input px-4 py-2.5 text-sm"
              disabled={submitting}
              required
            />
          </div>

          {/* Amount */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
              Amount ($)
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

          {/* Paid By */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
              Paid By
            </label>
            <select
              value={paidBy}
              onChange={(e) => setPaidBy(e.target.value)}
              className="w-full glass-input px-4 py-2.5 text-sm bg-slate-900 border border-white/10 rounded-xl"
              disabled={submitting}
              required
            >
              <option value="" disabled>Select member...</option>
              {members.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {m.profiles.display_name} {m.user_id === user?.id ? '(You)' : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Splits list (Checkboxes) */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3 flex items-center justify-between">
              <span>Split Between</span>
              <span className="text-[10px] text-indigo-400 lowercase normal-case">
                Equal Split ({splitWith.length} selected)
              </span>
            </label>
            <div className="bg-slate-950/30 border border-white/5 rounded-2xl p-4 max-h-40 overflow-y-auto space-y-2.5">
              {members.map((m) => {
                const isChecked = splitWith.includes(m.user_id);
                return (
                  <label
                    key={m.user_id}
                    className="flex items-center justify-between p-2 rounded-lg hover:bg-white/5 cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <div className="h-7 w-7 rounded-lg bg-white/5 flex items-center justify-center text-xs font-bold text-slate-300">
                        {m.profiles.display_name.charAt(0).toUpperCase()}
                      </div>
                      <span className="text-sm font-medium text-slate-200">
                        {m.profiles.display_name} {m.user_id === user?.id ? '(You)' : ''}
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => handleToggleSplit(m.user_id)}
                      className="rounded border-slate-700 bg-slate-900 text-indigo-600 focus:ring-indigo-500/20 h-4.5 w-4.5"
                      disabled={submitting}
                    />
                  </label>
                );
              })}
            </div>
          </div>

          {/* Receipt Upload */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
              Receipt / Document (Optional)
            </label>
            <div className="relative border border-dashed border-white/10 rounded-2xl p-4 flex flex-col items-center justify-center hover:bg-white/5 transition-colors cursor-pointer group">
              <input
                type="file"
                accept="image/*,application/pdf"
                onChange={handleFileChange}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                disabled={submitting}
              />
              <Upload className="h-6 w-6 text-slate-500 group-hover:text-indigo-400 mb-2 transition-colors" />
              <span className="text-xs text-slate-400 text-center font-medium">
                {receiptFile ? receiptFile.name : 'Choose a file (PDF, Image) or drag here'}
              </span>
              <span className="text-[9px] text-slate-500 mt-1">Max size: 5MB</span>
            </div>
          </div>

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
              {submitting ? 'Adding...' : 'Add Expense'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
