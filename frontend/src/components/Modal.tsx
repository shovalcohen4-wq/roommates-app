import type { ReactNode } from 'react';

export default function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="modal fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div className="bg-white w-full sm:max-w-[min(28rem,calc(100vw-128px))] rounded-t-2xl sm:rounded-2xl p-4 max-h-[min(90%,calc(100%-66px))] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3">
          <h2 className="h2">{title}</h2>
          <button onClick={onClose} className="text-slate-400 text-xl" aria-label="סגירה">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}
