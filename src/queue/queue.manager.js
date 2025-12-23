const { Queue } = require('bullmq');
const redisClient = require('../cache/redis.client');
const logger = require('../utils/logger');

class QueueManager {
  constructor() {
    this.queues = new Map();
    this.connection = null;
  }

  initialize() {
    if (this.connection) return;

    this.connection = {
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT) || 6379,
      password: process.env.REDIS_PASSWORD || undefined
    };

    logger.info('QueueManager inicializado');
  }

  getQueue(name = 'scraper') {
    if (!this.connection) this.initialize();

    if (this.queues.has(name)) {
      return this.queues.get(name);
    }

    const queue = new Queue(name, {
      connection: this.connection,
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 2000
        },
        removeOnComplete: {
          count: 100,
          age: 3600
        },
        removeOnFail: {
          count: 500,
          age: 86400
        }
      }
    });

    queue.on('error', (err) => {
      logger.error(`Erro na fila ${name}:`, err);
    });

    this.queues.set(name, queue);
    logger.info(`Fila ${name} criada`);

    return queue;
  }

  async addJob(queueName, jobData, options = {}) {
    try {
      const queue = this.getQueue(queueName);
      const job = await queue.add('scrape', jobData, {
        ...options,
        jobId: jobData.jobId || undefined
      });
      
      logger.info(`Job ${job.id} adicionado à fila ${queueName}`);
      return job;
    } catch (err) {
      logger.error('Erro ao adicionar job:', err);
      throw err;
    }
  }

  async addBulkJobs(queueName, jobs) {
    try {
      const queue = this.getQueue(queueName);
      const bulkJobs = jobs.map(job => ({
        name: 'scrape',
        data: job,
        opts: {
          jobId: job.jobId || undefined
        }
      }));

      const result = await queue.addBulk(bulkJobs);
      logger.info(`${result.length} jobs adicionados em lote à fila ${queueName}`);
      return result;
    } catch (err) {
      logger.error('Erro ao adicionar jobs em lote:', err);
      throw err;
    }
  }

  async getJobStatus(queueName, jobId) {
    try {
      const queue = this.getQueue(queueName);
      const job = await queue.getJob(jobId);
      
      if (!job) {
        return { status: 'not_found' };
      }

      const state = await job.getState();
      const progress = job.progress;
      const result = job.returnvalue;

      return {
        id: job.id,
        status: state,
        progress,
        result,
        attempts: job.attemptsMade,
        timestamp: job.timestamp
      };
    } catch (err) {
      logger.error('Erro ao buscar status do job:', err);
      throw err;
    }
  }

  async getQueueStats(queueName) {
    try {
      const queue = this.getQueue(queueName);
      
      const [waiting, active, completed, failed, delayed] = await Promise.all([
        queue.getWaitingCount(),
        queue.getActiveCount(),
        queue.getCompletedCount(),
        queue.getFailedCount(),
        queue.getDelayedCount()
      ]);

      return {
        waiting,
        active,
        completed,
        failed,
        delayed,
        total: waiting + active + completed + failed + delayed
      };
    } catch (err) {
      logger.error('Erro ao buscar stats da fila:', err);
      throw err;
    }
  }

  async pauseQueue(queueName) {
    const queue = this.getQueue(queueName);
    await queue.pause();
    logger.info(`Fila ${queueName} pausada`);
  }

  async resumeQueue(queueName) {
    const queue = this.getQueue(queueName);
    await queue.resume();
    logger.info(`Fila ${queueName} retomada`);
  }

  async cleanQueue(queueName, grace = 0) {
    const queue = this.getQueue(queueName);
    await queue.clean(grace, 1000, 'completed');
    await queue.clean(grace, 1000, 'failed');
    logger.info(`Fila ${queueName} limpa`);
  }

  async closeAll() {
    for (const [name, queue] of this.queues) {
      await queue.close();
      logger.info(`Fila ${name} fechada`);
    }
    this.queues.clear();
  }
}

module.exports = new QueueManager();