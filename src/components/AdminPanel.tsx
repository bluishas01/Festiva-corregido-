import React, { useEffect, useState, useMemo } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  setDoc,
  updateDoc,
  serverTimestamp,
} from 'firebase/firestore';
import {
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Star,
  FolderTree,
  Users,
  Flag,
  Activity,
  Package,
  PauseCircle,
  Search,
  CalendarDays,
  FileText,
  FileCheck2,
  BarChart3,
  Building2,
  AlertCircle,
  Eye,
  Lock,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import {
  adminModerateListing,
  formatListingPrice,
  LISTING_STATUS_LABELS,
  subscribeAllListingsAdmin,
  syncProviderApprovalOnListings,
} from '../lib/marketplaceService';
import {
  DEFAULT_MARKETPLACE_CATEGORIES,
  formatMXN,
  getCategoryName,
  type AdminLogEntry,
  type ContractRecord,
  type FestivaEvent,
  type MarketplaceCategory,
  type ModerationReport,
  type ProviderApprovalStatus,
  type ProviderListing,
  type ProviderProfile,
  type Quote,
  type UserProfile,
} from '../types/festiva';
import {
  FestivaButton,
  FestivaCard,
  FestivaSectionHeader,
  FestivaStatCard,
  FestivaStatusBadge,
  festivaInputClass,
} from './FestivaUI';

interface AdminPanelProps {
  providers: ProviderProfile[];
  categories: MarketplaceCategory[];
}

export const AdminPanel: React.FC<AdminPanelProps> = ({ providers, categories }) => {
  const { user, isAdminServerVerified } = useAuth();
  const [adminTab, setAdminTab] = useState<
    | 'dashboard'
    | 'providers'
    | 'listings'
    | 'users'
    | 'events'
    | 'transactions'
    | 'categories'
    | 'reports'
    | 'logs'
  >('dashboard');

  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [listingsList, setListingsList] = useState<ProviderListing[]>([]);
  const [eventsList, setEventsList] = useState<FestivaEvent[]>([]);
  const [quotesList, setQuotesList] = useState<Quote[]>([]);
  const [contractsList, setContractsList] = useState<ContractRecord[]>([]);
  const [reports, setReports] = useState<ModerationReport[]>([]);
  const [logs, setLogs] = useState<AdminLogEntry[]>([]);
  
  const [searchTerm, setSearchTerm] = useState('');
  const [rejectingListingId, setRejectingListingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [newCatName, setNewCatName] = useState('');
  const [newCatSlug, setNewCatSlug] = useState('');
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isAdminServerVerified) return;

    const unsubUsers = onSnapshot(
      collection(db, 'users'),
      (snap) => setUsersList(snap.docs.map((d) => ({ ...(d.data() as UserProfile) }))),
      () => setUsersList([])
    );

    const unsubListings = subscribeAllListingsAdmin(
      (list) => setListingsList(list),
      () => setListingsList([])
    );

    const unsubEvents = onSnapshot(
      collection(db, 'events'),
      (snap) => setEventsList(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FestivaEvent, 'id'>) }))),
      () => setEventsList([])
    );

    const unsubQuotes = onSnapshot(
      collection(db, 'quotes'),
      (snap) => setQuotesList(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Quote, 'id'>) }))),
      () => setQuotesList([])
    );

    const unsubContracts = onSnapshot(
      collection(db, 'contracts'),
      (snap) => setContractsList(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ContractRecord, 'id'>) }))),
      () => setContractsList([])
    );

    const unsubReports = onSnapshot(
      collection(db, 'reports'),
      (snap) => setReports(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ModerationReport, 'id'>) }))),
      () => setReports([])
    );

    const unsubLogs = onSnapshot(
      collection(db, 'adminLogs'),
      (snap) => setLogs(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AdminLogEntry, 'id'>) }))),
      () => setLogs([])
    );

    return () => {
      unsubUsers();
      unsubListings();
      unsubEvents();
      unsubQuotes();
      unsubContracts();
      unsubReports();
      unsubLogs();
    };
  }, [isAdminServerVerified]);

  if (!isAdminServerVerified) {
    return (
      <div className="rounded-3xl border border-red-200 bg-red-50 p-10 text-center space-y-3">
        <ShieldCheck className="mx-auto h-12 w-12 text-red-700" />
        <h2 className="font-display text-2xl font-bold text-red-900">Acceso restringido al Administrador General</h2>
        <p className="text-sm text-red-800 max-w-md mx-auto">
          Esta ruta está protegida por el servidor y requiere privilegios `super_admin` verificados.
        </p>
      </div>
    );
  }

  async function recordAuditLog(action: string, targetPath: string, details: string) {
    if (!user) return;
    const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    try {
      await setDoc(doc(db, 'adminLogs', logId), {
        adminUid: user.uid,
        adminEmail: user.email || '',
        action: action.slice(0, 120),
        targetPath: targetPath.slice(0, 200),
        details: details.slice(0, 400),
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `adminLogs/${logId}`);
    }
  }

  async function handleProviderApproval(prov: ProviderProfile, approvalStatus: ProviderApprovalStatus) {
    try {
      await updateDoc(doc(db, 'providers', prov.id), {
        approvalStatus,
        updatedAt: serverTimestamp(),
      });
      await syncProviderApprovalOnListings(prov.id, approvalStatus);
      await recordAuditLog(
        `Proveedor ${approvalStatus}`,
        `providers/${prov.id}`,
        `${prov.businessName} cambiado a ${approvalStatus}`
      );
      setActionMessage(`Proveedor "${prov.businessName}" actualizado a ${approvalStatus}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `providers/${prov.id}`);
    }
  }

  async function handleModerateListing(listing: ProviderListing, status: ProviderListing['status'], reason = '') {
    const linkedProvider = providers.find((p) => p.id === listing.providerId);
    const providerApproved = linkedProvider ? linkedProvider.approvalStatus === 'approved' : listing.providerApproved;
    await adminModerateListing(listing.id, status, providerApproved, reason);
    await recordAuditLog(
      `Publicación ${status}`,
      `providerListings/${listing.id}`,
      `${listing.title} (${listing.providerName}) -> ${status}`
    );
    if (rejectingListingId === listing.id) {
      setRejectingListingId(null);
      setRejectReason('');
    }
    setActionMessage(`Publicación "${listing.title}" moderada con estado: ${LISTING_STATUS_LABELS[status]}.`);
  }

  async function handleToggleFeatured(prov: ProviderProfile) {
    try {
      await updateDoc(doc(db, 'providers', prov.id), {
        isFeatured: !prov.isFeatured,
        updatedAt: serverTimestamp(),
      });
      await recordAuditLog(
        prov.isFeatured ? 'Quitar destacado' : 'Destacar proveedor',
        `providers/${prov.id}`,
        prov.businessName
      );
      setActionMessage(`Estado destacado actualizado para "${prov.businessName}".`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `providers/${prov.id}`);
    }
  }

  async function handleSeedDefaultCategories() {
    for (const cat of DEFAULT_MARKETPLACE_CATEGORIES) {
      await setDoc(doc(db, 'categories', cat.slug), {
        slug: cat.slug,
        name: cat.name,
        active: cat.active,
        order: cat.order,
        updatedAt: serverTimestamp(),
      });
    }
    await recordAuditLog('Inicializar 17 categorías', 'categories', 'Sincronización de catálogo oficial');
    setActionMessage('Las 17 categorías oficiales de FESTIVA fueron sincronizadas.');
  }

  async function handleCreateCategory(e: React.FormEvent) {
    e.preventDefault();
    const slug = newCatSlug.toLowerCase().trim().replace(/[^a-z0-9_-]+/g, '-');
    if (!slug || !newCatName.trim()) return;
    try {
      await setDoc(doc(db, 'categories', slug), {
        slug,
        name: newCatName.trim().slice(0, 80),
        active: true,
        order: categories.length + 1,
        updatedAt: serverTimestamp(),
      });
      await recordAuditLog('Crear categoría', `categories/${slug}`, newCatName.trim());
      setActionMessage(`Categoría "${newCatName}" creada con éxito.`);
      setNewCatName('');
      setNewCatSlug('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `categories/${slug}`);
    }
  }

  async function handleToggleCategory(cat: MarketplaceCategory) {
    try {
      await updateDoc(doc(db, 'categories', cat.id), {
        slug: cat.slug,
        name: cat.name,
        active: !cat.active,
        order: cat.order,
        updatedAt: serverTimestamp(),
      });
      await recordAuditLog('Cambiar estado categoría', `categories/${cat.id}`, `${cat.name}: ${!cat.active}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `categories/${cat.id}`);
    }
  }

  async function handleResolveReport(rep: ModerationReport, status: ModerationReport['status']) {
    try {
      await updateDoc(doc(db, 'reports', rep.id), {
        status,
        updatedAt: serverTimestamp(),
      });
      await recordAuditLog(`Reporte ${status}`, `reports/${rep.id}`, rep.reason);
      setActionMessage(`Reporte marcado como ${status}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `reports/${rep.id}`);
    }
  }

  const pendingProviders = providers.filter((p) => p.approvalStatus === 'pending');
  const publishedListings = listingsList.filter((l) => l.status === 'published' && l.providerApproved);
  const pendingListings = listingsList.filter((l) => l.status === 'pending');
  const openReports = reports.filter((r) => r.status === 'open');

  const filteredUsers = useMemo(() => {
    if (!searchTerm.trim()) return usersList;
    const term = searchTerm.toLowerCase();
    return usersList.filter(
      (u) =>
        (u.displayName || '').toLowerCase().includes(term) ||
        (u.email || '').toLowerCase().includes(term) ||
        (u.city || '').toLowerCase().includes(term)
    );
  }, [usersList, searchTerm]);

  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-[#D9DADF] bg-[#0B0B0D] p-6 sm:p-8 text-white shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 rounded-xl bg-[#E50078]/20 px-3 py-1 text-xs font-bold text-[#E50078] mb-2">
            <ShieldCheck className="h-4 w-4" />
            <span>FESTIVA ADMIN · Super Admin Autorizado</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight">
            Panel General de Administración
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-white/70">
            Control centralizado de usuarios, proveedores, catálogo dinámico, eventos, contratos y auditoría en tiempo real.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs text-white/80">{user?.email}</span>
        </div>
      </div>

      {actionMessage && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs sm:text-sm text-emerald-900">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
            <span>{actionMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionMessage(null)}
            className="text-xs font-bold text-emerald-800 hover:underline"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* Global Indicators (Dashboard A) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <FestivaStatCard label="Usuarios registrados" value={usersList.length} />
        <FestivaStatCard label="Proveedores aprobados" value={providers.filter((p) => p.approvalStatus === 'approved').length} valueTone="success" />
        <FestivaStatCard label="Proveedores pendientes" value={pendingProviders.length} valueTone="warning" />
        <FestivaStatCard label="Publicaciones publicadas" value={publishedListings.length} valueTone="magenta" />
      </div>

      {/* Admin Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-[#D9DADF] bg-[#E8E9EE] p-1.5">
        {[
          { id: 'dashboard', label: 'Resumen', icon: BarChart3 },
          { id: 'providers', label: `Proveedores (${providers.length})`, icon: Building2 },
          { id: 'listings', label: `Publicaciones (${listingsList.length})`, icon: Package },
          { id: 'users', label: `Usuarios (${usersList.length})`, icon: Users },
          { id: 'events', label: `Eventos (${eventsList.length})`, icon: CalendarDays },
          { id: 'transactions', label: `Cotizaciones y Contratos (${quotesList.length}/${contractsList.length})`, icon: FileText },
          { id: 'categories', label: 'Categorías (17)', icon: FolderTree },
          { id: 'reports', label: `Reportes (${openReports.length})`, icon: Flag },
          { id: 'logs', label: `Bitácora (${logs.length})`, icon: Activity },
        ].map((t) => {
          const Icon = t.icon;
          const active = adminTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setAdminTab(t.id as typeof adminTab)}
              className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                active ? 'bg-[#0B0B0D] text-white shadow-xs' : 'text-[#777982] hover:text-[#0B0B0D]'
              }`}
            >
              <Icon className={`h-4 w-4 ${active ? 'text-[#E50078]' : 'text-[#777982]'}`} />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab 1: Dashboard Resumen */}
      {adminTab === 'dashboard' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <FestivaCard className="md:col-span-2 space-y-4">
            <h2 className="font-display text-lg font-bold text-[#0B0B0D]">Indicadores clave de la plataforma</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="rounded-2xl bg-[#F2F3F6] p-3.5">
                <p className="text-xs text-[#777982]">Eventos registrados</p>
                <p className="mt-1 font-display text-2xl font-extrabold text-[#0B0B0D]">{eventsList.length}</p>
              </div>
              <div className="rounded-2xl bg-[#F2F3F6] p-3.5">
                <p className="text-xs text-[#777982]">Cotizaciones enviadas</p>
                <p className="mt-1 font-display text-2xl font-extrabold text-[#0B0B0D]">{quotesList.length}</p>
              </div>
              <div className="rounded-2xl bg-[#F2F3F6] p-3.5">
                <p className="text-xs text-[#777982]">Contratos digitales</p>
                <p className="mt-1 font-display text-2xl font-extrabold text-[#0B0B0D]">{contractsList.length}</p>
              </div>
              <div className="rounded-2xl bg-[#F2F3F6] p-3.5">
                <p className="text-xs text-[#777982]">Publicaciones pendientes</p>
                <p className="mt-1 font-display text-2xl font-extrabold text-[#E50078]">{pendingListings.length}</p>
              </div>
              <div className="rounded-2xl bg-[#F2F3F6] p-3.5">
                <p className="text-xs text-[#777982]">Reportes abiertos</p>
                <p className="mt-1 font-display text-2xl font-extrabold text-red-600">{openReports.length}</p>
              </div>
              <div className="rounded-2xl bg-[#F2F3F6] p-3.5">
                <p className="text-xs text-[#777982]">Operaciones auditadas</p>
                <p className="mt-1 font-display text-2xl font-extrabold text-[#0B0B0D]">{logs.length}</p>
              </div>
            </div>
          </FestivaCard>

          <FestivaCard className="space-y-4">
            <h2 className="font-display text-lg font-bold text-[#0B0B0D]">Acceso Rápido y Seguridad</h2>
            <div className="space-y-2.5 text-xs text-[#777982] leading-relaxed">
              <div className="flex items-center gap-2 text-emerald-700 font-semibold">
                <CheckCircle2 className="h-4 w-4" />
                <span>Backend verificado en servidor</span>
              </div>
              <p>
                Todas las operaciones de aprobación y moderación están protegidas por reglas de Firestore y validación de tokens en el servidor.
              </p>
              <div className="pt-2">
                <FestivaButton
                  variant="secondary"
                  size="sm"
                  onClick={() => setAdminTab('providers')}
                  className="w-full"
                >
                  Revisar proveedores pendientes ({pendingProviders.length})
                </FestivaButton>
              </div>
            </div>
          </FestivaCard>
        </div>
      )}

      {/* Tab 2: Providers */}
      {adminTab === 'providers' && (
        <FestivaCard className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-extrabold text-[#0B0B0D]">Gestión y aprobación de proveedores</h2>
              <p className="text-xs text-[#777982]">Aprueba, suspende o destaca negocios en el marketplace.</p>
            </div>
          </div>

          {providers.length === 0 ? (
            <p className="text-xs text-[#777982]">No hay proveedores registrados.</p>
          ) : (
            <div className="divide-y divide-[#D9DADF]">
              {providers.map((p) => (
                <div key={p.id} className="py-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="text-sm font-bold text-[#0B0B0D]">{p.businessName}</p>
                    <p className="text-[#777982]">
                      {p.city}, {p.state} · Desde {formatMXN(p.priceFrom)} · Estado:{' '}
                      <strong className="text-[#0B0B0D]">{p.approvalStatus}</strong>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleProviderApproval(p, 'approved')}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-emerald-700 px-3 py-1.5 font-semibold text-white hover:bg-emerald-800 transition-colors"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Aprobar
                    </button>
                    <button
                      type="button"
                      onClick={() => handleProviderApproval(p, 'suspended')}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 font-semibold text-red-800 hover:bg-red-100 transition-colors"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Suspender
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleFeatured(p)}
                      className={`inline-flex min-h-[36px] items-center gap-1 rounded-xl border px-3 py-1.5 font-semibold transition-colors ${
                        p.isFeatured ? 'border-[#E50078]/40 bg-[#FDF0F6] text-[#E50078]' : 'border-[#D9DADF] text-[#0B0B0D] hover:bg-[#F2F3F6]'
                      }`}
                    >
                      <Star className="h-3.5 w-3.5" />
                      {p.isFeatured ? 'Destacado' : 'Destacar'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </FestivaCard>
      )}

      {/* Tab 3: Listings */}
      {adminTab === 'listings' && (
        <FestivaCard className="space-y-4">
          <h2 className="font-display text-lg font-extrabold text-[#0B0B0D]">
            Moderación del catálogo dinámico ({listingsList.length})
          </h2>
          {listingsList.length === 0 ? (
            <p className="text-xs text-[#777982]">No hay publicaciones en providerListings.</p>
          ) : (
            <div className="divide-y divide-[#D9DADF]">
              {listingsList.map((item) => {
                const linkedProv = providers.find((p) => p.id === item.providerId);
                const provApproved = linkedProv ? linkedProv.approvalStatus === 'approved' : item.providerApproved;
                return (
                  <div key={item.id} className="py-4 space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {item.images?.[0] && (
                          <img
                            src={item.images[0]}
                            alt={item.title}
                            className="h-12 w-14 rounded-xl object-cover border border-[#D9DADF] shrink-0"
                          />
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#0B0B0D] truncate">{item.title}</p>
                          <p className="text-[#777982] truncate">
                            {item.providerName} · {getCategoryName(item.category, categories)} · {formatListingPrice(item)} · {item.location}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-2">
                            <FestivaStatusBadge
                              tone={
                                item.status === 'published'
                                  ? 'success'
                                  : item.status === 'pending'
                                    ? 'warning'
                                    : item.status === 'rejected'
                                      ? 'danger'
                                      : 'neutral'
                              }
                            >
                              {LISTING_STATUS_LABELS[item.status]}
                            </FestivaStatusBadge>
                            {!provApproved && (
                              <span className="text-[11px] font-semibold text-amber-800">
                                Negocio aún no aprobado ({linkedProv?.approvalStatus || 'pendiente'})
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleModerateListing(item, 'published')}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-emerald-700 px-3 py-1.5 font-semibold text-white hover:bg-emerald-800 transition-colors"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Publicar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleModerateListing(item, 'paused')}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-[#D9DADF] bg-white px-3 py-1.5 font-semibold text-[#0B0B0D] hover:bg-[#F2F3F6] transition-colors"
                        >
                          <PauseCircle className="h-3.5 w-3.5" />
                          <span>Pausar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRejectingListingId(item.id);
                            setRejectReason(item.rejectionReason || '');
                          }}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 font-semibold text-red-800 hover:bg-red-100 transition-colors"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          <span>Rechazar</span>
                        </button>
                      </div>
                    </div>

                    {rejectingListingId === item.id && (
                      <div className="rounded-xl border border-red-200 bg-red-50/70 p-3 flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={rejectReason}
                          onChange={(e) => setRejectReason(e.target.value)}
                          placeholder="Motivo del rechazo..."
                          className="flex-1 min-h-[38px] rounded-xl border border-red-200 bg-white px-3 text-xs focus:outline-none"
                        />
                        <FestivaButton
                          type="button"
                          variant="danger"
                          size="sm"
                          onClick={() => handleModerateListing(item, 'rejected', rejectReason)}
                        >
                          Confirmar rechazo
                        </FestivaButton>
                        <FestivaButton
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setRejectingListingId(null)}
                        >
                          Cancelar
                        </FestivaButton>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </FestivaCard>
      )}

      {/* Tab 4: Users */}
      {adminTab === 'users' && (
        <FestivaCard className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-lg font-extrabold text-[#0B0B0D]">Usuarios registrados ({filteredUsers.length})</h2>
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-3.5 top-3.5 h-4 w-4 text-[#777982]" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar por nombre o correo..."
                className="w-full min-h-[40px] rounded-xl border border-[#D9DADF] bg-white pl-10 pr-3 text-xs focus:outline-none"
              />
            </div>
          </div>
          <div className="divide-y divide-[#D9DADF] text-xs">
            {filteredUsers.map((u) => (
              <div key={u.uid} className="py-3 flex items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-[#0B0B0D]">{u.displayName}</p>
                  <p className="text-[#777982]">{u.email} · Ciudad: {u.city || 'Acámbaro'}</p>
                </div>
                <span className="rounded-lg bg-[#E8E9EE] px-2.5 py-1 font-semibold text-[#0B0B0D]">{u.accountType}</span>
              </div>
            ))}
          </div>
        </FestivaCard>
      )}

      {/* Tab 5: Events */}
      {adminTab === 'events' && (
        <FestivaCard className="space-y-4">
          <h2 className="font-display text-lg font-extrabold text-[#0B0B0D]">Eventos y fiestas registradas ({eventsList.length})</h2>
          {eventsList.length === 0 ? (
            <p className="text-xs text-[#777982]">No hay eventos registrados en la plataforma.</p>
          ) : (
            <div className="divide-y divide-[#D9DADF] text-xs">
              {eventsList.map((ev) => (
                <div key={ev.id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-bold text-[#0B0B0D]">{ev.name}</p>
                    <p className="text-[#777982]">
                      Categoría: {ev.category} · Fecha: {ev.date} · Invitados: {ev.estimatedGuests} · Presupuesto: {formatMXN(ev.budget)}
                    </p>
                  </div>
                  <span className="font-semibold text-[#E50078]">{ev.status}</span>
                </div>
              ))}
            </div>
          )}
        </FestivaCard>
      )}

      {/* Tab 6: Transactions (Quotes & Contracts) */}
      {adminTab === 'transactions' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <FestivaCard className="space-y-4">
            <h2 className="font-display text-lg font-extrabold text-[#0B0B0D]">Cotizaciones ({quotesList.length})</h2>
            <div className="divide-y divide-[#D9DADF] text-xs max-h-96 overflow-y-auto">
              {quotesList.map((q) => (
                <div key={q.id} className="py-2.5">
                  <p className="font-bold text-[#0B0B0D]">{q.eventName} ({q.serviceCategory || 'Servicio'})</p>
                  <p className="text-[#777982]">Cliente: {q.clientName} · Proveedor: {q.providerName} · Estado: {q.status}</p>
                </div>
              ))}
            </div>
          </FestivaCard>

          <FestivaCard className="space-y-4">
            <h2 className="font-display text-lg font-extrabold text-[#0B0B0D]">Contratos digitales ({contractsList.length})</h2>
            <div className="divide-y divide-[#D9DADF] text-xs max-h-96 overflow-y-auto">
              {contractsList.map((c) => (
                <div key={c.id} className="py-2.5">
                  <p className="font-bold text-[#0B0B0D]">Folio: {c.folio} — {c.eventName}</p>
                  <p className="text-[#777982]">
                    {c.clientName} y {c.providerBusinessName} · Total: {formatMXN(c.totalAmount)} · {c.status}
                  </p>
                </div>
              ))}
            </div>
          </FestivaCard>
        </div>
      )}

      {/* Tab 7: Categories */}
      {adminTab === 'categories' && (
        <FestivaCard className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-lg font-extrabold text-[#0B0B0D]">Categorías del Marketplace</h2>
            <FestivaButton variant="dark" size="sm" onClick={handleSeedDefaultCategories}>
              Sincronizar 17 categorías oficiales
            </FestivaButton>
          </div>

          <form onSubmit={handleCreateCategory} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              required
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder="Nombre categoría"
              className={festivaInputClass}
            />
            <input
              type="text"
              required
              value={newCatSlug}
              onChange={(e) => setNewCatSlug(e.target.value)}
              placeholder="slug (ej. mariachis)"
              className={festivaInputClass}
            />
            <FestivaButton type="submit" variant="primary">
              Agregar categoría
            </FestivaButton>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
            {(categories.length > 0 ? categories : DEFAULT_MARKETPLACE_CATEGORIES).map((c) => (
              <div key={c.slug} className="flex items-center justify-between rounded-xl border border-[#D9DADF] bg-[#F2F3F6]/80 p-3">
                <span className="font-medium text-[#0B0B0D]">
                  {c.order}. {c.name}
                </span>
                {categories.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleToggleCategory(c)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                      c.active ? 'bg-emerald-100 text-emerald-800' : 'bg-[#D9DADF] text-[#777982]'
                    }`}
                  >
                    {c.active ? 'Activa' : 'Oculta'}
                  </button>
                )}
              </div>
            ))}
          </div>
        </FestivaCard>
      )}

      {/* Tab 8: Reports */}
      {adminTab === 'reports' && (
        <FestivaCard className="space-y-4">
          <h2 className="font-display text-lg font-extrabold text-[#0B0B0D]">Bandeja de reportes de moderación</h2>
          {reports.length === 0 ? (
            <p className="text-xs text-[#777982]">No hay reportes registrados.</p>
          ) : (
            <div className="divide-y divide-[#D9DADF]">
              {reports.map((r) => (
                <div key={r.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-bold text-[#0B0B0D]">
                      Tipo: {r.targetType} (ID: {r.targetId}) · Estado: {r.status}
                    </p>
                    <p className="text-[#777982]">{r.reason}</p>
                  </div>
                  {r.status === 'open' && (
                    <div className="flex gap-2">
                      <FestivaButton variant="dark" size="sm" onClick={() => handleResolveReport(r, 'resolved')}>
                        Resolver
                      </FestivaButton>
                      <FestivaButton variant="ghost" size="sm" onClick={() => handleResolveReport(r, 'dismissed')}>
                        Descartar
                      </FestivaButton>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </FestivaCard>
      )}

      {/* Tab 9: Logs */}
      {adminTab === 'logs' && (
        <FestivaCard className="space-y-4">
          <h2 className="font-display text-lg font-extrabold text-[#0B0B0D]">Bitácora de auditoría de acciones administrativas</h2>
          {logs.length === 0 ? (
            <p className="text-xs text-[#777982]">Aún no hay operaciones registradas en `adminLogs`.</p>
          ) : (
            <div className="divide-y divide-[#D9DADF] text-xs">
              {logs.map((l) => (
                <div key={l.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-bold text-[#0B0B0D]">{l.action}</p>
                    <p className="text-[#777982]">{l.details} · <code className="text-[#0B0B0D]">{l.targetPath}</code></p>
                  </div>
                  <span className="text-[#777982] font-semibold">{l.adminEmail}</span>
                </div>
              ))}
            </div>
          )}
        </FestivaCard>
      )}
    </div>
  );
};
