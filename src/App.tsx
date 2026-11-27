import React, { useState, useEffect, useMemo, useRef } from 'react';
import { AppSettings, CollectionMap, PulledCardResult, TCGCard } from './types/tcg';
import {
  clearAllStoredCards,
  deleteStoredCard,
  getAllStoredCards,
  parseHugePackFileStreaming,
  saveStoredCards,
} from './utils/db';
import { soundFX } from './utils/soundFX';
import { upgradeCardToNewLore } from './utils/cardGenerator';
import { BoosterOpeningStage } from './components/BoosterOpeningStage';
import { BinderView } from './components/BinderView';
import { CardInspectModal } from './components/CardInspectModal';
import { PhotoManagerModal } from './components/PhotoManagerModal';
import { InstallAppModal } from './components/InstallAppModal';
import {
  Sparkles,
  BookOpen,
  Images,
  Volume2,
  VolumeX,
  PackageOpen,
  Download,
  Loader2,
  Smartphone,
} from 'lucide-react';

const STORAGE_SETTINGS_KEY = 'sonny_tcg_settings_v1';
const STORAGE_COLLECTION_KEY = 'sonny_tcg_collection_v1';

const DEFAULT_CLIENT_ID =
  '817822977351-5m288vfdn4arbv5o35rd8skt2le8ektu.apps.googleusercontent.com';

const MAX_PACKS_PER_HOUR = 5;
const PACK_RESET_INTERVAL_MS = 60 * 60 * 1000; // 1 hour

const DEFAULT_SETTINGS: AppSettings = {
  childName: 'Émile',
  soundEnabled: true,
  googleClientId: DEFAULT_CLIENT_ID,
  totalPacksOpened: 0,
  packsRemaining: MAX_PACKS_PER_HOUR,
  packResetAt: 0,
};

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'booster' | 'binder'>('booster');

  // Settings
  const [settings, setSettings] = useState<AppSettings>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_SETTINGS_KEY);
      if (!raw) return DEFAULT_SETTINGS;
      const parsed = JSON.parse(raw);
      const now = Date.now();
      const resetAt = typeof parsed.packResetAt === 'number' ? parsed.packResetAt : 0;
      const isExpired = resetAt > 0 && now >= resetAt;
      const remaining = isExpired
        ? MAX_PACKS_PER_HOUR
        : typeof parsed.packsRemaining === 'number'
        ? parsed.packsRemaining
        : MAX_PACKS_PER_HOUR;

      return {
        ...DEFAULT_SETTINGS,
        ...parsed,
        childName:
          !parsed.childName || parsed.childName === 'Mon Fils' ? 'Émile' : parsed.childName,
        googleClientId: parsed.googleClientId || DEFAULT_CLIENT_ID,
        packsRemaining: remaining,
        packResetAt: isExpired ? 0 : resetAt,
      };
    } catch {
      return DEFAULT_SETTINGS;
    }
  });

  // Hourly 5-pack auto-reset timer check
  useEffect(() => {
    const timer = setInterval(() => {
      setSettings((prev) => {
        if (prev.packResetAt && prev.packResetAt > 0 && Date.now() >= prev.packResetAt) {
          return {
            ...prev,
            packsRemaining: MAX_PACKS_PER_HOUR,
            packResetAt: 0,
          };
        }
        return prev;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Collection map (cardId -> count)
  const [collection, setCollection] = useState<CollectionMap>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_COLLECTION_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  // Custom photo cards stored in IndexedDB (no demo cards!)
  const [customCards, setCustomCards] = useState<TCGCard[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);

  // Direct Home Page Pack Import status
  const [isImportingPack, setIsImportingPack] = useState(false);
  const [importStatusText, setImportStatusText] = useState<string | null>(null);
  const directPackInputRef = useRef<HTMLInputElement>(null);

  // Modals
  const [inspectedCard, setInspectedCard] = useState<TCGCard | null>(null);
  const [isPhotoManagerOpen, setIsPhotoManagerOpen] = useState(false);
  const [isInstallModalOpen, setIsInstallModalOpen] = useState(false);
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<any>(null);

  // Capture PWA beforeinstallprompt event if supported & detect iOS standalone mode for Dynamic Island safe area
  useEffect(() => {
    const isStandalone =
      (window.navigator as any).standalone === true ||
      window.matchMedia('(display-mode: standalone)').matches;
    if (isStandalone) {
      document.documentElement.classList.add('ios-standalone');
    }

    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleTriggerNativeInstall = async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    setDeferredInstallPrompt(null);
    setIsInstallModalOpen(false);
  };

  // Load stored custom cards on mount & upgrade legacy generic phrases to personalized Émile lore
  useEffect(() => {
    getAllStoredCards().then(async (stored) => {
      const upgraded = stored.map((c) => upgradeCardToNewLore(c, 'Émile'));
      setCustomCards(upgraded);
      setIsLoaded(true);
      if (stored.length > 0) {
        saveStoredCards(upgraded).catch(() => {});
      }
    });
  }, []);

  // Sync sound engine state
  useEffect(() => {
    soundFX.enabled = settings.soundEnabled;
    try {
      localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
    } catch {}
  }, [settings]);

  // Persist collection
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_COLLECTION_KEY, JSON.stringify(collection));
    } catch {}
  }, [collection]);

  const allCards = customCards;

  const ownedUniqueCount = useMemo(
    () => allCards.filter((c) => (collection[c.id]?.count || 0) > 0).length,
    [allCards, collection]
  );

  const handleUpdateSettings = (partial: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...partial }));
  };

  const handlePackOpened = (pulled: PulledCardResult[]) => {
    setCollection((prev) => {
      const next = { ...prev };
      for (const item of pulled) {
        const existing = next[item.card.id];
        next[item.card.id] = {
          count: (existing?.count || 0) + 1,
          firstPulledAt: existing?.firstPulledAt || Date.now(),
        };
      }
      return next;
    });
    setSettings((prev) => {
      const now = Date.now();
      const wasExpired = prev.packResetAt && prev.packResetAt > 0 && now >= prev.packResetAt;
      const currentRemaining = wasExpired
        ? MAX_PACKS_PER_HOUR
        : prev.packsRemaining ?? MAX_PACKS_PER_HOUR;
      const nextRemaining = Math.max(0, currentRemaining - 1);
      const nextResetAt =
        !prev.packResetAt || prev.packResetAt <= now
          ? now + PACK_RESET_INTERVAL_MS
          : prev.packResetAt;

      return {
        ...prev,
        totalPacksOpened: prev.totalPacksOpened + 1,
        packsRemaining: nextRemaining,
        packResetAt: nextRemaining === MAX_PACKS_PER_HOUR ? 0 : nextResetAt,
      };
    });
  };

  const handleAddCustomCards = async (newCards: TCGCard[]) => {
    const merged = [...customCards, ...newCards].map((c, idx) =>
      upgradeCardToNewLore({ ...c, setNumber: idx + 1 }, 'Émile')
    );
    await saveStoredCards(merged);
    setCustomCards(merged);
  };

  const handleDirectPackFileSelected = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setIsImportingPack(true);
    const sizeMb = Math.round(file.size / (1024 * 1024));
    setImportStatusText(`Lecture du pack (${sizeMb} Mo)...`);

    try {
      const parsed = await parseHugePackFileStreaming(file, (count, pct) => {
        setImportStatusText(`Import & compression : ${count} cartes (${pct}%)...`);
      });

      if (!parsed.cards || parsed.cards.length === 0) {
        throw new Error('Aucune carte trouvée dans ce fichier.');
      }

      if (parsed.childName) {
        handleUpdateSettings({ childName: parsed.childName });
      }

      await handleAddCustomCards(parsed.cards);
      setImportStatusText(`🎉 ${parsed.cards.length} cartes importées avec succès !`);
      setTimeout(() => setImportStatusText(null), 4000);
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Erreur lors de la lecture du pack.');
      setImportStatusText(null);
    } finally {
      setIsImportingPack(false);
      if (directPackInputRef.current) {
        directPackInputRef.current.value = '';
      }
    }
  };

  const handleUpdateCard = async (updated: TCGCard) => {
    const next = customCards.map((c) => (c.id === updated.id ? updated : c));
    await saveStoredCards(next);
    setCustomCards(next);
    setInspectedCard(updated);
  };

  const handleDeleteCard = async (cardId: string) => {
    await deleteStoredCard(cardId);
    const remaining = customCards
      .filter((c) => c.id !== cardId)
      .map((c, idx) => ({ ...c, setNumber: idx + 1 }));
    await saveStoredCards(remaining);
    setCustomCards(remaining);
  };

  const handleClearCustomCards = async () => {
    await clearAllStoredCards();
    setCustomCards([]);
    setCollection({});
  };

  if (!isLoaded) {
    return (
      <div className="min-h-screen flex items-center justify-center text-amber-300 font-display font-bold">
        Chargement de la collection...
      </div>
    );
  }

  return (
    <div
      className={
        activeTab === 'booster'
          ? 'min-h-[100dvh] overflow-x-hidden overflow-y-auto flex flex-col justify-between'
          : 'min-h-[100dvh] flex flex-col justify-between pb-8'
      }
    >
      {/* Hidden Direct Pack File Input accessible from anywhere on Home Page */}
      <input
        ref={directPackInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => handleDirectPackFileSelected(e.target.files)}
      />

      {/* ==================== TOP NAVIGATION HEADER (2-row mobile layout 100% clear of Dynamic Island & horizontal clipping) ==================== */}
      <header className="safe-top-header shrink-0 z-40 backdrop-blur-xl bg-slate-950/95 border-b border-white/10 w-full">
        <div className="max-w-6xl mx-auto px-3 py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          {/* Top Row on Mobile: Brand Logo (Left) + All Action Buttons (Right) */}
          <div className="w-full sm:w-auto flex items-center justify-between gap-2">
            {/* Brand Logo */}
            <div
              onClick={() => setActiveTab('booster')}
              className="flex items-center gap-2 cursor-pointer group shrink-0"
            >
              <img
                src="./icon-192.png"
                alt="milTCG"
                className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl shadow-[0_0_16px_rgba(251,191,36,0.4)] group-hover:scale-105 transition object-cover"
              />
              <div>
                <h1 className="font-display font-black text-base sm:text-xl tracking-tight text-white leading-none">
                  mil<span className="text-amber-400">TCG</span>
                </h1>
                <p className="text-[10px] text-slate-400 font-medium hidden md:block mt-0.5">
                  {settings.totalPacksOpened} booster(s) • {ownedUniqueCount}/{allCards.length} cartes
                </p>
              </div>
            </div>

            {/* Action Buttons on Mobile (Right side of Row 1) */}
            <div className="flex sm:hidden items-center gap-1.5 shrink-0">
              <button
                onClick={() => directPackInputRef.current?.click()}
                disabled={isImportingPack}
                title="Importer un Pack (.json)"
                className="px-2.5 py-1.5 rounded-xl bg-pink-500/25 active:bg-pink-500/40 border border-pink-400/60 text-[11px] font-extrabold text-pink-100 flex items-center gap-1 shadow-sm disabled:opacity-50"
              >
                {isImportingPack ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-pink-300" />
                ) : (
                  <Download className="w-3.5 h-3.5 text-pink-300" />
                )}
                <span>Pack</span>
              </button>

              <button
                onClick={() => setIsPhotoManagerOpen(true)}
                title="Google Photos & Gestion du Pack"
                className="px-2.5 py-1.5 rounded-xl bg-indigo-600/35 active:bg-indigo-600/55 border border-indigo-400/60 text-[11px] font-bold text-indigo-100 flex items-center gap-1 shadow-sm"
              >
                <Images className="w-3.5 h-3.5 text-amber-300" />
                <span>Photos</span>
                <span className="px-1.5 py-0.2 rounded-full bg-indigo-950/90 text-amber-300 text-[10px] font-extrabold border border-indigo-400/30">
                  {customCards.length}
                </span>
              </button>

              <button
                onClick={() => setIsInstallModalOpen(true)}
                title="Installer en mode Application sur le téléphone"
                className="px-2 py-1.5 rounded-xl bg-amber-400/20 active:bg-amber-400/35 border border-amber-400/60 text-[11px] font-extrabold text-amber-200 flex items-center gap-1 shadow-sm"
              >
                <Smartphone className="w-3.5 h-3.5 text-amber-400" />
                {/* libellé masqué sur iPhone étroit : l'en-tête débordait (bouton son coupé) */}
                <span className="hidden min-[400px]:inline">App</span>
              </button>

              <button
                onClick={() => handleUpdateSettings({ soundEnabled: !settings.soundEnabled })}
                title={settings.soundEnabled ? 'Couper le son' : 'Activer le son'}
                className="w-8 h-8 rounded-xl bg-slate-900 active:bg-slate-800 border border-white/15 flex items-center justify-center text-slate-300"
              >
                {settings.soundEnabled ? (
                  <Volume2 className="w-4 h-4 text-amber-400" />
                ) : (
                  <VolumeX className="w-4 h-4 text-slate-500" />
                )}
              </button>
            </div>
          </div>

          {/* Row 2 on Mobile / Center on Desktop: Boosters & Classeur Tabs */}
          <nav className="grid grid-cols-2 sm:flex items-center gap-1.5 p-1 rounded-xl bg-slate-900/95 border border-white/10 w-full sm:w-auto shrink-0">
            <button
              onClick={() => setActiveTab('booster')}
              className={`py-1.5 px-3 sm:px-4 rounded-lg text-xs font-extrabold transition flex items-center justify-center gap-1.5 ${
                activeTab === 'booster'
                  ? 'bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 shadow-md'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <PackageOpen className="w-4 h-4" />
              <span>Boosters</span>
            </button>

            <button
              onClick={() => setActiveTab('binder')}
              className={`py-1.5 px-3 sm:px-4 rounded-lg text-xs font-extrabold transition flex items-center justify-center gap-1.5 ${
                activeTab === 'binder'
                  ? 'bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 shadow-md'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <BookOpen className="w-4 h-4" />
              <span>Classeur</span>
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                  activeTab === 'binder'
                    ? 'bg-slate-950/25 text-slate-950 font-black'
                    : 'bg-white/10 text-amber-300'
                }`}
              >
                {ownedUniqueCount}/{allCards.length}
              </span>
            </button>
          </nav>

          {/* Desktop Right Actions */}
          <div className="hidden sm:flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => directPackInputRef.current?.click()}
              disabled={isImportingPack}
              title="Importer un Pack (.json)"
              className="px-3 py-1.5 rounded-xl bg-pink-500/20 hover:bg-pink-500/35 border border-pink-400/50 text-xs font-extrabold text-pink-200 transition flex items-center gap-1.5 shadow-sm disabled:opacity-50"
            >
              {isImportingPack ? (
                <Loader2 className="w-4 h-4 animate-spin text-pink-300" />
              ) : (
                <Download className="w-4 h-4 text-pink-300" />
              )}
              <span>Importer un Pack</span>
            </button>

            <button
              onClick={() => setIsPhotoManagerOpen(true)}
              title="Google Photos & Gestion du Pack"
              className="px-3 py-1.5 rounded-xl bg-indigo-600/30 hover:bg-indigo-600/50 border border-indigo-400/50 text-xs font-bold text-indigo-100 transition flex items-center gap-1.5 shadow-sm"
            >
              <Images className="w-4 h-4 text-amber-300" />
              <span className="hidden md:inline">Google Photos</span>
              <span className="px-1.5 py-0.2 rounded-full bg-indigo-950/80 text-amber-300 text-[10px] font-extrabold border border-indigo-400/30">
                {customCards.length}
              </span>
            </button>

            <button
              onClick={() => setIsInstallModalOpen(true)}
              title="Installer en mode Application sur le téléphone"
              className="px-3 py-1.5 rounded-xl bg-amber-400/15 hover:bg-amber-400/30 border border-amber-400/50 text-xs font-extrabold text-amber-200 transition flex items-center gap-1.5 shadow-sm"
            >
              <Smartphone className="w-4 h-4 text-amber-400" />
              <span className="hidden lg:inline">Mode App</span>
            </button>

            <button
              onClick={() => handleUpdateSettings({ soundEnabled: !settings.soundEnabled })}
              title={settings.soundEnabled ? 'Couper le son' : 'Activer le son'}
              className="w-9 h-9 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 flex items-center justify-center text-slate-300 hover:text-amber-300 transition"
            >
              {settings.soundEnabled ? (
                <Volume2 className="w-4 h-4 text-amber-400" />
              ) : (
                <VolumeX className="w-4 h-4 text-slate-500" />
              )}
            </button>
          </div>
        </div>

        {/* Live Streaming Pack Import Banner */}
        {importStatusText && (
          <div className="bg-emerald-500/20 border-t border-emerald-400/40 px-3 py-1.5 text-center text-[11px] font-bold text-emerald-200 flex items-center justify-center gap-2">
            {isImportingPack && <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-300" />}
            <span>{importStatusText}</span>
          </div>
        )}
      </header>

      {/* ==================== MAIN CONTENT STAGE ==================== */}
      <main
        className={
          activeTab === 'booster'
            ? 'flex-1 min-h-0 w-full flex flex-col overflow-x-hidden overflow-y-auto'
            : 'flex-1 flex flex-col justify-center'
        }
      >
        {activeTab === 'booster' ? (
          <BoosterOpeningStage
            allCards={allCards}
            collection={collection}
            childName={settings.childName}
            packsRemaining={settings.packsRemaining ?? MAX_PACKS_PER_HOUR}
            packResetAt={settings.packResetAt ?? 0}
            isImportingPack={isImportingPack}
            importStatusText={importStatusText}
            onPackOpened={handlePackOpened}
            onInspectCard={(card) => setInspectedCard(card)}
            onOpenPhotoManager={() => setIsPhotoManagerOpen(true)}
            onTriggerImportPack={() => directPackInputRef.current?.click()}
            onOpenInstallModal={() => setIsInstallModalOpen(true)}
            onSwitchToBinder={() => setActiveTab('binder')}
          />
        ) : (
          <BinderView
            allCards={allCards}
            collection={collection}
            childName={settings.childName}
            onInspectCard={(card) => setInspectedCard(card)}
            onSwitchToBooster={() => setActiveTab('booster')}
          />
        )}
      </main>

      {/* ==================== FOOTER (Binder view only, so Booster stage stays 100% locked) ==================== */}
      {activeTab === 'binder' && (
        <footer className="mt-6 text-center text-[11px] text-slate-500 px-4">
          <p className="flex items-center justify-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-amber-400/70" />
            <span>
              milTCG — Toutes vos cartes restent stockées 100% en local dans votre navigateur.
            </span>
          </p>
        </footer>
      )}

      {/* ==================== MODALS ==================== */}
      {inspectedCard && (
        <CardInspectModal
          card={inspectedCard}
          childName={settings.childName}
          countOwned={collection[inspectedCard.id]?.count || 0}
          onClose={() => setInspectedCard(null)}
          onUpdateCard={handleUpdateCard}
          onDeleteCard={handleDeleteCard}
        />
      )}

      {isPhotoManagerOpen && (
        <PhotoManagerModal
          settings={settings}
          customCards={customCards}
          onUpdateSettings={handleUpdateSettings}
          onAddCustomCards={handleAddCustomCards}
          onClearCustomCards={handleClearCustomCards}
          onClose={() => setIsPhotoManagerOpen(false)}
        />
      )}

      {isInstallModalOpen && (
        <InstallAppModal
          onClose={() => setIsInstallModalOpen(false)}
          deferredPrompt={deferredInstallPrompt}
          onTriggerNativeInstall={handleTriggerNativeInstall}
        />
      )}
    </div>
  );
};
