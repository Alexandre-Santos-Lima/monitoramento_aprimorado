require('dotenv').config();
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const logger = require('./src/utils/logger');
const metrics = require('./src/utils/metrics');
const scraperFactory = require('./src/scrapers/factory');
const queueManager = require('./src/queue/queue.manager');
const browserPool = require('./src/browser/pool.manager');
const redisClient = require('./src/cache/redis.client');

const app = express();
const PORT = process.env.PORT || 3000;
const METRICS_PORT = process.env.METRICS_PORT || 9090;

// ============= MIDDLEWARES =============
app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Rate limiting
const limiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW) || 60000,
  max: parseInt(process.env.RATE_LIMIT_MAX) || 100,
  message: { error: 'Muitas requisições, tente novamente mais tarde' }
});
app.use('/api/', limiter);

// Request logging
app.use((req, res, next) => {
  logger.info(`${req.method} ${req.path}`, {
    ip: req.ip,
    userAgent: req.get('user-agent')
  });
  next();
});

// ============= INICIALIZAÇÃO =============
async function initialize() {
  try {
    // Conecta Redis
    redisClient.connect();
    
    // Inicializa pool de browsers
    browserPool.initialize();
    
    // Inicializa gerenciador de filas
    queueManager.initialize();
    
    logger.info('Serviços inicializados com sucesso');
  } catch (err) {
    logger.error('Erro ao inicializar serviços:', err);
    process.exit(1);
  }
}

// ============= ROTAS =============

// Health check
app.get('/health', (req, res) => {
  const poolStats = browserPool.getPoolStats();
  res.json({
    status: 'ok',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    browserPool: poolStats,
    redis: redisClient.connected
  });
});

// Info sobre plataformas suportadas
app.get('/api/platforms', (req, res) => {
  const platforms = scraperFactory.getSupportedPlatforms();
  res.json({
    platforms,
    total: platforms.length
  });
});

// Scraping síncrono (para testes ou requisições únicas)
app.post('/api/scrape/sync', async (req, res) => {
  const { platform, url, ignoreCache = false } = req.body;

  if (!platform || !url) {
    return res.status(400).json({
      error: 'Campos obrigatórios: platform, url'
    });
  }

  const startTime = Date.now();

  try {
    const scraper = await scraperFactory.getScraper(platform);
    const result = await scraper.scrape(url, { ignoreCache });
    
    const duration = (Date.now() - startTime) / 1000;
    
    // Métricas
    metrics.recordRequest(platform, result.success ? 'success' : 'failed');
    metrics.recordDuration(platform, duration);
    if (result.fromCache) {
      metrics.recordCacheHit(platform);
    } else {
      metrics.recordCacheMiss(platform);
    }

    res.json(result);

  } catch (err) {
    logger.error('Erro no scraping síncrono:', err);
    metrics.recordError(platform, 'sync');
    
    res.status(500).json({
      success: false,
      error: err.message
    });
  }
});

// Scraping assíncrono (adiciona à fila)
app.post('/api/scrape/async', async (req, res) => {
  const { platform, url, options = {} } = req.body;

  if (!platform || !url) {
    return res.status(400).json({
      error: 'Campos obrigatórios: platform, url'
    });
  }

  try {
    const job = await queueManager.addJob('scraper', {
      platform,
      url,
      options
    });

    res.json({
      success: true,
      jobId: job.id,
      message: 'Job adicionado à fila',
      statusUrl: `/api/jobs/${job.id}`
    });

  } catch (err) {
    logger.error('Erro ao adicionar job:', err);
    res.status(500).json({
      success: false,
      error: err.message
    });
  }
});

// Scraping em lote (múltiplas URLs)
app.post('/api/scrape/batch', async (req, res) => {
  const { jobs } = req.body;

  if (!Array.isArray(jobs) || jobs.length === 0) {
    return res.status(400).json({
      error: 'Campo "jobs" deve ser um array não vazio'
    });
  }

  // Valida cada job
  for (const job of jobs) {
    if (!job.platform || !job.url) {
      return res.status(400).json({
        error: 'Cada job deve ter platform e url'
      });
    }
  }

  try {
    const result = await queueManager.addBulkJobs('scraper', jobs);

    res.json({
      success: true,
      total: result.length,
      jobIds: result.map(j => j.id),
      message: `${result.length} jobs adicionados à fila`
    });

  } catch (err) {
    logger.error('Erro ao adicionar jobs em lote:', err);
    res.status(500).json({
      success: false,
      error: err.message
    });
  }
});

// Status de um job
app.get('/api/jobs/:jobId', async (req, res) => {
  const { jobId } = req.params;

  try {
    const status = await queueManager.getJobStatus('scraper', jobId);
    res.json(status);
  } catch (err) {
    logger.error('Erro ao buscar status:', err);
    res.status(500).json({
      error: err.message
    });
  }
});

// Estatísticas da fila
app.get('/api/queue/stats', async (req, res) => {
  try {
    const stats = await queueManager.getQueueStats('scraper');
    const poolStats = browserPool.getPoolStats();

    res.json({
      queue: stats,
      browserPool: poolStats
    });
  } catch (err) {
    logger.error('Erro ao buscar stats:', err);
    res.status(500).json({
      error: err.message
    });
  }
});

// Limpar fila
app.post('/api/queue/clean', async (req, res) => {
  try {
    await queueManager.cleanQueue('scraper');
    res.json({ success: true, message: 'Fila limpa' });
  } catch (err) {
    logger.error('Erro ao limpar fila:', err);
    res.status(500).json({
      error: err.message
    });
  }
});

// Recarregar configuração de uma plataforma
app.post('/api/platforms/:platform/reload', async (req, res) => {
  const { platform } = req.params;

  try {
    await scraperFactory.reloadScraper(platform);
    res.json({
      success: true,
      message: `Scraper ${platform} recarregado`
    });
  } catch (err) {
    logger.error('Erro ao recarregar scraper:', err);
    res.status(500).json({
      error: err.message
    });
  }
});

// 404
app.use((req, res) => {
  res.status(404).json({ error: 'Rota não encontrada' });
});

// Error handler
app.use((err, req, res, next) => {
  logger.error('Erro não tratado:', err);
  res.status(500).json({
    error: 'Erro interno do servidor',
    message: process.env.NODE_ENV === 'development' ? err.message : undefined
  });
});

// ============= SERVIDOR DE MÉTRICAS =============
if (process.env.ENABLE_METRICS === 'true') {
  const metricsApp = express();
  
  metricsApp.get('/metrics', async (req, res) => {
    res.set('Content-Type', metrics.getRegister().contentType);
    res.end(await metrics.getMetrics());
  });

  metricsApp.listen(METRICS_PORT, () => {
    logger.info(`Servidor de métricas rodando na porta ${METRICS_PORT}`);
  });
}

// ============= INICIALIZAÇÃO DO SERVIDOR =============
initialize().then(() => {
  app.listen(PORT, () => {
    logger.info(`🚀 API rodando na porta ${PORT}`);
    logger.info(`Ambiente: ${process.env.NODE_ENV}`);
    logger.info(`Plataformas suportadas: ${scraperFactory.getSupportedPlatforms().join(', ')}`);
  });
});

// ============= GRACEFUL SHUTDOWN =============
process.on('SIGTERM', async () => {
  logger.info('SIGTERM recebido, encerrando gracefully...');
  
  await queueManager.closeAll();
  await browserPool.drain();
  await redisClient.disconnect();
  
  process.exit(0);
});

process.on('SIGINT', async () => {
  logger.info('SIGINT recebido, encerrando gracefully...');
  
  await queueManager.closeAll();
  await browserPool.drain();
  await redisClient.disconnect();
  
  process.exit(0);
});

module.exports = app;