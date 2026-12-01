import { useState } from 'react';
import { Lock, Sparkles, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast, errMsg } from '../context/ToastContext.jsx';

export default function GuestAuthModal({ onClose, onAuthenticated, subtitle }) {
  const { login, register } = useAuth();
  const { success, error } = useToast();
  const [mode, setMode] = useState('register');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === 'register') {
        await register(form.name, form.email, form.password);
        success('Account created! Unlimited access unlocked.');
      } else {
        await login(form.email, form.password);
        success('Logged in! Unlimited access unlocked.');
      }
      onAuthenticated?.();
      onClose();
    } catch (err) {
      error(errMsg(err, mode === 'register' ? 'Registration failed' : 'Login failed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Unlock unlimited analyses" onClick={onClose}>
      <div className="card card-glow" style={{ maxWidth: 460, width: '94%' }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <span className="eyebrow" style={{ marginBottom: 8 }}>
            <Lock size={14} /> Free Limit Reached (5/5 Used)
          </span>
          <button type="button" className="btn btn-ghost" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <h2 style={{ margin: '0 0 6px' }}>
          {mode === 'register' ? 'Create a free account to continue' : 'Welcome back'}
        </h2>
        <p className="muted" style={{ marginTop: 0, marginBottom: 18 }}>
          {subtitle || 'You have used all 5 free guest analyses. Sign up or log in to continue with unlimited access.'}
        </p>

        <div className="fc-auth-tabs">
          <button
            type="button"
            className={`btn ${mode === 'register' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setMode('register')}
          >
            Sign Up
          </button>
          <button
            type="button"
            className={`btn ${mode === 'login' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setMode('login')}
          >
            Log In
          </button>
        </div>

        <form onSubmit={submit} className="grid" style={{ marginTop: 14 }}>
          {mode === 'register' && (
            <input
              className="input"
              placeholder="Full name"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          )}
          <input
            className="input"
            placeholder="Work or personal email"
            type="email"
            required
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
          <input
            className="input"
            placeholder={mode === 'register' ? 'Password (min 6 characters)' : 'Password'}
            type="password"
            required
            minLength={mode === 'register' ? 6 : 1}
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
          />
          <button className="btn btn-primary" disabled={busy}>
            <Sparkles size={16} />
            {busy ? 'Please wait…' : mode === 'register' ? 'Create Account & Continue' : 'Log In & Continue'}
          </button>
        </form>
      </div>
    </div>
  );
}

