import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytes,
} from 'firebase/storage';
import { db, handleFirestoreError, OperationType, storage } from './firebase';
import { prepareListingImageForStorage } from './imageUtils';
import {
  formatMXN,
  getCategoryName,
  type ListingAvailability,
  type ListingBillingUnit,
  type ListingPricingType,
  type ListingStatus,
  type MarketplaceCategory,
  type ProviderApprovalStatus,
  type ProviderListing,
  type ProviderProfile,
} from '../types/festiva';

export const LISTINGS_COLLECTION = 'providerListings';

export const PRICING_TYPE_LABELS: Record<ListingPricingType, string> = {
  fixed: 'Precio fijo',
  from: 'Precio desde',
  custom_quote: 'Cotización personalizada',
};

export const BILLING_UNIT_LABELS: Record<ListingBillingUnit, string> = {
  evento: 'por evento',
  persona: 'por persona',
  hora: 'por hora',
  pieza: 'por pieza',
  paquete: 'por paquete',
  dia: 'por día',
};

export const AVAILABILITY_LABELS: Record<ListingAvailability, string> = {
  available: 'Disponible',
  limited: 'Disponibilidad limitada',
  by_appointment: 'Bajo cita',
  unavailable: 'No disponible',
};

export const LISTING_STATUS_LABELS: Record<ListingStatus, string> = {
  draft: 'Borrador',
  pending: 'Pendiente de revisión',
  published: 'Publicado',
  paused: 'Pausado',
  rejected: 'Rechazado',
};

export type MarketplaceSortOption = 'relevance' | 'price_asc' | 'price_desc' | 'recent';

export interface MarketplaceSearchFilters {
  query: string;
  category: string;
  municipality: string;
  minPrice: string;
  maxPrice: string;
  eventType: string;
  availability: string;
  pricingType: string;
  sortBy: MarketplaceSortOption;
}

export interface ListingFormInput {
  title: string;
  category: string;
  subcategory: string;
  description: string;
  keywords: string[];
  images: string[];
  storagePaths?: string[];
  pricingType: ListingPricingType;
  price: number;
  billingUnit: ListingBillingUnit;
  location: string;
  state: string;
  serviceAreas: string[];
  eventTypes: string[];
  availability: ListingAvailability;
  availabilityNotes?: string;
  contractConditions?: string;
  status: ListingStatus;
}

export interface UploadedListingMedia {
  imageUrl: string;
  storagePath: string;
  contentType: 'image/jpeg' | 'image/png' | 'image/webp';
  source: 'storage';
}

const SYNONYM_GROUPS: string[][] = [
  ['salon', 'salones', 'jardin', 'jardines', 'hacienda', 'quinta', 'terraza', 'recinto', 'espacio', 'lugar', 'finca', 'rancho'],
  ['dj', 'musica', 'sonido', 'audio', 'cabina', 'discoteca', 'banda', 'grupo musical', 'mariachi', 'norteno', 'versatil', 'trio', 'orquesta', 'cantante'],
  ['banquete', 'banquetes', 'catering', 'comida', 'platillo', 'platillos', 'menu', 'taquiza', 'buffet', 'cena', 'alimentos', 'parrillada'],
  ['decoracion', 'adornos', 'ambientacion', 'centros de mesa', 'arco', 'globos', 'flores', 'arreglos', 'florista', 'floral', 'bouquet', 'ramo'],
  ['pastel', 'pasteles', 'reposteria', 'postres', 'mesa de dulces', 'candy bar', 'cupcakes', 'panaderia', 'bocadillos'],
  ['foto', 'fotos', 'fotografia', 'video', 'fotografo', 'videografo', 'camara', 'sesion', 'cabina de fotos', 'photobooth', '360'],
  ['mesa', 'mesas', 'silla', 'sillas', 'mobiliario', 'manteleria', 'loza', 'cristaleria', 'carpa', 'toldo', 'tarima', 'lounge'],
  ['boda', 'bodas', 'casamiento', 'matrimonio', 'nupcial', 'novia', 'novio'],
  ['xv', 'xv anos', 'quince', 'quinceanera', '15 anos'],
  ['cumple', 'cumpleanos', 'fiesta infantil', 'infantil', 'pinata', 'brincolin', 'inflable', 'juegos', 'payaso', 'animacion', 'show'],
  ['barra', 'barras', 'bartender', 'cocteleria', 'cocteles', 'bebidas', 'bar', 'mixologia'],
  ['mesero', 'meseros', 'capitan', 'personal', 'staff'],
  ['iluminacion', 'luces', 'luz', 'reflectores', 'guirnaldas', 'neon', 'pirotecnia'],
  ['invitacion', 'invitaciones', 'pases', 'tarjetas', 'qr'],
  ['transporte', 'limusina', 'auto clasico', 'camioneta', 'traslado'],
  ['seguridad', 'valet', 'vigilancia', 'control de acceso'],
];

const SYNONYM_LOOKUP = new Map<string, string[]>();
for (const group of SYNONYM_GROUPS) {
  for (const term of group) {
    const existing = SYNONYM_LOOKUP.get(term) || [];
    SYNONYM_LOOKUP.set(term, Array.from(new Set([...existing, ...group])));
  }
}

export function normalizeSearchText(value: string): string {
  return (value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function expandSearchToken(token: string): string[] {
  const clean = normalizeSearchText(token);
  if (!clean) return [];
  const terms = new Set<string>([clean]);
  const direct = SYNONYM_LOOKUP.get(clean);
  if (direct) {
    for (const s of direct) terms.add(s);
  }
  for (const [key, group] of SYNONYM_LOOKUP.entries()) {
    if (clean.length >= 3 && (key.includes(clean) || clean.includes(key))) {
      for (const s of group) terms.add(s);
    }
  }
  return Array.from(terms);
}

export function formatListingPrice(listing: Pick<ProviderListing, 'pricingType' | 'price' | 'billingUnit'>): string {
  if (listing.pricingType === 'custom_quote') {
    return listing.price > 0
      ? `Cotización (ref. ${formatMXN(listing.price)})`
      : 'Cotización personalizada';
  }
  const unit = BILLING_UNIT_LABELS[listing.billingUnit] || '';
  if (listing.pricingType === 'from') {
    return `Desde ${formatMXN(listing.price)} ${unit}`.trim();
  }
  return `${formatMXN(listing.price)} ${unit}`.trim();
}

export function getTimestampMs(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'number') return val;
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (typeof val === 'object') {
    const maybe = val as { toMillis?: () => number; seconds?: number };
    if (typeof maybe.toMillis === 'function') return maybe.toMillis();
    if (typeof maybe.seconds === 'number') return maybe.seconds * 1000;
  }
  return 0;
}

/**
 * Sube una fotografía del anuncio a Firebase Storage en la ruta:
 * providerListings/{providerId}/{listingId}/{timestamp}_{fileName}.{ext}
 * Solo admite JPEG, PNG o WebP de hasta 5 MB.
 */
export async function uploadListingImage({
  file,
  providerId,
  listingId,
}: {
  file: File;
  providerId: string;
  listingId: string;
}): Promise<UploadedListingMedia> {
  const { blob, contentType, ext } = await prepareListingImageForStorage(file);

  const rawBase = (file.name || 'imagen').replace(/\.[^.]+$/, '');
  const safeBase =
    rawBase
      .replace(/[^a-zA-Z0-9._-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 60) || 'imagen';
  const storagePath = `providerListings/${providerId}/${listingId}/${Date.now()}_${safeBase}.${ext}`;

  try {
    const storageRef = ref(storage, storagePath);

    const uploadPromise = uploadBytes(storageRef, blob, {
      contentType,
      customMetadata: {
        providerId,
        listingId,
      },
    }).then((snap) => getDownloadURL(snap.ref));

    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('storage/timeout')), 15000)
    );

    const downloadUrl = await Promise.race([uploadPromise, timeoutPromise]);
    return {
      imageUrl: downloadUrl,
      storagePath,
      contentType,
      source: 'storage',
    };
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    const errMsg = err instanceof Error ? err.message : String(err);

    if (code === 'storage/unauthorized' || errMsg.includes('unauthorized') || errMsg.includes('403')) {
      throw new Error(
        'Permiso denegado en Firebase Storage: verifica que tu cuenta esté activa, no suspendida y que la publicación pertenezca a tu negocio.'
      );
    }
    if (code === 'storage/invalid-argument' || code === 'storage/canceled') {
      throw new Error('La carga de la imagen fue cancelada o rechazada por formato/tamaño inválido.');
    }
    throw new Error(
      `No fue posible subir la fotografía a Firebase Storage (${code || errMsg || 'storage/unavailable'}). Verifica que Firebase Storage y sus reglas estén habilitados en el proyecto.`
    );
  }
}

export async function deleteListingStorageFile(storagePath?: string): Promise<void> {
  if (!storagePath) return;
  try {
    await deleteObject(ref(storage, storagePath));
  } catch {
    // Ignore already-deleted or unreachable storage objects
  }
}

export function buildListingPayload(
  listingId: string,
  provider: ProviderProfile,
  ownerUid: string,
  input: ListingFormInput,
  isAdminUser = false
) {
  const providerApproved = provider.approvalStatus === 'approved';
  const cleanTitle = input.title.trim().slice(0, 140);
  const cleanDesc = input.description.trim().slice(0, 2000);
  const cleanCategory = input.category.trim().slice(0, 60);
  const cleanSubcategory = input.subcategory.trim().slice(0, 80);
  const cleanLocation = (input.location.trim() || provider.city || 'Acámbaro').slice(0, 80);
  const cleanState = (input.state.trim() || provider.state || 'Guanajuato').slice(0, 80);

  const cleanKeywords = input.keywords
    .map((k) => k.trim().slice(0, 60))
    .filter(Boolean)
    .slice(0, 15);

  const cleanServiceAreas = Array.from(
    new Set(
      [cleanLocation, ...input.serviceAreas.map((a) => a.trim().slice(0, 80))]
        .filter((a) => a.length >= 2)
    )
  ).slice(0, 20);

  const cleanEventTypes = Array.from(
    new Set(input.eventTypes.map((e) => e.trim().slice(0, 60)).filter((e) => e.length >= 2))
  ).slice(0, 15);

  const cleanImages = input.images
    .map((img) => img.trim().slice(0, 200000))
    .filter((img) => img.length >= 10)
    .slice(0, 6);

  const cleanStoragePaths = (input.storagePaths || [])
    .map((p) => p.trim().slice(0, 300))
    .filter(Boolean)
    .slice(0, 6);

  let resolvedStatus: ListingStatus = input.status;
  if (!isAdminUser) {
    if (resolvedStatus === 'rejected') {
      resolvedStatus = 'pending';
    }
    if (!providerApproved && resolvedStatus === 'published') {
      resolvedStatus = 'pending';
    }
  }

  const numericPrice =
    input.pricingType === 'custom_quote'
      ? Math.max(0, Math.min(10000000, Number(input.price) || 0))
      : Math.max(0, Math.min(10000000, Number(input.price) || 0));

  return {
    listingId,
    providerId: provider.id,
    ownerId: ownerUid,
    providerName: provider.businessName.trim().slice(0, 120),
    providerApproved,
    providerVerified: providerApproved,
    title: cleanTitle,
    description: cleanDesc,
    category: cleanCategory,
    subcategory: cleanSubcategory,
    keywords: cleanKeywords,
    images: cleanImages,
    storagePaths: cleanStoragePaths,
    pricingType: input.pricingType,
    price: Math.round(numericPrice * 100) / 100,
    billingUnit: input.billingUnit,
    currency: 'MXN' as const,
    location: cleanLocation,
    state: cleanState,
    serviceAreas: cleanServiceAreas.length > 0 ? cleanServiceAreas : [cleanLocation],
    eventTypes: cleanEventTypes.length > 0 ? cleanEventTypes : ['Eventos sociales'],
    availability: input.availability,
    availabilityNotes: (input.availabilityNotes || '').trim().slice(0, 400),
    contractConditions: (input.contractConditions || '').trim().slice(0, 1500),
    status: resolvedStatus,
  };
}

export async function createProviderListing(
  provider: ProviderProfile,
  ownerUid: string,
  input: ListingFormInput,
  listingIdOverride?: string,
  isAdminUser = false
): Promise<string> {
  if (provider.approvalStatus === 'suspended' || provider.approvalStatus === 'rejected') {
    throw new Error('Tu perfil de proveedor está suspendido o rechazado y no puede crear publicaciones.');
  }
  const listingId = listingIdOverride || `lst_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const payload = buildListingPayload(listingId, provider, ownerUid, input, isAdminUser);

  try {
    await setDoc(doc(db, LISTINGS_COLLECTION, listingId), {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return listingId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${LISTINGS_COLLECTION}/${listingId}`);
  }
}

export async function updateProviderListing(
  existingListing: ProviderListing,
  provider: ProviderProfile,
  ownerUid: string,
  input: ListingFormInput,
  isAdminUser = false
): Promise<void> {
  if (provider.approvalStatus === 'suspended' || provider.approvalStatus === 'rejected') {
    throw new Error('Tu perfil de proveedor está suspendido o rechazado y no puede modificar publicaciones.');
  }
  const payload = buildListingPayload(existingListing.listingId, provider, ownerUid, input, isAdminUser);

  try {
    await updateDoc(doc(db, LISTINGS_COLLECTION, existingListing.id), {
      providerName: payload.providerName,
      providerApproved: payload.providerApproved,
      providerVerified: payload.providerVerified,
      title: payload.title,
      description: payload.description,
      category: payload.category,
      subcategory: payload.subcategory,
      keywords: payload.keywords,
      images: payload.images,
      storagePaths: payload.storagePaths,
      pricingType: payload.pricingType,
      price: payload.price,
      billingUnit: payload.billingUnit,
      location: payload.location,
      state: payload.state,
      serviceAreas: payload.serviceAreas,
      eventTypes: payload.eventTypes,
      availability: payload.availability,
      availabilityNotes: payload.availabilityNotes,
      contractConditions: payload.contractConditions,
      status: payload.status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${LISTINGS_COLLECTION}/${existingListing.id}`);
  }
}

export async function changeProviderListingStatus(
  listing: ProviderListing,
  provider: ProviderProfile,
  nextStatus: ListingStatus
): Promise<void> {
  if (provider.approvalStatus === 'suspended' || provider.approvalStatus === 'rejected') {
    throw new Error('Los proveedores suspendidos o rechazados no pueden publicar ni reactivar anuncios.');
  }
  if (nextStatus === 'published' && provider.approvalStatus !== 'approved') {
    throw new Error('Tu negocio debe estar aprobado por FESTIVA para publicar anuncios visibles.');
  }
  if (listing.status === 'rejected' && nextStatus === 'published') {
    throw new Error('Un anuncio rechazado debe enviarse a revisión nuevamente antes de publicarse.');
  }

  try {
    await updateDoc(doc(db, LISTINGS_COLLECTION, listing.id), {
      providerApproved: provider.approvalStatus === 'approved',
      providerVerified: provider.approvalStatus === 'approved',
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${LISTINGS_COLLECTION}/${listing.id}`);
  }
}

export async function deleteProviderListing(listing: ProviderListing): Promise<void> {
  try {
    await deleteDoc(doc(db, LISTINGS_COLLECTION, listing.id));
    if (listing.storagePaths && listing.storagePaths.length > 0) {
      await Promise.all(listing.storagePaths.map((p) => deleteListingStorageFile(p)));
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${LISTINGS_COLLECTION}/${listing.id}`);
  }
}

export async function adminModerateListing(
  listingId: string,
  status: ListingStatus,
  providerApproved: boolean,
  rejectionReason = ''
): Promise<void> {
  try {
    await updateDoc(doc(db, LISTINGS_COLLECTION, listingId), {
      status,
      providerApproved,
      providerVerified: providerApproved,
      rejectionReason: rejectionReason.trim().slice(0, 400),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${LISTINGS_COLLECTION}/${listingId}`);
  }
}

export async function syncProviderApprovalOnListings(
  providerId: string,
  approvalStatus: ProviderApprovalStatus
): Promise<void> {
  try {
    const snap = await getDocs(
      query(collection(db, LISTINGS_COLLECTION), where('providerId', '==', providerId))
    );
    if (snap.empty) return;
    const isApproved = approvalStatus === 'approved';
    const batch = writeBatch(db);
    snap.docs.forEach((docSnap) => {
      const data = docSnap.data() as ProviderListing;
      const nextStatus: ListingStatus =
        approvalStatus === 'suspended' && data.status === 'published' ? 'paused' : data.status;
      batch.update(docSnap.ref, {
        providerApproved: isApproved,
        providerVerified: isApproved,
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${LISTINGS_COLLECTION}/provider/${providerId}`);
  }
}

/**
 * Real-time subscription to published listings from approved providers.
 */
export function subscribePublishedListings(
  onData: (listings: ProviderListing[]) => void,
  onError: (message: string) => void
): () => void {
  const q = query(
    collection(db, LISTINGS_COLLECTION),
    where('status', '==', 'published'),
    where('providerApproved', '==', true)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ProviderListing, 'id'>),
      }));
      onData(list);
    },
    (err) => {
      onError(err?.message || 'No pudimos cargar el catálogo de productos y servicios.');
    }
  );
}

/**
 * Cursor-based Firestore page fetcher for progressive catalog pagination.
 */
export async function fetchPublishedListingsPage({
  pageSize = 24,
  cursor = null,
}: {
  pageSize?: number;
  cursor?: QueryDocumentSnapshot<DocumentData> | null;
}): Promise<{
  items: ProviderListing[];
  lastCursor: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
  indexMissing?: boolean;
}> {
  const constraints = [
    where('status', '==', 'published'),
    where('providerApproved', '==', true),
    orderBy('updatedAt', 'desc'),
    ...(cursor ? [startAfter(cursor)] : []),
    limit(pageSize),
  ];

  try {
    const snap = await getDocs(query(collection(db, LISTINGS_COLLECTION), ...constraints));
    const items = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<ProviderListing, 'id'>),
    }));
    return {
      items,
      lastCursor: snap.docs[snap.docs.length - 1] || null,
      hasMore: snap.docs.length === pageSize,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('failed-precondition') || msg.includes('requires an index')) {
      const fallbackSnap = await getDocs(
        query(
          collection(db, LISTINGS_COLLECTION),
          where('status', '==', 'published'),
          where('providerApproved', '==', true),
          limit(pageSize)
        )
      );
      return {
        items: fallbackSnap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ProviderListing, 'id'>),
        })),
        lastCursor: fallbackSnap.docs[fallbackSnap.docs.length - 1] || null,
        hasMore: fallbackSnap.docs.length === pageSize,
        indexMissing: true,
      };
    }
    throw err;
  }
}

export function subscribeMyListings(
  ownerUid: string,
  onData: (listings: ProviderListing[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const q = query(collection(db, LISTINGS_COLLECTION), where('ownerId', '==', ownerUid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<ProviderListing, 'id'>) }))
        .sort((a, b) => getTimestampMs(b.updatedAt) - getTimestampMs(a.updatedAt));
      onData(list);
    },
    (err) => {
      if (onError) onError(err);
      else handleFirestoreError(err, OperationType.LIST, LISTINGS_COLLECTION);
    }
  );
}

export function subscribeAllListingsAdmin(
  onData: (listings: ProviderListing[]) => void,
  onError?: () => void
): () => void {
  return onSnapshot(
    collection(db, LISTINGS_COLLECTION),
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<ProviderListing, 'id'>) }))
        .sort((a, b) => getTimestampMs(b.updatedAt) - getTimestampMs(a.updatedAt));
      onData(list);
    },
    () => onError?.()
  );
}

export function scoreListingSearchMatch(
  listing: ProviderListing,
  rawQuery: string,
  categories: MarketplaceCategory[]
): number {
  const normalizedQuery = normalizeSearchText(rawQuery);
  if (!normalizedQuery) return 1;

  const titleNorm = normalizeSearchText(listing.title);
  const subNorm = normalizeSearchText(listing.subcategory);
  const catNorm = normalizeSearchText(getCategoryName(listing.category, categories) + ' ' + listing.category);
  const descNorm = normalizeSearchText(listing.description);
  const keywordsNorm = normalizeSearchText((listing.keywords || []).join(' '));
  const locNorm = normalizeSearchText(`${listing.location} ${listing.state} ${(listing.serviceAreas || []).join(' ')}`);
  const eventNorm = normalizeSearchText((listing.eventTypes || []).join(' '));
  const provNorm = normalizeSearchText(listing.providerName);

  const tokens = normalizedQuery.split(' ').filter(Boolean);
  let totalScore = 0;

  if (titleNorm === normalizedQuery) totalScore += 120;
  else if (titleNorm.startsWith(normalizedQuery)) totalScore += 80;
  else if (titleNorm.includes(normalizedQuery)) totalScore += 55;

  for (const token of tokens) {
    const expanded = expandSearchToken(token);
    let tokenMatched = false;
    let bestTokenScore = 0;

    for (const candidate of expanded) {
      const isDirect = candidate === token;
      const weightFactor = isDirect ? 1 : 0.65;

      if (titleNorm.includes(candidate)) {
        bestTokenScore = Math.max(bestTokenScore, 45 * weightFactor);
        tokenMatched = true;
      }
      if (keywordsNorm.includes(candidate) || subNorm.includes(candidate)) {
        bestTokenScore = Math.max(bestTokenScore, 36 * weightFactor);
        tokenMatched = true;
      }
      if (catNorm.includes(candidate)) {
        bestTokenScore = Math.max(bestTokenScore, 32 * weightFactor);
        tokenMatched = true;
      }
      if (eventNorm.includes(candidate) || locNorm.includes(candidate)) {
        bestTokenScore = Math.max(bestTokenScore, 26 * weightFactor);
        tokenMatched = true;
      }
      if (provNorm.includes(candidate) || descNorm.includes(candidate)) {
        bestTokenScore = Math.max(bestTokenScore, 18 * weightFactor);
        tokenMatched = true;
      }
    }

    if (!tokenMatched) {
      return 0;
    }
    totalScore += bestTokenScore;
  }

  if (listing.providerVerified) totalScore += 4;
  return totalScore;
}

export function filterAndSortListings(
  listings: ProviderListing[],
  filters: MarketplaceSearchFilters,
  approvedProviderIds: Set<string>,
  categories: MarketplaceCategory[]
): ProviderListing[] {
  const minPriceVal = filters.minPrice.trim() !== '' ? Number(filters.minPrice) : null;
  const maxPriceVal = filters.maxPrice.trim() !== '' ? Number(filters.maxPrice) : null;
  const hasPriceFilter =
    (minPriceVal !== null && Number.isFinite(minPriceVal)) ||
    (maxPriceVal !== null && Number.isFinite(maxPriceVal));

  const scored: Array<{ item: ProviderListing; score: number }> = [];

  for (const item of listings) {
    if (item.status !== 'published' || !item.providerApproved) continue;
    if (approvedProviderIds.size > 0 && !approvedProviderIds.has(item.providerId)) continue;

    if (filters.category && filters.category !== 'all' && item.category !== filters.category) {
      continue;
    }

    if (filters.municipality && filters.municipality !== 'all') {
      const targetMuni = normalizeSearchText(filters.municipality);
      const itemLoc = normalizeSearchText(item.location);
      const areas = (item.serviceAreas || []).map(normalizeSearchText);
      const matchesArea = itemLoc === targetMuni || areas.some((a) => a === targetMuni || a.includes(targetMuni));
      if (!matchesArea) continue;
    }

    if (filters.eventType && filters.eventType !== 'all') {
      const targetEv = normalizeSearchText(filters.eventType);
      const matchesEv = (item.eventTypes || []).some((ev) => normalizeSearchText(ev) === targetEv);
      if (!matchesEv) continue;
    }

    if (filters.availability && filters.availability !== 'all' && item.availability !== filters.availability) {
      continue;
    }

    if (filters.pricingType && filters.pricingType !== 'all' && item.pricingType !== filters.pricingType) {
      continue;
    }

    if (hasPriceFilter) {
      if (item.pricingType === 'custom_quote' && item.price <= 0) continue;
      if (minPriceVal !== null && Number.isFinite(minPriceVal) && item.price < minPriceVal) continue;
      if (maxPriceVal !== null && Number.isFinite(maxPriceVal) && item.price > maxPriceVal) continue;
    }

    const score = scoreListingSearchMatch(item, filters.query, categories);
    if (score <= 0) continue;

    scored.push({ item, score });
  }

  scored.sort((a, b) => {
    if (filters.sortBy === 'price_asc') {
      const aCustom = a.item.pricingType === 'custom_quote' && a.item.price <= 0;
      const bCustom = b.item.pricingType === 'custom_quote' && b.item.price <= 0;
      if (aCustom !== bCustom) return aCustom ? 1 : -1;
      return a.item.price - b.item.price;
    }
    if (filters.sortBy === 'price_desc') {
      const aCustom = a.item.pricingType === 'custom_quote' && a.item.price <= 0;
      const bCustom = b.item.pricingType === 'custom_quote' && b.item.price <= 0;
      if (aCustom !== bCustom) return aCustom ? 1 : -1;
      return b.item.price - a.item.price;
    }
    if (filters.sortBy === 'recent') {
      return getTimestampMs(b.item.updatedAt || b.item.createdAt) - getTimestampMs(a.item.updatedAt || a.item.createdAt);
    }
    if (b.score !== a.score) return b.score - a.score;
    return getTimestampMs(b.item.updatedAt || b.item.createdAt) - getTimestampMs(a.item.updatedAt || a.item.createdAt);
  });

  return scored.map((s) => s.item);
}
