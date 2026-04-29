/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect } from 'react';
import { collection, onSnapshot, query, orderBy } from 'firebase/firestore';
import { onAuthStateChanged, User, signOut } from 'firebase/auth';
import { db, auth, signInWithGoogle } from './lib/firebase';
import { Employee } from './types';
import { Users, Clock, Plus, LogOut, Camera, LogIn, XCircle } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import PunchScreen from './components/PunchScreen';
import EmployeeManagement from './components/EmployeeManagement';
import { cn } from './lib/utils';

export default function App() {
  const [activeTab, setActiveTab] = useState<'punch' | 'admin'>('punch');
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);

  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (u) {
        // Simple admin check for demo: matching specific email or having a record in admins
        // In real app, we'd check against a specific document or role
        const adminEmail = "adrianors120891@gmail.com";
        setIsAdmin(u.email === adminEmail);
      } else {
        setIsAdmin(false);
      }
      setAuthLoading(false);
    });
    return () => unsubAuth();
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setEmployees([]);
      setLoading(false);
      return;
    }

    const q = query(collection(db, 'employees'), orderBy('name', 'asc'));
    const unsubscribe = onSnapshot(q, {
      next: (snapshot) => {
        const emps = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Employee));
        setEmployees(emps);
        setLoading(false);
      },
      error: (err) => {
        console.error("Employee Snapshot Error:", err);
        setError("Erro ao carregar dados do servidor. Verifique sua permissão.");
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, [user, authLoading]);

  if (authLoading || (loading && user)) {
    return (
      <div className="flex items-center justify-center h-screen bg-slate-50">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 border-4 border-black border-t-transparent rounded-full animate-spin"></div>
          <p className="font-mono text-xs uppercase tracking-widest text-slate-400">Iniciando PontoFace...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex items-center justify-center h-screen bg-slate-950 text-white p-8">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-[40px] p-10 text-center relative overflow-hidden">
          <div className="absolute top-0 left-0 w-full h-1 bg-emerald-500"></div>
          <div className="w-20 h-20 bg-emerald-500/10 rounded-3xl flex items-center justify-center mx-auto mb-8 border border-emerald-500/20">
            <Clock className="w-10 h-10 text-emerald-500" />
          </div>
          <h1 className="text-3xl font-bold mb-4 tracking-tighter">PontoFace</h1>
          <p className="text-slate-400 mb-10 leading-relaxed">Faça login com sua conta Google para acessar o sistema de registro de ponto.</p>
          <button 
            onClick={signInWithGoogle}
            className="w-full bg-white text-black py-5 rounded-[24px] font-bold text-lg flex items-center justify-center gap-3 hover:bg-slate-200 transition-all shadow-xl shadow-black/20"
          >
            <LogIn className="w-5 h-5" />
            Entrar com Google
          </button>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center h-screen bg-slate-950 text-white p-8">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-3xl p-8 text-center">
          <div className="w-16 h-16 bg-rose-500/20 rounded-full flex items-center justify-center mx-auto mb-6">
            <XCircle className="w-8 h-8 text-rose-500" />
          </div>
          <h1 className="text-2xl font-bold mb-4">Acesso Restrito</h1>
          <p className="text-slate-400 mb-8">{error}</p>
          <button 
            onClick={() => window.location.reload()}
            className="w-full bg-white text-black py-4 rounded-2xl font-bold"
          >
            Tentar Novamente
          </button>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen bg-slate-50">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 border-4 border-black border-t-transparent rounded-full animate-spin"></div>
          <p className="font-mono text-xs uppercase tracking-widest text-slate-400">Loading PontoFace...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 font-sans text-slate-200 flex flex-col md:flex-row">
      {/* Navigation Sidebar */}
      <nav className="w-full md:w-20 lg:w-64 bg-slate-950 border-b md:border-b-0 md:border-r border-slate-800 flex flex-col p-4 z-50">
        <div className="flex items-center gap-3 mb-8 px-2">
          <div className="w-10 h-10 bg-emerald-500 rounded-xl flex items-center justify-center shadow-lg shadow-emerald-500/20">
            <Clock className="text-slate-950 w-6 h-6" />
          </div>
          <span className="font-bold text-xl hidden lg:block tracking-tighter italic text-white">PONTOFACE</span>
        </div>

        <div className="flex md:flex-col gap-3 flex-1">
          <button
            onClick={() => setActiveTab('punch')}
            className={cn(
              "flex items-center gap-3 px-4 py-3 rounded-2xl transition-all duration-300",
              activeTab === 'punch' ? "bg-white text-slate-950 shadow-xl" : "text-slate-500 hover:text-slate-200 hover:bg-slate-900"
            )}
          >
            <Camera className="w-5 h-5 shrink-0" />
            <span className="hidden lg:block font-bold uppercase text-xs tracking-widest">Bater Ponto</span>
          </button>
          
          <button
            onClick={() => setActiveTab('admin')}
            className={cn(
              "flex items-center gap-3 px-4 py-3 rounded-2xl transition-all duration-300",
              activeTab === 'admin' ? "bg-white text-slate-950 shadow-xl" : "text-slate-500 hover:text-slate-200 hover:bg-slate-900"
            )}
          >
            <Users className="w-5 h-5 shrink-0" />
            <span className="hidden lg:block font-bold uppercase text-xs tracking-widest">Equipe</span>
          </button>
        </div>

        <div className="mt-auto hidden md:block px-2">
          <div className="p-4 bg-slate-900/50 border border-slate-800 rounded-[24px] flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <img src={user?.photoURL || ''} className="w-10 h-10 rounded-full border border-slate-700" alt={user?.displayName || 'User'} />
              <div className="hidden lg:block overflow-hidden">
                <p className="text-[10px] uppercase font-bold text-emerald-500 leading-none mb-1 tracking-widest">SESSÃO ATIVA</p>
                <p className="text-sm font-semibold text-white truncate max-w-[120px]">{user?.displayName || 'Usuário'}</p>
              </div>
            </div>
            <button 
              onClick={() => signOut(auth)}
              className="w-full py-2 bg-slate-800 hover:bg-rose-500/20 hover:text-rose-500 text-slate-400 rounded-xl transition-all text-[10px] font-bold uppercase tracking-widest flex items-center justify-center gap-2"
            >
              <LogOut className="w-3 h-3" /> Sair
            </button>
          </div>
        </div>
      </nav>

      {/* Main Content */}
      <main className="flex-1 overflow-auto bg-slate-950 relative custom-scrollbar">
        <AnimatePresence mode="wait">
          {activeTab === 'punch' ? (
            <motion.div
              key="punch"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="h-full"
            >
              <PunchScreen employees={employees} />
            </motion.div>
          ) : (
            <motion.div
              key="admin"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="h-full"
            >
              <EmployeeManagement employees={employees} isAdmin={isAdmin} />
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}
