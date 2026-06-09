import React, { useState, useEffect } from 'react';
import { 
  ArrowLeft, FileText, Layout, BarChart, MessageSquare, 
  ListTodo, Trash2, Mic, Sparkles, RefreshCw, Calendar, History, Zap,
  Users, Mail, Phone, Plus, BookOpen, Download, Upload,
  Paperclip, File, Image as ImageIcon, Maximize2, X,
  DollarSign, Edit2, Check, Link
} from 'lucide-react';
import { collection, onSnapshot, query, addDoc, doc, updateDoc, arrayUnion, arrayRemove, deleteDoc } from 'firebase/firestore';
import { ref, uploadBytesResumable, getDownloadURL, deleteObject } from 'firebase/storage';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { db, auth, storage } from '../lib/firebase';
import { useStore } from '../store';
import { jsPDF } from "jspdf"; 
import ClientPortal from './ClientPortal';
import { generateQuoteDocx, generatePitchPptx } from '../lib/DocumentGenerator';


export default function ClientWorkspace({ onBack }) {
  

  const selectedClient = useStore((state) => state.selectedClient);
  const setSelectedClient = useStore((state) => state.setSelectedClient);
  const chatMessages = useStore((state) => state.chatMessages);
  const setChatMessages = useStore((state) => state.setChatMessages);
  // ... your other states
  const [showDealRoom, setShowDealRoom] = useState(false);

  // UI STATE: TABS & MODALS
  const [activeTab, setActiveTab] = useState('intelligence'); // 'intelligence', 'execution', 'logs'
  const [activeModal, setActiveModal] = useState(null); // 'task', 'meeting', 'contact', 'prompt'

  // FORM STATES
  const [newNote, setNewNote] = useState('');
  const [newTask, setNewTask] = useState('');
  const [newMeeting, setNewMeeting] = useState('');
  const [newContact, setNewContact] = useState({ name: '', role: '', email: '', phone: '' });
  const [newPromptText, setNewPromptText] = useState('');
  const [customPrompts, setCustomPrompts] = useState([]);

  // FINANCIAL EDITING STATES
  const [isEditingMoney, setIsEditingMoney] = useState(false);
  const [editValue, setEditValue] = useState('');
  const [editCurrency, setEditCurrency] = useState('USD');
  const [isSavingFinancials, setIsSavingFinancials] = useState(false);

  // PROCESS STATES
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [isDrafting, setIsDrafting] = useState(false);
  const [isUploadingFile, setIsUploadingFile] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isProcessingAudio, setIsProcessingAudio] = useState(false);
  const [isNotesExpanded, setIsNotesExpanded] = useState(false);

  const DEAL_STAGES = ['Discovery Phase', 'Proposal Sent', 'Negotiation', 'Closed Won'];
  const progressPercentage = ((DEAL_STAGES.indexOf(selectedClient?.status) + 1) / DEAL_STAGES.length) * 100;

  // SAFE UTILS FOR CRASH PREVENTION
  const getCurrentUser = () => auth.currentUser?.email ? auth.currentUser.email.split('@')[0] : 'Rep';
  const getClientOwner = () => selectedClient?.owner ? selectedClient.owner.split('@')[0] : 'Unassigned';

  useEffect(() => {
    const q = query(collection(db, 'prompts'));
    const unsub = onSnapshot(q, snap => {
      setCustomPrompts(snap.docs.map(d => ({id: d.id, ...d.data()})));
    });
    return () => unsub();
  }, []);

  // Sync financial state when a new client is opened
  useEffect(() => {
    if (selectedClient) {
      setEditValue(selectedClient.dealValue || '');
      setEditCurrency(selectedClient.currency || 'USD');
    }
  }, [selectedClient?.id]);

  if (!selectedClient) return null;

  // --- FINANCIAL FUNCTIONS ---
  const formatMoney = (amount, currencyCode) => {
    if (!amount) return currencyCode === 'INR' ? '₹0' : '$0';
    return new Intl.NumberFormat(currencyCode === 'INR' ? 'en-IN' : 'en-US', { 
      style: 'currency', 
      currency: currencyCode,
      maximumFractionDigits: 0
    }).format(amount);
  };

  const [prepData, setPrepData] = useState(null);
  const [isPrepping, setIsPrepping] = useState(false);


  const handleSaveFinancials = async () => {
    setIsSavingFinancials(true);
    try {
      const numericValue = Number(editValue) || 0;
      const clientRef = doc(db, 'clients', selectedClient.id);
      
      await updateDoc(clientRef, {
        dealValue: numericValue,
        currency: editCurrency,
        activities: arrayUnion({
          action: `${getCurrentUser()} updated deal value to ${formatMoney(numericValue, editCurrency)}`,
          timestamp: new Date().toISOString()
        })
      });

      setSelectedClient({ ...selectedClient, dealValue: numericValue, currency: editCurrency });
      setIsEditingMoney(false);
    } catch (error) {
      console.error("Error updating financials:", error);
    }
    setIsSavingFinancials(false);
  };

  // --- CORE FUNCTIONS ---
  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setIsUploadingFile(true);
    setUploadProgress(0);
    try {
      const storageRef = ref(storage, `clients/${selectedClient.id}/${Date.now()}_${file.name}`);
      const uploadTask = uploadBytesResumable(storageRef, file);
      uploadTask.on('state_changed', 
        (snapshot) => setUploadProgress((snapshot.bytesTransferred / snapshot.totalBytes) * 100), 
        (error) => { console.error(error); setIsUploadingFile(false); }, 
        async () => {
          const downloadURL = await getDownloadURL(uploadTask.snapshot.ref);
          await updateDoc(doc(db, 'clients', selectedClient.id), {
            vaultFiles: arrayUnion({ id: Date.now().toString(), name: file.name, url: downloadURL, type: file.type || 'unknown', path: uploadTask.snapshot.ref.fullPath, uploadedAt: new Date().toISOString() }),
            activities: arrayUnion({ action: `${getCurrentUser()} uploaded document`, timestamp: new Date().toISOString() })
          });
          setIsUploadingFile(false);
          setUploadProgress(0);
        }
      );
    } catch (error) { setIsUploadingFile(false); }
  };

  const handleDeleteVaultFile = async (fileObj) => {
    if(!window.confirm(`Delete ${fileObj.name}?`)) return;
    await deleteObject(ref(storage, fileObj.path));
    await updateDoc(doc(db, 'clients', selectedClient.id), { vaultFiles: arrayRemove(fileObj) });
  };

  const handleStatusChange = async (newStatus) => {
    await updateDoc(doc(db, 'clients', selectedClient.id), { 
      status: newStatus,
      activities: arrayUnion({ action: `${getCurrentUser()} moved stage to "${newStatus}"`, timestamp: new Date().toISOString() })
    });
  };

  

  const handleGeneratePlaybook = () => {
    setIsDrafting(true);
    let playbook = `🎯 INTERNAL TEAM PLAYBOOK: ${selectedClient.name.toUpperCase()} 🎯\n\n`;
    if (selectedClient.cheatSheet) {
      playbook += `🏢 BACKGROUND:\n${selectedClient.cheatSheet.background}\n\n`;
      playbook += `💡 PITCH STRATEGY:\n${selectedClient.cheatSheet.pitchStrategy}\n\n`;
      playbook += `⚠️ PAIN POINTS:\n${(selectedClient.cheatSheet.painPoints || []).map(p => p.replace(/^[\s*\-\d\.]+/g, '').replace(/[\[\]"]/g, '')).join('\n')}\n\n`;
    }
    if (selectedClient.contacts && selectedClient.contacts.length > 0) {
      playbook += `👥 KEY CONTACTS:\n`;
      selectedClient.contacts.forEach(c => {
        playbook += `- ${c.name} (${c.role}) | ${c.email || 'No email'}\n`;
      });
      playbook += `\n`;
    }
    setChatMessages([...chatMessages, { sender: 'user', text: `Compile the internal training playbook for ${selectedClient.name}.` }, { sender: 'ai', text: `Here is the formatted Internal Playbook:\n\n${playbook}` }]);
    setIsDrafting(false);
  };

  const handleRegenerateBrief = async () => {
    setIsRegenerating(true);
    try {
      const genAI = new GoogleGenerativeAI(import.meta.env.VITE_GEMINI_API_KEY);
      const model = genAI.getGenerativeModel({ 
        model: "gemini-1.5-flash-latest",
        generationConfig: { responseMimeType: "application/json" }
      });

      const prompt = `Regenerate sales prep brief for "${selectedClient.name}". Generate ONLY raw JSON object. Keys: "background", "pitchStrategy", "questionsToAsk", "painPoints".`;
      const result = await model.generateContent(prompt);
      const responseData = JSON.parse(result.response.text());

      await updateDoc(doc(db, 'clients', selectedClient.id), {
        cheatSheet: responseData,
        activities: arrayUnion({ action: `${getCurrentUser()} regenerated brief`, timestamp: new Date().toISOString() })
      });
    } catch (error) { 
      console.error("Regen Error:", error); 
    }
    setIsRegenerating(false);
  };

  const handleSummarizeTranscript = async (e) => {
    e.preventDefault();
    if (!newNote.trim()) return;
    setIsSummarizing(true);
    try {
      const genAI = new GoogleGenerativeAI(import.meta.env.VITE_GEMINI_API_KEY);
      const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash-latest" });
      
      const result = await model.generateContent(`Summarize this messy meeting transcript into 3 short, actionable bullet points: ${newNote}`);
      
      await updateDoc(doc(db, 'clients', selectedClient.id), {
        notes: arrayUnion({ text: `AI Summary:\n${result.response.text()}`, date: new Date().toISOString(), author: 'AI Assistant' }),
        activities: arrayUnion({ action: `${getCurrentUser()} generated transcript summary`, timestamp: new Date().toISOString() })
      });
      setNewNote('');
    } catch (error) { 
      console.error(error); 
    }
    setIsSummarizing(false);
  };

  const handleGenerateClientPDF = async () => {
    setIsDrafting(true);
    try {
      const genAI = new GoogleGenerativeAI(import.meta.env.VITE_GEMINI_API_KEY);
      const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash-latest" });
      const notesContext = selectedClient.notes?.map(n => n.text).join(' | ') || 'No specific workflow notes logged yet.';

      const prompt = `You are an Expert AI Implementation Strategist. The deal with "${selectedClient.name}" is Closed. Generate a "Client AI Training & Prompt Playbook".
      CLIENT CONTEXT:
      - Pain Points: ${selectedClient.cheatSheet?.painPoints?.join(', ') || 'N/A'}
      - Meeting Notes & Workflow Details: ${notesContext}
      OUTPUT INSTRUCTIONS:
      Do NOT use Markdown formatting. Output clean, spaced plain text. Include EXACTLY these sections:
      1. WORKFLOW & PROBLEM SOLVED
      2. TOKEN-SAVING & EFFICIENCY GUIDE
      3. MASTER PROMPT TEMPLATES`;

      const result = await model.generateContent(prompt);
      const pdfText = result.response.text();

      const pageHeight = doc.internal.pageSize.height; 

      const margin = 15;

      let y = 35; 



      doc.setFontSize(16);

      doc.setFont("helvetica", "bold");

      doc.text(`AI Workflow Playbook: ${selectedClient.name}`, margin, 20);

      

      doc.setFontSize(11);

      doc.setFont("helvetica", "normal");

      

      const splitText = doc.splitTextToSize(pdfText, 180); 

      for (let i = 0; i < splitText.length; i++) {

        if (y > pageHeight - 20) { doc.addPage(); y = 20; }

        doc.text(splitText[i], margin, y);

        y += 6; 

      }

      

      const safeName = selectedClient.name.replace(/\s+/g, '_');
      const doc = new jsPDF();
      doc.text(pdfText, 15, 35); // Example usage
      doc.save(`${selectedClient.name.replace(/\s+/g, '_')}_AI_Playbook.pdf`);

      setChatMessages([...chatMessages, { sender: 'ai', text: `✅ I have generated the custom AI Training Playbook for ${selectedClient.name}.` }]);
    } catch (error) { 
      console.error("Error generating PDF:", error); 
    }
    setIsDrafting(false);
  };

  const handleAudioUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 19 * 1024 * 1024) return alert("File under 19MB required.");
    setIsProcessingAudio(true);
    try {
      const genAI = new GoogleGenerativeAI(import.meta.env.VITE_GEMINI_API_KEY);
      const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash-latest" });
      let cleanMimeType = (file.type || '').includes('x-m4a') ? 'audio/mp4' : file.type || 'audio/mp3';
      const audioPart = { inlineData: { data: await (new Promise(r => { const rd=new FileReader(); rd.onloadend=()=>r(rd.result.split(',')[1]); rd.readAsDataURL(file); })), mimeType: cleanMimeType } };
      
      const prompt = `Analyze this meeting for "${selectedClient.name}". Provide: PART 1: RAW TRANSCRIPT. PART 2: AI INSIGHTS (BUYING SIGNALS, OBJECTIONS, NEXT STEPS). No markdown asterisks.`;
      const result = await model.generateContent([prompt, audioPart]);
      
      await updateDoc(doc(db, 'clients', selectedClient.id), {
        notes: arrayUnion({ text: `🎙️ AUDIO ANALYSIS:\n\n${result.response.text()}`, date: new Date().toISOString(), author: 'AI Audio Analyst' }),
        activities: arrayUnion({ action: `${getCurrentUser()} analyzed audio`, timestamp: new Date().toISOString() })
      });
      setChatMessages([...chatMessages, { sender: 'ai', text: `✅ Audio processed for ${selectedClient.name}.` }]);
    } catch (error) { alert("API Error. Check console."); }
    setIsProcessingAudio(false); e.target.value = ''; 
  };

  // FORM SUBMITS
  const submitContact = async (e) => {
    e.preventDefault();
    if (!newContact.name.trim()) return;
    await updateDoc(doc(db, 'clients', selectedClient.id), { contacts: arrayUnion({ ...newContact, id: Date.now().toString() }) });
    setNewContact({ name: '', role: '', email: '', phone: '' });
    setActiveModal(null);
  };

  const submitPrompt = async (e) => {
    e.preventDefault();
    if(!newPromptText.trim()) return;
    await addDoc(collection(db, 'prompts'), { text: newPromptText });
    setNewPromptText('');
    setActiveModal(null);
  };

  const handleDraftEmail = async (clientData) => {
    try {
      const genAI = new GoogleGenerativeAI(import.meta.env.VITE_GEMINI_API_KEY);
      const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash-latest" });

      const safeNotes = clientData.notes || 'No specific notes logged yet.';
      const prompt = `You are a professional sales assistant. Draft a short, warm follow-up email for ${clientData.name} based on these notes: ${safeNotes}`;

      const result = await model.generateContent(prompt);
      const emailText = result.response.text();
      
      console.log("Drafted Email:", emailText);
      return emailText;
      
    } catch (error) {
      console.error("Draft Email Error:", error);
    }
  };

  const submitTask = async (e) => {
    e.preventDefault();
    if (!newTask.trim()) return;
    await updateDoc(doc(db, 'clients', selectedClient.id), { tasks: arrayUnion({ id: Date.now().toString(), text: newTask, completed: false }) });
    setNewTask('');
    setActiveModal(null);
  };

  const submitMeeting = async (e) => {
    e.preventDefault();
    if (!newMeeting.trim()) return;
    await updateDoc(doc(db, 'clients', selectedClient.id), { meetings: arrayUnion({ id: Date.now().toString(), text: newMeeting, date: new Date().toISOString() }) });
    setNewMeeting('');
    setActiveModal(null);
  };

  const toggleTask = async (taskObj) => {
    const updated = selectedClient.tasks.map(t => t.id === taskObj.id ? { ...t, completed: !t.completed } : t);
    await updateDoc(doc(db, 'clients', selectedClient.id), { tasks: updated });
  };

  const deleteItem = async (type, item) => {
    await updateDoc(doc(db, 'clients', selectedClient.id), { [type]: arrayRemove(item) });
  };

  const handleAddNote = async (e) => {
    e.preventDefault();
    if (!newNote.trim()) return;
    await updateDoc(doc(db, 'clients', selectedClient.id), {
      notes: arrayUnion({ text: newNote, date: new Date().toISOString(), author: auth.currentUser?.email || 'User' })
    });
    setNewNote('');
  };

  const handleAnalyzeDeal = async (clientData) => {
    try {
      const genAI = new GoogleGenerativeAI(import.meta.env.VITE_GEMINI_API_KEY);
      const model = genAI.getGenerativeModel({ 
        model: "gemini-1.5-flash-latest",
        generationConfig: { responseMimeType: "application/json" }
      });

      const prompt = `Analyze the deal for ${clientData.name}. 
      Return a JSON object with EXACTLY two keys: "painPoints" (an array of strings) and "strategy" (a string).`;

      const result = await model.generateContent(prompt);
      const analysisData = JSON.parse(result.response.text());
      
      // analysisData now contains { painPoints: [...], strategy: "..." }
      console.log("Analysis:", analysisData);
      return analysisData;
      
    } catch (error) {
      console.error("Deal Analysis Error:", error);
    }
  };

  const handleDeleteNote = async (note) => {
    if (window.confirm("Delete this note?")) {
      await updateDoc(doc(db, 'clients', selectedClient.id), { notes: arrayRemove(note) });
    }
  };

  

  const injectPrompt = (promptText) => {
    const finalPrompt = promptText.replace(/\[Client\]/g, selectedClient.name);
    setChatMessages([...chatMessages, { sender: 'user', text: finalPrompt }]);
  };

  // --- RENDER MODALS ---
  const renderModal = () => {
    if (!activeModal) return null;
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-[#0B0F19]/80 backdrop-blur-md transition-all duration-300">
        <div className="w-full max-w-md bg-[#161B2C] border border-gray-700 shadow-2xl rounded-2xl overflow-hidden backdrop-blur-xl">
          <div className="px-6 py-4 border-b border-gray-700/50 flex items-center justify-between bg-white/5">
            <h3 className="font-bold text-white capitalize">Add New {activeModal}</h3>
            <button onClick={() => setActiveModal(null)} className="text-gray-400 hover:text-white"><X size={18} /></button>
          </div>
          <div className="p-6">
            {activeModal === 'contact' && (
              <form onSubmit={submitContact} className="space-y-4">
                <input type="text" value={newContact.name} onChange={e => setNewContact({...newContact, name: e.target.value})} placeholder="Name" className="w-full bg-[#0B0F19] border border-gray-700 rounded-lg px-4 py-2.5 text-sm text-white focus:border-orange-500 focus:outline-none" />
                <input type="text" value={newContact.role} onChange={e => setNewContact({...newContact, role: e.target.value})} placeholder="Role / Title" className="w-full bg-[#0B0F19] border border-gray-700 rounded-lg px-4 py-2.5 text-sm text-white focus:border-orange-500 focus:outline-none" />
                <input type="email" value={newContact.email} onChange={e => setNewContact({...newContact, email: e.target.value})} placeholder="Email Address" className="w-full bg-[#0B0F19] border border-gray-700 rounded-lg px-4 py-2.5 text-sm text-white focus:border-orange-500 focus:outline-none" />
                <button type="submit" disabled={!newContact.name.trim()} className="w-full bg-orange-600 hover:bg-orange-500 text-white py-2.5 rounded-lg font-medium transition-colors">Save Contact</button>
              </form>
            )}
            {activeModal === 'task' && (
              <form onSubmit={submitTask} className="space-y-4">
                <input type="text" value={newTask} onChange={e => setNewTask(e.target.value)} placeholder="Action item description..." className="w-full bg-[#0B0F19] border border-gray-700 rounded-lg px-4 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none" autoFocus />
                <button type="submit" disabled={!newTask.trim()} className="w-full bg-emerald-600 hover:bg-emerald-500 text-white py-2.5 rounded-lg font-medium transition-colors">Add Task</button>
              </form>
            )}
            {activeModal === 'meeting' && (
              <form onSubmit={submitMeeting} className="space-y-4">
                <input type="text" value={newMeeting} onChange={e => setNewMeeting(e.target.value)} placeholder="e.g. Discovery Call - Friday 2PM" className="w-full bg-[#0B0F19] border border-gray-700 rounded-lg px-4 py-2.5 text-sm text-white focus:border-purple-500 focus:outline-none" autoFocus />
                <button type="submit" disabled={!newMeeting.trim()} className="w-full bg-purple-600 hover:bg-purple-500 text-white py-2.5 rounded-lg font-medium transition-colors">Schedule Meeting</button>
              </form>
            )}
            {activeModal === 'prompt' && (
              <form onSubmit={submitPrompt} className="space-y-4">
                <textarea value={newPromptText} onChange={e => setNewPromptText(e.target.value)} placeholder="Type prompt here... use [Client] as placeholder" className="w-full h-32 bg-[#0B0F19] border border-gray-700 rounded-lg px-4 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none resize-none" autoFocus />
                <button type="submit" disabled={!newPromptText.trim()} className="w-full bg-blue-600 hover:bg-blue-500 text-white py-2.5 rounded-lg font-medium transition-colors">Save Prompt</button>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col h-full bg-[#0B0F19]">
      {renderModal()}
      
      {/* COMMAND HEADER */}
      <header className="relative px-8 pt-6 pb-0 flex flex-col gap-4 bg-[#111522] shrink-0 z-10 border-b border-gray-800">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button onClick={onBack} className="p-2 text-gray-400 hover:text-white hover:bg-white/5 rounded-lg transition-colors">
              <ArrowLeft size={18} />
            </button>
            <div className="h-6 w-px bg-gray-800"></div>
            <h2 className="text-3xl font-bold text-white tracking-tight">{selectedClient.name}</h2>
            <span className="px-2.5 py-1 rounded-md bg-indigo-500/10 text-indigo-400 text-xs uppercase font-bold tracking-wider border border-indigo-500/20">
              Owner: {getClientOwner()}
            </span>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-4">
            <div className="flex gap-2">
              
              {/* THE NEW MAGIC LINK BUTTON */}
              {selectedClient.status === 'Proposal Sent' && (
                <button 
                  onClick={() => setShowDealRoom(true)} 
                  className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-bold rounded-md transition-all shadow-lg shadow-blue-900/20 ring-2 ring-blue-500/50"
                >
                  <Link size={14} /> Open Deal Room Link
                </button>
              )}

              <button onClick={handleGeneratePlaybook} disabled={isDrafting} className="flex items-center gap-2 px-3 py-2 bg-[#1C2232] hover:bg-white/10 border border-gray-700 text-gray-300 text-xs font-semibold rounded-md transition-all">
                <BookOpen size={14} /> Team Prep
              </button>
              <button onClick={handleGenerateClientPDF} disabled={isDrafting} className={`flex items-center gap-2 px-4 py-2 text-white text-xs font-semibold rounded-md transition-all shadow-lg ${selectedClient.status === 'Closed Won' ? 'bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 shadow-emerald-900/20 ring-2 ring-emerald-500/50' : 'bg-gradient-to-r from-gray-700 to-gray-600 hover:from-gray-600 hover:to-gray-500'}`}>
                <Download size={14} /> {isDrafting ? 'Generating PDF...' : 'Internal PDF'}
              </button>
              <div className="flex gap-2">
              <button 
                onClick={() => generateQuoteDocx(selectedClient)} 
                className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold rounded-md transition-all"
              >
                Export .docx
              </button>
  
              <button 
                onClick={() => generatePitchPptx(selectedClient)} 
                className="px-3 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-md transition-all"
              >
                Export .pptx
              </button>
            </div>
            </div>
            <div className="h-6 w-px bg-gray-800"></div>
            <div className="flex bg-[#1C2232] border border-gray-800 rounded-lg p-1">
              {DEAL_STAGES.map((stage) => (
                <button key={stage} onClick={() => handleStatusChange(stage)} className={`px-4 py-2 text-xs font-semibold rounded-md transition-all ${selectedClient.status === stage ? 'bg-indigo-600 text-white shadow-md' : 'text-gray-400 hover:text-gray-200 hover:bg-white/5'}`}>
                  {stage}
                </button>
              ))}
            </div>
          </div>
            <div className="h-6 w-px bg-gray-800"></div>
            
          </div>
        </div>

        {/* MODERN TABS */}
        <div className="flex gap-6 mt-4">
          {[
            { id: 'intelligence', label: '🧠 AI Intelligence' },
            { id: 'execution', label: '⚡ Action & Execution' },
            { id: 'logs', label: '📝 Logs & Audio' }
          ].map(tab => (
            <button 
              key={tab.id} 
              onClick={() => setActiveTab(tab.id)}
              className={`pb-4 px-2 text-sm font-semibold transition-all border-b-2 ${activeTab === tab.id ? 'border-indigo-500 text-indigo-400' : 'border-transparent text-gray-500 hover:text-gray-300'}`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        
        <div className="absolute bottom-0 left-0 w-full h-[2px] bg-gray-900">
          <div className="h-full bg-gradient-to-r from-indigo-500 via-purple-500 to-emerald-400 transition-all duration-700 ease-out" style={{ width: `${progressPercentage}%` }} />
        </div>
      </header>

      {/* TAB CONTENT AREA */}
      <div className="flex-1 overflow-y-auto p-8 custom-scrollbar bg-[#0B0F19]">
        
        {/* --- TAB 1: INTELLIGENCE --- */}
        {activeTab === 'intelligence' && (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 max-w-7xl mx-auto">
            
            {/* LEFT COLUMN: FINANCIALS & AI BRIEF */}
            <div className="flex flex-col gap-6">
              
              {/* FINANCIAL CONTROL PANEL */}
              <div className="bg-[#111522] rounded-xl border border-gray-800 p-6 relative overflow-hidden">
                <div className="absolute top-0 left-0 w-1 h-full bg-emerald-500"></div>
                
                <div className="flex items-start justify-between mb-2">
                  <div className="flex items-center gap-2 text-emerald-400 mb-4">
                    <DollarSign size={18} /> <h3 className="font-bold text-white text-lg">Financial Valuation</h3>
                  </div>
                  {!isEditingMoney ? (
                    <button onClick={() => setIsEditingMoney(true)} className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-gray-400 hover:text-white bg-[#1C2232] px-3 py-1.5 rounded-md transition-colors">
                      <Edit2 size={12}/> Edit
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button onClick={() => setIsEditingMoney(false)} className="p-1.5 bg-gray-800 hover:bg-gray-700 text-gray-400 rounded-md transition-colors"><X size={14}/></button>
                      <button onClick={handleSaveFinancials} disabled={isSavingFinancials} className="flex items-center gap-1 p-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-md transition-colors text-xs font-bold px-3">
                        <Check size={14}/> {isSavingFinancials ? 'Saving...' : 'Save'}
                      </button>
                    </div>
                  )}
                </div>

                {!isEditingMoney ? (
                  <div className="flex items-baseline gap-2">
                    <h1 className="text-5xl font-bold text-white tracking-tight">
                      {formatMoney(selectedClient.dealValue, selectedClient.currency || 'USD')}
                    </h1>
                    <span className="text-gray-500 font-medium uppercase tracking-widest text-sm">{selectedClient.currency || 'USD'}</span>
                  </div>
                ) : (
                  <div className="flex gap-3 items-center mt-2">
                    <select 
                      value={editCurrency} 
                      onChange={(e) => setEditCurrency(e.target.value)} 
                      className="bg-[#0B0F19] border border-emerald-500/50 rounded-lg px-4 py-3 text-lg text-white focus:outline-none focus:border-emerald-400 font-bold"
                    >
                      <option value="USD">USD $</option>
                      <option value="INR">INR ₹</option>
                    </select>
                    <input 
                      type="number" 
                      value={editValue} 
                      onChange={(e) => setEditValue(e.target.value)} 
                      className="flex-1 bg-[#0B0F19] border border-emerald-500/50 rounded-lg px-4 py-3 text-2xl text-white focus:outline-none focus:border-emerald-400 font-bold" 
                      placeholder="Enter Deal Value..."
                    />
                  </div>
                )}
              </div>

              {/* AI STRATEGY BRIEF */}
              <div className="bg-[#111522] rounded-xl border border-gray-800 p-6 flex flex-col gap-6">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-indigo-400">
                    <Sparkles size={18} /> <h3 className="font-bold text-white text-lg">AI Strategy Brief</h3>
                  </div>
                  <button onClick={handleRegenerateBrief} disabled={isRegenerating} className="p-2 bg-[#1C2232] hover:bg-white/10 rounded-lg text-gray-400 transition-colors" title="Regenerate">
                    <RefreshCw size={14} className={isRegenerating ? "animate-spin" : ""} />
                  </button>
                </div>
                {!selectedClient.cheatSheet ? (
                  <p className="text-sm text-gray-500 italic">No AI brief generated yet.</p>
                ) : (
                  <div className="space-y-6">
                    <div><p className="text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-2">Company Background</p><p className="text-sm text-gray-300 leading-relaxed">{selectedClient.cheatSheet.background}</p></div>
                    <div><p className="text-[11px] font-bold uppercase tracking-wider text-green-500 mb-2">Pitch Strategy</p><p className="text-sm text-gray-300 leading-relaxed">{selectedClient.cheatSheet.pitchStrategy}</p></div>
                    <div><p className="text-[11px] font-bold uppercase tracking-wider text-yellow-500 mb-2">Pain Points</p>
                      <ul className="list-disc pl-5 text-sm text-gray-300 space-y-2">{(selectedClient.cheatSheet.painPoints || []).map((p, i) => <li key={i}>{p.replace(/^[\s*\-\d\.]+/g, '').replace(/[\[\]"]/g, '')}</li>)}</ul>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* RIGHT COLUMN: VAULT & PROMPTS */}
            <div className="flex flex-col gap-6">
              <div className="bg-[#111522] rounded-xl border border-gray-800 p-6">
                <div className="flex items-center justify-between mb-6">
                  <div className="flex items-center gap-2 text-cyan-400">
                    <Paperclip size={18} /> <h3 className="font-bold text-white text-lg">Document Vault</h3>
                  </div>
                  <label className="cursor-pointer bg-cyan-600/20 text-cyan-400 hover:bg-cyan-600 hover:text-white px-4 py-2 rounded-lg text-xs font-bold transition-all">
                    Upload File <input type="file" onChange={handleFileUpload} className="hidden" />
                  </label>
                </div>
                {isUploadingFile && <div className="w-full bg-gray-800 rounded-full h-1.5 mb-4"><div className="bg-cyan-500 h-1.5 rounded-full" style={{width: `${uploadProgress}%`}}></div></div>}
                <div className="grid grid-cols-1 gap-3">
                  {(!selectedClient.vaultFiles || selectedClient.vaultFiles.length === 0) ? <p className="text-sm text-gray-500 italic">No documents securely stored yet.</p> :
                    selectedClient.vaultFiles.map((file) => (
                      <div key={file.id} className="flex items-center justify-between p-3 bg-[#1C2232] border border-gray-800 rounded-lg group">
                        <a href={file.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 truncate text-gray-300 hover:text-cyan-400 text-sm font-medium">
                          {(file.type || '').includes('image') ? <ImageIcon size={16} className="text-cyan-500 shrink-0" /> : <File size={16} className="text-gray-500 shrink-0" />}
                          <span className="truncate pr-2">{file.name}</span>
                        </a>
                        <button onClick={() => handleDeleteVaultFile(file)} className="text-gray-600 hover:text-red-400 opacity-0 group-hover:opacity-100"><Trash2 size={14}/></button>
                      </div>
                  ))}
                </div>
              </div>

              <div className="bg-[#111522] rounded-xl border border-gray-800 p-6">
                <div className="flex items-center justify-between mb-6">
                  <div className="flex items-center gap-2 text-blue-400">
                    <Zap size={18} /> <h3 className="font-bold text-white text-lg">Prompt Library</h3>
                  </div>
                  <button onClick={() => setActiveModal('prompt')} className="bg-blue-600/20 text-blue-400 hover:bg-blue-600 hover:text-white px-3 py-1.5 rounded-lg text-xs font-bold transition-all"><Plus size={14}/></button>
                </div>
                <div className="space-y-2">
                  <button onClick={() => setChatMessages([...chatMessages, {sender:'user', text:`Write LinkedIn connection request to CEO of ${selectedClient.name}.`}])} className="w-full text-left p-3 text-sm text-gray-300 bg-[#1C2232] border border-gray-800 rounded-lg hover:border-blue-500/50">"Write LinkedIn connection request to CEO of [Client]"</button>
                  {customPrompts.map(p => (
                    <div key={p.id} onClick={() => setChatMessages([...chatMessages, {sender:'user', text:p.text.replace(/\[Client\]/g, selectedClient.name)}])} className="group w-full flex justify-between p-3 text-sm text-gray-300 bg-[#1C2232] border border-gray-800 rounded-lg hover:border-blue-500/50 cursor-pointer">
                      <span className="truncate pr-2">"{p.text}"</span>
                      <button onClick={(e) => {e.stopPropagation(); deleteDoc(doc(db, 'prompts', p.id))}} className="text-gray-600 hover:text-red-400 opacity-0 group-hover:opacity-100"><Trash2 size={14}/></button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* --- TAB 2: EXECUTION --- */}
        {activeTab === 'execution' && (
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 max-w-7xl mx-auto">
            <div className="bg-[#111522] rounded-xl border border-gray-800 p-6 flex flex-col h-[500px]">
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-2 text-orange-400"><Users size={18} /> <h3 className="font-bold text-white">Contacts</h3></div>
                <button onClick={() => setActiveModal('contact')} className="bg-orange-500/20 text-orange-400 hover:bg-orange-500 hover:text-white p-1.5 rounded-md"><Plus size={16}/></button>
              </div>
              <div className="flex-1 overflow-y-auto space-y-3 custom-scrollbar">
                {(!selectedClient.contacts || selectedClient.contacts.length===0) ? <p className="text-gray-500 text-sm">No contacts added.</p> : selectedClient.contacts.map(c => (
                  <div key={c.id} className="bg-[#1C2232] p-4 rounded-xl border border-gray-800 group relative">
                    <p className="font-bold text-white">{c.name}</p>
                    <p className="text-xs text-orange-400 mb-3">{c.role}</p>
                    {c.email && <p className="text-xs text-gray-400 flex items-center gap-2"><Mail size={12}/>{c.email}</p>}
                    {c.phone && <p className="text-xs text-gray-400 flex items-center gap-2 mt-1"><Phone size={12}/>{c.phone}</p>}
                    <button onClick={() => deleteItem('contacts', c)} className="absolute top-3 right-3 text-gray-600 hover:text-red-400 opacity-0 group-hover:opacity-100"><Trash2 size={14}/></button>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-[#111522] rounded-xl border border-gray-800 p-6 flex flex-col h-[500px]">
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-2 text-emerald-400"><ListTodo size={18} /> <h3 className="font-bold text-white">Tasks</h3></div>
                <button onClick={() => setActiveModal('task')} className="bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500 hover:text-white p-1.5 rounded-md"><Plus size={16}/></button>
              </div>
              <div className="flex-1 overflow-y-auto space-y-2 custom-scrollbar">
                {(!selectedClient.tasks || selectedClient.tasks.length===0) ? <p className="text-gray-500 text-sm">No pending tasks.</p> : selectedClient.tasks.map(t => (
                  <div key={t.id} className="flex items-start gap-3 bg-[#1C2232] p-3 rounded-lg border border-gray-800 group">
                    <input type="checkbox" checked={t.completed} onChange={() => toggleTask(t)} className="mt-1 w-4 h-4 accent-emerald-500 cursor-pointer" />
                    <span className={`flex-1 text-sm ${t.completed ? 'text-gray-600 line-through' : 'text-gray-200'}`}>{t.text}</span>
                    <button onClick={() => deleteItem('tasks', t)} className="text-gray-600 hover:text-red-400 opacity-0 group-hover:opacity-100"><Trash2 size={14}/></button>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-[#111522] rounded-xl border border-gray-800 p-6 flex flex-col h-[500px]">
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-2 text-purple-400"><Calendar size={18} /> <h3 className="font-bold text-white">Meetings</h3></div>
                <button onClick={() => setActiveModal('meeting')} className="bg-purple-500/20 text-purple-400 hover:bg-purple-500 hover:text-white p-1.5 rounded-md"><Plus size={16}/></button>
              </div>
              <div className="flex-1 overflow-y-auto space-y-3 custom-scrollbar">
                {(!selectedClient.meetings || selectedClient.meetings.length===0) ? <p className="text-gray-500 text-sm">No meetings scheduled.</p> : selectedClient.meetings.map(m => (
                  <div key={m.id} className="bg-[#1C2232] p-4 rounded-xl border-l-4 border-l-purple-500 border border-gray-800">
                    <p className="font-medium text-gray-200 text-sm">{m.text}</p>
                    <p className="text-xs text-gray-500 mt-2">{new Date(m.date).toLocaleDateString()}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* --- TAB 3: LOGS & AUDIO --- */}
        {activeTab === 'logs' && (
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 max-w-7xl mx-auto h-[600px]">
            <div className="xl:col-span-2 bg-[#111522] rounded-xl border border-gray-800 p-6 flex flex-col">
              <div className="flex items-center justify-between mb-6 shrink-0">
                <div className="flex items-center gap-2 text-white"><MessageSquare size={18} /> <h3 className="font-bold text-lg">Meeting Notes</h3></div>
                <div className="flex gap-3">
                  <label className={`cursor-pointer flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${isProcessingAudio ? 'bg-indigo-600/20 text-indigo-400 border border-indigo-500/50' : 'bg-[#1C2232] hover:bg-gray-800 text-indigo-400 border border-indigo-500/30'}`}>
                    <Upload size={14} className={isProcessingAudio ? "animate-bounce" : ""} />
                    {isProcessingAudio ? 'Analyzing Audio...' : 'Upload Audio'}
                    <input type="file" accept="audio/*" onChange={handleAudioUpload} disabled={isProcessingAudio} className="hidden" />
                  </label>
                  <button onClick={() => setIsNotesExpanded(true)} className="p-2 text-gray-400 hover:text-white hover:bg-white/10 rounded-lg transition-colors" title="Expand Notes">
                    <Maximize2 size={16} />
                  </button>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto space-y-4 custom-scrollbar pr-2 mb-4">
                 {(!selectedClient.notes || selectedClient.notes.length===0) ? <p className="text-gray-500 text-sm text-center mt-10">No notes or transcripts yet.</p> : selectedClient.notes.map((n, i) => (
                    <div key={i} className="bg-[#1C2232] p-5 rounded-xl border border-gray-800 group relative">
                      <p className="text-sm text-gray-300 whitespace-pre-wrap leading-relaxed">{n.text}</p>
                      <div className="mt-4 pt-3 border-t border-gray-800 flex justify-between text-[10px] uppercase font-bold tracking-wider text-gray-500">
                        <span>{new Date(n.date).toLocaleDateString()}</span>
                        <span>{n.author ? n.author.split('@')[0] : 'Unknown'}</span>
                      </div>
                      <button onClick={() => handleDeleteNote(n)} className="absolute top-4 right-4 text-gray-600 hover:text-red-400 opacity-0 group-hover:opacity-100"><Trash2 size={14}/></button>
                    </div>
                 ))}
              </div>
              <div className="pt-4 border-t border-gray-800 shrink-0">
                <textarea value={newNote} onChange={e=>setNewNote(e.target.value)} placeholder="Type manual note..." className="w-full bg-[#1C2232] border border-gray-700 rounded-lg p-3 text-sm text-white focus:outline-none focus:border-indigo-500 resize-none h-20 mb-2"/>
                <div className="flex gap-2">
                  <button onClick={handleAddNote} disabled={!newNote.trim()} className="bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-2 rounded-lg text-sm font-bold transition-colors disabled:opacity-50">Save Note</button>
                  <button onClick={handleSummarizeTranscript} disabled={!newNote.trim() || isSummarizing} className="bg-gray-800 hover:bg-gray-700 text-gray-300 px-6 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-50 flex items-center gap-1 border border-gray-700"><Sparkles size={14}/> Summarize</button>
                </div>
              </div>
            </div>

            <div className="bg-[#111522] rounded-xl border border-gray-800 p-6 flex flex-col">
              <div className="flex items-center gap-2 text-gray-400 mb-6 shrink-0"><History size={18} /> <h3 className="font-bold text-white">Timeline</h3></div>
              <div className="flex-1 overflow-y-auto space-y-3 custom-scrollbar pr-2">
                {(!selectedClient.activities || selectedClient.activities.length===0) ? <p className="text-gray-500 text-sm">No activity.</p> : [...selectedClient.activities].reverse().map((a, i) => (
                  <div key={i} className="flex justify-between items-start text-xs bg-[#1C2232] p-3 rounded-lg border border-gray-800/50">
                    <span className="text-gray-300 pr-4">{a.action}</span>
                    <span className="text-[10px] text-gray-500 shrink-0 mt-0.5">{new Date(a.timestamp).toLocaleDateString()}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

      </div>

      {/* FULL SCREEN GLASSMORPHISM NOTES MODAL */}
      {isNotesExpanded && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-[#0B0F19]/60 backdrop-blur-lg transition-all duration-300">
          <div className="w-full max-w-5xl h-[85vh] bg-[#111522]/80 border border-gray-700 shadow-2xl rounded-2xl flex flex-col overflow-hidden backdrop-blur-xl">
            <div className="px-6 py-4 border-b border-gray-700/50 flex items-center justify-between shrink-0 bg-white/5">
              <div className="flex items-center gap-2 text-white">
                <MessageSquare size={18} /> <h3 className="text-lg font-bold">Meeting Notes (Expanded View)</h3>
              </div>
              <button onClick={() => setIsNotesExpanded(false)} className="p-2 text-gray-400 hover:text-white hover:bg-red-500/20 hover:text-red-400 rounded-lg transition-colors">
                <X size={20} />
              </button>
            </div>
            
            <div className="flex-1 overflow-y-auto p-6 space-y-4 custom-scrollbar">
              {(!selectedClient.notes || selectedClient.notes.length === 0) ? (
                <p className="text-gray-400 italic text-center mt-10">No notes logged yet.</p>
              ) : (
                selectedClient.notes.map((note, idx) => (
                  <div key={idx} className="bg-black/20 p-5 rounded-xl border border-gray-700/50 group relative hover:border-gray-600 transition-colors">
                    <p className="text-base text-gray-200 whitespace-pre-wrap pr-6 leading-relaxed">{note.text}</p>
                    <span className="text-xs text-gray-400 mt-4 flex justify-between uppercase tracking-wider border-t border-gray-700/50 pt-3 font-medium">
                      <span>{new Date(note.date).toLocaleDateString()}</span>
                      <span>{note.author ? note.author.split('@')[0] : 'Unknown'}</span>
                    </span>
                    <button onClick={() => handleDeleteNote(note)} className="absolute top-4 right-4 p-1.5 text-gray-500 hover:text-red-400 hover:bg-red-500/10 rounded-md opacity-0 group-hover:opacity-100 transition-all"><Trash2 size={16} /></button>
                  </div>
                ))
              )}
            </div>
            
            <div className="p-6 border-t border-gray-700/50 shrink-0 bg-black/20 flex gap-4 items-end">
               <textarea value={newNote} onChange={e => setNewNote(e.target.value)} placeholder="Log meeting outcome or paste transcript here..." className="flex-1 bg-black/40 border border-gray-700 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-indigo-500 resize-none h-24 custom-scrollbar" />
               <div className="flex flex-col gap-2 w-48 shrink-0">
                  <button onClick={handleAddNote} disabled={!newNote.trim()} className="bg-indigo-600 hover:bg-indigo-500 text-white w-full py-2.5 rounded-lg text-sm font-bold transition-colors disabled:opacity-50 shadow-lg">Save Note</button>
                  <button onClick={handleSummarizeTranscript} disabled={!newNote.trim() || isSummarizing} className="bg-white/5 hover:bg-white/10 text-white w-full py-2.5 rounded-lg text-sm font-medium transition-colors disabled:opacity-50 flex items-center justify-center gap-2 border border-gray-700">
                    <Sparkles size={14} className={isSummarizing ? "animate-pulse text-indigo-400" : ""} /> Summarize
                  </button>
               </div>
            </div>
          </div>
        </div>
      )}
      {/* ADD THIS RIGHT AT THE BOTTOM OF CLIENTWORKSPACE */}
      {showDealRoom && (
        <ClientPortal client={selectedClient} onClose={() => setShowDealRoom(false)} />
      )}
    </div>
  );
}