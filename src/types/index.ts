export interface Employee {
  id: string;
  name: string;
  photoUrl: string; // Master photo
  function: string;
  cpf: string;
  totalHours: number; // In minutes
  createdAt: string;
}

export interface TimeEntry {
  id: string;
  employeeId: string;
  type: 'in' | 'lunch_out' | 'lunch_in' | 'out';
  timestamp: any; // Firestore Timestamp
  verificationPhoto: string;
  verified: boolean;
}

export interface SaturdaySchedule {
  id: string;
  date: string; // YYYY-MM-DD
  employeeIds: string[];
  authorized: boolean;
  notes?: string;
  createdAt: any;
}

export interface MedicalCertificate {
  id: string;
  employeeId: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  reason?: string;
  photoUrl?: string;
  createdAt: any;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: any;
}
