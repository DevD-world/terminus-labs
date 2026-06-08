import React, { useState, useEffect } from 'react';
import { db } from '../lib/firebase';
import { collection, getDocs, doc, updateDoc, arrayUnion, arrayRemove } from 'firebase/firestore';
import { X, Shield, Loader2 } from 'lucide-react';

export default function GrantAccessModal({ dealId, currentAssigned = [], onClose }) {
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);

  // Fetch all employees so the Admin can see who to assign
  useEffect(() => {
    const fetchEmployees = async () => {
      const querySnapshot = await getDocs(collection(db, 'employees'));
      const empList = querySnapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));
      setEmployees(empList);
      setLoading(false);
    };
    fetchEmployees();
  }, []);

  const toggleAccess = async (employeeEmail, isCurrentlyAssigned) => {
    setUpdating(true);
    const dealRef = doc(db, 'clients', dealId);

    try {
      if (isCurrentlyAssigned) {
        // Revoke Access
        await updateDoc(dealRef, {
          assignedEmployees: arrayRemove(employeeEmail)
        });
      } else {
        // Grant Access
        await updateDoc(dealRef, {
          assignedEmployees: arrayUnion(employeeEmail)
        });
      }
      onClose(); // Close modal after successful update
    } catch (error) {
      console.error("Failed to update access:", error);
    }
    setUpdating(false);
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-[#111522] rounded-xl border border-slate-700 w-full max-w-md overflow-hidden">
        
        <div className="flex items-center justify-between p-4 border-b border-slate-700 bg-slate-800/50">
          <div className="flex items-center gap-2">
            <Shield className="text-indigo-400" size={20} />
            <h2 className="text-white font-bold">Grant Deal Access</h2>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white">
            <X size={20} />
          </button>
        </div>

        <div className="p-4 max-h-[400px] overflow-y-auto">
          {loading ? (
            <div className="flex justify-center p-8"><Loader2 className="animate-spin text-indigo-500" /></div>
          ) : (
            <div className="space-y-3">
              {employees.map(emp => {
                const hasAccess = currentAssigned.includes(emp.email);
                return (
                  <div key={emp.id} className="flex items-center justify-between bg-[#1C2232] p-3 rounded-lg border border-slate-700/50">
                    <div>
                      <p className="text-white text-sm font-medium">{emp.name}</p>
                      <p className="text-slate-400 text-xs">{emp.email}</p>
                    </div>
                    <button
                      onClick={() => toggleAccess(emp.email, hasAccess)}
                      disabled={updating}
                      className={`text-xs font-bold px-3 py-1.5 rounded-md transition-colors ${
                        hasAccess 
                          ? 'bg-rose-500/10 text-rose-400 hover:bg-rose-500/20' 
                          : 'bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20'
                      }`}
                    >
                      {hasAccess ? 'Revoke' : 'Grant'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}