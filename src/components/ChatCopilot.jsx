import React, { useState, useRef, useEffect } from 'react';
import { Bot, X, Send, Sparkles, Database, Loader2 } from 'lucide-react';
import { db } from '../lib/firebase'; 
import { collection, addDoc, updateDoc, doc } from 'firebase/firestore';

export default function ChatCopilot({ isOpen, onClose, userRole, realClients, onSelectClient, externalInput, setExternalInput, globalDatabase }) {
  const [messages, setMessages] = useState([
    { 
      sender: 'ai', 
      text: 'System connected. I can analyze data or autonomously update your CRM. What do you need?' 
    }
  ]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const messagesEndRef = useRef(null);
  const [isListening, setIsListening] = useState(false);

  const [userInput, setUserInput] = useState("");

  // Whenever voice text updates from the dashboard button, sync it with the chat input
  useEffect(() => {
    if (externalInput) {
      setUserInput(externalInput);
      if (setExternalInput) setExternalInput(""); // Clear global state after sync
    }
  }, [externalInput]);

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
      if (action.action === "NAVIGATE") {
  if (onSelectClient) {
    // 1. Find the full client object from your Live Database Snapshot
    const targetClient = databaseSnapshot.find(c => c.id === action.payload.targetId);
    
    if (targetClient) {
      // 2. Trigger the UI to open this client's panel
      onSelectClient(targetClient); 
      return `✅ Successfully opened the workspace for ${action.payload.clientName}.`;
    } else {
      return `❌ Could not find ${action.payload.clientName} in the system.`;
    }
  }
}

      if (action.action === "DRAFT_EMAIL") {
  // Code to open the user's default mail app with the AI's text
  window.open(`mailto:?subject=${action.payload.subject}&body=${action.payload.body}`);
  return "✅ Email draft opened!";
}
      return "⚠️ I understood the command, but I don't have the execution logic for that specific action yet.";
    } catch (error) {
      console.error("Executor Error:", error);
      return `⚠️ Failed to execute action: ${error.message}`;
    }

  };

  // --- SECURE PROXY HANDLER ---
  const handleSend = async (e) => {
    if (e && e.preventDefault) e.preventDefault(); 
    if (!input.trim()) return;

    const userQuery = input.trim();
    setMessages(prev => [...prev, { sender: 'user', text: userQuery }]);
    setInput('');
    setIsTyping(true);

    try {
      const apiKey = import.meta.env.VITE_GEMINI_API_KEY;
      
      if (!apiKey) {
        throw new Error("API Key is missing from environment variables.");
      }

      // 1. Build the database snapshot so the AI knows your actual client pipeline
      const databaseSnapshot = (realClients || []).map(c => ({
        id: c.id,
        Company: c.name,
        Stage: c.status
      }));
      const databaseContext = globalDatabase && globalDatabase.length > 0 
      ? globalDatabase.map(c => `[ID: ${c.id}] ${c.name || c.Company} | Stage: ${c.status || c.Stage} | Industry: ${c.industry || 'N/A'}`).join('\n')
      : "Database is currently empty.";

      // 2. Put back the full CRM system instructions
      const systemInstructions = `
        You are SalesOS Copilot, an elite, highly conversational CRM automation agent.
        
        Here is the LIVE, real-time snapshot of the entire company database:
        === GLOBAL DATABASE ===
        ${databaseContext}
        =======================

        If the user asks a general question (e.g., "Summarize my pipeline", "Who is in negotiation?"), use the GLOBAL DATABASE to answer them accurately. Use clean formatting, bullet points, and bold text for readability.
        
        
        Your job is to assist the user and automatically execute pipeline actions. 
        
        CRITICAL OUTPUT RULES:
        - You MUST output ONLY raw, unformatted JSON. Do NOT wrap it in markdown ticks (like \`\`\`json).
        - If the user asks for ONE action, output a single JSON object.
        - If the user asks for MULTIPLE actions (e.g., "update the stage AND give me a strategy"), you MUST output a JSON ARRAY containing multiple objects.
        
        Valid Object Formats:
        1. CHAT (For summaries, strategies, questions, and conversational replies. Use **bolding** and \\n for readability):
           {"action": "CHAT", "message": "Your highly detailed response here."}
        
        2. CREATE_DEAL (To add a new client):
           {"action": "CREATE_DEAL", "payload": {"name": "Company Name", "status": "Lead", "dealValue": 0}}
        
        3. UPDATE_STAGE (To move a client's pipeline stage):
           {"action": "UPDATE_STAGE", "payload": {"id": "Exact_Client_ID_From_Snapshot", "status": "New Stage Name"}}

        4. DRAFT_EMAIL (To write an email for a client): {"action": "DRAFT_EMAIL", "payload": {"clientName": "Name", "subject": "Subject", "body": "Email text"}}
        // Add this as tool #4 in your systemInstructions list
        5. NAVIGATE (To physically change the screen or open a client's workspace):
           {"action": "NAVIGATE", "payload": {"targetId": "Exact_Client_ID_From_Snapshot", "clientName": "Name of the client"}}
        
        Example of multi-tasking format:
        [
          {"action": "UPDATE_STAGE", "payload": {"id": "123", "status": "Proposal Sent"}},
          {"action": "CHAT", "message": "I have moved the deal. Here is the strategy you requested: ..."}
        ]
        
        User Query: "${userQuery}"
      
      `;

      // 3. Make the working raw fetch request
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent?key=${apiKey}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          contents: [{
            parts: [{ text: systemInstructions }]
          }],
          generationConfig: {
            responseMimeType: "application/json"
          }
        })
      });
      
      

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error?.message || "Failed to fetch from Google API");
      }

      const data = await response.json();
      const responseText = data.candidates[0].content.parts[0].text;

      // 1. Strip out those annoying markdown blocks
      let cleanedText = responseText.replace(/```json/gi, '').replace(/```/g, '').trim();

      // 2. THE AUTO-FIX: If Gemini forgets the array brackets, force it into a valid JSON Array
      cleanedText = cleanedText.replace(/}\s*\{/g, '},{');
      if (cleanedText.includes('},{') && !cleanedText.startsWith('[')) {
        cleanedText = `[${cleanedText}]`;
      }

      let finalMessage = "";
      try {
        const aiResponse = JSON.parse(cleanedText);
        
        // 3. Handle the Array (Multi-tasking)
        if (Array.isArray(aiResponse)) {
          let chatText = "";
          for (const item of aiResponse) {
            if (item.action === "CHAT") {
              chatText = item.message;
            } else {
              // Execute the database update
              await executeAgentAction(item);
            }
          }
          finalMessage = chatText || "✅ Database updated successfully.";
        } 
        // 4. Handle a single object
        else {
          if (aiResponse.action === "CHAT") {
            finalMessage = aiResponse.message;
          } else {
            const actionResult = await executeAgentAction(aiResponse);
            finalMessage = typeof actionResult === 'string' ? actionResult : "✅ Action completed.";
          }
        }
      } catch (parseError) {
        console.error("JSON Parse Error:", parseError, "Raw Text:", cleanedText);
        finalMessage = responseText; 
      }

      setMessages(prev => [...prev, { sender: 'ai', text: finalMessage }]);
    } catch (error) {
      console.error("Raw Fetch Error:", error);
      setMessages(prev => [...prev, { sender: 'ai', text: `⚠️ Error: ${error.message}` }]);
    } finally {
      setIsTyping(false);
    }
  };

  const handleVoiceInput = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert("Your browser does not support voice input. Try Google Chrome.");
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = 'en-US';

    recognition.onstart = () => setIsListening(true);
    
    recognition.onresult = (event) => {
      const transcript = event.results[0][0].transcript;
      setUserInput(transcript); // Puts the spoken words into your chat text box
      // Optional: You could even call handleSend() here to auto-send it!
    };

    recognition.onerror = (event) => {
      console.error("Speech recognition error", event.error);
      setIsListening(false);
    };

    recognition.onend = () => setIsListening(false);

    recognition.start();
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