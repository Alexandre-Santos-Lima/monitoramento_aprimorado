const fs = require('fs').promises;
const path = require('path');
const logger = require('../utils/logger');
const browserPool = require('../browser/pool.manager');
const redisClient = require('../cache/redis.client');

class BaseScraper {
  constructor(platformName) {
    this.platformName = platformName;
    this.config = null;
    this.cookies = [];
  }

  async initialize() {
    // Carrega configuração da plataforma
    const configPath = path.join(__dirname, '../../config/platforms.json');
    const allConfigs = JSON.parse(await fs.readFile(configPath, 'utf-8'));
    this.config = allConfigs[this.platformName];

    if (!this.config) {
      throw new Error(`Plataforma ${this.platformName} não configurada`);
    }

    if (!this.config.enabled) {
      throw new Error(`Plataforma ${this.platformName} está desabilitada`);
    }

    // Carrega cookies
    await this.loadCookies();
    
    logger.info(`Scraper ${this.platformName} inicializado`);
  }

  async loadCookies() {
    try {
      const cookiePath = path.join(
        __dirname, 
        '../../config/cookies', 
        this.config.cookieFile
      );
      
      const cookieData = await fs.readFile(cookiePath, 'utf-8');
      this.cookies = JSON.parse(cookieData);
      
      logger.debug(`${this.cookies.length} cookies carregados para ${this.platformName}`);
    } catch (err) {
      logger.warn(`Sem cookies para ${this.platformName}:`, err.message);
      this.cookies = [];
    }
  }

  async checkCache(url) {
    if (process.env.CACHE_ENABLED !== 'true') return null;
    
    const cacheKey = `scrape:${this.platformName}:${Buffer.from(url).toString('base64')}`;
    return await redisClient.get(cacheKey);
  }

  async saveCache(url, data) {
    if (process.env.CACHE_ENABLED !== 'true') return;
    
    const cacheKey = `scrape:${this.platformName}:${Buffer.from(url).toString('base64')}`;
    const ttl = parseInt(process.env.CACHE_TTL) || 300;
    await redisClient.set(cacheKey, data, ttl);
  }

  async scrape(url, options = {}) {
    // Verifica cache primeiro
    const cached = await this.checkCache(url);
    if (cached && !options.ignoreCache) {
      logger.info(`Cache hit para ${url}`);
      return { ...cached, fromCache: true };
    }

    let browser = null;
    let retries = this.config.retries || 3;

    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        logger.info(`[${this.platformName}] Tentativa ${attempt}/${retries}: ${url}`);

        browser = await browserPool.acquire();
        const page = await browser.newPage();

        // Configurações básicas
        await page.setViewport({ width: 1920, height: 1080 });
        await page.setUserAgent(
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
        );

        // Injeta cookies
        if (this.cookies.length > 0) {
          const cleanCookies = this.cookies.map(c => ({
            name: c.name,
            value: c.value,
            domain: c.domain,
            path: c.path || '/',
            secure: c.secure !== false,
            httpOnly: c.httpOnly !== false,
            sameSite: c.sameSite || 'Lax'
          }));
          
          await page.setCookie(...cleanCookies);
          logger.debug(`${cleanCookies.length} cookies injetados`);
        }

        // Navega
        await page.goto(url, { 
          waitUntil: 'domcontentloaded', 
          timeout: this.config.timeout 
        });

        // Aguarda elemento específico se configurado
        if (this.config.waitFor) {
          await page.waitForSelector(this.config.waitFor, { timeout: 10000 })
            .catch(() => logger.warn(`Elemento ${this.config.waitFor} não encontrado`));
        }

        // Screenshot para debug
        const screenshot = await page.screenshot({ 
          encoding: 'base64', 
          type: 'jpeg', 
          quality: 40 
        });

        // Extrai dados (método sobrescrito por cada plataforma)
        const data = await this.extractData(page);

        await page.close();
        await browserPool.release(browser);

        const result = {
          success: true,
          platform: this.platformName,
          url,
          timestamp: new Date().toISOString(),
          screenshot,
          ...data
        };

        // Salva no cache
        await this.saveCache(url, result);

        return result;

      } catch (error) {
        logger.error(`[${this.platformName}] Erro na tentativa ${attempt}:`, error.message);
        
        if (browser) {
          try {
            await browserPool.release(browser);
          } catch (releaseErr) {
            logger.error('Erro ao liberar browser:', releaseErr);
          }
        }

        if (attempt === retries) {
          return {
            success: false,
            platform: this.platformName,
            url,
            error: error.message,
            timestamp: new Date().toISOString()
          };
        }

        // Aguarda antes de tentar novamente
        await new Promise(resolve => setTimeout(resolve, 2000 * attempt));
      }
    }
  }

  // Método abstrato - deve ser implementado por cada plataforma
  async extractData(page) {
    throw new Error('extractData() deve ser implementado pela classe filha');
  }

  // Helper para extrair texto de múltiplos seletores
  async extractText(page, selectors) {
    for (const selector of selectors) {
      try {
        const element = await page.$(selector);
        if (element) {
          return await page.evaluate(el => el.innerText, element);
        }
      } catch (err) {
        continue;
      }
    }
    return null;
  }

  // Helper para extrair preço
  extractPrice(text) {
    if (!text) return 0;
    
    // Remove tudo exceto números, vírgula e ponto
    const cleaned = text.replace(/[^\d,\.]/g, '');
    
    // Substitui vírgula por ponto e converte
    const price = parseFloat(cleaned.replace(',', '.'));
    
    return isNaN(price) ? 0 : price;
  }
}

module.exports = BaseScraper;