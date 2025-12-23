const Redis = require('ioredis');
const logger = require('../utils/logger');

class RedisClient {
  constructor() {
    this.client = null;
    this.connected = false;
  }

  connect() {
    if (this.connected) return this.client;

    const config = {
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT) || 6379,
      password: process.env.REDIS_PASSWORD || undefined,
      retryStrategy: (times) => {
        const delay = Math.min(times * 50, 2000);
        return delay;
      },
      maxRetriesPerRequest: 3
    };

    this.client = new Redis(config);

    this.client.on('connect', () => {
      logger.info('Redis conectado com sucesso');
      this.connected = true;
    });

    this.client.on('error', (err) => {
      logger.error('Erro no Redis:', err);
    });

    this.client.on('close', () => {
      logger.warn('Conexão Redis fechada');
      this.connected = false;
    });

    return this.client;
  }

  async get(key) {
    if (!this.client) this.connect();
    try {
      const data = await this.client.get(key);
      return data ? JSON.parse(data) : null;
    } catch (err) {
      logger.error(`Erro ao buscar cache [${key}]:`, err);
      return null;
    }
  }

  async set(key, value, ttl = null) {
    if (!this.client) this.connect();
    try {
      const serialized = JSON.stringify(value);
      if (ttl) {
        await this.client.setex(key, ttl, serialized);
      } else {
        await this.client.set(key, serialized);
      }
      return true;
    } catch (err) {
      logger.error(`Erro ao salvar cache [${key}]:`, err);
      return false;
    }
  }

  async del(key) {
    if (!this.client) this.connect();
    try {
      await this.client.del(key);
      return true;
    } catch (err) {
      logger.error(`Erro ao deletar cache [${key}]:`, err);
      return false;
    }
  }

  async exists(key) {
    if (!this.client) this.connect();
    try {
      const result = await this.client.exists(key);
      return result === 1;
    } catch (err) {
      logger.error(`Erro ao verificar cache [${key}]:`, err);
      return false;
    }
  }

  getClient() {
    if (!this.client) this.connect();
    return this.client;
  }

  async disconnect() {
    if (this.client) {
      await this.client.quit();
      this.connected = false;
      logger.info('Redis desconectado');
    }
  }
}

module.exports = new RedisClient();