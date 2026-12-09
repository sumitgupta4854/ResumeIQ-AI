import { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import api from './services/api.js';
import Navbar from './components/Navbar.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import AppLayout from './layouts/AppLayout.jsx';
import Landing from './pages/Landing.jsx';
import { Login, Register } from './pages/Auth.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Upload from './pages/Upload.jsx';
import Report from './pages/Report.jsx';
import JobMatch from './pages/JobMatch.jsx';
import Improve from './pages/Improve.jsx';
import History from './pages/History.jsx';
import Settings from './pages/Settings.jsx';
import CandidateSearch from './pages/CandidateSearch.jsx';

export default function App() {
  useEffect(() => {
    // Preload backend PDF engine & wake serverless/Render container on initial page load
    api.get('/api/resumes/warmup').catch(() => {});
  }, []);

  return (
    <BrowserRouter>
      <Navbar />
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/analyze-resume" element={<main className="container section"><Upload /></main>} />
        <Route path="/report/:id" element={<main className="container section"><Report /></main>} />
        <Route path="/find-candidates" element={<main className="container section"><CandidateSearch /></main>} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/app" element={<ProtectedRoute><AppLayout /></ProtectedRoute>}>
          <Route index element={<Dashboard />} />
          <Route path="upload" element={<Upload />} />
          <Route path="report/:id" element={<Report />} />
          <Route path="jobs" element={<JobMatch />} />
          <Route path="candidates" element={<CandidateSearch />} />
          <Route path="improve" element={<Improve />} />
          <Route path="history" element={<History />} />
          <Route path="settings" element={<Settings />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
