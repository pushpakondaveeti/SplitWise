import React, { useState } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { Copy, Check, Menu, X } from 'lucide-react';

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [copied, setCopied] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleLogout = async () => {
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      navigate('/login');
    } catch (err) {
      console.error('Logout error:', err);
    }
  };

  const copySplitId = (e: React.MouseEvent) => {
    e.preventDefault();
    if (profile?.split_id) {
      navigator.clipboard.writeText(profile.split_id);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleGroupsClick = (e: React.MouseEvent) => {
    e.preventDefault();
    if (location.pathname === '/dashboard') {
      const el = document.getElementById('groups');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth' });
      }
    } else {
      navigate('/dashboard');
      setTimeout(() => {
        const el = document.getElementById('groups');
        if (el) {
          el.scrollIntoView({ behavior: 'smooth' });
        }
      }, 150);
    }
  };

  return (
    <div className="min-h-screen text-slate-100 flex flex-col font-sans relative z-10">
      {/* Navigation matching mockup */}
      <nav className="sticky top-0 z-50 glass-panel border-t-0 border-x-0 backdrop-blur-md px-4 sm:px-8 py-3.5">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          
          {/* Logo Group */}
          <div onClick={() => navigate('/dashboard')} className="flex items-center space-x-3 cursor-pointer group">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-500 via-purple-500 to-pink-500 flex items-center justify-center shadow-lg shadow-indigo-500/20">
              <span className="text-white font-bold text-lg tracking-tight">
                {profile?.display_name ? profile.display_name.charAt(0).toUpperCase() : 'G'}
              </span>
            </div>
            <span className="text-xl font-bold tracking-tight bg-gradient-to-r from-white via-slate-200 to-slate-400 bg-clip-text text-transparent">
              SplitWise
            </span>
          </div>

          {/* Desktop Navigation Links */}
          <div className="hidden md:flex items-center space-x-1 glass-panel-light p-1 rounded-xl">
            <NavLink
              to="/dashboard"
              className={({ isActive }) =>
                `px-5 py-2 rounded-lg text-sm font-medium transition ${
                  isActive
                    ? 'text-white bg-white/10 shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`
              }
            >
              Dashboard
            </NavLink>
            <a
              href="#groups"
              onClick={handleGroupsClick}
              className="px-5 py-2 rounded-lg text-sm font-medium text-slate-400 hover:text-white transition"
            >
              Groups
            </a>
            <NavLink
              to="/profile"
              className={({ isActive }) =>
                `px-5 py-2 rounded-lg text-sm font-medium transition ${
                  isActive
                    ? 'text-white bg-white/10 shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`
              }
            >
              Profile
            </NavLink>
          </div>

          {/* Desktop Actions */}
          <div className="flex items-center space-x-4">
            {profile && (
              <div className="hidden sm:flex items-center space-x-2 bg-black/20 border border-white/5 pl-3 pr-2 py-1 rounded-xl">
                <span className="text-[10px] font-mono text-slate-400">ID:</span>
                <span className="text-[10px] font-mono font-semibold text-emerald-400 tracking-wider">
                  {profile.split_id}
                </span>
                <button
                  onClick={copySplitId}
                  className="p-1 hover:bg-white/10 rounded-md transition"
                  title="Copy ID"
                >
                  {copied ? (
                    <Check className="h-3 w-3 text-emerald-400" />
                  ) : (
                    <Copy className="h-3 w-3 text-slate-400 hover:text-white" />
                  )}
                </button>
              </div>
            )}

            <button
              onClick={handleLogout}
              className="glass-btn-secondary px-4 py-2 rounded-xl text-xs font-semibold tracking-wide uppercase text-slate-300 hover:text-rose-400 hover:border-rose-500/20 transition"
            >
              Logout
            </button>
            
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="md:hidden glass-btn-secondary p-2 rounded-xl text-slate-400 hover:text-white"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Navigation Menu */}
        {mobileMenuOpen && (
          <div id="mobileMenu" className="md:hidden mt-4 pt-3 border-t border-white/5 space-y-1.5 animate-fadeIn">
            <NavLink
              to="/dashboard"
              onClick={() => setMobileMenuOpen(false)}
              className={({ isActive }) =>
                `block px-4 py-2.5 rounded-xl text-sm font-medium transition ${
                  isActive ? 'text-white bg-white/5' : 'text-slate-400 hover:text-white'
                }`
              }
            >
              Dashboard
            </NavLink>
            <a
              href="#groups"
              onClick={(e) => {
                setMobileMenuOpen(false);
                handleGroupsClick(e);
              }}
              className="block px-4 py-2.5 rounded-xl text-sm font-medium text-slate-400 hover:text-white transition"
            >
              Groups
            </a>
            <NavLink
              to="/profile"
              onClick={() => setMobileMenuOpen(false)}
              className={({ isActive }) =>
                `block px-4 py-2.5 rounded-xl text-sm font-medium transition ${
                  isActive ? 'text-white bg-white/5' : 'text-slate-400 hover:text-white'
                }`
              }
            >
              Profile
            </NavLink>
          </div>
        )}
      </nav>

      {/* Main Content Layout */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 md:py-12">
        {children}
      </main>

      {/* Elegant minimalist footer */}
      <footer className="w-full border-t border-white/5 py-4 text-center text-xs text-slate-600">
        &copy; {new Date().getFullYear()} SplitWise. Beautifully splitting expenses.
      </footer>
    </div>
  );
};
