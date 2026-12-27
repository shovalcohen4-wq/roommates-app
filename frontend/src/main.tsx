import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { captureInvite } from './lib/invite';
import A11yMenu from './components/A11yMenu';
import { AuthProvider } from './auth/AuthProvider';
import './index.css';

captureInvite();
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
      <A11yMenu />
    </BrowserRouter>
  </React.StrictMode>,
);
