const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
const genericPool = require('generic-pool');
const logger = require('../utils/logger');

puppeteer.use(StealthPlugin());

class BrowserPoolManager {
  constructor() {
    this.pool = null;
    this.initialized = false;
  }

  initialize() {
    if (this.initialized) return;

    const min = parseInt(process.env.BROWSER_POOL_MIN) || 2;
    const max = parseInt(process.env.BROWSER_POOL_MAX) || 10;

    logger.info(`Inicializando pool de browsers [min: ${min}, max: ${max}]`);

    const factory = {
      create: async () => {
        logger.debug('Criando nova instância de browser');
        const browser = await puppeteer.launch({
          headless: 'new',
          args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--disable-gpu',
            '--disable-software-rasterizer',
            '--disable-extensions',
            '--window-size=1920,1080',
            '--lang=pt-BR,pt',
            '--disable-blink-features=AutomationControlled'
          ]
        });
        return browser;
      },
      
      destroy: async (browser) => {
        logger.debug('Destruindo instância de browser');
        try {
          await browser.close();
        } catch (err) {
          logger.error('Erro ao fechar browser:', err);
        }
      },
      
      validate: async (browser) => {
        try {
          return browser.isConnected();
        } catch {
          return false;
        }
      }
    };

    this.pool = genericPool.createPool(factory, {
      min,
      max,
      idleTimeoutMillis: 30000,
      evictionRunIntervalMillis: 10000,
      acquireTimeoutMillis: parseInt(process.env.BROWSER_TIMEOUT) || 60000
    });

    this.initialized = true;
    logger.info('Pool de browsers inicializado com sucesso');
  }

  async acquire() {
    if (!this.initialized) {
      this.initialize();
    }
    return await this.pool.acquire();
  }

  async release(browser) {
    if (this.pool) {
      await this.pool.release(browser);
    }
  }

  async drain() {
    if (this.pool) {
      logger.info('Drenando pool de browsers...');
      await this.pool.drain();
      await this.pool.clear();
      logger.info('Pool de browsers drenado');
    }
  }

  getPoolStats() {
    if (!this.pool) return null;
    return {
      size: this.pool.size,
      available: this.pool.available,
      pending: this.pool.pending,
      min: this.pool.min,
      max: this.pool.max
    };
  }
}

module.exports = new BrowserPoolManager();