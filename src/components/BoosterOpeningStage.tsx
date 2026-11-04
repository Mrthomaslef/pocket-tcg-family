import React, { useState, useRef, useEffect } from 'react';
import confetti from 'canvas-confetti';
import { BoosterSeries, CollectionMap, PulledCardResult, TCGCard } from '../types/tcg';
import { BOOSTER_SERIES, RARITY_CONFIG, drawBoosterPack } from '../utils/cardGenerator';
import { soundFX } from '../utils/soundFX';
import { HoloCard } from './HoloCard';
import {
  Sparkles,
  RotateCcw,
  Images,
  Crown,
  Flame,
  Hand,
  Download,
  Loader2,
  Smartphone,
  Clock,
  BookOpen,
} from 'lucide-react';

interface BoosterOpeningStageProps {
  allCards: TCGCard[];
  collection: CollectionMap;
  childName: string;
  packsRemaining: number;
  packResetAt: number;
  isImportingPack?: boolean;
  importStatusText?: string | null;
  onPackOpened: (pulled: PulledCardResult[]) => void;
  onInspectCard: (card: TCGCard) => void;
  onOpenPhotoManager: () => void;
  onTriggerImportPack: () => void;
  onOpenInstallModal?: () => void;
  onSwitchToBinder?: () => void;
}

type StagePhase = 'ready' | 'bursting' | 'stack' | 'summary';

interface SparkParticle {
  id: number;
  x: number;
  y: number;
  size: number;
  angle: number;
  distance: number;
  color: string;
}

export const BoosterOpeningStage: React.FC<BoosterOpeningStageProps> = ({
  allCards,
  collection,
  childName,
  packsRemaining,
  packResetAt,
  isImportingPack = false,
  importStatusText = null,
  onPackOpened,
  onInspectCard,
  onOpenPhotoManager,
  onTriggerImportPack,
  onOpenInstallModal,
  onSwitchToBinder,
}) => {
  const [selectedSeries, setSelectedSeries] = useState<BoosterSeries>(BOOSTER_SERIES[0]);
  const [phase, setPhase] = useState<StagePhase>('ready');
  const phaseRef = useRef<StagePhase>('ready');
  phaseRef.current = phase;

  // Live countdown ticker for hourly 5-pack recharge
  const [nowMs, setNowMs] = useState<number>(Date.now());
  useEffect(() => {
    if (!packResetAt || packResetAt <= 0) return;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [packResetAt]);

  const formatCountdown = (targetMs: number): string => {
    const diffSec = Math.max(0, Math.ceil((targetMs - nowMs) / 1000));
    const mins = Math.floor(diffSec / 60);
    const secs = diffSec % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const countdownLabel = packResetAt > nowMs ? formatCountdown(packResetAt) : '00:00';
  const isOutOfPacks = packsRemaining <= 0;

  // Interactive foil tear state (0 to 100) + synchronous refs so fast swipes never lag or get stuck
  const [tearProgress, setTearProgress] = useState<number>(0);
  const tearProgressRef = useRef<number>(0);
  const tearStartClientXRef = useRef<number | null>(null);
  const [isDraggingTear, setIsDraggingTear] = useState<boolean>(false);
  const isDraggingTearRef = useRef<boolean>(false);

  const [packTilt, setPackTilt] = useState({ rx: 0, ry: 0, glareX: 50, glareY: 50 });
  const [sparks, setSparks] = useState<SparkParticle[]>([]);
  const [screenFlash, setScreenFlash] = useState<boolean>(false);

  // Pulled cards in current booster
  const [pulledCards, setPulledCards] = useState<PulledCardResult[]>([]);
  const [isGodPack, setIsGodPack] = useState<boolean>(false);
  const [currentCardIndex, setCurrentCardIndex] = useState<number>(0);

  // Mystery Hit Card Face-Down Flip state (for Holo / Ultra / Crown cards!)
  const [isCurrentCardFaceDown, setIsCurrentCardFaceDown] = useState<boolean>(false);

  // Card swipe animation state + synchronous refs
  const [cardSwipeOffset, setCardSwipeOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const swipeDeltaRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isSwipingCard, setIsSwipingCard] = useState<boolean>(false);
  const [isAnimatingOut, setIsAnimatingOut] = useState<boolean>(false);
  const [exitDirection, setExitDirection] = useState<{ x: number; y: number }>({ x: 420, y: -40 });
  const swipeStartRef = useRef<{ x: number; y: number; time: number } | null>(null);

  const packRef = useRef<HTMLDivElement>(null);
  const stageViewportRef = useRef<HTMLDivElement>(null);
  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>({ w: 390, h: 560 });

  // Measure available stage area in real time so every phase fits 100% on 1 screen without scroll on any phone
  useEffect(() => {
    const el = stageViewportRef.current;
    if (!el) return;
    const updateSize = () => {
      setViewportSize({
        w: el.clientWidth || window.innerWidth,
        h: el.clientHeight || window.innerHeight - 130,
      });
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    window.addEventListener('resize', updateSize);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', updateSize);
    };
  }, [phase, allCards.length]);

  // Show the Studio Ghibli portrait of Émile on the booster pack cover medallion!
  const coverPhotoUrl = './emile-hero.png';

  // Pre-roll the pack when entering 'ready' so the internal seam glow matches the best card inside!
  const pendingPackRef = useRef<{ cards: TCGCard[]; isGodPack: boolean } | null>(null);
  useEffect(() => {
    if (phase === 'ready' && allCards.length > 0) {
      pendingPackRef.current = drawBoosterPack(allCards, 5, selectedSeries.id);
    }
  }, [phase, allCards, selectedSeries]);

  const getPackSeamGlowColor = (): string => {
    const pending = pendingPackRef.current;
    if (!pending) return '#38bdf8';
    if (pending.isGodPack || pending.cards.some((c) => c.rarity === 'crown')) return '#fbbf24';
    if (pending.cards.some((c) => c.rarity === 'ultra')) return '#f472b6';
    if (pending.cards.some((c) => c.rarity === 'holo')) return '#c084fc';
    return '#38bdf8';
  };

  const isBigHitRarity = (rarity: string) =>
    rarity === 'holo' || rarity === 'ultra' || rarity === 'crown';

  // Trigger confetti for Ultra Rare or Crown cards
  const triggerRarityConfetti = (rarity: string) => {
    if (rarity === 'crown') {
      confetti({
        particleCount: 110,
        spread: 90,
        origin: { y: 0.52 },
        colors: ['#fbbf24', '#fef08a', '#f59e0b', '#ffffff'],
      });
    } else if (rarity === 'ultra') {
      confetti({
        particleCount: 75,
        spread: 75,
        origin: { y: 0.55 },
        colors: ['#f472b6', '#c084fc', '#38bdf8', '#fbbf24'],
      });
    } else if (rarity === 'holo') {
      confetti({
        particleCount: 35,
        spread: 55,
        origin: { y: 0.58 },
        colors: ['#e879f9', '#38bdf8', '#fde047'],
      });
    }
  };

  // Start tearing the booster pack on pointer down
  const handlePackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (phaseRef.current !== 'ready' || !packRef.current || isOutOfPacks) return;
    try {
      packRef.current.setPointerCapture(e.pointerId);
    } catch {}

    tearStartClientXRef.current = e.clientX;
    isDraggingTearRef.current = true;
    setIsDraggingTear(true);
    soundFX.playNotchGrab();

    const rect = packRef.current.getBoundingClientRect();
    const relX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    // If user starts near the left edge, set initial progress to relX
    if (relX < 0.25 && tearProgressRef.current < 10) {
      const initial = Math.max(6, Math.round(relX * 100));
      tearProgressRef.current = initial;
      setTearProgress(initial);
    }
  };

  // Smoothly update tear from either horizontal drag distance OR position across the pack
  const handlePackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!packRef.current) return;
    const rect = packRef.current.getBoundingClientRect();

    if (isDraggingTearRef.current && phaseRef.current === 'ready') {
      const startX = tearStartClientXRef.current ?? rect.left;
      const dragDeltaPct = Math.max(0, ((e.clientX - startX) / (rect.width * 0.72)) * 100);
      const posPct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));

      // Combine position & drag distance so any swipe left-to-right works effortlessly at any speed!
      const rawPct = Math.round(Math.max(dragDeltaPct, startX < rect.left + rect.width * 0.45 ? posPct : dragDeltaPct));
      const nextPct = Math.min(100, Math.max(tearProgressRef.current, rawPct));

      if (nextPct > tearProgressRef.current) {
        tearProgressRef.current = nextPct;
        setTearProgress(nextPct);
        soundFX.playTearStep(nextPct / 100);

        const glowColor = getPackSeamGlowColor();
        const newSparks: SparkParticle[] = Array.from({ length: 4 }).map((_, i) => ({
          id: Date.now() + Math.random() + i,
          x: nextPct,
          y: 16 + (Math.random() - 0.5) * 6,
          size: 4 + Math.random() * 6,
          angle: -90 + (Math.random() - 0.5) * 140,
          distance: 25 + Math.random() * 55,
          color: i % 2 === 0 ? '#ffffff' : glowColor,
        }));
        setSparks((prev) => [...prev.slice(-20), ...newSparks]);

        if (nextPct >= 82) {
          completePackTear();
        }
      }
      return;
    }

    // 3D hover tilt when not tearing
    const px = ((e.clientX - rect.left) / rect.width) * 100;
    const py = ((e.clientY - rect.top) / rect.height) * 100;
    const ry = ((px - 50) / 50) * 14;
    const rx = -((py - 50) / 50) * 11;
    setPackTilt({ rx, ry, glareX: px, glareY: py });
  };

  // Release pointer on booster
  const handlePackPointerUpOrCancel = () => {
    if (!isDraggingTearRef.current) return;
    isDraggingTearRef.current = false;
    setIsDraggingTear(false);
    tearStartClientXRef.current = null;

    if (tearProgressRef.current >= 82 && phaseRef.current === 'ready') {
      completePackTear();
    } else if (phaseRef.current === 'ready') {
      // Snap back if released early
      tearProgressRef.current = 0;
      setTearProgress(0);
      setSparks([]);
    }
  };

  const completePackTear = () => {
    if (phaseRef.current !== 'ready') return;
    phaseRef.current = 'bursting';
    isDraggingTearRef.current = false;
    setIsDraggingTear(false);
    tearProgressRef.current = 100;
    setTearProgress(100);
    setScreenFlash(true);
    setTimeout(() => setScreenFlash(false), 420);

    const drawn = pendingPackRef.current || drawBoosterPack(allCards, 5, selectedSeries.id);
    const results: PulledCardResult[] = drawn.cards.map((card, idx) => ({
      card,
      isNew: !collection[card.id] || collection[card.id].count === 0,
      pullIndex: idx,
    }));

    const hasBigHit = results.some((r) => isBigHitRarity(r.card.rarity));

    soundFX.playPackBurst(hasBigHit);
    setPulledCards(results);
    setIsGodPack(drawn.isGodPack);
    setCurrentCardIndex(0);
    setPhase('bursting');

    // Commit to collection immediately so player never loses cards
    onPackOpened(results);

    setTimeout(() => {
      phaseRef.current = 'stack';
      setPhase('stack');
      if (results[0]) {
        const firstIsHit = isBigHitRarity(results[0].card.rarity);
        setIsCurrentCardFaceDown(firstIsHit);
        if (!firstIsHit) {
          soundFX.playRarityReveal(results[0].card.rarity);
        }
      }
    }, 780);
  };

  // Flip a face-down Mystery Hit card with dramatic reveal!
  const revealFaceDownHitCard = () => {
    if (!isCurrentCardFaceDown || !pulledCards[currentCardIndex]) return;
    const currentCard = pulledCards[currentCardIndex].card;
    setIsCurrentCardFaceDown(false);
    setScreenFlash(true);
    setTimeout(() => setScreenFlash(false), 380);
    soundFX.playRarityReveal(currentCard.rarity);
    triggerRarityConfetti(currentCard.rarity);
  };

  // Swipe / Fling the current card off the stack to reveal the next card
  const flingCurrentCardOffStack = (dirX: number, dirY: number) => {
    if (isAnimatingOut) return;
    const norm = Math.hypot(dirX, dirY) || 1;
    const targetX = (dirX / norm) * 460;
    const targetY = (dirY / norm) * 240 - 30;

    setExitDirection({ x: targetX, y: targetY });
    setIsAnimatingOut(true);
    soundFX.playCardSwipe();

    setTimeout(() => {
      setCardSwipeOffset({ x: 0, y: 0 });
      swipeDeltaRef.current = { x: 0, y: 0 };
      setIsAnimatingOut(false);

      setCurrentCardIndex((prevIdx) => {
        const nextIdx = prevIdx + 1;
        if (nextIdx >= pulledCards.length) {
          phaseRef.current = 'summary';
          setPhase('summary');
          return prevIdx;
        }
        const nextCard = pulledCards[nextIdx]?.card;
        if (nextCard) {
          const nextIsHit = isBigHitRarity(nextCard.rarity);
          setIsCurrentCardFaceDown(nextIsHit);
          if (!nextIsHit) {
            soundFX.playRarityReveal(nextCard.rarity);
          }
        }
        return nextIdx;
      });
    }, 250);
  };

  const handleCardStackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isAnimatingOut) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    swipeStartRef.current = { x: e.clientX, y: e.clientY, time: performance.now() };
    swipeDeltaRef.current = { x: 0, y: 0 };
    setIsSwipingCard(true);
  };

  const handleCardStackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isSwipingCard || !swipeStartRef.current) return;
    const dx = e.clientX - swipeStartRef.current.x;
    const dy = e.clientY - swipeStartRef.current.y;
    swipeDeltaRef.current = { x: dx, y: dy };
    setCardSwipeOffset({ x: dx, y: dy });
  };

  const handleCardStackPointerUpOrCancel = () => {
    if (!isSwipingCard || !swipeStartRef.current) return;
    setIsSwipingCard(false);

    const { x: dx, y: dy } = swipeDeltaRef.current;
    const dist = Math.hypot(dx, dy);
    swipeStartRef.current = null;

    // 1. If card is face-down (Mystery Hit!), any tap or swipe flips it face-up in 3D first!
    if (isCurrentCardFaceDown) {
      swipeDeltaRef.current = { x: 0, y: 0 };
      setCardSwipeOffset({ x: 0, y: 0 });
      revealFaceDownHitCard();
      return;
    }

    // 2. If user swiped the card (> 30px), fling it in that direction; if they tapped it (< 12px), fling it smoothly to the right!
    if (dist > 30) {
      flingCurrentCardOffStack(dx, dy);
    } else if (dist < 12) {
      flingCurrentCardOffStack(1, -0.15);
    } else {
      swipeDeltaRef.current = { x: 0, y: 0 };
      setCardSwipeOffset({ x: 0, y: 0 });
    }
  };

  const resetForNextBooster = () => {
    tearProgressRef.current = 0;
    setTearProgress(0);
    setSparks([]);
    setPulledCards([]);
    setCurrentCardIndex(0);
    setIsCurrentCardFaceDown(false);
    phaseRef.current = 'ready';
    setPhase('ready');
  };

  const seamGlowHex = getPackSeamGlowColor();
  const currentPulled = pulledCards[currentCardIndex];
  const nextPulled = pulledCards[currentCardIndex + 1];

  // Dynamic shake intensity & camera zoom as you slice the booster
  const shakeOffset =
    isDraggingTear && tearProgress > 5
      ? {
          x: (Math.random() - 0.5) * (2 + (tearProgress / 100) * 8),
          y: (Math.random() - 0.5) * (2 + (tearProgress / 100) * 8),
        }
      : { x: 0, y: 0 };

  const tensionScale =
    phase === 'bursting' ? 1.12 : 1 + (tearProgress / 100) * 0.07;

  // Dynamic viewport-locked scale factors so Booster, Card Stack, and 5-Card Summary (3 top + 2 bottom) NEVER scroll on any phone
  const boosterScale = Math.max(
    0.52,
    Math.min(1.05, (viewportSize.w - 16) / 324, (viewportSize.h - 12) / 490)
  );
  const stackScale = Math.max(
    0.52,
    Math.min(1.05, (viewportSize.w - 16) / 368, (viewportSize.h - 12) / 548)
  );
  const summaryScale = Math.max(
    0.28,
    Math.min(0.85, (viewportSize.w - 12) / 924, (viewportSize.h - 12) / 912)
  );

  return (
    <div className="safe-bottom-stage flex-1 min-h-0 w-full max-w-5xl mx-auto px-2.5 sm:px-4 py-1.5 flex flex-col items-center justify-between overflow-x-hidden overflow-y-auto relative select-none">
      {/* Full-Screen Dramatic Light Flash on Pack Burst / Hit Flip */}
      {screenFlash && (
        <div
          style={{
            background: `radial-gradient(circle, #ffffff 0%, ${seamGlowHex} 50%, transparent 100%)`,
          }}
          className="fixed inset-0 z-50 pointer-events-none animate-ping opacity-70"
        />
      )}

      {/* ==================== EMPTY STATE: DIRECT PACK IMPORT OR GOOGLE PHOTOS ==================== */}
      {allCards.length === 0 && (
        <div className="flex-1 min-h-0 w-full flex items-center justify-center p-2">
          <div className="w-full max-w-md rounded-3xl bg-gradient-to-br from-slate-900/95 via-indigo-950/90 to-slate-900/95 border border-white/15 p-5 sm:p-8 text-center shadow-2xl flex flex-col items-center gap-4">
            <img
              src="./icon-512.png"
              alt="milTCG"
              className="w-20 h-20 sm:w-24 sm:h-24 rounded-3xl shadow-[0_0_40px_rgba(251,191,36,0.5)] object-cover"
            />

            <div className="space-y-1.5">
              <h2 className="font-display font-black text-xl sm:text-2xl text-white">
                Bienvenue sur mil<span className="text-amber-400">TCG</span>
              </h2>
              <p className="text-xs text-slate-300 max-w-sm mx-auto leading-relaxed">
                Importez un fichier de Pack (`.json`) directement ou tirez vos photos au hasard depuis
                Google Photos pour commencer la collection.
              </p>
            </div>

            <div className="w-full flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
              <button
                onClick={onTriggerImportPack}
                disabled={isImportingPack}
                className="w-full sm:w-auto flex-1 py-3.5 px-5 rounded-2xl bg-gradient-to-r from-amber-400 via-orange-500 to-pink-500 text-slate-950 font-display font-black text-xs sm:text-sm shadow-[0_0_30px_rgba(251,191,36,0.4)] hover:brightness-110 active:scale-95 transition flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {isImportingPack ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{importStatusText || 'Importation en cours...'}</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    <span>📥 Importer un Pack (.json)</span>
                  </>
                )}
              </button>

              <button
                onClick={onOpenPhotoManager}
                disabled={isImportingPack}
                className="w-full sm:w-auto py-3.5 px-4 rounded-2xl bg-slate-800/90 hover:bg-slate-800 border border-white/15 text-white font-display font-bold text-xs sm:text-sm transition flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <Images className="w-4 h-4 text-amber-400" />
                <span>Google Photos</span>
              </button>
            </div>

            {onOpenInstallModal && (
              <button
                onClick={onOpenInstallModal}
                className="w-full py-2.5 px-4 rounded-xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/40 text-amber-200 font-display font-bold text-xs transition flex items-center justify-center gap-2"
              >
                <Smartphone className="w-4 h-4 text-amber-400" />
                <span>📲 Comment installer en Mode Application sur le téléphone ?</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* ==================== PHASE 1 & 2: TACTILE BOOSTER TEARING (100% 1-screen locked) ==================== */}
      {allCards.length > 0 && (phase === 'ready' || phase === 'bursting') && (
        <div className="flex-1 min-h-0 w-full flex flex-col items-center justify-between overflow-hidden">
          {/* Top Bar: 3 Themed Booster Edition Selector Pills + Hourly 5-Pack Energy Bar */}
          <div className="shrink-0 flex flex-col items-center gap-1.5 w-full max-w-xl pt-0.5">
            <div className="grid grid-cols-3 sm:flex items-center justify-center gap-1.5 sm:gap-2 w-full">
              {BOOSTER_SERIES.map((series) => {
                const active = series.id === selectedSeries.id;
                return (
                  <button
                    key={series.id}
                    onClick={() => {
                      setSelectedSeries(series);
                      tearProgressRef.current = 0;
                      setTearProgress(0);
                    }}
                    className={`px-2 sm:px-3.5 py-1.5 rounded-xl text-[10px] sm:text-xs font-bold transition-all flex items-center justify-center gap-1 border text-center leading-tight ${
                      active
                        ? 'bg-white/15 border-amber-400 text-white shadow-[0_0_16px_rgba(251,191,36,0.25)]'
                        : 'bg-slate-900/70 border-white/10 text-slate-400 hover:text-white hover:border-white/25'
                    }`}
                  >
                    <span className="shrink-0">{series.iconEmoji}</span>
                    <span className="truncate">{series.name}</span>
                  </button>
                );
              })}
            </div>

            {/* Hourly 5-Pack Stamina Gauge */}
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-900/90 border border-white/15 text-[11px] font-bold">
              <div className="flex items-center gap-1">
                {Array.from({ length: 5 }).map((_, i) => (
                  <span
                    key={i}
                    className={`w-2.5 h-2.5 rounded-full transition-all ${
                      i < packsRemaining
                        ? 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.9)]'
                        : 'bg-slate-700'
                    }`}
                  />
                ))}
              </div>
              <span className={isOutOfPacks ? 'text-rose-300 font-extrabold' : 'text-amber-300 font-extrabold'}>
                {packsRemaining}/5 Boosters
              </span>
              {packsRemaining < 5 && packResetAt > nowMs && (
                <span className="text-slate-300 flex items-center gap-1 pl-1 border-l border-white/15">
                  <Clock className="w-3 h-3 text-sky-400" />
                  <span>Reset : {countdownLabel}</span>
                </span>
              )}
            </div>
          </div>

          {/* Center Auto-Scaled 3D Booster Stage */}
          <div
            ref={stageViewportRef}
            className="flex-1 min-h-0 w-full flex items-center justify-center relative overflow-hidden"
          >
            <div
              style={{
                transform: `scale(${boosterScale})`,
                transformOrigin: 'center center',
              }}
              className="shrink-0 relative w-[310px] h-[475px] flex items-center justify-center perspective-1500"
            >
              {/* Ambient Rarity Halo Behind Booster */}
              <div
                style={{
                  opacity: phase === 'bursting' ? 1 : 0.15 + (tearProgress / 100) * 0.85,
                  transform: `scale(${
                    phase === 'bursting' ? 2.4 : 0.85 + (tearProgress / 100) * 0.75
                  })`,
                  background: `radial-gradient(circle, ${seamGlowHex} 0%, transparent 68%)`,
                }}
                className="absolute w-80 h-80 rounded-full pointer-events-none blur-2xl transition-all duration-200 z-0"
              />

              {/* Rising Card Stack Inside the Pack (visible as top tears and during burst!) */}
              <div
                style={{
                  opacity: phase === 'bursting' ? 1 : Math.max(0, (tearProgress - 15) / 85),
                  transform:
                    phase === 'bursting'
                      ? 'translateY(-35px) scale(0.95)'
                      : `translateY(${40 - (tearProgress / 100) * 35}px) scale(0.84)`,
                  transition: 'all 500ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
                className="absolute z-10 w-[260px] h-[380px] rounded-2xl bg-gradient-to-br from-amber-300 via-yellow-500 to-amber-700 p-1.5 shadow-[0_0_50px_rgba(251,191,36,0.8)] pointer-events-none"
              >
                <div className="w-full h-full rounded-xl bg-slate-950 flex items-center justify-center border border-amber-300/50">
                  <Crown className="w-16 h-16 text-amber-300 animate-pulse" />
                </div>
              </div>

              {/* THE FOIL BOOSTER PACK */}
              <div
                ref={packRef}
                onPointerDown={handlePackPointerDown}
                onPointerMove={handlePackPointerMove}
                onPointerUp={handlePackPointerUpOrCancel}
                onPointerCancel={handlePackPointerUpOrCancel}
                onPointerLeave={() => {
                  if (!isDraggingTearRef.current) {
                    setPackTilt({ rx: 0, ry: 0, glareX: 50, glareY: 50 });
                  }
                }}
                style={{
                  transform: `rotateX(${packTilt.rx}deg) rotateY(${packTilt.ry}deg) translate(${shakeOffset.x}px, ${shakeOffset.y}px) scale(${tensionScale})`,
                  transition: isDraggingTear
                    ? 'none'
                    : 'transform 450ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
                className="relative z-20 w-[306px] h-[470px] select-none touch-none cursor-grab active:cursor-grabbing"
              >
                {/* ================= VOLUMETRIC GOD RAYS SHOOTING OUT OF THE TORN SEAM ================= */}
                {tearProgress > 4 && (
                  <div
                    style={{
                      width: `${tearProgress}%`,
                      opacity: Math.min(1, tearProgress / 30),
                    }}
                    className="absolute top-[12px] left-0 h-[72px] z-20 pointer-events-none overflow-hidden"
                  >
                    <div
                      style={{
                        background: `conic-gradient(from 180deg at 50% 100%, transparent 0deg, ${seamGlowHex} 35deg, #ffffff 55deg, ${seamGlowHex} 75deg, transparent 110deg)`,
                      }}
                      className="w-full h-full blur-md opacity-90 animate-pulse"
                    />
                  </div>
                )}

                {/* ================= ALREADY-PEELED LEFT FOIL STRIP (Curls & lifts in 3D!) ================= */}
                {tearProgress > 0 && (
                  <div
                    style={{
                      clipPath: `polygon(0 0, ${tearProgress}% 0, ${tearProgress}% 100%, 0 100%)`,
                      transformOrigin: `${Math.min(100, tearProgress + 5)}% 100%`,
                      transform:
                        phase === 'bursting'
                          ? 'translate(160px, -220px) rotate(42deg) scale(0.8)'
                          : `translateY(${-6 - tearProgress * 0.38}px) rotate(${
                              -4 - tearProgress * 0.22
                            }deg) skewX(${-tearProgress * 0.12}deg)`,
                      opacity: phase === 'bursting' ? 0 : 1,
                      transition: isDraggingTear ? 'none' : 'all 420ms ease-out',
                    }}
                    className="absolute top-0 inset-x-0 h-[80px] z-40 rounded-t-2xl overflow-hidden shadow-[0_18px_30px_rgba(0,0,0,0.65)] pointer-events-none"
                  >
                    <div className="w-full h-5 bg-[repeating-linear-gradient(90deg,#e2e8f0_0px,#e2e8f0_3px,#64748b_3px,#64748b_6px)] border-b border-white/50" />
                    <div
                      className={`w-full h-full bg-gradient-to-r ${selectedSeries.gradient} relative flex items-center justify-center`}
                    >
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-200/60 via-white/25 to-transparent" />
                      <span className="relative z-10 text-[10px] font-black tracking-[0.22em] uppercase text-white drop-shadow">
                        {selectedSeries.badgeText}
                      </span>
                    </div>
                  </div>
                )}

                {/* ================= UNCUT RIGHT FOIL STRIP (Stays attached until sliced!) ================= */}
                {tearProgress < 100 && (
                  <div
                    style={{
                      clipPath: `polygon(${tearProgress}% 0, 100% 0, 100% 100%, ${tearProgress}% 100%)`,
                    }}
                    className="absolute top-0 inset-x-0 h-[80px] z-30 rounded-t-2xl overflow-hidden pointer-events-none"
                  >
                    <div className="w-full h-5 bg-[repeating-linear-gradient(90deg,#cbd5e1_0px,#cbd5e1_3px,#64748b_3px,#64748b_6px)] border-b border-white/40" />
                    <div
                      className={`w-full h-full bg-gradient-to-r ${selectedSeries.gradient} relative flex items-center justify-center`}
                    >
                      <div className="absolute inset-0 booster-metallic-sheen opacity-50" />
                      <span className="relative z-10 text-[10px] font-black tracking-[0.22em] uppercase text-white/90 drop-shadow">
                        {selectedSeries.badgeText}
                      </span>
                    </div>
                  </div>
                )}

                {/* ================= MOLTEN ENERGY SEAM & TACTILE TEAR HANDLE ================= */}
                <div className="absolute top-[58px] -inset-x-4 h-12 z-50 flex items-center pointer-events-none">
                  <div className="w-full h-full flex items-center relative px-4">
                    {/* Uncut perforated foil notch line */}
                    <div className="w-full border-b-2 border-dashed border-amber-200/80 shadow-[0_0_12px_rgba(251,191,36,0.6)]" />

                    {/* Glowing Sliced Energy Trail */}
                    <div
                      style={{
                        width: `${tearProgress}%`,
                        backgroundColor: '#ffffff',
                        boxShadow: `0 0 12px #ffffff, 0 0 25px ${seamGlowHex}, 0 0 45px ${seamGlowHex}`,
                      }}
                      className="absolute left-4 h-2 rounded-full transition-none"
                    />

                    {/* Glowing Pull-Tab / Finger Target */}
                    {phase === 'ready' && (
                      <div
                        style={{
                          left: `calc(${Math.min(95, Math.max(8, tearProgress))}% )`,
                          boxShadow: `0 0 25px ${seamGlowHex}, 0 0 45px rgba(251,191,36,0.95)`,
                        }}
                        className={`absolute -translate-x-1/2 px-3 py-1.5 rounded-full bg-gradient-to-r from-amber-300 via-yellow-400 to-orange-400 text-slate-950 font-display font-black text-[11px] flex items-center gap-1 border-2 border-white transition-transform ${
                          isDraggingTear ? 'scale-125' : 'scale-100 animate-pulse'
                        }`}
                      >
                        <span>{tearProgress === 0 ? 'GLISSER ➔' : `${tearProgress}%`}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* ================= MAIN BOOSTER BODY (Slides down & opens on burst!) ================= */}
                <div
                  style={{
                    transform:
                      phase === 'bursting'
                        ? 'translateY(180px) scale(0.92) rotateX(-18deg)'
                        : 'translateY(0px)',
                    opacity: phase === 'bursting' ? 0 : 1,
                    transition: 'all 650ms cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                  className={`absolute top-[78px] bottom-0 inset-x-0 rounded-b-2xl overflow-hidden bg-gradient-to-br ${selectedSeries.gradient} border-x-2 border-b-2 border-white/30 shadow-[0_28px_65px_rgba(0,0,0,0.85)] flex flex-col items-center justify-between p-5 pointer-events-none`}
                >
                  {/* Foil Metallic Specular Reflection */}
                  <div
                    style={{
                      backgroundPosition: `${packTilt.glareX * 2}% ${packTilt.glareY * 2}%`,
                    }}
                    className="absolute inset-0 booster-metallic-sheen pointer-events-none z-20 opacity-65"
                  />

                  <div className="absolute inset-0 opacity-20 bg-[radial-gradient(#ffffff_1.5px,transparent_1.5px)] [background-size:16px_16px] pointer-events-none" />

                  {/* Top Series Emblem */}
                  <div className="relative z-10 text-center mt-0.5">
                    <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-black/45 backdrop-blur-md border border-white/25 text-[10px] font-extrabold text-amber-300 tracking-widest mb-1">
                      <Sparkles className="w-3 h-3" /> milTCG
                    </div>
                    <h2 className="font-display font-black text-lg sm:text-xl text-white tracking-tight uppercase drop-shadow-[0_4px_8px_rgba(0,0,0,0.6)] leading-tight">
                      {selectedSeries.name}
                    </h2>
                    <p className="text-[10px] text-white/90 font-semibold mt-0.5 leading-snug">
                      {selectedSeries.subtitle}
                    </p>
                  </div>

                  {/* Central Hero Medallion */}
                  <div className="relative z-10 my-auto">
                    <div className="w-40 h-40 rounded-full p-1.5 bg-gradient-to-tr from-amber-300 via-white to-pink-400 shadow-[0_0_35px_rgba(251,191,36,0.5)]">
                      <div className="w-full h-full rounded-full overflow-hidden bg-slate-900 relative border-2 border-slate-950 flex items-center justify-center">
                        {coverPhotoUrl ? (
                          <img
                            src={coverPhotoUrl}
                            alt={childName}
                            className="w-full h-full object-cover"
                            draggable={false}
                          />
                        ) : (
                          <div className="flex flex-col items-center justify-center text-amber-300">
                            <Crown className="w-16 h-16 drop-shadow-[0_0_15px_rgba(251,191,36,0.9)] animate-pulse" />
                            <span className="font-display font-black text-xs tracking-widest mt-1 text-white">
                              SURPRISE ?
                            </span>
                          </div>
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent pointer-events-none" />
                      </div>
                    </div>
                    <div className="-mt-3 mx-auto w-max px-3 py-0.5 rounded-full bg-slate-950/90 border border-amber-400/60 text-amber-300 font-display font-black text-xs tracking-wider uppercase shadow-lg relative z-20">
                      ★ 5 CARTES GARANTIES ★
                    </div>
                  </div>

                  {/* Bottom Foil Crimp */}
                  <div className="relative z-10 w-full flex items-center justify-between text-[10px] font-bold text-white/80 pt-2 border-t border-white/20">
                    <span>ÉDITION FAMILLE</span>
                    <span>1 HOLO+ GARANTIE</span>
                  </div>
                  <div className="absolute bottom-0 inset-x-0 h-3.5 bg-[repeating-linear-gradient(90deg,#cbd5e1_0px,#cbd5e1_3px,#64748b_3px,#64748b_6px)] opacity-85" />
                </div>

                {/* Dynamic Flying Foil Sparks Overlay */}
                {sparks.map((s) => {
                  const rad = (s.angle * Math.PI) / 180;
                  const tx = Math.cos(rad) * s.distance;
                  const ty = Math.sin(rad) * s.distance;
                  return (
                    <div
                      key={s.id}
                      style={{
                        left: `${s.x}%`,
                        top: `${s.y}%`,
                        width: `${s.size}px`,
                        height: `${s.size}px`,
                        backgroundColor: s.color,
                        boxShadow: `0 0 12px ${s.color}, 0 0 20px #ffffff`,
                        transform: `translate(${tx}px, ${ty}px)`,
                      }}
                      className="pointer-events-none absolute rounded-full z-50 animate-ping"
                    />
                  );
                })}

                {/* Locked Cooldown Overlay when 0/5 packs remaining */}
                {isOutOfPacks && phase === 'ready' && (
                  <div className="absolute inset-0 z-50 rounded-2xl bg-slate-950/88 backdrop-blur-md border-2 border-amber-400/50 p-5 flex flex-col items-center justify-center text-center gap-3 shadow-2xl">
                    <div className="w-14 h-14 rounded-2xl bg-amber-400/20 border border-amber-400/50 flex items-center justify-center text-amber-300">
                      <Clock className="w-8 h-8 animate-pulse" />
                    </div>
                    <div>
                      <span className="px-2.5 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/40 text-rose-300 text-[10px] font-extrabold uppercase tracking-wider">
                        0 / 5 Boosters Disponibles
                      </span>
                      <h3 className="font-display font-black text-xl text-white mt-1.5">
                        Recharge en cours...
                      </h3>
                      <p className="text-xs text-slate-300 mt-1">
                        Vos <strong>5 nouveaux boosters</strong> seront prêts dans :
                      </p>
                      <div className="mt-2 font-display font-black text-3xl text-amber-400 tracking-wider">
                        {countdownLabel}
                      </div>
                    </div>
                    {onSwitchToBinder && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onSwitchToBinder();
                        }}
                        className="mt-1 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-display font-black text-xs flex items-center gap-1.5 shadow-lg"
                      >
                        <BookOpen className="w-4 h-4" />
                        <span>Explorer mon Classeur</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Bottom Interactive Gesture Prompt */}
          <div className="shrink-0 pb-1 flex items-center gap-2 px-4 py-1.5 rounded-full bg-slate-900/90 border border-amber-400/40 text-amber-200 text-[11px] sm:text-xs font-bold shadow-[0_0_20px_rgba(251,191,36,0.15)]">
            {isOutOfPacks ? (
              <>
                <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span className="truncate">
                  Prochains 5 boosters disponibles dans {countdownLabel}
                </span>
              </>
            ) : (
              <>
                <Hand className="w-3.5 h-3.5 text-amber-400 animate-bounce shrink-0" />
                <span className="truncate">
                  {tearProgress === 0
                    ? 'Glissez de gauche à droite sur le booster pour le déchirer !'
                    : tearProgress < 82
                    ? `Continuez de glisser vers la droite ! (${tearProgress}%)`
                    : '✨ Explosion du booster !'}
                </span>
              </>
            )}
          </div>
        </div>
      )}

      {/* ==================== PHASE 3: TACTILE CARD-BY-CARD STACK REVEAL (100% 1-screen locked) ==================== */}
      {phase === 'stack' && currentPulled && (
        <div className="flex-1 min-h-0 w-full flex flex-col items-center justify-between overflow-hidden animate-fadeIn">
          {/* Top Progress & Rarity Bar */}
          <div className="shrink-0 flex flex-wrap items-center justify-center gap-2 pt-0.5">
            {isGodPack && (
              <div className="px-3 py-0.5 rounded-full bg-gradient-to-r from-amber-400 via-pink-500 to-purple-600 text-white font-black text-[11px] tracking-wider uppercase shadow-[0_0_16px_rgba(251,191,36,0.8)] animate-bounce flex items-center gap-1">
                <Crown className="w-3.5 h-3.5" /> GOD PACK !
              </div>
            )}
            <div className="flex items-center gap-1.5 bg-slate-900/90 border border-white/15 px-3 py-1 rounded-full">
              {pulledCards.map((_, idx) => {
                const isCurrent = idx === currentCardIndex;
                const isPast = idx < currentCardIndex;
                return (
                  <div
                    key={idx}
                    className={`h-2 rounded-full transition-all ${
                      isCurrent
                        ? 'w-6 bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.9)]'
                        : isPast
                        ? 'w-2 bg-emerald-400'
                        : 'w-2 bg-slate-700'
                    }`}
                  />
                );
              })}
              <span className="ml-1.5 text-[11px] font-bold text-slate-300">
                {currentCardIndex + 1}/{pulledCards.length}
              </span>
            </div>

            {!isCurrentCardFaceDown && (
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${
                  RARITY_CONFIG[currentPulled.card.rarity].colorClass
                }`}
              >
                {RARITY_CONFIG[currentPulled.card.rarity].stars}{' '}
                {RARITY_CONFIG[currentPulled.card.rarity].label}
              </span>
            )}
          </div>

          {/* Center Auto-Scaled 3D Card Stack Stage */}
          <div
            ref={stageViewportRef}
            className="flex-1 min-h-0 w-full flex items-center justify-center relative overflow-hidden"
          >
            <div
              style={{
                transform: `scale(${stackScale})`,
                transformOrigin: 'center center',
              }}
              className="shrink-0 relative w-[360px] h-[535px] flex items-center justify-center"
            >
              {/* Ambient Rarity Backlight Aura */}
              <div
                style={{
                  backgroundColor: RARITY_CONFIG[currentPulled.card.rarity].glowHex,
                }}
                className={`absolute w-80 h-96 rounded-full blur-3xl pointer-events-none transition-all duration-500 ${
                  isBigHitRarity(currentPulled.card.rarity)
                    ? 'opacity-65 scale-115 animate-pulse'
                    : 'opacity-25 scale-95'
                }`}
              />

              {/* Remaining Stack Depth Cards Underneath (Peek at next card as you drag!) */}
              {nextPulled && (
                <div
                  style={{
                    transform: `scale(${
                      0.95 + Math.min(0.05, Math.hypot(cardSwipeOffset.x, cardSwipeOffset.y) / 1800)
                    }) translateY(${
                      10 - Math.min(10, Math.hypot(cardSwipeOffset.x, cardSwipeOffset.y) / 15)
                    }px)`,
                    boxShadow: isBigHitRarity(nextPulled.card.rarity)
                      ? `0 0 40px ${RARITY_CONFIG[nextPulled.card.rarity].glowHex}`
                      : undefined,
                  }}
                  className="absolute z-10 pointer-events-none opacity-90 transition-transform duration-150 rounded-[18px]"
                >
                  <HoloCard
                    card={nextPulled.card}
                    size="lg"
                    interactive={false}
                    flipped={isBigHitRarity(nextPulled.card.rarity)}
                  />
                </div>
              )}

              {/* Current Active Top Card (Swipeable & 3D Flippable!) */}
              <div
                key={`stack-card-${currentCardIndex}`}
                onPointerDown={handleCardStackPointerDown}
                onPointerMove={handleCardStackPointerMove}
                onPointerUp={handleCardStackPointerUpOrCancel}
                onPointerCancel={handleCardStackPointerUpOrCancel}
                style={{
                  transform: isAnimatingOut
                    ? `translate(${exitDirection.x}px, ${exitDirection.y}px) rotate(${
                        exitDirection.x > 0 ? 22 : -22
                      }deg) scale(0.88)`
                    : `translate(${cardSwipeOffset.x}px, ${cardSwipeOffset.y}px) rotate(${
                        cardSwipeOffset.x * 0.045
                      }deg)`,
                  opacity: isAnimatingOut ? 0 : 1,
                  transition: isSwipingCard
                    ? 'none'
                    : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 230ms ease',
                }}
                className="relative z-20 touch-none cursor-grab active:cursor-grabbing select-none"
              >
                {/* Mystery Hit Floating Prompt when card is face-down */}
                {isCurrentCardFaceDown && (
                  <div className="absolute -top-3.5 inset-x-0 z-40 flex justify-center pointer-events-none">
                    <div className="px-3.5 py-1 rounded-full bg-gradient-to-r from-amber-300 via-pink-400 to-amber-300 text-slate-950 font-display font-black text-[11px] tracking-wider uppercase shadow-[0_0_25px_rgba(251,191,36,1)] animate-bounce border-2 border-white">
                      ✨ CARTE RARE — TOUCHEZ POUR RETOURNER ! ✨
                    </div>
                  </div>
                )}

                <HoloCard
                  card={currentPulled.card}
                  size="lg"
                  interactive={!isSwipingCard}
                  flipped={isCurrentCardFaceDown}
                  isNew={currentPulled.isNew && !isCurrentCardFaceDown}
                />
              </div>
            </div>
          </div>

          {/* Bottom Gesture Instruction */}
          <div className="shrink-0 pb-1 px-4 py-1.5 rounded-full bg-slate-900/85 border border-white/15 text-[11px] sm:text-xs font-bold text-amber-200 flex items-center gap-2 shadow-lg">
            <Hand className="w-3.5 h-3.5 text-amber-400 animate-pulse shrink-0" />
            <span className="truncate">
              {isCurrentCardFaceDown
                ? 'Touchez la carte dorée pour la retourner en 3D !'
                : currentCardIndex + 1 < pulledCards.length
                ? 'Glissez ou touchez la carte pour découvrir la suivante !'
                : 'Glissez ou touchez pour voir le résumé des 5 cartes !'}
            </span>
          </div>
        </div>
      )}

      {/* ==================== PHASE 4: PACK SUMMARY (100% 1-screen locked) ==================== */}
      {phase === 'summary' && (
        <div className="flex-1 min-h-0 w-full flex flex-col items-center justify-between overflow-hidden animate-fadeIn">
          {/* Compact Header */}
          <div className="shrink-0 text-center pt-0.5">
            <div className="inline-flex items-center gap-2">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/40 text-amber-300 text-[10px] font-extrabold">
                <Flame className="w-3 h-3" /> TIRAGE TERMINÉ
              </span>
              <h2 className="font-display font-black text-base sm:text-xl text-white">
                Vos 5 Cartes Obtenues
              </h2>
            </div>
            <p className="text-[10px] sm:text-xs text-slate-400">
              Touchez une carte pour l’inspecter en 3D plein écran
            </p>
          </div>

          {/* Auto-Scaled 5-Card Showcase Stage: Strictly 3 on top row + 2 on bottom row */}
          <div
            ref={stageViewportRef}
            className="flex-1 min-h-0 w-full flex items-center justify-center relative overflow-hidden"
          >
            <div
              style={{
                transform: `scale(${summaryScale})`,
                transformOrigin: 'center center',
              }}
              className="shrink-0 w-[924px] h-[908px] flex flex-col items-center justify-center gap-4"
            >
              {/* Top Row: First 3 Cards Side-by-Side */}
              <div className="flex flex-row items-center justify-center gap-4 shrink-0">
                {pulledCards.slice(0, 3).map((item, idx) => (
                  <div
                    key={`top-${item.card.id}-${idx}`}
                    className="shrink-0 flex flex-col items-center group"
                  >
                    <HoloCard
                      card={item.card}
                      size="md"
                      interactive={true}
                      isNew={item.isNew}
                      onClick={() => onInspectCard(item.card)}
                    />
                  </div>
                ))}
              </div>

              {/* Bottom Row: Last 2 Cards Side-by-Side */}
              <div className="flex flex-row items-center justify-center gap-6 shrink-0">
                {pulledCards.slice(3, 5).map((item, idx) => (
                  <div
                    key={`bot-${item.card.id}-${idx}`}
                    className="shrink-0 flex flex-col items-center group"
                  >
                    <HoloCard
                      card={item.card}
                      size="md"
                      interactive={true}
                      isNew={item.isNew}
                      onClick={() => onInspectCard(item.card)}
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Bottom Action Button */}
          <div className="shrink-0 pb-1 flex items-center justify-center gap-2">
            {isOutOfPacks ? (
              <button
                onClick={onSwitchToBinder || resetForNextBooster}
                className="px-5 py-2.5 rounded-2xl bg-slate-800 border border-amber-400/50 text-amber-300 font-display font-black text-xs sm:text-sm shadow-lg flex items-center gap-2"
              >
                <Clock className="w-4 h-4 text-amber-400" />
                <span>0/5 Boosters (Reset dans {countdownLabel}) • Voir le Classeur</span>
              </button>
            ) : (
              <button
                onClick={resetForNextBooster}
                className="px-6 py-2.5 rounded-2xl bg-gradient-to-r from-amber-400 via-orange-500 to-pink-500 text-slate-950 font-display font-black text-xs sm:text-sm shadow-[0_0_25px_rgba(251,191,36,0.45)] hover:brightness-110 active:scale-95 transition flex items-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Choisir un Nouveau Booster ({packsRemaining}/5 restants)</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
