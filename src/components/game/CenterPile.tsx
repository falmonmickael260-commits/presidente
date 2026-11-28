'use client';

import { motion } from 'framer-motion';
import type { PlayedSet } from '@/game/types';
import { PlayingCard } from '@/components/card/PlayingCard';
import { CARD_RATIO } from '@/components/card/geometry';
import { anchorKeys, useAnchors } from './Anchors';
import { combinedOffset } from './pileLayout';

interface CenterPileProps {
  /** Poses affichées : la couche d'animation décide de leur durée de vie. */
  sets: PlayedSet[];
  cardWidth: number;
  /** Non nul pendant le balayage du pli vers son gagnant. */
  sweepWinnerId: string | null;
  reducedMotion: boolean;
}


/**
 * Le pli au centre de la table.
 *
 * Les positions utilisées ici sont exactement celles visées par les cartes en
 * vol : une carte qui atterrit ne bouge donc jamais d'un pixel au moment de son
 * intégration au pli.
 */
export function CenterPile({
  sets,
  cardWidth,
  reducedMotion,
}: CenterPileProps) {
  const { bind } = useAnchors();
  const topSetId = sets[sets.length - 1]?.id;

  return (
    <div className="pointer-events-none relative" style={{width: cardWidth * 2.9, height: cardWidth / CARD_RATIO * 1.5}}>
      {/* Ancre unique : centre exact de la table (arrivée des poses, départ de la distribution). */}
      <div ref={bind(anchorKeys.pile)} className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-1 w-1" />
      <div ref={bind(anchorKeys.deck)} className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-1 w-1" />

      {/* Zone d'accueil : creux lumineux qui signale où atterrissent les cartes. */}
      <motion.div
        className="absolute inset-0 rounded-[28px] border border-white/5"
        style={{
          width: cardWidth * 2.9,
          height: (cardWidth / 0.714) * 1.5,
          background:
            'radial-gradient(ellipse at 50% 45%, rgba(0,0,0,0.34), rgba(0,0,0,0.05) 62%, transparent 76%)',
          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.05)',
        }}
        animate={{ opacity: sets.length > 0 ? 0.85 : 0.5 }}
        transition={{ duration: 0.4 }}
      />

        {sets.map((set) =>
          set.cards.map((card, index) => {
            const offset = combinedOffset(
              set.id,
              set.order,
              index,
              set.cards.length,
              cardWidth,
            );
            const isTop = set.id === topSetId;
            return (
              <motion.div
                key={`${set.id}:${card.id}`}
                className="absolute will-animate"
                style={{ left: '50%', top: '50%', marginLeft: -cardWidth/2, marginTop: -cardWidth/CARD_RATIO/2, zIndex: 10 + set.order * 4 + index }}
                initial={reducedMotion ? false : {x: offset.dx, y: offset.dy, rotate: offset.rotate, scale: 0.94, opacity: 0}}
                animate={{ x: offset.dx, y: offset.dy, rotate: offset.rotate, scale: 1, opacity: 1 }}
                transition={{duration: reducedMotion ? 0 : 0.16, ease: 'easeOut'}}
              >
                <PlayingCard
                  card={card}
                  width={cardWidth}
                  elevation="rest"
                  style={
                    isTop
                      ? {
                          boxShadow:
                            '0 2px 5px rgba(0,0,0,0.35), 0 22px 40px -16px rgba(0,0,0,0.7)',
                        }
                      : undefined
                  }
                />
              </motion.div>
            );
          }),
        )}
    </div>
  );
}
