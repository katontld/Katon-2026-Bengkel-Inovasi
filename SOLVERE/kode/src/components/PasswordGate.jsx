import { useState } from 'react';
import { Lock, Eye, EyeOff } from 'lucide-react';

const PASSWORD = 'Solvere-2026';

export default function PasswordGate({ children, pageName = 'halaman ini' }) {
  const [unlocked, setUnlocked] = useState(false);
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [shaking, setShaking] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (input === PASSWORD) {
      setUnlocked(true);
    } else {
      setError('Password salah. Coba lagi.');
      setInput('');
      setShaking(true);
      setTimeout(() => setShaking(false), 500);
    }
  };

  if (unlocked) return <>{children}</>;

  return (
    <div className="relative min-h-[60vh]">
      {/* Page content — blurred behind modal */}
      <div className="blur-sm pointer-events-none select-none opacity-40" aria-hidden="true">
        {children}
      </div>

      {/* Full-screen overlay */}
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-bg-dark/60 backdrop-blur-sm">
        <div className={`card w-full max-w-sm shadow-2xl ${shaking ? 'animate-shake' : ''}`}>

          {/* Lock icon */}
          <div className="flex justify-center mb-5">
            <div className="w-16 h-16 rounded-full bg-primary/15 border border-primary/25 flex items-center justify-center">
              <Lock size={28} className="text-primary" />
            </div>
          </div>

          <h2 className="text-lg font-bold text-text-light text-center mb-1">
            Halaman Terkunci
          </h2>
          <p className="text-gray-400 text-sm text-center mb-6">
            Masukkan password untuk mengakses{' '}
            <span className="text-text-light font-medium">{pageName}</span>
          </p>

          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="relative">
              <input
                type={showPass ? 'text' : 'password'}
                value={input}
                onChange={(e) => { setInput(e.target.value); setError(''); }}
                placeholder="Password"
                className="input-field w-full pr-10"
                autoFocus
              />
              <button
                type="button"
                onClick={() => setShowPass((p) => !p)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-200 transition-colors"
                tabIndex={-1}
              >
                {showPass ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>

            {error && (
              <p className="text-danger text-xs text-center">{error}</p>
            )}

            <button type="submit" className="btn-primary w-full">
              Buka Kunci
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
