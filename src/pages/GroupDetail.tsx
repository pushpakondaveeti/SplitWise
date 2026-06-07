import React, { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { supabase, Group, GroupMember, Expense, Settlement, Profile } from '../lib/supabase';
import { AddExpenseModal } from '../components/AddExpenseModal';
import { SettleUpModal } from '../components/SettleUpModal';
import { 
  ArrowLeft, Plus, Users, CreditCard, FileText, Check, 
  DollarSign, AlertCircle, Trash2, UserPlus, ExternalLink, Calendar
} from 'lucide-react';

interface Debt {
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  amount: number;
}

export const GroupDetail: React.FC = () => {
  const { groupId } = useParams<{ groupId: string }>();
  const navigate = useNavigate();
  const { profile: currentProfile } = useAuth();

  const [group, setGroup] = useState<Group | null>(null);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  
  // Member add state
  const [newMemberSplitId, setNewMemberSplitId] = useState('');
  const [addingMember, setAddingMember] = useState(false);
  const [memberSuccessMsg, setMemberSuccessMsg] = useState('');
  const [memberErrorMsg, setMemberErrorMsg] = useState('');

  // Modals state
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [isSettleModalOpen, setIsSettleModalOpen] = useState(false);
  const [settlePayerId, setSettlePayerId] = useState('');
  const [settlePayeeId, setSettlePayeeId] = useState('');
  const [settleAmount, setSettleAmount] = useState(0);

  // Active view tab (Expenses vs Settlements)
  const [activeTab, setActiveTab] = useState<'expenses' | 'settlements'>('expenses');

  const fetchData = async () => {
    if (!groupId) return;
    try {
      setLoading(true);
      setErrorMsg('');

      // 1. Fetch Group details
      const { data: groupData, error: groupError } = await supabase
        .from('groups')
        .select('*')
        .eq('id', groupId)
        .single();

      if (groupError) throw groupError;
      setGroup(groupData);

      // 2. Fetch Group Members (joined with profiles)
      const { data: membersData, error: membersError } = await supabase
        .from('group_members')
        .select('*, profiles(*)')
        .eq('group_id', groupId);

      if (membersError) throw membersError;
      setMembers(membersData as unknown as GroupMember[]);

      // 3. Fetch Expenses (joined with payer profile and splits)
      const { data: expensesData, error: expensesError } = await supabase
        .from('expenses')
        .select('*, payer_profile:profiles!paid_by(*), splits:expense_splits(*, user_profile:profiles!user_id(*))')
        .eq('group_id', groupId)
        .order('created_at', { ascending: false });

      if (expensesError) throw expensesError;
      setExpenses(expensesData as unknown as Expense[]);

      // 4. Fetch Settlements (joined with from_user and to_user profiles)
      const { data: settlementsData, error: settlementsError } = await supabase
        .from('settlements')
        .select('*, payer_profile:profiles!from_user(*), payee_profile:profiles!to_user(*)')
        .eq('group_id', groupId)
        .order('created_at', { ascending: false });

      if (settlementsError) throw settlementsError;
      setSettlements(settlementsData as unknown as Settlement[]);

    } catch (err: any) {
      console.error('Error loading group details:', err);
      setErrorMsg(err.message || 'Failed to load group details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [groupId]);

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setMemberErrorMsg('');
    setMemberSuccessMsg('');

    const formattedId = newMemberSplitId.trim().toUpperCase();
    if (!formattedId) return;

    setAddingMember(true);
    try {
      // 1. Find the profile with the split_id
      const { data: profileData, error: profileErr } = await supabase
        .from('profiles')
        .select('*')
        .eq('split_id', formattedId)
        .maybeSingle();

      if (profileErr) throw profileErr;
      if (!profileData) {
        setMemberErrorMsg('Split ID not found.');
        return;
      }

      // 2. Check if already a member
      const isAlreadyMember = members.some((m) => m.user_id === profileData.id);
      if (isAlreadyMember) {
        setMemberErrorMsg(`${profileData.display_name} is already in the group.`);
        return;
      }

      // 3. Insert member row
      const { error: insertErr } = await supabase
        .from('group_members')
        .insert({
          group_id: groupId,
          user_id: profileData.id
        });

      if (insertErr) throw insertErr;

      setMemberSuccessMsg(`Added ${profileData.display_name}!`);
      setNewMemberSplitId('');
      fetchData(); // reload
    } catch (err: any) {
      console.error('Error adding member:', err);
      setMemberErrorMsg(err.message || 'Failed to add member.');
    } finally {
      setAddingMember(false);
    }
  };

  const handleViewReceipt = async (receiptPath: string) => {
    try {
      // Request a secure temporary signed URL (valid for 60 seconds)
      const { data, error } = await supabase.storage
        .from('receipts')
        .createSignedUrl(receiptPath, 60);

      if (error) throw error;
      if (data?.signedUrl) {
        window.open(data.signedUrl, '_blank');
      }
    } catch (err: any) {
      console.error('Error loading receipt URL:', err);
      alert('Could not retrieve receipt: ' + (err.message || 'Check storage configuration'));
    }
  };

  const handleDeleteExpense = async (expenseId: string) => {
    if (!confirm('Are you sure you want to delete this expense? This will recalculate all balances.')) return;
    try {
      const { error } = await supabase
        .from('expenses')
        .delete()
        .eq('id', expenseId);

      if (error) throw error;
      fetchData();
    } catch (err: any) {
      console.error('Error deleting expense:', err);
      alert(err.message || 'Failed to delete expense.');
    }
  };

  // -------------------------------------------------------------
  // Balance Calculations & Debt Simplification
  // -------------------------------------------------------------
  
  const calculateBalances = () => {
    // 1. Initialize balances map for all group members
    const balanceMap: { [userId: string]: number } = {};
    members.forEach((m) => {
      balanceMap[m.user_id] = 0;
    });

    // 2. Factor in Expenses (credits payer, debits splits)
    expenses.forEach((expense) => {
      // Credit payer
      if (balanceMap[expense.paid_by] !== undefined) {
        balanceMap[expense.paid_by] += expense.amount;
      }
      
      // Debit splits
      if (expense.splits) {
        expense.splits.forEach((split) => {
          if (balanceMap[split.user_id] !== undefined) {
            balanceMap[split.user_id] -= split.amount;
          }
        });
      }
    });

    // 3. Factor in Settlements (credits payer/debtor, debits payee/creditor)
    settlements.forEach((settlement) => {
      if (balanceMap[settlement.from_user] !== undefined) {
        balanceMap[settlement.from_user] += settlement.amount;
      }
      if (balanceMap[settlement.to_user] !== undefined) {
        balanceMap[settlement.to_user] -= settlement.amount;
      }
    });

    return balanceMap;
  };

  const computeSimplifiedDebts = (balances: { [userId: string]: number }): Debt[] => {
    const debtors: { id: string; name: string; amount: number }[] = [];
    const creditors: { id: string; name: string; amount: number }[] = [];

    // Separate debtors and creditors
    Object.keys(balances).forEach((userId) => {
      const balance = balances[userId];
      const memberInfo = members.find((m) => m.user_id === userId);
      const name = memberInfo?.profiles?.display_name || 'Unknown User';

      if (balance < -0.01) {
        debtors.push({ id: userId, name, amount: -balance });
      } else if (balance > 0.01) {
        creditors.push({ id: userId, name, amount: balance });
      }
    });

    const simplifiedDebts: Debt[] = [];

    // Greedy matching algorithm
    while (debtors.length > 0 && creditors.length > 0) {
      // Sort to get largest values
      debtors.sort((a, b) => b.amount - a.amount);
      creditors.sort((a, b) => b.amount - a.amount);

      const debtor = debtors[0];
      const creditor = creditors[0];

      const settleAmount = Math.min(debtor.amount, creditor.amount);

      simplifiedDebts.push({
        fromId: debtor.id,
        fromName: debtor.name,
        toId: creditor.id,
        toName: creditor.name,
        amount: parseFloat(settleAmount.toFixed(2)),
      });

      debtor.amount -= settleAmount;
      creditor.amount -= settleAmount;

      if (debtor.amount < 0.01) debtors.shift();
      if (creditor.amount < 0.01) creditors.shift();
    }

    return simplifiedDebts;
  };

  const balances = calculateBalances();
  const simplifiedDebts = computeSimplifiedDebts(balances);

  const handleSettleClick = (fromId: string, toId: string, amount: number) => {
    setSettlePayerId(fromId);
    setSettlePayeeId(toId);
    setSettleAmount(amount);
    setIsSettleModalOpen(true);
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-20">
        <div className="w-12 h-12 border-4 border-indigo-500/20 border-t-indigo-500 rounded-full animate-spin mb-4"></div>
        <p className="text-slate-400">Loading ledger data...</p>
      </div>
    );
  }

  if (errorMsg || !group) {
    return (
      <div className="glass-card p-8 text-center max-w-md mx-auto rounded-3xl">
        <AlertCircle className="h-10 w-10 text-rose-500 mx-auto mb-4" />
        <h3 className="text-xl font-bold text-white mb-2">Error Loading Group</h3>
        <p className="text-slate-400 text-sm mb-6">{errorMsg || 'Group does not exist or access is restricted.'}</p>
        <Link to="/dashboard" className="glass-btn-primary px-4 py-2 rounded-xl text-sm font-semibold inline-flex items-center gap-2 text-white">
          <ArrowLeft className="h-4 w-4" /> Back to Dashboard
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-fadeIn">
      {/* Navigation & Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/5 pb-6">
        <div className="space-y-1">
          <Link to="/dashboard" className="text-xs text-indigo-400 hover:text-indigo-300 flex items-center gap-1.5 transition-colors font-medium">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Groups
          </Link>
          <h1 className="text-3xl font-extrabold text-white tracking-tight leading-tight">{group.name}</h1>
          <p className="text-slate-400 text-sm">Shared cost splitting ledger group.</p>
        </div>

        <div className="flex gap-3 shrink-0">
          <button
            onClick={() => setIsExpenseModalOpen(true)}
            className="glass-btn-primary px-4 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-2 text-white"
          >
            <Plus className="h-4 w-4" /> Add Expense
          </button>
          <button
            onClick={() => {
              setSettlePayerId('');
              setSettlePayeeId('');
              setSettleAmount(0);
              setIsSettleModalOpen(true);
            }}
            className="glass-btn-secondary px-4 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-2"
          >
            <CreditCard className="h-4 w-4" /> Settle Up
          </button>
        </div>
      </div>

      {/* Grid Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
        
        {/* Left Columns (Tab Panels: Expenses vs Settlements) */}
        <div className="lg:col-span-2 space-y-6">
          {/* Tab Navigation */}
          <div className="flex border-b border-white/5">
            <button
              onClick={() => setActiveTab('expenses')}
              className={`px-5 py-3 text-sm font-bold border-b-2 transition-all ${
                activeTab === 'expenses'
                  ? 'border-indigo-500 text-white'
                  : 'border-transparent text-slate-400 hover:text-white'
              }`}
            >
              Expenses
            </button>
            <button
              onClick={() => setActiveTab('settlements')}
              className={`px-5 py-3 text-sm font-bold border-b-2 transition-all ${
                activeTab === 'settlements'
                  ? 'border-indigo-500 text-white'
                  : 'border-transparent text-slate-400 hover:text-white'
              }`}
            >
              Settlements
            </button>
          </div>

          {/* TAB CONTENT: Expenses */}
          {activeTab === 'expenses' && (
            <div className="space-y-4">
              {expenses.length === 0 ? (
                <div className="glass-card py-16 text-center rounded-2xl flex flex-col items-center">
                  <div className="p-3 bg-white/5 border border-white/10 rounded-2xl text-slate-400 mb-3">
                    <DollarSign className="h-6 w-6" />
                  </div>
                  <h4 className="text-lg font-bold text-white mb-1">No expenses recorded</h4>
                  <p className="text-slate-400 text-xs max-w-xs mb-4">
                    Splitting costs keeps transactions clear. Create your first split bill now!
                  </p>
                  <button
                    onClick={() => setIsExpenseModalOpen(true)}
                    className="glass-btn-primary px-4 py-2 rounded-xl text-xs font-semibold text-white"
                  >
                    Add Expense
                  </button>
                </div>
              ) : (
                expenses.map((expense) => (
                  <div
                    key={expense.id}
                    className="glass-card p-5 rounded-2xl flex items-center justify-between gap-4 relative overflow-hidden group/expense"
                  >
                    <div className="flex items-center gap-4 flex-1 min-w-0">
                      <div className="h-10 w-10 shrink-0 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex flex-col items-center justify-center text-xs font-bold text-indigo-300">
                        {expense.payer_profile?.display_name.charAt(0).toUpperCase() || '$'}
                      </div>
                      <div className="min-w-0">
                        <h4 className="font-bold text-white text-base truncate">{expense.title}</h4>
                        <p className="text-xs text-slate-400 mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span>Paid by <strong className="text-slate-200">{expense.payer_profile?.display_name}</strong></span>
                          <span className="text-[10px] opacity-40">•</span>
                          <span className="flex items-center gap-1"><Calendar className="h-3 w-3" /> {new Date(expense.created_at).toLocaleDateString()}</span>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-4 shrink-0">
                      <div className="text-right">
                        <span className="text-lg font-bold text-white block">${expense.amount.toFixed(2)}</span>
                        <span className="text-[10px] text-slate-500 font-mono">
                          Split with {expense.splits?.length || 0}
                        </span>
                      </div>

                      {/* Receipt path button */}
                      {expense.receipt_path && (
                        <button
                          onClick={() => handleViewReceipt(expense.receipt_path!)}
                          className="p-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl text-slate-400 hover:text-white transition-colors"
                          title="View Receipt"
                        >
                          <FileText className="h-4 w-4" />
                        </button>
                      )}

                      {/* Delete button (only for the creator/payer of expense) */}
                      {expense.paid_by === currentProfile?.id && (
                        <button
                          onClick={() => handleDeleteExpense(expense.id)}
                          className="p-2 bg-rose-500/5 hover:bg-rose-500/20 border border-rose-500/10 hover:border-rose-500/30 rounded-xl text-slate-400 hover:text-rose-400 transition-colors"
                          title="Delete Expense"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB CONTENT: Settlements */}
          {activeTab === 'settlements' && (
            <div className="space-y-4">
              {settlements.length === 0 ? (
                <div className="glass-card py-16 text-center rounded-2xl flex flex-col items-center">
                  <div className="p-3 bg-white/5 border border-white/10 rounded-2xl text-slate-400 mb-3">
                    <Check className="h-6 w-6" />
                  </div>
                  <h4 className="text-lg font-bold text-white mb-1">No settlements yet</h4>
                  <p className="text-slate-400 text-xs max-w-xs">
                    Payments made to settle debts will show up in this ledger.
                  </p>
                </div>
              ) : (
                settlements.map((settlement) => (
                  <div
                    key={settlement.id}
                    className="glass-card p-4 rounded-2xl flex items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3">
                      <div className="h-8 w-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
                        <Check className="h-4 w-4" />
                      </div>
                      <div>
                        <p className="text-sm text-slate-300">
                          <strong className="text-white">{settlement.payer_profile?.display_name}</strong> settled with{' '}
                          <strong className="text-white">{settlement.payee_profile?.display_name}</strong>
                        </p>
                        <p className="text-[10px] text-slate-500 mt-0.5">
                          {new Date(settlement.created_at).toLocaleString()}
                        </p>
                      </div>
                    </div>

                    <div className="text-right">
                      <span className="text-base font-bold text-emerald-400">${settlement.amount.toFixed(2)}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Right Side (Balances & Members panel) */}
        <div className="space-y-6">
          {/* Members list & Add Member Form */}
          <div className="glass-card p-6 rounded-3xl space-y-5">
            <div>
              <h3 className="text-xl font-bold text-white tracking-tight flex items-center gap-2">
                <Users className="h-5 w-5 text-indigo-400" />
                Members ({members.length})
              </h3>
              <p className="text-slate-400 text-[11px] mt-0.5">Splitting group users.</p>
            </div>

            {/* Add member form */}
            <form onSubmit={handleAddMember} className="space-y-3">
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Add Member by Split ID
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="GS-XXXXXX"
                  value={newMemberSplitId}
                  onChange={(e) => setNewMemberSplitId(e.target.value)}
                  className="flex-1 glass-input px-3 py-2 text-xs font-mono tracking-wider"
                  disabled={addingMember}
                  required
                />
                <button
                  type="submit"
                  className="glass-btn-primary p-2 rounded-xl text-white"
                  disabled={addingMember}
                  title="Add Member"
                >
                  <UserPlus className="h-4 w-4" />
                </button>
              </div>

              {/* Status messages */}
              {memberErrorMsg && <p className="text-[10px] text-rose-400 font-semibold">{memberErrorMsg}</p>}
              {memberSuccessMsg && <p className="text-[10px] text-emerald-400 font-semibold">{memberSuccessMsg}</p>}
            </form>

            {/* Members scrolling list */}
            <div className="border-t border-white/5 pt-4 space-y-3 max-h-48 overflow-y-auto">
              {members.map((m) => (
                <div key={m.user_id} className="flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2">
                    <div className="h-6.5 w-6.5 rounded-md bg-white/5 flex items-center justify-center font-bold text-xs text-slate-300 border border-white/5">
                      {m.profiles?.display_name.charAt(0).toUpperCase()}
                    </div>
                    <span className="text-slate-200 font-medium truncate max-w-[120px]">
                      {m.profiles?.display_name} {m.user_id === currentProfile?.id ? '(You)' : ''}
                    </span>
                  </div>
                  <span className="text-[10px] font-mono text-slate-500 bg-slate-950/40 px-2 py-0.5 rounded border border-white/5">
                    {m.profiles?.split_id}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Simple Pairwise Balances & Settle Up Suggestions */}
          <div className="glass-card p-6 rounded-3xl space-y-5">
            <div>
              <h3 className="text-xl font-bold text-white tracking-tight flex items-center gap-2">
                <CreditCard className="h-5 w-5 text-indigo-400" />
                Balances
              </h3>
              <p className="text-slate-400 text-[11px] mt-0.5">Pairwise debt settlement.</p>
            </div>

            {/* Balances list */}
            <div className="space-y-3">
              {members.map((m) => {
                const bal = balances[m.user_id] || 0;
                const isCreditor = bal > 0.01;
                const isDebtor = bal < -0.01;
                return (
                  <div key={m.user_id} className="flex items-center justify-between text-xs py-1 border-b border-white/5">
                    <span className="text-slate-300 font-medium">
                      {m.profiles?.display_name}
                    </span>
                    <span className={`font-bold ${
                      isCreditor ? 'text-emerald-400' : isDebtor ? 'text-rose-400' : 'text-slate-500'
                    }`}>
                      {isCreditor ? `owes $0 (+ $${bal.toFixed(2)} owed)` : isDebtor ? `owes $${Math.abs(bal).toFixed(2)}` : 'settled'}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Simplified debts suggestions */}
            <div className="border-t border-white/5 pt-4 space-y-3">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Suggested Settlements
              </span>
              
              {simplifiedDebts.length === 0 ? (
                <p className="text-xs text-slate-500 italic py-1">Everyone is fully settled!</p>
              ) : (
                <div className="space-y-2">
                  {simplifiedDebts.map((debt, i) => (
                    <div
                      key={i}
                      className="bg-white/5 border border-white/5 p-3 rounded-2xl flex flex-col gap-2.5"
                    >
                      <div className="text-xs text-slate-300 flex items-center justify-between">
                        <div className="flex flex-wrap items-center gap-1">
                          <strong className="text-white">{debt.fromName}</strong>
                          <span className="text-slate-500 text-[10px]">owes</span>
                          <strong className="text-white">{debt.toName}</strong>
                        </div>
                        <span className="font-extrabold text-white text-sm">${debt.amount.toFixed(2)}</span>
                      </div>
                      
                      <button
                        onClick={() => handleSettleClick(debt.fromId, debt.toId, debt.amount)}
                        className="w-full bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/20 text-indigo-300 text-[10px] font-bold py-1.5 rounded-xl transition-all"
                      >
                        Settle Debt
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

        </div>

      </div>

      {/* Add Expense Modal */}
      <AddExpenseModal
        isOpen={isExpenseModalOpen}
        onClose={() => setIsExpenseModalOpen(false)}
        groupId={groupId!}
        members={members as unknown as { user_id: string; profiles: Profile }[]}
        onExpenseAdded={fetchData}
      />

      {/* Settle Up Modal */}
      <SettleUpModal
        isOpen={isSettleModalOpen}
        onClose={() => setIsSettleModalOpen(false)}
        groupId={groupId!}
        members={members as unknown as { user_id: string; profiles: Profile }[]}
        initialPayerId={settlePayerId}
        initialPayeeId={settlePayeeId}
        initialAmount={settleAmount}
        onSettlementAdded={fetchData}
      />
    </div>
  );
};
