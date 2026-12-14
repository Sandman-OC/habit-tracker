import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { DataPage } from './components/DataPage.tsx';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* The server answers every unknown path with this page, so /data needs no router. */}
    {location.pathname.replace(/\/+$/, '') === '/data' ? <DataPage /> : <App />}
  </StrictMode>,
);
