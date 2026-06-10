import React, { useState, useEffect } from 'react';
import { 
  ArrowLeft, FileText, Layout, BarChart, MessageSquare, 
  ListTodo, Trash2, Mic, Sparkles, RefreshCw, Calendar, History, Zap,
  Users, Mail, Phone, Plus, BookOpen, Download, Upload,
  Paperclip, File, Image as ImageIcon, Maximize2, X,
  DollarSign, Edit2, Check, Link, Camera
} from 'lucide-react';
import { collection, onSnapshot, query, addDoc, doc, updateDoc, arrayUnion, arrayRemove, deleteDoc } from 'firebase/firestore';
import { ref, uploadBytesResumable, getDownloadURL, deleteObject } from 'firebase/storage';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { db, auth, storage } from '../lib/firebase';
import { useStore } from '../store';
import { jsPDF } from "jspdf"; 
import ClientPortal from './ClientPortal';
import { generateQuoteDocx, generatePitchPptx } from '../lib/DocumentGenerator';
import { askGemini } from '../lib/geminiApi';
import ReactMarkdown from 'react-markdown';
import { exportToPDF, exportToPPT } from '../lib/exportUtils';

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
  const [isEnriching, setIsEnriching] = useState(false);


  // PROCESS STATES
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [isSummarizing, setIsSummarizing] = useState(false);
  // Add these near your other useState hooks
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisResult, setAnalysisResult] = useState("");
  
  const [isDrafting, setIsDrafting] = useState(false);
  const [emailDraft, setEmailDraft] = useState("");
  
  const [aiError, setAiError] = useState(null);
  const [isUploadingFile, setIsUploadingFile] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isProcessingAudio, setIsProcessingAudio] = useState(false);
  const [isNotesExpanded, setIsNotesExpanded] = useState(false);
  const [meetingNotes, setMeetingNotes] = useState("");
  const [isProcessingMeeting, setIsProcessingMeeting] = useState(false);
  const [meetingResult, setMeetingResult] = useState(null);


  const DEAL_STAGES = ['Discovery Phase', 'Proposal Sent', 'Negotiation', 'Closed Won'];
  const progressPercentage = ((DEAL_STAGES.indexOf(selectedClient?.status) + 1) / DEAL_STAGES.length) * 100;

  // SAFE UTILS FOR CRASH PREVENTION
  const getCurrentUser = () => auth.currentUser?.email ? auth.currentUser.email.split('@')[0] : 'Rep';
  const getClientOwner = () => selectedClient?.owner ? selectedClient.owner.split('@')[0] : 'Unassigned';
  const getClientName = (client = selectedClient) => client?.name || client?.Company || 'Client';
  const getRecentNotes = (client = selectedClient) => (client?.notes || []).slice(-3).map(note => note.text).join(' | ');

  const buildLocalMeetingResult = (notes, client = selectedClient) => {
    const sentences = notes
      .split(/[.\n]/)
      .map(item => item.trim())
      .filter(item => item.length > 12);
    const painPoints = sentences.slice(0, 3).length ? sentences.slice(0, 3) : ['Clarify business pain points in the next meeting'];
    const suggestedStage = client?.status === 'Discovery Phase' ? 'Proposal Sent' : (client?.status || 'Discovery Phase');
    return {
      painPoints,
      suggestedStage,
      emailDraft: `Hi ${getClientName(client)} team,\n\nThank you for the conversation. I captured the key priorities around ${painPoints.join(', ')} and will use those to shape the next step.\n\nI recommend we schedule a short follow-up to confirm scope, timeline, and ownership.\n\nBest,\n${getCurrentUser()}`
    };
  };

  const buildLocalEmailDraft = (client = selectedClient) => `Hi ${getClientName(client)} team,

I wanted to follow up on our current ${client?.status || 'Discovery Phase'} conversation and keep momentum on the next step.

Based on the notes we have so far${getRecentNotes(client) ? `, especially ${getRecentNotes(client).slice(0, 180)}` : ''}, the best next move is to align on priorities, confirm the decision path, and agree on timing.

Would you be open to a short follow-up this week?

Best,
${getCurrentUser()}`;

  const buildLocalDealAnalysis = (client = selectedClient) => `**Deal Strategy: ${getClientName(client)}**

- **Stage:** ${client?.status || client?.Stage || 'Unknown'} with value ${formatMoney(client?.dealValue, client?.currency || 'USD')}.
- **Immediate move:** Confirm the next buyer meeting and document one measurable success criterion.
- **Risk:** ${getRecentNotes(client) ? getRecentNotes(client).slice(0, 180) : 'No recent notes are logged, so discovery context may be thin.'}
- **Next task:** Create a follow-up task with an owner, due date, and exact ask.`;

  const buildLocalPlaybook = (client = selectedClient) => `1. WORKFLOW & PROBLEM SOLVED
${getClientName(client)} needs a focused implementation path around the priorities captured in the CRM. The solution should reduce manual coordination, improve response speed, and make next actions visible to the team.

2. TOKEN-SAVING & EFFICIENCY GUIDE
Use short structured prompts with the client name, stage, recent notes, desired output, and decision deadline. Reuse the same context block instead of rewriting long background notes.

3. MASTER PROMPT TEMPLATES
Analyze ${getClientName(client)} and give me the top 3 next actions.
Draft a follow-up email for ${getClientName(client)} based on the latest notes.
Summarize risks, owner, and next meeting agenda for ${getClientName(client)}.`;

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
  const [isDraftingDealRoom, setIsDraftingDealRoom] = useState(false);

  const handleOpenDealRoom = async () => {
    // If we already successfully generated proposal data for this client session, open it instantly
    if (selectedClient.proposalData) {
      setShowDealRoom(true);
      return;
    }

    setIsDraftingDealRoom(true);

    try {
      // 1. Compile the logs and notes
      const allPainPoints = selectedClient.notes 
        ? selectedClient.notes.map(n => n.text).join(' ') 
        : "General operational inefficiencies.";

      // 2. Optimized prompt structure (Prevents the AI from repeating template instructions)
      const prompt = `
        You are an elite Sales Engineer at Terminus Labs.
        Write a highly customized, brilliant 3-4 sentence Executive Summary and a list of strategic objectives for our new corporate partnership with ${selectedClient.name || selectedClient.Company}.
        
        CRITICAL CLIENT CONTEXT & PAIN POINTS:
        ${allPainPoints}
        
        You must output a valid JSON object matching this structure exactly. Do not use generic filler or template text. Write actual customized paragraphs.
        {
          "executiveSummary": "Write the actual customized partnership summary paragraph here based on their specific operational bottlenecks.",
          "objectives": ["Target: Resolve specific problem 1", "Target: Resolve specific problem 2", "Target: Resolve specific problem 3"]
        }
      `;

      const apiKey = import.meta.env.VITE_GEMINI_API_KEY; 
      
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent?key=${apiKey}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json" }
        })
      });

      const data = await response.json();
      
      if (!response.ok || !data.candidates) {
        console.error("Gemini Failure Payload:", data);
        throw new Error(data.error?.message || "Invalid response structure from Google API API.");
      }

      let rawText = data.candidates[0].content.parts[0].text;
      rawText = rawText.replace(/```json/gi, '').replace(/```/g, '').trim();
      
      const aiProposal = JSON.parse(rawText);

      // 3. CRITICAL CHECK: Ensure your file has 'doc', 'updateDoc', and 'db' imported at the top!
      const clientRef = doc(db, "clients", selectedClient.id); 
      await updateDoc(clientRef, { 
        proposalData: aiProposal 
      });

      // 4. Force mutate the local reference object safely before handing it to the portal
      selectedClient.proposalData = aiProposal;
      
      // 5. Open the Deal Room
      setShowDealRoom(true);

    } catch (error) {
      console.error("AI Proposal Error Details:", error);
      
      // EXCELLENT GRACEFUL DEGRADATION: If the API fails, generate the data locally!
      const fallbackObjectives = selectedClient.notes && selectedClient.notes.length > 0
        ? selectedClient.notes
            .map(n => n.text)
            .join(' ')
            .split(/[•⚠️\n]/) // Split logs into individual points
            .map(p => p.replace(/📄 TRANSCRIPT PROCESSED|📸 SCANNED NOTES PROCESSED|- AI EMAIL DRAFT:.*?EXTRACTED PAIN POINTS:/gs, '').trim())
            .filter(p => p.length > 15) // Keep only substantial notes
            .slice(0, 3) // Take the top 3
            .map(p => `Target: Resolve ${p.toLowerCase()}`)
        : [
            "Target: Optimize existing enterprise resource architectures.",
            "Target: Mitigate critical systemic infrastructure bottlenecks."
          ];

      const fallbackProposal = {
        executiveSummary: `Strategic technology implementation designed exclusively for ${selectedClient.name || selectedClient.Company} to address identified operational bottlenecks, eliminate technical overhead, and accelerate core product deployment timelines.`,
        objectives: fallbackObjectives
      };

      // Inject the locally constructed proposal so the Deal Room stays fully dynamic!
      selectedClient.proposalData = fallbackProposal;
      setShowDealRoom(true); 
    } finally {
      setIsDraftingDealRoom(false);
    }
  };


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

  const handleSummarizeTranscript = async () => {
    if (!selectedClient || !newNote.trim()) return;

    setIsSummarizing(true); // Turns on your button's loading state

    try {
      const prompt = `
        You are an elite Sales AI Assistant. 
        Read these raw meeting notes for the client: ${selectedClient.name || selectedClient.Company}.
        Current Pipeline Stage: ${selectedClient.status || selectedClient.Stage}.
        
        Analyze the notes and return ONLY a raw, valid JSON object. Do not use markdown ticks.
        Format strictly as:
        {
          "painPoints": ["Extract specific point 1", "Extract specific point 2"],
          "suggestedStage": "Proposal Sent",
          "emailDraft": "The complete text of a highly professional, polite follow-up email."
        }
        
        Meeting Notes:
        "${newNote}"
      `;

      // 1. Fetch JSON from your new bulletproof API helper
      const resultText = await askGemini(prompt, true); 
      const cleanedText = resultText.replace(/```json/gi, '').replace(/```/g, '').trim();
      const processedData = JSON.parse(cleanedText);

      // 2. Format the AI's output to look exactly like your screenshot
      const aiNoteText = `⚡ AUTOMATION TRIGGERED - AI EMAIL DRAFT:\n\n${processedData.emailDraft}\n\n⚠️ EXTRACTED PAIN POINTS:\n• ${processedData.painPoints.join('\n• ')}`;

      // 3. Create the objects for your specific database structure
      const newNoteObj = {
        text: aiNoteText,
        date: new Date().toISOString(),
        author: "SYSTEM AUTOMATION"
      };

      const newActivityObj = {
        action: `AI AUTOMATION moved stage to "${processedData.suggestedStage}"`,
        timestamp: new Date().toISOString()
      };

      // 4. Update Firestore instantly
      const clientRef = doc(db, "clients", selectedClient.id); 
      await updateDoc(clientRef, {
        status: processedData.suggestedStage,
        notes: arrayUnion(newNoteObj),
        activities: arrayUnion(newActivityObj)
      });

      // 5. Clear the text box after success
      setNewNote("");

    } catch (error) {
      console.error("Summarize Error:", error);
      alert("Failed to process notes. Please try again.");
    } finally {
      setIsSummarizing(false);
    }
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

  const handleSummarizeTranscriptReliable = async () => {
    if (!selectedClient || !newNote.trim()) return;

    setIsSummarizing(true);
    try {
      const prompt = `
        You are an elite Sales AI Assistant.
        Read these raw meeting notes for the client: ${getClientName(selectedClient)}.
        Current Pipeline Stage: ${selectedClient.status || selectedClient.Stage}.
        Return ONLY raw JSON with keys: painPoints, suggestedStage, emailDraft.
        Meeting Notes: "${newNote}"
      `;

      let processedData;
      try {
        const resultText = await askGemini(prompt, true);
        processedData = JSON.parse(resultText.replace(/```json/gi, '').replace(/```/g, '').trim());
      } catch (aiError) {
        console.warn("Transcript AI unavailable, using local summary:", aiError);
        processedData = buildLocalMeetingResult(newNote, selectedClient);
      }

      await updateDoc(doc(db, "clients", selectedClient.id), {
        status: processedData.suggestedStage,
        notes: arrayUnion({
          text: `AUTOMATION TRIGGERED - AI EMAIL DRAFT:\n\n${processedData.emailDraft}\n\nEXTRACTED PAIN POINTS:\n- ${processedData.painPoints.join('\n- ')}`,
          date: new Date().toISOString(),
          author: "AI AUTOMATION"
        }),
        activities: arrayUnion({
          action: `AI automation moved stage to "${processedData.suggestedStage}"`,
          timestamp: new Date().toISOString()
        })
      });

      setNewNote("");
    } catch (error) {
      console.error("Reliable summarize error:", error);
      alert("Failed to save the processed notes. Please check Firebase permissions.");
    } finally {
      setIsSummarizing(false);
    }
  };

  const handleGenerateClientPDFReliable = async () => {
    setIsDrafting(true);
    try {
      const notesContext = selectedClient.notes?.map(n => n.text).join(' | ') || 'No specific workflow notes logged yet.';
      const prompt = `Generate a Client AI Training & Prompt Playbook for ${getClientName(selectedClient)}.
      Include exactly:
      1. WORKFLOW & PROBLEM SOLVED
      2. TOKEN-SAVING & EFFICIENCY GUIDE
      3. MASTER PROMPT TEMPLATES
      Context: ${notesContext}`;

      let pdfText;
      try {
        pdfText = await askGemini(prompt);
      } catch (aiError) {
        console.warn("Playbook AI unavailable, using local playbook:", aiError);
        pdfText = buildLocalPlaybook(selectedClient);
      }

      const pdfDoc = new jsPDF();
      const pageHeight = pdfDoc.internal.pageSize.height;
      const margin = 15;
      let y = 35;

      pdfDoc.setFontSize(16);
      pdfDoc.setFont("helvetica", "bold");
      pdfDoc.text(`AI Workflow Playbook: ${getClientName(selectedClient)}`, margin, 20);
      pdfDoc.setFontSize(11);
      pdfDoc.setFont("helvetica", "normal");

      pdfDoc.splitTextToSize(pdfText, 180).forEach((line) => {
        if (y > pageHeight - 20) {
          pdfDoc.addPage();
          y = 20;
        }
        pdfDoc.text(line, margin, y);
        y += 6;
      });

      pdfDoc.save(`${getClientName(selectedClient).replace(/\s+/g, '_')}_AI_Playbook.pdf`);
      setChatMessages([...chatMessages, { sender: 'ai', text: `Generated the custom AI Training Playbook for ${getClientName(selectedClient)}.` }]);
    } catch (error) {
      console.error("Reliable PDF error:", error);
      setAiError("Failed to generate the PDF playbook.");
    } finally {
      setIsDrafting(false);
    }
  };

  const handleAudioUpload = async (event) => {
    const file = event.target.files[0];
    if (!file || !selectedClient) return;

    setIsProcessingAudio(true);

    try {
      // 1. Convert the audio file to Base64 so the AI can "hear" it
      const base64Audio = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result.split(',')[1]);
        reader.readAsDataURL(file);
      });
      const apiKey = import.meta.env.VITE_GEMINI_API_KEY;

      // 2. Ask Gemini to listen to the audio and return strict JSON
      const prompt = `
        You are an elite Sales AI. Listen to this meeting audio for the client: ${selectedClient.name || selectedClient.Company}.
        
        Analyze the conversation and return ONLY a raw, valid JSON object. Do not use markdown ticks.
        Format strictly as:
        {
          "painPoints": ["Extract specific point 1", "Extract specific point 2"],
          "suggestedStage": "Proposal Sent",
          "emailDraft": "The complete text of a highly professional follow-up email."
        }
      `;

      // NOTE: Replace YOUR_API_KEY with your actual variable (e.g., import.meta.env.VITE_GEMINI_API_KEY)
     const response = await fetch(`https://generativelanguage.googleapis.com/v1/models/gemini-1.5-flash:generateContent?key=${apiKey}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{
            parts: [
              { text: prompt },
              { inlineData: { mimeType: file.type, data: base64Audio } }
            ]
          }],
          generationConfig: { responseMimeType: "application/json" } // Forces strict JSON output
        })
      });

      const data = await response.json();
      
      if (!data.candidates) throw new Error("Google API blocked the response.");
      
      const jsonText = data.candidates[0].content.parts[0].text;
      const processedData = JSON.parse(jsonText);

      // 3. Format the AI's output specifically for your Audio Log UI
      const aiNoteText = `🎙️ AUDIO PROCESSED - AI EMAIL DRAFT:\n\n${processedData.emailDraft}\n\n⚠️ EXTRACTED PAIN POINTS:\n• ${processedData.painPoints.join('\n• ')}`;

      const newNoteObj = {
        text: aiNoteText,
        date: new Date().toISOString(),
        author: "AUDIO AUTOMATION"
      };

      const newActivityObj = {
        action: `AI AUTOMATION moved stage to "${processedData.suggestedStage}"`,
        timestamp: new Date().toISOString()
      };

      // 4. Update Firestore instantly
      const clientRef = doc(db, "clients", selectedClient.id); 
      await updateDoc(clientRef, {
        status: processedData.suggestedStage,
        notes: arrayUnion(newNoteObj),
        activities: arrayUnion(newActivityObj)
      });

    } catch (error) {
      console.error("Audio Processing Error:", error);
      alert("Failed to analyze audio. Ensure the file is under 20MB and your API key is correct.");
    } finally {
      setIsProcessingAudio(false);
      // 5. Reset the HTML input so you can upload the exact same file again if needed
      event.target.value = null; 
    }
  };

  const handleScanNotes = async (event) => {
    const file = event.target.files[0];
    if (!file || !selectedClient) return;

    // Re-using your existing loading state to trigger the button animations
    setIsProcessingAudio(true); 

    try {
      // 1. Convert the Image/PDF into Base64 so the AI can "see" it
      const base64File = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result.split(',')[1]);
        reader.readAsDataURL(file);
      });

      // 2. The OCR/ICR Prompt
      const prompt = `
        You are an elite Sales AI with advanced OCR (Optical Character Recognition) and ICR (Intelligent Character Recognition) capabilities.
        Look at this uploaded file for the client: ${selectedClient.name}.
        It may be a transcript document, a whiteboard photo, or handwritten notes. 
        
        Read the text (deciphering handwriting if necessary), analyze the contents, and return ONLY a raw, valid JSON object (no markdown ticks).
        Format strictly as:
        {
          "painPoints": ["Extract specific point 1", "Extract specific point 2"],
          "suggestedStage": "Discovery Phase",
          "emailDraft": "A highly professional follow-up email based on the scanned notes."
        }
      `;

      const apiKey = import.meta.env.VITE_GEMINI_API_KEY; // Make sure this matches your variable name
      
      const response = await fetch(`https://generativelanguage.googleapis.com/v1/models/gemini-1.5-flash:generateContent?key=${apiKey}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{
            parts: [
              { text: prompt },
              { inlineData: { mimeType: file.type, data: base64File } }
            ]
          }],
          generationConfig: { responseMimeType: "application/json" } 
        })
      });

      const data = await response.json();
      if (!data.candidates) throw new Error("Google API blocked the response.");
      
      const processedData = JSON.parse(data.candidates[0].content.parts[0].text);

      // 3. Format the result for your beautiful UI
      const icon = file.type.includes('image') ? '📸 SCANNED NOTES' : '📄 TRANSCRIPT';
      const aiNoteText = `${icon} PROCESSED - AI EMAIL DRAFT:\n\n${processedData.emailDraft}\n\n⚠️ EXTRACTED PAIN POINTS:\n• ${processedData.painPoints.join('\n• ')}`;

      const newNoteObj = {
        text: aiNoteText,
        date: new Date().toISOString(),
        author: "AI VISION AUTOMATION"
      };

      const newActivityObj = {
        action: `AI AUTOMATION scanned document & moved stage to "${processedData.suggestedStage}"`,
        timestamp: new Date().toISOString()
      };

      // 4. Update Firestore instantly
      const clientRef = doc(db, "clients", selectedClient.id); 
      await updateDoc(clientRef, {
        status: processedData.suggestedStage,
        notes: arrayUnion(newNoteObj),
        activities: arrayUnion(newActivityObj)
      });

    } catch (error) {
      console.error("Scanning Error:", error);
      alert("Failed to scan document. Ensure the file is valid and your API key is correct.");
    } finally {
      setIsProcessingAudio(false);
      event.target.value = null; // Reset the input
    }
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

  const handleDraftEmail = async (client) => {
    if (!client) return;

    setIsDrafting(true);
    setAiError(null);
    setEmailDraft(""); // Clear any previous draft from the screen

    try {
      const prompt = `
        You are SalesOS Copilot. Draft a highly professional, diplomatic, and engaging follow-up email for the client: ${client.name || client.Company}.
        Their current pipeline stage is: ${client.status || client.Stage}.
        Known pain points: ${client.cheatSheet?.painPoints?.join(', ') || 'Not recorded'}.
        Recent notes: ${(client.notes || []).slice(-3).map(note => note.text).join(' | ') || 'No recent notes'}.
        
        The tone should be confident but helpful. Do not mention explicit payments directly; focus on value and next steps. Do not include placeholder brackets like [Your Name] unless absolutely necessary. Leave a clean sign-off block.
      `;

      const result = await askGemini(prompt);
      setEmailDraft(result); // Pushes the drafted email to your UI text box
      
    } catch (error) {
      console.error("Email Draft Error:", error);
      setAiError("Failed to draft the email. Please try again.");
    } finally {
      setIsDrafting(false); // Turns off your loading spinner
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
    const updated = (selectedClient.tasks || []).map(t => t.id === taskObj.id ? { ...t, completed: !t.completed } : t);
    await updateDoc(doc(db, 'clients', selectedClient.id), { tasks: updated });
  };

  const deleteItem = async (type, item) => {
    await updateDoc(doc(db, 'clients', selectedClient.id), { [type]: arrayRemove(item) });
  };

  const handleAddNote = async (e) => {
    e?.preventDefault?.();
    if (!newNote.trim()) return;
    await updateDoc(doc(db, 'clients', selectedClient.id), {
      notes: arrayUnion({ text: newNote, date: new Date().toISOString(), author: auth.currentUser?.email || 'User' })
    });
    setNewNote('');
  };

  const handleAnalyzeDeal = async (client) => {
    if (!client) return;
    
    setIsAnalyzing(true);
    setAiError(null);
    setAnalysisResult(""); // Clear any previous analysis from the screen

    try {
      const prompt = `
        You are an elite SalesOS CRM Strategist. 
        Analyze this deal:
        Company: ${client.name || client.Company}
        Current Stage: ${client.status || client.Stage}
        Deal Value: ${client.dealValue || 0} ${client.currency || 'USD'}
        Known pain points: ${client.cheatSheet?.painPoints?.join(', ') || 'Not recorded'}
        Open tasks: ${(client.tasks || []).filter(task => !task.completed).map(task => task.text).join(' | ') || 'No open tasks'}
        Recent notes: ${(client.notes || []).slice(-3).map(note => note.text).join(' | ') || 'No recent notes'}
        
        Provide a concise, 3-point strategic action plan to move this deal to the next stage. Use clear bullet points and bold text for readability.
      `;

      const result = await askGemini(prompt);
      setAnalysisResult(result); // Pushes the AI text to your UI
      
    } catch (error) {
      console.error("Analysis Error:", error);
      setAiError("Failed to analyze the deal. Please try again.");
    } finally {
      setIsAnalyzing(false); // Turns off your loading spinner
    }
  };

  const handleEnrichData = async (client) => {
    if (!client || !client.name) return;
    
    setIsEnriching(true);
    setAiError(null);

    try {
      // 1. The strict JSON prompt
      const prompt = `
        You are an elite corporate data enrichment API. 
        Target Company: ${client.name || client.Company}
        
        Return ONLY a raw, valid JSON object with real-world data about this company. Do not use markdown ticks.
        Format strictly as:
        {
          "industry": "Specific sector",
          "headquarters": "City, Country",
          "employeeCount": "e.g., 1k-5k, 10k+",
          "description": "A punchy, 2-sentence summary of what they do and their market position."
        }
      `;

      // 2. We pass 'true' as the second argument so our geminiApi knows we want JSON!
      const resultText = await askGemini(prompt, true); 
      
      // 3. Clean and parse the data
      const cleanedText = resultText.replace(/```json/gi, '').replace(/```/g, '').trim();
      const enrichedData = JSON.parse(cleanedText);

      // 4. UPDATE YOUR DATABASE
      // 4. UPDATE YOUR DATABASE (Firestore)
      // Make sure "clients" matches your actual Firebase collection name (it might be "deals" or "companies")
      const clientRef = doc(db, "clients", client.id); 
      
      await updateDoc(clientRef, {
        industry: enrichedData.industry,
        headquarters: enrichedData.headquarters,
        employeeCount: enrichedData.employeeCount,
        description: enrichedData.description
      });

      // 5. UPDATE LOCAL UI (If you are passing a state updater function as a prop or from Zustand)
      // If you have a Zustand store or local state setter, call it here to update the UI instantly.
      // Example: updateClientState(client.id, enrichedData);

      console.log("Successfully saved enriched data to Firebase!");
      
      // For now, let's just log it and show a success alert to prove it works
      console.log("Enriched Data:", enrichedData);
      alert(`Successfully enriched ${client.name}!\nIndustry: ${enrichedData.industry}\nHQ: ${enrichedData.headquarters}`);

    } catch (error) {
      console.error("Enrichment Error:", error);
      setAiError("Failed to enrich company data. They might be too obscure.");
    } finally {
      setIsEnriching(false);
    }
  };

  const handleProcessMeeting = async (client) => {
    if (!client || !meetingNotes.trim()) return;
    
    setIsProcessingMeeting(true);
    setAiError(null);
    setMeetingResult(null); // Clear previous results

    try {
      const prompt = `
        You are an elite Sales AI Assistant. 
        Read these raw, messy meeting notes for the client: ${client.name || client.Company}.
        Current Pipeline Stage: ${client.status || client.Stage}.
        
        Analyze the notes and return ONLY a raw, valid JSON object (do not use markdown ticks).
        Format strictly as:
        {
          "painPoints": ["Extract specific point 1", "Extract specific point 2"],
          "suggestedStage": "Proposal Sent", // Determine the new pipeline stage based on how the meeting went (e.g., Discovery Phase, Negotiation, Closed Won)
          "emailDraft": "The complete text of a highly professional, polite follow-up email addressing their specific pain points."
        }
        
        Meeting Notes:
        "${meetingNotes}"
      `;

      // Pass 'true' so our fetch utility knows to request JSON
      const resultText = await askGemini(prompt, true); 
      
      const cleanedText = resultText.replace(/```json/gi, '').replace(/```/g, '').trim();
      const processedData = JSON.parse(cleanedText);

      // 1. AUTOMATIC DATABASE UPDATE (Firestore)
      const clientRef = doc(db, "clients", client.id); 
      await updateDoc(clientRef, {
        status: processedData.suggestedStage,
        painPoints: processedData.painPoints // Saves the array of pain points to their profile
      });

      // 2. SHOW RESULTS IN UI
      setMeetingResult(processedData);
      setMeetingNotes(""); // Clear the input box so it's clean for next time

    } catch (error) {
      console.error("Meeting Processing Error:", error);
      setAiError("Failed to process meeting notes. Please try again.");
    } finally {
      setIsProcessingMeeting(false);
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
              {/* THE AI-POWERED MAGIC LINK BUTTON */}
{selectedClient.status === 'Proposal Sent' && (
  <button 
    onClick={handleOpenDealRoom} 
    disabled={isDraftingDealRoom}
    className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-bold rounded-md transition-all shadow-lg shadow-blue-900/20 ring-2 ring-blue-500/50 disabled:opacity-70"
  >
    {isDraftingDealRoom ? (
      <span className="flex items-center gap-2 animate-pulse">
        <div className="w-3 h-3 border-2 border-white/50 border-t-white rounded-full animate-spin" />
        Drafting AI Proposal...
      </span>
    ) : (
      <><Link size={14} /> Open Deal Room Link</>
    )}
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
              <button 
  onClick={() => handleEnrichData(selectedClient)} 
  disabled={isEnriching}
  className="flex items-center gap-2 px-3 py-1 bg-purple-600 hover:bg-purple-700 text-white text-sm font-medium rounded-md transition-all shadow-md disabled:bg-gray-600"
>
  {isEnriching ? (
    <span className="animate-pulse">✨ Searching Web...</span>
  ) : (
    <span>✨ Auto-Enrich Profile</span>
  )}
</button>
              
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
              {/* Only show this block if the client has enriched data */}
{selectedClient.industry && (
  <div className="mt-4 p-4 bg-gray-800 rounded-lg border border-gray-700 text-sm text-gray-300 grid grid-cols-2 gap-4">
    <div>
      <span className="font-semibold text-gray-400 block">Industry</span>
      {selectedClient.industry}
    </div>
    <div>
      <span className="font-semibold text-gray-400 block">Headquarters</span>
      {selectedClient.headquarters}
    </div>
    <div>
      <span className="font-semibold text-gray-400 block">Company Size</span>
      {selectedClient.employeeCount}
    </div>
    <div className="col-span-2">
      <span className="font-semibold text-gray-400 block">Overview</span>
      {selectedClient.description}
    </div>
  </div>
)}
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
                  <div className="flex gap-2">
  {/* 1. Existing Audio Button */}
  <label className={`cursor-pointer flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs font-bold transition-all ${isProcessingAudio ? 'bg-indigo-600/20 text-indigo-400 border border-indigo-500/50' : 'bg-[#1C2232] hover:bg-gray-800 text-indigo-400 border border-indigo-500/30'}`}>
    <Upload size={14} className={isProcessingAudio ? "animate-bounce" : ""} />
    Audio
    <input type="file" accept="audio/*" onChange={handleAudioUpload} disabled={isProcessingAudio} className="hidden" />
  </label>

  {/* 2. NEW: Upload Transcript (PDF/TXT) */}
  <label className={`cursor-pointer flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs font-bold transition-all ${isProcessingAudio ? 'bg-green-600/20 text-green-400 border border-green-500/50' : 'bg-[#1C2232] hover:bg-gray-800 text-green-400 border border-green-500/30'}`}>
    <FileText size={14} />
    Transcript
    <input type="file" accept=".txt,.pdf" onChange={handleScanNotes} disabled={isProcessingAudio} className="hidden" />
  </label>

  {/* 3. NEW: Scan Handwritten Notes (OCR/ICR) */}
  <label className={`cursor-pointer flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs font-bold transition-all ${isProcessingAudio ? 'bg-orange-600/20 text-orange-400 border border-orange-500/50' : 'bg-[#1C2232] hover:bg-gray-800 text-orange-400 border border-orange-500/30'}`}>
    <Camera size={14} />
    Scan Notes
    <input type="file" accept="image/*" onChange={handleScanNotes} disabled={isProcessingAudio} className="hidden" />
  </label>

  {/* Existing Maximize Button */}
  <button onClick={() => setIsNotesExpanded(true)} className="p-1.5 text-gray-400 hover:text-white hover:bg-white/10 rounded-lg transition-colors" title="Expand Notes">
    <Maximize2 size={16} />
  </button>
</div>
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
      <div className="flex gap-4 mt-4">
  {/* Deal Analyzer Button */}
  <button 
    onClick={() => handleAnalyzeDeal(selectedClient)} 
    disabled={isAnalyzing}
    className="px-4 py-2 bg-blue-600 text-white rounded disabled:bg-gray-400"
  >
    {isAnalyzing ? "Analyzing..." : "Analyze Deal"}
  </button>

  {/* Email Drafter Button */}
  <button 
    onClick={() => handleDraftEmail(selectedClient)} 
    disabled={isDrafting}
    className="px-4 py-2 bg-green-600 text-white rounded disabled:bg-gray-400"
  >
    {isDrafting ? "Drafting..." : "Draft Email"}
  </button>
</div>

{/* Display the AI Results below the buttons if they exist */}
{analysisResult && (
  <div className="relative mt-4 p-5 bg-[#1e2330] text-gray-200 rounded-lg border border-gray-700 shadow-xl">
    {/* Action Bar */}
    <div className="absolute top-4 right-4 flex gap-2">
      <button onClick={() => exportToPDF("Strategy Analysis", analysisResult, "Strategy.pdf")} className="p-1 hover:bg-gray-700 rounded text-xs text-blue-300">📄 PDF</button>
      <button onClick={() => exportToPPT("Strategy Analysis", analysisResult, "Strategy.pptx")} className="p-1 hover:bg-gray-700 rounded text-xs text-orange-300">📊 PPT</button>
      <button onClick={() => setAnalysisResult("")} className="p-1 hover:bg-red-900 rounded text-xs text-gray-400">✖</button>
    </div>
    
    <h3 className="text-blue-400 font-semibold mb-3 flex items-center gap-2">📊 Strategy Analysis</h3>
    
    {/* SCROLLING OPTION: Added max-height and overflow-y-auto */}
    <div className="max-h-[300px] overflow-y-auto pr-2 custom-scrollbar text-sm leading-relaxed space-y-3">
      <ReactMarkdown components={{
          strong: ({node, ...props}) => <span className="font-bold text-white" {...props} />,
          ul: ({node, ...props}) => <ul className="list-disc pl-5 space-y-1" {...props} />,
      }}>
        {analysisResult}
      </ReactMarkdown>
    </div>
  </div>
)}

{emailDraft && (
  <div className="relative mt-4 p-5 bg-[#1e2330] text-gray-200 rounded-lg border border-gray-700 shadow-xl">
    <div className="absolute top-4 right-4 flex gap-2">
      {/* DIRECT SEND OPTION: Opens user's default email client */}
      <button 
        onClick={() => window.open(`mailto:?subject=Following Up&body=${encodeURIComponent(emailDraft)}`)}
        className="p-1 hover:bg-green-900 rounded text-xs text-green-300"
      >
        🚀 Send
      </button>
      <button onClick={() => exportToPDF("Email Draft", emailDraft, "Email.pdf")} className="p-1 hover:bg-gray-700 rounded text-xs text-blue-300">📄 PDF</button>
      <button onClick={() => setEmailDraft("")} className="p-1 hover:bg-red-900 rounded text-xs text-gray-400">✖</button>
    </div>

    <h3 className="text-green-400 font-semibold mb-3 flex items-center gap-2">✉️ Email Draft</h3>
    
    <div className="max-h-[300px] overflow-y-auto pr-2 custom-scrollbar text-sm leading-relaxed whitespace-pre-wrap">
      <ReactMarkdown>{emailDraft}</ReactMarkdown>
    </div>
  </div>
)}

{aiError && <p className="text-red-500 mt-2">{aiError}</p>}
    </div>
    
  );
}
