import React, { useState, useRef, useEffect } from 'react';
import { Bot, X, Send, Sparkles, Database, Loader2 } from 'lucide-react';
import { GoogleGenerativeAI } from '@google/generative-ai';
// --- 1. ADD FIREBASE IMPORTS FOR THE EXECUTOR ---
import { db } from '../lib/firebase'; 
import { collection, addDoc, updateDoc, doc } from 'firebase/firestore';

export default function ChatCopilot({ isOpen, onClose, activeView, realClients, myClients, myMasterTasks, allMeetings, hrNotifications, pipelineStats, userRole }) {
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

  // --- 2. THE EXECUTOR FUNCTION ---
  const executeAgentAction = async (parsedData) => {
    try {
      if (parsedData.action === 'CREATE_DEAL') {
        // Creates a new deal in the database
        await addDoc(collection(db, 'clients'), parsedData.payload);
        return `✨ Done! I have successfully created the deal for **${parsedData.payload.name}**.`;
      } 
      
      if (parsedData.action === 'UPDATE_STAGE') {
        // Updates an existing deal using its specific database ID
        await updateDoc(doc(db, 'clients', parsedData.payload.id), { status: parsedData.payload.status });
        return `✨ Done! The deal has been moved to **${parsedData.payload.status}**.`;
      }

      return "⚠️ I understood the command, but I don't have the execution logic for that specific action yet.";
    } catch (error) {
      console.error("Executor Error:", error);
      return `⚠️ Failed to execute action: ${error.message}`;
    }
  };

  const handleSend = async (e) => {
    e.preventDefault();
    if (!input.trim()) return;

    const userQuery = input.trim();
    setMessages(prev => [...prev, { sender: 'user', text: userQuery }]);
    setInput('');
    setIsTyping(true);

    try {
      const genAI = new GoogleGenerativeAI(import.meta.env.VITE_GEMINI_API_KEY);
      const model = genAI.getGenerativeModel({ model: "gemini-3.5-flash" }); // Using 1.5-flash for better JSON handling

      // --- 3. DATABASE COMPRESSION WITH ID INJECTION ---
      const databaseSnapshot = realClients.map(c => ({
        id: c.id, // CRITICAL: Gemini needs this to perform updates!
        Company: c.name,
        Stage: c.status,
        Value: `${c.currency || 'USD'} ${c.dealValue || 0}`,
        Owner: c.owner ? c.owner.split('@')[0] : 'Unassigned',
      }));

      // --- 4. THE AGENT SYSTEM PROMPT ---
      const systemPrompt = `
        You are SalesOS Copilot, an autonomous AI agent embedded in an enterprise CRM.
        You have direct, real-time access to the live CRM database. 

        CURRENT USER ROLE: "${userRole}"
        
        LIVE CRM DATABASE:
        ${JSON.stringify(databaseSnapshot)}

        USER PROMPT: "${userQuery}"

        INSTRUCTIONS:
        1. If the user asks a general question or needs analysis, answer normally using text and bullet points.
        2. SECURITY PROTOCOL: Only users with the role of "admin", "founder", or "co-founder" are allowed to CREATE or UPDATE deals. 
        3. If the CURRENT USER ROLE is not authorized and they ask you to perform an action, politely refuse and state that they do not have sufficient clearance. Do not output JSON.
        4. AGENT MODE: If the user IS authorized and commands an action, output ONLY a raw JSON object matching the exact schemas below. Include an aiBrief and painPoints when creating a deal.
        
        JSON SCHEMA FOR CREATING A DEAL:
        {
          "action": "CREATE_DEAL",
          "payload": { 
            "name": "Company Name", 
            "status": "Discovery Phase", 
            "dealValue": 100000,
            "assignedEmployees": [],
            "cheatSheet": {
              "aiBrief": "A 2-sentence strategic analysis of the company's business model and why they need our services.",
              "painPoints": ["Potential operational bottleneck", "Scaling challenge", "Cost inefficiency"]
            }
          }
        }

        JSON SCHEMA FOR UPDATING A DEAL STAGE:
        {
          "action": "UPDATE_STAGE",
          "payload": { "id": "Exact_Database_ID_From_Snapshot", "status": "New Stage Name" }
        }
      `;

      const result = await model.generateContent(systemPrompt);
      const aiResponse = result.response.text();

      // --- 5. THE INTERCEPTOR ---
      let executedMessage = null;
      try {
        // Scan the AI's response to see if it outputted JSON
        const jsonMatch = aiResponse.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const parsedAction = JSON.parse(jsonMatch[0]);
          if (parsedAction.action) {
            // It's a command! Run the executor instead of showing the JSON.
            executedMessage = await executeAgentAction(parsedAction);
          }
        }
      } catch (parseError) {
        // Not valid JSON, which means it's just normal chat text. Proceed as usual.
      }

      // If the executor ran, show the success message. Otherwise, show the normal chat response.
      setMessages(prev => [...prev, { 
        sender: 'ai', 
        text: '⚠️ API Error: ${error.message}',
        text: executedMessage || aiResponse 
      }]);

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
              <div dangerouslySetInnerHTML={{ __html: msg.text.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br/>') }} />
            </div>
          </div>
        ))}
        {isTyping && (
          <div className="flex justify-start">
            <div className="bg-[#1C2232] border border-gray-800 p-3 rounded-xl rounded-tl-sm flex items-center gap-2">
              <Loader2 size={14} className="text-indigo-400 animate-spin" />
              <span className="text-xs text-gray-400 font-medium">Processing command...</span>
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