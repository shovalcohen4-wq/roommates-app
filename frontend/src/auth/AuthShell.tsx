import type { ReactNode } from 'react';

export default function AuthShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-gradient-to-b from-brand-50 to-slate-50">
      <div className="w-full max-w-sm">
        <div className="text-center mb-6">
          <div className="text-4xl mb-2">🏠</div>
          <h1 className="text-2xl font-bold">דירה משותפת</h1>
          <p className="text-slate-500 text-sm">הוצאות, תורנויות ותקלות — במקום אחד</p>
        </div>
        <div className="card">
          <h2 className="h2 mb-4">{title}</h2>
          {children}
        </div>
      </div>
    </div>
  );
}
