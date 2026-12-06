import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Store,
  Plus,
  Trash2,
  Send,
  CheckCircle2,
  Calendar,
  TrendingUp,
  FileCheck2,
  Camera,
  ImagePlus,
  ExternalLink,
  AlertCircle,
  Loader2,
  Package,
  Pencil,
  PauseCircle,
  PlayCircle,
  ArrowUp,
  MapPin,
  Clock,
  ShieldAlert,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { compressImageToDataUrl, validateListingImageFile } from '../lib/imageUtils';
import { useAuth } from '../context/AuthContext';
import { CONTRACT_STATUS_LABELS } from '../lib/contractEngine';
import { generateContractFromQuote } from '../lib/contractService';
import {
  AVAILABILITY_LABELS,
  BILLING_UNIT_LABELS,
  changeProviderListingStatus,
  createProviderListing,
  deleteListingStorageFile,
  deleteProviderListing,
  formatListingPrice,
  LISTING_STATUS_LABELS,
  PRICING_TYPE_LABELS,
  subscribeMyListings,
  updateProviderListing,
  uploadListingImage,
  type ListingFormInput,
} from '../lib/marketplaceService';
import {
  CURATED_COVERS,
  EVENT_CATEGORIES,
  formatDateEs,
  formatMXN,
  getCategoryName,
  mergeMarketplaceCategories,
  type ContractRecord,
  type ListingAvailability,
  type ListingBillingUnit,
  type ListingPricingType,
  type ListingStatus,
  type MarketplaceCategory,
  type ProviderListing,
  type ProviderPackage,
  type ProviderPhoto,
  type ProviderProfile,
  type Quote,
} from '../types/festiva';
import {
  FestivaButton,
  FestivaCard,
  FestivaSectionHeader,
  FestivaStatCard,
  FestivaStatusBadge,
  festivaInputClass,
  festivaSelectClass,
  festivaTextareaClass,
} from './FestivaUI';

interface ProviderPortalProps {
  myProvider: ProviderProfile | null;
  categories: MarketplaceCategory[];
  incomingQuotes: Quote[];
  contracts?: ContractRecord[];
  onOpenContracts?: (contractId?: string) => void;
  onViewInMarketplace?: (categorySlug: string) => void;
}

const MAX_LISTING_IMAGES = 6;

const QUOTE_BADGE_MAP: Record<
  Quote['status'],
  { label: string; tone: 'neutral' | 'magenta' | 'success' | 'warning' | 'danger' }
> = {
  requested: { label: 'Sin responder', tone: 'warning' },
  quoted: { label: 'Precio enviado', tone: 'magenta' },
  accepted: { label: 'Aceptada', tone: 'magenta' },
  hired: { label: 'Contratada', tone: 'success' },
  rejected: { label: 'Descartada', tone: 'neutral' },
  cancelled: { label: 'Cancelada', tone: 'danger' },
};

const LISTING_STATUS_TONE: Record<
  ListingStatus,
  'neutral' | 'magenta' | 'success' | 'warning' | 'danger'
> = {
  draft: 'neutral',
  pending: 'warning',
  published: 'success',
  paused: 'neutral',
  rejected: 'danger',
};

function generateDraftListingId(): string {
  return `lst_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export const ProviderPortal: React.FC<ProviderPortalProps> = ({
  myProvider,
  categories,
  incomingQuotes,
  contracts = [],
  onOpenContracts,
  onViewInMarketplace,
}) => {
  const { user, profile, isAdminServerVerified, updateUserProfile } = useAuth();
  const activeCategories = useMemo(
    () =>
      mergeMarketplaceCategories(categories)
        .filter((c) => c.active)
        .sort((a, b) => a.order - b.order),
    [categories]
  );

  // Commercial Profile Form
  const [businessName, setBusinessName] = useState(myProvider?.businessName || '');
  const [categoryId, setCategoryId] = useState<string>(() => {
    if (myProvider?.categoryId) return myProvider.categoryId;
    return (
      sessionStorage.getItem('festiva_pending_provider_category') ||
      localStorage.getItem('festiva_pending_provider_category') ||
      ''
    );
  });
  const [description, setDescription] = useState(myProvider?.description || '');
  const [city, setCity] = useState(myProvider?.city || profile?.city || 'Acámbaro');
  const [stateName, setStateName] = useState(myProvider?.state || profile?.state || 'Guanajuato');
  const [addressArea, setAddressArea] = useState(myProvider?.addressArea || '');
  const [priceFrom, setPriceFrom] = useState<string>(
    myProvider?.priceFrom !== undefined ? String(myProvider.priceFrom) : '5000'
  );
  const [coverImage, setCoverImage] = useState<string>(myProvider?.coverImage || CURATED_COVERS[1].url);
  const [servicesText, setServicesText] = useState((myProvider?.services || []).join('\n'));
  const [packages, setPackages] = useState<ProviderPackage[]>(myProvider?.packages || []);
  const [blockedDates, setBlockedDates] = useState<string[]>(myProvider?.blockedDates || []);
  const [newBlockedDate, setNewBlockedDate] = useState('');
  const [availabilityNotes, setAvailabilityNotes] = useState(myProvider?.availabilityNotes || '');
  const [contactPhone, setContactPhone] = useState(myProvider?.contactPhone || profile?.phone || '');
  const [contactEmail, setContactEmail] = useState(myProvider?.contactEmail || user?.email || '');
  const [whatsapp, setWhatsapp] = useState(myProvider?.whatsapp || '');

  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [uploadingCover, setUploadingCover] = useState(false);

  const coverInputRef = useRef<HTMLInputElement | null>(null);

  // Dynamic Catalog Listings (providerListings)
  const [myListings, setMyListings] = useState<ProviderListing[]>([]);
  const [listingsLoading, setListingsLoading] = useState(false);
  const [editingListing, setEditingListing] = useState<ProviderListing | null>(null);
  const [autoDraftListing, setAutoDraftListing] = useState<ProviderListing | null>(null);
  const [draftListingId, setDraftListingId] = useState<string>(() => generateDraftListingId());
  const [showListingForm, setShowListingForm] = useState<boolean>(false);

  const [listingTitle, setListingTitle] = useState('');
  const [listingCategory, setListingCategory] = useState('');
  const [listingSubcategory, setListingSubcategory] = useState('');
  const [listingDesc, setListingDesc] = useState('');
  const [listingKeywordsText, setListingKeywordsText] = useState('');
  const [listingImages, setListingImages] = useState<string[]>([]);
  const [listingStoragePaths, setListingStoragePaths] = useState<string[]>([]);
  const [listingPricingType, setListingPricingType] = useState<ListingPricingType>('from');
  const [listingPrice, setListingPrice] = useState<string>('');
  const [listingBillingUnit, setListingBillingUnit] = useState<ListingBillingUnit>('evento');
  const [listingLocation, setListingLocation] = useState('');
  const [listingState, setListingState] = useState('Guanajuato');
  const [listingServiceAreasText, setListingServiceAreasText] = useState('');
  const [listingEventTypes, setListingEventTypes] = useState<string[]>(['Bodas', 'XV años', 'Cumpleaños']);
  const [listingAvailability, setListingAvailability] = useState<ListingAvailability>('available');
  const [listingAvailabilityNotes, setListingAvailabilityNotes] = useState('');
  const [listingContractConditions, setListingContractConditions] = useState('');
  const [listingStatus, setListingStatus] = useState<ListingStatus>('published');

  const [listingBusy, setListingBusy] = useState(false);
  const [uploadingImages, setUploadingImages] = useState(false);
  const [listingFeedback, setListingFeedback] = useState<string | null>(null);
  const [listingError, setListingError] = useState<string | null>(null);
  const [listingFieldErrors, setListingFieldErrors] = useState<Record<string, string>>({});
  const [confirmDeleteListingId, setConfirmDeleteListingId] = useState<string | null>(null);

  const listingFormRef = useRef<HTMLFormElement | null>(null);
  const listingImageInputRef = useRef<HTMLInputElement | null>(null);

  // Legacy product photos read-only listener (for optional migration)
  const [savedPhotos, setSavedPhotos] = useState<ProviderPhoto[]>([]);

  // Package builder temp fields
  const [pkgName, setPkgName] = useState('');
  const [pkgPrice, setPkgPrice] = useState(0);
  const [pkgDesc, setPkgDesc] = useState('');
  const [pkgIncludes, setPkgIncludes] = useState('');

  // Quote reply state
  const [replyQuoteId, setReplyQuoteId] = useState<string | null>(null);
  const [proposedAmount, setProposedAmount] = useState(0);
  const [depositRequired, setDepositRequired] = useState(0);
  const [proposalDetails, setProposalDetails] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [generatingForQuoteId, setGeneratingForQuoteId] = useState<string | null>(null);

  // Sync commercial profile from Firestore
  useEffect(() => {
    if (myProvider) {
      setBusinessName(myProvider.businessName);
      setCategoryId(myProvider.categoryId);
      setDescription(myProvider.description);
      setCity(myProvider.city);
      setStateName(myProvider.state);
      setAddressArea(myProvider.addressArea || '');
      setPriceFrom(String(myProvider.priceFrom));
      setCoverImage(myProvider.coverImage || CURATED_COVERS[1].url);
      setServicesText((myProvider.services || []).join('\n'));
      setPackages(myProvider.packages || []);
      setBlockedDates(myProvider.blockedDates || []);
      setAvailabilityNotes(myProvider.availabilityNotes || '');
      setContactPhone(myProvider.contactPhone || '');
      setContactEmail(myProvider.contactEmail || '');
      setWhatsapp(myProvider.whatsapp || '');
    }
  }, [myProvider]);

  useEffect(() => {
    if (!myProvider && profile) {
      setCity((prev) => prev || profile.city || 'Acámbaro');
      setStateName((prev) => prev || profile.state || 'Guanajuato');
      setContactPhone((prev) => prev || profile.phone || '');
    }
    if (!myProvider && user?.email) {
      setContactEmail((prev) => prev || user.email || '');
    }
  }, [myProvider, profile, user]);

  // Keep listing form defaults aligned with provider profile when not editing
  useEffect(() => {
    if (editingListing) return;
    if (myProvider) {
      setListingCategory((prev) => prev || myProvider.categoryId);
      setListingLocation((prev) => prev || myProvider.city || 'Acámbaro');
      setListingState((prev) => prev || myProvider.state || 'Guanajuato');
      setListingServiceAreasText((prev) => prev || myProvider.city || 'Acámbaro');
      setListingStatus(myProvider.approvalStatus === 'approved' ? 'published' : 'pending');
    }
  }, [myProvider, editingListing]);

  // Subscribe to provider's dynamic listings in Firestore
  useEffect(() => {
    if (!user) {
      setMyListings([]);
      return;
    }
    setListingsLoading(true);
    const unsub = subscribeMyListings(
      user.uid,
      (list) => {
        setMyListings(list);
        setListingsLoading(false);
      },
      () => {
        setListingsLoading(false);
      }
    );
    return () => unsub();
  }, [user]);

  // Listen to legacy product photos (so old data is never lost and can be imported)
  useEffect(() => {
    if (!myProvider || !user) {
      setSavedPhotos([]);
      return;
    }
    const q = query(
      collection(db, 'providers', myProvider.id, 'photos'),
      where('ownerId', '==', user.uid)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setSavedPhotos(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<ProviderPhoto, 'id'>),
          }))
        );
      },
      () => setSavedPhotos([])
    );
    return () => unsub();
  }, [myProvider, user]);

  const stats = useMemo(() => {
    const requested = incomingQuotes.filter((q) => q.status === 'requested').length;
    const quoted = incomingQuotes.filter((q) => q.status === 'quoted' || q.status === 'accepted').length;
    const hiredList = incomingQuotes.filter((q) => q.status === 'hired');
    const volume = hiredList.reduce((s, q) => s + (q.proposedAmount || 0), 0);
    return { total: incomingQuotes.length, requested, quoted, hiredCount: hiredList.length, volume };
  }, [incomingQuotes]);

  const listingStats = useMemo(() => {
    return {
      total: myListings.length,
      published: myListings.filter((l) => l.status === 'published' && l.providerApproved).length,
      pending: myListings.filter((l) => l.status === 'pending' || (l.status === 'published' && !l.providerApproved)).length,
      paused: myListings.filter((l) => l.status === 'paused').length,
      draft: myListings.filter((l) => l.status === 'draft').length,
    };
  }, [myListings]);

  const providerCanPublishDirectly = myProvider?.approvalStatus === 'approved';
  const providerIsBlocked =
    myProvider?.approvalStatus === 'suspended' || myProvider?.approvalStatus === 'rejected';

  function resetListingForm(openForm = false, cleanupAutoDraft = true) {
    if (cleanupAutoDraft && autoDraftListing && !openForm) {
      void deleteProviderListing(autoDraftListing).catch(() => {});
    }
    setEditingListing(null);
    setAutoDraftListing(null);
    setDraftListingId(generateDraftListingId());
    setListingTitle('');
    setListingCategory(myProvider?.categoryId || categoryId || '');
    setListingSubcategory('');
    setListingDesc('');
    setListingKeywordsText('');
    setListingImages([]);
    setListingStoragePaths([]);
    setListingPricingType('from');
    setListingPrice('');
    setListingBillingUnit('evento');
    setListingLocation(myProvider?.city || city || 'Acámbaro');
    setListingState(myProvider?.state || stateName || 'Guanajuato');
    setListingServiceAreasText(myProvider?.city || city || 'Acámbaro');
    setListingEventTypes(['Bodas', 'XV años', 'Cumpleaños']);
    setListingAvailability('available');
    setListingAvailabilityNotes('');
    setListingContractConditions('');
    setListingStatus(myProvider?.approvalStatus === 'approved' ? 'published' : 'pending');
    setListingFieldErrors({});
    setListingError(null);
    setShowListingForm(openForm);
  }

  function startEditListing(item: ProviderListing) {
    setEditingListing(item);
    setAutoDraftListing(null);
    setDraftListingId(item.listingId);
    setListingTitle(item.title);
    setListingCategory(item.category);
    setListingSubcategory(item.subcategory || '');
    setListingDesc(item.description);
    setListingKeywordsText((item.keywords || []).join(', '));
    setListingImages(item.images || []);
    setListingStoragePaths(item.storagePaths || []);
    setListingPricingType(item.pricingType);
    setListingPrice(String(item.price ?? 0));
    setListingBillingUnit(item.billingUnit);
    setListingLocation(item.location);
    setListingState(item.state || 'Guanajuato');
    setListingServiceAreasText((item.serviceAreas || [item.location]).join(', '));
    setListingEventTypes(item.eventTypes?.length ? item.eventTypes : ['Eventos sociales']);
    setListingAvailability(item.availability);
    setListingAvailabilityNotes(item.availabilityNotes || '');
    setListingContractConditions(item.contractConditions || '');
    setListingStatus(item.status === 'rejected' ? 'pending' : item.status);
    setListingFieldErrors({});
    setListingError(null);
    setListingFeedback(null);
    setShowListingForm(true);
    setTimeout(() => {
      listingFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  }

  async function ensureDraftListingExistsForUpload(): Promise<ProviderListing> {
    if (editingListing) return editingListing;
    if (autoDraftListing) return autoDraftListing;
    if (!myProvider || !user) {
      throw new Error('Primero guarda la información de tu negocio para subir fotografías.');
    }

    const cleanLoc = listingLocation.trim() || myProvider.city || 'Acámbaro';
    const cleanState = listingState.trim() || myProvider.state || 'Guanajuato';
    const draftInput: ListingFormInput = {
      title: listingTitle.trim().length >= 2 ? listingTitle.trim() : 'Borrador en preparación',
      category: listingCategory || myProvider.categoryId,
      subcategory: listingSubcategory.trim(),
      description:
        listingDesc.trim().length >= 10
          ? listingDesc.trim()
          : 'Publicación en preparación desde el portal de proveedores.',
      keywords: [],
      images: [],
      storagePaths: [],
      pricingType: listingPricingType,
      price: Math.max(0, Number(listingPrice) || 0),
      billingUnit: listingBillingUnit,
      location: cleanLoc,
      state: cleanState,
      serviceAreas: [cleanLoc],
      eventTypes: listingEventTypes.length > 0 ? listingEventTypes : ['Eventos sociales'],
      availability: listingAvailability,
      availabilityNotes: listingAvailabilityNotes.trim(),
      contractConditions: listingContractConditions.trim(),
      status: 'draft',
    };

    const createdId = await createProviderListing(
      myProvider,
      user.uid,
      draftInput,
      draftListingId,
      isAdminServerVerified
    );

    const createdRecord: ProviderListing = {
      id: createdId,
      listingId: createdId,
      providerId: myProvider.id,
      ownerId: user.uid,
      providerName: myProvider.businessName,
      providerApproved: myProvider.approvalStatus === 'approved',
      providerVerified: myProvider.approvalStatus === 'approved',
      ...draftInput,
      currency: 'MXN',
    };
    setAutoDraftListing(createdRecord);
    return createdRecord;
  }

  async function handleListingImagesSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    if (!user || !user.emailVerified) {
      setListingError('Primero confirma tu correo electrónico para subir fotografías.');
      return;
    }
    if (!myProvider) {
      setListingError('Primero guarda la información de tu negocio abajo para habilitar la carga de fotos.');
      return;
    }
    if (providerIsBlocked) {
      setListingError('Tu perfil comercial está suspendido o rechazado y no puede subir fotografías.');
      return;
    }

    const remaining = MAX_LISTING_IMAGES - listingImages.length;
    if (remaining <= 0) {
      setListingError(`Cada publicación admite hasta ${MAX_LISTING_IMAGES} fotografías.`);
      return;
    }

    const selectedFiles = files.slice(0, remaining);
    try {
      for (const f of selectedFiles) {
        validateListingImageFile(f);
      }
    } catch (err) {
      setListingError(err instanceof Error ? err.message : 'Archivo de imagen inválido.');
      return;
    }

    setListingError(null);
    setUploadingImages(true);

    try {
      const targetListing = await ensureDraftListingExistsForUpload();
      const uploadedUrls: string[] = [];
      const uploadedPaths: string[] = [];

      for (const file of selectedFiles) {
        const res = await uploadListingImage({
          file,
          providerId: myProvider.id,
          listingId: targetListing.listingId,
        });
        uploadedUrls.push(res.imageUrl);
        uploadedPaths.push(res.storagePath);
      }

      const nextImages = [...listingImages, ...uploadedUrls].slice(0, MAX_LISTING_IMAGES);
      const nextPaths = [...listingStoragePaths, ...uploadedPaths].slice(0, MAX_LISTING_IMAGES);
      setListingImages(nextImages);
      setListingStoragePaths(nextPaths);

      if (autoDraftListing || (!editingListing && targetListing)) {
        setAutoDraftListing({
          ...targetListing,
          images: nextImages,
          storagePaths: nextPaths,
        });
      }
    } catch (err) {
      setListingError(err instanceof Error ? err.message : 'No pudimos cargar las fotografías en Firebase Storage.');
    } finally {
      setUploadingImages(false);
    }
  }

  async function handleRemoveListingImage(idx: number) {
    const removedUrl = listingImages[idx];
    const nextImages = listingImages.filter((_, i) => i !== idx);
    const pathCandidate = listingStoragePaths[idx];
    const nextPaths = listingStoragePaths.filter((_, i) => i !== idx);

    setListingImages(nextImages);
    setListingStoragePaths(nextPaths);
    if (autoDraftListing) {
      setAutoDraftListing({ ...autoDraftListing, images: nextImages, storagePaths: nextPaths });
    }

    if (pathCandidate && removedUrl?.startsWith('https://')) {
      await deleteListingStorageFile(pathCandidate);
    }
  }

  function handleMakePrimaryImage(idx: number) {
    if (idx <= 0 || idx >= listingImages.length) return;
    setListingImages((prev) => {
      const copy = [...prev];
      const [picked] = copy.splice(idx, 1);
      return [picked, ...copy];
    });
    setListingStoragePaths((prev) => {
      if (idx >= prev.length) return prev;
      const copy = [...prev];
      const [picked] = copy.splice(idx, 1);
      return [picked, ...copy];
    });
  }

  function handleToggleListingEventType(eventType: string) {
    setListingEventTypes((prev) =>
      prev.includes(eventType) ? prev.filter((item) => item !== eventType) : [...prev, eventType]
    );
  }

  async function handleSaveListing(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    setListingError(null);
    setListingFeedback(null);

    if (!user.emailVerified) {
      setListingError('Primero confirma tu correo electrónico para gestionar publicaciones.');
      return;
    }
    if (!myProvider) {
      setListingError('Primero registra y guarda la información de tu negocio en la sección inferior.');
      return;
    }
    if (providerIsBlocked) {
      setListingError('Tu perfil comercial está suspendido o rechazado y no puede crear ni editar publicaciones.');
      return;
    }

    const cleanTitle = listingTitle.trim();
    const cleanDesc = listingDesc.trim();
    const cleanCat = listingCategory.trim();
    const cleanLoc = listingLocation.trim();
    const cleanState = listingState.trim();
    const parsedPrice = listingPrice.trim() === '' ? (listingPricingType === 'custom_quote' ? 0 : NaN) : Number(listingPrice);

    const nextErrs: Record<string, string> = {};
    if (cleanTitle.length < 2) {
      nextErrs.title = 'Escribe el nombre del producto o servicio (mínimo 2 caracteres).';
    }
    if (!cleanCat || !activeCategories.some((c) => c.slug === cleanCat)) {
      nextErrs.category = 'Selecciona una categoría válida del catálogo.';
    }
    if (cleanDesc.length < 10) {
      nextErrs.description = 'Agrega una descripción detallada de al menos 10 caracteres.';
    }
    if (listingPricingType !== 'custom_quote' && (!Number.isFinite(parsedPrice) || parsedPrice < 0 || parsedPrice > 10000000)) {
      nextErrs.price = 'Ingresa un precio válido en MXN (mayor o igual a 0).';
    }
    if (cleanLoc.length < 2) {
      nextErrs.location = 'Indica el municipio o ciudad principal.';
    }
    if (cleanState.length < 2) {
      nextErrs.state = 'Indica el estado.';
    }
    if (listingEventTypes.length === 0) {
      nextErrs.eventTypes = 'Selecciona al menos un tipo de evento.';
    }

    if (Object.keys(nextErrs).length > 0) {
      setListingFieldErrors(nextErrs);
      setListingError('Revisa los campos obligatorios de la publicación marcados en rojo.');
      return;
    }

    setListingFieldErrors({});
    setListingBusy(true);

    const keywords = listingKeywordsText
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean);
    const serviceAreas = listingServiceAreasText
      .split(',')
      .map((a) => a.trim())
      .filter((a) => a.length >= 2);

    const effectiveStatus: ListingStatus =
      !providerCanPublishDirectly && listingStatus === 'published' ? 'pending' : listingStatus;

    const formInput: ListingFormInput = {
      title: cleanTitle,
      category: cleanCat,
      subcategory: listingSubcategory.trim(),
      description: cleanDesc,
      keywords,
      images: listingImages,
      storagePaths: listingStoragePaths,
      pricingType: listingPricingType,
      price: Number.isFinite(parsedPrice) ? parsedPrice : 0,
      billingUnit: listingBillingUnit,
      location: cleanLoc,
      state: cleanState,
      serviceAreas: serviceAreas.length > 0 ? serviceAreas : [cleanLoc],
      eventTypes: listingEventTypes,
      availability: listingAvailability,
      availabilityNotes: listingAvailabilityNotes.trim(),
      contractConditions: listingContractConditions.trim(),
      status: effectiveStatus,
    };

    try {
      const targetExistingListing = editingListing || autoDraftListing;
      if (targetExistingListing) {
        await updateProviderListing(
          targetExistingListing,
          myProvider,
          user.uid,
          formInput,
          isAdminServerVerified
        );
        setListingFeedback(
          effectiveStatus === 'published' && myProvider.approvalStatus === 'approved'
            ? editingListing
              ? `¡Actualizado! "${cleanTitle}" ya está reflejado automáticamente en Explorar.`
              : `¡Publicado! "${cleanTitle}" ya aparece en Explorar en la categoría ${getCategoryName(cleanCat, activeCategories)}.`
            : `Cambios guardados en "${cleanTitle}" (${LISTING_STATUS_LABELS[effectiveStatus]}).`
        );
      } else {
        await createProviderListing(
          myProvider,
          user.uid,
          formInput,
          draftListingId,
          isAdminServerVerified
        );
        setListingFeedback(
          effectiveStatus === 'published' && myProvider.approvalStatus === 'approved'
            ? `¡Publicado! "${cleanTitle}" ya aparece en Explorar en la categoría ${getCategoryName(cleanCat, activeCategories)}.`
            : `Publicación guardada como "${LISTING_STATUS_LABELS[effectiveStatus]}".`
        );
      }
      resetListingForm(false, false);
    } catch (err) {
      setListingError(err instanceof Error ? err.message : 'No se pudo guardar la publicación.');
    } finally {
      setListingBusy(false);
    }
  }

  async function handleQuickStatusChange(item: ProviderListing, nextStatus: ListingStatus) {
    if (!myProvider) return;
    setListingError(null);
    setListingFeedback(null);
    try {
      await changeProviderListingStatus(item, myProvider, nextStatus);
      setListingFeedback(
        nextStatus === 'paused'
          ? `"${item.title}" fue pausado y ocultado de Explorar.`
          : nextStatus === 'published'
            ? `"${item.title}" fue reactivado y vuelve a estar visible en Explorar.`
            : `"${item.title}" cambió a ${LISTING_STATUS_LABELS[nextStatus]}.`
      );
    } catch (err) {
      setListingError(err instanceof Error ? err.message : 'No pudimos actualizar el estado.');
    }
  }

  async function handleConfirmDeleteListing(item: ProviderListing) {
    setListingError(null);
    setListingFeedback(null);
    try {
      await deleteProviderListing(item);
      if (editingListing?.id === item.id) {
        resetListingForm(false);
      }
      setConfirmDeleteListingId(null);
      setListingFeedback(`Eliminamos "${item.title}" de tu catálogo.`);
    } catch (err) {
      setListingError(err instanceof Error ? err.message : 'No pudimos eliminar la publicación.');
    }
  }

  async function handleImportLegacyPhoto(ph: ProviderPhoto) {
    if (!myProvider || !user) return;
    setListingError(null);
    setListingFeedback(null);
    setListingBusy(true);
    try {
      const cat = ph.categoryId || myProvider.categoryId;
      const canPublish = myProvider.approvalStatus === 'approved';
      await createProviderListing(
        myProvider,
        user.uid,
        {
          title: ph.title || myProvider.businessName,
          category: cat,
          subcategory: 'Catálogo destacado',
          description:
            ph.description && ph.description.trim().length >= 10
              ? ph.description.trim()
              : `${ph.title} ofrecido por ${myProvider.businessName} en ${myProvider.city}, ${myProvider.state}.`,
          keywords: [ph.title, getCategoryName(cat, activeCategories)],
          images: ph.imageUrl ? [ph.imageUrl] : [],
          storagePaths: [],
          pricingType: typeof ph.price === 'number' ? 'fixed' : 'from',
          price: typeof ph.price === 'number' ? ph.price : myProvider.priceFrom,
          billingUnit: 'evento',
          location: myProvider.city,
          state: myProvider.state,
          serviceAreas: [myProvider.city],
          eventTypes: ['Bodas', 'XV años', 'Cumpleaños', 'Eventos sociales'],
          availability: 'available',
          availabilityNotes: myProvider.availabilityNotes || '',
          contractConditions: '',
          status: canPublish ? 'published' : 'pending',
        },
        undefined,
        isAdminServerVerified
      );
      await deleteDoc(doc(db, 'providers', myProvider.id, 'photos', ph.id));
      setListingFeedback(`Convertimos "${ph.title}" en una publicación completa del catálogo.`);
    } catch (err) {
      setListingError(err instanceof Error ? err.message : 'No pudimos importar la fotografía anterior.');
    } finally {
      setListingBusy(false);
    }
  }

  function handleAddPackage() {
    if (!pkgName.trim() || pkgPrice < 0 || packages.length >= 12) return;
    setPackages((prev) => [
      ...prev,
      {
        name: pkgName.trim().slice(0, 80),
        price: Number(pkgPrice) || 0,
        description: pkgDesc.trim().slice(0, 200),
        includes: pkgIncludes.trim().slice(0, 200),
      },
    ]);
    setPkgName('');
    setPkgPrice(0);
    setPkgDesc('');
    setPkgIncludes('');
  }

  function handleAddBlockedDate() {
    if (!newBlockedDate || blockedDates.includes(newBlockedDate) || blockedDates.length >= 180) return;
    setBlockedDates((prev) => [...prev, newBlockedDate].sort());
    setNewBlockedDate('');
  }

  async function handleCoverFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFormError(null);
    setUploadingCover(true);
    try {
      const dataUrl = await compressImageToDataUrl(file, {
        maxWidth: 1200,
        maxHeight: 800,
        maxChars: 175000,
      });
      setCoverImage(dataUrl);
      setSaveMsg('Imagen de portada cargada. Recuerda guardar los cambios de tu negocio.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No pudimos procesar la imagen de portada.');
    } finally {
      setUploadingCover(false);
    }
  }

  async function handleSaveProvider(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    setFormError(null);
    setSaveMsg(null);

    if (!user.emailVerified) {
      setFormError('Primero confirma tu correo electrónico para poder registrar tu negocio.');
      return;
    }

    const cleanName = businessName.trim().slice(0, 120);
    const cleanDescription = description.trim().slice(0, 1500);
    const cleanCity = city.trim().slice(0, 80);
    const cleanState = stateName.trim().slice(0, 80);
    const cleanEmail = contactEmail.trim().slice(0, 160);
    const parsedPrice = priceFrom.trim() === '' ? NaN : Number(priceFrom);
    const validCategory = activeCategories.some((c) => c.slug === categoryId);

    const nextFieldErrors: Record<string, string> = {};
    if (cleanName.length < 2) {
      nextFieldErrors.businessName = 'Escribe el nombre comercial (mínimo 2 caracteres).';
    }
    if (!categoryId || !validCategory || categoryId.length < 2 || categoryId.length > 60) {
      nextFieldErrors.categoryId = 'Selecciona una categoría válida para tu negocio.';
    }
    if (cleanCity.length < 2) {
      nextFieldErrors.city = 'Escribe la ciudad donde ofreces tus servicios.';
    }
    if (cleanState.length < 2) {
      nextFieldErrors.stateName = 'Escribe el estado donde te encuentras.';
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0 || parsedPrice > 10000000) {
      nextFieldErrors.priceFrom = 'Ingresa un precio base válido en MXN (mayor o igual a 0).';
    }
    if (cleanDescription.length < 10) {
      nextFieldErrors.description = 'Describe tu negocio con al menos 10 caracteres.';
    }
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      nextFieldErrors.contactEmail = 'El correo de contacto no tiene un formato válido.';
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      setFormError('Revisa los campos obligatorios marcados en rojo antes de guardar.');
      return;
    }

    setFieldErrors({});
    setSaving(true);
    const cleanPriceFrom = Math.round(parsedPrice * 100) / 100;
    const servicesList = servicesText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 20);

    let targetProviderId = myProvider ? myProvider.id : `prov_${user.uid}`;
    let alreadyExists = Boolean(myProvider);

    if (!alreadyExists) {
      try {
        const existingSnap = await getDocs(
          query(collection(db, 'providers'), where('ownerId', '==', user.uid))
        );
        if (!existingSnap.empty) {
          targetProviderId = existingSnap.docs[0].id;
          alreadyExists = true;
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, 'providers');
      }
    }

    try {
      if (alreadyExists) {
        await updateDoc(doc(db, 'providers', targetProviderId), {
          businessName: cleanName,
          categoryId,
          description: cleanDescription,
          city: cleanCity,
          state: cleanState,
          addressArea: addressArea.trim().slice(0, 160),
          priceFrom: cleanPriceFrom,
          coverImage: coverImage.slice(0, 200000),
          services: servicesList,
          packages,
          blockedDates,
          availabilityNotes: availabilityNotes.trim().slice(0, 400),
          contactPhone: contactPhone.trim().slice(0, 30),
          contactEmail: cleanEmail,
          whatsapp: whatsapp.trim().slice(0, 30),
          updatedAt: serverTimestamp(),
        });
      } else {
        const initialApproval = isAdminServerVerified ? 'approved' : 'pending';
        await setDoc(doc(db, 'providers', targetProviderId), {
          ownerId: user.uid,
          businessName: cleanName,
          categoryId,
          description: cleanDescription,
          city: cleanCity,
          state: cleanState,
          addressArea: addressArea.trim().slice(0, 160),
          priceFrom: cleanPriceFrom,
          currency: 'MXN',
          coverImage: coverImage.slice(0, 200000),
          services: servicesList,
          packages,
          blockedDates,
          availabilityNotes: availabilityNotes.trim().slice(0, 400),
          contactPhone: contactPhone.trim().slice(0, 30),
          contactEmail: cleanEmail,
          whatsapp: whatsapp.trim().slice(0, 30),
          approvalStatus: initialApproval,
          isFeatured: false,
          isDemo: false,
          ratingAvg: 0,
          reviewCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      sessionStorage.removeItem('festiva_pending_provider_category');
      localStorage.removeItem('festiva_pending_provider_category');

      if (profile && profile.accountType === 'client') {
        await updateUserProfile({ accountType: 'both' });
      }

      const categoryLabel =
        activeCategories.find((c) => c.slug === categoryId)?.name || 'tu categoría';

      if (alreadyExists) {
        setSaveMsg(
          myProvider?.approvalStatus === 'approved'
            ? `¡Listo! Guardamos los cambios de tu negocio en ${categoryLabel}.`
            : 'Guardamos los cambios de tu negocio. Sigue en revisión antes de publicarse en Explorar.'
        );
      } else {
        setSaveMsg(
          isAdminServerVerified
            ? `¡Listo! Tu negocio ya quedó registrado, aprobado y listo en ${categoryLabel}. Ahora puedes publicar productos y servicios arriba.`
            : '¡Listo! Registramos tu negocio en estado "En revisión". Ya puedes crear borradores o enviar productos a revisión; se mostrarán en Explorar en cuanto el equipo FESTIVA apruebe tu negocio.'
        );
      }
    } catch (err) {
      handleFirestoreError(
        err,
        alreadyExists ? OperationType.UPDATE : OperationType.CREATE,
        `providers/${targetProviderId}`
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleSendQuoteReply(e: React.FormEvent) {
    e.preventDefault();
    if (!replyQuoteId || proposedAmount <= 0) return;
    setSendingReply(true);
    try {
      await updateDoc(doc(db, 'quotes', replyQuoteId), {
        proposedAmount: Number(proposedAmount),
        depositRequired: Math.max(0, Number(depositRequired) || 0),
        proposalDetails: proposalDetails.trim().slice(0, 1200),
        validUntil: validUntil.slice(0, 30),
        status: 'quoted',
        updatedAt: serverTimestamp(),
      });
      setReplyQuoteId(null);
      setProposedAmount(0);
      setDepositRequired(0);
      setProposalDetails('');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `quotes/${replyQuoteId}`);
    } finally {
      setSendingReply(false);
    }
  }

  return (
    <div className="space-y-8">
      <FestivaSectionHeader
        kicker="Tu espacio de proveedor"
        title={myProvider ? myProvider.businessName : 'Suma tu negocio a FESTIVA'}
        subtitle={
          myProvider
            ? myProvider.approvalStatus === 'approved'
              ? `Perfil aprobado y activo en ${
                  activeCategories.find((c) => c.slug === myProvider.categoryId)?.name || 'Explorar'
                }. Administra tu catálogo dinámico de productos y servicios.`
              : myProvider.approvalStatus === 'pending'
                ? 'Tu negocio está en revisión. Prepara tus publicaciones como borrador o pendientes; serán visibles en Explorar al aprobarse tu perfil.'
                : 'Tu perfil comercial requiere atención administrativa (suspendido o rechazado).'
            : 'Registra tu negocio, elige tu categoría y publica tus productos y servicios en el catálogo de Explorar.'
        }
        action={
          <div className="flex flex-wrap items-center gap-2">
            {myProvider && myProvider.approvalStatus === 'approved' && onViewInMarketplace && (
              <FestivaButton
                variant="secondary"
                size="md"
                onClick={() => onViewInMarketplace(myProvider.categoryId)}
              >
                <ExternalLink className="h-4 w-4 text-[#E50078]" />
                <span>Ver en Explorar</span>
              </FestivaButton>
            )}
            {onOpenContracts && (
              <FestivaButton variant="dark" size="md" onClick={() => onOpenContracts()}>
                <FileCheck2 className="h-4 w-4 text-[#E50078]" />
                <span>
                  Contratos digitales ({contracts.filter((c) => user && c.providerOwnerId === user.uid).length})
                </span>
              </FestivaButton>
            )}
          </div>
        }
      />

      {myProvider && myProvider.approvalStatus === 'pending' && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-xs text-amber-950">
          <Clock className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Perfil comercial en revisión</p>
            <p className="mt-0.5 text-amber-900">
              Por seguridad del marketplace, solo los negocios aprobados pueden publicar anuncios visibles públicamente en Explorar. Mientras tanto puedes crear borradores o enviar tus servicios a revisión.
            </p>
          </div>
        </div>
      )}

      {myProvider && providerIsBlocked && (
        <div className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3.5 text-xs text-red-950">
          <ShieldAlert className="h-4 w-4 text-red-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">
              Perfil {myProvider.approvalStatus === 'suspended' ? 'suspendido' : 'rechazado'}
            </p>
            <p className="mt-0.5 text-red-900">
              Tus publicaciones permanecen ocultas en Explorar y no es posible crear o reactivar anuncios mientras la cuenta siga en este estado.
            </p>
          </div>
        </div>
      )}

      {/* Provider Statistics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <FestivaStatCard label="Publicaciones activas" value={listingStats.published} valueTone="magenta" />
        <FestivaStatCard label="Solicitudes recibidas" value={stats.total} />
        <FestivaStatCard label="Sin responder" value={stats.requested} valueTone="warning" />
        <FestivaStatCard label="Total contratado" value={formatMXN(stats.volume)} valueTone="success" />
      </div>

      {/* Dynamic Products & Services Catalog Manager */}
      <FestivaCard padding="md" className="rounded-2xl sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D9DADF] pb-4">
          <div>
            <h2 className="font-display text-xl font-bold text-[#0B0B0D] flex items-center gap-2">
              <Package className="h-5 w-5 text-[#E50078]" />
              <span>Catálogo de productos y servicios ({listingStats.total})</span>
            </h2>
            <p className="mt-0.5 text-xs text-[#777982]">
              Publica cada producto, paquete o servicio con precio, cobertura, fotos y condiciones para que aparezca en Explorar.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {myProvider && !providerIsBlocked && (
              <FestivaButton
                variant={showListingForm ? 'secondary' : 'primary'}
                size="sm"
                onClick={() => {
                  if (showListingForm) {
                    resetListingForm(false);
                  } else {
                    resetListingForm(true);
                  }
                }}
              >
                {showListingForm ? (
                  <span>Cerrar formulario</span>
                ) : (
                  <>
                    <Plus className="h-4 w-4" />
                    <span>Nueva publicación</span>
                  </>
                )}
              </FestivaButton>
            )}
          </div>
        </div>

        {/* Summary Counters */}
        {myListings.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#777982] tabular-nums">
            <span>
              Publicados visibles: <strong className="text-[#0B0B0D]">{listingStats.published}</strong>
            </span>
            <span>·</span>
            <span>
              Pendientes: <strong className="text-[#0B0B0D]">{listingStats.pending}</strong>
            </span>
            <span>·</span>
            <span>
              Pausados: <strong className="text-[#0B0B0D]">{listingStats.paused}</strong>
            </span>
            <span>·</span>
            <span>
              Borradores: <strong className="text-[#0B0B0D]">{listingStats.draft}</strong>
            </span>
          </div>
        )}

        {listingFeedback && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
              <span>{listingFeedback}</span>
            </div>
            {myProvider?.approvalStatus === 'approved' && onViewInMarketplace && (
              <FestivaButton
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => onViewInMarketplace(myProvider.categoryId)}
              >
                <ExternalLink className="h-3.5 w-3.5 text-[#E50078]" />
                <span>Ver en Explorar</span>
              </FestivaButton>
            )}
          </div>
        )}

        {listingError && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900">
            <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
            <span>{listingError}</span>
          </div>
        )}

        {!myProvider && (
          <div className="rounded-xl border border-dashed border-[#D9DADF] bg-[#F2F3F6] p-5 text-center space-y-2">
            <p className="text-sm font-bold text-[#0B0B0D]">Primero registra la ficha de tu negocio</p>
            <p className="text-xs text-[#777982] max-w-md mx-auto">
              Completa el formulario "Información de tu negocio" aquí abajo y presiona guardar para habilitar la creación de publicaciones en tu catálogo.
            </p>
          </div>
        )}

        {/* Create / Edit Listing Form */}
        {myProvider && showListingForm && (
          <form
            ref={listingFormRef}
            onSubmit={handleSaveListing}
            noValidate
            className="rounded-2xl border border-[#D9DADF] bg-[#F2F3F6] p-4 sm:p-5 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D9DADF] pb-3">
              <div>
                <h3 className="text-base font-bold text-[#0B0B0D]">
                  {editingListing ? `Editar publicación: ${editingListing.title}` : 'Crear nueva publicación'}
                </h3>
                <p className="text-[11px] text-[#777982]">
                  Todos los campos marcados con * son obligatorios para indexarse correctamente en Explorar.
                </p>
              </div>
              <FestivaButton type="button" variant="ghost" size="sm" onClick={() => resetListingForm(false)}>
                <span>Cancelar</span>
              </FestivaButton>
            </div>

            {/* Title, Category, Subcategory */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="sm:col-span-1">
                <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">
                  Nombre del producto o servicio *
                </label>
                <input
                  type="text"
                  required
                  maxLength={140}
                  value={listingTitle}
                  onChange={(e) => {
                    setListingTitle(e.target.value);
                    if (listingFieldErrors.title) {
                      setListingFieldErrors((p) => ({ ...p, title: '' }));
                    }
                  }}
                  placeholder="Ej. Paquete Jardín 200 Personas"
                  className={`${festivaInputClass} ${listingFieldErrors.title ? 'border-red-500' : ''}`}
                />
                {listingFieldErrors.title && (
                  <p className="mt-1 text-[11px] font-medium text-red-700">{listingFieldErrors.title}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">Categoría *</label>
                <select
                  required
                  value={listingCategory}
                  onChange={(e) => {
                    setListingCategory(e.target.value);
                    if (listingFieldErrors.category) {
                      setListingFieldErrors((p) => ({ ...p, category: '' }));
                    }
                  }}
                  className={`${festivaSelectClass} ${listingFieldErrors.category ? 'border-red-500' : ''}`}
                >
                  <option value="">Selecciona una categoría</option>
                  {activeCategories.map((c) => (
                    <option key={c.slug} value={c.slug}>
                      {c.name}
                    </option>
                  ))}
                </select>
                {listingFieldErrors.category && (
                  <p className="mt-1 text-[11px] font-medium text-red-700">{listingFieldErrors.category}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">Subcategoría</label>
                <input
                  type="text"
                  maxLength={80}
                  value={listingSubcategory}
                  onChange={(e) => setListingSubcategory(e.target.value)}
                  placeholder="Ej. Jardín al aire libre / Taquiza"
                  className={festivaInputClass}
                />
              </div>
            </div>

            {/* Description & Keywords */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">
                  Descripción detallada * (mín. 10 caracteres)
                </label>
                <textarea
                  rows={3}
                  required
                  maxLength={2000}
                  value={listingDesc}
                  onChange={(e) => {
                    setListingDesc(e.target.value);
                    if (listingFieldErrors.description) {
                      setListingFieldErrors((p) => ({ ...p, description: '' }));
                    }
                  }}
                  placeholder="Describe qué incluye, dimensiones o capacidades, horarios y diferenciales..."
                  className={`${festivaTextareaClass} ${listingFieldErrors.description ? 'border-red-500' : ''}`}
                />
                {listingFieldErrors.description && (
                  <p className="mt-1 text-[11px] font-medium text-red-700">{listingFieldErrors.description}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">
                  Palabras clave (separadas por coma)
                </label>
                <textarea
                  rows={3}
                  maxLength={400}
                  value={listingKeywordsText}
                  onChange={(e) => setListingKeywordsText(e.target.value)}
                  placeholder="Ej. carpa, luces cálidas, estacionamiento, pista iluminada"
                  className={festivaTextareaClass}
                />
              </div>
            </div>

            {/* Photos via Firebase Storage */}
            <div className="rounded-xl border border-[#D9DADF] bg-white p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-[#0B0B0D]">
                    Fotografías del producto o servicio ({listingImages.length}/{MAX_LISTING_IMAGES})
                  </p>
                  <p className="text-[11px] text-[#777982]">
                    La primera foto será la portada en Explorar. Solo JPEG, PNG o WebP de hasta 5 MB en Firebase Storage.
                  </p>
                </div>
                <input
                  ref={listingImageInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  onChange={handleListingImagesSelected}
                  className="hidden"
                />
                <FestivaButton
                  type="button"
                  variant="dark"
                  size="sm"
                  disabled={uploadingImages || providerIsBlocked || listingImages.length >= MAX_LISTING_IMAGES}
                  onClick={() => listingImageInputRef.current?.click()}
                >
                  {uploadingImages ? (
                    <Loader2 key="up-spin" className="h-3.5 w-3.5 animate-spin text-[#E50078]" />
                  ) : (
                    <ImagePlus key="up-idle" className="h-3.5 w-3.5 text-[#E50078]" />
                  )}
                  <span>{uploadingImages ? 'Subiendo...' : 'Subir fotografías'}</span>
                </FestivaButton>
              </div>

              {listingImages.length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
                  {listingImages.map((imgUrl, idx) => (
                    <div
                      key={`${idx}_${imgUrl.slice(0, 24)}`}
                      className={`relative overflow-hidden rounded-xl border bg-[#F2F3F6] ${
                        idx === 0 ? 'border-2 border-[#E50078]' : 'border-[#D9DADF]'
                      }`}
                    >
                      <div className="aspect-[4/3] w-full overflow-hidden">
                        <img
                          src={imgUrl}
                          alt={`Foto ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <div className="flex items-center justify-between gap-1 p-1.5 bg-white text-[10px]">
                        {idx === 0 ? (
                          <span className="font-bold text-[#E50078]">Principal</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleMakePrimaryImage(idx)}
                            className="inline-flex items-center gap-0.5 font-semibold text-[#0B0B0D] hover:text-[#E50078]"
                          >
                            <ArrowUp className="h-3 w-3" />
                            <span>Portada</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRemoveListingImage(idx)}
                          aria-label={`Eliminar foto ${idx + 1}`}
                          className="p-0.5 text-[#777982] hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-[#D9DADF] bg-[#F2F3F6]/60 p-4 text-center text-xs text-[#777982]">
                  Aún no agregas fotos a esta publicación. Puedes subir hasta {MAX_LISTING_IMAGES} imágenes.
                </div>
              )}
            </div>

            {/* Pricing & Billing Unit */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">Modalidad de precio *</label>
                <select
                  value={listingPricingType}
                  onChange={(e) => setListingPricingType(e.target.value as ListingPricingType)}
                  className={festivaSelectClass}
                >
                  {(Object.keys(PRICING_TYPE_LABELS) as ListingPricingType[]).map((key) => (
                    <option key={key} value={key}>
                      {PRICING_TYPE_LABELS[key]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">
                  {listingPricingType === 'custom_quote'
                    ? 'Precio de referencia opcional (MXN)'
                    : listingPricingType === 'from'
                      ? 'Precio desde (MXN) *'
                      : 'Precio fijo (MXN) *'}
                </label>
                <input
                  type="number"
                  min={0}
                  max={10000000}
                  step="any"
                  value={listingPrice}
                  onChange={(e) => {
                    setListingPrice(e.target.value);
                    if (listingFieldErrors.price) {
                      setListingFieldErrors((p) => ({ ...p, price: '' }));
                    }
                  }}
                  placeholder={listingPricingType === 'custom_quote' ? '0 = Cotización' : 'Ej. 12500'}
                  className={`${festivaInputClass} tabular-nums ${listingFieldErrors.price ? 'border-red-500' : ''}`}
                />
                {listingFieldErrors.price && (
                  <p className="mt-1 text-[11px] font-medium text-red-700">{listingFieldErrors.price}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">Unidad de cobro *</label>
                <select
                  value={listingBillingUnit}
                  onChange={(e) => setListingBillingUnit(e.target.value as ListingBillingUnit)}
                  className={festivaSelectClass}
                >
                  {(Object.keys(BILLING_UNIT_LABELS) as ListingBillingUnit[]).map((key) => (
                    <option key={key} value={key}>
                      {BILLING_UNIT_LABELS[key]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Location & Service Areas */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">Municipio o ciudad base *</label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={listingLocation}
                  onChange={(e) => {
                    setListingLocation(e.target.value);
                    if (listingFieldErrors.location) {
                      setListingFieldErrors((p) => ({ ...p, location: '' }));
                    }
                  }}
                  placeholder="Ej. Acámbaro"
                  className={`${festivaInputClass} ${listingFieldErrors.location ? 'border-red-500' : ''}`}
                />
                {listingFieldErrors.location && (
                  <p className="mt-1 text-[11px] font-medium text-red-700">{listingFieldErrors.location}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">Estado *</label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={listingState}
                  onChange={(e) => {
                    setListingState(e.target.value);
                    if (listingFieldErrors.state) {
                      setListingFieldErrors((p) => ({ ...p, state: '' }));
                    }
                  }}
                  placeholder="Ej. Guanajuato"
                  className={`${festivaInputClass} ${listingFieldErrors.state ? 'border-red-500' : ''}`}
                />
                {listingFieldErrors.state && (
                  <p className="mt-1 text-[11px] font-medium text-red-700">{listingFieldErrors.state}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">
                  Cobertura geográfica (separada por coma)
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={listingServiceAreasText}
                  onChange={(e) => setListingServiceAreasText(e.target.value)}
                  placeholder="Ej. Acámbaro, Celaya, Salvatierra"
                  className={festivaInputClass}
                />
              </div>
            </div>

            {/* Availability & Publication Status */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">Disponibilidad *</label>
                <select
                  value={listingAvailability}
                  onChange={(e) => setListingAvailability(e.target.value as ListingAvailability)}
                  className={festivaSelectClass}
                >
                  {(Object.keys(AVAILABILITY_LABELS) as ListingAvailability[]).map((key) => (
                    <option key={key} value={key}>
                      {AVAILABILITY_LABELS[key]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">Notas de disponibilidad</label>
                <input
                  type="text"
                  maxLength={400}
                  value={listingAvailabilityNotes}
                  onChange={(e) => setListingAvailabilityNotes(e.target.value)}
                  placeholder="Ej. Reservar con 15 días de anticipación"
                  className={festivaInputClass}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">Estado de publicación *</label>
                <select
                  value={listingStatus}
                  onChange={(e) => setListingStatus(e.target.value as ListingStatus)}
                  className={festivaSelectClass}
                >
                  <option value="published" disabled={!providerCanPublishDirectly}>
                    Publicado en Explorar {!providerCanPublishDirectly ? '(requiere aprobación)' : ''}
                  </option>
                  <option value="pending">Pendiente de revisión</option>
                  <option value="draft">Borrador privado</option>
                  <option value="paused">Pausado</option>
                </select>
              </div>
            </div>

            {/* Event Types */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-[#0B0B0D]">
                Tipos de eventos para los que se ofrece *
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                {EVENT_CATEGORIES.map((evType) => {
                  const selected = listingEventTypes.includes(evType);
                  return (
                    <button
                      key={evType}
                      type="button"
                      onClick={() => {
                        handleToggleListingEventType(evType);
                        if (listingFieldErrors.eventTypes) {
                          setListingFieldErrors((p) => ({ ...p, eventTypes: '' }));
                        }
                      }}
                      className={`min-h-[38px] rounded-xl border px-3 py-1.5 text-left text-xs font-semibold transition-colors ${
                        selected
                          ? 'border-[#E50078] bg-[#FDF0F6] text-[#0B0B0D]'
                          : 'border-[#D9DADF] bg-white text-[#777982] hover:text-[#0B0B0D]'
                      }`}
                    >
                      <span>{evType}</span>
                    </button>
                  );
                })}
              </div>
              {listingFieldErrors.eventTypes && (
                <p className="text-[11px] font-medium text-red-700">{listingFieldErrors.eventTypes}</p>
              )}
            </div>

            {/* Contract Conditions */}
            <div>
              <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">
                Condiciones de contratación
              </label>
              <textarea
                rows={2}
                maxLength={1500}
                value={listingContractConditions}
                onChange={(e) => setListingContractConditions(e.target.value)}
                placeholder="Ej. Apartado con 30% de anticipo, liquidación 7 días antes del evento, incluye montaje y desmontaje."
                className={festivaTextareaClass}
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <FestivaButton type="submit" variant="primary" size="md" disabled={listingBusy || uploadingImages}>
                <span>
                  {listingBusy
                    ? 'Guardando...'
                    : editingListing
                      ? 'Guardar cambios de publicación'
                      : 'Guardar publicación'}
                </span>
              </FestivaButton>
              <FestivaButton type="button" variant="secondary" size="md" onClick={() => resetListingForm(false)}>
                <span>Cancelar</span>
              </FestivaButton>
            </div>
          </form>
        )}

        {/* Listings Table / Grid */}
        {myProvider && (
          listingsLoading ? (
            <p className="text-xs text-[#777982]">Cargando tus publicaciones...</p>
          ) : myListings.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#D9DADF] bg-[#F2F3F6]/70 p-6 text-center space-y-3">
              <p className="text-sm font-bold text-[#0B0B0D]">Aún no tienes productos o servicios publicados</p>
              <p className="text-xs text-[#777982] max-w-md mx-auto">
                Crea tu primera publicación con fotos, precio, cobertura y disponibilidad para aparecer en las búsquedas de Explorar.
              </p>
              {!showListingForm && !providerIsBlocked && (
                <FestivaButton variant="primary" size="sm" onClick={() => resetListingForm(true)}>
                  <Plus className="h-3.5 w-3.5" />
                  <span>Crear primera publicación</span>
                </FestivaButton>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {myListings.map((item) => {
                const isConfirmingDelete = confirmDeleteListingId === item.id;
                const statusLabel = LISTING_STATUS_LABELS[item.status];
                const awaitingProviderApproval = item.status === 'published' && !item.providerApproved;
                return (
                  <div
                    key={item.id}
                    className="rounded-2xl border border-[#D9DADF] bg-white overflow-hidden flex flex-col justify-between"
                  >
                    <div className="flex gap-3.5 p-4">
                      <div className="h-24 w-28 rounded-xl overflow-hidden border border-[#D9DADF] bg-[#F2F3F6] shrink-0">
                        {item.images?.[0] ? (
                          <img
                            src={item.images[0]}
                            alt={item.title}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="h-full w-full flex items-center justify-center text-[#777982]">
                            <Package className="h-6 w-6" />
                          </div>
                        )}
                      </div>

                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-sm font-bold text-[#0B0B0D] line-clamp-1">{item.title}</h3>
                          <FestivaStatusBadge tone={LISTING_STATUS_TONE[item.status]}>
                            {statusLabel}
                          </FestivaStatusBadge>
                        </div>

                        <p className="text-[11px] text-[#777982] truncate">
                          <span>
                            {getCategoryName(item.category, activeCategories)}
                            {item.subcategory ? ` · ${item.subcategory}` : ''}
                          </span>
                        </p>

                        <p className="font-mono text-xs font-extrabold text-[#E50078] tabular-nums">
                          <span>{formatListingPrice(item)}</span>
                        </p>

                        <p className="flex items-center gap-1 text-[11px] text-[#777982] truncate">
                          <MapPin className="h-3 w-3 shrink-0" />
                          <span>
                            {item.location} · {AVAILABILITY_LABELS[item.availability]}
                          </span>
                        </p>

                        {awaitingProviderApproval && (
                          <p className="text-[11px] font-medium text-amber-800">
                            Visible en Explorar en cuanto se apruebe tu negocio.
                          </p>
                        )}
                        {item.status === 'rejected' && item.rejectionReason && (
                          <p className="text-[11px] font-medium text-red-700">
                            Motivo: {item.rejectionReason}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="border-t border-[#F2F3F6] bg-[#F2F3F6]/60 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {!providerIsBlocked && (
                          <FestivaButton
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => startEditListing(item)}
                          >
                            <Pencil className="h-3.5 w-3.5 text-[#E50078]" />
                            <span>Editar</span>
                          </FestivaButton>
                        )}

                        {!providerIsBlocked && item.status === 'published' && (
                          <FestivaButton
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => handleQuickStatusChange(item, 'paused')}
                          >
                            <PauseCircle className="h-3.5 w-3.5" />
                            <span>Pausar</span>
                          </FestivaButton>
                        )}

                        {!providerIsBlocked && item.status !== 'published' && (
                          <FestivaButton
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={!providerCanPublishDirectly && item.status === 'pending'}
                            onClick={() =>
                              handleQuickStatusChange(
                                item,
                                providerCanPublishDirectly ? 'published' : 'pending'
                              )
                            }
                          >
                            <PlayCircle className="h-3.5 w-3.5 text-emerald-700" />
                            <span>
                              {providerCanPublishDirectly
                                ? item.status === 'paused'
                                  ? 'Reactivar'
                                  : 'Publicar'
                                : 'Enviar a revisión'}
                            </span>
                          </FestivaButton>
                        )}
                      </div>

                      {isConfirmingDelete ? (
                        <div className="flex items-center gap-1.5">
                          <FestivaButton
                            type="button"
                            variant="danger"
                            size="sm"
                            onClick={() => handleConfirmDeleteListing(item)}
                          >
                            <span>Confirmar</span>
                          </FestivaButton>
                          <FestivaButton
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setConfirmDeleteListingId(null)}
                          >
                            <span>No</span>
                          </FestivaButton>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteListingId(item.id)}
                          aria-label={`Eliminar ${item.title}`}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-xl px-2.5 text-xs font-semibold text-[#777982] hover:bg-red-50 hover:text-red-700 transition-colors"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Eliminar</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )
        )}

        {/* Legacy Photos One-Click Migration Helper (non-destructive) */}
        {myProvider && savedPhotos.length > 0 && (
          <div className="rounded-xl border border-[#D9DADF] bg-[#F2F3F6] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-[#0B0B0D]">
                  Fotografías anteriores detectadas ({savedPhotos.length})
                </p>
                <p className="text-[11px] text-[#777982]">
                  Puedes convertirlas con un clic en publicaciones completas del nuevo catálogo dinámico.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {savedPhotos.map((ph) => (
                <div
                  key={ph.id}
                  className="flex items-center justify-between gap-2.5 rounded-xl border border-[#D9DADF] bg-white p-2.5"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={ph.imageUrl}
                      alt={ph.title}
                      className="h-11 w-11 rounded-lg object-cover border border-[#D9DADF] shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#0B0B0D] truncate">{ph.title}</p>
                      {typeof ph.price === 'number' && (
                        <p className="font-mono text-[11px] text-[#E50078] tabular-nums">{formatMXN(ph.price)}</p>
                      )}
                    </div>
                  </div>
                  <FestivaButton
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={listingBusy || providerIsBlocked}
                    onClick={() => handleImportLegacyPhoto(ph)}
                    className="shrink-0"
                  >
                    <span>Convertir</span>
                  </FestivaButton>
                </div>
              ))}
            </div>
          </div>
        )}
      </FestivaCard>

      {/* Incoming Quote Requests */}
      <FestivaCard padding="md" className="rounded-2xl sm:p-6 space-y-4">
        <h2 className="font-display text-xl font-bold text-[#0B0B0D] flex items-center gap-2">
          <TrendingUp className="h-5 w-5 text-[#E50078]" />
          <span>Solicitudes de precio ({incomingQuotes.length})</span>
        </h2>

        {incomingQuotes.length === 0 ? (
          <p className="text-sm text-[#777982]">
            {myProvider
              ? 'Todavía no te han pedido precios. Cuando publiques tus servicios aprobados en Explorar recibirás solicitudes aquí.'
              : 'Registra tu negocio abajo para aparecer en tu categoría y empezar a recibir solicitudes reales.'}
          </p>
        ) : (
          <div className="divide-y divide-[#D9DADF]">
            {incomingQuotes.map((q) => {
              const badge = QUOTE_BADGE_MAP[q.status];
              return (
                <div key={q.id} className="py-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs text-[#777982]">
                        Cliente: <strong className="text-[#0B0B0D]">{q.clientName}</strong> ·{' '}
                        {formatDateEs(q.eventDate)} · {q.estimatedGuests || '—'} invitados
                      </p>
                      <h3 className="mt-0.5 text-base font-bold text-[#0B0B0D]">{q.eventName}</h3>
                      {q.requestedPackage && (
                        <p className="mt-0.5 text-xs font-semibold text-[#E50078]">
                          Servicio de interés: {q.requestedPackage}
                        </p>
                      )}
                      <p className="mt-1 text-xs text-[#777982]">Solicitud: {q.requestNotes}</p>
                    </div>
                    <div className="text-right space-y-1">
                      <FestivaStatusBadge tone={badge.tone}>{badge.label}</FestivaStatusBadge>
                      {typeof q.proposedAmount === 'number' && (
                        <p className="font-mono text-base font-bold text-[#0B0B0D] tabular-nums">
                          {formatMXN(q.proposedAmount)}
                        </p>
                      )}
                    </div>
                  </div>

                  {(q.status === 'requested' || q.status === 'quoted') && (
                    <div>
                      {replyQuoteId === q.id ? (
                        <form
                          onSubmit={handleSendQuoteReply}
                          className="rounded-2xl border border-[#D9DADF] bg-[#F2F3F6] p-4 space-y-3"
                        >
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                              <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">
                                Monto total (MXN)
                              </label>
                              <input
                                type="number"
                                min={1}
                                required
                                value={proposedAmount || ''}
                                onChange={(e) => setProposedAmount(Number(e.target.value))}
                                className={`${festivaInputClass} tabular-nums`}
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">
                                Anticipo requerido (MXN)
                              </label>
                              <input
                                type="number"
                                min={0}
                                value={depositRequired || ''}
                                onChange={(e) => setDepositRequired(Number(e.target.value))}
                                className={`${festivaInputClass} tabular-nums`}
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">
                                Vigencia de oferta
                              </label>
                              <input
                                type="date"
                                value={validUntil}
                                onChange={(e) => setValidUntil(e.target.value)}
                                className={festivaInputClass}
                              />
                            </div>
                          </div>
                          <textarea
                            rows={2}
                            required
                            maxLength={1200}
                            value={proposalDetails}
                            onChange={(e) => setProposalDetails(e.target.value)}
                            placeholder="Cuéntale qué incluye tu precio, horarios y condiciones..."
                            className="w-full rounded-xl border border-[#D9DADF] bg-white p-3 text-xs text-[#0B0B0D] focus:border-[#E50078] focus:outline-none"
                          />
                          <div className="flex items-center gap-2">
                            <FestivaButton type="submit" variant="primary" size="sm" disabled={sendingReply}>
                              <Send className="h-3.5 w-3.5" />
                              <span>{sendingReply ? 'Enviando...' : 'Enviar precio'}</span>
                            </FestivaButton>
                            <FestivaButton
                              type="button"
                              variant="secondary"
                              size="sm"
                              onClick={() => setReplyQuoteId(null)}
                            >
                              <span>Cancelar</span>
                            </FestivaButton>
                          </div>
                        </form>
                      ) : (
                        <FestivaButton
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setReplyQuoteId(q.id);
                            setProposedAmount(q.proposedAmount || 0);
                            setDepositRequired(q.depositRequired || 0);
                            setProposalDetails(q.proposalDetails || '');
                            setValidUntil(q.validUntil || '');
                          }}
                        >
                          <Send className="h-3.5 w-3.5 text-[#E50078]" />
                          <span>{q.status === 'requested' ? 'Responder con precio' : 'Cambiar precio'}</span>
                        </FestivaButton>
                      )}
                    </div>
                  )}

                  {q.status === 'hired' && (() => {
                    const linkedContract = contracts.find((c) => c.quoteId === q.id);
                    if (linkedContract) {
                      return (
                        <div className="pt-1 flex flex-wrap items-center gap-2.5">
                          <FestivaButton
                            variant="dark"
                            size="sm"
                            onClick={() => onOpenContracts?.(linkedContract.id)}
                          >
                            <FileCheck2 className="h-3.5 w-3.5 text-[#E50078]" />
                            <span>
                              Ver contrato · {linkedContract.folio} ({CONTRACT_STATUS_LABELS[linkedContract.status]})
                            </span>
                          </FestivaButton>
                        </div>
                      );
                    }
                    return (
                      <div className="pt-1">
                        <FestivaButton
                          variant="secondary"
                          size="sm"
                          disabled={generatingForQuoteId === q.id || !user}
                          onClick={async () => {
                            if (!user) return;
                            setGeneratingForQuoteId(q.id);
                            try {
                              const res = await generateContractFromQuote({
                                quote: q,
                                actorUid: user.uid,
                                actorName: myProvider?.businessName || profile?.displayName || 'Proveedor',
                                actorRole: 'provider',
                                providerRecord: myProvider,
                                initialStatus: 'pending_provider',
                              });
                              onOpenContracts?.(res.contractId);
                            } finally {
                              setGeneratingForQuoteId(null);
                            }
                          }}
                        >
                          <FileCheck2 className="h-3.5 w-3.5 text-[#E50078]" />
                          <span>
                            {generatingForQuoteId === q.id ? 'Generando contrato...' : 'Generar contrato PDF'}
                          </span>
                        </FestivaButton>
                      </div>
                    );
                  })()}
                </div>
              );
            })}
          </div>
        )}
      </FestivaCard>

      {/* Commercial Profile Editor */}
      <form onSubmit={handleSaveProvider} noValidate className="festiva-card rounded-2xl p-5 sm:p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D9DADF] pb-3">
          <div className="flex items-center gap-2">
            <Store className="h-5 w-5 text-[#E50078]" />
            <h2 className="font-display text-xl font-bold text-[#0B0B0D]">Información de tu negocio</h2>
          </div>
          {myProvider && (
            <FestivaStatusBadge
              tone={
                myProvider.approvalStatus === 'approved'
                  ? 'success'
                  : myProvider.approvalStatus === 'pending'
                    ? 'warning'
                    : 'danger'
              }
            >
              {myProvider.approvalStatus === 'approved'
                ? 'Aprobado'
                : myProvider.approvalStatus === 'pending'
                  ? 'En revisión'
                  : myProvider.approvalStatus === 'suspended'
                    ? 'Suspendido'
                    : 'Rechazado'}
            </FestivaStatusBadge>
          )}
        </div>

        {formError && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900">
            <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
            <span>{formError}</span>
          </div>
        )}

        {saveMsg && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
              <span>{saveMsg}</span>
            </div>
            {myProvider?.approvalStatus === 'approved' && onViewInMarketplace && (
              <FestivaButton
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => onViewInMarketplace(categoryId)}
              >
                <ExternalLink className="h-3.5 w-3.5 text-[#E50078]" />
                <span>Ver en Explorar</span>
              </FestivaButton>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">Nombre comercial *</label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={120}
              value={businessName}
              aria-invalid={Boolean(fieldErrors.businessName)}
              onChange={(e) => {
                setBusinessName(e.target.value);
                if (fieldErrors.businessName) {
                  setFieldErrors((prev) => ({ ...prev, businessName: '' }));
                }
              }}
              placeholder="Ej. Jardín San Cristóbal"
              className={`${festivaInputClass} ${fieldErrors.businessName ? 'border-red-500' : ''}`}
            />
            {fieldErrors.businessName && (
              <p className="mt-1 text-[11px] font-medium text-red-700">{fieldErrors.businessName}</p>
            )}
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">Categoría principal *</label>
            <select
              required
              value={categoryId}
              aria-invalid={Boolean(fieldErrors.categoryId)}
              onChange={(e) => {
                setCategoryId(e.target.value);
                if (fieldErrors.categoryId) {
                  setFieldErrors((prev) => ({ ...prev, categoryId: '' }));
                }
              }}
              className={`${festivaSelectClass} ${fieldErrors.categoryId ? 'border-red-500' : ''}`}
            >
              <option value="">Selecciona una categoría</option>
              {activeCategories.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>
            {fieldErrors.categoryId && (
              <p className="mt-1 text-[11px] font-medium text-red-700">{fieldErrors.categoryId}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">Ciudad *</label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={city}
              aria-invalid={Boolean(fieldErrors.city)}
              onChange={(e) => {
                setCity(e.target.value);
                if (fieldErrors.city) {
                  setFieldErrors((prev) => ({ ...prev, city: '' }));
                }
              }}
              className={`${festivaInputClass} ${fieldErrors.city ? 'border-red-500' : ''}`}
            />
            {fieldErrors.city && (
              <p className="mt-1 text-[11px] font-medium text-red-700">{fieldErrors.city}</p>
            )}
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">Estado *</label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={stateName}
              aria-invalid={Boolean(fieldErrors.stateName)}
              onChange={(e) => {
                setStateName(e.target.value);
                if (fieldErrors.stateName) {
                  setFieldErrors((prev) => ({ ...prev, stateName: '' }));
                }
              }}
              className={`${festivaInputClass} ${fieldErrors.stateName ? 'border-red-500' : ''}`}
            />
            {fieldErrors.stateName && (
              <p className="mt-1 text-[11px] font-medium text-red-700">{fieldErrors.stateName}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">Zona o dirección de referencia</label>
            <input
              type="text"
              maxLength={160}
              value={addressArea}
              onChange={(e) => setAddressArea(e.target.value)}
              placeholder="Ej. Centro / Cobertura en todo Guanajuato"
              className={festivaInputClass}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">Precio base desde (MXN) *</label>
            <input
              type="number"
              min={0}
              max={10000000}
              required
              value={priceFrom}
              aria-invalid={Boolean(fieldErrors.priceFrom)}
              onChange={(e) => {
                setPriceFrom(e.target.value);
                if (fieldErrors.priceFrom) {
                  setFieldErrors((prev) => ({ ...prev, priceFrom: '' }));
                }
              }}
              className={`${festivaInputClass} tabular-nums ${fieldErrors.priceFrom ? 'border-red-500' : ''}`}
            />
            {fieldErrors.priceFrom && (
              <p className="mt-1 text-[11px] font-medium text-red-700">{fieldErrors.priceFrom}</p>
            )}
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">
            Descripción de tu negocio * (mín. 10 caracteres)
          </label>
          <textarea
            rows={3}
            required
            minLength={10}
            maxLength={1500}
            value={description}
            aria-invalid={Boolean(fieldErrors.description)}
            onChange={(e) => {
              setDescription(e.target.value);
              if (fieldErrors.description) {
                setFieldErrors((prev) => ({ ...prev, description: '' }));
              }
            }}
            placeholder="Describe tu experiencia, capacidad, estilo y qué te distingue..."
            className={`${festivaTextareaClass} ${fieldErrors.description ? 'border-red-500' : ''}`}
          />
          {fieldErrors.description && (
            <p className="mt-1 text-[11px] font-medium text-red-700">{fieldErrors.description}</p>
          )}
        </div>

        {/* Cover Photo Selector + Custom Upload */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="block text-xs font-semibold text-[#0B0B0D]">
              Fotografía de portada de tu negocio
            </label>
            <input
              ref={coverInputRef}
              type="file"
              accept="image/*"
              onChange={handleCoverFileSelected}
              className="hidden"
            />
            <FestivaButton
              type="button"
              variant="secondary"
              size="sm"
              disabled={uploadingCover}
              onClick={() => coverInputRef.current?.click()}
            >
              {uploadingCover ? (
                <Loader2 key="cover-loading" className="h-3.5 w-3.5 animate-spin text-[#E50078]" />
              ) : (
                <Camera key="cover-idle" className="h-3.5 w-3.5 text-[#E50078]" />
              )}
              <span>{uploadingCover ? 'Procesando...' : 'Subir portada propia'}</span>
            </FestivaButton>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
            <div className="h-24 w-full sm:w-40 rounded-xl overflow-hidden border border-[#D9DADF] bg-[#F2F3F6] shrink-0">
              <img
                src={coverImage || CURATED_COVERS[1].url}
                alt="Portada seleccionada"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            </div>
            <div className="flex-1 grid grid-cols-5 gap-2">
              {CURATED_COVERS.map((cov) => (
                <button
                  key={cov.id}
                  type="button"
                  onClick={() => setCoverImage(cov.url)}
                  title={cov.label}
                  className={`overflow-hidden rounded-xl border-2 h-14 sm:h-16 transition-all ${
                    coverImage === cov.url
                      ? 'border-[#E50078] ring-2 ring-[#FDF0F6]'
                      : 'border-transparent opacity-80 hover:opacity-100'
                  }`}
                >
                  <img
                    src={cov.url}
                    alt={cov.label}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">
              Lista de servicios generales (uno por línea)
            </label>
            <textarea
              rows={4}
              value={servicesText}
              onChange={(e) => setServicesText(e.target.value)}
              placeholder={'Renta de mobiliario\nCoordinador en sitio\nIluminación cálida'}
              className="w-full rounded-xl border border-[#D9DADF] bg-white p-3 text-xs text-[#0B0B0D] focus:border-[#E50078] focus:outline-none"
            />
          </div>
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">Teléfono comercial</label>
              <input
                type="tel"
                maxLength={30}
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-[#D9DADF] bg-white px-3 text-xs focus:border-[#E50078] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">WhatsApp</label>
              <input
                type="tel"
                maxLength={30}
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-[#D9DADF] bg-white px-3 text-xs focus:border-[#E50078] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0B0B0D] mb-1">Correo de contacto</label>
              <input
                type="email"
                maxLength={160}
                value={contactEmail}
                aria-invalid={Boolean(fieldErrors.contactEmail)}
                onChange={(e) => {
                  setContactEmail(e.target.value);
                  if (fieldErrors.contactEmail) {
                    setFieldErrors((prev) => ({ ...prev, contactEmail: '' }));
                  }
                }}
                className={`w-full min-h-[42px] rounded-xl border bg-white px-3 text-xs focus:border-[#E50078] focus:outline-none ${
                  fieldErrors.contactEmail ? 'border-red-500' : 'border-[#D9DADF]'
                }`}
              />
              {fieldErrors.contactEmail && (
                <p className="mt-1 text-[11px] font-medium text-red-700">{fieldErrors.contactEmail}</p>
              )}
            </div>
          </div>
        </div>

        {/* Packages Builder */}
        <div className="rounded-xl border border-[#D9DADF] bg-[#F2F3F6] p-4 space-y-3">
          <h3 className="text-sm font-bold text-[#0B0B0D]">Paquetes generales ({packages.length}/12)</h3>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <input
              type="text"
              value={pkgName}
              onChange={(e) => setPkgName(e.target.value)}
              placeholder="Nombre paquete"
              className="min-h-[42px] rounded-xl border border-[#D9DADF] bg-white px-3 text-xs focus:border-[#E50078] focus:outline-none"
            />
            <input
              type="number"
              value={pkgPrice || ''}
              onChange={(e) => setPkgPrice(Number(e.target.value))}
              placeholder="Precio MXN"
              className="min-h-[42px] rounded-xl border border-[#D9DADF] bg-white px-3 text-xs tabular-nums focus:border-[#E50078] focus:outline-none"
            />
            <input
              type="text"
              value={pkgDesc}
              onChange={(e) => setPkgDesc(e.target.value)}
              placeholder="Descripción breve"
              className="min-h-[42px] rounded-xl border border-[#D9DADF] bg-white px-3 text-xs focus:border-[#E50078] focus:outline-none"
            />
            <FestivaButton type="button" variant="dark" size="sm" onClick={handleAddPackage}>
              <Plus className="h-3.5 w-3.5" />
              <span>Añadir paquete</span>
            </FestivaButton>
          </div>
          {packages.length > 0 && (
            <ul className="divide-y divide-[#D9DADF] bg-white rounded-xl border border-[#D9DADF] px-3.5">
              {packages.map((p, idx) => (
                <li key={idx} className="py-2.5 flex items-center justify-between text-xs">
                  <span className="text-[#0B0B0D]">
                    <strong>{p.name}</strong> · {formatMXN(p.price)}{' '}
                    {p.description ? `— ${p.description}` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPackages((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-1.5 text-[#777982] hover:text-red-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Availability Calendar */}
        <div className="rounded-xl border border-[#D9DADF] bg-[#F2F3F6] p-4 space-y-3">
          <h3 className="text-sm font-bold text-[#0B0B0D] flex items-center gap-1.5">
            <Calendar className="h-4 w-4 text-[#E50078]" />
            <span>Disponibilidad y fechas bloqueadas</span>
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={newBlockedDate}
              onChange={(e) => setNewBlockedDate(e.target.value)}
              className="min-h-[42px] rounded-xl border border-[#D9DADF] bg-white px-3 text-xs focus:border-[#E50078] focus:outline-none"
            />
            <FestivaButton type="button" variant="secondary" size="sm" onClick={handleAddBlockedDate}>
              <span>Bloquear fecha</span>
            </FestivaButton>
            <input
              type="text"
              maxLength={400}
              value={availabilityNotes}
              onChange={(e) => setAvailabilityNotes(e.target.value)}
              placeholder="Notas de horario o anticipación mínima..."
              className="flex-1 min-w-[200px] min-h-[42px] rounded-xl border border-[#D9DADF] bg-white px-3 text-xs focus:border-[#E50078] focus:outline-none"
            />
          </div>
          {blockedDates.length > 0 && (
            <div className="flex flex-wrap gap-2 text-xs">
              {blockedDates.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setBlockedDates((prev) => prev.filter((x) => x !== d))}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#D9DADF] bg-white px-2.5 py-1 hover:bg-red-50"
                >
                  <span>{formatDateEs(d)}</span>
                  <span className="text-red-700 font-bold">×</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <FestivaButton type="submit" variant="primary" size="lg" disabled={saving}>
          <span>{saving ? 'Guardando...' : myProvider ? 'Guardar cambios del negocio' : 'Registrar mi negocio'}</span>
        </FestivaButton>
      </form>
    </div>
  );
};
