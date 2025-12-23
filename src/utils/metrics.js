const promClient = require('prom-client');
const logger = require('./logger');

class MetricsCollector {
  constructor() {
    this.register = new promClient.Registry();
    
    // Métricas padrão do Node.js
    promClient.collectDefaultMetrics({ register: this.register });

    // Contador de requisições
    this.requestCounter = new promClient.Counter({
      name: 'scraper_requests_total',
      help: 'Total de requisições de scraping',
      labelNames: ['platform', 'status'],
      registers: [this.register]
    });

    // Histograma de duração
    this.requestDuration = new promClient.Histogram({
      name: 'scraper_request_duration_seconds',
      help: 'Duração das requisições de scraping',
      labelNames: ['platform'],
      buckets: [0.5, 1, 2, 5, 10, 30, 60],
      registers: [this.register]
    });

    // Gauge de jobs ativos
    this.activeJobs = new promClient.Gauge({
      name: 'scraper_active_jobs',
      help: 'Número de jobs ativos',
      registers: [this.register]
    });

    // Gauge de browsers no pool
    this.browserPoolSize = new promClient.Gauge({
      name: 'scraper_browser_pool_size',
      help: 'Tamanho do pool de browsers',
      labelNames: ['status'],
      registers: [this.register]
    });

    // Contador de erros
    this.errorCounter = new promClient.Counter({
      name: 'scraper_errors_total',
      help: 'Total de erros',
      labelNames: ['platform', 'type'],
      registers: [this.register]
    });

    // Cache hits/misses
    this.cacheHits = new promClient.Counter({
      name: 'scraper_cache_hits_total',
      help: 'Total de cache hits',
      labelNames: ['platform'],
      registers: [this.register]
    });

    this.cacheMisses = new promClient.Counter({
      name: 'scraper_cache_misses_total',
      help: 'Total de cache misses',
      labelNames: ['platform'],
      registers: [this.register]
    });

    logger.info('Sistema de métricas inicializado');
  }

  recordRequest(platform, status) {
    this.requestCounter.inc({ platform, status });
  }

  recordDuration(platform, duration) {
    this.requestDuration.observe({ platform }, duration);
  }

  setActiveJobs(count) {
    this.activeJobs.set(count);
  }

  updateBrowserPool(total, available, pending) {
    this.browserPoolSize.set({ status: 'total' }, total);
    this.browserPoolSize.set({ status: 'available' }, available);
    this.browserPoolSize.set({ status: 'pending' }, pending);
  }

  recordError(platform, type) {
    this.errorCounter.inc({ platform, type });
  }

  recordCacheHit(platform) {
    this.cacheHits.inc({ platform });
  }

  recordCacheMiss(platform) {
    this.cacheMisses.inc({ platform });
  }

  async getMetrics() {
    return await this.register.metrics();
  }

  getRegister() {
    return this.register;
  }
}

module.exports = new MetricsCollector();