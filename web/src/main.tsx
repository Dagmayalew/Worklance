import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { initTelegram } from './tg';
import './styles.css';

initTelegram();
if (window.Telegram?.WebApp.initData) document.documentElement.dataset.tg = '1';
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
