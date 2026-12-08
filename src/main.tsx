import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import * as OCL from 'openchemlib/full';
import App from './App';
import './index.css';

(globalThis as unknown as { OCL: typeof OCL }).OCL = OCL;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
