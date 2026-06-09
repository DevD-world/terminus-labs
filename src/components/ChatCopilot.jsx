import React, { useState, useRef, useEffect } from 'react';
import { Bot, X, Send, Sparkles, Database, Loader2 } from 'lucide-react';
import { db } from '../lib/firebase'; 
import { collection, addDoc, updateDoc, doc } from 'firebase/firestore';

export default function ChatCopilot({ isOpen, onClose, userRole }) {
  const [messages, setMessages] = useState([
    { 
      sender: 'ai', 
      text: 'System connected. I can analyze data or autonomously update your CRM. What do you need?' 
    }
  ]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const messagesEndRef = useRef(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isTyping]);

  if (!isOpen) return null;

  // --- EXECUTOR FUNCTION ---
  const executeAgentAction = async (parsedData) => {
    try {
      if (parsedData.action === 'CREATE_DEAL') {
        await addDoc(collection(db, 'clients'), parsedData.payload);
        return `✨ Done! I have successfully created the deal for **${parsedData.payload.name}**.`;
      } 
      if (parsedData.action === 'UPDATE_STAGE') {
        await updateDoc(doc(db, 'clients', parsedData.payload.id), { status: parsedData.payload.status });
        return `✨ Done! The deal has been moved to **${parsedData.payload.status}**.`;
      }
      return "⚠️ I understood the command, but I don't have the execution logic for that specific action yet.";
    } catch (error) {
      console.error("Executor Error:", error);
      return `⚠️ Failed to execute action: ${error.message}`;
    }
  };

  // --- SECURE PROXY HANDLER ---
  const handleSend = async (e) => {
    if (e) e.preventDefault();
    if (!input.trim()) return;

    const userQuery = input.trim();
    setMessages(prev => [...prev, { sender: 'user', text: userQuery }]);
    setInput('');
    setIsTyping(true);

    try {
      // Point this to your actual Firebase Project ID
      const response = await fetch('https://us-central1-YOUR_PROJECT_ID.cloudfunctions.net/aiProxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          messages: [{ role: "user", content: userQuery }] 
        })
      });
      
      const data = await response.json();
      
      // Auto-parse JSON response if the AI returns an action
      let responseText = data.choices[0].message.content;
      try {
        const parsed = JSON.parse(responseText);
        if (parsed.action) {
          responseText = await executeAgentAction(parsed);
        }
      } catch (e) { /* It's just normal text, ignore error */ }

      setMessages(prev => [...prev, { sender: 'ai', text: responseText }]);
    } catch (error) {
      console.error("Connection Error:", error);
      setMessages(prev => [...prev, { sender: 'ai', text: "⚠️ Connection error. Check console." }]);
    } finally {
      setIsTyping(false);
    }
  };

  return (
    <div className="fixed bottom-24 right-8 z-50 w-96 h-[600px] bg-[#111522] border border-indigo-500/30 shadow-2xl rounded-2xl flex flex-col overflow-hidden animate-in slide-in-from-bottom-10 fade-in duration-300">
      <div className="px-5 py-4 bg-gradient-to-r from-[#161B2C] to-[#111522] border-b border-gray-800 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-indigo-600/20 flex items-center justify-center text-indigo-400 border border-indigo-500/30">
            <Bot size={18} />
          </div>
          <div>
            <h3 className="font-bold text-white text-sm">AI Agent</h3>
            <div className="flex items-center gap-1.5 text-[10px] text-emerald-400 font-bold uppercase tracking-wider">
              <Database size={10} /> Live Data Sync Active
            </div>
          </div>
        </div>
        <button onClick={onClose} className="text-gray-500 hover:text-white transition-colors">
          <X size={20} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-4 custom-scrollbar bg-[#0B0F19]">
        {messages.map((msg, idx) => (
          <div key={idx} className={`flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[85%] p-3 rounded-xl text-sm leading-relaxed ${msg.sender === 'user' ? 'bg-indigo-600 text-white rounded-tr-sm' : 'bg-[#1C2232] text-gray-200 border border-gray-800 rounded-tl-sm'}`}>
              {msg.sender === 'ai' && <Sparkles size={12} className="text-indigo-400 mb-1" />}
              <div dangerouslySetInnerHTML={{ __html: msg.text.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br/>') }} />
            </div>
          </div>
        ))}
        {isTyping && (
          <div className="flex justify-start">
            <div className="bg-[#1C2232] border border-gray-800 p-3 rounded-xl rounded-tl-sm flex items-center gap-2">
              <Loader2 size={14} className="text-indigo-400 animate-spin" />
              <span className="text-xs text-gray-400 font-medium">Processing...</span>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      <div className="p-4 bg-[#111522] border-t border-gray-800 shrink-0">
        <form onSubmit={handleSend} className="relative">
          <input 
            type="text" 
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask a question or command an update..." 
            className="w-full bg-[#1C2232] border border-gray-700 rounded-xl pl-4 pr-12 py-3 text-sm text-white focus:outline-none focus:border-indigo-500 transition-colors shadow-inner"
            disabled={isTyping}
          />
          <button 
            type="submit" 
            disabled={!input.trim() || isTyping}
            className="absolute right-2 top-1/2 -translate-y-1/2 p-2 bg-indigo-600 hover:bg-indigo-500 disabled:bg-gray-700 text-white rounded-lg transition-colors"
          >
            <Send size={14} />
          </button>
        </form>
      </div>
    </div>
  );
}