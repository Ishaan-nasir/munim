/**
 * Feature: React Entrypoint (`web/src/main.tsx`)
 * Use Cases:
 * - Mounts the Munim React application into `#root`.
 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
