import React, { useState } from 'react';
import { auth, db } from '../lib/firebase';
import { updateProfile, updatePassword } from 'firebase/auth';
import { doc, updateDoc } from 'firebase/firestore';
import { User, Lock, Camera, Loader2 } from 'lucide-react';

export default function ProfileSettings() {
  const user = auth.currentUser;
  
  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [newPassword, setNewPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState({ type: '', text: '' });
  // Local state to instantly show the image before refresh
  const [avatarPreview, setAvatarPreview] = useState(user?.photoURL || null);

  // --- THE COMPRESSION ENGINE ---
  // Shrinks the image so it safely fits inside your Firestore document
  const compressAndConvertToBase64 = (file) => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = (event) => {
        const img = new Image();
        img.src = event.target.result;
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const MAX_WIDTH = 150; // Perfect size for avatars
          
          // Calculate new dimensions keeping aspect ratio
          const scaleSize = MAX_WIDTH / img.width;
          canvas.width = MAX_WIDTH;
          canvas.height = img.height * scaleSize;
          
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          
          // Output as compressed JPEG text string
          resolve(canvas.toDataURL('image/jpeg', 0.7)); 
        };
      };
    });
  };

  // 1. Handle Profile Picture Upload (No Storage Bucket Needed)
  const handleImageUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    setLoading(true);
    try {
      // Compress the image into a text string
      const base64String = await compressAndConvertToBase64(file);
      
      // Update UI instantly
      setAvatarPreview(base64String);
      
      // 1. Update Firebase Auth Profile
      await updateProfile(user, { photoURL: base64String });
      
      // 2. Save directly into your existing employees document
      await updateDoc(doc(db, 'employees', user.uid), { 
        photoURL: base64String 
      });
      
      setMessage({ type: 'success', text: 'Profile picture updated successfully!' });
    } catch (error) {
      setMessage({ type: 'error', text: `Upload failed: ${error.message}` });
    }
    setLoading(false);
  };

  // 2. Handle Name and Password Updates
  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setLoading(true);
    setMessage({ type: '', text: '' });

    try {
      // Update Name
      if (displayName !== user.displayName) {
        await updateProfile(user, { displayName });
        await updateDoc(doc(db, 'employees', user.uid), { name: displayName });
      }

      // Update Password securely
      if (newPassword) {
        await updatePassword(user, newPassword);
      }

      setMessage({ type: 'success', text: 'Profile updated successfully!' });
      setNewPassword(''); // Clear password field for security
    } catch (error) {
      setMessage({ type: 'error', text: `Error: ${error.message}. (You may need to log out and back in to change passwords).` });
    }
    setLoading(false);
  };

  return (
    <div className="max-w-2xl mx-auto p-6 bg-[#1E293B] rounded-xl shadow-lg text-white mt-8">
      <h2 className="text-2xl font-bold mb-6">Profile Management</h2>

      {message.text && (
        <div className={`p-4 rounded-lg mb-6 ${message.type === 'error' ? 'bg-red-500/20 text-red-400' : 'bg-green-500/20 text-green-400'}`}>
          {message.text}
        </div>
      )}

      {/* Avatar Section */}
      <div className="flex items-center gap-6 mb-8 pb-8 border-b border-slate-700">
        <div className="relative h-24 w-24 rounded-full bg-slate-800 flex items-center justify-center overflow-hidden border-2 border-slate-600">
          {avatarPreview ? (
            <img src={avatarPreview} alt="Profile" className="h-full w-full object-cover" />
          ) : (
            <User size={40} className="text-slate-400" />
          )}
          <label className="absolute inset-0 bg-black/50 flex items-center justify-center opacity-0 hover:opacity-100 cursor-pointer transition-opacity">
            <Camera size={24} />
            <input type="file" accept="image/*" className="hidden" onChange={handleImageUpload} disabled={loading} />
          </label>
        </div>
        <div>
          <h3 className="text-lg font-medium">{user?.displayName || 'Set your name'}</h3>
          <p className="text-slate-400">{user?.email}</p>
          <p className="text-xs text-slate-500 mt-1">Click the avatar to upload a new photo.</p>
        </div>
      </div>

      {/* Details Form */}
      <form onSubmit={handleSaveProfile} className="space-y-6">
        <div>
          <label className="block text-sm font-medium text-slate-400 mb-2">Display Name</label>
          <div className="relative">
            <User className="absolute left-3 top-3 text-slate-500" size={18} />
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g. Devansh Shashikant Devre"
              className="w-full bg-[#0F172A] border border-slate-700 rounded-lg py-2 pl-10 pr-4 text-white focus:outline-none focus:border-[#8B5CF6]"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-400 mb-2">New Password (Optional)</label>
          <div className="relative">
            <Lock className="absolute left-3 top-3 text-slate-500" size={18} />
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Leave blank to keep current password"
              className="w-full bg-[#0F172A] border border-slate-700 rounded-lg py-2 pl-10 pr-4 text-white focus:outline-none focus:border-[#8B5CF6]"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full bg-[#8B5CF6] hover:bg-[#7C3AED] text-white font-medium py-2 px-4 rounded-lg transition-colors flex items-center justify-center gap-2"
        >
          {loading ? <Loader2 size={18} className="animate-spin" /> : 'Save Changes'}
        </button>
      </form>
    </div>
  );
}