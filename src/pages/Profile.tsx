import React, { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { User, Mail, Save, AlertCircle, CheckCircle2, Sparkles, Copy, Check } from 'lucide-react';

export const Profile: React.FC = () => {
  const { user, profile, refreshProfile } = useAuth();

  const [displayName, setDisplayName] = useState('');
  const [updating, setUpdating] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.display_name);
    }
  }, [profile]);

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!displayName.trim()) {
      setErrorMsg('Display name cannot be empty.');
      return;
    }

    if (!user) return;

    setUpdating(true);
    try {
      // 1. Update public.profiles
      const { error: profileErr } = await supabase
        .from('profiles')
        .update({
          display_name: displayName.trim(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', user.id);

      if (profileErr) throw profileErr;

      // 2. Update auth user metadata so it matches
      const { error: authErr } = await supabase.auth.updateUser({
        data: { display_name: displayName.trim() }
      });

      if (authErr) throw authErr;

      // 3. Refresh context state
      await refreshProfile();
      setSuccessMsg('Profile updated successfully!');
    } catch (err: any) {
      console.error('Error updating profile:', err);
      setErrorMsg(err.message || 'Failed to update profile.');
    } finally {
      setUpdating(false);
    }
  };

  const copySplitId = () => {
    if (profile?.split_id) {
      navigator.clipboard.writeText(profile.split_id);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="max-w-xl mx-auto space-y-8 animate-fadeIn">
      {/* Page Title */}
      <div>
        <h1 className="text-3xl font-extrabold text-white tracking-tight">Profile Settings</h1>
        <p className="text-slate-400 text-sm mt-1">Manage your public splitter profile information.</p>
      </div>

      {/* Main Settings Card */}
      <div className="glass-card p-6 md:p-8 rounded-3xl relative overflow-hidden">
        {/* Glow decoration */}
        <div className="absolute -top-12 -left-12 w-36 h-36 bg-purple-500/10 rounded-full blur-3xl pointer-events-none"></div>

        {/* Notifications */}
        {errorMsg && (
          <div className="mb-6 p-4 rounded-xl bg-rose-500/10 border border-rose-500/25 flex items-start gap-3 text-rose-300 text-sm">
            <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="mb-6 p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-start gap-3 text-emerald-300 text-sm">
            <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5" />
            <span>{successMsg}</span>
          </div>
        )}

        <form onSubmit={handleUpdateProfile} className="space-y-6">
          {/* Avatar and static details */}
          <div className="flex items-center gap-4 border-b border-white/5 pb-6">
            <div className="h-16 w-16 rounded-2xl bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center font-extrabold text-2xl text-indigo-300 shadow-inner">
              {profile?.display_name.charAt(0).toUpperCase() || 'S'}
            </div>
            <div>
              <h3 className="font-bold text-white text-lg">{profile?.display_name || 'Splitter'}</h3>
              <p className="text-slate-400 text-xs mt-0.5 flex items-center gap-1.5 font-mono">
                ID: {profile?.split_id}
                <button
                  type="button"
                  onClick={copySplitId}
                  className="hover:text-indigo-300 p-0.5"
                  title="Copy Split ID"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                </button>
              </p>
            </div>
          </div>

          {/* Email Info (read-only) */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
              Email Address (Account ID)
            </label>
            <div className="relative">
              <Mail className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-500" />
              <input
                type="email"
                value={user?.email || ''}
                className="w-full glass-input pl-12 pr-4 py-3 text-sm opacity-60 cursor-not-allowed"
                disabled
              />
            </div>
            <p className="text-[10px] text-slate-500 mt-1.5">Your email address is verified and locked for authentication.</p>
          </div>

          {/* Display name (editable) */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
              Display Name
            </label>
            <div className="relative">
              <User className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-500" />
              <input
                type="text"
                placeholder="John Doe"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full glass-input pl-12 pr-4 py-3 text-sm focus:ring-2 focus:ring-indigo-500/20"
                disabled={updating}
                required
              />
            </div>
            <p className="text-[10px] text-slate-500 mt-1.5">This name will be visible to members of your splitting groups.</p>
          </div>

          {/* Action Button */}
          <div className="pt-2">
            <button
              type="submit"
              className="glass-btn-primary w-full md:w-auto md:px-6 py-3 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 text-white"
              disabled={updating}
            >
              {updating ? (
                <>
                  <span className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin"></span>
                  Saving Changes...
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  Save Settings
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
