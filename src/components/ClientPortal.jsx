import React, { useState } from 'react';
import { CheckCircle, Download, ShieldCheck, Building2, ArrowRight, Loader2 } from 'lucide-react';
import { doc, updateDoc, arrayUnion } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { jsPDF } from "jspdf"; 

export default function ClientPortal({ client, onClose }) {
  const [isAccepting, setIsAccepting] = useState(false);
  const [isSigned, setIsSigned] = useState(client.status === 'Closed Won');

  const formatMoney = (amount, currencyCode) => {
    if (!amount) return currencyCode === 'INR' ? '₹0' : '$0';
    return new Intl.NumberFormat(currencyCode === 'INR' ? 'en-IN' : 'en-US', { 
      style: 'currency', currency: currencyCode, maximumFractionDigits: 0 
    }).format(amount);
  };

  const handleAcceptProposal = async () => {
    setIsAccepting(true);
    try {
      // 1. Update the database to Closed Won
      await updateDoc(doc(db, 'clients', client.id), {
        status: 'Closed Won',
        tasks: arrayUnion({
          id: Date.now().toString(),
          text: `🤖 Automated: Schedule technical onboarding call for ${client.name}`,
          completed: false
        }),
        activities: arrayUnion({ 
          action: `✅ CLIENT ELECTRONICALLY ACCEPTED PROPOSAL VIA DEAL ROOM`, 
          timestamp: new Date().toISOString() 
        })
      });
      
      // Simulate network delay for the UX
      setTimeout(() => {
        setIsSigned(true);
        setIsAccepting(false);
      }, 1500);

    } catch (error) {
      console.error("Failed to sign:", error);
      setIsAccepting(false);
    }
  };

  const handleDownloadPDF = () => {
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.width;
    const pageHeight = doc.internal.pageSize.height;
    const margin = 20;

    // FIX THE ENCODING BUG: Standard jsPDF fonts don't support the '₹' symbol.
    // We explicitly use 'INR ' or '$ ' to prevent string corruption.
    const cleanCurrency = client.currency === 'INR' ? 'INR ' : '$ ';
    const formattedValue = new Intl.NumberFormat('en-US').format(client.dealValue || 0);

    // --- 1. HEADER (BRANDING) ---
    doc.setFillColor(30, 41, 59); // Slate 900 Background
    doc.rect(0, 0, pageWidth, 40, 'F');
    
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(24);
    doc.setFont("helvetica", "bold");
    doc.text("Terminus Labs", margin, 22);
    
    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(148, 163, 184); // Slate 400
    doc.text("Enterprise Software Solutions | Official Partnership Proposal", margin, 30);

    // --- 2. DOCUMENT TITLE & RECIPIENT ---
    doc.setTextColor(15, 23, 42); // Slate 900
    doc.setFontSize(22);
    doc.setFont("helvetica", "bold");
    doc.text("Strategic Partnership Proposal", margin, 60);
    
    doc.setFontSize(12);
    doc.setTextColor(79, 70, 229); // Indigo 600
    doc.text(`Prepared exclusively for: ${client.name}`, margin, 68);
    if (client.domain) {
      doc.setFont("helvetica", "normal");
      doc.setTextColor(100, 116, 139);
      doc.text(client.domain, margin, 74);
    }

    // --- 3. EXECUTIVE SUMMARY ---
    let yPos = 90;
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(14);
    doc.setFont("helvetica", "bold");
    doc.text("1. Executive Summary", margin, yPos);
    
    yPos += 8;
    doc.setFontSize(11);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(71, 85, 105);
    const summaryText = `This proposal outlines the strategic technology partnership between Terminus Labs and ${client.name}. Our core objective is to implement a scalable, secure, and highly optimized enterprise solution tailored specifically to address your current operational bottlenecks, reduce technical debt, and drive immediate, measurable ROI.`;
    // Text Wrapping Fix
    const splitSummary = doc.splitTextToSize(summaryText, pageWidth - (margin * 2));
    doc.text(splitSummary, margin, yPos);

    // --- 4. STRATEGIC OBJECTIVES (Pain Points) ---
    const objectives = client.proposalData?.objectives || client.cheatSheet?.painPoints || [
      'Streamlining current legacy operational workflows.', 
      'Enhancing data security, infrastructure, and compliance.'
    ];
    
    objectives.forEach((point) => {
      // 1. Clean the text
      const textToPrint = typeof point === 'string' ? point : point;
      const pointText = `• ${textToPrint.replace(/^Target:\s*/, '')}`;
      
      // 2. Measure and Wrap the text
      const splitPoint = doc.splitTextToSize(pointText, pageWidth - (margin * 2) - 5);
      
      // 3. PRINT THE TEXT (This was missing!)
      doc.text(splitPoint, margin + 5, yPos);
      
      // 4. Increment yPos so the next objective isn't printed on top of this one
      yPos += (splitPoint.length * 6) + 2;
    });
    yPos += (splitSummary.length * 6) + 12;
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(14);
    doc.setFont("helvetica", "bold");
    doc.text("2. Strategic Objectives & Solutions", margin, yPos);
    
    yPos += 8;
    doc.setFontSize(11);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(71, 85, 105);
    
    // Fallback if AI didn't generate pain points
    const painPoints = client.cheatSheet?.painPoints || [
      'Streamlining current legacy operational workflows.', 
      'Enhancing data security, infrastructure, and compliance.'
    ];
    
    painPoints.forEach((point) => {
      // Clean up any stray asterisks or dashes the AI might have added
      const cleanPoint = point.replace(/^[\s*\-\d\.]+/g, '').trim();
      const pointText = `• Target: Resolve ${cleanPoint.toLowerCase()}`;
      const splitPoint = doc.splitTextToSize(pointText, pageWidth - (margin * 2) - 5);
      doc.text(splitPoint, margin + 5, yPos);
      yPos += (splitPoint.length * 6) + 2;
    });

    // --- 5. INVESTMENT SUMMARY ---
    yPos += 10;
    doc.setFillColor(248, 250, 252); // Slate 50 Light Background Box
    doc.setDrawColor(226, 232, 240); // Slate 200 Border
    doc.rect(margin, yPos, pageWidth - (margin * 2), 40, 'FD'); // Fill and Draw Border
    
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(12);
    doc.setFont("helvetica", "bold");
    doc.text("3. Financial Investment", margin + 10, yPos + 15);
    
    doc.setFontSize(22);
    doc.setTextColor(16, 185, 129); // Emerald 500
    doc.text(`${cleanCurrency}${formattedValue}`, margin + 10, yPos + 28);

    // --- 6. FOOTER ---
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(`Document generated securely via Terminus Labs Sales OS on ${new Date().toLocaleDateString()}`, margin, pageHeight - 15);
    doc.text(`CONFIDENTIAL - DO NOT DISTRIBUTE`, pageWidth - margin, pageHeight - 15, { align: 'right' });

    // Save
    doc.save(`${client.name.replace(/\s+/g, '_')}_Official_Proposal.pdf`);
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-gray-100 font-sans overflow-y-auto">
      
      {/* SIMULATION CONTROLS (Only visible to you, not the client) */}
      <div className="fixed top-0 left-0 w-full bg-indigo-600 text-white text-xs font-bold py-2 px-4 flex justify-between items-center shadow-md z-50">
        <span>👀 YOU ARE VIEWING THE EXTERNAL CLIENT PORTAL SIMULATION</span>
        <button onClick={onClose} className="bg-white text-indigo-600 px-3 py-1 rounded hover:bg-gray-100 transition-colors">
          Close Deal Room
        </button>
      </div>

      <div className="w-full max-w-4xl bg-white rounded-2xl shadow-2xl overflow-hidden mt-12 mb-12 flex flex-col md:flex-row border border-gray-200">
        
        {/* LEFT BRANDING PANEL */}
        <div className="bg-slate-900 text-white p-10 md:w-1/3 flex flex-col justify-between relative overflow-hidden">
          <div className="absolute top-0 right-0 w-64 h-64 bg-indigo-500 rounded-full mix-blend-multiply filter blur-3xl opacity-20 -mr-20 -mt-20"></div>
          
          <div className="relative z-10">
            <h2 className="text-2xl font-bold tracking-tight mb-2">Terminus Labs</h2>
            <p className="text-slate-400 text-sm">Enterprise Software Solutions</p>
          </div>

          <div className="relative z-10 mt-12 mb-12">
            <div className="w-16 h-16 bg-white/10 rounded-xl flex items-center justify-center mb-6 border border-white/20 backdrop-blur-sm">
              <Building2 size={28} className="text-indigo-400" />
            </div>
            <h3 className="text-xl font-medium mb-2">Proposal For</h3>
            <h1 className="text-3xl font-bold text-white leading-tight">{client.name}</h1>
            {client.domain && <p className="text-indigo-300 mt-2">{client.domain}</p>}
          </div>

          <div className="relative z-10 flex items-center gap-2 text-xs text-slate-500 font-medium uppercase tracking-widest">
            <ShieldCheck size={14} className="text-emerald-500" /> Secure Portal
          </div>
        </div>

        {/* RIGHT CONTENT PANEL */}
        <div className="p-10 md:w-2/3 bg-white flex flex-col justify-center">
          
          {isSigned ? (
            <div className="flex flex-col items-center justify-center text-center space-y-4 py-12 animate-in fade-in zoom-in duration-500">
              <div className="w-20 h-20 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mb-4">
                <CheckCircle size={40} />
              </div>
              <h2 className="text-3xl font-bold text-slate-800">Proposal Accepted</h2>
              <p className="text-slate-500 max-w-sm">Thank you! Your signature has been securely logged. Our onboarding team will contact you shortly.</p>
              <button onClick={handleDownloadPDF} className="mt-6 flex items-center gap-2 text-indigo-600 font-bold hover:text-indigo-800 transition-colors">
                <Download size={18} /> Download Executed Copy
              </button>
            </div>
          ) : (
            <div className="space-y-8">
              <div>
                <h3 className="text-sm font-bold text-slate-400 uppercase tracking-wider mb-2">Investment Summary</h3>
                <div className="flex items-baseline gap-2">
                  <h1 className="text-5xl font-extrabold text-slate-900 tracking-tight">
                    {formatMoney(client.dealValue, client.currency || 'USD')}
                  </h1>
                  <span className="text-slate-500 font-medium">{client.currency || 'USD'}</span>
                </div>
              </div>

              <div className="border-t border-b border-gray-100 py-6 space-y-4">
                <h3 className="text-sm font-bold text-slate-400 uppercase tracking-wider">Included in this agreement:</h3>
                <ul className="space-y-3">
  {/* AI-Generated Objectives from our Proposal Engine */}
  {client.proposalData?.objectives ? (
    client.proposalData.objectives.map((obj, i) => (
      <li key={i} className="flex items-start gap-3 text-slate-700">
        <CheckCircle size={18} className="text-emerald-500 shrink-0 mt-0.5" />
        {obj}
      </li>
    ))
  ) : (
    // Fallback if AI hasn't run yet
    <>
      <li className="flex items-start gap-3 text-slate-700">
        <CheckCircle size={18} className="text-emerald-500 shrink-0 mt-0.5" />
        Full access to Terminus Labs Enterprise Platform
      </li>
      <li className="flex items-start gap-3 text-slate-700">
        <CheckCircle size={18} className="text-emerald-500 shrink-0 mt-0.5" />
        Dedicated technical onboarding and data migration
      </li>
      {client.cheatSheet?.painPoints?.slice(0, 1).map((point, i) => (
                    <li key={i} className="flex items-start gap-3 text-slate-700">
                      <CheckCircle size={18} className="text-emerald-500 shrink-0 mt-0.5" />
                      Custom workflow to solve {point}
                    </li>
                  ))}
    </>
  )}
</ul>
              </div>

              <div className="flex flex-col sm:flex-row gap-4 pt-4">
                <button 
                  onClick={handleAcceptProposal}
                  disabled={isAccepting}
                  className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-4 px-6 rounded-xl transition-all shadow-lg shadow-indigo-600/30 flex items-center justify-center gap-2 disabled:opacity-70"
                >
                  {isAccepting ? <><Loader2 size={20} className="animate-spin" /> Processing...</> : <><ShieldCheck size={20} /> Approve & Sign Proposal</>}
                </button>
                <button 
                  onClick={handleDownloadPDF}
                  className="px-6 py-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl transition-colors flex items-center justify-center gap-2"
                >
                  <Download size={20} /> PDF
                </button>
              </div>
              <p className="text-xs text-center text-slate-400 mt-4">
                By clicking "Approve", you agree to the standard terms of service. This click acts as a legally binding electronic signature.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}