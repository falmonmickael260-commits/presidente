'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { parseCardId, rankName } from '@/game/cards';
import type { Card, PlayedSet, Rank, StampedEvent } from '@/game/types';
import type { PlayerView } from '@/game/view';
import { haptic } from '@/lib/haptics';
import { sound } from '@/lib/sound';
import { anchorKeys, type Anchor } from '@/components/game/Anchors';
import type { Flight } from '@/components/game/FlightLayer';

export interface CarreMoment {
  playerId: string;
  rank: Rank;
  token: number;
}

export interface Notice {
  id: number;
  text: string;
  tone: 'neutral' | 'good' | 'warn';
}

interface DirectorOptions {
  view: PlayerView | null;
  events: StampedEvent[];
  consumeEvents: (upToSeq: number) => void;
  readAnchor: (key: string) => Anchor | null;
  reducedMotion: boolean;
  pileCardWidth: number;
  handCardWidth: number;
  /**
   * Le flux d'événements est coupé (mode secours) : plus rien n'annonce la
   * fermeture d'un pli, c'est donc la vue serveur qui fait autorité sur ce
   * qui reste visible au centre.
   */
  authoritativePile?: boolean;
}

export interface Director {
  flights: Flight[];
  onLanded: (id: string) => void;
  /** Poses effectivement arrivées sur la table (et non ce que dit le serveur).
   *  Le serveur ferme un pli dès le carré posé : c'est le client qui décide
   *  quand les cartes quittent la table, une fois le moment joué. */
  tableSets: PlayedSet[];
  /** Renseigné pendant le balayage du pli vers le gagnant. */
  sweepWinnerId: string | null;
  carre: CarreMoment | null;
  notices: Notice[];
  /** Incrémenté à chaque distribution : déclenche l'entrée animée de la main. */
  dealToken: number;
  /** Incrémenté à chaque pose : déclenche le micro-zoom sur le centre de la table. */
  focusToken: number;
  lastTrickWinnerId: string | null;
  noteLaunch: (cardId: string, anchor: Anchor) => void;
  /** Affiche un message ponctuel dans le fil d'événements (ex. un coup refusé). */
  pushNotice: (text: string, tone?: Notice['tone']) => void;
}


let noticeId = 0;

export function useDirector({
  view,
  events,
  consumeEvents,
  readAnchor,
  reducedMotion,
  pileCardWidth,
}: DirectorOptions): Director {
  const [flights, setFlights] = useState<Flight[]>([]);
  const tableSets = view?.pile ?? [];
  const sweepWinnerId = null;
  const [carre, setCarre] = useState<CarreMoment | null>(null);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [dealToken, setDealToken] = useState(0);
  const [focusToken, setFocusToken] = useState(0);
  const [lastTrickWinnerId, setLastTrickWinnerId] = useState<string | null>(null);

  const flightSet = useRef(new Map<string, string>());
  const handledSeq = useRef(0);
  const viewRef = useRef(view);
  viewRef.current = view;

  const noteLaunch = useCallback((_cardId: string, _anchor: Anchor) => {}, []);

  const pushNotice = useCallback((text: string, tone: Notice['tone'] = 'neutral') => {
    const notice: Notice = { id: ++noticeId, text, tone };
    setNotices((current) => [...current.slice(-3), notice]);
    setTimeout(() => {
      setNotices((current) => current.filter((n) => n.id !== notice.id));
    }, 3400);
  }, []);

  const onLanded = useCallback((flightId: string) => {
    flightSet.current.delete(flightId);
    setFlights(current => current.filter(f => f.id !== flightId));
  }, []);

  /* -------------------------------------------------------------- */
  /* Traduction des événements serveur en mouvements                 */
  /* -------------------------------------------------------------- */

  useEffect(() => {
    if (events.length === 0) return;
    const fresh = events.filter((e) => e.seq > handledSeq.current);
    if (fresh.length === 0) return;
    handledSeq.current = fresh[fresh.length - 1].seq;
    const consumeTo = handledSeq.current;

    // On attend une frame avant de lire les positions : au montage de la table,
    // la mise en page n'est pas encore stabilisée et les sièges seraient lus
    // au mauvais endroit — les cartes partiraient alors de nulle part.
    requestAnimationFrame(() => {
      const current = viewRef.current;
      const created: Flight[] = [];

      for (const { seq, event } of fresh) {
        switch (event.type) {
          case 'deal': {
            setDealToken((token) => token + 1);
            flightSet.current.clear();
            setFlights([]);
            const deck = readAnchor(anchorKeys.deck);
            if (!deck || reducedMotion || !current) break;

            let index = 0;
            const total = Object.values(event.perPlayer).reduce((a, b) => a + b, 0);
            const step = Math.min(0.055, 2.2 / Math.max(total, 1));
            const maxCards = Math.max(...Object.values(event.perPlayer));

            for (let round = 0; round < maxCards; round++) {
              for (const player of current.players) {
                if ((event.perPlayer[player.id] ?? 0) <= round) continue;
                index++;
                if (player.id === current.youId) continue;
                const seat = readAnchor(anchorKeys.seat(player.id));
                if (!seat) continue;
                const id = `deal:${seq}:${player.id}:${round}`;
                flightSet.current.set(id, `deal:${seq}`);
                created.push({
                  id,
                  card: null,
                  fromX: deck.x,
                  fromY: deck.y,
                  fromWidth: pileCardWidth * 0.52,
                  toX: seat.x,
                  toY: seat.y,
                  toWidth: pileCardWidth * 0.44,
                  rotateFrom: 0,
                  rotateTo: (Math.random() - 0.5) * 40,
                  delay: index * step,
                  duration: 0.42,
                  arc: 40,
                  bounce: false,
                });
                if (index % 3 === 0) sound().play('deal', { delay: index * step });
              }
            }
            break;
          }

          case 'play': {
            // Les cartes posées sont rendues uniquement à partir de view.pile.
            // Le réseau et les animations ne peuvent plus réordonner les poses.
            setFocusToken(token => token + 1);
            sound().play('flick');
            sound().play('land', {delay: 0.12});
            if (event.isQueenOpening) pushNotice('Dame de pique — la partie commence', 'good');
            break;
          }

          case 'exchange_transfer': {
            const involved =
              current?.youId === event.fromId || current?.youId === event.toId;
            if (involved) {
              const other = current?.players.find(
                (p) => p.id === (current.youId === event.fromId ? event.toId : event.fromId),
              );
              pushNotice(
                current?.youId === event.toId
                  ? `Vous recevez ${event.count} carte${event.count > 1 ? 's' : ''} de ${other?.name ?? 'votre adversaire'}`
                  : `Vous donnez ${event.count} carte${event.count > 1 ? 's' : ''} à ${other?.name ?? 'votre adversaire'}`,
                'good',
              );
            }

            const from = readAnchor(anchorKeys.seat(event.fromId));
            const to = readAnchor(anchorKeys.seat(event.toId));
            if (!from || !to || reducedMotion) break;

            // Les cartes ne sont montrées face visible qu'au donneur et au receveur.
            const faces = (event.cardIds ?? [])
              .map((id) => parseCardId(id))
              .filter((c): c is Card => c !== null);

            for (let i = 0; i < event.count; i++) {
              const id = `swap:${seq}:${i}`;
              flightSet.current.set(id, `swap:${seq}`);
              const face = faces[i] ?? null;
              const width = face ? pileCardWidth * 0.86 : pileCardWidth * 0.6;
              created.push({
                id,
                card: face,
                fromX: from.x,
                fromY: from.y,
                fromWidth: width,
                toX: to.x,
                toY: to.y,
                toWidth: width,
                rotateFrom: -20,
                rotateTo: 20,
                delay: i * 0.16,
                duration: 0.78,
                arc: 130,
                bounce: false,
              });
              sound().play('flick', { delay: i * 0.16 });
            }
            break;
          }

          case 'carre':
            setCarre({ playerId: event.playerId, rank: event.rank, token: seq });
            sound().play('carre');
            haptic('success');
            break;

          case 'trick_won': {
            setLastTrickWinnerId(event.playerId);
            break;
          }

          case 'pass':
            sound().play('pass');
            break;

          case 'skipped': {
            if (event.playerId === current?.youId) {
              pushNotice(`Tour sauté — pas de ${rankName(event.rank)} à reposer`, 'warn');
            } else {
              const name =
                current?.players.find((p) => p.id === event.playerId)?.name ?? 'Un joueur';
              pushNotice(`${name} saute son tour`, 'neutral');
            }
            sound().play('pass');
            break;
          }

          case 'timeout':
            if (event.playerId === current?.youId) {
              pushNotice('Temps écoulé — coup joué automatiquement', 'warn');
            }
            break;

          case 'player_finished': {
            const name =
              current?.players.find((p) => p.id === event.playerId)?.name ?? 'Un joueur';
            pushNotice(
              event.position === 0 ? `${name} est Président 👑` : `${name} a terminé`,
              event.position === 0 ? 'good' : 'neutral',
            );
            sound().play('finish');
            break;
          }

          case 'turn':
            if (event.playerId === current?.youId) sound().play('turn');
            break;

          case 'round_end':
            sound().play('victory');
            break;

          default:
            break;
        }
      }

      if (created.length > 0) setFlights((currentFlights) => [...currentFlights, ...created]);
      consumeEvents(consumeTo);
    });
  }, [
    events,
    consumeEvents,
    readAnchor,
    reducedMotion,
    pileCardWidth,
    pushNotice,
  ]);

  // Aucune animation de distribution ou d'échange ne survit à une manche.
  useEffect(() => {
    flightSet.current.clear();
    setFlights([]);
    setCarre(null);
  }, [view?.roundNumber]);

  return {
    flights,
    onLanded,
    tableSets,
    sweepWinnerId,
    carre,
    notices,
    dealToken,
    focusToken,
    lastTrickWinnerId,
    noteLaunch,
    pushNotice,
  };
}
