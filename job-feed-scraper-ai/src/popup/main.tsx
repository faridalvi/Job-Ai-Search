import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { ToastProvider } from '@/hooks/useToast';
import { Toaster } from './components/Toaster';
import '@/styles/index.css';

// Fixed popup footprint (see styles/index.css `.popup`).
document.body.classList.add('popup');

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ToastProvider>
      <App />
      <Toaster />
    </ToastProvider>
  </React.StrictMode>,
);
