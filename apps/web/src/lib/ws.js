/**
 * WebSocket Live Feed Client for Flicc
 * Auto-reconnecting client for /feed
 */

import { EventEnvelopeSchema } from "@flicc/shared";

class FeedClient {
  constructor() {
    this.ws = null;
    this.listeners = new Set();
    this.reconnectTimer = null;
    this.isConnected = false;
    this.url = process.env.NEXT_PUBLIC_WS_URL || "ws://localhost:4000/feed";
  }

  connect() {
    if (typeof window === "undefined" || this.ws) return;

    try {
      this.ws = new WebSocket(this.url);

      this.ws.onopen = () => {
        this.isConnected = true;
        this.emit("connection", { status: "connected" });
      };

      this.ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data);
          const envelope = EventEnvelopeSchema.parse(parsed);
          this.emit(envelope.type, envelope.payload, envelope);
          this.emit("*", envelope.payload, envelope);
        } catch (err) {
          console.warn("[FeedClient] Invalid or malformed feed event:", err);
        }
      };

      this.ws.onclose = () => {
        this.isConnected = false;
        this.ws = null;
        this.emit("connection", { status: "disconnected" });
        this.scheduleReconnect();
      };

      this.ws.onerror = (err) => {
        this.isConnected = false;
        this.ws = null;
      };
    } catch (e) {
      this.scheduleReconnect();
    }
  }

  scheduleReconnect() {
    if (this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, 2000);
  }

  subscribe(eventType, callback) {
    const listener = { eventType, callback };
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit(type, payload, fullMessage) {
    for (const listener of this.listeners) {
      if (listener.eventType === type || listener.eventType === "*") {
        listener.callback(payload, fullMessage);
      }
    }
  }

  disconnect() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.isConnected = false;
  }
}

let instance = null;

export function getFeedClient() {
  if (!instance) {
    instance = new FeedClient();
  }
  return instance;
}
