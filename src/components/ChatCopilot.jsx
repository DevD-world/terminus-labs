import React, { useState, useRef, useEffect } from 'react';
import { Bot, X, Send, Sparkles, Database, Loader2 } from 'lucide-react';
import { GoogleGenerativeAI } from '@google/generative-ai';

export default function ChatCopilot({ 
  isOpen, 
  onClose, 
  realClients = [], 
  pipelineStats = {} 
}) {
  const [messages, setMessages] = useState([
    { 
      sender: 'ai', 
      text: 'System connected. I have full semantic read-access to your global CRM database, meeting notes, and pipeline metrics. What would you like to know?' 
    }
  ]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const messagesEndRef = useRef(null);

  // Auto-scroll to bottom of chat
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isTyping]);

  if (!isOpen) return null;

  const handleSend = async (e) => {
    e.preventDefault();
    if (!input.trim()) return;

    const userQuery = input.trim();
    setMessages(prev => [...prev, { sender: 'user', text: userQuery }]);
    setInput('');
    setIsTyping(true);

    try {
      const genAI = new GoogleGenerativeAI(import.meta.env.VITE_GEMINI_API_KEY);
      const model = genAI.getGenerativeModel({ model: "gemini-3.5-flash" });

      // --- THE RAG ENGINE: COMPRESSING THE DATABASE ---
      // We map over the real-time clients array and extract the semantic data 
      // the AI needs to answer complex business questions.
      const databaseSnapshot = realClients.map(c => ({
        Company: c.name,
        Stage: c.status,
        Value: `${c.currency || 'USD'} ${c.dealValue || 0}`,
        Owner: c.owner ? c.owner.split('@')[0] : 'Unassigned',
        PainPoints: c.cheatSheet?.painPoints?.join(', ') || 'None',
        RecentNotes: (c.notes || []).slice(-2).map(n => n.text).join(" | "), 
        PendingTasks: (c.tasks || []).filter(t => !t.completed).map(t => t.text).join(', ') || 'None',
        UpcomingMeetings: (c.meetings || []).map(m => m.text).join(', ') || 'None'
      }));

      // --- THE SYSTEM PROMPT ---
      const systemPrompt = `
        You are SalesOS Copilot, an advanced AI embedded in an enterprise CRM.
        You have direct, real-time access to the live CRM database. 
        Act as an expert data analyst and sales manager.

        LIVE CRM DATABASE (JSON FORMAT):
        ${JSON.stringify(databaseSnapshot)}

        GLOBAL PIPELINE STATS:
        ${JSON.stringify(pipelineStats)}

        USER QUESTION:
        "${userQuery}"

        INSTRUCTIONS:
        1. Answer the user's question accurately using ONLY the database provided above.
        2. If they ask about specific counts (e.g., "how many companies in discovery"), count them directly from the JSON.
        3. If they ask about meetings, tasks, notes, or pain points, extract that specific information from the JSON.
        4. Keep your answer concise, highly analytical, and formatted nicely. Use bullet points for lists.
        5. Do not hallucinate data. If the answer isn't in the JSON, politely state that the data does not exist in the current pipeline.
      `;

      const result = await model.generateContent(systemPrompt);
      const aiResponse = result.response.text();

      setMessages(prev => [...prev, { sender: 'ai', text: aiResponse }]);
    } catch (error) {
      console.error(error);
      setMessages(prev => [...prev, { sender: 'ai', text: 'Error connecting to the neural database. Please check your API key.' }]);
    } finally {
      setIsTyping(false);
    }
  };

  return (
    <div className="fixed bottom-24 right-8 z-50 w-96 h-[600px] bg-[#111522] border border-indigo-500/30 shadow-2xl shadow-indigo-900/20 rounded-2xl flex flex-col overflow-hidden animate-in slide-in-from-bottom-10 fade-in duration-300">
      
      {/* HEADER */}
      <div className="px-5 py-4 bg-gradient-to-r from-[#161B2C] to-[#111522] border-b border-gray-800 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-indigo-600/20 flex items-center justify-center text-indigo-400 border border-indigo-500/30">
            <Bot size={18} />
          </div>
          <div>
            <h3 className="font-bold text-white text-sm">AI Copilot</h3>
            <div className="flex items-center gap-1.5 text-[10px] text-emerald-400 font-bold uppercase tracking-wider">
              <Database size={10} /> Live Data Sync Active
            </div>
          </div>
        </div>
        <button onClick={onClose} className="text-gray-500 hover:text-white transition-colors">
          <X size={20} />
        </button>
      </div>

      {/* CHAT AREA */}
      <div className="flex-1 overflow-y-auto p-5 space-y-4 custom-scrollbar bg-[#0B0F19]">
        {messages.map((msg, idx) => (
          <div key={idx} className={`flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[85%] p-3 rounded-xl text-sm leading-relaxed ${
              msg.sender === 'user' 
                ? 'bg-indigo-600 text-white rounded-tr-sm' 
                : 'bg-[#1C2232] text-gray-200 border border-gray-800 rounded-tl-sm'
            }`}>
              {msg.sender === 'ai' && (
                <Sparkles size={12} className="text-indigo-400 mb-1" />
              )}
              {/* Simple render to handle AI bullet points cleanly */}
              <div dangerouslySetInnerHTML={{ __html: msg.text.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br/>') }} />
            </div>
          </div>
        ))}
        {isTyping && (
          <div className="flex justify-start">
            <div className="bg-[#1C2232] border border-gray-800 p-3 rounded-xl rounded-tl-sm flex items-center gap-2">
              <Loader2 size={14} className="text-indigo-400 animate-spin" />
              <span className="text-xs text-gray-400 font-medium">Analyzing database...</span>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* INPUT AREA */}
      <div className="p-4 bg-[#111522] border-t border-gray-800 shrink-0">
        <form onSubmit={handleSend} className="relative">
          <input 
            type="text" 
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about deals, statuses, meetings..." 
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