import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Bot, X, Send, Sparkles, Database, Loader2, Mic } from 'lucide-react';
import { db, auth } from '../lib/firebase';
import { collection, addDoc, updateDoc, doc, arrayUnion, serverTimestamp } from 'firebase/firestore';
import { askGemini } from '../lib/geminiApi';

const DEAL_STAGES = ['Discovery Phase', 'Proposal Sent', 'Negotiation', 'Closed Won'];
const SAFE_ACTIONS = new Set([
  'CHAT',
  'SEARCH_CLIENTS',
  'SUMMARIZE_PIPELINE',
  'NAVIGATE_CLIENT',
  'CREATE_CLIENT',
  'UPDATE_STAGE',
  'ADD_TASK',
  'COMPLETE_TASK',
  'ADD_NOTE',
  'SCHEDULE_MEETING',
  'DRAFT_EMAIL',
  'ANALYZE_DEAL'
]);

const cleanJsonText = (text) => {
  const trimmed = String(text || '').trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return (fenced ? fenced[1] : trimmed).trim();
};

const parseAgentResponse = (text) => {
  const cleaned = cleanJsonText(text);
  const parsed = JSON.parse(cleaned);

  if (Array.isArray(parsed)) return parsed;
  if (Array.isArray(parsed.actions)) return parsed.actions;
  return [parsed];
};

const normalizeAction = (action) => ({
  action: String(action?.action || '').trim().toUpperCase(),
  payload: action?.payload || {},
  message: action?.message
});

const formatCurrency = (amount, currency = 'USD') => {
  const numeric = Number(amount) || 0;
  return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0
  }).format(numeric);
};

export default function ChatCopilot({
  isOpen,
  onClose,
  userRole,
  currentUserEmail,
  realClients = [],
  myClients = [],
  myMasterTasks = [],
  allMeetings = [],
  pipelineStats,
  onSelectClient,
  onOpenClientWorkspace,
  externalInput,
  setExternalInput,
  globalDatabase = []
}) {
  const [messages, setMessages] = useState([
    {
      sender: 'ai',
      text: 'System connected. I can answer pipeline questions, open workspaces, draft emails, and update CRM records from one command.'
    }
  ]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const messagesEndRef = useRef(null);

  const clients = useMemo(() => {
    const source = realClients.length ? realClients : globalDatabase;
    return Array.isArray(source) ? source : [];
  }, [realClients, globalDatabase]);

  const currentUser = currentUserEmail || auth.currentUser?.email || 'system';

  useEffect(() => {
    if (externalInput) {
      setInput(externalInput);
      if (setExternalInput) setExternalInput('');
      if (!isOpen) return;
    }
  }, [externalInput, setExternalInput, isOpen]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isTyping]);

  if (!isOpen) return null;

  const getClientName = (client) => client?.name || client?.Company || 'Unnamed client';

  const findClientById = (id) => clients.find((client) => client.id === id);

  const findClientsByText = (text) => {
    const query = String(text || '').toLowerCase().trim();
    if (!query) return [];
    return clients.filter((client) => {
      const haystack = [
        client.id,
        client.name,
        client.Company,
        client.status,
        client.Stage,
        client.industry,
        client.owner
      ].filter(Boolean).join(' ').toLowerCase();
      return haystack.includes(query) || query.includes(String(client.name || client.Company || '').toLowerCase());
    });
  };

  const resolveClient = (payload = {}) => {
    if (payload.id || payload.targetId || payload.clientId) {
      const found = findClientById(payload.id || payload.targetId || payload.clientId);
      if (found) return { client: found };
    }

    const searchText = payload.clientName || payload.name || payload.query || payload.company;
    const matches = findClientsByText(searchText);
    if (matches.length === 1) return { client: matches[0] };
    if (matches.length > 1) return { matches };
    return { missing: searchText || 'that client' };
  };

  const summarizePipelineLocally = () => {
    const source = clients;
    if (!source.length) return 'Your CRM has no clients yet.';

    const counts = DEAL_STAGES.map((stage) => {
      const count = source.filter((client) => (client.status || client.Stage) === stage).length;
      return `- **${stage}:** ${count}`;
    }).join('\n');

    const openValue = source
      .filter((client) => (client.status || client.Stage) !== 'Closed Won')
      .reduce((sum, client) => sum + (Number(client.dealValue) || 0), 0);

    const topDeals = [...source]
      .filter((client) => (client.status || client.Stage) !== 'Closed Won')
      .sort((a, b) => (Number(b.dealValue) || 0) - (Number(a.dealValue) || 0))
      .slice(0, 3)
      .map((client) => `- ${getClientName(client)}: ${formatCurrency(client.dealValue, client.currency || 'USD')} at ${client.status || client.Stage || 'Unknown'}`)
      .join('\n') || '- No open deals found.';

    return `**Pipeline summary**\n${counts}\n\n**Open pipeline value:** ${formatCurrency(openValue)}\n\n**Top open deals**\n${topDeals}`;
  };

  const buildAgentPrompt = (userQuery) => {
    const clientSnapshot = clients.map((client) => ({
      id: client.id,
      name: getClientName(client),
      status: client.status || client.Stage || 'Unknown',
      dealValue: Number(client.dealValue) || 0,
      currency: client.currency || 'USD',
      owner: client.owner || 'Unassigned',
      industry: client.industry || 'Unknown',
      tasks: (client.tasks || []).map((task) => ({ id: task.id, text: task.text, completed: Boolean(task.completed) })),
      meetings: (client.meetings || []).map((meeting) => ({ id: meeting.id, text: meeting.text, date: meeting.date })),
      notesCount: client.notes?.length || 0,
      lastActivity: client.activities?.at?.(-1)?.action || null
    }));

    const context = {
      role: userRole || 'employee',
      currentUser,
      activeClientsVisibleToUser: clients.length,
      myClients: myClients.map((client) => ({ id: client.id, name: getClientName(client), status: client.status })),
      pipelineStats,
      openTasks: myMasterTasks.slice(0, 20),
      upcomingMeetings: allMeetings.slice(0, 20),
      clients: clientSnapshot
    };

    return `
You are SalesOS Copilot, a precise CRM agent. You can answer questions and execute safe CRM actions.

Return ONLY raw JSON. No markdown fences.
Return either one object or an array of objects.

Valid actions:
{"action":"CHAT","message":"Answer or clarification question."}
{"action":"SEARCH_CLIENTS","payload":{"query":"text"}}
{"action":"SUMMARIZE_PIPELINE","payload":{}}
{"action":"NAVIGATE_CLIENT","payload":{"clientId":"exact id or omit","clientName":"name"}}
{"action":"CREATE_CLIENT","payload":{"name":"Company","status":"Discovery Phase","dealValue":0,"currency":"USD","industry":"optional"}}
{"action":"UPDATE_STAGE","payload":{"clientId":"exact id","clientName":"fallback name","status":"Discovery Phase|Proposal Sent|Negotiation|Closed Won"}}
{"action":"ADD_TASK","payload":{"clientId":"exact id","clientName":"fallback name","text":"task"}}
{"action":"COMPLETE_TASK","payload":{"clientId":"exact id","clientName":"fallback name","taskId":"optional","taskText":"fallback text"}}
{"action":"ADD_NOTE","payload":{"clientId":"exact id","clientName":"fallback name","text":"note"}}
{"action":"SCHEDULE_MEETING","payload":{"clientId":"exact id","clientName":"fallback name","text":"meeting purpose","date":"ISO date or natural date if needed"}}
{"action":"DRAFT_EMAIL","payload":{"clientId":"exact id","clientName":"fallback name","subject":"subject","body":"email body"}}
{"action":"ANALYZE_DEAL","payload":{"clientId":"exact id","clientName":"fallback name","analysis":"3-5 bullet strategic plan"}}

Rules:
- If the user asks a question, use CHAT or SUMMARIZE_PIPELINE.
- If a client is ambiguous or missing, return CHAT asking which exact client.
- Prefer exact client IDs from the context when executing actions.
- Do not invent clients, tasks, meetings, or IDs.
- Do not delete records, revoke access, or change HR/admin permissions.
- If the user asks for a destructive/admin action, return CHAT explaining that confirmation/manual admin flow is required.
- For multi-step commands, return an array in the correct execution order.

CRM context:
${JSON.stringify(context, null, 2)}

User command:
${userQuery}
`;
  };

  const callGemini = async (prompt) => {
    return askGemini(prompt, true);
  };

  const buildLocalDraftEmail = (client) => {
    const stage = client.status || client.Stage || 'Discovery Phase';
    const notes = (client.notes || []).slice(-2).map((note) => note.text).join(' ');
    return `Hi ${getClientName(client)} team,\n\nI wanted to follow up on where we are in the ${stage} stage and keep momentum on the next steps we discussed. Based on the current context${notes ? `, especially ${notes.slice(0, 180)}` : ''}, the strongest next move is to align on priorities, timeline, and the decision path.\n\nWould you be open to a short working session this week so we can confirm the right path forward?\n\nBest,\n${String(currentUser).split('@')[0] || 'SalesOS Team'}`;
  };

  const buildLocalDealAnalysis = (client) => {
    const stage = client.status || client.Stage || 'Unknown';
    const openTasks = (client.tasks || []).filter((task) => !task.completed).map((task) => task.text);
    const recentNotes = (client.notes || []).slice(-2).map((note) => note.text);
    return `**${getClientName(client)} strategy**\n- **Current position:** ${stage} deal worth ${formatCurrency(client.dealValue, client.currency || 'USD')}.\n- **Next action:** ${openTasks[0] || 'Create one specific follow-up task with owner and due date.'}\n- **Risk to handle:** ${recentNotes[0]?.slice(0, 180) || 'No recent notes are logged, so confirm pain points before pushing the next stage.'}\n- **Recommended move:** Schedule a buyer-facing meeting and ask for the explicit decision criteria.`;
  };

  const buildLocalActions = (userQuery) => {
    const query = userQuery.toLowerCase();
    const highestValueClient = [...clients]
      .filter((client) => (client.status || client.Stage) !== 'Closed Won')
      .sort((a, b) => (Number(b.dealValue) || 0) - (Number(a.dealValue) || 0))[0];
    const matchedClient = clients.find((client) => {
      const name = getClientName(client).toLowerCase();
      return name && (query.includes(name) || name.includes(query.replace(/open|move|add|task|note|draft|email|analyze|schedule|meeting|with|for|to/g, '').trim()));
    });

    if (query.includes('pipeline') || query.includes('summary') || query.includes('summarize')) {
      return [{ action: 'SUMMARIZE_PIPELINE', payload: {} }];
    }

    if (query.includes('highest value') || query.includes('top deal') || query.includes('biggest deal')) {
      if (!highestValueClient) return [{ action: 'CHAT', message: 'I could not find an open high-value deal yet.' }];
      return [{ action: 'ANALYZE_DEAL', payload: { clientId: highestValueClient.id, analysis: buildLocalDealAnalysis(highestValueClient) } }];
    }

    if (query.includes('stale')) {
      const stale = clients.filter((client) => {
        if ((client.status || client.Stage) === 'Closed Won') return false;
        const timestamps = (client.activities || []).map((activity) => new Date(activity.timestamp).getTime()).filter(Boolean);
        if (!timestamps.length) return true;
        return (Date.now() - Math.max(...timestamps)) / (1000 * 60 * 60 * 24) > 7;
      });
      return [{
        action: 'CHAT',
        message: stale.length
          ? `**Stale deals**\n${stale.map((client) => `- ${getClientName(client)} (${client.status || client.Stage || 'Unknown'})`).join('\n')}`
          : 'No stale open deals found.'
      }];
    }

    if (query.includes('create') && (query.includes('deal') || query.includes('client'))) {
      const nameMatch = userQuery.match(/(?:called|named|for)\s+(.+?)(?:\s+worth|\s+value|$)/i);
      const valueMatch = userQuery.match(/(?:worth|value)\s+([\d,]+)/i);
      if (!nameMatch?.[1]) return [{ action: 'CHAT', message: 'Tell me the company name to create, for example: create a new deal called Stark Industries worth 50000 USD.' }];
      return [{
        action: 'CREATE_CLIENT',
        payload: {
          name: nameMatch[1].trim(),
          dealValue: valueMatch ? Number(valueMatch[1].replace(/,/g, '')) : 0,
          currency: query.includes('inr') ? 'INR' : 'USD',
          status: 'Discovery Phase'
        }
      }];
    }

    if (!matchedClient) {
      return [{ action: 'CHAT', message: 'I can work offline for CRM summaries, stale deals, highest-value deal analysis, and clear commands that include an exact client name. Which client should I use?' }];
    }

    if (query.includes('open')) return [{ action: 'NAVIGATE_CLIENT', payload: { clientId: matchedClient.id } }];
    if (query.includes('draft') && query.includes('email')) {
      return [{ action: 'DRAFT_EMAIL', payload: { clientId: matchedClient.id, subject: `Following up with ${getClientName(matchedClient)}`, body: buildLocalDraftEmail(matchedClient) } }];
    }
    if (query.includes('analyze')) return [{ action: 'ANALYZE_DEAL', payload: { clientId: matchedClient.id, analysis: buildLocalDealAnalysis(matchedClient) } }];
    if (query.includes('move') || query.includes('stage')) {
      const status = DEAL_STAGES.find((stage) => query.includes(stage.toLowerCase()));
      if (!status) return [{ action: 'CHAT', message: `Which stage should I move ${getClientName(matchedClient)} to: ${DEAL_STAGES.join(', ')}?` }];
      return [{ action: 'UPDATE_STAGE', payload: { clientId: matchedClient.id, status } }];
    }
    if (query.includes('task')) {
      const text = userQuery.replace(/add|create|task|for/gi, '').replace(getClientName(matchedClient), '').trim();
      return [{ action: 'ADD_TASK', payload: { clientId: matchedClient.id, text: text || `Follow up with ${getClientName(matchedClient)}` } }];
    }
    if (query.includes('note')) {
      const text = userQuery.replace(/add|save|note|for/gi, '').replace(getClientName(matchedClient), '').trim();
      return [{ action: 'ADD_NOTE', payload: { clientId: matchedClient.id, text: text || userQuery } }];
    }

    return [{ action: 'CHAT', message: summarizePipelineLocally() }];
  };

  const executeAgentAction = async (rawAction) => {
    const item = normalizeAction(rawAction);

    if (!SAFE_ACTIONS.has(item.action)) {
      return `I understood an unsupported action: **${item.action || 'Unknown'}**. I did not run it.`;
    }

    if (item.action === 'CHAT') {
      return item.message || item.payload.message || 'I am ready.';
    }

    if (item.action === 'SUMMARIZE_PIPELINE') {
      return item.payload.message || summarizePipelineLocally();
    }

    if (item.action === 'SEARCH_CLIENTS') {
      const matches = findClientsByText(item.payload.query || item.payload.clientName);
      if (!matches.length) return `I could not find any clients matching **${item.payload.query || 'that search'}**.`;
      return `**Matching clients**\n${matches.slice(0, 8).map((client) => `- ${getClientName(client)} (${client.status || client.Stage || 'Unknown'}) - ID: ${client.id}`).join('\n')}`;
    }

    if (item.action === 'CREATE_CLIENT') {
      if (!item.payload.name) return 'I need a company name before I can create a client.';
      const newClient = {
        name: item.payload.name,
        status: DEAL_STAGES.includes(item.payload.status) ? item.payload.status : 'Discovery Phase',
        dealValue: Number(item.payload.dealValue) || 0,
        currency: item.payload.currency || 'USD',
        industry: item.payload.industry || 'General',
        owner: currentUser,
        createdAt: serverTimestamp(),
        tasks: [],
        meetings: [],
        activities: [{
          action: `Created by SalesOS Copilot for ${String(currentUser).split('@')[0]}`,
          timestamp: new Date().toISOString()
        }]
      };
      await addDoc(collection(db, 'clients'), newClient);
      return `Created **${newClient.name}** in **${newClient.status}** with value ${formatCurrency(newClient.dealValue, newClient.currency)}.`;
    }

    const resolved = resolveClient(item.payload);
    if (resolved.matches) {
      return `I found multiple possible clients. Please specify one:\n${resolved.matches.slice(0, 5).map((client) => `- ${getClientName(client)} - ID: ${client.id}`).join('\n')}`;
    }
    if (!resolved.client) {
      return `I could not find **${resolved.missing}** in the current CRM data.`;
    }

    const client = resolved.client;
    const clientRef = doc(db, 'clients', client.id);
    const actor = String(currentUser).split('@')[0] || 'Copilot';

    if (item.action === 'NAVIGATE_CLIENT') {
      if (onOpenClientWorkspace) onOpenClientWorkspace(client);
      else if (onSelectClient) onSelectClient(client);
      return `Opened the workspace for **${getClientName(client)}**.`;
    }

    if (item.action === 'UPDATE_STAGE') {
      const status = item.payload.status;
      if (!DEAL_STAGES.includes(status)) {
        return `I could not move **${getClientName(client)}** because **${status || 'that stage'}** is not a valid stage.`;
      }
      await updateDoc(clientRef, {
        status,
        activities: arrayUnion({ action: `${actor} moved stage to "${status}" via Copilot`, timestamp: new Date().toISOString() })
      });
      return `Moved **${getClientName(client)}** to **${status}**.`;
    }

    if (item.action === 'ADD_TASK') {
      if (!item.payload.text) return `I need task text before adding a task to **${getClientName(client)}**.`;
      await updateDoc(clientRef, {
        tasks: arrayUnion({ id: Date.now().toString(), text: item.payload.text, completed: false }),
        activities: arrayUnion({ action: `${actor} added a Copilot task`, timestamp: new Date().toISOString() })
      });
      return `Added task for **${getClientName(client)}**: ${item.payload.text}`;
    }

    if (item.action === 'COMPLETE_TASK') {
      const tasks = client.tasks || [];
      const task = tasks.find((candidate) => {
        if (item.payload.taskId && candidate.id === item.payload.taskId) return true;
        if (item.payload.taskText && String(candidate.text || '').toLowerCase().includes(String(item.payload.taskText).toLowerCase())) return true;
        return false;
      });
      if (!task) return `I could not find that task for **${getClientName(client)}**.`;
      await updateDoc(clientRef, {
        tasks: tasks.map((candidate) => candidate.id === task.id ? { ...candidate, completed: true } : candidate),
        activities: arrayUnion({ action: `${actor} completed a task via Copilot`, timestamp: new Date().toISOString() })
      });
      return `Marked this task complete for **${getClientName(client)}**: ${task.text}`;
    }

    if (item.action === 'ADD_NOTE') {
      if (!item.payload.text) return `I need note text before saving a note to **${getClientName(client)}**.`;
      await updateDoc(clientRef, {
        notes: arrayUnion({ text: item.payload.text, date: new Date().toISOString(), author: currentUser }),
        activities: arrayUnion({ action: `${actor} added a Copilot note`, timestamp: new Date().toISOString() })
      });
      return `Saved a note to **${getClientName(client)}**.`;
    }

    if (item.action === 'SCHEDULE_MEETING') {
      if (!item.payload.text) return `I need a meeting purpose before scheduling for **${getClientName(client)}**.`;
      const parsedDate = item.payload.date ? new Date(item.payload.date) : new Date();
      const meetingDate = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;
      await updateDoc(clientRef, {
        meetings: arrayUnion({ id: Date.now().toString(), text: item.payload.text, date: meetingDate.toISOString() }),
        activities: arrayUnion({ action: `${actor} scheduled a meeting via Copilot`, timestamp: new Date().toISOString() })
      });
      return `Scheduled **${item.payload.text}** for **${getClientName(client)}** on ${meetingDate.toLocaleString()}.`;
    }

    if (item.action === 'DRAFT_EMAIL') {
      const subject = item.payload.subject || `Following up with ${getClientName(client)}`;
      const body = item.payload.body || item.payload.emailDraft || '';
      if (!body) return `I need email body text before drafting an email for **${getClientName(client)}**.`;
      const mailto = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      window.open(mailto);
      return `Opened an email draft for **${getClientName(client)}**.\n\n**Subject:** ${subject}\n\n${body}`;
    }

    if (item.action === 'ANALYZE_DEAL') {
      return item.payload.analysis || `**${getClientName(client)} analysis**\n- Current stage: ${client.status || client.Stage || 'Unknown'}\n- Deal value: ${formatCurrency(client.dealValue, client.currency || 'USD')}\n- Next move: add a specific follow-up task and confirm the next buyer meeting.`;
    }

    return 'I understood the command, but I did not run an action.';
  };

  const handleSend = async (e) => {
    if (e?.preventDefault) e.preventDefault();
    if (!input.trim() || isTyping) return;

    const userQuery = input.trim();
    setMessages((prev) => [...prev, { sender: 'user', text: userQuery }]);
    setInput('');
    setIsTyping(true);

    try {
      let actions;
      try {
        const rawText = await callGemini(buildAgentPrompt(userQuery));
        actions = parseAgentResponse(rawText);
      } catch (aiError) {
        console.warn('Gemini unavailable, using local copilot engine:', aiError);
        actions = buildLocalActions(userQuery);
      }
      const results = [];

      for (const action of actions) {
        results.push(await executeAgentAction(action));
      }

      setMessages((prev) => [...prev, { sender: 'ai', text: results.filter(Boolean).join('\n\n') || 'Done.' }]);
    } catch (error) {
      console.error('Copilot Error:', error);
      setMessages((prev) => [...prev, { sender: 'ai', text: `Error: ${error.message}` }]);
    } finally {
      setIsTyping(false);
    }
  };

  const handleVoiceInput = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert('Your browser does not support voice input. Try Google Chrome.');
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = 'en-US';

    recognition.onstart = () => setIsListening(true);
    recognition.onresult = (event) => setInput(event.results[0][0].transcript);
    recognition.onerror = (event) => {
      console.error('Speech recognition error', event.error);
      setIsListening(false);
    };
    recognition.onend = () => setIsListening(false);
    recognition.start();
  };

  const renderMessage = (text) => {
    const parts = String(text || '').split(/(\*\*.*?\*\*)/g);
    return parts.map((part, index) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return <strong key={index}>{part.slice(2, -2)}</strong>;
      }
      return <React.Fragment key={index}>{part}</React.Fragment>;
    });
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
            <div className={`max-w-[85%] p-3 rounded-xl text-sm leading-relaxed whitespace-pre-wrap ${msg.sender === 'user' ? 'bg-indigo-600 text-white rounded-tr-sm' : 'bg-[#1C2232] text-gray-200 border border-gray-800 rounded-tl-sm'}`}>
              {msg.sender === 'ai' && <Sparkles size={12} className="text-indigo-400 mb-1" />}
              {renderMessage(msg.text)}
            </div>
          </div>
        ))}
        {isTyping && (
          <div className="flex justify-start">
            <div className="bg-[#1C2232] border border-gray-800 p-3 rounded-xl rounded-tl-sm flex items-center gap-2">
              <Loader2 size={14} className="text-indigo-400 animate-spin" />
              <span className="text-xs text-gray-400 font-medium">Planning and executing...</span>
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
            className="w-full bg-[#1C2232] border border-gray-700 rounded-xl pl-4 pr-20 py-3 text-sm text-white focus:outline-none focus:border-indigo-500 transition-colors shadow-inner"
            disabled={isTyping}
          />
          <button
            type="button"
            onClick={handleVoiceInput}
            disabled={isTyping || isListening}
            className="absolute right-11 top-1/2 -translate-y-1/2 p-2 text-gray-400 hover:text-white disabled:text-indigo-400 rounded-lg transition-colors"
            title="Voice input"
          >
            <Mic size={14} className={isListening ? 'animate-pulse' : ''} />
          </button>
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
