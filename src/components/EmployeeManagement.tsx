import React, { useState, useRef, useEffect } from 'react';
import { collection, addDoc, deleteDoc, doc, serverTimestamp, updateDoc, query, where, limit, onSnapshot, orderBy, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError } from '../lib/firebase';
import { Employee, TimeEntry, SaturdaySchedule, OperationType, MedicalCertificate } from '../types';
import { Trash2, Camera, X, UserPlus, Clock as ClockIcon, Database, Lock, LogIn, ChevronRight, Edit3, Save, FileDown, Calendar, Eye, EyeOff, Plus, Users, CheckSquare, Square, FileText } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import Webcam from 'react-webcam';
import { formatDuration } from '../lib/utils';
import { format, startOfMinute, addDays, nextSaturday, isSameDay } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

import { GoogleGenAI, Type } from "@google/genai";

export default function EmployeeManagement({ employees, isAdmin }: { employees: Employee[], isAdmin: boolean }) {
  const [activeTab, setActiveTab] = useState<'employees' | 'schedule' | 'certificates'>('employees');
  const [schedules, setSchedules] = useState<SaturdaySchedule[]>([]);
  const [medicalCertificates, setMedicalCertificates] = useState<MedicalCertificate[]>([]);
  const [adminPassword, setAdminPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState<{ type: 'success' | 'error', msg: string } | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [loginUser, setLoginUser] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [loginError, setLoginError] = useState(false);

  const [isAddingSchedule, setIsAddingSchedule] = useState(false);
  const [selectedSaturday, setSelectedSaturday] = useState(format(nextSaturday(new Date()), 'yyyy-MM-dd'));
  const [scheduledEmployeeIds, setScheduledEmployeeIds] = useState<string[]>([]);
  const [scheduleNotes, setScheduleNotes] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [newName, setNewName] = useState('');
  const [newFunction, setNewFunction] = useState('');
  const [newCPF, setNewCPF] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [usePlaceholder, setUsePlaceholder] = useState(false);
  
  const [selectedDetails, setSelectedDetails] = useState<Employee | null>(null);
  const [editingHours, setEditingHours] = useState<number | null>(null);
  const [employeeEntries, setEmployeeEntries] = useState<TimeEntry[]>([]);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('');
  const [editType, setEditType] = useState<string>('');

  const [isAddingCertificate, setIsAddingCertificate] = useState(false);
  const [certEmployeeId, setCertEmployeeId] = useState('');
  const [certStartDate, setCertStartDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [certEndDate, setCertEndDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [certReason, setCertReason] = useState('');
  const [certPhoto, setCertPhoto] = useState<string | null>(null);

  const webcamRef = useRef<Webcam>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isScanningPDF, setIsScanningPDF] = useState(false);

  useEffect(() => {
    const q = query(
      collection(db, 'saturdaySchedules'),
      orderBy('date', 'asc')
    );
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const docs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as SaturdaySchedule));
      setSchedules(docs);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'saturdaySchedules');
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const q = query(
      collection(db, 'medicalCertificates'),
      orderBy('startDate', 'desc')
    );
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const docs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as MedicalCertificate));
      setMedicalCertificates(docs);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'medicalCertificates');
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (selectedDetails) {
      const q = query(
        collection(db, 'timeEntries'),
        where('employeeId', '==', selectedDetails.id),
        orderBy('timestamp', 'desc'),
        limit(50)
      );
      const unsubscribe = onSnapshot(q, (snapshot) => {
        const entries = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as TimeEntry));
        setEmployeeEntries(entries);
      }, (error) => {
        handleFirestoreError(error, OperationType.LIST, 'timeEntries');
      });
      return () => unsubscribe();
    }
  }, [selectedDetails]);

  const hashPassword = async (password: string) => {
    const encoder = new TextEncoder();
    const data = encoder.encode(password);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  };

  const updateAdminPassword = async () => {
    if (adminPassword !== confirmPassword) {
      setPasswordFeedback({ type: 'error', msg: 'As senhas não coincidem' });
      return;
    }
    if (adminPassword.length < 6) {
      setPasswordFeedback({ type: 'error', msg: 'A senha deve ter pelo menos 6 caracteres' });
      return;
    }

    setIsUpdatingPassword(true);
    try {
      const { auth } = await import('../lib/firebase');
      const currentUser = auth.currentUser;
      if (!currentUser) throw new Error("Usuário não autenticado");

      const hashedPassword = await hashPassword(adminPassword);
      await setDoc(doc(db, 'admins', currentUser.uid), {
        email: currentUser.email,
        passwordHash: hashedPassword
      }, { merge: true });

      setPasswordFeedback({ type: 'success', msg: 'Senha atualizada com sucesso!' });
      setAdminPassword('');
      setConfirmPassword('');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'admins');
      setPasswordFeedback({ type: 'error', msg: 'Erro ao atualizar senha' });
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (loginUser === 'ADM' && loginPass === '102498') {
      setIsAuthenticated(true);
      setLoginError(false);
    } else {
      setLoginError(true);
    }
  };

  if (!isAdmin) {
    return (
      <div className="h-full flex items-center justify-center p-8 bg-slate-950">
        <motion.div 
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-[40px] p-10 shadow-2xl relative overflow-hidden"
        >
          <div className="absolute top-0 left-0 w-full h-1 bg-rose-500 shadow-[0_0_15px_#f43f5e]"></div>
          
          <div className="text-center">
            <div className="w-16 h-16 bg-slate-800 rounded-2xl flex items-center justify-center mx-auto mb-6 border border-slate-700">
              <Lock className="w-8 h-8 text-rose-500" />
            </div>
            <h2 className="text-3xl font-bold text-white tracking-tighter">Acesso Restrito</h2>
            <p className="text-slate-400 text-sm mt-4 leading-relaxed font-medium">
              Apenas administradores autorizados de <b>PontoFace</b> podem acessar as configurações de equipe e escalas.
            </p>
            <p className="text-slate-600 text-[10px] uppercase font-bold mt-8 tracking-widest">
              Contate o suporte para permissões.
            </p>
          </div>
        </motion.div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="h-full flex items-center justify-center p-8 bg-slate-950">
        <motion.div 
          initial={{ opacity: 0, scale: 0.9, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-[40px] p-10 shadow-2xl relative overflow-hidden"
        >
          <div className="absolute top-0 left-0 w-full h-1 bg-emerald-500 shadow-[0_0_15px_#10b981]"></div>
          
          <div className="text-center mb-10">
            <div className="w-16 h-16 bg-slate-800 rounded-2xl flex items-center justify-center mx-auto mb-6 border border-slate-700">
              <Lock className="w-8 h-8 text-emerald-500" />
            </div>
            <h2 className="text-3xl font-bold text-white tracking-tighter">Área Restrita</h2>
            <p className="text-slate-500 text-sm mt-1 font-medium">Equipe PontoFace</p>
          </div>

          <form onSubmit={handleLogin} className="space-y-6">
            <div className="space-y-2">
              <label className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500 ml-1">Usuário de Acesso</label>
              <div className="relative">
                <input 
                  type="text"
                  value={loginUser}
                  onChange={(e) => setLoginUser(e.target.value)}
                  className="w-full px-6 py-4 bg-slate-950 rounded-2xl border border-slate-800 text-white focus:border-emerald-500/50 transition-all outline-none"
                  placeholder="Seu login..."
                  autoComplete="off"
                />
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500 ml-1">Senha Administrativa</label>
              <div className="relative">
                <input 
                  type="password"
                  value={loginPass}
                  onChange={(e) => setLoginPass(e.target.value)}
                  className="w-full px-6 py-4 bg-slate-950 rounded-2xl border border-slate-800 text-white focus:border-emerald-500/50 transition-all outline-none"
                  placeholder="••••••"
                />
              </div>
            </div>
            
            {loginError && (
              <motion.div 
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                className="bg-rose-500/10 border border-rose-500/20 py-3 px-4 rounded-xl text-rose-500 text-[10px] font-bold uppercase text-center tracking-widest"
              >
                Credenciais Inválidas
              </motion.div>
            )}

            <button 
              type="submit"
              className="w-full bg-emerald-500 hover:bg-emerald-400 text-emerald-950 py-5 rounded-[24px] font-bold text-lg shadow-2xl shadow-emerald-500/20 transition-all flex items-center justify-center gap-3 active:scale-95"
            >
              <LogIn className="w-5 h-5" />
              IDENTIFICAR
            </button>
          </form>
        </motion.div>
      </div>
    );
  }
  const handleSaveSchedule = async () => {
    if (scheduledEmployeeIds.length === 0) return;
    try {
      await setDoc(doc(db, 'saturdaySchedules', selectedSaturday), {
        date: selectedSaturday,
        employeeIds: scheduledEmployeeIds,
        authorized: true,
        notes: scheduleNotes,
        createdAt: serverTimestamp()
      });
      setIsAddingSchedule(false);
      setScheduledEmployeeIds([]);
      setScheduleNotes('');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'saturdaySchedules');
    }
  };

  const toggleScheduleVisibility = async (schedule: SaturdaySchedule) => {
    try {
      await updateDoc(doc(db, 'saturdaySchedules', schedule.id), {
        authorized: !schedule.authorized
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `saturdaySchedules/${schedule.id}`);
    }
  };

  const handleDeleteSchedule = async (id: string) => {
    if (!confirm('Excluir esta escala?')) return;
    try {
      await deleteDoc(doc(db, 'saturdaySchedules', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `saturdaySchedules/${id}`);
    }
  };

  const generateNextSaturdays = () => {
    // Basic automation: suggest next 4 saturdays with empty slots
    const next = nextSaturday(new Date());
    setSelectedSaturday(format(next, 'yyyy-MM-dd'));
    setIsAddingSchedule(true);
  };

  const handleSaveCertificate = async () => {
    if (!certEmployeeId || !certStartDate || !certEndDate) return;
    try {
      await addDoc(collection(db, 'medicalCertificates'), {
        employeeId: certEmployeeId,
        startDate: certStartDate,
        endDate: certEndDate,
        reason: certReason,
        photoUrl: certPhoto,
        createdAt: serverTimestamp()
      });
      setIsAddingCertificate(false);
      setCertEmployeeId('');
      setCertReason('');
      setCertPhoto(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'medicalCertificates');
    }
  };

  const handlePDFUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.type !== 'application/pdf') {
      alert('Por favor, envie um arquivo PDF.');
      return;
    }

    setIsScanningPDF(true);
    try {
      const reader = new FileReader();
      const filePromise = new Promise<string>((resolve) => {
        reader.onload = () => resolve((reader.result as string).split(',')[1]);
      });
      reader.readAsDataURL(file);
      const base64 = await filePromise;
      
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      const employeesList = employees.map(e => `${e.name} (ID: ${e.id})`).join(', ');

      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: {
          parts: [
            { inlineData: { data: base64, mimeType: "application/pdf" } },
            { text: `Analise este atestado médico e extraia os dados. 
            Você deve encontrar o funcionário na seguinte lista: ${employeesList}. 
            Retorne o ID do funcionário que mais se aproxima do nome no atestado.
            Datas devem estar no formato YYYY-MM-DD.
            Extraia o motivo ou CID se disponível.
            Retorne um JSON puro.` }
          ]
        },
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              employeeId: { type: Type.STRING, description: "ID do funcionário da lista" },
              startDate: { type: Type.STRING, description: "Data de início YYYY-MM-DD" },
              endDate: { type: Type.STRING, description: "Data de término YYYY-MM-DD" },
              reason: { type: Type.STRING, description: "Motivo ou CID" }
            },
            required: ["employeeId", "startDate", "endDate"]
          }
        }
      });

      const data = JSON.parse(response.text);
      if (data.employeeId) setCertEmployeeId(data.employeeId);
      if (data.startDate) setCertStartDate(data.startDate);
      if (data.endDate) setCertEndDate(data.endDate);
      if (data.reason) setCertReason(data.reason);
      
    } catch (error) {
      console.error("Erro ao processar PDF:", error);
      alert("Falha ao ler o PDF. Tente preencher manualmente.");
    } finally {
      setIsScanningPDF(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDeleteCertificate = async (id: string) => {
    if (!confirm('Excluir este atestado?')) return;
    try {
      await deleteDoc(doc(db, 'medicalCertificates', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `medicalCertificates/${id}`);
    }
  };

  const handleDeleteEntry = async (entryId: string) => {
    try {
      await deleteDoc(doc(db, 'timeEntries', entryId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `timeEntries/${entryId}`);
    }
  };

  const startEditingEntry = (entry: TimeEntry) => {
    const date = entry.timestamp?.toDate ? entry.timestamp.toDate() : new Date();
    setEditDate(format(date, 'yyyy-MM-dd'));
    setEditTime(format(date, 'HH:mm'));
    setEditType(entry.type);
    setEditingEntryId(entry.id);
  };

  const handleSaveEntry = async (entryId: string) => {
    try {
      const [year, month, day] = editDate.split('-').map(Number);
      const [hour, minute] = editTime.split(':').map(Number);
      const newDate = new Date(year, month - 1, day, hour, minute);
      
      await updateDoc(doc(db, 'timeEntries', entryId), {
        timestamp: newDate,
        type: editType
      });
      setEditingEntryId(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `timeEntries/${entryId}`);
    }
  };

  const updateEmployeeHours = async () => {
    if (!selectedDetails || editingHours === null) return;
    try {
      await updateDoc(doc(db, 'employees', selectedDetails.id), {
        totalHours: editingHours
      });
      setSelectedDetails({ ...selectedDetails, totalHours: editingHours });
      setEditingHours(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `employees/${selectedDetails.id}`);
    }
  };

  const generatePDF = () => {
    if (!selectedDetails) return;
    
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.width;
    
    // Header
    doc.setFontSize(22);
    doc.setTextColor(16, 185, 129); // emerald-500
    doc.text("RELATÓRIO DE PONTO", pageWidth / 2, 20, { align: 'center' });
    
    doc.setFontSize(10);
    doc.setTextColor(100);
    doc.text(`Gerado em: ${format(new Date(), "dd/MM/yyyy HH:mm")}`, pageWidth / 2, 27, { align: 'center' });
    
    // Employee Info
    doc.setDrawColor(230);
    doc.line(20, 35, pageWidth - 20, 35);
    
    doc.setFontSize(12);
    doc.setTextColor(0);
    doc.setFont("helvetica", "bold");
    doc.text("DADOS DO COLABORADOR", 20, 45);
    
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.text(`Nome: ${selectedDetails.name}`, 20, 52);
    doc.text(`Função: ${selectedDetails.function}`, 20, 58);
    doc.text(`CPF: ${selectedDetails.cpf}`, 20, 64);
    doc.text(`Total de Horas: ${formatDuration(selectedDetails.totalHours)}`, 20, 70);
    
    // History Table
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text("HISTÓRICO DE REGISTROS", 20, 85);
    
    const tableData = employeeEntries.map(entry => [
      entry.timestamp?.toDate ? format(entry.timestamp.toDate(), "dd/MM/yyyy") : '--',
      entry.timestamp?.toDate ? format(entry.timestamp.toDate(), "HH:mm") : '--',
      entry.type === 'in' ? 'Entrada' : 
      entry.type === 'lunch_out' ? 'Saída Almoço' :
      entry.type === 'lunch_in' ? 'Retorno Almoço' : 'Saída',
      'Verificado'
    ]);
    
    autoTable(doc, {
      startY: 90,
      head: [['Data', 'Hora', 'Tipo', 'Status']],
      body: tableData,
      theme: 'striped',
      headStyles: { fillColor: [16, 185, 129] },
      margin: { left: 20, right: 20 }
    });
    
    doc.save(`Relatorio_${selectedDetails.name.replace(/\s+/g, '_')}.pdf`);
  };

  const capture = () => {
    if (usePlaceholder) {
      setPhoto("https://images.unsplash.com/photo-1500648767791-00dcc994a43e?q=80&w=256&h=256&auto=format&fit=crop");
      return;
    }
    const imageSrc = webcamRef.current?.getScreenshot();
    if (imageSrc) setPhoto(imageSrc);
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName || !newFunction || !newCPF || !photo) return;

    try {
      await addDoc(collection(db, 'employees'), {
        name: newName,
        function: newFunction,
        cpf: newCPF,
        photoUrl: photo,
        totalHours: 0,
        createdAt: serverTimestamp(),
      });
      setIsAdding(false);
      setNewName('');
      setNewFunction('');
      setNewCPF('');
      setPhoto(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'employees');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'employees', id));
      setDeletingId(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `employees/${id}`);
    }
  };

  const seedData = async () => {
    const samples = [
      { name: 'Adriano Silva', function: 'Diretor Geral', cpf: '123.456.789-00', photoUrl: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?q=80&w=256&h=256&auto=format&fit=crop', totalHours: 160 },
      { name: 'Maria Souza', function: 'RH Manager', cpf: '987.654.321-11', photoUrl: 'https://images.unsplash.com/photo-1438761681033-6461ffad8d80?q=80&w=256&h=256&auto=format&fit=crop', totalHours: 152 }
    ];
    for (const s of samples) {
      await addDoc(collection(db, 'employees'), s);
    }
  };

  return (
    <div className="p-8 max-w-7xl mx-auto h-full flex flex-col">
      <div className="flex justify-between items-end mb-10">
        <div>
          <div className="flex gap-4 mb-4">
             <button 
               onClick={() => setActiveTab('employees')}
               className={`text-[10px] uppercase font-bold tracking-[0.2em] px-4 py-2 rounded-xl transition-all ${activeTab === 'employees' ? 'bg-emerald-500 text-emerald-950 shadow-lg shadow-emerald-500/20' : 'text-slate-500 hover:text-white'}`}
             >
               <div className="flex items-center gap-2">
                 <Users className="w-3 h-3" /> Equipe
               </div>
             </button>
             <button 
               onClick={() => setActiveTab('schedule')}
               className={`text-[10px] uppercase font-bold tracking-[0.2em] px-4 py-2 rounded-xl transition-all ${activeTab === 'schedule' ? 'bg-emerald-500 text-emerald-950 shadow-lg shadow-emerald-500/20' : 'text-slate-500 hover:text-white'}`}
             >
               <div className="flex items-center gap-2">
                 <Calendar className="w-3 h-3" /> Escala Sábado
               </div>
             </button>
             <button 
               onClick={() => setActiveTab('certificates')}
               className={`text-[10px] uppercase font-bold tracking-[0.2em] px-4 py-2 rounded-xl transition-all ${activeTab === 'certificates' ? 'bg-emerald-500 text-emerald-950 shadow-lg shadow-emerald-500/20' : 'text-slate-500 hover:text-white'}`}
             >
               <div className="flex items-center gap-2">
                 <FileText className="w-3 h-3" /> Atestados
               </div>
             </button>
          </div>
          <h1 className="text-4xl font-bold text-white tracking-tighter mb-2">
            {activeTab === 'employees' ? 'Diretório de Equipe' : activeTab === 'schedule' ? 'Escala de Sábado' : 'Atestados Médicos'}
          </h1>
          <p className="text-slate-500 font-medium text-sm">
            {activeTab === 'employees' ? 'Gerencie o diretório de biometria facial e banco de horas.' : activeTab === 'schedule' ? 'Organize os plantões de fim de weekend.' : 'Registre e gerencie as ausências justificadas da equipe.'}
          </p>
        </div>
        <div className="flex gap-3">
          {activeTab === 'employees' ? (
            <>
              {employees.length === 0 && (
                <button
                  onClick={seedData}
                  className="bg-slate-800 hover:bg-slate-700 text-white px-6 py-4 rounded-[20px] flex items-center gap-3 transition-all font-bold"
                >
                  <Database className="w-5 h-5" />
                  Gerar Dados Teste
                </button>
              )}
              <button
                onClick={() => setIsAdding(true)}
                className="bg-emerald-500 hover:bg-emerald-400 text-emerald-950 px-8 py-4 rounded-[20px] flex items-center gap-3 transition-all font-bold shadow-xl shadow-emerald-500/15"
              >
                <UserPlus className="w-5 h-5" />
                Novo Colaborador
              </button>
            </>
          ) : activeTab === 'schedule' ? (
            <button
              onClick={generateNextSaturdays}
              className="bg-emerald-500 hover:bg-emerald-400 text-emerald-950 px-8 py-4 rounded-[20px] flex items-center gap-3 transition-all font-bold shadow-xl shadow-emerald-500/15"
            >
              <Plus className="w-5 h-5" />
              Agendar Sábado
            </button>
          ) : (
            <button
              onClick={() => setIsAddingCertificate(true)}
              className="bg-emerald-500 hover:bg-emerald-400 text-emerald-950 px-8 py-4 rounded-[20px] flex items-center gap-3 transition-all font-bold shadow-xl shadow-emerald-500/15"
            >
              <Plus className="w-5 h-5" />
              Lançar Atestado
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto custom-scrollbar md:pr-4">
        {activeTab === 'employees' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {employees.map((emp) => (
              <div key={emp.id} className="bg-slate-900 border border-slate-800 rounded-[32px] overflow-hidden group hover:border-emerald-500/30 transition-all duration-500 shadow-xl shadow-black/20 relative">
                <div 
                  className="aspect-[4/5] bg-slate-950 relative overflow-hidden cursor-pointer"
                  onClick={() => setSelectedDetails(emp)}
                >
                  <img src={emp.photoUrl} className="w-full h-full object-cover grayscale brightness-90 group-hover:grayscale-0 group-hover:scale-105 transition-all duration-700" alt={emp.name} />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/20 to-transparent opacity-80 group-hover:opacity-40 transition-opacity"></div>
                  
                  <div className="absolute bottom-6 left-6 right-6">
                    <p className="text-emerald-500 text-[10px] font-bold uppercase tracking-[0.2em] mb-1">{emp.function}</p>
                    <h3 className="font-bold text-xl text-white tracking-tight leading-tight">{emp.name}</h3>
                    <p className="text-slate-400 text-[10px] font-mono mt-1 opacity-60">CPF: {emp.cpf}</p>
                  </div>

                  <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/40 backdrop-blur-[2px]">
                     <div className="bg-white text-black px-4 py-2 rounded-full font-bold text-[10px] uppercase tracking-widest flex items-center gap-2">
                        Ver Relatório <ChevronRight className="w-3 h-3" />
                     </div>
                  </div>
                </div>

                {/* Independent Delete Button */}
                <div className="absolute top-4 right-4 z-20">
                   {deletingId === emp.id ? (
                     <div className="flex items-center gap-2 bg-rose-500 rounded-2xl p-1 shadow-xl">
                        <button 
                          onClick={() => handleDelete(emp.id)}
                          className="bg-white text-rose-500 px-3 py-2 rounded-xl text-[8px] font-bold uppercase hover:bg-slate-100 transition-all"
                        >
                          Confirmar
                        </button>
                        <button 
                          onClick={() => setDeletingId(null)}
                          className="text-white p-2 hover:bg-rose-600 rounded-xl transition-all"
                        >
                          <X className="w-4 h-4" />
                        </button>
                     </div>
                   ) : (
                     <button 
                      onClick={() => setDeletingId(emp.id)}
                      className="bg-slate-900/60 backdrop-blur-md text-white/50 hover:text-rose-400 p-3 rounded-2xl border border-white/5 transition-all"
                     >
                       <Trash2 className="w-5 h-5" />
                     </button>
                   )}
                </div>

                <div className="p-6">
                  <div className="flex items-center justify-between">
                     <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-2xl bg-slate-800 flex items-center justify-center border border-slate-700">
                           <ClockIcon className="w-5 h-5 text-emerald-500" />
                        </div>
                        <div>
                          <p className="text-[10px] uppercase font-bold text-slate-500 leading-none mb-1">Banco de Horas</p>
                          <p className="text-sm font-bold text-white">{formatDuration(emp.totalHours)}</p>
                        </div>
                     </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : activeTab === 'schedule' ? (
          <div className="space-y-6">
             {schedules.length === 0 ? (
               <div className="bg-slate-900/50 border border-slate-800 rounded-[40px] p-20 text-center">
                 <Calendar className="w-16 h-16 text-slate-700 mx-auto mb-6 opacity-20" />
                 <h3 className="text-xl font-bold text-slate-500 uppercase tracking-widest">Nenhuma escala definida</h3>
                 <p className="text-slate-600 mt-2">Clique em 'Agendar Sábado' para começar.</p>
               </div>
             ) : (
               <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                 {schedules.map((schedule) => (
                   <div key={schedule.id} className="bg-slate-900 border border-slate-800 rounded-[40px] p-8 relative overflow-hidden group">
                     {!schedule.authorized && (
                       <div className="absolute top-0 right-0 bg-rose-500 text-rose-950 px-4 py-1 text-[10px] font-bold uppercase tracking-widest rounded-bl-2xl">
                         Privado (ADM)
                       </div>
                     )}
                     <div className="flex justify-between items-start mb-6">
                        <div className="flex items-center gap-4">
                           <div className="w-14 h-14 bg-emerald-500/10 rounded-3xl flex items-center justify-center border border-emerald-500/20">
                             <Calendar className="w-7 h-7 text-emerald-500" />
                           </div>
                           <div>
                             <h3 className="text-2xl font-bold text-white tracking-tighter">
                               {format(new Date(schedule.date + 'T12:00:00'), "dd 'de' MMMM", { locale: ptBR })}
                             </h3>
                             <p className="text-slate-500 text-xs font-medium">Sábado Letivo</p>
                           </div>
                        </div>
                        <div className="flex gap-2">
                           <button 
                             onClick={() => toggleScheduleVisibility(schedule)}
                             className={`p-3 rounded-2xl transition-all ${schedule.authorized ? 'bg-slate-800 text-slate-400 hover:text-white' : 'bg-rose-500/20 text-rose-500'}`}
                             title={schedule.authorized ? "Ocultar do Painel" : "Mostrar no Painel"}
                           >
                             {schedule.authorized ? <Eye className="w-5 h-5" /> : <EyeOff className="w-5 h-5" />}
                           </button>
                           <button 
                             onClick={() => handleDeleteSchedule(schedule.id)}
                             className="p-3 bg-slate-800 text-slate-400 hover:text-rose-500 rounded-2xl transition-all"
                           >
                              <Trash2 className="w-5 h-5" />
                           </button>
                        </div>
                     </div>

                     <div className="space-y-3 mb-8">
                        <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500 ml-1">Equipe Escalada</p>
                        <div className="flex flex-wrap gap-2">
                           {schedule.employeeIds.map(id => {
                             const emp = employees.find(e => e.id === id);
                             if (!emp) return null;
                             return (
                               <div key={id} className="flex items-center gap-2 bg-slate-950 border border-slate-800 pl-2 pr-4 py-2 rounded-2xl">
                                 <img src={emp.photoUrl} className="w-6 h-6 rounded-full object-cover" />
                                 <span className="text-[10px] font-bold text-white">{emp.name}</span>
                               </div>
                             );
                           })}
                        </div>
                     </div>

                     {schedule.notes && (
                       <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 italic text-[10px] text-slate-500">
                         "{schedule.notes}"
                       </div>
                     )}
                   </div>
                 ))}
               </div>
             )}
          </div>
        ) : (
          <div className="space-y-6">
             {medicalCertificates.length === 0 ? (
               <div className="bg-slate-900/50 border border-slate-800 rounded-[40px] p-20 text-center">
                 <FileText className="w-16 h-16 text-slate-700 mx-auto mb-6 opacity-20" />
                 <h3 className="text-xl font-bold text-slate-500 uppercase tracking-widest">Nenhum atestado registrado</h3>
                 <p className="text-slate-600 mt-2">Os atestados lançados aparecerão aqui.</p>
               </div>
             ) : (
               <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                 {medicalCertificates.map((cert) => {
                   const emp = employees.find(e => e.id === cert.employeeId);
                   return (
                     <div key={cert.id} className="bg-slate-900 border border-slate-800 rounded-[32px] p-6 relative overflow-hidden group hover:border-emerald-500/30 transition-all">
                       <div className="flex items-center gap-4 mb-6">
                         <div className="w-14 h-14 rounded-2xl overflow-hidden bg-slate-800 border border-slate-700">
                           {emp ? <img src={emp.photoUrl} className="w-full h-full object-cover" /> : <Users className="w-full h-full p-3 text-slate-700" />}
                         </div>
                         <div>
                           <h4 className="text-white font-bold tracking-tight">{emp?.name || 'Funcionário Excluído'}</h4>
                           <p className="text-emerald-500 text-[10px] font-bold uppercase tracking-widest">{emp?.function}</p>
                         </div>
                         <button 
                           onClick={() => handleDeleteCertificate(cert.id)}
                           className="ml-auto p-2 text-slate-500 hover:text-rose-500 transition-colors"
                         >
                           <Trash2 className="w-4 h-4" />
                         </button>
                       </div>

                       <div className="space-y-4">
                         <div className="flex gap-4">
                           <div className="flex-1 bg-slate-950 p-3 rounded-2xl border border-slate-800">
                             <p className="text-[8px] font-bold uppercase text-slate-500 mb-1">Início</p>
                             <p className="text-xs text-white font-mono">{format(new Date(cert.startDate + 'T12:00:00'), 'dd/MM/yyyy')}</p>
                           </div>
                           <div className="flex-1 bg-slate-950 p-3 rounded-2xl border border-slate-800">
                             <p className="text-[8px] font-bold uppercase text-slate-500 mb-1">Fim</p>
                             <p className="text-xs text-white font-mono">{format(new Date(cert.endDate + 'T12:00:00'), 'dd/MM/yyyy')}</p>
                           </div>
                         </div>

                         {cert.reason && (
                           <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800">
                             <p className="text-[8px] font-bold uppercase text-slate-500 mb-1">Motivo / CID</p>
                             <p className="text-xs text-slate-300 italic">"{cert.reason}"</p>
                           </div>
                         )}

                         {cert.photoUrl && (
                           <div className="mt-4 rounded-2xl overflow-hidden border border-slate-800 max-h-32 group-hover:max-h-64 transition-all duration-500">
                              <img src={cert.photoUrl} className="w-full object-cover" alt="Atestado" />
                           </div>
                         )}
                       </div>
                     </div>
                   );
                 })}
               </div>
             )}
          </div>
        )}
      </div>

      {/* Employee Detail Modal */}
        <AnimatePresence>
          {selectedDetails && (
            <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 md:p-8">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setSelectedDetails(null)}
                className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm"
              />
              <motion.div
                initial={{ opacity: 0, scale: 0.9, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.9, y: 20 }}
                className="bg-slate-900 border border-slate-800 w-full max-w-4xl rounded-[40px] shadow-2xl relative overflow-hidden flex flex-col md:flex-row max-h-[90vh]"
              >
                <div className="absolute top-6 right-6 z-10 flex gap-2">
                  <button
                    onClick={generatePDF}
                    className="bg-emerald-500/10 text-emerald-500 p-3 rounded-2xl hover:bg-emerald-500 hover:text-white transition-all flex items-center gap-2 font-bold text-xs"
                    title="Baixar Relatório PDF"
                  >
                    <FileDown className="w-5 h-5" />
                    <span className="hidden md:inline">PDF</span>
                  </button>
                  <button
                    onClick={() => setSelectedDetails(null)}
                    className="bg-black/40 text-white p-3 rounded-2xl hover:bg-black transition-all"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Left: Info */}
                <div className="w-full md:w-1/2 bg-slate-950 p-10 border-b md:border-b-0 md:border-r border-slate-800 overflow-y-auto custom-scrollbar">
                  <div className="aspect-square rounded-3xl overflow-hidden mb-8 border border-slate-800 shadow-2xl">
                    <img src={selectedDetails.photoUrl} className="w-full h-full object-cover" />
                  </div>
                  <div className="space-y-6">
                    <div>
                      <p className="text-emerald-500 text-[10px] font-bold uppercase tracking-[0.2em] mb-1">{selectedDetails.function}</p>
                      <h2 className="text-2xl font-bold text-white tracking-tight">{selectedDetails.name}</h2>
                      <p className="text-slate-400 text-xs font-mono mt-1 opacity-60">CPF: {selectedDetails.cpf}</p>
                    </div>

                    <div className="p-6 bg-slate-900 rounded-3xl border border-slate-800">
                       <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500 mb-2">Banco de Horas</p>
                        <div className="flex items-center justify-between">
                          <div className="text-2xl font-bold text-white font-mono tracking-tighter tabular-nums">
                             {formatDuration(selectedDetails.totalHours)}
                          </div>
                          <button 
                            onClick={() => setEditingHours(selectedDetails.totalHours)}
                            className="p-2 bg-slate-800 hover:bg-slate-700 rounded-xl text-slate-400 hover:text-white transition-all"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                        </div>
                        <p className="text-[9px] text-slate-600 font-medium mt-2">
                          *Intervalos de almoço são descontados automaticamente com base nos registros de Saída/Retorno.
                        </p>
                       
                       {editingHours !== null && (
                         <motion.div 
                           initial={{ opacity: 0, height: 0 }}
                           animate={{ opacity: 1, height: 'auto' }}
                           className="mt-6 space-y-4 pt-6 border-t border-slate-800"
                         >
                            <label className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500 ml-1">Editar Minutos Totais</label>
                            <div className="flex gap-2">
                              <input 
                                type="number"
                                value={editingHours}
                                onChange={(e) => setEditingHours(Number(e.target.value))}
                                className="flex-1 bg-slate-950 border border-slate-800 px-4 py-2 rounded-xl text-white outline-none focus:border-emerald-500/50 transition-all font-mono"
                              />
                              <button 
                                onClick={updateEmployeeHours}
                                className="bg-emerald-500 text-emerald-950 p-2 rounded-xl hover:bg-emerald-400 transition-all shadow-lg"
                              >
                                <Save className="w-5 h-5" />
                              </button>
                            </div>
                            <p className="text-[9px] text-slate-600 font-medium">Nota: 60 min = 1h. Altere com cautela.</p>
                         </motion.div>
                       )}
                    </div>
                  </div>
                </div>

                {/* Right: History */}
                <div className="flex-1 p-10 flex flex-col overflow-hidden bg-slate-900/50">
                  <h3 className="text-sm font-bold text-white uppercase tracking-[0.2em] mb-6 flex items-center gap-3">
                    <ClockIcon className="w-4 h-4 text-emerald-500" />
                    Histórico Recente
                  </h3>
                  
                  <div className="flex-1 overflow-y-auto space-y-3 pr-2 custom-scrollbar">
                    {employeeEntries.length === 0 ? (
                      <div className="h-full flex flex-col items-center justify-center opacity-20 text-center p-12">
                        <Database className="w-12 h-12 mb-4" />
                        <p className="font-bold uppercase tracking-widest text-[10px]">Sem registros encontrados</p>
                      </div>
                    ) : (
                      employeeEntries.map((entry) => (
                        <div key={entry.id} className="bg-slate-950 p-4 rounded-2xl border border-slate-800 flex flex-col gap-4 hover:border-slate-700 transition-all">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-4">
                              <div className={`w-2 h-2 rounded-full ${
                                entry.type === 'in' ? 'bg-emerald-500 shadow-[0_0_8px_#10b981]' : 
                                entry.type === 'out' ? 'bg-amber-500 shadow-[0_0_8px_#f59e0b]' :
                                entry.type === 'lunch_out' || entry.type === 'lunch_in' ? 'bg-indigo-500 shadow-[0_0_8px_#6366f1]' :
                                'bg-slate-500'
                              }`}></div>
                              <div>
                                 <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
                                    {entry.type === 'in' ? 'Entrada' : 
                                     entry.type === 'lunch_out' ? 'Almoço' :
                                     entry.type === 'lunch_in' ? 'Retorno' : 'Saída'}
                                 </p>
                                 <p className="text-xs text-white font-medium">
                                    {entry.timestamp?.toDate ? format(entry.timestamp.toDate(), "dd/MM/yyyy") : '--/--/----'}
                                 </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                               <div className="text-right mr-2">
                                  <p className="text-xs font-mono text-white font-bold">{entry.timestamp?.toDate ? format(entry.timestamp.toDate(), "HH:mm") : '--:--'}</p>
                                  <p className="text-[9px] text-slate-600 font-bold uppercase">Verificado</p>
                               </div>
                               <div className="flex gap-1">
                                 <button 
                                   onClick={() => startEditingEntry(entry)}
                                   className="p-2 hover:bg-slate-800 rounded-lg text-slate-500 hover:text-white transition-all"
                                 >
                                    <Edit3 className="w-3.5 h-3.5" />
                                 </button>
                                 <button 
                                   onClick={() => handleDeleteEntry(entry.id)}
                                   className="p-2 hover:bg-slate-800 rounded-lg text-slate-500 hover:text-rose-500 transition-all"
                                 >
                                    <Trash2 className="w-3.5 h-3.5" />
                                 </button>
                               </div>
                            </div>
                          </div>

                          {editingEntryId === entry.id && (
                            <motion.div 
                              initial={{ opacity: 0, height: 0 }}
                              animate={{ opacity: 1, height: 'auto' }}
                              className="pt-4 border-t border-slate-800 space-y-3"
                            >
                               <div className="grid grid-cols-2 gap-2">
                                  <div className="space-y-1">
                                     <label className="text-[8px] font-bold uppercase tracking-wider text-slate-600">Data</label>
                                     <input 
                                       type="date"
                                       value={editDate}
                                       onChange={(e) => setEditDate(e.target.value)}
                                       className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5 text-[10px] text-white outline-none focus:border-emerald-500/30"
                                     />
                                  </div>
                                  <div className="space-y-1">
                                     <label className="text-[8px] font-bold uppercase tracking-wider text-slate-600">Hora</label>
                                     <input 
                                       type="time"
                                       value={editTime}
                                       onChange={(e) => setEditTime(e.target.value)}
                                       className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5 text-[10px] text-white outline-none focus:border-emerald-500/30"
                                     />
                                  </div>
                               </div>
                               <div className="space-y-1">
                                  <label className="text-[8px] font-bold uppercase tracking-wider text-slate-600">Tipo</label>
                                  <select 
                                    value={editType}
                                    onChange={(e) => setEditType(e.target.value)}
                                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5 text-[10px] text-white outline-none focus:border-emerald-500/30"
                                  >
                                     <option value="in">Entrada</option>
                                     <option value="lunch_out">Saída Almoço</option>
                                     <option value="lunch_in">Retorno Almoço</option>
                                     <option value="out">Saída</option>
                                  </select>
                               </div>
                               <div className="flex gap-2 pt-2">
                                  <button 
                                    onClick={() => handleSaveEntry(entry.id)}
                                    className="flex-1 bg-emerald-500 text-emerald-950 py-2 rounded-lg font-bold text-[10px] uppercase shadow-lg hover:bg-emerald-400"
                                  >
                                     Salvar Alterações
                                  </button>
                                  <button 
                                    onClick={() => setEditingEntryId(null)}
                                    className="px-4 py-2 bg-slate-800 text-white rounded-lg font-bold text-[10px] uppercase"
                                  >
                                     Sair
                                  </button>
                               </div>
                            </motion.div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

      {isAdding && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xl z-[100] flex items-center justify-center p-6">
          <motion.div 
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            className="bg-slate-900 border border-slate-800 shadow-2xl rounded-[40px] w-full max-w-xl p-10 relative overflow-hidden"
          >
            <div className="flex justify-between items-center mb-10">
              <div>
                <h2 className="text-3xl font-bold text-white tracking-tighter">Novo Registro</h2>
                <p className="text-slate-500 text-sm mt-1">Configure o perfil e a foto de biometria.</p>
              </div>
              <button 
                onClick={() => setIsAdding(false)} 
                className="bg-slate-800/50 hover:bg-slate-800 p-3 rounded-2xl text-slate-400 transition-colors"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <form onSubmit={handleAdd} className="space-y-8">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div className="space-y-6">
                  <div className="space-y-2">
                    <label className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500 ml-1">Nome Completo</label>
                    <input
                      required
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      className="w-full px-6 py-4 bg-slate-950 rounded-2xl border border-slate-800 text-white focus:border-emerald-500/50 transition-all outline-none"
                      placeholder="Ex: Alan Turing"
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500 ml-1">Cargo / Função</label>
                    <input
                      required
                      value={newFunction}
                      onChange={(e) => setNewFunction(e.target.value)}
                      className="w-full px-6 py-4 bg-slate-950 rounded-2xl border border-slate-800 text-white focus:border-emerald-500/50 transition-all outline-none"
                      placeholder="Ex: Lead AI Engineer"
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500 ml-1">CPF</label>
                    <input
                      required
                      value={newCPF}
                      onChange={(e) => setNewCPF(e.target.value)}
                      className="w-full px-6 py-4 bg-slate-950 rounded-2xl border border-slate-800 text-white focus:border-emerald-500/50 transition-all outline-none"
                      placeholder="000.000.000-00"
                    />
                  </div>
                </div>

                <div className="space-y-6">
                  <div className="space-y-2">
                    <label className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500 ml-1">Mapeamento Facial</label>
                    <div className="flex items-center gap-2 mb-2">
                      <input 
                        type="checkbox" 
                        id="bypass-cam" 
                        checked={usePlaceholder} 
                        onChange={(e) => setUsePlaceholder(e.target.checked)}
                        className="accent-emerald-500"
                      />
                      <label htmlFor="bypass-cam" className="text-[10px] text-slate-400 font-bold uppercase cursor-pointer">Simular Câmera (Modo Teste)</label>
                    </div>
                    <div className="aspect-square bg-slate-950 rounded-[32px] overflow-hidden relative border border-slate-800 group/camera">
                      {!photo ? (
                        <div className="w-full h-full relative">
                          {usePlaceholder ? (
                            <div className="w-full h-full flex flex-col items-center justify-center bg-emerald-500/10 text-emerald-500 p-8 text-center">
                              <Camera className="w-12 h-12 mb-4 opacity-50" />
                              <p className="text-[10px] font-bold uppercase tracking-widest text-center">Modo Simulação<br/>(Sem Câmera)</p>
                            </div>
                          ) : (
                            <Webcam
                              audio={false}
                              ref={webcamRef}
                              screenshotFormat="image/jpeg"
                              videoConstraints={{ width: 640, height: 480, facingMode: "user" }}
                              className="w-full h-full object-cover grayscale contrast-125"
                              mirrored={true}
                              screenshotQuality={1}
                              forceScreenshotSourceSize={false}
                              imageSmoothing={true}
                              disablePictureInPicture={true}
                              onUserMedia={() => {}}
                              onUserMediaError={() => {}}
                            />
                          )}
                          <div className="absolute inset-x-8 top-1/2 -translate-y-1/2 aspect-square border border-emerald-500/20 rounded-full animate-pulse"></div>
                          <button
                            type="button"
                            onClick={capture}
                            className="absolute bottom-6 left-1/2 -translate-x-1/2 bg-white text-slate-950 p-5 rounded-full shadow-2xl hover:scale-110 active:scale-95 transition-all z-20"
                          >
                            <Camera className="w-8 h-8" />
                          </button>
                        </div>
                      ) : (
                        <div className="w-full h-full relative">
                          <img src={photo} className="w-full h-full object-cover" />
                          <div className="absolute inset-0 bg-emerald-500/10 mix-blend-overlay"></div>
                          <button
                            type="button"
                            onClick={() => setPhoto(null)}
                            className="absolute top-4 right-4 bg-black/60 backdrop-blur-md text-white p-3 rounded-2xl hover:bg-black transition-all"
                          >
                            <X className="w-5 h-5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={!photo || !newName || !newFunction || !newCPF}
                className="w-full bg-emerald-500 hover:bg-emerald-400 text-emerald-950 py-5 rounded-[24px] font-bold text-lg shadow-2xl shadow-emerald-500/20 transition-all disabled:opacity-30 disabled:grayscale"
              >
                AUTORIZAR ACESSO BIOMÉTRICO
              </button>
            </form>
          </motion.div>
        </div>
      )}

      {isAddingSchedule && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xl z-[100] flex items-center justify-center p-6">
          <motion.div 
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            className="bg-slate-900 border border-slate-800 shadow-2xl rounded-[40px] w-full max-w-xl p-10 relative overflow-hidden"
          >
            <div className="flex justify-between items-center mb-8">
              <div>
                <h2 className="text-3xl font-bold text-white tracking-tighter">Agendar Sábado</h2>
                <p className="text-slate-500 text-sm mt-1">Selecione o dia e os colaboradores.</p>
              </div>
              <button 
                onClick={() => setIsAddingSchedule(false)} 
                className="bg-slate-800/50 hover:bg-slate-800 p-3 rounded-2xl text-slate-400 transition-colors"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="space-y-6">
               <div className="space-y-2">
                 <label className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500 ml-1">Data do Sábado</label>
                 <input 
                   type="date"
                   value={selectedSaturday}
                   onChange={(e) => setSelectedSaturday(e.target.value)}
                   className="w-full px-6 py-4 bg-slate-950 rounded-2xl border border-slate-800 text-white focus:border-emerald-500/50 transition-all outline-none"
                 />
               </div>

               <div className="space-y-2">
                 <label className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500 ml-1">Colaboradores Escalados</label>
                 <div className="grid grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-2 custom-scrollbar">
                    {employees.map(emp => (
                      <button
                        key={emp.id}
                        onClick={() => {
                          setScheduledEmployeeIds(prev => 
                            prev.includes(emp.id) ? prev.filter(id => id !== emp.id) : [...prev, emp.id]
                          );
                        }}
                        className={`flex items-center gap-3 p-3 rounded-2xl border transition-all text-left ${
                          scheduledEmployeeIds.includes(emp.id) 
                          ? 'border-emerald-500/50 bg-emerald-500/10 text-white' 
                          : 'border-slate-800 bg-slate-950 text-slate-500 hover:border-slate-700'
                        }`}
                      >
                         {scheduledEmployeeIds.includes(emp.id) ? <CheckSquare className="w-4 h-4 text-emerald-500" /> : <Square className="w-4 h-4" />}
                         <div className="flex-1 overflow-hidden">
                           <p className="text-xs font-bold truncate">{emp.name}</p>
                           <p className="text-[9px] uppercase tracking-tighter opacity-50">{emp.function}</p>
                         </div>
                      </button>
                    ))}
                 </div>
               </div>

               <div className="space-y-2">
                 <label className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500 ml-1">Notas / Observações</label>
                 <textarea 
                   value={scheduleNotes}
                   onChange={(e) => setScheduleNotes(e.target.value)}
                   placeholder="Ex: Plantão especial para treinamento..."
                   className="w-full px-6 py-4 bg-slate-950 rounded-2xl border border-slate-800 text-white focus:border-emerald-500/50 transition-all outline-none min-h-[100px] resize-none"
                 />
               </div>

               <button
                 onClick={handleSaveSchedule}
                 disabled={scheduledEmployeeIds.length === 0}
                 className="w-full bg-emerald-500 hover:bg-emerald-400 text-emerald-950 py-5 rounded-[24px] font-bold text-lg shadow-2xl shadow-emerald-500/20 transition-all disabled:opacity-30"
               >
                 CONFIRMAR ESCALA
               </button>
            </div>
          </motion.div>
        </div>
      )}

      {isAddingCertificate && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xl z-[100] flex items-center justify-center p-6">
          <motion.div 
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            className="bg-slate-900 border border-slate-800 shadow-2xl rounded-[40px] w-full max-w-xl p-10 relative overflow-hidden flex flex-col max-h-[90vh]"
          >
            <div className="flex justify-between items-center mb-8 shrink-0">
              <div>
                <h2 className="text-3xl font-bold text-white tracking-tighter">Lançar Atestado</h2>
                <p className="text-slate-500 text-sm mt-1">Registre a ausência e anexe o comprovante.</p>
              </div>
              <button 
                onClick={() => setIsAddingCertificate(false)} 
                className="bg-slate-800/50 hover:bg-slate-800 p-3 rounded-2xl text-slate-400 transition-colors"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="space-y-6 overflow-y-auto pr-2 custom-scrollbar flex-1">
               <div className="bg-slate-950/50 border border-slate-800/50 rounded-3xl p-6 mb-2">
                 <div className="flex items-center justify-between mb-4">
                   <div className="flex items-center gap-3">
                     <div className="w-10 h-10 bg-emerald-500/10 rounded-xl flex items-center justify-center border border-emerald-500/20">
                       <Database className="w-5 h-5 text-emerald-500" />
                     </div>
                     <div>
                       <h4 className="text-xs font-bold text-white uppercase tracking-tight">Automação Inteligente</h4>
                       <p className="text-[9px] text-slate-500 font-medium">Carregue o PDF para preenchimento automático.</p>
                     </div>
                   </div>
                 </div>
                 <button 
                   onClick={() => fileInputRef.current?.click()}
                   disabled={isScanningPDF}
                   className="w-full bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded-2xl py-4 flex items-center justify-center gap-3 transition-all disabled:opacity-50 group"
                 >
                   {isScanningPDF ? (
                     <div className="w-5 h-5 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
                   ) : (
                     <FileText className="w-5 h-5 text-emerald-500 group-hover:scale-110 transition-transform" />
                   )}
                   <span className="text-[10px] font-bold uppercase tracking-widest text-slate-300">
                     {isScanningPDF ? 'Extraindo Dados...' : 'Selecionar Atestado em PDF'}
                   </span>
                 </button>
                 <input 
                   type="file" 
                   ref={fileInputRef} 
                   onChange={handlePDFUpload} 
                   accept="application/pdf" 
                   className="hidden" 
                 />
               </div>

               <div className="space-y-2">
                 <label className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500 ml-1">Colaborador</label>
                 <select 
                    value={certEmployeeId}
                    onChange={(e) => setCertEmployeeId(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-2xl px-6 py-4 text-white outline-none focus:border-emerald-500/50 transition-all font-medium"
                 >
                    <option value="">Selecione o funcionário...</option>
                    {employees.map(emp => (
                      <option key={emp.id} value={emp.id}>{emp.name} ({emp.function})</option>
                    ))}
                 </select>
               </div>

               <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500 ml-1">Data Início</label>
                    <input 
                      type="date"
                      value={certStartDate}
                      onChange={(e) => setCertStartDate(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-2xl px-6 py-4 text-white outline-none focus:border-emerald-500/50 transition-all font-mono"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500 ml-1">Data Fim</label>
                    <input 
                      type="date"
                      value={certEndDate}
                      onChange={(e) => setCertEndDate(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-2xl px-6 py-4 text-white outline-none focus:border-emerald-500/50 transition-all font-mono"
                    />
                  </div>
               </div>

               <div className="space-y-2">
                 <label className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500 ml-1">Motivo / CID / Observação</label>
                 <textarea 
                    value={certReason}
                    onChange={(e) => setCertReason(e.target.value)}
                    rows={3}
                    className="w-full bg-slate-950 border border-slate-800 rounded-2xl px-6 py-4 text-white outline-none focus:border-emerald-500/50 transition-all font-medium resize-none"
                    placeholder="Ex: Gripe forte, repouso 3 dias..."
                 />
               </div>

               <div className="space-y-2">
                  <label className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500 ml-1">Foto do Atestado (Opcional)</label>
                  <div className="aspect-video bg-slate-950 rounded-[32px] overflow-hidden relative border border-slate-800 group/cert-cam">
                    {!certPhoto ? (
                      <div className="w-full h-full relative">
                        <Webcam
                          audio={false}
                          ref={webcamRef}
                          screenshotFormat="image/jpeg"
                          className="w-full h-full object-cover grayscale brightness-75"
                          mirrored={true}
                          screenshotQuality={1}
                          forceScreenshotSourceSize={false}
                          imageSmoothing={true}
                          disablePictureInPicture={true}
                          onUserMedia={() => {}}
                          onUserMediaError={() => {}}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const img = webcamRef.current?.getScreenshot();
                            if (img) setCertPhoto(img);
                          }}
                          className="absolute bottom-6 left-1/2 -translate-x-1/2 bg-white text-slate-950 px-6 py-3 rounded-full shadow-2xl hover:scale-105 active:scale-95 transition-all font-bold text-[10px] uppercase tracking-widest z-20"
                        >
                          Capturar Documento
                        </button>
                      </div>
                    ) : (
                      <div className="w-full h-full relative">
                        <img src={certPhoto} className="w-full h-full object-cover" alt="Capture" />
                        <button
                          type="button"
                          onClick={() => setCertPhoto(null)}
                          className="absolute top-4 right-4 bg-black/60 backdrop-blur-md text-white p-3 rounded-2xl hover:bg-black transition-all"
                        >
                          <X className="w-5 h-5" />
                        </button>
                      </div>
                    )}
                  </div>
               </div>
            </div>

            <div className="mt-8 pt-8 border-t border-slate-800 shrink-0">
               <button 
                 onClick={handleSaveCertificate}
                 disabled={!certEmployeeId || !certStartDate || !certEndDate}
                 className="w-full bg-emerald-500 hover:bg-emerald-400 text-emerald-950 py-5 rounded-[24px] font-bold text-lg shadow-2xl shadow-emerald-500/20 transition-all disabled:opacity-30"
               >
                 REGISTRAR ATESTADO
               </button>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
}
