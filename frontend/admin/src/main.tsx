import React from 'react';
import { createRoot } from 'react-dom/client';
import { configurationError } from '@shared/config';
import '@shared/design/styles/index.css';

const root = createRoot(document.getElementById('root')!);
const error = configurationError();

if (error) {
  root.render(
    <main className="grid min-h-screen place-items-center bg-canvas p-6">
      <section className="max-w-md rounded-3xl border border-line bg-white p-8" role="alert">
        <h1 className="text-xl font-bold text-forest-900">SproutSync Admin setup is incomplete</h1>
        <p className="mt-2 text-sm text-stone-600">{error}</p>
      </section>
    </main>,
  );
} else {
  void import('./App').then(({ AdminApp }) => {
    root.render(
      <React.StrictMode>
        <AdminApp />
      </React.StrictMode>,
    );
  });
}
