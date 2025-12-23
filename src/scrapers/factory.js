const MercadoLivreScraper = require('./mercadolivre');
const ShopeeScraper = require('./shopee');
const SheinScraper = require('./shein');
const AmazonScraper = require('./amazon');
const AliExpressScraper = require('./aliexpress');
const logger = require('../utils/logger');

class ScraperFactory {
  constructor() {
    this.scrapers = new Map();
  }

  async getScraper(platform) {
    // Retorna scraper em cache se existir
    if (this.scrapers.has(platform)) {
      return this.scrapers.get(platform);
    }

    // Cria novo scraper
    let scraper;
    switch (platform.toLowerCase()) {
      case 'mercadolivre':
        scraper = new MercadoLivreScraper();
        break;
      case 'shopee':
        scraper = new ShopeeScraper();
        break;
      case 'shein':
        scraper = new SheinScraper();
        break;
      case 'amazon':
        scraper = new AmazonScraper();
        break;
      case 'aliexpress':
        scraper = new AliExpressScraper();
        break;
      default:
        throw new Error(`Plataforma não suportada: ${platform}`);
    }

    // Inicializa e armazena em cache
    await scraper.initialize();
    this.scrapers.set(platform, scraper);
    
    logger.info(`Scraper ${platform} criado e cacheado`);
    return scraper;
  }

  getSupportedPlatforms() {
    return ['mercadolivre', 'shopee', 'shein', 'amazon', 'aliexpress'];
  }

  async reloadScraper(platform) {
    this.scrapers.delete(platform);
    return await this.getScraper(platform);
  }

  clearCache() {
    this.scrapers.clear();
    logger.info('Cache de scrapers limpo');
  }
}

module.exports = new ScraperFactory();