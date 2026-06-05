import React from 'react';
import { ShieldAlert, Clock, Mail, LogOut } from 'lucide-react';

export default function AccessRevoked({ revokeTime, onLogout }) {
  return (
    <div className="min-h-screen bg-[#0F172A] flex items-center justify-center p-6 font-sans">
      <div className="max-w-lg w-full bg-white rounded-2xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-300">
        
        {/* Header */}
        <div className="bg-rose-500 p-8 text-center flex flex-col items-center relative overflow-hidden">
          <div className="absolute top-0 left-0 w-full h-full bg-[url('data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjAiIGhlaWdodD0iMjAiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PGNpcmNsZSBjeD0iMSIgY3k9IjEiIHI9IjEiIGZpbGw9InJnYmEoMjU1LDI1NSwyNTUsMC4xKSIvPjwvc3ZnPg==')] opacity-50"></div>
          <ShieldAlert size={64} className="text-white mb-4 relative z-10" strokeWidth={1.5} />
          <h1 className="text-3xl font-black tracking-widest text-white relative z-10 uppercase">Access Revoked</h1>
        </div>

        {/* Body */}
        <div className="p-8 text-center">
          <p className="text-slate-600 mb-6 text-lg">
            Your connection to the Terminus Labs Sales OS has been terminated by Human Resources.
          </p>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 mb-8 inline-block w-full">
            <div className="flex items-center justify-center gap-2 text-rose-600 font-bold mb-2">
              <Clock size={18} /> Timestamp of Revocation
            </div>
            <p className="text-slate-800 font-mono text-lg">{revokeTime || new Date().toLocaleString()}</p>
          </div>

          <div className="space-y-4">
            <p className="text-sm text-slate-500 flex items-center justify-center gap-2">
              <Mail size={16} /> Contact HR for further details:
            </p>
            <p className="font-bold text-slate-800">hr@terminuslabs.net</p>
          </div>
        </div>

        {/* Footer */}
        <div className="bg-slate-50 p-6 border-t border-slate-200">
          <button 
            onClick={onLogout}
            className="w-full flex items-center justify-center gap-2 bg-slate-900 text-white font-bold py-3.5 rounded-xl shadow-md hover:bg-slate-800 transition-colors"
          >
            <LogOut size={18} /> Return to Login
          </button>
        </div>
      </div>
    </div>
  );
}