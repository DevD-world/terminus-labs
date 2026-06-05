import React, { useState, useEffect } from 'react';
import { auth } from './lib/firebase';
import { onAuthStateChanged, signInWithEmailAndPassword } from 'firebase/auth';
import SalesOS from './Dashboard'; // Make sure this path points to your Dashboard component
import AccessRevoked from './components/AccessRevoked';
export default function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [currentUser, setCurrentUser] = useState(null);
  const [isRevoked, setIsRevoked] = useState(false);
  const [revokeTime, setRevokeTime] = useState(null);
  
  // Login Form State
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  
  useEffect(() => {
    if (!currentUser?.email) return;

    // Listen to the specific employee document in real-time
    const unsubscribe = onSnapshot(doc(db, "employees", currentUser.email), (docSnap) => {
      if (!docSnap.exists()) {
        // 1. If document is missing/deleted, trigger the lockdown screen
        setIsRevoked(true);
        
        // 2. Capture the exact timestamp of the deletion
        if (!revokeTime) {
          setRevokeTime(new Date().toLocaleString('en-US', { 
            weekday: 'long', 
            year: 'numeric', 
            month: 'long', 
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit'
          }));
        }

        // 3. Force sign out in Firebase so their token is actually dead
        signOut(auth).catch(console.error);
      }
    });

    return () => unsubscribe();
  }, [currentUser?.email]);

  const handleClearRevoke = () => {
    setIsRevoked(false);
    setCurrentUser(null);
  };

  // --- RENDERING LOGIC ---
  if (isRevoked) {
    return <AccessRevoked revokeTime={revokeTime} onLogout={handleClearRevoke} />;
  }

  // Listen for login state changes
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const handleLogin = async (e) => {
    e.preventDefault();
    try {
      await signInWithEmailAndPassword(auth, email, password);
      setError('');
    } catch (err) {
      setError('Invalid email or password.');
    }
  };

  if (loading) {
    return <div className="h-screen bg-[#0B0F19] flex items-center justify-center text-white">Loading...</div>;
  }

  // If user is logged in, show the Dashboard
  if (user) {
    return <SalesOS />;
  }

  // If user is NOT logged in, show the Login Screen
  return (
    <div className="h-screen bg-[#0B0F19] flex items-center justify-center p-4 font-sans">
      <div className="max-w-md w-full bg-[#111522] rounded-xl border border-gray-800 p-8 shadow-2xl">
        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold text-white mb-2">Welcome to Sales OS</h1>
          <p className="text-gray-400 text-sm">Sign in with your team credentials</p>
        </div>

        {error && (
          <div className="bg-red-500/10 border border-red-500/50 text-red-400 p-3 rounded-lg text-sm mb-6 text-center">
            {error}
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-5">
          <div>
            <label className="block text-sm font-medium text-gray-400 mb-1">Email Address</label>
            <input 
              type="email" 
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full bg-[#1C2232] border border-gray-700 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-indigo-500"
              placeholder="you@company.com"
              required
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-400 mb-1">Password</label>
            <input 
              type="password" 
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full bg-[#1C2232] border border-gray-700 rounded-lg px-4 py-3 text-white focus:outline-none focus:border-indigo-500"
              placeholder="••••••••"
              required
            />
          </div>
          <button 
            type="submit" 
            className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-medium py-3 rounded-lg transition-colors mt-2"
          >
            Sign In
          </button>
        </form>
      </div>
    </div>
  );
}