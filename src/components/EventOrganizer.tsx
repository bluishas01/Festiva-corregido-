import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  deleteDoc,
  where,
  serverTimestamp,
} from 'firebase/firestore';
import { QRCodeSVG } from 'qrcode.react';
import {
  Plus,
  CalendarDays,
  CheckSquare,
  Users,
  QrCode,
  Wallet,
  Briefcase,
  Trash2,
  Edit3,
  Download,
  Share2,
  Copy,
  Printer,
  Check,
  Clock,
  MapPin,
  CreditCard,
  AlertCircle,
  FileCheck2,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType, getAuthHeaders } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { CONTRACT_STATUS_LABELS } from '../lib/contractEngine';
import {
  CURATED_COVERS,
  DEMO_BUDGET_ITEMS,
  DEMO_DASHBOARD_EVENTS,
  EVENT_CATEGORIES,
  formatDateEs,
  formatMXN,
  type ContractRecord,
  type EventExpense,
  type EventGuest,
  type EventStatus,
  type EventTable,
  type EventTask,
  type FestivaEvent,
  type FestivaTransaction,
  type InviteTheme,
  type InvitationRsvp,
  type Quote,
  type TaskPhase,
  type TaskPriority,
  type TransactionMethod,
  type TransactionType,
} from '../types/festiva';
import { DemoNoticeBanner, EmptyState, ErrorBanner, LoadingSkeleton } from './UIStates';
import {
  FestivaButton,
  FestivaCard,
  FestivaHighlightSection,
  FestivaStatCard,
  FestivaStatusBadge,
  festivaInputClass,
  festivaSelectClass,
  festivaTextareaClass,
} from './FestivaUI';

export type WorkspaceSubTab = 'overview' | 'tasks' | 'guests' | 'invitation' | 'finances' | 'providers';

interface EventOrganizerProps {
  events: FestivaEvent[];
  selectedEventId: string | null;
  onSelectEventId: (id: string | null) => void;
  quotes: Quote[];
  contracts?: ContractRecord[];
  openCreateModalSignal: number;
  requestedSubTab?: WorkspaceSubTab;
  requestedCategory?: string | null;
  sectionMode?: 'events' | 'invitations' | 'budget';
  isLoading?: boolean;
  errorMessage?: string | null;
  isDemoSession?: boolean;
  onRequireAuth?: () => void;
  onRetry?: () => void;
  onNavigateMarketplace: (categorySlug?: string) => void;
  onOpenContracts?: (contractId?: string) => void;
}

const EVENT_STATUS_LABELS: Record<EventStatus, string> = {
  planning: 'En planeación',
  confirmed: 'Confirmado',
  in_progress: 'En curso',
  completed: 'Finalizado',
  cancelled: 'Cancelado',
};

export const EventOrganizer: React.FC<EventOrganizerProps> = ({
  events,
  selectedEventId,
  onSelectEventId,
  quotes,
  contracts = [],
  openCreateModalSignal,
  requestedSubTab,
  requestedCategory,
  sectionMode = 'events',
  isLoading = false,
  errorMessage = null,
  isDemoSession = false,
  onRequireAuth,
  onRetry,
  onNavigateMarketplace,
  onOpenContracts,
}) => {
  const { user, profile } = useAuth();
  const [subTab, setSubTab] = useState<WorkspaceSubTab>(requestedSubTab || 'overview');
  const [showEventModal, setShowEventModal] = useState(false);
  const [editingEvent, setEditingEvent] = useState<FestivaEvent | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Event Form state
  const [evName, setEvName] = useState('');
  const [evCategory, setEvCategory] = useState<string>(EVENT_CATEGORIES[0]);
  const [evDate, setEvDate] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() + 2);
    return d.toISOString().slice(0, 10);
  });
  const [evTime, setEvTime] = useState('18:00');
  const [evLocation, setEvLocation] = useState('');
  const [evCity, setEvCity] = useState('Acámbaro');
  const [evGuests, setEvGuests] = useState(120);
  const [evBudget, setEvBudget] = useState(60000);
  const [evDesc, setEvDesc] = useState('');
  const [evCover, setEvCover] = useState<string>(CURATED_COVERS[0].url);
  const [evStatus, setEvStatus] = useState<EventStatus>('planning');
  const [savingEvent, setSavingEvent] = useState(false);

  // Selected event subcollections
  const selectedEvent = useMemo(
    () => events.find((e) => e.id === selectedEventId) || events[0] || null,
    [events, selectedEventId]
  );

  const [tasks, setTasks] = useState<EventTask[]>([]);
  const [expenses, setExpenses] = useState<EventExpense[]>([]);
  const [guests, setGuests] = useState<EventGuest[]>([]);
  const [tables, setTables] = useState<EventTable[]>([]);
  const [transactions, setTransactions] = useState<FestivaTransaction[]>([]);
  const [rsvps, setRsvps] = useState<InvitationRsvp[]>([]);

  // Sub-forms state
  const [taskTitle, setTaskTitle] = useState('');
  const [taskPhase, setTaskPhase] = useState<TaskPhase>('checklist');
  const [taskPriority, setTaskPriority] = useState<TaskPriority>('media');
  const [taskDueDate, setTaskDueDate] = useState('');
  const [taskTimeSlot, setTaskTimeSlot] = useState('');

  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [guestGroup, setGuestGroup] = useState('Familia');
  const [guestCompanions, setGuestCompanions] = useState(1);
  const [tableName, setTableName] = useState('');
  const [tableCapacity, setTableCapacity] = useState(10);
  const [tableZone, setTableZone] = useState('Principal');

  const [expConcept, setExpConcept] = useState('');
  const [expCategory, setExpCategory] = useState('Salón y jardín');
  const [expProvider, setExpProvider] = useState('');
  const [expTotal, setExpTotal] = useState(0);
  const [expPaid, setExpPaid] = useState(0);
  const [expDueDate, setExpDueDate] = useState('');

  // Transaction / Payment modal
  const [txAmount, setTxAmount] = useState(0);
  const [txType, setTxType] = useState<TransactionType>('deposit');
  const [txMethod, setTxMethod] = useState<TransactionMethod>('bank_transfer');
  const [txProvider, setTxProvider] = useState('');
  const [txRef, setTxRef] = useState('');
  const [paymentNotice, setPaymentNotice] = useState<string | null>(null);
  const [cardGatewayReady, setCardGatewayReady] = useState(false);

  // Invitation form state
  const [inviteTheme, setInviteTheme] = useState<InviteTheme>('editorial');
  const [inviteMessage, setInviteMessage] = useState('');
  const [rsvpEnabled, setRsvpEnabled] = useState(true);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [inviteSavedMsg, setInviteSavedMsg] = useState<string | null>(null);

  // Calendar month state
  const [calYearMonth, setCalYearMonth] = useState(() => new Date().toISOString().slice(0, 7));

  useEffect(() => {
    if (requestedSubTab) {
      setSubTab(requestedSubTab);
    }
  }, [requestedSubTab]);

  useEffect(() => {
    if (openCreateModalSignal > 0) {
      openNewEventModal(requestedCategory || undefined);
    }
  }, [openCreateModalSignal]);

  useEffect(() => {
    if (selectedEvent) {
      setInviteTheme(selectedEvent.inviteTheme || 'editorial');
      setInviteMessage(
        selectedEvent.inviteMessage ||
          `Nos dará mucha alegría contar con tu presencia en ${selectedEvent.name}.`
      );
      setRsvpEnabled(selectedEvent.rsvpEnabled ?? true);
      if (selectedEvent.date) {
        setCalYearMonth(selectedEvent.date.slice(0, 7));
      }
    }
  }, [selectedEvent?.id]);

  // Check server payment gateway readiness
  useEffect(() => {
    if (!user) return;
    getAuthHeaders()
      .then((headers) => fetch('/api/payments/config', { headers }))
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { cardGatewayReady?: boolean } | null) => {
        if (data) setCardGatewayReady(Boolean(data.cardGatewayReady));
      })
      .catch(() => {});
  }, [user]);

  // Subscribe to subcollections for the selected event
  useEffect(() => {
    if (!user || !selectedEvent) {
      setTasks([]);
      setExpenses([]);
      setGuests([]);
      setTables([]);
      setTransactions([]);
      setRsvps([]);
      return;
    }

    const evId = selectedEvent.id;

    const unsubTasks = onSnapshot(
      query(collection(db, 'events', evId, 'tasks'), where('ownerId', '==', user.uid)),
      (snap) => {
        setTasks(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EventTask, 'id'>) })));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `events/${evId}/tasks`)
    );

    const unsubExpenses = onSnapshot(
      query(collection(db, 'events', evId, 'expenses'), where('ownerId', '==', user.uid)),
      (snap) => {
        setExpenses(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EventExpense, 'id'>) })));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `events/${evId}/expenses`)
    );

    const unsubGuests = onSnapshot(
      query(collection(db, 'events', evId, 'guests'), where('ownerId', '==', user.uid)),
      (snap) => {
        setGuests(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EventGuest, 'id'>) })));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `events/${evId}/guests`)
    );

    const unsubTables = onSnapshot(
      query(collection(db, 'events', evId, 'tables'), where('ownerId', '==', user.uid)),
      (snap) => {
        setTables(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EventTable, 'id'>) })));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `events/${evId}/tables`)
    );

    const unsubTx = onSnapshot(
      query(collection(db, 'transactions'), where('ownerId', '==', user.uid), where('eventId', '==', evId)),
      (snap) => {
        setTransactions(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FestivaTransaction, 'id'>) })));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'transactions')
    );

    const unsubRsvps = onSnapshot(
      query(collection(db, 'invitations', evId, 'rsvps'), where('ownerId', '==', user.uid)),
      (snap) => {
        setRsvps(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<InvitationRsvp, 'id'>) })));
      },
      () => setRsvps([])
    );

    return () => {
      unsubTasks();
      unsubExpenses();
      unsubGuests();
      unsubTables();
      unsubTx();
      unsubRsvps();
    };
  }, [user, selectedEvent?.id]);

  function openNewEventModal(defaultCategory?: string) {
    setEditingEvent(null);
    setFormError(null);
    setEvName('');
    setEvCategory(
      defaultCategory && EVENT_CATEGORIES.includes(defaultCategory as (typeof EVENT_CATEGORIES)[number])
        ? defaultCategory
        : EVENT_CATEGORIES[0]
    );
    const d = new Date();
    d.setMonth(d.getMonth() + 2);
    setEvDate(d.toISOString().slice(0, 10));
    setEvTime('18:00');
    setEvLocation('');
    setEvCity(profile?.city || 'Acámbaro');
    setEvGuests(100);
    setEvBudget(50000);
    setEvDesc('');
    setEvCover(CURATED_COVERS[0].url);
    setEvStatus('planning');
    setShowEventModal(true);
  }

  function openEditEventModal(ev: FestivaEvent) {
    setEditingEvent(ev);
    setFormError(null);
    setEvName(ev.name);
    setEvCategory(ev.category);
    setEvDate(ev.date);
    setEvTime(ev.time || '18:00');
    setEvLocation(ev.location);
    setEvCity(ev.city || 'Acámbaro');
    setEvGuests(ev.estimatedGuests);
    setEvBudget(ev.budget);
    setEvDesc(ev.description || '');
    setEvCover(ev.coverImage || CURATED_COVERS[0].url);
    setEvStatus(ev.status);
    setShowEventModal(true);
  }

  async function handleSaveEvent(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (!evName.trim() || !evLocation.trim() || !evDate) {
      setFormError('Ponle nombre, fecha y lugar a tu evento para poder guardarlo.');
      return;
    }

    if (!user) {
      setFormError(
        'Estás viendo un ejemplo. Entra a tu cuenta para guardar tu evento real.'
      );
      return;
    }

    setSavingEvent(true);
    const eventId = editingEvent ? editingEvent.id : `ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const path = `events/${eventId}`;

    try {
      if (editingEvent) {
        await updateDoc(doc(db, 'events', eventId), {
          name: evName.trim().slice(0, 140),
          category: evCategory.slice(0, 60),
          date: evDate.slice(0, 30),
          time: evTime.slice(0, 20),
          location: evLocation.trim().slice(0, 180),
          city: evCity.trim().slice(0, 80),
          estimatedGuests: Math.max(1, Math.min(50000, Math.round(Number(evGuests) || 1))),
          budget: Math.max(0, Number(evBudget) || 0),
          description: evDesc.trim().slice(0, 1500),
          coverImage: evCover.slice(0, 500),
          status: evStatus,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'events', eventId), {
          ownerId: user.uid,
          name: evName.trim().slice(0, 140),
          category: evCategory.slice(0, 60),
          date: evDate.slice(0, 30),
          time: evTime.slice(0, 20),
          location: evLocation.trim().slice(0, 180),
          city: evCity.trim().slice(0, 80),
          estimatedGuests: Math.max(1, Math.min(50000, Math.round(Number(evGuests) || 1))),
          budget: Math.max(0, Number(evBudget) || 0),
          description: evDesc.trim().slice(0, 1500),
          coverImage: evCover.slice(0, 500),
          status: evStatus,
          inviteTheme: 'editorial',
          inviteMessage: `Nos dará mucha alegría celebrar contigo ${evName.trim()}.`,
          rsvpEnabled: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        onSelectEventId(eventId);
      }
      setShowEventModal(false);
    } catch (err) {
      setFormError('No pudimos guardar tu evento. Revisa tu conexión e intenta de nuevo.');
      handleFirestoreError(err, editingEvent ? OperationType.UPDATE : OperationType.CREATE, path);
    } finally {
      setSavingEvent(false);
    }
  }

  async function handleDeleteEvent(evId: string) {
    try {
      await deleteDoc(doc(db, 'events', evId));
      onSelectEventId(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `events/${evId}`);
    }
  }

  // --- TASKS ---
  async function handleAddTask(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !selectedEvent || !taskTitle.trim()) return;
    const taskId = `task_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    try {
      await setDoc(doc(db, 'events', selectedEvent.id, 'tasks', taskId), {
        ownerId: user.uid,
        eventId: selectedEvent.id,
        title: taskTitle.trim().slice(0, 160),
        dueDate: taskDueDate.slice(0, 30),
        timeSlot: taskTimeSlot.slice(0, 20),
        phase: taskPhase,
        priority: taskPriority,
        completed: false,
        notes: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setTaskTitle('');
      setTaskTimeSlot('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `events/${selectedEvent.id}/tasks/${taskId}`);
    }
  }

  async function handleToggleTask(task: EventTask) {
    if (!selectedEvent) return;
    try {
      await updateDoc(doc(db, 'events', selectedEvent.id, 'tasks', task.id), {
        completed: !task.completed,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `events/${selectedEvent.id}/tasks/${task.id}`);
    }
  }

  async function handleDeleteTask(taskId: string) {
    if (!selectedEvent) return;
    try {
      await deleteDoc(doc(db, 'events', selectedEvent.id, 'tasks', taskId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `events/${selectedEvent.id}/tasks/${taskId}`);
    }
  }

  // --- GUESTS & TABLES ---
  async function handleAddGuest(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !selectedEvent || !guestName.trim()) return;
    const guestId = `guest_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    try {
      await setDoc(doc(db, 'events', selectedEvent.id, 'guests', guestId), {
        ownerId: user.uid,
        eventId: selectedEvent.id,
        fullName: guestName.trim().slice(0, 120),
        phone: guestPhone.trim().slice(0, 30),
        groupName: guestGroup.trim().slice(0, 60),
        rsvpStatus: 'pending',
        companions: Math.max(0, Math.min(20, Math.round(Number(guestCompanions) || 0))),
        tableId: '',
        tableName: '',
        checkedIn: false,
        notes: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setGuestName('');
      setGuestPhone('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `events/${selectedEvent.id}/guests/${guestId}`);
    }
  }

  async function handleUpdateGuest(guestId: string, patch: Partial<EventGuest>) {
    if (!selectedEvent) return;
    try {
      await updateDoc(doc(db, 'events', selectedEvent.id, 'guests', guestId), {
        ...patch,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `events/${selectedEvent.id}/guests/${guestId}`);
    }
  }

  async function handleDeleteGuest(guestId: string) {
    if (!selectedEvent) return;
    try {
      await deleteDoc(doc(db, 'events', selectedEvent.id, 'guests', guestId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `events/${selectedEvent.id}/guests/${guestId}`);
    }
  }

  async function handleAddTable(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !selectedEvent || !tableName.trim()) return;
    const tableId = `tbl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    try {
      await setDoc(doc(db, 'events', selectedEvent.id, 'tables', tableId), {
        ownerId: user.uid,
        eventId: selectedEvent.id,
        name: tableName.trim().slice(0, 60),
        capacity: Math.max(1, Math.min(50, Math.round(Number(tableCapacity) || 10))),
        zone: tableZone.trim().slice(0, 60),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setTableName('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `events/${selectedEvent.id}/tables/${tableId}`);
    }
  }

  function handleExportGuestsCSV() {
    if (!selectedEvent) return;
    const headers = ['Nombre', 'Teléfono', 'Grupo', 'Estado RSVP', 'Acompañantes', 'Total Lugares', 'Mesa', 'Asistencia'];
    const rows = guests.map((g) => [
      `"${g.fullName.replace(/"/g, '""')}"`,
      `"${(g.phone || '').replace(/"/g, '""')}"`,
      `"${(g.groupName || '').replace(/"/g, '""')}"`,
      g.rsvpStatus,
      String(g.companions),
      String(1 + g.companions),
      `"${(g.tableName || 'Sin asignar').replace(/"/g, '""')}"`,
      g.checkedIn ? 'Sí' : 'No',
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `invitados-${selectedEvent.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // --- INVITATION ---
  async function handlePublishInvitation(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !selectedEvent) return;
    setInviteSavedMsg(null);
    const inviteId = selectedEvent.id;
    const sanitizedMessage = inviteMessage.trim().slice(0, 600);
    const sanitizedRsvp = Boolean(rsvpEnabled);

    try {
      await updateDoc(doc(db, 'events', selectedEvent.id), {
        inviteTheme,
        inviteMessage: sanitizedMessage,
        rsvpEnabled: sanitizedRsvp,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `events/${selectedEvent.id}`);
    }

    const inviteRef = doc(db, 'invitations', inviteId);
    const invitationFields = {
      eventName: selectedEvent.name.trim().slice(0, 140),
      category: (selectedEvent.category || '').trim().slice(0, 60),
      date: selectedEvent.date.trim().slice(0, 30),
      time: (selectedEvent.time || '').trim().slice(0, 20),
      location: selectedEvent.location.trim().slice(0, 180),
      hostName: (profile?.displayName || user.displayName || 'Anfitrión').trim().slice(0, 100),
      inviteTheme,
      inviteMessage: sanitizedMessage,
      rsvpEnabled: sanitizedRsvp,
    };

    let opType = OperationType.WRITE;
    try {
      const existingInvite = await getDoc(inviteRef);
      if (existingInvite.exists()) {
        opType = OperationType.UPDATE;
        await updateDoc(inviteRef, {
          ...invitationFields,
          updatedAt: serverTimestamp(),
        });
      } else {
        opType = OperationType.CREATE;
        await setDoc(inviteRef, {
          eventId: selectedEvent.id,
          ownerId: user.uid,
          ...invitationFields,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setInviteSavedMsg('¡Listo! Tu invitación ya está lista para mandarla por WhatsApp y QR.');
    } catch (err) {
      handleFirestoreError(err, opType, `invitations/${inviteId}`);
    }
  }

  async function handleImportRsvpAsGuest(rsvp: InvitationRsvp) {
    if (!user || !selectedEvent) return;
    const guestId = `guest_rsvp_${rsvp.id}`;
    const guestRef = doc(db, 'events', selectedEvent.id, 'guests', guestId);
    const existingGuest = guests.some((g) => g.id === guestId);
    const guestFields = {
      fullName: rsvp.guestName.trim().slice(0, 120),
      phone: (rsvp.phone || '').trim().slice(0, 30),
      groupName: 'Confirmación Web',
      rsvpStatus: (rsvp.attending ? 'confirmed' : 'declined') as 'confirmed' | 'declined',
      companions: Math.max(0, Math.min(20, Math.round(Number(rsvp.companions) || 0))),
      notes: (rsvp.message || '').trim().slice(0, 300),
    };
    try {
      if (existingGuest) {
        await updateDoc(guestRef, {
          ...guestFields,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(guestRef, {
          ownerId: user.uid,
          eventId: selectedEvent.id,
          ...guestFields,
          tableId: '',
          tableName: '',
          checkedIn: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(
        err,
        existingGuest ? OperationType.UPDATE : OperationType.CREATE,
        `events/${selectedEvent.id}/guests/${guestId}`
      );
    }
  }

  // --- EXPENSES & TRANSACTIONS ---
  async function handleAddExpense(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !selectedEvent || !expConcept.trim()) return;
    const expId = `exp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const total = Math.max(0, Number(expTotal) || 0);
    const paid = Math.max(0, Math.min(total, Number(expPaid) || 0));
    const status = paid >= total && total > 0 ? 'paid' : paid > 0 ? 'deposit_paid' : 'pending';
    try {
      await setDoc(doc(db, 'events', selectedEvent.id, 'expenses', expId), {
        ownerId: user.uid,
        eventId: selectedEvent.id,
        concept: expConcept.trim().slice(0, 140),
        category: expCategory.slice(0, 80),
        providerName: expProvider.trim().slice(0, 120),
        totalAmount: total,
        paidAmount: paid,
        status,
        dueDate: expDueDate.slice(0, 30),
        paymentMethod: 'bank_transfer',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setExpConcept('');
      setExpProvider('');
      setExpTotal(0);
      setExpPaid(0);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `events/${selectedEvent.id}/expenses/${expId}`);
    }
  }

  async function handleRegisterPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !selectedEvent || txAmount <= 0) return;
    setPaymentNotice(null);

    if (txMethod === 'card_gateway_pending') {
      if (!cardGatewayReady) {
        setPaymentNotice('El pago con tarjeta en línea requiere configurar y activar las llaves de Mercado Pago o Stripe en el servidor. Por ahora, registra tus transferencias SPEI o pagos en efectivo.');
        return;
      }
      try {
        const headers = await getAuthHeaders();
        const res = await fetch('/api/payments/mercado-pago/preference', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            amount: txAmount,
            title: `Pago servicio - ${txProvider || selectedEvent.name}`,
            quoteId: selectedEvent.id,
          }),
        });
        const data = (await res.json()) as { initPoint?: string; sandboxInitPoint?: string; error?: string };
        if (res.ok && (data.initPoint || data.sandboxInitPoint)) {
          window.location.href = data.initPoint || data.sandboxInitPoint!;
          return;
        } else {
          setPaymentNotice(data.error || 'No se pudo iniciar la sesión de pago con el proveedor.');
        }
      } catch {
        setPaymentNotice('Error al conectar con la pasarela de pagos.');
      }
      return;
    }

    const txId = `tx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    try {
      await setDoc(doc(db, 'transactions', txId), {
        ownerId: user.uid,
        eventId: selectedEvent.id,
        quoteId: '',
        providerName: txProvider.trim().slice(0, 120),
        amount: Number(txAmount),
        currency: 'MXN',
        type: txType,
        method: txMethod,
        reference: txRef.trim().slice(0, 120),
        status: txType === 'refund_request' ? 'pending' : 'recorded',
        notes: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setTxAmount(0);
      setTxProvider('');
      setTxRef('');
      setPaymentNotice('¡Listo! Guardamos tu pago en los gastos del evento.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `transactions/${txId}`);
    }
  }

  async function handleMarkExpensePaid(exp: EventExpense) {
    if (!selectedEvent) return;
    try {
      await updateDoc(doc(db, 'events', selectedEvent.id, 'expenses', exp.id), {
        paidAmount: exp.totalAmount,
        status: 'paid',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `events/${selectedEvent.id}/expenses/${exp.id}`);
    }
  }

  async function handleDeleteExpense(expId: string) {
    if (!selectedEvent) return;
    try {
      await deleteDoc(doc(db, 'events', selectedEvent.id, 'expenses', expId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `events/${selectedEvent.id}/expenses/${expId}`);
    }
  }

  // Computed metrics for selected event
  const totalCommitted = expenses.reduce((s, e) => s + (e.status === 'cancelled' ? 0 : e.totalAmount), 0);
  const totalPaid = expenses.reduce((s, e) => s + (e.status === 'cancelled' ? 0 : e.paidAmount), 0);
  const totalPendingDebt = Math.max(0, totalCommitted - totalPaid);
  const budgetPct = selectedEvent && selectedEvent.budget > 0 ? Math.min(100, Math.round((totalCommitted / selectedEvent.budget) * 100)) : 0;

  const confirmedSeats = guests
    .filter((g) => g.rsvpStatus === 'confirmed')
    .reduce((s, g) => s + 1 + (g.companions || 0), 0);
  const pendingGuestsCount = guests.filter((g) => g.rsvpStatus === 'pending').length;

  const eventQuotes = quotes.filter((q) => selectedEvent && q.eventId === selectedEvent.id);

  // Calendar builder for calYearMonth
  const calendarDays = useMemo(() => {
    const [yStr, mStr] = calYearMonth.split('-');
    const year = Number(yStr) || new Date().getFullYear();
    const month = (Number(mStr) || 1) - 1;
    const firstDay = new Date(year, month, 1).getDay();
    const totalDays = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ day: number | null; iso: string }> = [];
    for (let i = 0; i < firstDay; i++) cells.push({ day: null, iso: '' });
    for (let d = 1; d <= totalDays; d++) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ day: d, iso });
    }
    return cells;
  }, [calYearMonth]);

  const inviteUrl = selectedEvent ? `${window.location.origin}/?invitacion=${encodeURIComponent(selectedEvent.id)}` : '';

  if (isLoading) {
    return <LoadingSkeleton variant="page" label="Abriendo tus planes..." />;
  }

  const sectionKicker =
    sectionMode === 'invitations'
      ? 'Invitaciones y confirmaciones'
      : sectionMode === 'budget'
        ? 'Tu dinero y pagos en MXN'
        : 'Todo para tu evento';

  const sectionDefaultTitle =
    sectionMode === 'invitations'
      ? 'Invitaciones'
      : sectionMode === 'budget'
        ? 'Tu presupuesto'
        : 'Mis fiestas';

  const featuredCardEvent = selectedEvent || DEMO_DASHBOARD_EVENTS[0];
  const isFeaturedDemo = !selectedEvent;

  const coreServiceRows: Array<{ label: string; slug: string; keywords: string[] }> = [
    { label: 'Salón', slug: 'salones-jardines', keywords: ['salón', 'salon', 'jardín', 'jardin', 'quinta', 'hacienda'] },
    { label: 'Música', slug: 'djs-musica', keywords: ['música', 'musica', 'dj', 'audio', 'grupo', 'sonido'] },
    { label: 'Banquete', slug: 'banquetes-catering', keywords: ['banquete', 'comida', 'catering', 'menú', 'menu', 'taquiza'] },
    { label: 'Decoración', slug: 'decoracion', keywords: ['decoración', 'decoracion', 'flores', 'florista', 'centro'] },
  ];

  const getCoreRowStatus = (keywords: string[]): 'Contratado' | 'Cotizado' | 'Pendiente' => {
    if (!selectedEvent) return 'Pendiente';
    const hired = eventQuotes.some(
      (q) =>
        q.status === 'hired' &&
        keywords.some((kw) => `${q.serviceCategory || ''} ${q.providerName}`.toLowerCase().includes(kw))
    );
    const paidExp = expenses.some(
      (ex) =>
        ex.status !== 'cancelled' &&
        keywords.some((kw) => `${ex.category} ${ex.concept}`.toLowerCase().includes(kw))
    );
    if (hired || paidExp) return 'Contratado';
    const quoted = eventQuotes.some(
      (q) =>
        (q.status === 'requested' || q.status === 'quoted' || q.status === 'accepted') &&
        keywords.some((kw) => `${q.serviceCategory || ''} ${q.providerName}`.toLowerCase().includes(kw))
    );
    if (quoted) return 'Cotizado';
    return 'Pendiente';
  };

  return (
    <div className="space-y-6">
      {errorMessage && (
        <ErrorBanner
          title="No pudimos cargar tus fiestas"
          message={errorMessage}
          onRetry={onRetry}
        />
      )}

      {/* Header & Event Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          {sectionKicker && sectionMode !== 'events' && (
            <p className="text-xs font-bold uppercase tracking-[0.08em] text-[#E50078] mb-1">
              {sectionKicker}
            </p>
          )}
          <h1 className="font-display text-3xl font-extrabold text-[#0B0B0D]">{sectionDefaultTitle}</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {events.length > 0 && (
            <select
              value={selectedEvent?.id || ''}
              onChange={(e) => onSelectEventId(e.target.value)}
              className={`${festivaSelectClass} w-auto font-semibold rounded-2xl`}
            >
              {events.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.name} ({formatDateEs(ev.date)})
                </option>
              ))}
            </select>
          )}
          {sectionMode !== 'events' && (
            <FestivaButton
              variant="primary"
              onClick={() => openNewEventModal()}
            >
              <Plus className="h-4 w-4" />
              Nueva fiesta
            </FestivaButton>
          )}
        </div>
      </div>

      {/* Page 5 Featured Next Event + Service Checklist + Dashed Nueva Fiesta Button */}
      {sectionMode === 'events' && (
        <div className="space-y-4">
          <FestivaHighlightSection
            kicker={`TU PRÓXIMA FIESTA${isFeaturedDemo ? ' · EJEMPLO' : ''}`}
            title={featuredCardEvent.name}
            subtitle={`${formatDateEs(featuredCardEvent.date)} · ${featuredCardEvent.location}${featuredCardEvent.city ? `, ${featuredCardEvent.city}` : ''}`}
            rightBadge={
              selectedEvent ? (
                <span className="text-xs font-medium text-[#B8BAC4]">
                  {EVENT_STATUS_LABELS[selectedEvent.status]}
                </span>
              ) : undefined
            }
          />

          <FestivaCard padding="none" className="overflow-hidden divide-y divide-[#D9DADF]">
            {coreServiceRows.map((row) => {
              const rowStatus = getCoreRowStatus(row.keywords);
              const badgeTone =
                rowStatus === 'Contratado' ? 'success' : rowStatus === 'Cotizado' ? 'magenta' : 'neutral';
              return (
                <div
                  key={row.slug}
                  className="flex items-center justify-between gap-3 px-5 py-4"
                >
                  <span className="text-sm sm:text-base font-bold text-[#0B0B0D]">{row.label}</span>
                  <div className="flex items-center gap-3">
                    <FestivaStatusBadge tone={badgeTone}>
                      {rowStatus}
                    </FestivaStatusBadge>
                    <FestivaButton
                      variant="secondary"
                      size="sm"
                      onClick={() => onNavigateMarketplace(row.slug)}
                    >
                      Buscar
                    </FestivaButton>
                  </div>
                </div>
              );
            })}
          </FestivaCard>

          <button
            type="button"
            onClick={() => openNewEventModal()}
            className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#D9DADF] bg-transparent px-4 py-3 text-sm font-bold text-[#0B0B0D] hover:border-[#0B0B0D] hover:bg-white transition-colors"
          >
            <Plus className="h-4 w-4" />
            Nueva fiesta
          </button>
        </div>
      )}

      {!selectedEvent ? (
        <div className="space-y-6">
          {sectionMode !== 'events' && (
            <EmptyState
              icon={sectionMode === 'invitations' ? QrCode : Wallet}
              title={
                sectionMode === 'invitations'
                  ? 'Todavía no tienes fiestas para invitar'
                  : 'Todavía no tienes fiestas con presupuesto'
              }
              description={
                isDemoSession
                  ? 'Estás viendo un ejemplo. Puedes probar cómo se arma una fiesta o entrar a tu cuenta para guardar la tuya.'
                  : '¿Qué vamos a celebrar? Elige fecha, lugar, invitados y lo que tienes para gastar para activar tus tareas, mesas, QR y cuentas.'
              }
              actionLabel="Crear mi fiesta"
              onAction={() => openNewEventModal()}
              secondaryLabel={isDemoSession && onRequireAuth ? 'Iniciar sesión' : undefined}
              onSecondaryAction={isDemoSession ? onRequireAuth : undefined}
            />
          )}

          <DemoNoticeBanner
            title="Vista de ejemplo · Así se verá tu fiesta"
            description={
              sectionMode === 'invitations'
                ? 'Así se ve tu invitación con QR y confirmaciones cuando armes tu primera fiesta.'
                : sectionMode === 'budget'
                  ? 'Un ejemplo claro de cómo llevas el control de tu dinero, anticipos y lo que falta por pagar en MXN.'
                  : 'Arriba ves un ejemplo de tu próxima fiesta. Crea la tuya para activar calendario, invitados, invitaciones QR y gastos en MXN.'
            }
            actionLabel={isDemoSession && onRequireAuth ? 'Iniciar sesión' : undefined}
            onAction={isDemoSession ? onRequireAuth : undefined}
          />

          {sectionMode === 'invitations' && (
            <FestivaCard padding="lg" className="flex flex-col sm:flex-row items-center gap-6">
              <div className="rounded-2xl border border-[#D9DADF] bg-white p-3 shrink-0">
                <QRCodeSVG
                  value={`${window.location.origin}/?demo=invitacion`}
                  size={132}
                  bgColor="#FFFFFF"
                  fgColor="#0B0B0D"
                />
              </div>
              <div className="space-y-2 text-center sm:text-left">
                <p className="text-xs font-bold text-[#E50078]">Ejemplo ilustrativo</p>
                <h3 className="font-display text-2xl font-extrabold text-[#0B0B0D]">
                  {DEMO_DASHBOARD_EVENTS[0].name}
                </h3>
                <p className="text-xs text-[#777982]">
                  {formatDateEs(DEMO_DASHBOARD_EVENTS[0].date)} · {DEMO_DASHBOARD_EVENTS[0].time} hrs ·{' '}
                  {DEMO_DASHBOARD_EVENTS[0].location}, {DEMO_DASHBOARD_EVENTS[0].city}
                </p>
                <p className="text-xs text-[#777982]">
                  Incluye enlace para mandar por WhatsApp, código QR y confirmaciones de tus invitados.
                </p>
              </div>
            </FestivaCard>
          )}

          {sectionMode === 'budget' && (
            <FestivaCard className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D9DADF] pb-3">
                <div>
                  <h3 className="font-display text-lg font-extrabold text-[#0B0B0D]">
                    Ejemplo de gastos en MXN
                  </h3>
                  <p className="text-xs text-[#777982]">
                    Presupuesto de ejemplo: {formatMXN(145000)} · Pagado: {formatMXN(44500)}
                  </p>
                </div>
                <FestivaStatusBadge tone="magenta">Ejemplo</FestivaStatusBadge>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#D9DADF] text-[#777982]">
                      <th className="py-2 pr-3 font-medium">Concepto</th>
                      <th className="py-2 pr-3 font-medium text-right">Total</th>
                      <th className="py-2 pr-3 font-medium text-right">Pagado</th>
                      <th className="py-2 pr-3 font-medium text-right">Pendiente</th>
                      <th className="py-2 font-medium">Estado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D9DADF]">
                    {DEMO_BUDGET_ITEMS.map((item) => (
                      <tr key={item.id}>
                        <td className="py-2.5 pr-3">
                          <p className="font-bold text-[#0B0B0D]">{item.concept}</p>
                          <p className="text-[11px] text-[#777982]">
                            {item.category} · {item.providerName}
                          </p>
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums">{formatMXN(item.totalAmount)}</td>
                        <td className="py-2.5 pr-3 text-right font-mono text-emerald-700 tabular-nums">
                          {formatMXN(item.paidAmount)}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono text-amber-700 tabular-nums">
                          {formatMXN(Math.max(0, item.totalAmount - item.paidAmount))}
                        </td>
                        <td className="py-2.5 text-[#777982]">{item.statusLabel}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </FestivaCard>
          )}

          {sectionMode === 'events' && (
            <FestivaCard className="space-y-3">
              <h3 className="font-display text-lg font-extrabold text-[#0B0B0D]">
                ¿Qué vamos a celebrar?
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                {EVENT_CATEGORIES.map((category) => (
                  <button
                    key={category}
                    type="button"
                    onClick={() => openNewEventModal(category)}
                    className="flex min-h-[44px] items-center justify-between rounded-2xl border border-[#D9DADF] bg-[#F2F3F6] px-3.5 py-2 text-left text-xs font-bold text-[#0B0B0D] hover:border-[#E50078]/60 hover:bg-white transition-colors"
                  >
                    <span className="truncate">{category}</span>
                    <Plus className="h-3.5 w-3.5 shrink-0 text-[#E50078]" />
                  </button>
                ))}
              </div>
            </FestivaCard>
          )}
        </div>
      ) : (
        <>
          {/* Sub-navigation bar */}
          <div className="no-print flex items-center gap-1 overflow-x-auto rounded-2xl border border-[#D9DADF] bg-[#E8E9EE] p-1">
            {[
              { id: 'overview', label: 'Resumen y fechas', icon: CalendarDays },
              { id: 'tasks', label: `Pendientes (${tasks.length})`, icon: CheckSquare },
              { id: 'guests', label: `Invitados (${guests.length})`, icon: Users },
              { id: 'invitation', label: 'Invitación y QR', icon: QrCode },
              { id: 'finances', label: 'Dinero y pagos', icon: Wallet },
              { id: 'providers', label: `Proveedores (${eventQuotes.length})`, icon: Briefcase },
            ].map((item) => {
              const Icon = item.icon;
              const active = subTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSubTab(item.id as WorkspaceSubTab)}
                  className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                    active ? 'bg-[#0B0B0D] text-white shadow-xs' : 'text-[#777982] hover:text-[#0B0B0D]'
                  }`}
                >
                  <Icon className={`h-3.5 w-3.5 ${active ? 'text-[#E50078]' : 'text-[#777982]'}`} />
                  {item.label}
                </button>
              );
            })}
          </div>

          {/* 1. OVERVIEW & CALENDAR */}
          {subTab === 'overview' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 space-y-4">
                <FestivaCard padding="none" className="overflow-hidden">
                  <div className="h-44 bg-[#FDF0F6]">
                    <img
                      src={selectedEvent.coverImage || CURATED_COVERS[0].url}
                      alt={selectedEvent.name}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="p-5 space-y-3">
                    <p className="text-xs text-[#777982]">
                      {selectedEvent.category} · {EVENT_STATUS_LABELS[selectedEvent.status]}
                    </p>
                    <h2 className="font-display text-xl font-extrabold text-[#0B0B0D]">{selectedEvent.name}</h2>
                    {selectedEvent.description && (
                      <p className="text-xs leading-relaxed text-[#777982]">{selectedEvent.description}</p>
                    )}
                    <div className="space-y-1.5 pt-2 border-t border-[#D9DADF] text-xs text-[#777982]">
                      <p className="flex items-center gap-2">
                        <CalendarDays className="h-3.5 w-3.5 text-[#E50078]" />
                        <span>{formatDateEs(selectedEvent.date)} {selectedEvent.time ? `· ${selectedEvent.time} hrs` : ''}</span>
                      </p>
                      <p className="flex items-center gap-2">
                        <MapPin className="h-3.5 w-3.5 text-[#E50078]" />
                        <span>{selectedEvent.location}{selectedEvent.city ? `, ${selectedEvent.city}` : ''}</span>
                      </p>
                      <p className="flex items-center gap-2 tabular-nums">
                        <Users className="h-3.5 w-3.5 text-[#E50078]" />
                        <span>{selectedEvent.estimatedGuests} estimados · {confirmedSeats} lugares confirmados</span>
                      </p>
                      <p className="flex items-center gap-2 font-mono tabular-nums text-[#0B0B0D]">
                        <Wallet className="h-3.5 w-3.5 text-[#E50078]" />
                        <span>Presupuesto: {formatMXN(selectedEvent.budget)}</span>
                      </p>
                    </div>

                    <div className="pt-3 flex items-center gap-2">
                      <FestivaButton
                        variant="secondary"
                        size="sm"
                        onClick={() => openEditEventModal(selectedEvent)}
                        className="flex-1"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Editar evento
                      </FestivaButton>
                      <FestivaButton
                        variant="danger"
                        size="sm"
                        onClick={() => handleDeleteEvent(selectedEvent.id)}
                        aria-label="Eliminar evento"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </FestivaButton>
                    </div>
                  </div>
                </FestivaCard>
              </div>

              {/* Interactive Calendar & Reminders */}
              <div className="lg:col-span-7 space-y-4">
                <FestivaCard>
                  <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#D9DADF]">
                    <div>
                      <h3 className="font-display text-lg font-extrabold text-[#0B0B0D]">Calendario del evento</h3>
                      <p className="text-xs text-[#777982]">Fecha principal, tareas programadas y vencimientos de pagos</p>
                    </div>
                    <input
                      type="month"
                      value={calYearMonth}
                      onChange={(e) => setCalYearMonth(e.target.value)}
                      className="min-h-[38px] rounded-lg border border-[#D9DADF] px-2.5 text-xs font-mono text-[#0B0B0D] focus:border-[#E50078] focus:outline-none"
                    />
                  </div>

                  <div className="mt-4 grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-[#777982]">
                    {['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'].map((d) => (
                      <div key={d} className="py-1">{d}</div>
                    ))}
                  </div>
                  <div className="mt-1 grid grid-cols-7 gap-1">
                    {calendarDays.map((cell, idx) => {
                      if (!cell.day) return <div key={`empty-${idx}`} className="h-12" />;
                      const isEventDay = cell.iso === selectedEvent.date;
                      const dayTasks = tasks.filter((t) => t.dueDate === cell.iso && !t.completed);
                      const dayPayments = expenses.filter((ex) => ex.dueDate === cell.iso && ex.status !== 'paid');
                      return (
                        <div
                          key={cell.iso}
                          className={`h-14 rounded-lg border p-1.5 text-left transition-colors ${
                            isEventDay
                              ? 'border-[#E50078] bg-[#FDF0F6] text-[#E50078]'
                              : 'border-[#D9DADF]/80 bg-[#F2F3F6]'
                          }`}
                        >
                          <span className="font-mono text-xs font-semibold tabular-nums">{cell.day}</span>
                          {isEventDay && <p className="text-[10px] font-semibold truncate">Día evento</p>}
                          {!isEventDay && dayTasks.length > 0 && (
                            <p className="text-[10px] text-[#0B0B0D] truncate">{dayTasks.length} tarea</p>
                          )}
                          {!isEventDay && dayPayments.length > 0 && (
                            <p className="text-[10px] text-amber-800 truncate">Pago</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </FestivaCard>

                {/* Recordatorios próximos */}
                <FestivaCard>
                  <h3 className="text-sm font-bold text-[#0B0B0D]">Recordatorios próximos</h3>
                  <div className="mt-3 space-y-2 text-xs">
                    {tasks.filter((t) => !t.completed).slice(0, 4).map((t) => (
                      <div key={t.id} className="flex items-center justify-between border-b border-[#D9DADF] pb-2">
                        <span className="text-[#0B0B0D]">{t.title}</span>
                        <span className="font-mono text-[#777982]">{t.dueDate ? formatDateEs(t.dueDate) : 'Sin fecha'}</span>
                      </div>
                    ))}
                    {tasks.filter((t) => !t.completed).length === 0 && (
                      <p className="text-[#777982]">No hay tareas pendientes registradas para este evento.</p>
                    )}
                  </div>
                </FestivaCard>
              </div>
            </div>
          )}

          {/* 2. TASKS & TIMELINE */}
          {subTab === 'tasks' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <form onSubmit={handleAddTask} className="lg:col-span-4 festiva-card rounded-3xl p-5 space-y-3 h-fit">
                <h3 className="font-display text-lg font-extrabold text-[#0B0B0D]">Agregar pendiente o actividad</h3>
                <div>
                  <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">Descripción</label>
                  <input
                    type="text"
                    required
                    maxLength={160}
                    value={taskTitle}
                    onChange={(e) => setTaskTitle(e.target.value)}
                    placeholder="Ej. Confirmar prueba de menú / Llegada del DJ"
                    className={festivaInputClass}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">Tipo</label>
                    <select
                      value={taskPhase}
                      onChange={(e) => setTaskPhase(e.target.value as TaskPhase)}
                      className={festivaSelectClass}
                    >
                      <option value="checklist">Lista de pendientes</option>
                      <option value="timeline">Cronograma del día</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">Prioridad</label>
                    <select
                      value={taskPriority}
                      onChange={(e) => setTaskPriority(e.target.value as TaskPriority)}
                      className={festivaSelectClass}
                    >
                      <option value="alta">Alta</option>
                      <option value="media">Media</option>
                      <option value="baja">Baja</option>
                    </select>
                  </div>
                </div>
                {taskPhase === 'checklist' ? (
                  <div>
                    <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">Fecha límite</label>
                    <input
                      type="date"
                      value={taskDueDate}
                      onChange={(e) => setTaskDueDate(e.target.value)}
                      className={festivaInputClass}
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">Horario (ej. 19:30)</label>
                    <input
                      type="time"
                      value={taskTimeSlot}
                      onChange={(e) => setTaskTimeSlot(e.target.value)}
                      className={festivaInputClass}
                    />
                  </div>
                )}
                <FestivaButton type="submit" variant="primary" className="w-full">
                  Agregar al plan
                </FestivaButton>
              </form>

              <div className="lg:col-span-8 space-y-6">
                <FestivaCard>
                  <h3 className="font-display text-lg font-extrabold text-[#0B0B0D]">Lista de pendientes</h3>
                  {tasks.filter((t) => t.phase === 'checklist').length === 0 ? (
                    <p className="mt-3 text-xs text-[#777982]">Todavía no tienes pendientes. Agrega tus tareas o pídele ideas a tu asistente FESTIVA.</p>
                  ) : (
                    <ul className="mt-3 divide-y divide-[#D9DADF]">
                      {tasks
                        .filter((t) => t.phase === 'checklist')
                        .map((t) => (
                          <li key={t.id} className="py-3 flex items-center justify-between gap-3">
                            <button
                              type="button"
                              onClick={() => handleToggleTask(t)}
                              className="flex items-center gap-3 text-left flex-1 min-w-0"
                            >
                              <span
                                className={`flex h-5 w-5 items-center justify-center rounded border shrink-0 ${
                                  t.completed ? 'border-[#E50078] bg-[#E50078] text-white' : 'border-[#777982]'
                                }`}
                              >
                                {t.completed && <Check className="h-3.5 w-3.5" />}
                              </span>
                              <div className="min-w-0">
                                <p className={`text-sm truncate ${t.completed ? 'line-through text-[#777982]' : 'text-[#0B0B0D]'}`}>
                                  {t.title}
                                </p>
                                <p className="text-xs text-[#777982]">
                                  Prioridad {t.priority} {t.dueDate ? `· ${formatDateEs(t.dueDate)}` : ''}
                                </p>
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteTask(t.id)}
                              className="p-2 text-[#777982] hover:text-red-700"
                              aria-label="Eliminar tarea"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </li>
                        ))}
                    </ul>
                  )}
                </FestivaCard>

                <FestivaCard>
                  <h3 className="font-display text-lg font-extrabold text-[#0B0B0D]">Cronograma del día del evento</h3>
                  {tasks.filter((t) => t.phase === 'timeline').length === 0 ? (
                    <p className="mt-3 text-xs text-[#777982]">Agrega horarios clave (recepción, banquete, vals, pastel) para coordinar tu evento.</p>
                  ) : (
                    <ul className="mt-3 divide-y divide-[#D9DADF]">
                      {tasks
                        .filter((t) => t.phase === 'timeline')
                        .sort((a, b) => (a.timeSlot || '').localeCompare(b.timeSlot || ''))
                        .map((t) => (
                          <li key={t.id} className="py-3 flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <span className="font-mono text-xs font-bold text-[#E50078] tabular-nums shrink-0 flex items-center gap-1">
                                <Clock className="h-3.5 w-3.5" />
                                {t.timeSlot || '--:--'}
                              </span>
                              <span className="text-sm text-[#0B0B0D] truncate">{t.title}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleDeleteTask(t.id)}
                              className="p-2 text-[#777982] hover:text-red-700"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </li>
                        ))}
                    </ul>
                  )}
                </FestivaCard>
              </div>
            </div>
          )}

          {/* 3. GUESTS & TABLES */}
          {subTab === 'guests' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <FestivaStatCard label="Invitados registrados" value={guests.length} />
                <FestivaStatCard label="Lugares confirmados" value={confirmedSeats} valueTone="success" />
                <FestivaStatCard label="Por confirmar" value={pendingGuestsCount} valueTone="warning" />
                <FestivaStatCard label="Mesas creadas" value={tables.length} />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-4 space-y-5">
                  <form onSubmit={handleAddGuest} className="festiva-card rounded-3xl p-5 space-y-3">
                    <h3 className="font-display text-lg font-extrabold text-[#0B0B0D]">Registrar invitado</h3>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      placeholder="Nombre completo"
                      className={festivaInputClass}
                    />
                    <div className="grid grid-cols-2 gap-2.5">
                      <input
                        type="tel"
                        maxLength={30}
                        value={guestPhone}
                        onChange={(e) => setGuestPhone(e.target.value)}
                        placeholder="WhatsApp"
                        className={festivaInputClass}
                      />
                      <input
                        type="text"
                        maxLength={60}
                        value={guestGroup}
                        onChange={(e) => setGuestGroup(e.target.value)}
                        placeholder="Grupo (ej. Familia)"
                        className={festivaInputClass}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">Acompañantes adicionales</label>
                      <input
                        type="number"
                        min={0}
                        max={20}
                        value={guestCompanions}
                        onChange={(e) => setGuestCompanions(Number(e.target.value))}
                        className={`${festivaInputClass} tabular-nums`}
                      />
                    </div>
                    <FestivaButton type="submit" variant="primary" className="w-full">
                      Agregar invitado
                    </FestivaButton>
                  </form>

                  <form onSubmit={handleAddTable} className="festiva-card rounded-3xl p-5 space-y-3">
                    <h3 className="font-display text-lg font-extrabold text-[#0B0B0D]">Distribución de mesas</h3>
                    <input
                      type="text"
                      required
                      maxLength={60}
                      value={tableName}
                      onChange={(e) => setTableName(e.target.value)}
                      placeholder="Ej. Mesa 1 - Novios"
                      className={festivaInputClass}
                    />
                    <div className="grid grid-cols-2 gap-2.5">
                      <input
                        type="number"
                        min={1}
                        max={50}
                        value={tableCapacity}
                        onChange={(e) => setTableCapacity(Number(e.target.value))}
                        placeholder="Lugares"
                        className={`${festivaInputClass} tabular-nums`}
                      />
                      <input
                        type="text"
                        maxLength={60}
                        value={tableZone}
                        onChange={(e) => setTableZone(e.target.value)}
                        placeholder="Zona"
                        className={festivaInputClass}
                      />
                    </div>
                    <FestivaButton type="submit" variant="secondary" className="w-full">
                      Crear mesa
                    </FestivaButton>

                    {tables.length > 0 && (
                      <div className="pt-2 space-y-2">
                        {tables.map((tbl) => {
                          const assignedSeats = guests
                            .filter((g) => g.tableId === tbl.id)
                            .reduce((s, g) => s + 1 + g.companions, 0);
                          return (
                            <div key={tbl.id} className="rounded-xl border border-[#D9DADF] bg-[#F2F3F6] p-2.5 text-xs">
                              <div className="flex items-center justify-between font-semibold text-[#0B0B0D]">
                                <span>{tbl.name}</span>
                                <span className="font-mono tabular-nums">{assignedSeats}/{tbl.capacity}</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </form>
                </div>

                <FestivaCard className="lg:col-span-8">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#D9DADF]">
                    <h3 className="font-display text-lg font-extrabold text-[#0B0B0D]">Invitados</h3>
                    <FestivaButton type="button" variant="secondary" size="sm" onClick={handleExportGuestsCSV}>
                      <Download className="h-3.5 w-3.5" />
                      Exportar CSV
                    </FestivaButton>
                  </div>

                  {guests.length === 0 ? (
                    <p className="mt-4 text-xs text-[#777982]">Todavía no tienes invitados en la lista.</p>
                  ) : (
                    <div className="mt-3 overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-[#D9DADF] text-[#777982]">
                            <th className="py-2.5 pr-3 font-semibold">Invitado</th>
                            <th className="py-2.5 pr-3 font-semibold">Lugares</th>
                            <th className="py-2.5 pr-3 font-semibold">RSVP</th>
                            <th className="py-2.5 pr-3 font-semibold">Mesa</th>
                            <th className="py-2.5 pr-3 font-semibold">Asistencia</th>
                            <th className="py-2.5 text-right font-semibold">Acción</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#D9DADF]">
                          {guests.map((g) => (
                            <tr key={g.id} className="hover:bg-[#F2F3F6]">
                              <td className="py-2.5 pr-3">
                                <p className="font-semibold text-[#0B0B0D]">{g.fullName}</p>
                                <p className="text-[11px] text-[#777982]">{g.groupName} {g.phone ? `· ${g.phone}` : ''}</p>
                              </td>
                              <td className="py-2.5 pr-3 font-mono tabular-nums text-[#0B0B0D]">1 + {g.companions}</td>
                              <td className="py-2.5 pr-3">
                                <select
                                  value={g.rsvpStatus}
                                  onChange={(e) => handleUpdateGuest(g.id, { rsvpStatus: e.target.value as EventGuest['rsvpStatus'] })}
                                  className="rounded-lg border border-[#D9DADF] bg-white px-2 py-1 text-xs text-[#0B0B0D]"
                                >
                                  <option value="pending">Pendiente</option>
                                  <option value="confirmed">Confirmado</option>
                                  <option value="declined">No asiste</option>
                                </select>
                              </td>
                              <td className="py-2.5 pr-3">
                                <select
                                  value={g.tableId || ''}
                                  onChange={(e) => {
                                    const tbl = tables.find((t) => t.id === e.target.value);
                                    handleUpdateGuest(g.id, {
                                      tableId: tbl?.id || '',
                                      tableName: tbl?.name || '',
                                    });
                                  }}
                                  className="rounded-lg border border-[#D9DADF] bg-white px-2 py-1 text-xs text-[#0B0B0D]"
                                >
                                  <option value="">Sin asignar</option>
                                  {tables.map((t) => (
                                    <option key={t.id} value={t.id}>{t.name}</option>
                                  ))}
                                </select>
                              </td>
                              <td className="py-2.5 pr-3">
                                <button
                                  type="button"
                                  onClick={() => handleUpdateGuest(g.id, { checkedIn: !g.checkedIn })}
                                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                                    g.checkedIn ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-[#E8E9EE] text-[#777982]'
                                  }`}
                                >
                                  {g.checkedIn ? 'Presente' : 'Marcar entrada'}
                                </button>
                              </td>
                              <td className="py-2.5 text-right">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteGuest(g.id)}
                                  className="p-1.5 text-[#777982] hover:text-red-700"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </FestivaCard>
              </div>
            </div>
          )}

          {/* 4. DIGITAL INVITATION & QR */}
          {subTab === 'invitation' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <form onSubmit={handlePublishInvitation} className="lg:col-span-5 festiva-card rounded-3xl p-5 space-y-4">
                <h3 className="font-display text-lg font-extrabold text-[#0B0B0D]">Arma tu invitación</h3>
                <div>
                  <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">Estilo visual</label>
                  <select
                    value={inviteTheme}
                    onChange={(e) => setInviteTheme(e.target.value as InviteTheme)}
                    className={festivaSelectClass}
                  >
                    <option value="editorial">Editorial Blanco & Negro</option>
                    <option value="jardin">Jardín Botánico</option>
                    <option value="nocturno">Negro & Magenta</option>
                    <option value="clasico">Clásico Hacienda</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">Mensaje para tus invitados</label>
                  <textarea
                    rows={4}
                    maxLength={600}
                    value={inviteMessage}
                    onChange={(e) => setInviteMessage(e.target.value)}
                    className={festivaTextareaClass}
                  />
                </div>

                <label className="flex items-center gap-2.5 text-sm text-[#0B0B0D]">
                  <input
                    type="checkbox"
                    checked={rsvpEnabled}
                    onChange={(e) => setRsvpEnabled(e.target.checked)}
                    className="h-4 w-4 accent-[#E50078]"
                  />
                  <span>Dejar que confirmen asistencia en línea</span>
                </label>

                {inviteSavedMsg && (
                  <p className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-900">{inviteSavedMsg}</p>
                )}

                <FestivaButton type="submit" variant="primary" className="w-full">
                  Guardar y publicar invitación
                </FestivaButton>

                <div className="pt-3 border-t border-[#D9DADF] flex flex-wrap gap-2">
                  <FestivaButton
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="flex-1"
                    onClick={() => {
                      navigator.clipboard?.writeText(inviteUrl);
                      setInviteCopied(true);
                      setTimeout(() => setInviteCopied(false), 2000);
                    }}
                  >
                    <Copy className="h-3.5 w-3.5" />
                    {inviteCopied ? 'Enlace copiado' : 'Copiar enlace'}
                  </FestivaButton>
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(
                      `¡Hola! Te invito a ${selectedEvent.name} el ${formatDateEs(selectedEvent.date)} en ${selectedEvent.location}. Confirma tu asistencia aquí: ${inviteUrl}`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 transition-colors"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    Mandar por WhatsApp
                  </a>
                </div>
              </form>

              <div className="lg:col-span-7 space-y-5">
                <FestivaCard padding="lg" className="flex flex-col sm:flex-row items-center gap-6">
                  <div className="rounded-2xl border border-[#D9DADF] bg-white p-3 shrink-0">
                    <QRCodeSVG value={inviteUrl} size={148} bgColor="#FFFFFF" fgColor="#0B0B0D" />
                  </div>
                  <div className="space-y-2 text-center sm:text-left">
                    <p className="text-xs font-bold text-[#E50078]">Así se ve tu invitación</p>
                    <h3 className="font-display text-2xl font-extrabold text-[#0B0B0D]">{selectedEvent.name}</h3>
                    <p className="text-xs text-[#777982]">
                      {formatDateEs(selectedEvent.date)} {selectedEvent.time ? `· ${selectedEvent.time} hrs` : ''} · {selectedEvent.location}
                    </p>
                    <p className="text-xs text-[#777982] italic">"{inviteMessage}"</p>
                    <a
                      href={inviteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-block pt-1 text-xs font-bold text-[#E50078] hover:underline"
                    >
                      Ver como invitado →
                    </a>
                  </div>
                </FestivaCard>

                {/* Live RSVPs received from invitation link */}
                <FestivaCard>
                  <h3 className="font-display text-lg font-extrabold text-[#0B0B0D]">
                    Quienes ya respondieron ({rsvps.length})
                  </h3>
                  {rsvps.length === 0 ? (
                    <p className="mt-2 text-xs text-[#777982]">
                      Cuando compartas tu enlace por WhatsApp o QR, aquí irás viendo quién confirma.
                    </p>
                  ) : (
                    <ul className="mt-3 divide-y divide-[#D9DADF]">
                      {rsvps.map((r) => (
                        <li key={r.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                          <div>
                            <p className="font-bold text-[#0B0B0D]">{r.guestName}</p>
                            <p className="text-[#777982]">
                              {r.attending ? `Asiste (+${r.companions} acompañantes)` : 'No asiste'}
                              {r.message ? ` · "${r.message}"` : ''}
                            </p>
                          </div>
                          <FestivaButton
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => handleImportRsvpAsGuest(r)}
                          >
                            Pasar a lista de invitados
                          </FestivaButton>
                        </li>
                      ))}
                    </ul>
                  )}
                </FestivaCard>
              </div>
            </div>
          )}

          {/* 5. FINANCES & PAYMENTS */}
          {subTab === 'finances' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <FestivaStatCard label="Tu presupuesto" value={formatMXN(selectedEvent.budget)} />
                <FestivaStatCard label="Ya comprometido" value={formatMXN(totalCommitted)} valueTone="magenta" />
                <FestivaStatCard label="Ya pagado" value={formatMXN(totalPaid)} valueTone="success" />
                <FestivaStatCard label="Falta por pagar" value={formatMXN(totalPendingDebt)} valueTone="warning" />
              </div>

              {/* Budget vs Real Bar */}
              <FestivaCard>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-[#0B0B0D]">Así va tu dinero</h3>
                    <p className="text-xs text-[#777982] tabular-nums">
                      Llevas usado el {budgetPct}% · Lo que tienes para gastar: {formatMXN(Math.max(0, selectedEvent.budget - totalCommitted))}
                    </p>
                  </div>
                  <FestivaButton
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => window.print()}
                    className="no-print"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Imprimir cuentas
                  </FestivaButton>
                </div>
                <div className="mt-3 h-3 w-full overflow-hidden rounded-full bg-[#E8E9EE]">
                  <div
                    className={`h-full transition-all ${totalCommitted > selectedEvent.budget ? 'bg-red-600' : 'bg-[#E50078]'}`}
                    style={{ width: `${budgetPct}%` }}
                  />
                </div>
              </FestivaCard>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="no-print lg:col-span-4 space-y-5">
                  <form onSubmit={handleAddExpense} className="festiva-card rounded-3xl p-5 space-y-3">
                    <h3 className="font-display text-lg font-extrabold text-[#0B0B0D]">Registrar gasto o contrato</h3>
                    <input
                      type="text"
                      required
                      maxLength={140}
                      value={expConcept}
                      onChange={(e) => setExpConcept(e.target.value)}
                      placeholder="Concepto (ej. Renta de salón)"
                      className={festivaInputClass}
                    />
                    <div className="grid grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        required
                        maxLength={80}
                        value={expCategory}
                        onChange={(e) => setExpCategory(e.target.value)}
                        placeholder="Categoría"
                        className={festivaInputClass}
                      />
                      <input
                        type="text"
                        maxLength={120}
                        value={expProvider}
                        onChange={(e) => setExpProvider(e.target.value)}
                        placeholder="Proveedor"
                        className={festivaInputClass}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">Costo total (MXN)</label>
                        <input
                          type="number"
                          min={0}
                          required
                          value={expTotal}
                          onChange={(e) => setExpTotal(Number(e.target.value))}
                          className={`${festivaInputClass} tabular-nums`}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">Anticipo pagado</label>
                        <input
                          type="number"
                          min={0}
                          value={expPaid}
                          onChange={(e) => setExpPaid(Number(e.target.value))}
                          className={`${festivaInputClass} tabular-nums`}
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">Fecha límite de liquidación</label>
                      <input
                        type="date"
                        value={expDueDate}
                        onChange={(e) => setExpDueDate(e.target.value)}
                        className={festivaInputClass}
                      />
                    </div>
                    <FestivaButton type="submit" variant="primary" className="w-full">
                      Agregar al presupuesto
                    </FestivaButton>
                  </form>

                  {/* Payment & Transfers Architecture */}
                  <form onSubmit={handleRegisterPayment} className="festiva-card rounded-3xl p-5 space-y-3">
                    <div className="flex items-center gap-2">
                      <CreditCard className="h-4 w-4 text-[#E50078]" />
                      <h3 className="font-display text-lg font-extrabold text-[#0B0B0D]">Registrar pago o anticipo</h3>
                    </div>
                    <p className="text-xs text-[#777982]">
                      {cardGatewayReady
                        ? 'Ya puedes pagar con tarjeta en línea o anotar tus transferencias SPEI.'
                        : 'Los pagos con tarjeta en línea estarán disponibles cuando activemos el cobro con tarjeta; por ahora anota aquí tus transferencias o pagos en efectivo.'}
                    </p>
                    {paymentNotice && (
                      <div className="flex items-start gap-2 rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
                        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                        <span>{paymentNotice}</span>
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-2.5">
                      <select
                        value={txType}
                        onChange={(e) => setTxType(e.target.value as TransactionType)}
                        className={festivaSelectClass}
                      >
                        <option value="deposit">Anticipo</option>
                        <option value="partial">Abono parcial</option>
                        <option value="final">Liquidación final</option>
                        <option value="refund_request">Solicitud reembolso</option>
                      </select>
                      <select
                        value={txMethod}
                        onChange={(e) => setTxMethod(e.target.value as TransactionMethod)}
                        className={festivaSelectClass}
                      >
                        <option value="bank_transfer">Transferencia SPEI</option>
                        <option value="cash">Efectivo con recibo</option>
                        <option value="card_gateway_pending">Tarjeta (requiere pasarela)</option>
                      </select>
                    </div>
                    <input
                      type="number"
                      min={1}
                      required
                      value={txAmount || ''}
                      onChange={(e) => setTxAmount(Number(e.target.value))}
                      placeholder="Monto en MXN"
                      className={`${festivaInputClass} tabular-nums`}
                    />
                    <input
                      type="text"
                      maxLength={120}
                      value={txProvider}
                      onChange={(e) => setTxProvider(e.target.value)}
                      placeholder="Proveedor destinatario"
                      className={festivaInputClass}
                    />
                    <input
                      type="text"
                      maxLength={120}
                      value={txRef}
                      onChange={(e) => setTxRef(e.target.value)}
                      placeholder="Folio o referencia bancaria"
                      className={festivaInputClass}
                    />
                    <FestivaButton type="submit" variant="dark" className="w-full">
                      Guardar movimiento
                    </FestivaButton>
                  </form>
                </div>

                <div className="lg:col-span-8 space-y-5">
                  <FestivaCard>
                    <h3 className="font-display text-lg font-extrabold text-[#0B0B0D]">Desglose de gastos y adeudos</h3>
                    {expenses.length === 0 ? (
                      <p className="mt-3 text-xs text-[#777982]">Aún no hay gastos registrados.</p>
                    ) : (
                      <div className="mt-3 overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-[#D9DADF] text-[#777982]">
                              <th className="py-2 pr-3 font-semibold">Concepto</th>
                              <th className="py-2 pr-3 font-semibold text-right">Total</th>
                              <th className="py-2 pr-3 font-semibold text-right">Pagado</th>
                              <th className="py-2 pr-3 font-semibold text-right">Pendiente</th>
                              <th className="py-2 pr-3 font-semibold">Estado</th>
                              <th className="no-print py-2 text-right font-semibold">Acciones</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#D9DADF]">
                            {expenses.map((ex) => {
                              const debt = Math.max(0, ex.totalAmount - ex.paidAmount);
                              return (
                                <tr key={ex.id}>
                                  <td className="py-2.5 pr-3">
                                    <p className="font-semibold text-[#0B0B0D]">{ex.concept}</p>
                                    <p className="text-[11px] text-[#777982]">{ex.category} {ex.providerName ? `· ${ex.providerName}` : ''}</p>
                                  </td>
                                  <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-[#0B0B0D]">{formatMXN(ex.totalAmount)}</td>
                                  <td className="py-2.5 pr-3 text-right font-mono text-emerald-700 tabular-nums">{formatMXN(ex.paidAmount)}</td>
                                  <td className="py-2.5 pr-3 text-right font-mono text-amber-700 tabular-nums">{formatMXN(debt)}</td>
                                  <td className="py-2.5 pr-3 text-[#0B0B0D]">
                                    {ex.status === 'paid' ? 'Liquidado' : ex.status === 'deposit_paid' ? 'Anticipo' : 'Pendiente'}
                                  </td>
                                  <td className="no-print py-2.5 text-right space-x-2">
                                    {ex.status !== 'paid' && (
                                      <button
                                        type="button"
                                        onClick={() => handleMarkExpensePaid(ex)}
                                        className="text-[#E50078] font-bold hover:underline"
                                      >
                                        Liquidar
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteExpense(ex.id)}
                                      className="text-[#777982] hover:text-red-700"
                                    >
                                      Eliminar
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </FestivaCard>

                  <FestivaCard>
                    <h3 className="font-display text-lg font-extrabold text-[#0B0B0D]">Historial de pagos ({transactions.length})</h3>
                    {transactions.length === 0 ? (
                      <p className="mt-2 text-xs text-[#777982]">Todavía no has anotado pagos o anticipos.</p>
                    ) : (
                      <ul className="mt-3 divide-y divide-[#D9DADF] text-xs">
                        {transactions.map((t) => (
                          <li key={t.id} className="py-2.5 flex items-center justify-between gap-3">
                            <div>
                              <p className="font-semibold text-[#0B0B0D]">
                                {t.providerName || 'Movimiento'} · {t.type === 'deposit' ? 'Anticipo' : t.type === 'final' ? 'Liquidación' : t.type === 'refund_request' ? 'Reembolso' : 'Abono'}
                              </p>
                              <p className="text-[#777982]">
                                {t.method === 'bank_transfer' ? 'Transferencia SPEI' : 'Efectivo'} {t.reference ? `· Ref: ${t.reference}` : ''}
                              </p>
                            </div>
                            <span className="font-mono font-bold text-[#0B0B0D] tabular-nums">{formatMXN(t.amount)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </FestivaCard>
                </div>
              </div>
            </div>
          )}

          {/* 6. PROVIDERS & QUOTES FOR EVENT */}
          {subTab === 'providers' && (
            <FestivaCard padding="lg" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-lg font-extrabold text-[#0B0B0D]">Proveedores de este evento</h3>
                  <p className="text-xs text-[#777982]">Precios que pediste y servicios contratados</p>
                </div>
                <FestivaButton type="button" variant="primary" size="sm" onClick={() => onNavigateMarketplace()}>
                  Encuentra todo para tu evento
                </FestivaButton>
              </div>

              {eventQuotes.length === 0 ? (
                <p className="text-sm text-[#777982]">
                  Todavía no has pedido precios para {selectedEvent.name}. Entra a Encuentra todo para tu evento y pide precios reales.
                </p>
              ) : (
                <div className="divide-y divide-[#D9DADF]">
                  {eventQuotes.map((q) => {
                    const linkedContract = contracts.find((c) => c.quoteId === q.id);
                    return (
                      <div key={q.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-bold text-[#0B0B0D]">{q.providerName}</p>
                          <p className="text-xs text-[#777982]">
                            {q.serviceCategory || 'Servicio'} · Estado: <strong className="text-[#0B0B0D]">{q.status}</strong>
                            {linkedContract ? ` · Contrato ${linkedContract.folio} (${CONTRACT_STATUS_LABELS[linkedContract.status]})` : ''}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2.5">
                          {typeof q.proposedAmount === 'number' && (
                            <span className="font-mono text-sm font-bold text-[#E50078] tabular-nums">
                              {formatMXN(q.proposedAmount)}
                            </span>
                          )}
                          {(linkedContract || q.status === 'hired') && onOpenContracts && (
                            <FestivaButton
                              type="button"
                              variant="dark"
                              size="sm"
                              onClick={() => onOpenContracts(linkedContract?.id)}
                            >
                              <FileCheck2 className="h-3.5 w-3.5 text-[#E50078]" />
                              {linkedContract ? 'Ver contrato' : 'Contratos PDF'}
                            </FestivaButton>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </FestivaCard>
          )}
        </>
      )}

      {/* CREATE / EDIT EVENT MODAL */}
      {showEventModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-3xl border border-[#D9DADF] bg-white p-6 shadow-2xl max-h-[92vh] overflow-y-auto">
            <h2 className="font-display text-2xl font-extrabold text-[#0B0B0D]">
              {editingEvent ? 'Editar mi plan' : '¿Qué vamos a celebrar?'}
            </h2>
            <p className="mt-1 text-xs text-[#777982]">
              Cuéntanos lo básico de tu evento y lo que quieres gastar en MXN.
            </p>
            {formError && (
              <div className="mt-4">
                <ErrorBanner
                  title="Atención"
                  message={formError}
                  onDismiss={() => setFormError(null)}
                />
                {!user && onRequireAuth && (
                  <FestivaButton
                    type="button"
                    variant="dark"
                    size="sm"
                    className="mt-2 w-full"
                    onClick={() => {
                      setShowEventModal(false);
                      onRequireAuth();
                    }}
                  >
                    Iniciar sesión o crear cuenta para guardar
                  </FestivaButton>
                )}
              </div>
            )}
            <form onSubmit={handleSaveEvent} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">Nombre del evento</label>
                <input
                  type="text"
                  required
                  maxLength={140}
                  value={evName}
                  onChange={(e) => setEvName(e.target.value)}
                  placeholder="Ej. Boda de Sofía y Diego / XV Años de Valeria"
                  className={festivaInputClass}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">Categoría</label>
                  <select
                    value={evCategory}
                    onChange={(e) => setEvCategory(e.target.value)}
                    className={festivaSelectClass}
                  >
                    {EVENT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">Estado</label>
                  <select
                    value={evStatus}
                    onChange={(e) => setEvStatus(e.target.value as EventStatus)}
                    className={festivaSelectClass}
                  >
                    <option value="planning">En planeación</option>
                    <option value="confirmed">Confirmado</option>
                    <option value="in_progress">En curso</option>
                    <option value="completed">Finalizado</option>
                    <option value="cancelled">Cancelado</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">Fecha</label>
                  <input
                    type="date"
                    required
                    value={evDate}
                    onChange={(e) => setEvDate(e.target.value)}
                    className={festivaInputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">Hora</label>
                  <input
                    type="time"
                    value={evTime}
                    onChange={(e) => setEvTime(e.target.value)}
                    className={festivaInputClass}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">Ubicación / Salón</label>
                  <input
                    type="text"
                    required
                    maxLength={180}
                    value={evLocation}
                    onChange={(e) => setEvLocation(e.target.value)}
                    placeholder="Ej. Jardín Las Fuentes, Centro"
                    className={festivaInputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">Ciudad</label>
                  <input
                    type="text"
                    maxLength={80}
                    value={evCity}
                    onChange={(e) => setEvCity(e.target.value)}
                    className={festivaInputClass}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">Invitados estimados</label>
                  <input
                    type="number"
                    min={1}
                    max={50000}
                    required
                    value={evGuests}
                    onChange={(e) => setEvGuests(Number(e.target.value))}
                    className={`${festivaInputClass} tabular-nums`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">Presupuesto (MXN)</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={evBudget}
                    onChange={(e) => setEvBudget(Number(e.target.value))}
                    className={`${festivaInputClass} tabular-nums`}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">Imagen de portada</label>
                <div className="grid grid-cols-5 gap-2">
                  {CURATED_COVERS.map((cov) => (
                    <button
                      key={cov.id}
                      type="button"
                      onClick={() => setEvCover(cov.url)}
                      className={`overflow-hidden rounded-xl border-2 h-12 ${
                        evCover === cov.url ? 'border-[#E50078]' : 'border-transparent'
                      }`}
                    >
                      <img src={cov.url} alt={cov.label} referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">Descripción o notas</label>
                <textarea
                  rows={2}
                  maxLength={1500}
                  value={evDesc}
                  onChange={(e) => setEvDesc(e.target.value)}
                  className={festivaTextareaClass}
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <FestivaButton
                  type="button"
                  variant="ghost"
                  onClick={() => setShowEventModal(false)}
                >
                  Cancelar
                </FestivaButton>
                <FestivaButton
                  type="submit"
                  variant="primary"
                  disabled={savingEvent}
                >
                  {savingEvent ? 'Guardando...' : editingEvent ? 'Guardar cambios' : 'Organizar mi evento'}
                </FestivaButton>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
