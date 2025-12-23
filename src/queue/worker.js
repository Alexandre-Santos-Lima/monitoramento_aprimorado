const { Worker } = require('bullmq');
const scraperFactory = require('../scrapers/factory');
const logger = require('../utils/logger');
const browserPool = require('../browser/pool.manager');

class ScraperWorker {
  constructor() {
    this.worker = null;
    this.isRunning = false;
  }

  start() {
    if (this.isRunning) {
      logger.warn('Worker já está rodando');
      return;
    }

    const connection = {
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT) || 6379,
      password: process.env.REDIS_PASSWORD || undefined
    };

    const concurrency = parseInt(process.env.WORKER_CONCURRENCY) || 5;

    this.worker = new Worker(
      'scraper',
      async (job) => {
        return await this.processJob(job);
      },
      {
        connection,
        concurrency,
        limiter: {
          max: 10,
          duration: 1000
        }
      }
    );

    this.worker.on('completed', (job, result) => {
      logger.info(`Job ${job.id} completo`, {
        platform: result.platform,
        url: result.url,
        success: result.success
      });
    });

    this.worker.on('failed', (job, err) => {
      logger.error(`Job ${job.id} falhou:`, err.message);
    });

    this.worker.on('error', (err) => {
      logger.error('Erro no worker:', err);
    });

    this.isRunning = true;
    logger.info(`Worker iniciado com concorrência ${concurrency}`);
  }

  async processJob(job) {
    const { platform, url, options = {} } = job.data;

    logger.info(`Processando job ${job.id}: ${platform} - ${url}`);

    try {
      // Atualiza progresso
      await job.updateProgress(10);

      // Obtém scraper apropriado
      const scraper = await scraperFactory.getScraper(platform);
      await job.updateProgress(30);

      // Executa scraping
      const result = await scraper.scrape(url, options);
      await job.updateProgress(100);

      return result;

    } catch (err) {
      logger.error(`Erro ao processar job ${job.id}:`, err);
      throw err;
    }
  }

  async stop() {
    if (!this.worker) return;

    logger.info('Parando worker...');
    await this.worker.close();
    this.isRunning = false;
    logger.info('Worker parado');
  }

  async pause() {
    if (!this.worker) return;
    await this.worker.pause();
    logger.info('Worker pausado');
  }

  async resume() {
    if (!this.worker) return;
    await this.worker.resume();
    logger.info('Worker retomado');
  }
}

// Execução standalone se chamado diretamente
if (require.main === module) {
  require('dotenv').config();
  
  const worker = new ScraperWorker();
  worker.start();

  // Graceful shutdown
  process.on('SIGTERM', async () => {
    logger.info('SIGTERM recebido, encerrando...');
    await worker.stop();
    await browserPool.drain();
    process.exit(0);
  });

  process.on('SIGINT', async () => {
    logger.info('SIGINT recebido, encerrando...');
    await worker.stop();
    await browserPool.drain();
    process.exit(0);
  });

  logger.info('Worker standalone iniciado. Pressione Ctrl+C para parar.');
}

module.exports = ScraperWorker;