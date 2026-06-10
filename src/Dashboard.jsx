console.log("THIS IS THE NEW FILE VERSION 99");
import React, { useState, useEffect, useRef } from 'react';
import { 
  Search, Calendar, LayoutDashboard, Users, Sparkles, 
  Trash2, ArrowRight, BarChart3, Target, ListTodo, 
  AlertTriangle, BellRing, Briefcase, CheckCircle2, AlertCircle, Bot, Sunrise, X,
  List, LayoutGrid, ShieldAlert, ShieldCheck, UserPlus, UserX,
  DollarSign, IndianRupee, TrendingUp, PieChart,
  Building2, MapPin, Loader2, Mic, Video, Clock, Plus, BookOpen, User, Settings, Globe, Monitor, Shield
} from 'lucide-react';
import { collection, onSnapshot, query, addDoc, serverTimestamp, doc, deleteDoc, updateDoc, arrayUnion, setDoc, where, getDocs } from 'firebase/firestore';
import { askGemini } from './lib/geminiApi';
import { db, auth, secondaryAuth } from './lib/firebase';
import { initializeApp } from 'firebase/app';
import { signOut, getAuth, createUserWithEmailAndPassword } from 'firebase/auth';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { useStore } from './store';
import ChatCopilot from './components/ChatCopilot';
import ClientWorkspace from './components/ClientWorkspace'; 
import ProfileSettings from './components/ProfileSettings';
import GrantAccessModal from './components/GrantAccessModal';

export default function SalesOS() {
 
  
  const selectedClient = useStore((state) => state.selectedClient);
  const setSelectedClient = useStore((state) => state.setSelectedClient);

  // --- CORE SYSTEM STATES ---
  const [activeView, setActiveView] = useState('my_desk'); 
  const [globalViewMode, setGlobalViewMode] = useState('board'); 
  const [searchQuery, setSearchQuery] = useState('');
  
  // --- FIREWALL & IAM STATES ---
  const [authStatus, setAuthStatus] = useState('checking'); 
  const [currentUserRole, setCurrentUserRole] = useState(null);
  const [hrNotifications, setHrNotifications] = useState([]);
  
  // --- DATA STATES ---
  const [realClients, setRealClients] = useState([]);
  const [newClientName, setNewClientName] = useState('');
  const [newDealValue, setNewDealValue] = useState('');
  const [newCurrency, setNewCurrency] = useState('USD');
  const [isAdding, setIsAdding] = useState(false);
  const [userProfile, setUserProfile] = useState(null);
  
  // --- VOICE ASSISTANT STATES ---
  const [isRecording, setIsRecording] = useState(false);
  const [isProcessingVoice, setIsProcessingVoice] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [chatInputText, setChatInputText] = useState("");
  
  const [isGrantModalOpen, setIsGrantModalOpen] = useState(false);
  const [dealToGrantAccess, setDealToGrantAccess] = useState(null);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  
  
  // --- SECURITY KEY ---
  const isTopLevelAdmin = currentUserRole === 'admin' || currentUserRole === 'founder' || currentUserRole === 'co-founder';
  // Add this line
  console.log("SECURITY DEBUG: Role is", currentUserRole, "Is Admin?", isTopLevelAdmin);

  // --- GLOBAL MEETING HUB STATES ---
  const [isMeetingModalOpen, setIsMeetingModalOpen] = useState(false);
  const [newGlobalMeeting, setNewGlobalMeeting] = useState({ clientId: '', text: '', date: '' });
  const [morningBriefing, setMorningBriefing] = useState([]);
  const [isGeneratingBriefing, setIsGeneratingBriefing] = useState(true);
  const [globalClients, setGlobalClients] = useState([]);

  // We use a useEffect so this runs automatically when the dashboard loads
  useEffect(() => {
    const generateMorningBriefing = async () => {
      try {
        // 1. Grab every client from your database
        const querySnapshot = await getDocs(collection(db, "clients"));
        const allClients = querySnapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        }));
        setGlobalClients(allClients);

        // If database is empty, stop here
        if (allClients.length === 0) {
          setIsGeneratingBriefing(false);
          return; 
        }

        // 2. Condense the data so we don't overload the AI prompt
        const pipelineSummary = allClients.map(c => 
          `Client: ${c.name || c.Company} | Stage: ${c.status || c.Stage} | Notes: ${c.notes ? c.notes.length : 0} logs`
        ).join('\n');

        // 3. The Manager Prompt
        const prompt = `
          You are an elite Sales Director. Review this raw CRM pipeline data:
          ${pipelineSummary}
          
          Identify the 3 most critical, high-priority actions the sales rep must take today. 
          Prioritize deals stuck in 'Negotiation', 'Proposal Sent', or 'Discovery'.
          
          Return ONLY a raw, valid JSON array of objects. Format strictly as:
          [
            {
              "client": "Company Name",
              "action": "A sharp, one-sentence instruction (e.g., 'Follow up on the pending proposal.')",
              "urgency": "High" or "Medium"
            }
          ]
        `;

        const resultText = await askGemini(prompt, true);
        const cleanedText = resultText.replace(/```json/gi, '').replace(/```/g, '').trim();
        const parsedBriefing = JSON.parse(cleanedText);

        setMorningBriefing(parsedBriefing);

      } catch (error) {
        console.error("Failed to generate morning briefing:", error);
        try {
          const querySnapshot = await getDocs(collection(db, "clients"));
          const allClients = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
          setGlobalClients(allClients);
          setMorningBriefing(buildLocalBriefing(allClients));
        } catch (fallbackError) {
          console.error("Local briefing fallback failed:", fallbackError);
        }
      } finally {
        setIsGeneratingBriefing(false);
      }
    };

    generateMorningBriefing();
  }, []); // Empty dependency array means it runs once on mount

  const handleScheduleGlobalMeeting = async (e) => {
    e.preventDefault();
    if (!newGlobalMeeting.clientId || !newGlobalMeeting.text.trim() || !newGlobalMeeting.date) return;
    
    await updateDoc(doc(db, 'clients', newGlobalMeeting.clientId), {
      meetings: arrayUnion({
        id: Date.now().toString(),
        text: newGlobalMeeting.text,
        date: new Date(newGlobalMeeting.date).toISOString()
      }),
      activities: arrayUnion({ 
        action: `${currentUserEmail.split('@')[0]} scheduled a meeting via Hub`, 
        timestamp: new Date().toISOString() 
      })
    });
    setIsMeetingModalOpen(false);
    setNewGlobalMeeting({ clientId: '', text: '', date: '' });
  };
  
  const [isCopilotOpen, setIsCopilotOpen] = useState(false);
  const [showBriefing, setShowBriefing] = useState(false);

  const currentUserEmail = auth.currentUser?.email || '';

  // --- 1. THE FIREWALL LOGIC ---
  useEffect(() => {
    if (!currentUserEmail) return;

    const safeEmail = currentUserEmail.toLowerCase();

    if (safeEmail === 'devansh@terminuslabs.com' || safeEmail === 'devanshd8960@gmail.com') {
      setAuthStatus('approved');
      setCurrentUserRole('admin');
      
      setDoc(doc(db, 'employees', safeEmail), {
        email: safeEmail,
        role: 'admin',
        status: 'active',
        name: 'Devansh'
      }, { merge: true });
    } else {
      const unsub = onSnapshot(doc(db, 'employees', safeEmail), (docSnap) => {
        if (docSnap.exists() && docSnap.data().status === 'active') {
          setAuthStatus('approved');
          setCurrentUserRole(docSnap.data().role || 'rep');
        } else {
          console.error("FIREWALL FAILED FOR:", safeEmail);
          console.error("Does document exist?", docSnap.exists());
          if (docSnap.exists()) console.error("User Status:", docSnap.data().status);
          
          signOut(auth);
          setAuthStatus('denied');
        }
      });
      return () => unsub();
    }
  }, [currentUserEmail]);

  // --- 2. HR WEBHOOK LISTENER (Admin Only) ---
  useEffect(() => {
    if (currentUserRole === 'admin') {
      const q = query(collection(db, 'hr_notifications'));
      const unsub = onSnapshot(q, (snapshot) => {
        const notifs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        setHrNotifications(notifs.sort((a,b) => new Date(b.timestamp) - new Date(a.timestamp)));
      });
      return () => unsub();
    }
  }, [currentUserRole]);

  useEffect(() => {
    if (!auth.currentUser) return;
    const unsubscribe = onSnapshot(doc(db, 'employees', auth.currentUser.uid), (docSnap) => {
      if (docSnap.exists()) {
        setUserProfile(docSnap.data());
      }
    });
    return () => unsubscribe();
  }, []);

  // --- CRM DATA LISTENER ---
  useEffect(() => {
    if (authStatus !== 'approved' || !auth.currentUser || !currentUserRole) return;

    const isTopLevelAdmin = currentUserRole === 'admin' || currentUserRole === 'founder' || currentUserRole === 'co-founder';

    let q;
    if (isTopLevelAdmin) {
      q = query(collection(db, 'clients'));
    } else {
      q = query(
        collection(db, 'clients'), 
        where('assignedEmployees', 'array-contains', auth.currentUser.email)
      );
    }

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const clientsData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setRealClients(clientsData);
      
      if (selectedClient) {
        const updatedSelected = clientsData.find(c => c.id === selectedClient.id);
        if (updatedSelected) setSelectedClient(updatedSelected);
      }
    });

    return () => unsubscribe();
  }, [authStatus, selectedClient, setSelectedClient, currentUserRole]);

  // --- ADMIN HR PROVISIONING ACTIONS ---
  const handleApproveHire = async (notif) => {
    if(!window.confirm(`Provision access for ${notif.employeeName} at ${notif.suggestedEmail}?`)) return;
    
    const tempPassword = Math.random().toString(36).slice(-6).toUpperCase() + "@Trmns!";

    try {
      const userCredential = await createUserWithEmailAndPassword(secondaryAuth, notif.suggestedEmail, tempPassword);
      await secondaryAuth.signOut(); 
      const safeNewEmail = notif.suggestedEmail.toLowerCase();

      await setDoc(doc(db, 'employees', safeNewEmail), {
        email: safeNewEmail,
        personalEmail: notif.personalEmail,
        name: notif.employeeName,
        role: notif.role,
        status: 'active',
        onboardedAt: new Date().toISOString()
      });

      await updateDoc(doc(db, 'hr_notifications', notif.id), {
        status: 'approved_and_provisioned',
        tempPassword: tempPassword
      });
      
      alert(`Access granted. ${notif.employeeName} can now log in.\n\nTemporary Password: ${tempPassword}`);
      
    } catch (error) {
      console.error("Provisioning failed:", error);
      alert(`Error provisioning account: ${error.message}`);
    }
  };

  const [prepData, setPrepData] = useState(null);
  const [isPrepping, setIsPrepping] = useState(false);

  const handleGeneratePrep = async (client) => {
    setIsPrepping(true);
    setPrepData(null);
    
    try {
      const genAI = new GoogleGenerativeAI(import.meta.env.VITE_GEMINI_API_KEY);
      const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash-latest" });

      const prompt = `Act as a Sales Manager. Provide a concise pre-meeting briefing for ${client.name}. 
      Format exactly as follows:
      ### 🎯 Objective
      [1 sentence goal]
      ### 🛡️ Anticipated Friction
      [1-2 bullet points on likely objections]
      ### 🚀 The Ask
      [The specific CTA]
      Keep it extremely brief and actionable.`;

      const result = await model.generateContent(prompt);
      setPrepData({ client, text: result.response.text() });
    } catch (err) {
      console.error("API Error:", err);
      setPrepData({ client, text: buildLocalPrep(client) });
    } finally {
      setIsPrepping(false);
    }
  };

  const handleDismissNotification = async (id) => {
    await deleteDoc(doc(db, 'hr_notifications', id));
  };

  // --- DATA & REVENUE CALCULATIONS ---
  const DEAL_STAGES = ['Discovery Phase', 'Proposal Sent', 'Negotiation', 'Closed Won'];
  const WIN_PROBABILITIES = {
    'Discovery Phase': 0.20,
    'Proposal Sent': 0.50,
    'Negotiation': 0.80,
    'Closed Won': 1.00
  };

  const myClients = realClients.filter(client => client.owner === currentUserEmail);
  const displayClients = (activeView === 'my_desk' ? myClients : realClients).filter(client => client.name?.toLowerCase().includes(searchQuery.toLowerCase())).sort((a, b) => (a.name || '').localeCompare(b.name || ''));

  const formatMoney = (amount, currencyCode) => {
    if (!amount) return currencyCode === 'INR' ? '₹0' : '$0';
    return new Intl.NumberFormat(currencyCode === 'INR' ? 'en-IN' : 'en-US', { 
      style: 'currency', 
      currency: currencyCode,
      maximumFractionDigits: 0
    }).format(amount);
  };

  const buildLocalBriefing = (clients) => {
    return [...clients]
      .filter(client => client.status !== 'Closed Won')
      .sort((a, b) => {
        const stagePriority = { Negotiation: 4, 'Proposal Sent': 3, 'Discovery Phase': 2 };
        return (stagePriority[b.status] || 1) - (stagePriority[a.status] || 1);
      })
      .slice(0, 3)
      .map(client => ({
        client: client.name || client.Company || 'Unnamed client',
        action: client.status === 'Negotiation'
          ? 'Confirm final decision criteria and ask for the close date.'
          : client.status === 'Proposal Sent'
            ? 'Follow up on the proposal and remove the next blocker.'
            : 'Book discovery follow-up and identify the economic buyer.',
        urgency: client.status === 'Negotiation' ? 'High' : 'Medium'
      }));
  };

  const buildLocalPrep = (client) => `### Objective
Align ${client.name || client.Company} on a concrete next step from the ${client.status || 'Discovery Phase'} stage.

### Anticipated Friction
- They may need clearer ROI, timeline, or implementation effort.
- Confirm whether the actual decision maker is already involved.

### The Ask
Secure a dated next meeting and one measurable success criterion.`;

  const buildLocalEnrichment = (companyName) => ({
    domain: `${companyName.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 40)}.com`,
    hq: 'Unknown HQ',
    employeeCount: 'Unknown',
    industry: 'General',
    brief: {
      background: `${companyName} has been added as a prospect and needs validation during discovery.`,
      pitchStrategy: 'Lead with workflow efficiency, measurable ROI, and a low-friction pilot.',
      painPoints: ['Manual processes', 'Operational bottlenecks', 'Need for faster execution'],
      questionsToAsk: ['What workflow is most painful today?', 'Who owns the decision?', 'What timeline matters most?']
    }
  });

  const buildLocalProposalEmail = (client) => {
    const painPoints = client.cheatSheet?.painPoints?.join(', ') || 'the operational priorities we discussed';
    return `Hi ${client.name || client.Company} team,

Thanks again for the conversation. I wanted to follow up on the proposal and connect it directly to ${painPoints}.

The cleanest next step is a short review call where we confirm scope, owners, and timeline so we can move confidently toward implementation.`;
  };

  const EXCHANGE_RATE = 83; 
  let totalPipelineValueUSD = 0;
  let weightedForecastUSD = 0;

  realClients.forEach(client => {
    const val = Number(client.dealValue) || 0;
    const valueInUSD = client.currency === 'INR' ? (val / EXCHANGE_RATE) : val;
    const probability = WIN_PROBABILITIES[client.status] || 0;

    if (client.status !== 'Closed Won') {
      totalPipelineValueUSD += valueInUSD;
      weightedForecastUSD += (valueInUSD * probability);
    }
  });

  const pipelineStats = {
    total: realClients.length,
    discovery: realClients.filter(c => c.status === 'Discovery Phase').length,
    proposal: realClients.filter(c => c.status === 'Proposal Sent').length,
    negotiation: realClients.filter(c => c.status === 'Negotiation').length,
    closed: realClients.filter(c => c.status === 'Closed Won').length,
  };

  const isStaleDeal = (client) => {
    if (client.status === 'Closed Won') return false;
    if (!client.activities || client.activities.length === 0) return true;
    const timestamps = client.activities.map(a => new Date(a.timestamp).getTime());
    const maxTime = Math.max(...timestamps);
    const daysSinceLastAction = (new Date().getTime() - maxTime) / (1000 * 60 * 60 * 24);
    return daysSinceLastAction > 7;
  };

  const myAlerts = [];
  myClients.forEach(client => {
    if (isStaleDeal(client)) myAlerts.push({ id: `stale-${client.id}`, type: 'danger', icon: <AlertTriangle size={16}/>, text: `Stale Deal: No activity for ${client.name} in over 7 days.`, clientId: client.id });
    const openTasks = (client.tasks || []).filter(t => !t.completed).length;
    if (openTasks >= 3) myAlerts.push({ id: `tasks-${client.id}`, type: 'warning', icon: <AlertCircle size={16}/>, text: `Task Pileup: You have ${openTasks} open tasks for ${client.name}.`, clientId: client.id });
  });

  const myMasterTasks = myClients.flatMap(client => (client.tasks || []).filter(t => !t.completed).map(t => ({ ...t, clientName: client.name, clientId: client.id, allClientTasks: client.tasks }))).sort((a, b) => parseInt(b.id) - parseInt(a.id));
  const allMeetings = realClients.flatMap(client => (client.meetings || []).map(m => ({ ...m, clientName: client.name, clientId: client.id, owner: client.owner }))).filter(m => new Date(m.date) >= new Date(new Date().setHours(0,0,0,0))).sort((a, b) => new Date(a.date) - new Date(b.date));
  const myUpcomingMeetings = allMeetings.filter(m => m.owner === currentUserEmail).slice(0, 5);
  const todayMeetings = myUpcomingMeetings.filter(m => new Date(m.date).toLocaleDateString() === new Date().toLocaleDateString());
  const globalUpcomingMeetings = allMeetings.slice(0, 8);

  useEffect(() => {
    if (currentUserEmail && authStatus === 'approved') {
      const today = new Date().toLocaleDateString();
      const lastBriefing = localStorage.getItem(`briefing_${currentUserEmail}`);
      if (lastBriefing !== today) {
        if (myAlerts.length > 0 || todayMeetings.length > 0) setShowBriefing(true);
        localStorage.setItem(`briefing_${currentUserEmail}`, today);
      }
    }
  }, [currentUserEmail, authStatus, myAlerts.length, todayMeetings.length]);

  // --- CRM DATA ENRICHMENT ACTIONS ---
  const handleAddClient = async (e) => {
    e.preventDefault();
    if (!newClientName.trim()) return;
    setIsAdding(true);

    try {
      let newClientData;
      try {
        const prompt = `You are an elite corporate data enrichment API. I am adding a new prospect named "${newClientName}" to my CRM. 
        Estimate their details.
        
        Structure MUST be exactly:
        {
          "domain": "companywebsite.com",
          "hq": "City, Country",
          "employeeCount": "e.g., 50-200",
          "industry": "e.g., FinTech, Manufacturing",
          "brief": {
            "background": "1 sentence background",
            "pitchStrategy": "1 sentence pitch strategy",
            "painPoints": ["point 1", "point 2"],
            "questionsToAsk": ["Q1", "Q2"]
          }
        }`;

        const resultText = await askGemini(prompt, true);
        const cleanedText = resultText.replace(/```json/gi, '').replace(/```/g, '').trim();
        newClientData = JSON.parse(cleanedText);
      } catch (aiError) {
        console.warn("AI enrichment unavailable, using local enrichment:", aiError);
        newClientData = buildLocalEnrichment(newClientName);
      }
      
      await addDoc(collection(db, 'clients'), {
        name: newClientName,
        status: 'Discovery Phase',
        dealValue: Number(newDealValue) || 0,
        currency: newCurrency,
        createdAt: serverTimestamp(),
        domain: newClientData.domain || '',
        hq: newClientData.hq || 'Unknown HQ',
        employeeCount: newClientData.employeeCount || 'Unknown',
        industry: newClientData.industry || 'General',
        cheatSheet: newClientData.brief || {},
        owner: currentUserEmail,
        activities: [{ action: `Account created & AI-Enriched by ${currentUserEmail.split('@')[0]}`, timestamp: new Date().toISOString() }],
        tasks: [], meetings: []
      });
      setNewClientName(''); 
      setNewDealValue('');
      console.log("Enriched Data:", newClientData);
      
    } catch (err) {
      console.error("API Error:", err);
      alert("Could not add the client. Please check Firebase permissions and try again.");
    } finally {
      setIsAdding(false);
    }
  };

  const handleGlobalTaskComplete = async (clientId, taskId, allClientTasks) => {
    const updatedTasks = allClientTasks.map(t => t.id === taskId ? { ...t, completed: true } : t);
    await updateDoc(doc(db, 'clients', clientId), { tasks: updatedTasks });
  };

  const openClientWorkspace = (clientOrId) => {
    const client = typeof clientOrId === 'string'
      ? realClients.find(c => c.id === clientOrId)
      : clientOrId;
    if(client) {
      setSelectedClient(client);
      setActiveView('workspace');
      setShowBriefing(false); 
    }
  };

  const openWorkspace = (clientId) => openClientWorkspace(clientId);

  // --- ZAPIER-STYLE AUTOMATION ENGINE ---
  const runProposalAutomation = async (client) => {
    try {
      const painPoints = client.cheatSheet?.painPoints?.join(', ') || 'improving current workflows';
      
      const prompt = `You are an elite enterprise software sales rep. You just moved the deal with "${client.name}" to the "Proposal Sent" phase.
      Write a highly personalized, short, 3-sentence follow-up email draft. 
      Mention that you sent the proposal, and explicitly mention solving these pain points: ${painPoints}. 
      Do NOT include a subject line or formatting asterisks. Just the raw email body.`;

      let emailDraft;
      try {
        emailDraft = await askGemini(prompt);
      } catch (aiError) {
        console.warn("Proposal automation AI unavailable, using local draft:", aiError);
        emailDraft = buildLocalProposalEmail(client);
      }

      await updateDoc(doc(db, 'clients', client.id), {
        tasks: arrayUnion({
          id: Date.now().toString(),
          text: `🤖 Automated: Follow up on sent proposal with ${client.name}`,
          completed: false
        }),
        notes: arrayUnion({
          text: `⚡ AUTOMATION TRIGGERED - AI EMAIL DRAFT:\n\n${emailDraft}`,
          date: new Date().toISOString(),
          author: 'System Automation'
        }),
        activities: arrayUnion({ 
          action: `System auto-generated follow-up task and AI email draft`, 
          timestamp: new Date().toISOString() 
        })
      });
    } catch (error) {
      console.error("Automation Failed:", error);
    }
  };

  const runClosedWonAutomation = async (client) => {
    try {
      await updateDoc(doc(db, 'clients', client.id), {
        tasks: arrayUnion({
          id: Date.now().toString(),
          text: `🤖 Automated: Schedule technical onboarding call for ${client.name}`,
          completed: false
        }),
        activities: arrayUnion({ 
          action: `System queued Onboarding workflow`, 
          timestamp: new Date().toISOString() 
        })
      });
    } catch (error) {
      console.error("Automation Failed:", error);
    }
  };

  const handleDragStart = (e, clientId) => e.dataTransfer.setData("clientId", clientId);
  const handleDragOver = (e) => e.preventDefault();
  
  // --- DRAG & DROP WITH AUTOMATION TRIGGERS ---
  const handleDrop = async (e, newStatus) => {
    e.preventDefault();
    const clientId = e.dataTransfer.getData("clientId");
    const client = realClients.find(c => c.id === clientId);
    
    if (client && client.status !== newStatus) {
      const oldStatus = client.status;
      
      // 1. Instantly move the card
      await updateDoc(doc(db, 'clients', clientId), {
        status: newStatus,
        activities: arrayUnion({ action: `${currentUserEmail.split('@')[0]} moved stage to "${newStatus}"`, timestamp: new Date().toISOString() })
      });

      // 2. Fire Background Automations
      if (newStatus === 'Proposal Sent' && oldStatus === 'Discovery Phase') {
        runProposalAutomation(client);
      } else if (newStatus === 'Closed Won') {
        runClosedWonAutomation(client);
      }
    }
  };

  // --- VOICE-TO-CRM NEURAL ENGINE ---
  const handleToggleRecording = async () => {
    if (isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    } else {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaRecorderRef.current = new MediaRecorder(stream);
        audioChunksRef.current = [];

        mediaRecorderRef.current.ondataavailable = (e) => {
          if (e.data.size > 0) audioChunksRef.current.push(e.data);
        };

        mediaRecorderRef.current.onstop = async () => {
          const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
          stream.getTracks().forEach(track => track.stop());
          await processVoiceCommand(audioBlob);
        };

        mediaRecorderRef.current.start();
        setIsRecording(true);
      } catch (err) {
        console.error("Mic access denied:", err);
        alert("Please allow microphone access to use the Drive-Time Assistant.");
      }
    }
  };

  const processVoiceCommand = async (audioBlob) => {
    setIsProcessingVoice(true);
    try {
      const reader = new FileReader();
      reader.readAsDataURL(audioBlob);
      reader.onloadend = async () => {
        const base64Audio = reader.result.split(',')[1];
        const genAI = new GoogleGenerativeAI(import.meta.env.VITE_GEMINI_API_KEY);
        const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash-latest" });

        const prompt = `You are an AI CRM administrator. Listen to the sales rep's voice command.
        Extract their intent and return ONLY a raw JSON object (no markdown blocks or backticks).
        Format exactly like this:
        {
          "targetClientName": "Name of the company they mentioned",
          "updateDealValue": number (if they mentioned updating price/value, otherwise null),
          "newNote": "A professional summary of the meeting/note" (or null),
          "createTask": "The specific follow-up task" (or null)
        }`;

        const result = await model.generateContent([
          prompt,
          { inlineData: { data: base64Audio, mimeType: "audio/webm" } }
        ]);

        const aiResponse = result.response.text().replace(/```json/gi, "").replace(/```/g, "").trim();
        const actionData = JSON.parse(aiResponse);

        await executeVoiceAction(actionData);
      };
    } catch (error) {
      console.error("Voice processing failed:", error);
      alert("Failed to process voice command. Please try again.");
      setIsProcessingVoice(false);
    }
  };

  const executeVoiceAction = async (actionData) => {
    if (!actionData.targetClientName) {
      setIsProcessingVoice(false);
      return alert("AI could not identify which client you were referring to.");
    }

    const targetClient = realClients.find(c => 
      c.name.toLowerCase().includes(actionData.targetClientName.toLowerCase()) || 
      actionData.targetClientName.toLowerCase().includes(c.name.toLowerCase())
    );

    if (!targetClient) {
      setIsProcessingVoice(false);
      return alert(`AI heard "${actionData.targetClientName}", but couldn't find them in your pipeline.`);
    }

    const updates = { 
      activities: arrayUnion({ action: `🎤 Voice Command Processed by ${currentUserEmail.split('@')[0]}`, timestamp: new Date().toISOString() }) 
    };
    
    if (actionData.updateDealValue) updates.dealValue = actionData.updateDealValue;
    if (actionData.newNote) updates.notes = arrayUnion({ text: actionData.newNote, date: new Date().toISOString(), author: 'Drive-Time Assistant' });
    if (actionData.createTask) updates.tasks = arrayUnion({ id: Date.now().toString(), text: actionData.createTask, completed: false });

    await updateDoc(doc(db, 'clients', targetClient.id), updates);
    setIsProcessingVoice(false);
    alert(`Success! Updated ${targetClient.name} via Voice Command.`);
  };

  const handleBackToDesk = () => setActiveView('my_desk');
  const handleOpenCopilot = () => setIsCopilotOpen(true);
  const handleCloseCopilot = () => setIsCopilotOpen(false);

  const renderHeader = (title, subtitle) => (
    <header className="mb-6 flex items-start justify-between">
      <div>
        <h2 className="text-3xl font-bold text-white mb-1">{title}</h2>
        <p className="text-gray-400">{subtitle}</p>
      </div>
      <div className="flex items-center gap-4">
        {activeView === 'global' && (
          <div className="flex bg-[#1C2232] border border-gray-800 rounded-lg p-1">
             <button onClick={() => setGlobalViewMode('list')} className={`px-3 py-1.5 rounded-md text-xs font-bold flex items-center gap-2 transition-colors ${globalViewMode === 'list' ? 'bg-indigo-600 text-white' : 'text-gray-400 hover:text-white'}`}><List size={14}/> List</button>
             <button onClick={() => setGlobalViewMode('board')} className={`px-3 py-1.5 rounded-md text-xs font-bold flex items-center gap-2 transition-colors ${globalViewMode === 'board' ? 'bg-indigo-600 text-white' : 'text-gray-400 hover:text-white'}`}><LayoutGrid size={14}/> Board</button>
          </div>
        )}
      </div>
    </header>
  );
  <div className="max-w-7xl mx-auto mb-8">
  <div className="bg-gradient-to-r from-[#111522] to-[#1a1f30] rounded-xl border border-gray-800 p-6 shadow-2xl relative overflow-hidden">
    
    {/* Subtle background glow effect */}
    <div className="absolute top-0 right-0 w-64 h-64 bg-blue-600/5 rounded-full blur-3xl pointer-events-none"></div>

    <div className="flex items-center gap-3 mb-5 relative z-10">
      <span className="p-2 bg-blue-500/20 text-blue-400 rounded-lg">
        🌅
      </span>
      <div>
        <h2 className="text-xl font-bold text-white">Daily Intelligence Briefing</h2>
        <p className="text-xs text-gray-400">AI-generated priorities based on your live pipeline</p>
      </div>
    </div>

    {isGeneratingBriefing ? (
      <div className="flex items-center gap-3 text-gray-400 text-sm py-4 animate-pulse">
        <div className="w-5 h-5 border-2 border-blue-500/50 border-t-transparent rounded-full animate-spin"></div>
        Analyzing entire database...
      </div>
    ) : morningBriefing.length > 0 ? (
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 relative z-10">
        {morningBriefing.map((task, index) => (
          <div key={index} className="bg-[#0d1117]/80 backdrop-blur-sm p-4 rounded-lg border border-gray-700/50 hover:border-blue-500/30 transition-colors cursor-pointer"
               // Optional: If you click a task, it opens that client!
               onClick={() => {
                 // Find the client in your state and open them
                 // onSelectClient(allClients.find(c => c.name === task.client))
               }}>
            <div className="flex justify-between items-start mb-2">
              <span className="font-bold text-gray-200">{task.client}</span>
              <span className={`text-[10px] uppercase font-bold px-2 py-1 rounded shadow-inner ${
                task.urgency === 'High' 
                  ? 'bg-red-900/30 text-red-400 border border-red-800/50' 
                  : 'bg-yellow-900/30 text-yellow-400 border border-yellow-800/50'
              }`}>
                {task.urgency}
              </span>
            </div>
            <p className="text-sm text-gray-400 leading-relaxed">{task.action}</p>
          </div>
        ))}
      </div>
    ) : (
      <p className="text-gray-500 text-sm">Your pipeline is clear. No urgent actions required today.</p>
    )}
  </div>
</div>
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
      
      // Update the chat input text state with what you said
      setChatInputText(transcript); 
    };

    recognition.onerror = (event) => {
      console.error("Speech recognition error", event.error);
      setIsListening(false);
    };

    recognition.onend = () => setIsListening(false);

    recognition.start();
  };

  return (
    <div className="flex h-screen bg-[#0B0F19] text-gray-200 font-sans overflow-hidden relative">
      
      {/* DAILY BRIEFING */}
      {showBriefing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-[#0B0F19]/80 backdrop-blur-md transition-all duration-300">
          <div className="w-full max-w-2xl bg-[#111522] border border-indigo-500/30 shadow-2xl rounded-2xl overflow-hidden backdrop-blur-xl animate-in fade-in zoom-in duration-300">
            <div className="bg-gradient-to-r from-indigo-600 to-purple-600 p-6 text-white relative">
              <button onClick={() => setShowBriefing(false)} className="absolute top-4 right-4 p-2 bg-black/20 hover:bg-black/40 rounded-full transition-colors"><X size={18} /></button>
              <div className="flex items-center gap-3 mb-2">
                <Sunrise size={28} className="text-yellow-300" />
                <h2 className="text-2xl font-bold">Good Morning, {currentUserEmail ? currentUserEmail.split('@')[0] : 'Rep'}</h2>
              </div>
              <p className="text-indigo-100 text-sm">Here is your automated daily briefing. Let's close some deals today.</p>
            </div>
            
            <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-red-400 font-bold border-b border-gray-800 pb-2">
                  <AlertTriangle size={16} /> Deals at Risk ({myAlerts.filter(a => a.type === 'danger').length})
                </div>
                {myAlerts.filter(a => a.type === 'danger').length === 0 ? (
                  <p className="text-sm text-gray-500 italic">All deals are active and healthy.</p>
                ) : (
                  <ul className="space-y-2">
                    {myAlerts.filter(a => a.type === 'danger').map(a => (
                      <li key={a.id} onClick={() => openWorkspace(a.clientId)} className="text-xs bg-red-500/10 text-red-300 p-3 rounded-lg border border-red-500/20 cursor-pointer hover:bg-red-500/20 transition-colors">
                        {a.text}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-4">
                <div className="flex items-center gap-2 text-purple-400 font-bold border-b border-gray-800 pb-2">
                  <Calendar size={16} /> Today's Meetings ({todayMeetings.length})
                </div>
                {todayMeetings.length === 0 ? (
                  <p className="text-sm text-gray-500 italic">No meetings scheduled for today.</p>
                ) : (
                  <ul className="space-y-2">
                    {todayMeetings.map((m, i) => (
                      <li key={i} onClick={() => openWorkspace(m.clientId)} className="text-xs bg-purple-500/10 text-purple-300 p-3 rounded-lg border border-purple-500/20 cursor-pointer hover:bg-purple-500/20 transition-colors">
                        <strong>{m.clientName}</strong><br/>{m.text}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
            <div className="p-6 bg-[#161B2C] border-t border-gray-800 flex justify-end">
               <button onClick={() => setShowBriefing(false)} className="bg-white text-black hover:bg-gray-200 px-6 py-2.5 rounded-lg font-bold text-sm transition-colors shadow-lg">Let's Get Started</button>
            </div>
          </div>
        </div>
      )}

      {/* PREP ME MODAL */}
      {prepData && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-[#0B0F19]/90 backdrop-blur-sm">
          <div className="w-full max-w-lg bg-[#111522] border border-indigo-500/30 shadow-2xl rounded-2xl flex flex-col max-h-[80vh]">
            <div className="px-6 py-4 border-b border-gray-800 flex justify-between items-center bg-[#161B2C]/50 rounded-t-2xl">
              <h3 className="text-white font-bold text-lg flex items-center gap-2">
                <BookOpen className="text-indigo-400" size={18}/> {prepData.client.name} Briefing
              </h3>
              <button onClick={() => setPrepData(null)} className="text-gray-400 hover:text-white"><X size={20}/></button>
            </div>
            
            <div className="p-6 overflow-y-auto custom-scrollbar text-gray-300 text-[15px] leading-relaxed space-y-4">
              <div className="prose prose-invert max-w-none">
                {prepData.text.split('\n').map((line, i) => (
                  <p key={i} className={line.startsWith('#') ? "text-indigo-400 font-bold mt-4 mb-2 text-base" : "mb-2"}>
                    {line.replace(/###/g, '').trim()}
                  </p>
                ))}
              </div>
            </div>

            <div className="p-4 border-t border-gray-800 flex gap-3">
              <button 
                onClick={() => { navigator.clipboard.writeText(prepData.text); alert('Copied to clipboard!'); }}
                className="flex-1 bg-gray-800 hover:bg-gray-700 text-white py-3 rounded-lg font-bold text-sm transition-colors"
              >
                Copy to Clipboard
              </button>
              <button onClick={() => setPrepData(null)} className="flex-1 bg-indigo-600 hover:bg-indigo-500 text-white py-3 rounded-lg font-bold text-sm transition-colors">
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* GLOBAL MEETING SCHEDULER MODAL */}
      {isMeetingModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-6 bg-[#0B0F19]/80 backdrop-blur-md">
          <div className="w-full max-w-md bg-[#161B2C] border border-gray-700 shadow-2xl rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-700/50 flex items-center justify-between">
              <h3 className="font-bold text-white flex items-center gap-2"><Video size={18} className="text-indigo-400"/> Schedule Meeting</h3>
              <button onClick={() => setIsMeetingModalOpen(false)} className="text-gray-400 hover:text-white"><X size={18} /></button>
            </div>
            <form onSubmit={handleScheduleGlobalMeeting} className="p-6 space-y-4">
              <div>
                <label className="text-xs text-gray-400 font-bold mb-1 block">Select Client</label>
                <select value={newGlobalMeeting.clientId} onChange={e => setNewGlobalMeeting({...newGlobalMeeting, clientId: e.target.value})} className="w-full bg-[#0B0F19] border border-gray-700 rounded-lg px-4 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none cursor-pointer">
                  <option value="">-- Choose a Client --</option>
                  {realClients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-gray-400 font-bold mb-1 block">Meeting Topic</label>
                <input type="text" value={newGlobalMeeting.text} onChange={e => setNewGlobalMeeting({...newGlobalMeeting, text: e.target.value})} placeholder="e.g. Discovery Call, Technical Demo" className="w-full bg-[#0B0F19] border border-gray-700 rounded-lg px-4 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none" />
              </div>
              <div>
                <label className="text-xs text-gray-400 font-bold mb-1 block">Date & Time</label>
                <input type="datetime-local" value={newGlobalMeeting.date} onChange={e => setNewGlobalMeeting({...newGlobalMeeting, date: e.target.value})} className="w-full bg-[#0B0F19] border border-gray-700 rounded-lg px-4 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none [color-scheme:dark]" />
              </div>
              <button type="submit" disabled={!newGlobalMeeting.clientId || !newGlobalMeeting.text} className="w-full bg-indigo-600 hover:bg-indigo-500 text-white py-2.5 rounded-lg font-bold transition-colors disabled:opacity-50 mt-2">Book Meeting</button>
            </form>
          </div>
        </div>
      )}
      
      {/* GRANT ACCESS MODAL */}
      {isGrantModalOpen && dealToGrantAccess && (
        <GrantAccessModal 
          dealId={dealToGrantAccess.id}
          currentAssigned={dealToGrantAccess.assignedEmployees || []}
          onClose={() => {
            setIsGrantModalOpen(false);
            setDealToGrantAccess(null);
          }}
        />
      )}

      {/* SIDEBAR */}
      {activeView !== 'workspace' && (
        <aside className="w-64 bg-[#111522] border-r border-gray-800 flex flex-col justify-between shrink-0 transition-all z-20">
          <div className="flex flex-col h-full overflow-hidden">
            <div className="p-6 flex items-center gap-3 shrink-0">
              <div className="w-8 h-8 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-lg flex items-center justify-center shadow-lg shadow-indigo-900/20"><Sparkles className="w-5 h-5 text-white"/></div>
              <h1 className="text-xl font-bold text-white tracking-wide">Sales OS</h1>
            </div>

            <div className="px-4 space-y-1 mb-6 shrink-0">
              
              {/* ADMIN ONLY: GLOBAL DASHBOARD */}
              {isTopLevelAdmin && (
                <button 
                  onClick={() => setActiveView('global')}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${
                    activeView === 'global' ? 'bg-[#8B5CF6] text-white' : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <Globe size={20} />
                  <span>Global Dashboard</span>
                </button>
              )}

              {/* EVERYONE: MY DESK */}
              <button 
                onClick={() => setActiveView('my_desk')}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${
                  activeView === 'my_desk' ? 'bg-[#8B5CF6] text-white' : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Monitor size={20} />
                <span>My Desk</span>
              </button>
              
              {/* EVERYONE: MEETING HUB */}
              <button onClick={() => setActiveView('meetings')} className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-lg text-sm font-medium transition-all ${activeView === 'meetings' ? 'bg-indigo-600 text-white shadow-md' : 'text-gray-400 hover:bg-white/5 hover:text-gray-200'}`}>
                <Video size={18}/> Meeting Hub
              </button>
              
              {/* ADMIN ONLY: HR CONTROL */}
              {currentUserRole === 'admin' && (
                <button onClick={() => setActiveView('admin_hr')} className={`w-full flex items-center justify-between px-4 py-2.5 rounded-lg text-sm font-medium transition-all mt-4 ${activeView === 'admin_hr' ? 'bg-orange-600/20 text-orange-400 border border-orange-500/30' : 'text-gray-400 hover:bg-white/5 hover:text-gray-200'}`}>
                  <div className="flex items-center gap-3"><ShieldCheck size={18}/> HR Control</div>
                  {hrNotifications.filter(n => n.status === 'pending_admin_approval').length > 0 && (
                    <span className="bg-orange-500 text-white text-[10px] font-bold px-2 py-0.5 rounded-full">
                      {hrNotifications.filter(n => n.status === 'pending_admin_approval').length}
                    </span>
                  )}
                </button>
              )}
            </div>

            {/* SEARCH */}
            <div className="px-4 mb-4 shrink-0 relative">
              <Search className="absolute left-7 top-2.5 h-4 w-4 text-gray-500"/>
              <input type="text" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="Search companies..." className="w-full bg-[#1C2232] border border-gray-700 rounded-lg pl-9 pr-4 py-2 text-sm text-white focus:outline-none focus:border-indigo-500" />
            </div>

            <div className="flex-1 overflow-y-auto px-4 custom-scrollbar">
              <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3 px-3">Directory</h3>
              <ul className="space-y-1 pb-4">
                {displayClients.map(client => (
                  <li key={client.id} onClick={() => openWorkspace(client.id)} className="flex items-center justify-between px-3 py-2 text-sm rounded-lg text-gray-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer group">
                    <div className="flex items-center gap-2 truncate">
                      <div className="w-5 h-5 rounded bg-gray-800 flex items-center justify-center text-[10px] text-white shrink-0 font-bold border border-gray-700">{client.name.charAt(0).toUpperCase()}</div>
                      <span className="truncate">{client.name}</span>
                    </div>
                    {isStaleDeal(client) && <div className="w-1.5 h-1.5 rounded-full bg-red-500 opacity-80 shrink-0"></div>}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="p-4 border-t border-gray-800 shrink-0 bg-[#161B2C]">
            <div className="flex items-center gap-3 p-2 rounded-lg group">
              <button 
                onClick={() => setActiveView('profile')}
                className={`flex items-center gap-2 px-2 py-1.5 rounded-lg transition-colors ${
                  activeView === 'profile' ? 'bg-[#8B5CF6] text-white' : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <User size={18} />
              </button>
              <div className="w-8 h-8 rounded-full bg-indigo-500 flex items-center justify-center text-white font-bold text-sm shrink-0">{currentUserEmail.charAt(0).toUpperCase()}</div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-white truncate">{currentUserEmail.split('@')[0]}</p>
                <p className="text-[10px] uppercase text-indigo-400 tracking-wider font-bold">{currentUserRole}</p>
              </div>
              <button onClick={() => signOut(auth)} className="p-1.5 text-gray-400 hover:text-red-400 opacity-50 hover:opacity-100" title="Logout"><Trash2 size={16}/></button>
            </div>
          </div>
        </aside>
      )}

      <main className="flex-1 flex flex-col h-full min-w-0 transition-all duration-300">
        
        {/* --- VIEW 1: MY DESK --- */}
        {activeView === 'my_desk' && (
          <div className="flex-1 overflow-y-auto p-8 bg-[#0B0F19] custom-scrollbar">
            {renderHeader(`Welcome back, ${currentUserEmail.split('@')[0]}`, "Here is your agenda and action items for today.")}

            {myAlerts.length > 0 && (
              <div className="mb-8 flex flex-col gap-2">
                {myAlerts.map(alert => (
                  <div key={alert.id} onClick={() => openWorkspace(alert.clientId)} className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer hover:opacity-80 transition-opacity ${alert.type === 'danger' ? 'bg-red-500/10 border-red-500/20 text-red-400' : 'bg-yellow-500/10 border-yellow-500/20 text-yellow-400'}`}>
                    {alert.icon}
                    <span className="text-sm font-medium">{alert.text}</span>
                    <ArrowRight size={14} className="ml-auto opacity-50"/>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
  
              {/* LEFT COLUMN: MY OPEN TASKS (EVERYONE SEES THIS) */}
              <div className="xl:col-span-2 bg-[#111522] rounded-xl border border-gray-800 flex flex-col h-[600px]">
                <div className="p-5 border-b border-gray-800 flex items-center justify-between">
                  <div className="flex items-center gap-2 text-emerald-400">
                    <ListTodo size={18}/> <h3 className="font-bold text-white">My Open Tasks</h3>
                  </div>
                  <span className="px-2 py-1 bg-gray-800 rounded text-xs text-gray-300 font-medium">{myMasterTasks.length} pending</span>
                </div>
                <div className="flex-1 overflow-y-auto p-5 custom-scrollbar">
                  {myMasterTasks.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-full text-gray-500 gap-2">
                      <CheckCircle2 size={32} className="opacity-20"/>
                      <p>All caught up! No pending tasks.</p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {myMasterTasks.map(task => (
                        <div key={task.id} className="flex items-start gap-3 p-3 bg-[#1C2232] border border-gray-800/60 rounded-lg group">
                          <button onClick={() => handleGlobalTaskComplete(task.clientId, task.id, task.allClientTasks)} className="mt-0.5 text-gray-500 hover:text-emerald-400 transition-colors">
                            <CheckCircle2 size={18}/>
                          </button>
                          <div className="flex-1">
                            <p className="text-sm text-gray-200 mb-1">{task.text}</p>
                            <button onClick={() => openWorkspace(task.clientId)} className="text-[10px] uppercase tracking-wider font-bold text-indigo-400 hover:text-indigo-300">
                              {task.clientName}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* RIGHT COLUMN: CREATION FORM & AGENDA */}
              <div className="flex flex-col gap-6 h-[600px]">
                
                {/* 👇 STRICT SECURITY WRAP: ONLY ADMINS SEE THIS 👇 */}
                {isTopLevelAdmin ? (
  <div className="bg-gradient-to-br from-indigo-900/40 to-purple-900/40 rounded-xl border border-indigo-500/30 p-5 shrink-0">
    <h3 className="font-bold text-white mb-1 flex items-center gap-2">
      New Enriched Prospect <Sparkles size={14} className="text-indigo-400"/>
    </h3>
    <p className="text-xs text-indigo-300 mb-3">AI will auto-fetch HQ, Industry, and Logo.</p>
    
    <form onSubmit={handleAddClient} className="flex flex-col gap-3">
      <input type="text" value={newClientName} onChange={(e) => setNewClientName(e.target.value)} placeholder="Company name..." className="w-full bg-[#0B0F19]/50 border border-indigo-500/30 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-400" disabled={isAdding} />
      
      <div className="flex gap-2">
        <select value={newCurrency} onChange={(e) => setNewCurrency(e.target.value)} className="bg-[#0B0F19]/50 border border-indigo-500/30 rounded-lg px-2 py-2 text-sm text-white focus:outline-none cursor-pointer">
          <option value="USD">USD $</option>
          <option value="INR">INR ₹</option>
        </select>
        <input type="number" value={newDealValue} onChange={(e) => setNewDealValue(e.target.value)} placeholder="Deal Value..." className="flex-1 bg-[#0B0F19]/50 border border-indigo-500/30 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-400" disabled={isAdding} />
      </div>

      <button type="submit" disabled={isAdding} className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg font-medium transition-colors">
        {isAdding ? 'Enriching...' : '+ New Deal'}
      </button>
    </form>
  </div>
) : null}
                {/* 👆 END SECURITY WRAP 👆 */}
                
                {/* MY AGENDA (EVERYONE SEES THIS) */}
                <div className="bg-[#111522] rounded-xl border border-gray-800 flex flex-col flex-1 overflow-hidden">
                  <div className="p-5 border-b border-gray-800">
                    <div className="flex items-center gap-2 text-purple-400">
                      <Calendar size={18}/> <h3 className="font-bold text-white">My Agenda</h3>
                    </div>
                  </div>
                  <div className="flex-1 overflow-y-auto p-5 custom-scrollbar">
                    {myUpcomingMeetings.length === 0 ? (
                      <p className="text-sm text-gray-500 text-center mt-4">No upcoming meetings.</p>
                    ) : (
                      <div className="space-y-3">
                        {myUpcomingMeetings.map((m, i) => (
                          <div key={i} onClick={() => openWorkspace(m.clientId)} className="p-3 bg-[#1C2232] rounded-lg border border-gray-800/60 border-l-2 border-l-purple-500 cursor-pointer hover:bg-white/5 transition-colors">
                            <span className="text-xs font-bold text-purple-400">{m.clientName}</span>
                            <p className="text-sm text-gray-200 mt-1">{m.text}</p>
                            <span className="text-[10px] text-gray-500 mt-2 block">{new Date(m.date).toLocaleDateString()}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

              </div>
            </div>
          </div>
        )}

        {/* --- VIEW 2: GLOBAL OVERVIEW WITH REVENUE ENGINE --- */}
        {activeView === 'global' && (
          <div className="flex-1 overflow-y-auto p-8 bg-[#0B0F19] custom-scrollbar flex flex-col">
            {renderHeader(
              isTopLevelAdmin ? "Global Forecast & Pipeline" : "My Pipeline", 
              isTopLevelAdmin ? "Real-time revenue intelligence and team pipeline health." : "Track your assigned deals and pipeline forecast."
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8 shrink-0">
              <div className="bg-gradient-to-br from-indigo-900/20 to-[#111522] p-5 rounded-xl border border-indigo-500/20 relative overflow-hidden">
                <div className="absolute -right-4 -top-4 opacity-10 text-indigo-400"><PieChart size={100} /></div>
                <div className="flex items-center gap-2 text-indigo-400 mb-2 text-sm font-bold tracking-wide uppercase"><DollarSign size={16}/> Total Pipeline</div>
                <div className="text-3xl font-bold text-white mb-1">{formatMoney(totalPipelineValueUSD, 'USD')}</div>
                <p className="text-[10px] text-gray-500">Unweighted (Excludes Closed Won)</p>
              </div>

              <div className="bg-gradient-to-br from-emerald-900/20 to-[#111522] p-5 rounded-xl border border-emerald-500/20 relative overflow-hidden">
                <div className="absolute -right-4 -top-4 opacity-10 text-emerald-400"><TrendingUp size={100} /></div>
                <div className="flex items-center gap-2 text-emerald-400 mb-2 text-sm font-bold tracking-wide uppercase"><Target size={16}/> Weighted Forecast</div>
                <div className="text-3xl font-bold text-white mb-1">{formatMoney(weightedForecastUSD, 'USD')}</div>
                <p className="text-[10px] text-gray-500">Expected close value based on stage</p>
              </div>

              <div className="bg-[#111522] p-5 rounded-xl border border-gray-800">
                <div className="flex items-center gap-2 text-gray-400 mb-2 text-sm font-medium"><Users size={16}/> Active Deals</div>
                <div className="text-3xl font-bold text-white mb-1">{pipelineStats.total - pipelineStats.closed}</div>
                <p className="text-[10px] text-gray-500">Currently in motion</p>
              </div>

              <div className="bg-[#111522] p-5 rounded-xl border border-gray-800">
                <div className="flex items-center gap-2 text-yellow-400 mb-2 text-sm font-medium"><BarChart3 size={16}/> In Negotiation</div>
                <div className="text-3xl font-bold text-white mb-1">{pipelineStats.negotiation}</div>
                <p className="text-[10px] text-gray-500">Highest priority deals</p>
              </div>
            </div>

            {globalViewMode === 'board' ? (
              <div className="flex-1 overflow-hidden flex">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-6 w-full h-full pb-4">
                  {DEAL_STAGES.map(stage => (
                    <div key={stage} className="bg-[#111522] rounded-xl border border-gray-800 flex flex-col overflow-hidden" onDragOver={handleDragOver} onDrop={(e) => handleDrop(e, stage)}>
                      <div className="p-4 border-b border-gray-800 bg-[#161B2C] flex items-center justify-between shrink-0">
                        <div className="flex flex-col">
                          <span className="font-bold text-white text-sm">{stage}</span>
                          <span className="text-[10px] text-gray-500 font-bold uppercase">{WIN_PROBABILITIES[stage] * 100}% Probability</span>
                        </div>
                        <span className="text-[10px] bg-gray-800 px-2 py-0.5 rounded-full text-gray-400 font-bold">
                          {displayClients.filter(c => c.status === stage).length}
                        </span>
                      </div>
                      
                      <div className="flex-1 overflow-y-auto p-3 space-y-3 custom-scrollbar">
                        {displayClients.filter(c => c.status === stage).map(client => (
                          <div key={client.id} draggable onDragStart={(e) => handleDragStart(e, client.id)} className="bg-[#1C2232] border border-gray-700/50 p-4 rounded-lg cursor-grab active:cursor-grabbing hover:border-indigo-500/50 hover:bg-white/5 transition-all shadow-sm group">
                            
                            {/* --- ENRICHED HEADER: LOGO & DETAILS --- */}
                            <div className="flex items-center gap-3 mb-4 border-b border-gray-800/50 pb-3">
                              {client.domain ? (
                                <img 
                                  src={`https://logo.clearbit.com/${client.domain}`} 
                                  onError={(e) => { e.target.onerror = null; e.target.style.display = 'none'; e.target.nextSibling.style.display = 'flex'; }}
                                  className="w-10 h-10 rounded-lg bg-white object-contain p-1 shadow-sm"
                                  alt={`${client.name} logo`}
                                />
                              ) : null}
                              <div className={`${client.domain ? 'hidden' : 'flex'} w-10 h-10 rounded-lg bg-gray-800 items-center justify-center text-sm font-bold border border-gray-700 text-white shadow-sm`}>
                                {client.name.charAt(0).toUpperCase()}
                              </div>
                              <div className="flex flex-col min-w-0">
                                <div className="flex items-center gap-2">
                                  <p className="font-bold text-white text-sm truncate">{client.name}</p>
                                  {isStaleDeal(client) && <AlertTriangle size={12} className="text-red-400 shrink-0" title="Stale Deal"/>}
                                </div>
                                <div className="flex items-center gap-2 text-[10px] text-gray-500 mt-0.5">
                                  <span className="flex items-center gap-1 truncate"><Building2 size={10}/> {client.industry || 'Business'}</span>
                                  <span className="flex items-center gap-1 truncate"><MapPin size={10}/> {client.hq || 'India'}</span>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 mb-3">
                               <span className={`text-[11px] font-bold px-2 py-1 rounded-md bg-emerald-500/10 text-emerald-400 border border-emerald-500/20`}>
                                 {formatMoney(client.dealValue, client.currency || 'USD')}
                               </span>
                            </div>

                            <p className="text-[10px] text-gray-500 mb-2">{client.owner ? client.owner.split('@')[0] : 'Unassigned'}</p>

                            {/* 👇 GRANT ACCESS BUTTON FOR BOARD VIEW 👇 */}
                            {isTopLevelAdmin && (
                              <button 
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDealToGrantAccess(client); 
                                  setIsGrantModalOpen(true);
                                }}
                                className="flex items-center w-fit gap-1.5 text-xs font-bold text-indigo-400 hover:text-indigo-300 bg-indigo-500/10 hover:bg-indigo-500/20 px-2 py-1 rounded-md transition-colors mb-3"
                              >
                                <Shield size={14} />
                                Grant Access
                              </button>
                            )}

                            <div className="flex justify-between items-center text-xs text-gray-400 border-t border-gray-800 pt-3">
                              <span className="flex items-center gap-1.5"><ListTodo size={12} /> {client.tasks?.filter(t => !t.completed).length || 0}</span>
                              <button onClick={() => openWorkspace(client.id)} className="text-[10px] uppercase font-bold tracking-wider text-indigo-400 hover:text-indigo-300 flex items-center gap-1">
                                Open <ArrowRight size={10}/>
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-3 gap-8">
                <div className="xl:col-span-2">
                  <div className="bg-[#111522] rounded-xl border border-gray-800 overflow-hidden">
                    <div className="grid grid-cols-12 gap-4 p-4 border-b border-gray-800 bg-[#161B2C] text-xs font-semibold text-gray-500 uppercase tracking-wider">
                      <div className="col-span-4">Company & Owner</div>
                      <div className="col-span-2">Deal Value</div>
                      <div className="col-span-3">Deal Stage</div>
                      <div className="col-span-3 text-right">Actions</div>
                    </div>
                    <div className="max-h-[500px] overflow-y-auto custom-scrollbar">
                      {displayClients.length === 0 ? (
                        <p className="text-gray-500 text-center p-8 italic">No deals currently in pipeline.</p>
                      ) : (
                        displayClients.map((client) => (
                          <div key={client.id} className="grid grid-cols-12 gap-4 p-4 border-b border-gray-800/50 items-center hover:bg-white/5 transition-colors group">
                            <div className="col-span-4 flex flex-col truncate">
                              <span className="font-bold text-white truncate flex items-center gap-2">
                                {client.name}
                                {isStaleDeal(client) && <AlertTriangle size={12} className="text-red-400" title="Stale Deal"/>}
                              </span>
                              <span className="text-[10px] text-gray-500">{client.owner ? client.owner.split('@')[0] : 'Unassigned'}</span>
                            </div>
                            
                            <div className="col-span-2 font-bold text-emerald-400 text-sm">
                               {formatMoney(client.dealValue, client.currency || 'USD')}
                            </div>

                            <div className="col-span-3">
                              <span className={`text-[11px] px-2.5 py-1 rounded-md border font-medium ${
                                client.status === 'Closed Won' ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' :
                                client.status === 'Negotiation' ? 'bg-yellow-500/10 text-yellow-400 border-yellow-500/20' :
                                'bg-gray-800 text-gray-300 border-gray-700'
                              }`}>
                                {client.status}
                              </span>
                            </div>
                            
                            <div className="col-span-3 flex items-center justify-end gap-4 text-xs text-gray-400">
  
                              {/* 👇 GRANT ACCESS BUTTON FOR LIST VIEW 👇 */}
                              {isTopLevelAdmin && (
                                <button 
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setDealToGrantAccess(client); 
                                    setIsGrantModalOpen(true);
                                  }}
                                  className="text-xs text-indigo-400 hover:text-indigo-300 font-medium flex items-center gap-1 bg-indigo-500/10 hover:bg-indigo-500/20 px-2 py-1 rounded transition-colors"
                                >
                                  <Shield size={14} /> Grant
                                </button>
                              )}

                              <button onClick={() => openWorkspace(client.id)} className="text-xs text-indigo-400 hover:text-indigo-300 font-medium flex items-center gap-1">
                                Open <ArrowRight size={14}/>
                              </button>
                              {isTopLevelAdmin && (
                                <button onClick={() => {if(window.confirm("Delete client?")) deleteDoc(doc(db, 'clients', client.id))}} className="text-gray-600 hover:text-red-400 transition-colors opacity-0 group-hover:opacity-100">
                                  <Trash2 size={14}/>
                                </button>
                              )}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>

                <div className="xl:col-span-1">
                  <div className="bg-[#111522] rounded-xl border border-gray-800 flex flex-col h-[550px] overflow-hidden">
                    <div className="p-4 border-b border-gray-800 bg-[#161B2C]">
                      <div className="flex items-center gap-2">
                        <BellRing className="text-blue-400" size={16}/>
                        <h3 className="font-bold text-white text-sm">Global Calendar</h3>
                      </div>
                    </div>
                    <div className="flex-1 overflow-y-auto p-4 custom-scrollbar space-y-3">
                      {globalUpcomingMeetings.length === 0 ? (
                        <p className="text-sm text-gray-500 text-center italic">No team meetings scheduled.</p>
                      ) : (
                        globalUpcomingMeetings.map((m, i) => (
                          <div key={i} onClick={() => openWorkspace(m.clientId)} className="p-3 bg-[#1C2232] rounded-lg border border-gray-800/60 border-l-2 border-l-blue-500 cursor-pointer hover:bg-white/5 transition-colors">
                            <div className="flex justify-between items-start mb-1">
                              <span className="text-xs font-bold text-gray-200 truncate">{m.clientName}</span>
                              <span className="text-[10px] text-blue-400 bg-blue-500/10 px-1.5 py-0.5 rounded">{m.owner ? m.owner.split('@')[0] : 'Unassigned'}</span>
                            </div>
                            <p className="text-sm text-gray-400">{m.text}</p>
                            <p className="text-[10px] text-gray-500 mt-2 font-medium">{new Date(m.date).toLocaleDateString()}</p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* --- VIEW 3: ADMIN HR INTEGRATION --- */}
        {activeView === 'admin_hr' && currentUserRole === 'admin' && (
          <div className="flex-1 overflow-y-auto p-8 bg-[#0B0F19] custom-scrollbar">
            {renderHeader("HR Identity & Provisioning", "Approve hires and monitor access revocations triggered by the HR system.")}
            
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-8 max-w-5xl">
              {/* ONBOARDING QUEUE */}
              <div className="bg-[#111522] rounded-xl border border-gray-800 p-6 flex flex-col h-[600px]">
                <div className="flex items-center gap-2 text-emerald-400 border-b border-gray-800 pb-4 mb-4 shrink-0">
                  <UserPlus size={20} /> <h3 className="font-bold text-white text-lg">Pending Hires (Needs Access)</h3>
                </div>
                <div className="flex-1 overflow-y-auto space-y-4 custom-scrollbar">
                  {hrNotifications.filter(n => n.type === 'onboarding' && n.status === 'pending_admin_approval').length === 0 ? (
                    <p className="text-gray-500 italic text-center mt-10">No pending approvals.</p>
                  ) : (
                    hrNotifications.filter(n => n.type === 'onboarding' && n.status === 'pending_admin_approval').map(notif => (
                      <div key={notif.id} className="bg-[#1C2232] border border-gray-700 p-5 rounded-xl relative overflow-hidden">
                        <div className="absolute top-0 left-0 w-1 h-full bg-emerald-500"></div>
                        <h4 className="font-bold text-white text-lg">{notif.employeeName}</h4>
                        <p className="text-xs text-gray-400 mb-4 uppercase tracking-wider font-bold">Role: {notif.role}</p>
                        
                        <div className="bg-[#0B0F19] p-3 rounded-lg border border-gray-800 mb-4 space-y-2">
                          <p className="text-xs text-gray-500">Personal: <span className="text-gray-300">{notif.personalEmail}</span></p>
                          <p className="text-xs text-indigo-400 font-bold">Assign Corporate ID:</p>
                          <p className="text-sm text-white bg-indigo-500/10 border border-indigo-500/20 px-3 py-2 rounded-md">{notif.suggestedEmail}</p>
                        </div>
                        
                        <div className="flex gap-3">
                          <button onClick={() => handleApproveHire(notif)} className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-2.5 rounded-lg text-sm transition-colors">Approve & Grant Access</button>
                          <button onClick={() => handleDismissNotification(notif.id)} className="px-4 bg-gray-800 hover:bg-gray-700 text-gray-400 rounded-lg text-sm font-medium transition-colors">Deny</button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* TERMINATION LOGS */}
              <div className="bg-[#111522] rounded-xl border border-gray-800 p-6 flex flex-col h-[600px]">
                <div className="flex items-center gap-2 text-red-400 border-b border-gray-800 pb-4 mb-4 shrink-0">
                  <UserX size={20} /> <h3 className="font-bold text-white text-lg">Automated Terminations & Logs</h3>
                </div>
                <div className="flex-1 overflow-y-auto space-y-3 custom-scrollbar">
                  {hrNotifications.filter(n => n.type === 'termination' || n.status === 'approved_and_provisioned').length === 0 ? (
                    <p className="text-gray-500 italic text-center mt-10">No recent HR activity logs.</p>
                  ) : (
                    hrNotifications.filter(n => n.type === 'termination' || n.status === 'approved_and_provisioned').map(notif => (
                      <div key={notif.id} className={`p-4 rounded-lg border flex flex-col gap-2 ${notif.type === 'termination' ? 'bg-red-500/5 border-red-500/20' : 'bg-gray-800/20 border-gray-800'}`}>
                        <div className="flex items-center justify-between">
                          <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded ${notif.type === 'termination' ? 'bg-red-500/20 text-red-400' : 'bg-emerald-500/20 text-emerald-400'}`}>
                            {notif.type === 'termination' ? 'Access Revoked' : 'Access Granted'}
                          </span>
                          <span className="text-[10px] text-gray-500">{new Date(notif.timestamp).toLocaleString()}</span>
                        </div>
                        <p className="text-sm font-bold text-white">{notif.employeeName}</p>
                        <p className="text-xs text-gray-400">{notif.type === 'termination' ? `System locked for ${notif.companyEmail}` : `Provisioned ${notif.suggestedEmail}`}</p>
                        <button onClick={() => handleDismissNotification(notif.id)} className="self-end text-gray-600 hover:text-gray-300 text-xs mt-2 transition-colors">Clear Log</button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* --- VIEW 3.5: DEDICATED MEETING HUB --- */}
        {activeView === 'meetings' && (
          <div className="flex-1 overflow-y-auto p-8 bg-[#0B0F19] custom-scrollbar">
            
            {/* Custom Header with Schedule Button */}
            <header className="mb-6 flex items-start justify-between">
              <div>
                <h2 className="text-3xl font-bold text-white mb-1">Meeting Command Center</h2>
                <p className="text-gray-400">Your upcoming schedule and historical meeting logs.</p>
              </div>
              <button onClick={() => setIsMeetingModalOpen(true)} className="bg-indigo-600 hover:bg-indigo-500 text-white px-5 py-2.5 rounded-lg text-sm font-bold flex items-center gap-2 transition-colors shadow-lg shadow-indigo-600/20">
                <Plus size={18} /> Schedule Meeting
              </button>
            </header>
            
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-8">
              {/* UPCOMING MEETINGS */}
              <div className="xl:col-span-2 bg-[#111522] rounded-xl border border-gray-800 flex flex-col h-[650px]">
                <div className="p-6 border-b border-gray-800 flex items-center gap-3 shrink-0">
                  <div className="w-10 h-10 rounded-lg bg-indigo-500/10 flex items-center justify-center text-indigo-400 border border-indigo-500/20">
                    <Calendar size={20} />
                  </div>
                  <div>
                    <h3 className="font-bold text-white text-lg">Active Pipeline Calendar</h3>
                    <p className="text-xs text-gray-400">All planned interactions across the pipeline</p>
                  </div>
                </div>
                <div className="flex-1 p-6 space-y-4 overflow-y-auto custom-scrollbar">
                  {allMeetings.filter(m => new Date(m.date) >= new Date(new Date().setHours(0,0,0,0))).length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-full text-gray-500 gap-3">
                      <Video size={48} className="opacity-20" />
                      <p className="italic">No upcoming meetings scheduled.</p>
                    </div>
                  ) : (
                    allMeetings.filter(m => new Date(m.date) >= new Date(new Date().setHours(0,0,0,0))).map((m, i) => {
                      const isToday = new Date(m.date).toDateString() === new Date().toDateString();
                      return (
                        <div key={i} className={`bg-[#1C2232] border p-5 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between group hover:border-indigo-500/50 transition-all gap-4 ${isToday ? 'border-emerald-500/30 shadow-sm shadow-emerald-900/10' : 'border-gray-700/50'}`}>
                          <div className="flex items-start gap-4">
                            <div className={`w-14 h-14 rounded-xl border flex flex-col items-center justify-center shrink-0 ${isToday ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400' : 'bg-gray-800 border-gray-700 text-white'}`}>
                              <span className="text-[10px] uppercase font-bold">{new Date(m.date).toLocaleDateString('en-US', { month: 'short' })}</span>
                              <span className="text-lg font-bold">{new Date(m.date).getDate()}</span>
                            </div>
                            <div>
                              <div className="flex items-center gap-2 mb-1">
                                <h4 className="text-white font-bold text-lg">{m.clientName}</h4>
                                {isToday && <span className="bg-emerald-500 text-white text-[9px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider">Today</span>}
                              </div>
                              <p className="text-sm text-gray-400 flex items-center gap-2"><Clock size={14} className="text-indigo-400"/> {m.text}</p>
                              <p className="text-xs text-gray-500 mt-1">{new Date(m.date).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</p>
                            </div>
                          </div>
                          <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
                            {/* NEW PREP ME BUTTON */}
                            <button 
                              onClick={() => handleGeneratePrep(realClients.find(c => c.id === m.clientId))} 
                              className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-indigo-400 text-xs font-bold rounded-lg transition-colors flex items-center gap-2"
                            >
                              <BookOpen size={14}/> Prep Me
                            </button>
                            
                            <button onClick={() => openWorkspace(m.clientId)} className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-lg transition-colors flex items-center gap-2 shadow-md">
                              Open Deal <ArrowRight size={14}/>
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* PAST MEETINGS LOG */}
              <div className="xl:col-span-1 bg-[#111522] rounded-xl border border-gray-800 flex flex-col h-[650px]">
                <div className="p-6 border-b border-gray-800 shrink-0">
                  <h3 className="font-bold text-white flex items-center gap-2"><Video size={18} className="text-gray-400"/> Historical Log</h3>
                </div>
                <div className="flex-1 p-6 space-y-4 overflow-y-auto custom-scrollbar">
                  {allMeetings.filter(m => new Date(m.date) < new Date(new Date().setHours(0,0,0,0))).sort((a,b) => new Date(b.date) - new Date(a.date)).length === 0 ? (
                    <p className="text-gray-500 text-center italic mt-10">No historical meetings.</p>
                  ) : (
                    allMeetings.filter(m => new Date(m.date) < new Date(new Date().setHours(0,0,0,0))).sort((a,b) => new Date(b.date) - new Date(a.date)).map((m, i) => (
                      <div key={i} className="bg-[#1C2232] border border-gray-800 p-4 rounded-lg flex flex-col gap-1 cursor-pointer hover:bg-white/5 transition-colors group" onClick={() => openWorkspace(m.clientId)}>
                        <div className="flex justify-between items-center mb-1">
                          <span className="text-sm font-bold text-gray-300 group-hover:text-indigo-400 transition-colors">{m.clientName}</span>
                          <span className="text-[10px] text-gray-500">{new Date(m.date).toLocaleDateString()}</span>
                        </div>
                        <p className="text-xs text-gray-500 line-clamp-2">{m.text}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* --- VIEW 4: WORKSPACE --- */}
        {activeView === 'workspace' && (
          <div className="flex flex-col h-full relative">
            <ClientWorkspace onBack={handleBackToDesk} />
          </div>
        )}

        {activeView === 'profile' && <ProfileSettings />}

      </main>

      {/* --- FLOATING ACTION BUTTONS (Voice & Copilot) --- */}
      {!isCopilotOpen && (
        <div className="fixed bottom-8 right-8 z-40 flex flex-col gap-4">
          
          {/* NEW DRIVE-TIME MIC BUTTON */}
          <button 
            onClick={handleToggleRecording} 
            disabled={isProcessingVoice}
            className={`flex items-center justify-center w-14 h-14 text-white rounded-full shadow-2xl transition-all duration-300 border ${
              isRecording 
                ? 'bg-red-500 border-red-400 shadow-red-500/50 animate-pulse scale-110' 
                : isProcessingVoice 
                  ? 'bg-slate-700 border-slate-500 cursor-not-allowed'
                  : 'bg-gradient-to-tr from-rose-500 to-orange-500 border-rose-400/30 hover:scale-110 hover:shadow-orange-500/40'
            }`}
            title="Drive-Time Voice Assistant"
          >
            {isProcessingVoice ? <Loader2 size={24} className="animate-spin" /> : <Mic size={24} />}
          </button>

          {/* EXISTING AI COPILOT BUTTON */}
          <button 
            onClick={handleOpenCopilot} 
            className="flex items-center justify-center w-14 h-14 bg-gradient-to-tr from-indigo-600 to-purple-600 text-white rounded-full shadow-2xl shadow-indigo-600/40 hover:scale-110 hover:shadow-indigo-500/60 transition-all duration-300 border border-indigo-400/30 group"
            title="Open AI Copilot"
          >
            <Bot size={28} className="group-hover:animate-pulse" />
          </button>
          
        </div>
      )}

      {/* FULL DATA PASS CONTEXT DOWN TO AI COPILOT */}
      <ChatCopilot 
        isOpen={isCopilotOpen} 
        onClose={handleCloseCopilot} 
        activeView={activeView} 
        realClients={realClients}
        myClients={myClients}
        myMasterTasks={myMasterTasks}
        allMeetings={allMeetings}
        hrNotifications={hrNotifications}
        pipelineStats={pipelineStats}
        userRole={currentUserRole || 'employee'}
        currentUserEmail={currentUserEmail}
        onSelectClient={setSelectedClient} 
        onOpenClientWorkspace={openClientWorkspace}
        externalInput={chatInputText} 
        setExternalInput={setChatInputText}
        globalDatabase={globalClients}
        
      />
    </div>
  );
}
