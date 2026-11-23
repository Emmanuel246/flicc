const { MongoClient } = require("mongodb");
const config = require("../config");

class Database {
  constructor() {
    this.client = null;
    this.db = null;
    this.isConnected = false;

    // In-memory fallbacks when MongoDB Atlas is unreachable or during local tests
    this.memory = {
      cards: new Map(),
      merchants: new Map(),
      orders: new Map(),
      attempts: []
    };
  }

  async connect() {
    if (!config.MONGODB_URI) {
      console.warn("MONGODB_URI not specified, operating in memory-backed database mode");
      return;
    }

    try {
      this.client = new MongoClient(config.MONGODB_URI, {
        serverSelectionTimeoutMS: 2000,
        connectTimeoutMS: 2000
      });
      await this.client.connect();
      this.db = this.client.db();
      this.isConnected = true;
      console.log("Connected to MongoDB successfully");

      // Ensure required indexes per A9
      await this.db.collection("cards").createIndex({ serial: 1 }, { unique: true });
      await this.db.collection("merchants").createIndex({ id: 1 }, { unique: true });
      await this.db.collection("orders").createIndex({ orderId: 1 }, { unique: true });
      await this.db.collection("attempts").createIndex({ serial: 1, createdAt: 1 });
      await this.db.collection("attempts").createIndex({ merchantId: 1, createdAt: 1 });
    } catch (err) {
      console.warn("MongoDB connection could not be established; continuing with memory database fallback:", err.message);
      this.isConnected = false;
    }
  }

  getCollection(name) {
    if (this.isConnected && this.db) {
      return this.db.collection(name);
    }

    // Memory collection adapter
    const memory = this.memory;
    return {
      async findOne(query) {
        if (name === "cards") {
          return query.serial ? (memory.cards.get(query.serial) || null) : null;
        }
        if (name === "merchants") {
          return query.id ? (memory.merchants.get(query.id) || null) : null;
        }
        if (name === "orders") {
          return query.orderId ? (memory.orders.get(query.orderId) || null) : null;
        }
        if (name === "attempts") {
          return memory.attempts.find((a) => Object.entries(query).every(([k, v]) => a[k] === v)) || null;
        }
        return null;
      },
      async insertOne(doc) {
        if (name === "cards") {
          memory.cards.set(doc.serial, { ...doc });
        } else if (name === "merchants") {
          memory.merchants.set(doc.id, { ...doc });
        } else if (name === "orders") {
          memory.orders.set(doc.orderId, { ...doc });
        } else if (name === "attempts") {
          memory.attempts.push({ ...doc });
        }
        return { acknowledged: true, insertedId: doc._id || doc.orderId || doc.serial || doc.id };
      },
      async updateOne(filter, update, options = {}) {
        let existing = await this.findOne(filter);
        if (!existing && options.upsert) {
          existing = { ...filter };
        }
        if (existing) {
          if (update.$set) {
            Object.assign(existing, update.$set);
          }
          if (name === "cards" && existing.serial) memory.cards.set(existing.serial, existing);
          if (name === "merchants" && existing.id) memory.merchants.set(existing.id, existing);
          if (name === "orders" && existing.orderId) memory.orders.set(existing.orderId, existing);
          return { acknowledged: true, modifiedCount: 1, matchedCount: 1 };
        }
        return { acknowledged: true, modifiedCount: 0, matchedCount: 0 };
      },
      async deleteMany(filter = {}) {
        if (name === "cards") memory.cards.clear();
        if (name === "merchants") memory.merchants.clear();
        if (name === "orders") memory.orders.clear();
        if (name === "attempts") memory.attempts = [];
        return { acknowledged: true, deletedCount: 1 };
      },
      find(filter = {}) {
        let items = [];
        if (name === "cards") items = Array.from(memory.cards.values());
        if (name === "merchants") items = Array.from(memory.merchants.values());
        if (name === "orders") items = Array.from(memory.orders.values());
        if (name === "attempts") items = [...memory.attempts];

        if (Object.keys(filter).length > 0) {
          items = items.filter((item) => {
            return Object.entries(filter).every(([k, v]) => {
              if (v && typeof v === "object" && v.$gte) {
                return item[k] >= v.$gte;
              }
              return item[k] === v;
            });
          });
        }

        return {
          sort(sortObj) {
            const [field, dir] = Object.entries(sortObj)[0] || [];
            if (field) {
              items.sort((a, b) => (dir === -1 ? (b[field] > a[field] ? 1 : -1) : (a[field] > b[field] ? 1 : -1)));
            }
            return this;
          },
          limit(n) {
            items = items.slice(0, n);
            return this;
          },
          async toArray() {
            return items;
          }
        };
      },
      async countDocuments(filter = {}) {
        const cursor = this.find(filter);
        const arr = await cursor.toArray();
        return arr.length;
      }
    };
  }

  isMongoOk() {
    return this.isConnected;
  }
}

module.exports = new Database();
