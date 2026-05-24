import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'sonner';
import { DataProvider } from './api.jsx';
import { Layout } from './components/Layout.jsx';
import { AuthGate } from './components/AuthGate.jsx';
import { PAGES } from './pages/registry.jsx';

export default function App() {
  return (
    <>
      <AuthGate>
        <DataProvider>
          <BrowserRouter>
            <Routes>
              <Route element={<Layout />}>
                {PAGES.map(p => (
                  <Route key={p.path} path={p.path} element={p.element} />
                ))}
                <Route path="*" element={<Navigate to="/" replace />} />
              </Route>
            </Routes>
          </BrowserRouter>
        </DataProvider>
      </AuthGate>
      <Toaster
        theme="dark"
        position="bottom-right"
        toastOptions={{
          style: {
            background: 'var(--color-surface)',
            border: '1px solid var(--color-border-strong)',
            color: 'var(--color-text)',
            fontFamily: 'var(--font-mono)',
            fontSize: '12px',
          },
        }}
      />
    </>
  );
}
