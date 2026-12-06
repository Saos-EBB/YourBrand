import { RealtimeHub, type RealtimeServer, type RealtimeSocket as Socket } from '../../../common/realtime/realtime.hub'
import { OnEvent } from '@nestjs/event-emitter'
import { JwtService } from '@nestjs/jwt'
import { InjectDataSource } from '@nestjs/typeorm'
import { DataSource } from 'typeorm'
import { Inject, Injectable, OnModuleInit } from '@nestjs/common'
import Redis from 'ioredis'
import { REDIS_CLIENT } from '../../../common/redis/redis.constants'
import { userStatusCached } from '../../../common/guards/jwt-verify.helper'
import { AppEvents } from '../../shared/events/app-events'
import type { BeefGameStateUpdateEvent, BeefGameFinishedEvent, BeefGameGoEvent, BeefGameBoardUpdateEvent } from '../../shared/events/app-events'
import { BeefGameService } from './beef-game.service'
import { redactMastermindBoard } from './games/mastermind.handler'
import { BeefStatus } from './entities/beef.entity'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// WebSocket unter /ws/hidden-beef (RealtimeHub)
@Injectable()
export class HiddenBeefGateway implements OnModuleInit {
  server!: RealtimeServer

  constructor(
    private readonly beefGameService: BeefGameService,
    private readonly jwtService: JwtService,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    @Inject(REDIS_CLIENT)
    private readonly redis: Redis,
    private readonly hub?: RealtimeHub,
  ) {}

  onModuleInit(): void {
    if (!this.hub) return
    this.server = this.hub.namespace('/hidden-beef', {
      onConnection: (c) => this.handleConnection(c),
      events: {
        join_beef: (c, d) => this.handleJoin(c, d),
        leave_beef: (c, d) => this.handleLeave(c, d),
        'game:reaction_ready': (c, d) => this.handleReactionReady(c, d),
        'game:reaction_click': (c, d) => this.handleReactionClick(c, d),
      },
    })
  }

  private extractUserId(client: Socket): string | null {
    try {
      // Nur auth oder Header, nicht query (Token in der URL landet in Logs)
      const header = client.handshake.headers?.authorization
      const token = client.handshake.auth?.token ?? (header?.startsWith('Bearer ') ? header.slice(7) : undefined)
      if (typeof token !== 'string') return null
      const payload = this.jwtService.verify<{ sub: string }>(token)
      return payload.sub
    } catch {
      return null
    }
  }

  async handleConnection(client: Socket) {
    const userId = this.extractUserId(client)
    if (!userId) { client.disconnect(); return }

    // Wie JwtGuard: geloeschte und gesperrte User kommen nicht rein
    if (await userStatusCached(userId, this.redis, this.dataSource) !== 'ok') { client.disconnect(); return }

    client.data.userId = userId
  }

  // Nur Raeume echter, freigegebener Beefs; den eigenen Beef duerfen die Beteiligten schon vor der Freigabe sehen
  async handleJoin(client: Socket, beefId: string) {
    const userId = client.data.userId as string
    if (!userId || typeof beefId !== 'string' || !UUID_RE.test(beefId)) return
    const [beef] = await this.dataSource.query<{ status: string; initiator_id: string; target_id: string }[]>(
      'SELECT status, initiator_id, target_id FROM beefs WHERE id = $1',
      [beefId],
    )
    if (!beef) return
    const isParticipant = beef.initiator_id === userId || beef.target_id === userId
    if (beef.status === BeefStatus.PENDING_APPROVAL && !isParticipant) return
    client.join(`beef:${beefId}`)
  }

  handleLeave(client: Socket, beefId: string) {
    if (typeof beefId !== 'string') return
    client.leave(`beef:${beefId}`)
  }

  // Reaction: component mounted and listener registered — mark this player ready-for-go
  async handleReactionReady(
    client: Socket,
    payload: { beefId: string },
  ) {
    const userId = client.data.userId as string
    if (!userId || !payload?.beefId) return
    await this.beefGameService.markReactionReady(payload.beefId, userId)
  }

  // Reaction: click event — userId resolved from authenticated socket, never from payload
  async handleReactionClick(
    client: Socket,
    payload: { beefId: string },
  ) {
    const userId = client.data.userId as string
    if (!userId || !payload?.beefId) return
    await this.beefGameService.applyReactionClick(payload.beefId, userId, Date.now())
  }

  @OnEvent(AppEvents.beefVote)
  onVote(payload: { beefId: string; initiatorCoins: number; targetCoins: number; totalVotes: number }) {
    this.server.to(`beef:${payload.beefId}`).emit('beef:vote_update', {
      initiator_coins: payload.initiatorCoins,
      target_coins: payload.targetCoins,
      total_votes: payload.totalVotes,
    })
  }

  @OnEvent(AppEvents.beefComment)
  onComment(payload: { beefId: string; comment: any }) {
    this.server.to(`beef:${payload.beefId}`).emit('beef:comment_new', payload.comment)
  }

  @OnEvent(AppEvents.beefClosed)
  onClosed(payload: { beefId: string; winnerId: string | null }) {
    this.server.to(`beef:${payload.beefId}`).emit('beef:closed', { winner_id: payload.winnerId })
  }

  @OnEvent(AppEvents.beefGameStateUpdate)
  onGameStateUpdate(payload: BeefGameStateUpdateEvent) {
    this.server.to(`beef:${payload.beefId}`).emit('game:state_update', {
      state: payload.state,
      game_type: payload.gameType,
      initiator_ready: payload.initiatorReady,
      target_ready: payload.targetReady,
    })
  }

  @OnEvent(AppEvents.beefGameGo)
  onGameGo(payload: BeefGameGoEvent) {
    this.server.to(`beef:${payload.beefId}`).emit('game:go', { sent_at: payload.sentAt })
  }

  @OnEvent(AppEvents.beefGameBoardUpdate)
  onGameBoardUpdate(payload: BeefGameBoardUpdateEvent) {
    if (payload.gameType !== 'mastermind') {
      this.server.to(`beef:${payload.beefId}`).emit('game:board_update', {
        game_type: payload.gameType,
        ...payload.board,
      })
      return
    }

    // Mastermind: emit role-specific payloads so each player cannot see the
    // opponent's guess rows or pin feedback over the wire. Drei Sichten: Initiator, Ziel, Zuschauer.
    const { initiatorId, targetId, board, finished } = payload
    const view = (uid: string | undefined) =>
      ({ game_type: 'mastermind', ...redactMastermindBoard(board, uid, initiatorId!, targetId!, finished) })
    this.server.in(`beef:${payload.beefId}`).emitPerUser(
      'game:board_update',
      { [initiatorId!]: view(initiatorId), [targetId!]: view(targetId) },
      view(undefined),
    )
  }

  @OnEvent(AppEvents.beefGameFinished)
  onGameFinished(payload: BeefGameFinishedEvent) {
    this.server.to(`beef:${payload.beefId}`).emit('game:finished', { winner_id: payload.winnerId })
  }
}
