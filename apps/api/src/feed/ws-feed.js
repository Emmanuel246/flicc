const { WebSocketServer } = require("ws");

class EventFeed {
  constructor() {
    this.wss = null;
    this.clients = new Set();
    this.inTransit = new Map(); // attemptId -> { attemptId, amount, createdAt }
  }

  attach(server) {
    this.wss = new WebSocketServer({ noServer: true });

    this.wss.on("connection", (ws) => {
      this.clients.add(ws);

      // Send initial connection greeting / status
      ws.send(
        JSON.stringify({
          type: "feed.connected",
          ts: new Date().toISOString(),
          payload: {
            connectedClients: this.clients.size,
            moneyInTransit: this.getMoneyInTransit()
          }
        })
      );

      ws.on("close", () => {
        this.clients.delete(ws);
      });

      ws.on("error", () => {
        this.clients.delete(ws);
      });
    });

    server.on("upgrade", (request, socket, head) => {
      const url = new URL(request.url, `http://${request.headers.host}`);
      if (url.pathname === "/feed") {
        this.wss.handleUpgrade(request, socket, head, (ws) => {
          this.wss.emit("connection", ws, request);
        });
      }
    });
  }

  broadcast(envelope) {
    const data = JSON.stringify(envelope);
    for (const ws of this.clients) {
      if (ws.readyState === 1) { // OPEN
        ws.send(data);
      }
    }
  }

  emitAttemptCreated(attemptId, { merchantId, amount, serial, orderId }) {
    this.inTransit.set(attemptId, { attemptId, amount, createdAt: Date.now() });
    const envelope = {
      type: "attempt.created",
      attemptId,
      ts: new Date().toISOString(),
      payload: { merchantId, amount, serial, orderId }
    };
    this.broadcast(envelope);
    return envelope;
  }

  emitAttemptScored(attemptId, { scoreBps, signals, ruleFlags }) {
    const envelope = {
      type: "attempt.scored",
      attemptId,
      ts: new Date().toISOString(),
      payload: { scoreBps, signals, ruleFlags }
    };
    this.broadcast(envelope);
    return envelope;
  }

  emitAttemptSettled(attemptId, { decision, reasonCode, signature, confirmMs, messages }) {
    this.inTransit.delete(attemptId);
    const envelope = {
      type: "attempt.settled",
      attemptId,
      ts: new Date().toISOString(),
      payload: {
        decision,
        reasonCode,
        signature,
        confirmMs,
        messages
      }
    };
    this.broadcast(envelope);
    return envelope;
  }

  emitCardFunded({ serial, amount, signature, fundingMode }) {
    const envelope = {
      type: "card.funded",
      ts: new Date().toISOString(),
      payload: {
        serial,
        amount,
        signature,
        fundingMode
      }
    };
    this.broadcast(envelope);
    return envelope;
  }

  getMoneyInTransit() {
    let pendingCount = this.inTransit.size;
    let pendingAmount = 0;
    for (const item of this.inTransit.values()) {
      pendingAmount += item.amount;
    }
    return { pendingCount, pendingAmount };
  }
}

module.exports = new EventFeed();
