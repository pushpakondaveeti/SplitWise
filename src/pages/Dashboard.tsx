import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { supabase, Group } from '../lib/supabase';
import { Plus, Users, Copy, Check, Calendar, ArrowRight, DollarSign, Upload, AlertCircle } from 'lucide-react';

interface GroupSummary extends Group {
  member_count: number;
  total_volume: number;
  net_balance: number;
  category: 'Travel' | 'Domestic' | 'Corporate';
}

interface ActivityItem {
  id: string;
  title: string;
  payerName: string;
  groupName: string;
  totalAmount: number;
  userAmount: number;
  isPayer: boolean;
  category: string;
}

export const Dashboard: React.FC = () => {
  const { profile } = useAuth();
  const navigate = useNavigate();

  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [recentActivities, setRecentActivities] = useState<ActivityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  
  // Aggregate Stats
  const [totalOwe, setTotalOwe] = useState(0);
  const [totalOwed, setTotalOwed] = useState(0);

  // Quick Expense Form State
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [expenseTitle, setExpenseTitle] = useState('');
  const [expenseAmount, setExpenseAmount] = useState('');
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [submittingExpense, setSubmittingExpense] = useState(false);
  const [expenseError, setExpenseError] = useState('');
  const [expenseSuccess, setExpenseSuccess] = useState('');

  // Group Create Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [groupErrorMsg, setGroupErrorMsg] = useState('');

  const loadDashboardData = async () => {
    if (!profile) return;
    try {
      setLoading(true);

      // 1. Fetch group_members joined with groups table
      const { data: memberRows, error: memberError } = await supabase
        .from('group_members')
        .select(`
          group_id,
          groups (
            id,
            name,
            created_by,
            created_at
          )
        `)
        .eq('user_id', profile.id);

      if (memberError) throw memberError;

      const userGroups: Group[] = (memberRows || [])
        .map((row: any) => row.groups)
        .filter((g): g is Group => g !== null);

      if (userGroups.length === 0) {
        setGroups([]);
        setTotalOwe(0);
        setTotalOwed(0);
        setRecentActivities([]);
        setLoading(false);
        return;
      }

      const groupIds = userGroups.map(g => g.id);

      // 2. Fetch all members for these groups (to get member count)
      const { data: allMembers, error: allMembersError } = await supabase
        .from('group_members')
        .select('*, profiles(*)');

      if (allMembersError) throw allMembersError;

      // 3. Fetch all expenses for these groups
      const { data: allExpenses, error: allExpensesError } = await supabase
        .from('expenses')
        .select('*, payer_profile:profiles!paid_by(*), splits:expense_splits(*, user_profile:profiles!user_id(*))')
        .in('group_id', groupIds);

      if (allExpensesError) throw allExpensesError;

      // 4. Fetch all settlements for these groups
      const { data: allSettlements, error: allSettlementsError } = await supabase
        .from('settlements')
        .select('*, payer_profile:profiles!from_user(*), payee_profile:profiles!to_user(*)')
        .in('group_id', groupIds);

      if (allSettlementsError) throw allSettlementsError;

      // 5. Calculate volume and balances for each group
      let oweSum = 0;
      let owedSum = 0;

      const groupSummaries: GroupSummary[] = userGroups.map((group, idx) => {
        // Find members of this group
        const groupMembersList = allMembers.filter(m => m.group_id === group.id);
        const member_count = groupMembersList.length;

        // Find expenses of this group
        const groupExpenses = allExpenses.filter(e => e.group_id === group.id);
        const total_volume = groupExpenses.reduce((sum, e) => sum + Number(e.amount), 0);

        // Find settlements of this group
        const groupSettlements = allSettlements.filter(s => s.group_id === group.id);

        // Compute current user's balance in this group
        let userBalance = 0;
        
        groupExpenses.forEach((exp) => {
          if (exp.paid_by === profile.id) {
            userBalance += Number(exp.amount);
          }
          if (exp.splits) {
            const userSplit = exp.splits.find((s: any) => s.user_id === profile.id);
            if (userSplit) {
              userBalance -= Number(userSplit.amount);
            }
          }
        });

        groupSettlements.forEach((set) => {
          if (set.from_user === profile.id) {
            userBalance += Number(set.amount); // Reducing debt
          }
          if (set.to_user === profile.id) {
            userBalance -= Number(set.amount); // Reducing what is owed
          }
        });

        if (userBalance < -0.01) {
          oweSum += Math.abs(userBalance);
        } else if (userBalance > 0.01) {
          owedSum += userBalance;
        }

        // Cycle through categories Travel -> Domestic -> Corporate
        const categories: ('Travel' | 'Domestic' | 'Corporate')[] = ['Travel', 'Domestic', 'Corporate'];
        const category = categories[idx % 3];

        return {
          ...group,
          member_count,
          total_volume,
          net_balance: userBalance,
          category,
        };
      });

      setGroups(groupSummaries);
      setTotalOwe(oweSum);
      setTotalOwed(owedSum);

      // 6. Map recent activities (top 3 expenses across all groups)
      const sortedExpenses = [...allExpenses]
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        .slice(0, 3);

      const activities: ActivityItem[] = sortedExpenses.map((exp) => {
        const matchingGroup = userGroups.find(g => g.id === exp.group_id);
        const isPayer = exp.paid_by === profile.id;
        const payerName = isPayer ? 'You' : (exp.payer_profile?.display_name || 'Someone');
        
        let userAmount = 0;
        if (exp.splits) {
          const userSplit = exp.splits.find((s: any) => s.user_id === profile.id);
          if (userSplit) {
            userAmount = Number(userSplit.amount);
          }
        }

        // Net amount is credit (+ remainder) if payer, debit (- share) if not
        const finalAmount = isPayer ? (Number(exp.amount) - userAmount) : -userAmount;

        const categoriesList = ['Travel', 'Domestic', 'Corporate'];
        const groupIndex = userGroups.findIndex(g => g.id === exp.group_id);
        const category = categoriesList[groupIndex !== -1 ? groupIndex % 3 : 0];

        return {
          id: exp.id,
          title: exp.title,
          payerName,
          groupName: matchingGroup?.name || 'Group',
          totalAmount: Number(exp.amount),
          userAmount: finalAmount,
          isPayer,
          category,
        };
      });

      setRecentActivities(activities);

    } catch (err: any) {
      console.error('Error compiling dashboard details:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboardData();
  }, [profile]);

  const copySplitId = () => {
    if (profile?.split_id) {
      navigator.clipboard.writeText(profile.split_id);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    setGroupErrorMsg('');

    if (!newGroupName.trim()) {
      setGroupErrorMsg('Group name is required.');
      return;
    }

    if (!profile) return;

    setCreatingGroup(true);
    try {
      // 1. Insert Group
      const { data: newGroup, error: groupErr } = await supabase
        .from('groups')
        .insert({
          name: newGroupName.trim(),
          created_by: profile.id
        })
        .select()
        .single();

      if (groupErr) throw groupErr;

      // 2. Add creator to members
      const { error: memberErr } = await supabase
        .from('group_members')
        .insert({
          group_id: newGroup.id,
          user_id: profile.id
        });

      if (memberErr) throw memberErr;

      setNewGroupName('');
      setIsModalOpen(false);
      loadDashboardData();
    } catch (err: any) {
      console.error(err);
      setGroupErrorMsg(err.message || 'Failed to create group.');
    } finally {
      setCreatingGroup(false);
    }
  };

  const handleQuickExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setExpenseError('');
    setExpenseSuccess('');

    if (!selectedGroupId) {
      setExpenseError('Please select a group first.');
      return;
    }

    if (!expenseTitle.trim()) {
      setExpenseError('Expense title is required.');
      return;
    }

    const amountNum = parseFloat(expenseAmount);
    if (isNaN(amountNum) || amountNum <= 0) {
      setExpenseError('Please enter a valid amount.');
      return;
    }

    if (!profile) return;

    setSubmittingExpense(true);
    try {
      let receiptPath: string | null = null;

      // 1. Upload receipt if exists
      if (receiptFile) {
        const fileExt = receiptFile.name.split('.').pop();
        const rand = Math.random().toString(36).substring(2, 8);
        const fileName = `${Date.now()}-${rand}.${fileExt}`;
        const path = `${selectedGroupId}/${fileName}`;

        const { error: uploadError } = await supabase.storage
          .from('receipts')
          .upload(path, receiptFile);

        if (uploadError) throw new Error('Receipt storage upload failed. Make sure receipts bucket is configured.');
        receiptPath = path;
      }

      // 2. Fetch selected group members
      const { data: groupMembers, error: membersErr } = await supabase
        .from('group_members')
        .select('user_id')
        .eq('group_id', selectedGroupId);

      if (membersErr) throw membersErr;

      // 3. Create expense
      const { data: newExpense, error: expErr } = await supabase
        .from('expenses')
        .insert({
          group_id: selectedGroupId,
          paid_by: profile.id,
          title: expenseTitle.trim(),
          amount: amountNum,
          receipt_path: receiptPath,
        })
        .select()
        .single();

      if (expErr) throw expErr;

      // 4. Create splits equally
      const share = parseFloat((amountNum / groupMembers.length).toFixed(2));
      const splits = groupMembers.map((m: any, index: number) => {
        let finalShare = share;
        if (index === groupMembers.length - 1) {
          const sumPrior = share * (groupMembers.length - 1);
          finalShare = parseFloat((amountNum - sumPrior).toFixed(2));
        }
        return {
          expense_id: newExpense.id,
          user_id: m.user_id,
          amount: finalShare,
        };
      });

      const { error: splitsErr } = await supabase
        .from('expense_splits')
        .insert(splits);

      if (splitsErr) throw splitsErr;

      setExpenseSuccess('Expense split successfully!');
      setExpenseTitle('');
      setExpenseAmount('');
      setReceiptFile(null);
      loadDashboardData();
    } catch (err: any) {
      console.error(err);
      setExpenseError(err.message || 'Failed to split expense.');
    } finally {
      setSubmittingExpense(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setReceiptFile(e.target.files[0]);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 animate-fadeIn">
      {/* LEFT COLUMN: Main dashboard */}
      <div className="col-span-1 lg:col-span-8 space-y-8">
        
        {/* Welcome Header */}
        <div className="glass-panel p-6 sm:p-8 rounded-2xl relative overflow-hidden flex flex-col sm:flex-row justify-between items-start sm:items-center gap-6">
          <div className="absolute -right-16 -top-16 w-44 h-44 bg-indigo-500/10 rounded-full blur-2xl pointer-events-none"></div>
          
          <div className="space-y-1">
            <span className="text-[10px] uppercase font-bold tracking-widest text-indigo-400 bg-indigo-500/10 border border-indigo-500/20 px-2 py-0.5 rounded-md">
              Fintech Ledger Active
            </span>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white mt-1">
              Welcome back, {profile?.display_name || 'Splitter'}
            </h1>
            
            <div className="flex items-center space-x-2 mt-2 bg-black/20 border border-white/5 pl-3 pr-2 py-1.5 rounded-xl w-fit">
              <span className="text-xs font-mono text-slate-400">Your Split ID:</span>
              <span className="text-xs font-mono font-semibold text-emerald-400 tracking-wider">
                {profile?.split_id}
              </span>
              <button onClick={copySplitId} className="p-1 hover:bg-white/10 rounded-md transition relative group" title="Copy ID">
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <svg className="w-3.5 h-3.5 text-slate-400 group-hover:text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7v8a2 2 0 002 2h6M8 7V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2h-2M8 7H6a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2v-2" />
                  </svg>
                )}
              </button>
            </div>
          </div>

          <button
            onClick={() => setIsModalOpen(true)}
            className="glass-btn-primary w-full sm:w-auto px-5 py-3 rounded-xl font-medium text-sm flex items-center justify-center space-x-2 text-white"
          >
            <Plus className="w-4 h-4" />
            <span>Create Group</span>
          </button>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="glass-panel p-5 rounded-2xl relative overflow-hidden">
            <div className="absolute right-0 top-0 w-20 h-20 bg-rose-500/5 rounded-full blur-xl"></div>
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-medium text-slate-400">You owe</span>
              <div className="p-1.5 bg-rose-500/10 rounded-lg text-rose-400">
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 17l-4 4m0 0l-4-4m4 4V3" />
                </svg>
              </div>
            </div>
            <p className="text-2xl font-bold tracking-tight text-rose-400">
              ${totalOwe.toFixed(2)}
            </p>
            <p className="text-[10px] text-slate-500 mt-1">Pending immediate settlement</p>
          </div>

          <div className="glass-panel p-5 rounded-2xl relative overflow-hidden">
            <div className="absolute right-0 top-0 w-20 h-20 bg-emerald-500/5 rounded-full blur-xl"></div>
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-medium text-slate-400">You are owed</span>
              <div className="p-1.5 bg-emerald-500/10 rounded-lg text-emerald-400">
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7l4-4m0 0l4 4m-4-4v18" />
                </svg>
              </div>
            </div>
            <p className="text-2xl font-bold tracking-tight text-emerald-400">
              ${totalOwed.toFixed(2)}
            </p>
            <p className="text-[10px] text-slate-500 mt-1">Across multiple accounts</p>
          </div>

          <div className="glass-panel p-5 rounded-2xl relative overflow-hidden">
            <div className="absolute right-0 top-0 w-20 h-20 bg-indigo-500/5 rounded-full blur-xl"></div>
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-medium text-slate-400">Active groups</span>
              <div className="p-1.5 bg-indigo-500/10 rounded-lg text-indigo-400">
                <Users className="w-3.5 h-3.5" />
              </div>
            </div>
            <p className="text-2xl font-bold tracking-tight text-indigo-300">
              {groups.length}
            </p>
            <p className="text-[10px] text-slate-500 mt-1">
              {groups.length > 0 ? 'Splitting ledgers active' : 'Create a group to start'}
            </p>
          </div>
        </div>

        {/* Group Networks list */}
        <div id="groups" className="space-y-4">
          <h2 className="text-base font-bold text-white tracking-tight flex items-center space-x-2">
            <span>Connected Group Networks</span>
          </h2>

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {[1, 2, 3].map(i => (
                <div key={i} className="glass-panel h-48 rounded-2xl animate-pulse"></div>
              ))}
            </div>
          ) : groups.length === 0 ? (
            <div className="glass-panel py-12 text-center rounded-2xl flex flex-col items-center">
              <Users className="h-8 w-8 text-indigo-400 mb-3" />
              <h4 className="font-bold text-white text-base">No groups active</h4>
              <p className="text-xs text-slate-400 max-w-xs mt-1">
                To start tracking shared costs, click the Create Group button.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {groups.map((group) => (
                <div
                  key={group.id}
                  className="glass-panel p-5 rounded-2xl flex flex-col justify-between h-48 relative group hover:border-white/15 transition duration-300"
                >
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded ${
                        group.category === 'Travel'
                          ? 'bg-indigo-500/10 border border-indigo-500/20 text-indigo-300'
                          : group.category === 'Domestic'
                          ? 'bg-purple-500/10 border border-purple-500/20 text-purple-300'
                          : 'bg-pink-500/10 border border-pink-500/20 text-pink-300'
                      }`}>
                        {group.category}
                      </span>
                      <div className="flex items-center text-xs text-slate-400 font-mono">
                        <span className="w-1.5 h-1.5 rounded-full bg-slate-400 mr-1.5"></span>
                        {group.member_count} members
                      </div>
                    </div>
                    <h3 className="text-base font-semibold text-white tracking-tight line-clamp-1">{group.name}</h3>
                    
                    {/* Dynamic Balance indicator */}
                    <div className="mt-2.5 flex items-center justify-between">
                      <div>
                        <p className="text-[8px] text-slate-400 uppercase tracking-wider font-medium">Total Volume</p>
                        <p className="text-sm font-bold tracking-tight text-slate-200">${group.total_volume.toFixed(2)}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-[8px] text-slate-400 uppercase tracking-wider font-medium">Your Net</p>
                        <p className={`text-sm font-bold tracking-tight ${
                          group.net_balance > 0.01
                            ? 'text-emerald-400'
                            : group.net_balance < -0.01
                            ? 'text-rose-400'
                            : 'text-slate-500'
                        }`}>
                          {group.net_balance > 0.01
                            ? `+$${group.net_balance.toFixed(2)}`
                            : group.net_balance < -0.01
                            ? `-$${Math.abs(group.net_balance).toFixed(2)}`
                            : 'settled'}
                        </p>
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => navigate(`/groups/${group.id}`)}
                    className="glass-btn-secondary w-full py-2 rounded-xl text-xs font-medium text-slate-200 group-hover:bg-indigo-500/20 group-hover:text-white group-hover:border-indigo-500/20 transition"
                  >
                    Open group
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

      </div>

      {/* RIGHT COLUMN: Log pool expense / Activity matrix */}
      <div className="col-span-1 lg:col-span-4 space-y-8">
        
        {/* Log pool expense widget */}
        <div className="glass-panel p-6 rounded-2xl space-y-5 relative">
          <div>
            <h3 className="text-base font-bold text-white tracking-tight">Log Pool Expense</h3>
            <p className="text-xs text-slate-400 mt-0.5">Automated asset splitting layout engine</p>
          </div>

          {expenseError && (
            <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 flex items-center gap-2 text-rose-300 text-xs">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{expenseError}</span>
            </div>
          )}

          {expenseSuccess && (
            <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center gap-2 text-emerald-300 text-xs">
              <Check className="h-4 w-4 shrink-0" />
              <span>{expenseSuccess}</span>
            </div>
          )}

          <form onSubmit={handleQuickExpense} className="space-y-4">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Target Group
              </label>
              <select
                value={selectedGroupId}
                onChange={(e) => setSelectedGroupId(e.target.value)}
                className="w-full glass-input rounded-xl px-4 py-2.5 text-sm bg-slate-900 border border-white/10"
                disabled={submittingExpense || groups.length === 0}
                required
              >
                <option value="" disabled>Select target group...</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Expense Title
              </label>
              <input
                type="text"
                placeholder="e.g. AWS Cloud Infrastructure"
                value={expenseTitle}
                onChange={(e) => setExpenseTitle(e.target.value)}
                className="w-full glass-input rounded-xl px-4 py-2.5 text-sm"
                disabled={submittingExpense || groups.length === 0}
                required
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Amount ($)
              </label>
              <div className="relative">
                <span className="absolute left-4 top-2.5 text-sm font-semibold text-slate-400">$</span>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  placeholder="0.00"
                  value={expenseAmount}
                  onChange={(e) => setExpenseAmount(e.target.value)}
                  className="w-full glass-input rounded-xl pl-8 pr-4 py-2.5 text-sm font-mono"
                  disabled={submittingExpense || groups.length === 0}
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                Receipt Attachment
              </label>
              <div className="w-full border border-dashed border-white/10 rounded-xl p-3.5 text-center bg-black/15 hover:bg-black/25 transition cursor-pointer group">
                <input
                  type="file"
                  id="receiptFileQuick"
                  onChange={handleFileChange}
                  className="hidden"
                  disabled={submittingExpense || groups.length === 0}
                />
                <label htmlFor="receiptFileQuick" className="cursor-pointer block">
                  <Upload className="w-5 h-5 mx-auto text-slate-400 group-hover:text-indigo-400 transition mb-1" />
                  <span className={`text-xs block ${receiptFile ? 'text-indigo-400 font-medium' : 'text-slate-400'}`}>
                    {receiptFile ? `${receiptFile.name} added` : 'Upload receipt invoice image/PDF'}
                  </span>
                </label>
              </div>
            </div>

            <button
              type="submit"
              className="glass-btn-primary w-full py-3 rounded-xl text-xs font-bold uppercase tracking-wider text-white"
              disabled={submittingExpense || groups.length === 0}
            >
              {submittingExpense ? 'Splitting...' : 'Split equally'}
            </button>
          </form>
        </div>

        {/* Ledger Matrix Activity feed */}
        <div className="glass-panel p-6 rounded-2xl space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-white tracking-tight">Ledger Matrix Activity</h3>
            <span className="flex h-2 w-2 relative">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
          </div>

          <div className="space-y-3">
            {recentActivities.length === 0 ? (
              <p className="text-xs text-slate-500 italic py-2">No recent cost activity found.</p>
            ) : (
              recentActivities.map((act) => (
                <div
                  key={act.id}
                  className="flex items-center justify-between p-3 rounded-xl bg-white/[0.02] border border-white/5 hover:bg-white/[0.04] transition"
                >
                  <div className="flex items-center space-x-3 min-w-0">
                    <div className={`w-8 h-8 shrink-0 rounded-lg flex items-center justify-center font-bold text-xs ${
                      act.category === 'Travel'
                        ? 'bg-indigo-500/10 border border-indigo-500/20 text-indigo-400'
                        : act.category === 'Domestic'
                        ? 'bg-purple-500/10 border border-purple-500/20 text-purple-400'
                        : 'bg-pink-500/10 border border-pink-500/20 text-pink-400'
                    }`}>
                      {act.payerName.charAt(0)}
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-xs font-semibold text-slate-200 truncate">
                        {act.payerName} added {act.title}
                      </h4>
                      <p className="text-[10px] text-slate-400 mt-0.5 truncate">
                        {act.groupName} • Total ${act.totalAmount.toFixed(2)}
                      </p>
                    </div>
                  </div>
                  <span className={`text-xs font-mono font-bold shrink-0 ${
                    act.userAmount > 0.01
                      ? 'text-emerald-400'
                      : act.userAmount < -0.01
                      ? 'text-rose-400'
                      : 'text-slate-500'
                  }`}>
                    {act.userAmount > 0.01
                      ? `+$${act.userAmount.toFixed(2)}`
                      : act.userAmount < -0.01
                      ? `-$${Math.abs(act.userAmount).toFixed(2)}`
                      : 'settled'}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

      </div>

      {/* Create Group Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm animate-fadeIn">
          <div className="glass-panel max-w-md w-full p-8 rounded-3xl relative">
            <h3 className="text-2xl font-bold text-white mb-2">Create New Group</h3>
            <p className="text-slate-400 text-sm mb-6">Groups house your split bills, expenses, and debts.</p>

            {groupErrorMsg && (
              <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 flex items-center gap-2 text-rose-300 text-xs">
                <AlertCircle className="h-4 w-4" />
                <span>{groupErrorMsg}</span>
              </div>
            )}

            <form onSubmit={handleCreateGroup} className="space-y-5">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Group Name
                </label>
                <input
                  type="text"
                  placeholder="e.g. Ski Trip 2026, Roommates"
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  className="w-full glass-input px-4 py-2.5 text-sm"
                  maxLength={50}
                  disabled={creatingGroup}
                  required
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3">
                <button
                  type="button"
                  onClick={() => {
                    setIsModalOpen(false);
                    setGroupErrorMsg('');
                  }}
                  className="glass-btn-secondary px-4 py-2 rounded-xl text-sm font-semibold"
                  disabled={creatingGroup}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="glass-btn-primary px-5 py-2 rounded-xl text-sm font-semibold text-white"
                  disabled={creatingGroup}
                >
                  {creatingGroup ? 'Creating...' : 'Create'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
