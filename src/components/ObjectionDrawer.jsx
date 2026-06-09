import React, { useState } from 'react';
import { Sparkles, MessageSquare, ShieldAlert, X, Loader2 } from 'lucide-react';
import { GoogleGenerativeAI } from '@google/generative-ai';

export default function ObjectionDrawer({ client, onClose }) {
  const [objection, setObjection] = useState('');
  const [script, setScript] = useState('');
  const [loading, setLoading] = useState(false);

  const handleGenerateScript = async () => {
    setLoading(true);
    const genAI = new GoogleGenerativeAI(import.meta.env.VITE_GEMINI_API_KEY);
    const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash-latest" });

    const prompt = `Client: ${client.name} (Industry: ${client.industry}). 
    They raised this objection: "${objection}".
    Provide a professional, 3-sentence "Battle-Card" rebuttal. 
    Focus on: 1. Acknowledgment, 2. Value-based counter, 3. Call to action. 
    Keep it conversational for a sales call.`;

    const result = await model.generateContent(prompt);
    setScript(result.response.text());
    setLoading(false);
  };

  return (
    <div className="fixed right-0 top-0 h-full w-96 bg-[#111522] border-l border-gray-800 shadow-2xl p-6 z-[60] flex flex-col">
      <div className="flex justify-between items-center mb-6">
        <h3 className="text-white font-bold flex items-center gap-2"><ShieldAlert className="text-amber-500"/> Objection Interceptor</h3>
        <button onClick={onClose}><X size={20} className="text-gray-500"/></button>
      </div>
      
      <textarea 
        className="w-full h-32 bg-[#1C2232] border border-gray-700 rounded-lg p-4 text-sm text-white mb-4"
        placeholder="What is the client objecting to? (e.g., 'Too expensive', 'Our IT won't support it')"
        value={objection}
        onChange={(e) => setObjection(e.target.value)}
      />
      
      <button onClick={handleGenerateScript} className="w-full bg-indigo-600 hover:bg-indigo-500 py-2 rounded-lg font-bold text-sm mb-6">
        {loading ? <Loader2 size={16} className="animate-spin mx-auto"/> : "Generate Rebuttal"}
      </button>

      {script && (
        <div className="bg-[#1C2232] p-4 rounded-lg border border-indigo-500/20 text-sm text-gray-300 leading-relaxed">
          <Sparkles size={16} className="text-indigo-400 mb-2"/>
          {script}
        </div>
      )}
    </div>
  );
}