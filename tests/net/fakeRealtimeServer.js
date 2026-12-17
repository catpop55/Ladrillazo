// Servidor Supabase Realtime simulado (protocolo Phoenix vsn 2.0.0, solo lo que usa el juego):
// responde a phx_join y heartbeat, y reparte los broadcast a los sockets unidos al mismo topic.
// Cuenta los mensajes como Supabase: cada mensaje enviado por un cliente y cada mensaje
// entregado a un cliente cuenta 1.

export function createFakeRealtimeServer({ latencyMs = 30 } = {}) {
  const sockets = new Set();
  const stats = { sent: 0, delivered: 0 };

  class ServerSocket {
    constructor(url) {
      this.url = url;
      this.readyState = 0;
      this.topics = new Map();
      sockets.add(this);
      setTimeout(() => {
        this.readyState = 1;
        this.onopen?.();
      }, latencyMs);
    }

    send(data) {
      const [joinRef, ref, topic, event, payload] = JSON.parse(data);
      if (topic === 'phoenix' && event === 'heartbeat') {
        this.deliver([null, ref, 'phoenix', 'phx_reply', { status: 'ok', response: {} }]);
      } else if (event === 'phx_join') {
        this.topics.set(topic, payload.config.broadcast.self);
        this.deliver([joinRef, ref, topic, 'phx_reply', { status: 'ok', response: { postgres_changes: [] } }]);
      } else if (event === 'phx_leave') {
        this.topics.delete(topic);
      } else if (event === 'broadcast') {
        stats.sent++;
        for (const socket of sockets) {
          if (!socket.topics.has(topic)) continue;
          if (socket === this && !socket.topics.get(topic)) continue; // self: false
          stats.delivered++;
          socket.deliver([null, null, topic, 'broadcast', { event: payload.event, type: 'broadcast', payload: payload.payload }]);
        }
      }
    }

    deliver(frame) {
      const data = JSON.stringify(frame);
      setTimeout(() => {
        if (this.readyState === 1) this.onmessage?.({ data });
      }, latencyMs);
    }

    close() {
      this.readyState = 3;
      sockets.delete(this);
      setTimeout(() => this.onclose?.({}), 0);
    }

    /** Simula una caída de la red. */
    drop() {
      this.close();
    }
  }

  return { WebSocket: ServerSocket, sockets, stats };
}
