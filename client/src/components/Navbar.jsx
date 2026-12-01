import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BrainCircuit,
  Camera,
  FileCheck2,
  LayoutDashboard,
  LogIn,
  LogOut,
  Moon,
  Settings,
  Sun,
  Trash2,
  UserPlus,
  Users
} from 'lucide-react';
import api from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import { useToast, errMsg } from '../context/ToastContext.jsx';
import { resizeProfileImage } from '../utils/avatar.js';

export default function Navbar() {
  const { user, setUser, logout } = useAuth();
  const { theme, toggle } = useTheme();
  const { success, error } = useToast();
  const nav = useNavigate();

  const [menuOpen, setMenuOpen] = useState(false);
  const [savingPhoto, setSavingPhoto] = useState(false);
  const menuRef = useRef(null);
  const fileRef = useRef(null);

  useEffect(() => {
    const onDocClick = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('pointerdown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const goLogout = async () => {
    setMenuOpen(false);
    await logout();
    nav('/');
  };

  const handlePhotoChange = async (file) => {
    if (!file) return;
    setSavingPhoto(true);
    try {
      const dataUrl = await resizeProfileImage(file, 256);
      const r = await api.patch('/api/auth/me', { profilePhoto: dataUrl });
      setUser(r.data.data.user);
      success('Profile photo updated');
    } catch (e) {
      error(errMsg(e, 'Could not update profile photo'));
    } finally {
      setSavingPhoto(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const removePhoto = async () => {
    setSavingPhoto(true);
    try {
      const r = await api.patch('/api/auth/me', { profilePhoto: '' });
      setUser(r.data.data.user);
      success('Profile photo removed');
    } catch (e) {
      error(errMsg(e, 'Could not remove profile photo'));
    } finally {
      setSavingPhoto(false);
    }
  };

  const initial = (user?.name || 'U').trim().charAt(0).toUpperCase();

  return (
    <nav className="nav">
      <div className="container nav-inner">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          {user && (
            <div className="profile-menu-wrap" ref={menuRef}>
              <button
                type="button"
                className="profile-trigger"
                onClick={() => setMenuOpen((o) => !o)}
                aria-label="Open profile menu"
                aria-expanded={menuOpen}
              >
                {user.profilePhoto ? (
                  <img src={user.profilePhoto} alt={user.name} className="profile-avatar-img" />
                ) : (
                  <span className="profile-avatar-fallback">{initial}</span>
                )}
              </button>

              {menuOpen && (
                <div className="card profile-dropdown" role="menu">
                  <div className="profile-dropdown-head">
                    {user.profilePhoto ? (
                      <img src={user.profilePhoto} alt={user.name} className="profile-avatar-img lg" />
                    ) : (
                      <span className="profile-avatar-fallback lg">{initial}</span>
                    )}
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {user.name}
                      </strong>
                      <span className="muted" style={{ fontSize: 12.5, display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {user.email}
                      </span>
                    </div>
                  </div>

                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={(e) => handlePhotoChange(e.target.files?.[0])}
                  />

                  <div className="profile-dropdown-actions">
                    <button
                      type="button"
                      className="btn btn-ghost profile-menu-item"
                      disabled={savingPhoto}
                      onClick={() => fileRef.current?.click()}
                    >
                      <Camera size={15} /> {savingPhoto ? 'Saving…' : user.profilePhoto ? 'Change Photo' : 'Upload Photo'}
                    </button>

                    {user.profilePhoto && (
                      <button
                        type="button"
                        className="btn btn-ghost profile-menu-item"
                        disabled={savingPhoto}
                        onClick={removePhoto}
                        style={{ color: 'var(--red)' }}
                      >
                        <Trash2 size={15} /> Remove Photo
                      </button>
                    )}

                    <button
                      type="button"
                      className="btn btn-ghost profile-menu-item"
                      onClick={() => { setMenuOpen(false); nav('/app/settings'); }}
                    >
                      <Settings size={15} /> Edit Profile
                    </button>

                    <button
                      type="button"
                      className="btn btn-ghost profile-menu-item"
                      onClick={goLogout}
                      style={{ color: 'var(--red)' }}
                    >
                      <LogOut size={15} /> Logout
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <Link to="/" className="brand" aria-label="ResumeIQ AI home">
            <span style={{ width: 36, height: 36, borderRadius: 11, display: 'grid', placeItems: 'center', background: 'var(--grad-primary)', boxShadow: 'var(--glow)', color: '#fff', flex: '0 0 auto' }}>
              <BrainCircuit size={20} />
            </span>
            <span className="brand-text">ResumeIQ AI</span>
          </Link>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button className="btn btn-ghost nav-theme-button" onClick={toggle} aria-label="Toggle theme" style={{ padding: 10 }}>
            {theme === 'light' ? <Moon size={17} /> : <Sun size={17} />}
          </button>
          {!user ? (
            <>
              <Link className="btn btn-ghost nav-action" to="/analyze-resume" aria-label="Analyze Resume"><FileCheck2 size={15} /><span>Analyze Resume</span></Link>
              <Link className="btn btn-ghost nav-action" to="/find-candidates" aria-label="Find Candidates"><Users size={15} /><span>Find Candidates</span></Link>
              <Link className="btn nav-action" to="/login" aria-label="Login"><LogIn size={15} /><span>Login</span></Link>
              <Link className="btn btn-primary nav-action" to="/register" aria-label="Get started"><UserPlus size={15} /><span>Get started</span></Link>
            </>
          ) : (
            <>
              <Link className="btn nav-action" to="/app"><LayoutDashboard size={15} /><span>Dashboard</span></Link>
              <button className="btn btn-ghost nav-action" onClick={goLogout}><LogOut size={15} /><span>Logout</span></button>
            </>
          )}
        </div>
      </div>
    </nav>
  );
}
