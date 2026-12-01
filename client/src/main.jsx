import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import './styles/global.css';
import { AuthProvider } from './context/AuthContext.jsx';
import { UsageProvider } from './context/UsageContext.jsx';
import { ThemeProvider } from './context/ThemeContext.jsx';
import { ToastProvider } from './context/ToastContext.jsx';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ThemeProvider><ToastProvider><AuthProvider><UsageProvider><App /></UsageProvider></AuthProvider></ToastProvider></ThemeProvider>
  </React.StrictMode>
);
