import { useState, useRef, useEffect } from 'react';
import { collection, addDoc, serverTimestamp, query, where, getDocs, limit, orderBy, onSnapshot, increment, doc, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError } from '../lib/firebase';
import { Employee, TimeEntry, SaturdaySchedule, OperationType } from '../types';
import { verifyFace } from '../services/gemini';
import Webcam from 'react-webcam';
import { Camera, CheckCircle2, XCircle, Clock as ClockIcon, Fingerprint, Search, Users, Calendar, Timer } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { cn, formatDuration, formatPreciseDuration } from '../lib/utils';

export default function PunchScreen({ employees }: { employees: Employee[] }) {
  const [selectedEmployee, setSelectedEmployee] = useState<Employee | null>(null);
  const [lastEntry, setLastEntry] = useState<TimeEntry | null>(null);
  const [step, setStep] = useState<'select' | 'scan' | 'result'>('select');
  const [isVerifying, setIsVerifying] = useState(false);
  const [verificationResult, setVerificationResult] = useState<{ success: boolean; message: string } | null>(null);
  const [recentEntries, setRecentEntries] = useState<TimeEntry[]>([]);
  const [upcomingSchedules, setUpcomingSchedules] = useState<SaturdaySchedule[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [currentTime, setCurrentTime] = useState(new Date());
  const [bypassCamera, setBypassCamera] = useState(false);
  
  const webcamRef = useRef<Webcam>(null);

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    const qEntries = query(collection(db, 'timeEntries'), orderBy('timestamp', 'desc'), limit(10));
    const unsubscribeEntries = onSnapshot(qEntries, (snapshot) => {
      const entries = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as TimeEntry));
      setRecentEntries(entries);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'timeEntries');
    });

    const today = format(new Date(), 'yyyy-MM-dd');
    const qSchedules = query(
      collection(db, 'saturdaySchedules'),
      where('authorized', '==', true),
      where('date', '>=', today),
      orderBy('date', 'asc'),
      limit(1)
    );
    const unsubscribeSchedules = onSnapshot(qSchedules, (snapshot) => {
      const schedules = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as SaturdaySchedule));
      setUpcomingSchedules(schedules);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'saturdaySchedules');
    });

    return () => {
      clearInterval(timer);
      unsubscribeEntries();
      unsubscribeSchedules();
    };
  }, []);

  // Fetch status of selected employee
  useEffect(() => {
    if (!selectedEmployee) {
      setLastEntry(null);
      return;
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const q = query(
      collection(db, 'timeEntries'),
      where('employeeId', '==', selectedEmployee.id),
      where('timestamp', '>=', today),
      orderBy('timestamp', 'desc'),
      limit(1)
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      if (!snapshot.empty) {
        setLastEntry({ id: snapshot.docs[0].id, ...snapshot.docs[0].data() } as TimeEntry);
      } else {
        setLastEntry(null);
      }
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'timeEntries');
    });

    return () => unsubscribe();
  }, [selectedEmployee]);

  const handlePunch = async () => {
    if (!selectedEmployee) return;
    
    setIsVerifying(true);
    let imageSrc = null;

    if (bypassCamera) {
      imageSrc = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="; // dummy
    } else if (webcamRef.current) {
      imageSrc = webcamRef.current.getScreenshot();
    }
    
    try {
      if (!imageSrc) throw new Error("Falha ao capturar imagem");

      let isMatch = true;
      let reason = "Confirmado via Bypass de Câmera";

      if (!bypassCamera) {
        const match = await verifyFace(selectedEmployee.photoUrl, imageSrc);
        isMatch = match.verified;
        reason = match.reason;
      }
      
      if (isMatch) {
        let punchType: 'in' | 'lunch_out' | 'lunch_in' | 'out' = 'in';
        
        if (lastEntry) {
          if (lastEntry.type === 'in') punchType = 'lunch_out';
          else if (lastEntry.type === 'lunch_out') punchType = 'lunch_in';
          else if (lastEntry.type === 'lunch_in') punchType = 'out';
          else {
            setVerificationResult({ success: false, message: "Todos os pontos de hoje já foram registrados." });
            setStep('result');
            return;
          }
        }

        const entryData = {
          employeeId: selectedEmployee.id,
          type: punchType,
          timestamp: serverTimestamp(),
          verificationPhoto: imageSrc,
          verified: true
        };
        await addDoc(collection(db, 'timeEntries'), entryData).catch(err => handleFirestoreError(err, OperationType.CREATE, 'timeEntries'));

        // Update total hours only on 'lunch_out' and 'out' using precise calculation
        if ((punchType === 'lunch_out' || punchType === 'out') && lastEntry) {
           const start = lastEntry.timestamp.toDate();
           const end = new Date();
           const diffMs = end.getTime() - start.getTime();
           // Using high precision for minutes stored (4 decimal places = 0.006 seconds precision)
           const diffMins = diffMs / 60000; 
           
           if (diffMins > 0) {
             await updateDoc(doc(db, 'employees', selectedEmployee.id), {
               totalHours: increment(Number(diffMins.toFixed(4)))
             }).catch(err => handleFirestoreError(err, OperationType.UPDATE, `employees/${selectedEmployee.id}`));
           }
        }

        const typeLabels: Record<string, string> = {
          in: 'Entrada',
          lunch_out: 'Saída Almoço',
          lunch_in: 'Retorno Almoço',
          out: 'Saída'
        };

        setVerificationResult({ success: true, message: `Ponto (${typeLabels[punchType]}) registrado com sucesso!` });
      } else {
        setVerificationResult({ success: false, message: `Reconhecimento negado: ${reason}` });
      }
      
      setStep('result');
    } catch (error) {
       console.error(error);
       setVerificationResult({ success: false, message: "Erro no processamento do sistema." });
       setStep('result');
    } finally {
      setIsVerifying(false);
    }
  };

  const filteredEmployees = employees.filter(e => 
    e.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    e.function.toLowerCase().includes(searchTerm.toLowerCase()) ||
    e.cpf.includes(searchTerm)
  );

  return (
    <div className="h-full w-full p-4 md:p-8 flex flex-col gap-6 overflow-hidden">
      {/* Header Info */}
      <div className="flex justify-between items-end">
        <div>
          <h1 className="text-4xl font-bold tracking-tighter text-white font-mono leading-none">
            {format(currentTime, "HH:mm:ss")}
          </h1>
          <p className="text-slate-500 font-bold uppercase text-[10px] tracking-[0.2em] mt-2">
            {format(currentTime, "EEEE, d 'DE' MMMM, yyyy", { locale: ptBR })}
          </p>
        </div>
        <div className="flex gap-4">
          <div className="hidden md:flex flex-col items-end">
             <span className="text-[10px] font-bold text-emerald-500 uppercase tracking-widest leading-none mb-1">Status do Sistema</span>
             <span className="text-xs font-semibold text-slate-300">Biometria Facial Online</span>
          </div>
          <div className="w-10 h-10 bg-slate-900 border border-slate-800 rounded-xl flex items-center justify-center text-emerald-500">
             <Fingerprint className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Bento Grid */}
      <div className="flex-1 grid grid-cols-1 md:grid-cols-4 md:grid-rows-3 gap-6 overflow-hidden">
        
        {/* Card 1: Selected Employee or Selection List */}
        <div className="col-span-1 row-span-1 bg-slate-900 border border-slate-800 rounded-[32px] p-6 flex flex-col items-center justify-center text-center relative overflow-hidden group">
          <AnimatePresence mode="wait">
            {!selectedEmployee ? (
              <motion.div
                key="no-selection"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="flex flex-col items-center"
              >
                <div className="w-16 h-16 bg-slate-800 rounded-full flex items-center justify-center mb-4 text-slate-500">
                  <Users className="w-8 h-8" />
                </div>
                <h2 className="text-white font-bold mb-1">Selecione-se</h2>
                <p className="text-slate-500 text-xs">Busque seu nome na lista principal</p>
              </motion.div>
            ) : (
              <motion.div
                key="selected"
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                className="flex flex-col items-center"
              >
                <div className="w-24 h-24 rounded-full border-4 border-emerald-500/50 p-1 mb-4 shadow-2xl shadow-emerald-500/20">
                  <img src={selectedEmployee.photoUrl} className="w-full h-full rounded-full object-cover" alt={selectedEmployee.name} />
                </div>
                <h2 className="text-white font-bold text-lg leading-tight">{selectedEmployee.name}</h2>
                <p className="text-emerald-500 text-[10px] font-bold uppercase tracking-widest mt-1">{selectedEmployee.function}</p>
                <p className="text-slate-500 text-[10px] font-mono mt-1">CPF: {selectedEmployee.cpf}</p>
                <button 
                  onClick={() => { setSelectedEmployee(null); setStep('select'); }}
                  className="mt-4 text-[10px] uppercase font-bold text-slate-500 hover:text-white transition-colors"
                >
                  Trocar Usuário
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Card 2: Main Interface (Scanner or List) */}
        <div className="col-span-1 md:col-span-2 md:row-span-2 bg-black border border-slate-800 rounded-[32px] overflow-hidden relative group shadow-2xl shadow-emerald-500/5">
          <AnimatePresence mode="wait">
            {step === 'select' ? (
              <motion.div 
                key="list"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="h-full flex flex-col"
              >
                <div className="p-6 border-b border-white/5 flex gap-4">
                  <div className="flex-1 relative">
                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-600 w-5 h-5" />
                    <input 
                      placeholder="Pesquisar por nome ou cargo..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-800 rounded-2xl py-3 pl-12 pr-4 text-white outline-none focus:border-emerald-500/50 focus:bg-slate-900/50 transition-all"
                    />
                  </div>
                </div>
                <div className="flex-1 overflow-y-auto p-6 custom-scrollbar">
                  <div className="grid grid-cols-2 gap-4">
                    {filteredEmployees.map(emp => (
                      <button
                        key={emp.id}
                        onClick={() => { setSelectedEmployee(emp); setStep('scan'); }}
                        className="group flex flex-col items-center p-4 rounded-3xl bg-slate-900/50 border border-slate-800 hover:border-emerald-500/30 hover:bg-slate-900 transition-all text-center"
                      >
                        <img src={emp.photoUrl} className="w-16 h-16 rounded-full object-cover mb-3 grayscale group-hover:grayscale-0 transition-all" />
                        <p className="font-bold text-sm text-slate-300 group-hover:text-white truncate w-full">{emp.name}</p>
                        <p className="text-[10px] font-mono text-slate-500 group-hover:text-emerald-500 transition-colors uppercase mt-1">{emp.cpf}</p>
                      </button>
                    ))}
                  </div>
                </div>
              </motion.div>
            ) : step === 'scan' ? (
              <motion.div 
                key="scanner"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="h-full relative flex flex-col"
              >
                <div className="scanning-overlay absolute inset-0 z-10 pointer-events-none"></div>
                <div className="animate-scan-line absolute left-0 right-0 h-[2px] bg-emerald-500 shadow-[0_0_15px_#10b981] z-20 pointer-events-none"></div>
                
                <div className="absolute top-6 left-6 z-30 flex items-center gap-4">
                  <div className="flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full bg-red-500 animate-pulse shadow-[0_0_8px_#ef4444]"></div>
                    <span className="text-[10px] font-mono font-bold text-white tracking-[0.2em] uppercase">Módulo Facial Ativo</span>
                  </div>
                  <div className="flex items-center gap-2 bg-black/40 backdrop-blur px-3 py-1 rounded-full border border-white/10">
                    <input 
                      type="checkbox" 
                      id="bypass-punch" 
                      checked={bypassCamera} 
                      onChange={(e) => setBypassCamera(e.target.checked)}
                      className="accent-emerald-500"
                    />
                    <label htmlFor="bypass-punch" className="text-[10px] text-white font-bold uppercase cursor-pointer">Bypass Câmera</label>
                  </div>
                </div>

                <div className="flex-1 bg-slate-950 flex items-center justify-center p-12">
                   <div className="relative w-full h-full max-w-sm aspect-square">
                      <div className="absolute inset-0 border-2 border-emerald-500/30 rounded-[48px]"></div>
                      <div className="absolute -inset-4 border border-emerald-500/10 rounded-[64px]"></div>
                      <div className="w-full h-full rounded-[48px] overflow-hidden bg-slate-900">
                        {bypassCamera ? (
                          <div className="w-full h-full flex flex-col items-center justify-center bg-emerald-500/10 text-emerald-500 p-8 text-center">
                            <Camera className="w-12 h-12 mb-4 opacity-50" />
                            <p className="text-[10px] font-bold uppercase tracking-widest">Simulação de Câmera Ativa</p>
                          </div>
                        ) : (
                          <Webcam
                            audio={false}
                            ref={webcamRef}
                            screenshotFormat="image/jpeg"
                            className="w-full h-full object-cover grayscale brightness-110"
                            mirrored={true}
                            screenshotQuality={0.9}
                            forceScreenshotSourceSize={false}
                            imageSmoothing={true}
                            disablePictureInPicture={true}
                            onUserMedia={() => {}}
                            onUserMediaError={() => {}}
                          />
                        )}
                      </div>
                      <div className="absolute bottom-6 left-1/2 -translate-x-1/2 w-max px-4 py-2 bg-black/60 backdrop-blur-md border border-white/10 rounded-full">
                         <span className="text-emerald-400 text-[10px] font-mono font-bold tracking-widest uppercase">Escaneando Biometria...</span>
                      </div>
                   </div>
                </div>

                <div className="p-8 border-t border-white/5 bg-slate-950 flex justify-between items-center">
                  <button 
                    disabled={isVerifying}
                    onClick={() => { setStep('select'); setSelectedEmployee(null); }}
                    className="text-slate-500 hover:text-white font-bold text-xs uppercase tracking-widest"
                  >
                    Cancelar
                  </button>
                  <button
                    disabled={isVerifying}
                    onClick={handlePunch}
                    className="px-10 py-4 bg-emerald-500 hover:bg-emerald-400 text-emerald-950 font-bold rounded-2xl shadow-xl shadow-emerald-500/20 transition-all flex items-center gap-3 disabled:opacity-50"
                  >
                    {isVerifying ? (
                      <div className="w-5 h-5 border-2 border-emerald-950 border-t-transparent rounded-full animate-spin"></div>
                    ) : (
                      <Camera className="w-5 h-5" />
                    )}
                    REGISTRAR PONTO
                  </button>
                </div>
              </motion.div>
            ) : (
              <motion.div 
                key="result"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                className={cn(
                  "h-full flex flex-col items-center justify-center p-12 text-center",
                  verificationResult?.success ? "bg-emerald-500/5" : "bg-rose-500/5"
                )}
              >
                {verificationResult?.success ? (
                  <CheckCircle2 className="w-24 h-24 text-emerald-500 mb-8" />
                ) : (
                  <XCircle className="w-24 h-24 text-rose-500 mb-8" />
                )}
                <h2 className="text-4xl font-bold text-white tracking-tighter mb-4">
                  {verificationResult?.success ? "Sucesso" : "Falha na Verificação"}
                </h2>
                <p className="max-w-xs text-slate-400 font-medium mb-10 leading-relaxed text-lg">
                  {verificationResult?.message}
                </p>
                <button
                  onClick={() => { setStep('select'); setSelectedEmployee(null); }}
                  className={cn(
                    "px-12 py-5 rounded-2xl font-bold transition-all shadow-2xl",
                    verificationResult?.success ? "bg-emerald-500 text-emerald-950 hover:bg-emerald-400" : "bg-rose-500 text-rose-100 hover:bg-rose-400"
                  )}
                >
                  CONTINUAR
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Card 3: Hours Bank */}
        <div className="col-span-1 row-span-1 bg-slate-900 border border-slate-800 rounded-[32px] p-6 flex flex-col justify-between">
          <div>
            <p className="text-slate-500 text-xs font-bold uppercase tracking-widest mb-4">Banco de Horas</p>
            <div className="flex items-baseline gap-2">
              <span className="text-4xl font-bold text-white tracking-tight tabular-nums">
                {selectedEmployee ? formatDuration(selectedEmployee.totalHours) : "0s"}
              </span>
              <span className="text-emerald-500 text-[10px] font-bold uppercase tracking-widest">Hrs Acumuladas</span>
            </div>
          </div>
          <div className="space-y-3">
             <div className="h-2 w-full bg-slate-800 rounded-full overflow-hidden">
               <div className="h-full bg-emerald-500 w-[65%]" style={{boxShadow: '0 0 10px #10b981'}}></div>
             </div>
             <p className="text-[10px] text-slate-600 font-medium leading-relaxed italic">
               *Cálculos atualizados em tempo real após cada fechamento de ponto.
             </p>
          </div>
        </div>

        {/* Card 4: Current Shift or Counter */}
        <div className="col-span-1 row-span-1 bg-blue-500/5 border border-blue-500/30 rounded-[32px] p-6 flex flex-col justify-between relative overflow-hidden group">
           <div className="flex justify-between items-start">
              <p className="text-blue-400 text-xs font-bold uppercase tracking-widest">
                {(lastEntry?.type === 'in' || lastEntry?.type === 'lunch_in') ? "Sessão Ativa" : "Turno Vigente"}
              </p>
              <div className="p-2 bg-blue-500/20 rounded-lg">
                {(lastEntry?.type === 'in' || lastEntry?.type === 'lunch_in') ? (
                   <Timer className="w-4 h-4 text-emerald-400 animate-pulse" />
                ) : (
                  <ClockIcon className="w-4 h-4 text-blue-400" />
                )}
              </div>
           </div>
           
           <div className="z-10">
              {(lastEntry?.type === 'in' || lastEntry?.type === 'lunch_in') ? (
                <>
                  <h3 className="text-white font-bold text-2xl tracking-tighter tabular-nums">
                    {formatPreciseDuration(currentTime.getTime() - (lastEntry.timestamp?.toDate ? lastEntry.timestamp.toDate().getTime() : currentTime.getTime()))}
                  </h3>
                  <p className="text-emerald-500/70 text-[10px] font-bold uppercase tracking-widest mt-1">Tempo de Trabalho Atual</p>
                </>
              ) : (
                <>
                  <h3 className="text-white font-bold text-lg leading-tight mb-1">Carga Horária: 8h</h3>
                  <p className="text-slate-500 text-xs font-medium">Intervalo padrão de 1 hora.</p>
                </>
              )}
           </div>

           {(lastEntry?.type === 'in' || lastEntry?.type === 'lunch_in') ? (
             <div className="flex justify-between p-3 bg-emerald-500/10 rounded-xl border border-emerald-500/20 mt-4">
                <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider">Início</span>
                <span className="text-[10px] text-emerald-400 font-bold">
                  {lastEntry.timestamp?.toDate ? format(lastEntry.timestamp.toDate(), "HH:mm") : '--:--'}
                </span>
             </div>
           ) : (
             <div className="flex justify-between p-3 bg-white/5 rounded-xl border border-white/5 mt-4">
                <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider">Entrada</span>
                <span className="text-[10px] text-white font-bold">09:00</span>
             </div>
           )}

           <div className="absolute -bottom-4 -right-4 w-24 h-24 bg-blue-500/5 rounded-full blur-2xl group-hover:bg-blue-500/10 transition-colors"></div>
        </div>

        {/* Card 5: Saturday Schedule */}
        <div className="col-span-1 row-span-1 bg-slate-900 border border-slate-800 rounded-[32px] p-6 flex flex-col justify-between overflow-hidden relative group">
          <p className="text-slate-500 text-xs font-bold uppercase tracking-widest leading-none">Plantão Sábado</p>
          
          {upcomingSchedules.length > 0 ? (
            <div className="space-y-4">
              <div>
                <h3 className="text-white font-bold text-lg leading-tight uppercase tracking-tighter">
                  {format(new Date(upcomingSchedules[0].date + 'T12:00:00'), "dd 'de' MMMM", { locale: ptBR })}
                </h3>
                <p className="text-emerald-500 text-[10px] font-bold uppercase tracking-widest">Próxima Escala</p>
              </div>
              
              <div className="flex -space-x-2 overflow-hidden">
                {upcomingSchedules[0].employeeIds.slice(0, 4).map(id => {
                  const emp = employees.find(e => e.id === id);
                  if (!emp) return null;
                  return (
                    <img 
                      key={id} 
                      src={emp.photoUrl} 
                      className="inline-block h-8 w-8 rounded-full ring-2 ring-slate-900 object-cover" 
                      title={emp.name}
                    />
                  );
                })}
                {upcomingSchedules[0].employeeIds.length > 4 && (
                  <div className="flex items-center justify-center h-8 w-8 rounded-full ring-2 ring-slate-900 bg-slate-800 text-[10px] font-bold text-white">
                    +{upcomingSchedules[0].employeeIds.length - 4}
                  </div>
                )}
              </div>
              
              {upcomingSchedules[0].notes && (
                <p className="text-[9px] text-slate-500 italic truncate italic">
                   "{upcomingSchedules[0].notes}"
                </p>
              )}
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center opacity-20">
               <Calendar className="w-8 h-8 mb-2" />
               <p className="text-[10px] font-bold uppercase tracking-widest">Sem Escala</p>
            </div>
          )}
          
          <div className="absolute top-0 right-0 p-6 opacity-0 group-hover:opacity-10 transition-opacity">
             <Calendar className="w-12 h-12 text-white" />
          </div>
        </div>

        {/* Card 6: Recent Activity */}
        <div className="col-span-1 md:col-span-2 row-span-1 bg-slate-900 border border-slate-800 rounded-[32px] p-6 flex flex-col">
          <p className="text-slate-500 text-xs font-bold uppercase tracking-widest mb-4">Registro Geral Recente</p>
          <div className="flex-1 overflow-y-auto custom-scrollbar space-y-3">
             {recentEntries.map(entry => {
               const emp = employees.find(e => e.id === entry.employeeId);
               return (
                 <div key={entry.id} className="flex justify-between items-center p-3 bg-white/5 border border-white/5 rounded-2xl">
                    <div className="flex items-center gap-3">
                       <div className={cn("w-2 h-2 rounded-full shadow-[0_0_8px]", entry.type === 'in' ? "bg-emerald-500 shadow-emerald-500/50" : "bg-rose-500 shadow-rose-500/50")}></div>
                       <span className="text-xs font-bold text-white">{emp?.name || 'Recurso'}</span>
                    </div>
                    <div className="flex items-center gap-4">
                       <span className="text-[10px] font-bold text-slate-500 uppercase">
                          {entry.type === 'in' ? 'Entrada' : 
                           entry.type === 'lunch_out' ? 'Almoço' :
                           entry.type === 'lunch_in' ? 'Retorno' : 'Saída'}
                        </span>
                       <span className="text-xs font-mono text-slate-300">
                          {entry.timestamp?.toDate ? format(entry.timestamp.toDate(), "HH:mm") : '--:--'}
                       </span>
                    </div>
                 </div>
               );
             })}
          </div>
        </div>

      </div>
    </div>
  );
}
