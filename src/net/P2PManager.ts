import type {
  GameEvent,
  GameSnapshot,
  LobbyState,
  MapId,
  PlayerInput,
  RtcSignalPayload,
  WeaponType,
} from '../../shared/types';
import type { WireSnapshot } from '../../shared/snapshotCodec';

export interface P2PManagerCallbacks {
  onSignalSend: (targetId: string, signal: RtcSignalPayload) => void;
  onReadyChange: (ready: boolean) => void;
  onGuestChannelOpen?: () => void;
  onPeerInput: (peerId: string, input: PlayerInput) => void;
  onPeerPlayAgain: (peerId: string) => void;
  onPeerVoteMap?: (peerId: string, map: MapId) => void;
  onPeerDojoSpawn?: (peerId: string, weapon: WeaponType) => void;
  onPeerPlazaInteract?: (peerId: string) => void;
  onSnapshot: (snapshot: WireSnapshot | GameSnapshot) => void;
  onEvents: (events: GameEvent[]) => void;
  onHostBye: () => void;
  onPing: (pingMs: number) => void;
}

type UnreliableWireMessage =
  | { t: 'in'; d: PlayerInput }
  | { t: 'snap'; d: WireSnapshot | GameSnapshot }
  | { t: 'ping'; ts: number }
  | { t: 'pong'; ts: number };

type ReliableWireMessage =
  | { t: 'ev'; d: GameEvent[] }
  | { t: 'again' }
  | { t: 'bye' }
  | { t: 'vote'; map: MapId }
  | { t: 'dojo'; weapon: WeaponType }
  | { t: 'plaza' };

interface PeerLink {
  peerId: string;
  role: 'host-to-guest' | 'guest-to-host';
  pc: RTCPeerConnection;
  unreliable: RTCDataChannel | null;
  reliable: RTCDataChannel | null;
  remoteDescriptionSet: boolean;
  pendingIce: RTCIceCandidateInit[];
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    {
      urls: [
        'stun:stun.l.google.com:19302',
        'stun:stun1.l.google.com:19302',
        'stun:stun2.l.google.com:19302',
        'stun:stun.cloudflare.com:3478',
      ],
    },
  ],
};

const PING_INTERVAL_MS = 1000;
const LOBBY_RETRY_MS = 4000;
const UNRELIABLE_MAX_BUFFER = 65536;
const INPUT_MAX_BUFFER = 32768;
const RTT_WINDOW_SIZE = 5;

export class P2PManager {
  private readonly callbacks: P2PManagerCallbacks;
  private readonly peers = new Map<string, PeerLink>();
  private readonly earlyIceByPeer = new Map<string, RTCIceCandidateInit[]>();
  private readonly retriedGuests = new Set<string>();
  private readonly retryTimers = new Map<string, number>();

  private localPlayerId: string | null = null;
  private hostId: string | null = null;
  private isHost = false;
  private lastReportedReady = false;

  private pingTimer: number | null = null;
  private smoothedRttMs: number | null = null;
  private readonly rttSamples: number[] = [];
  private disposed = false;

  constructor(callbacks: P2PManagerCallbacks) {
    this.callbacks = callbacks;
  }

  syncLobby(lobby: LobbyState, localPlayerId: string): void {
    if (this.disposed || typeof RTCPeerConnection === 'undefined') {
      return;
    }

    this.localPlayerId = localPlayerId;
    this.hostId = lobby.hostId;
    this.isHost = localPlayerId === lobby.hostId;

    if (this.isHost) {
      this.stopGuestPingLoop();
      if (this.lastReportedReady) {
        this.lastReportedReady = false;
        this.callbacks.onReadyChange(false);
      }

      const activeGuests = new Set(
        lobby.players.filter((p) => p.id !== localPlayerId).map((p) => p.id)
      );

      for (const [peerId, link] of this.peers.entries()) {
        if (!activeGuests.has(peerId) || link.role !== 'host-to-guest') {
          this.closePeer(peerId);
          if (!activeGuests.has(peerId)) {
            this.retriedGuests.delete(peerId);
          }
        }
      }

      for (const guestId of activeGuests) {
        if (!this.peers.has(guestId)) {
          void this.initiateHostOffer(guestId);
        }
      }
      return;
    }

    // Guest: keep only connection to current host
    for (const [peerId, link] of this.peers.entries()) {
      if (peerId !== lobby.hostId || link.role !== 'guest-to-host') {
        this.closePeer(peerId);
      }
    }
    this.updateGuestReadyState();
  }

  async handleSignal(fromId: string, signal: RtcSignalPayload): Promise<void> {
    if (this.disposed || typeof RTCPeerConnection === 'undefined') {
      return;
    }

    if (signal.kind === 'offer') {
      if (this.isHost || !this.hostId || fromId !== this.hostId) {
        return;
      }
      this.closePeer(fromId);

      const pc = new RTCPeerConnection(RTC_CONFIG);
      const link: PeerLink = {
        peerId: fromId,
        role: 'guest-to-host',
        pc,
        unreliable: null,
        reliable: null,
        remoteDescriptionSet: false,
        pendingIce: this.earlyIceByPeer.get(fromId) ?? [],
      };
      this.earlyIceByPeer.delete(fromId);
      this.peers.set(fromId, link);

      this.wirePeerConnectionEvents(link);
      pc.ondatachannel = (ev) => {
        if (this.disposed || this.peers.get(fromId)?.pc !== pc) return;
        this.attachGuestChannel(link, ev.channel);
      };

      try {
        await pc.setRemoteDescription({ type: 'offer', sdp: signal.sdp });
        if (this.disposed || this.peers.get(fromId)?.pc !== pc) return;
        link.remoteDescriptionSet = true;
        await this.flushPendingIce(link);

        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        if (this.disposed || this.peers.get(fromId)?.pc !== pc) return;

        if (answer.sdp) {
          this.callbacks.onSignalSend(fromId, { kind: 'answer', sdp: answer.sdp });
        }
      } catch {
        if (this.peers.get(fromId)?.pc === pc) {
          this.closePeer(fromId);
          this.updateGuestReadyState();
        }
      }
      return;
    }

    if (signal.kind === 'answer') {
      const link = this.peers.get(fromId);
      if (!link || link.role !== 'host-to-guest' || link.pc.signalingState !== 'have-local-offer') {
        return;
      }
      try {
        await link.pc.setRemoteDescription({ type: 'answer', sdp: signal.sdp });
        if (this.disposed || this.peers.get(fromId)?.pc !== link.pc) return;
        link.remoteDescriptionSet = true;
        await this.flushPendingIce(link);
      } catch {
        // Ignore transient answer mismatch
      }
      return;
    }

    if (signal.kind === 'ice') {
      const candidateInit: RTCIceCandidateInit = {
        candidate: signal.candidate.candidate,
        sdpMid: signal.candidate.sdpMid ?? undefined,
        sdpMLineIndex: signal.candidate.sdpMLineIndex ?? undefined,
        usernameFragment: signal.candidate.usernameFragment ?? undefined,
      };
      const link = this.peers.get(fromId);
      if (!link) {
        const list = this.earlyIceByPeer.get(fromId) ?? [];
        if (list.length < 40) {
          list.push(candidateInit);
          this.earlyIceByPeer.set(fromId, list);
        }
        return;
      }
      if (!link.remoteDescriptionSet) {
        if (link.pendingIce.length < 40) {
          link.pendingIce.push(candidateInit);
        }
        return;
      }
      try {
        await link.pc.addIceCandidate(candidateInit);
      } catch {
        // Ignore invalid/late ICE candidate
      }
    }
  }

  sendInputToHost(input: PlayerInput): void {
    if (this.disposed || this.isHost || !this.hostId) return;
    const link = this.peers.get(this.hostId);
    const ch = link?.unreliable;
    if (!ch || ch.readyState !== 'open' || ch.bufferedAmount > INPUT_MAX_BUFFER) return;
    try {
      ch.send(JSON.stringify({ t: 'in', d: input } satisfies UnreliableWireMessage));
    } catch {
      // ignore closed channel race
    }
  }

  sendPlayAgainToHost(): void {
    this.sendReliableToHost({ t: 'again' });
  }

  sendVoteMapToHost(map: MapId): void {
    this.sendReliableToHost({ t: 'vote', map });
  }

  sendDojoSpawnToHost(weapon: WeaponType): void {
    this.sendReliableToHost({ t: 'dojo', weapon });
  }

  sendPlazaInteractToHost(): void {
    this.sendReliableToHost({ t: 'plaza' });
  }

  private sendReliableToHost(msg: ReliableWireMessage): void {
    if (this.disposed || this.isHost || !this.hostId) return;
    const link = this.peers.get(this.hostId);
    const ch = link?.reliable;
    if (!ch || ch.readyState !== 'open') return;
    try {
      ch.send(JSON.stringify(msg));
    } catch {
      // ignore
    }
  }

  broadcastSnapshot(snapshot: WireSnapshot | GameSnapshot): void {
    if (this.disposed || !this.isHost || this.peers.size === 0) return;
    const payload = JSON.stringify({ t: 'snap', d: snapshot } satisfies UnreliableWireMessage);
    for (const link of this.peers.values()) {
      const ch = link.unreliable;
      if (!ch || ch.readyState !== 'open' || ch.bufferedAmount > UNRELIABLE_MAX_BUFFER) continue;
      try {
        ch.send(payload);
      } catch {
        // ignore closed channel
      }
    }
  }

  broadcastEvents(events: GameEvent[]): void {
    if (this.disposed || !this.isHost || events.length === 0 || this.peers.size === 0) return;
    const payload = JSON.stringify({ t: 'ev', d: events } satisfies ReliableWireMessage);
    for (const link of this.peers.values()) {
      const ch = link.reliable;
      if (!ch || ch.readyState !== 'open') continue;
      try {
        ch.send(payload);
      } catch {
        // ignore
      }
    }
  }

  broadcastHostBye(): void {
    if (this.disposed || !this.isHost || this.peers.size === 0) return;
    const payload = JSON.stringify({ t: 'bye' } satisfies ReliableWireMessage);
    for (const link of this.peers.values()) {
      const ch = link.reliable;
      if (!ch || ch.readyState !== 'open') continue;
      try {
        ch.send(payload);
      } catch {
        // ignore
      }
    }
  }

  getLastPingMs(): number | null {
    return this.smoothedRttMs !== null ? Math.round(this.smoothedRttMs) : null;
  }

  pingNow(): void {
    this.sendGuestPing();
  }

  isGuestReady(): boolean {
    if (this.isHost || !this.hostId) return false;
    const link = this.peers.get(this.hostId);
    return (
      link?.unreliable?.readyState === 'open' && link?.reliable?.readyState === 'open'
    );
  }

  closeAll(): void {
    this.stopGuestPingLoop();
    for (const timer of this.retryTimers.values()) {
      window.clearTimeout(timer);
    }
    this.retryTimers.clear();
    this.retriedGuests.clear();
    for (const peerId of [...this.peers.keys()]) {
      this.closePeer(peerId);
    }
    this.earlyIceByPeer.clear();
    this.hostId = null;
    this.localPlayerId = null;
    this.isHost = false;
    if (this.lastReportedReady) {
      this.lastReportedReady = false;
      this.callbacks.onReadyChange(false);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.closeAll();
  }

  private async initiateHostOffer(guestId: string): Promise<void> {
    if (this.disposed || !this.isHost) return;
    const pc = new RTCPeerConnection(RTC_CONFIG);
    const unreliable = pc.createDataChannel('unreliable', {
      ordered: false,
      maxRetransmits: 0,
    });
    const reliable = pc.createDataChannel('reliable', {
      ordered: true,
    });

    const link: PeerLink = {
      peerId: guestId,
      role: 'host-to-guest',
      pc,
      unreliable,
      reliable,
      remoteDescriptionSet: false,
      pendingIce: this.earlyIceByPeer.get(guestId) ?? [],
    };
    this.earlyIceByPeer.delete(guestId);
    this.peers.set(guestId, link);

    this.wirePeerConnectionEvents(link);
    this.wireHostChannels(link, unreliable, reliable);

    if (!this.retriedGuests.has(guestId)) {
      const retryTimer = window.setTimeout(() => {
        this.retryTimers.delete(guestId);
        if (this.disposed || !this.isHost || this.retriedGuests.has(guestId)) return;
        const current = this.peers.get(guestId);
        if (!current || current.pc !== pc) return;
        const anyOpen =
          current.unreliable?.readyState === 'open' ||
          current.reliable?.readyState === 'open';
        if (!anyOpen) {
          this.retriedGuests.add(guestId);
          this.closePeer(guestId);
          void this.initiateHostOffer(guestId);
        }
      }, LOBBY_RETRY_MS);
      this.retryTimers.set(guestId, retryTimer);
    }

    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      if (this.disposed || this.peers.get(guestId)?.pc !== pc) return;
      if (offer.sdp) {
        this.callbacks.onSignalSend(guestId, { kind: 'offer', sdp: offer.sdp });
      }
    } catch {
      if (this.peers.get(guestId)?.pc === pc) {
        this.closePeer(guestId);
      }
    }
  }

  private wirePeerConnectionEvents(link: PeerLink): void {
    const { pc, peerId } = link;
    pc.onicecandidate = (ev) => {
      if (this.disposed || this.peers.get(peerId)?.pc !== pc || !ev.candidate) return;
      const json = ev.candidate.toJSON();
      this.callbacks.onSignalSend(peerId, {
        kind: 'ice',
        candidate: {
          candidate: json.candidate,
          sdpMid: json.sdpMid ?? null,
          sdpMLineIndex: json.sdpMLineIndex ?? null,
          usernameFragment: json.usernameFragment ?? null,
        },
      });
    };

    pc.onconnectionstatechange = () => {
      if (this.disposed || this.peers.get(peerId)?.pc !== pc) return;
      if (
        pc.connectionState === 'failed' ||
        pc.connectionState === 'closed' ||
        pc.connectionState === 'disconnected'
      ) {
        if (link.role === 'guest-to-host') {
          this.updateGuestReadyState();
        }
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          this.closePeer(peerId);
        }
      }
    };
  }

  private wireHostChannels(
    link: PeerLink,
    unreliable: RTCDataChannel,
    reliable: RTCDataChannel
  ): void {
    const clearRetry = (): void => {
      const t = this.retryTimers.get(link.peerId);
      if (t !== undefined) {
        window.clearTimeout(t);
        this.retryTimers.delete(link.peerId);
      }
    };
    unreliable.onopen = () => {
      clearRetry();
      this.callbacks.onGuestChannelOpen?.();
    };
    reliable.onopen = clearRetry;
    unreliable.onmessage = (ev) => {
      if (this.disposed || this.peers.get(link.peerId)?.pc !== link.pc) return;
      try {
        const msg = JSON.parse(String(ev.data)) as UnreliableWireMessage;
        if (msg.t === 'in') {
          this.callbacks.onPeerInput(link.peerId, msg.d);
        } else if (msg.t === 'ping') {
          if (unreliable.readyState === 'open') {
            unreliable.send(JSON.stringify({ t: 'pong', ts: msg.ts } satisfies UnreliableWireMessage));
          }
        }
      } catch {
        // ignore malformed packet
      }
    };

    reliable.onmessage = (ev) => {
      if (this.disposed || this.peers.get(link.peerId)?.pc !== link.pc) return;
      try {
        const msg = JSON.parse(String(ev.data)) as ReliableWireMessage;
        if (msg.t === 'again') {
          this.callbacks.onPeerPlayAgain(link.peerId);
        } else if (msg.t === 'vote' && msg.map) {
          this.callbacks.onPeerVoteMap?.(link.peerId, msg.map);
        } else if (msg.t === 'dojo' && msg.weapon) {
          this.callbacks.onPeerDojoSpawn?.(link.peerId, msg.weapon);
        } else if (msg.t === 'plaza') {
          this.callbacks.onPeerPlazaInteract?.(link.peerId);
        }
      } catch {
        // ignore
      }
    };
  }

  private attachGuestChannel(link: PeerLink, channel: RTCDataChannel): void {
    if (channel.label === 'unreliable') {
      link.unreliable = channel;
      channel.onopen = () => {
        if (this.disposed || this.peers.get(link.peerId)?.pc !== link.pc) return;
        this.updateGuestReadyState();
        this.sendGuestPing();
      };
      channel.onclose = () => {
        if (this.peers.get(link.peerId)?.pc === link.pc) {
          this.updateGuestReadyState();
        }
      };
      channel.onerror = () => {
        if (this.peers.get(link.peerId)?.pc === link.pc) {
          this.updateGuestReadyState();
        }
      };
      channel.onmessage = (ev) => {
        if (this.disposed || this.peers.get(link.peerId)?.pc !== link.pc) return;
        try {
          const msg = JSON.parse(String(ev.data)) as UnreliableWireMessage;
          if (msg.t === 'snap') {
            this.callbacks.onSnapshot(msg.d);
          } else if (msg.t === 'pong') {
            if (typeof document !== 'undefined' && document.hidden) return;
            const sample = Math.max(0, performance.now() - msg.ts);
            if (sample > 4000 && this.rttSamples.length > 0) return;
            this.rttSamples.push(sample);
            if (this.rttSamples.length > RTT_WINDOW_SIZE) {
              this.rttSamples.shift();
            }
            const sorted = [...this.rttSamples].sort((a, b) => a - b);
            const median = sorted[Math.floor(sorted.length / 2)];
            this.smoothedRttMs =
              this.smoothedRttMs === null ? median : this.smoothedRttMs * 0.45 + median * 0.55;
            this.callbacks.onPing(Math.round(this.smoothedRttMs));
          }
        } catch {
          // ignore
        }
      };
    } else if (channel.label === 'reliable') {
      link.reliable = channel;
      channel.onopen = () => {
        if (this.disposed || this.peers.get(link.peerId)?.pc !== link.pc) return;
        this.updateGuestReadyState();
      };
      channel.onclose = () => {
        if (this.peers.get(link.peerId)?.pc === link.pc) {
          this.updateGuestReadyState();
        }
      };
      channel.onerror = () => {
        if (this.peers.get(link.peerId)?.pc === link.pc) {
          this.updateGuestReadyState();
        }
      };
      channel.onmessage = (ev) => {
        if (this.disposed || this.peers.get(link.peerId)?.pc !== link.pc) return;
        try {
          const msg = JSON.parse(String(ev.data)) as ReliableWireMessage;
          if (msg.t === 'ev' && Array.isArray(msg.d)) {
            this.callbacks.onEvents(msg.d);
          } else if (msg.t === 'bye') {
            this.callbacks.onHostBye();
          }
        } catch {
          // ignore
        }
      };
    }
  }

  private async flushPendingIce(link: PeerLink): Promise<void> {
    while (link.pendingIce.length > 0) {
      const cand = link.pendingIce.shift()!;
      try {
        await link.pc.addIceCandidate(cand);
      } catch {
        // ignore invalid candidate
      }
    }
  }

  private updateGuestReadyState(): void {
    const ready = !this.isHost && this.isGuestReady();
    if (ready) {
      this.startGuestPingLoop();
    } else {
      this.stopGuestPingLoop();
    }
    if (ready !== this.lastReportedReady) {
      this.lastReportedReady = ready;
      this.callbacks.onReadyChange(ready);
    }
  }

  private startGuestPingLoop(): void {
    if (this.pingTimer !== null) return;
    this.sendGuestPing();
    this.pingTimer = window.setInterval(() => {
      this.sendGuestPing();
    }, PING_INTERVAL_MS);
  }

  private sendGuestPing(): void {
    if (this.disposed || this.isHost || !this.hostId) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    const ch = this.peers.get(this.hostId)?.unreliable;
    if (!ch || ch.readyState !== 'open') return;
    try {
      ch.send(JSON.stringify({ t: 'ping', ts: performance.now() } satisfies UnreliableWireMessage));
    } catch {
      // ignore
    }
  }

  private stopGuestPingLoop(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    this.smoothedRttMs = null;
    this.rttSamples.length = 0;
  }

  private closePeer(peerId: string): void {
    const retryTimer = this.retryTimers.get(peerId);
    if (retryTimer !== undefined) {
      window.clearTimeout(retryTimer);
      this.retryTimers.delete(peerId);
    }
    this.earlyIceByPeer.delete(peerId);
    const link = this.peers.get(peerId);
    if (!link) return;
    this.peers.delete(peerId);
    for (const ch of [link.unreliable, link.reliable]) {
      if (!ch) continue;
      ch.onopen = null;
      ch.onmessage = null;
      ch.onclose = null;
      ch.onerror = null;
      try {
        ch.close();
      } catch {
        // ignore
      }
    }
    link.pc.onicecandidate = null;
    link.pc.ondatachannel = null;
    link.pc.onconnectionstatechange = null;
    try {
      link.pc.close();
    } catch {
      // ignore
    }
  }
}
