const BaseScraper = require('./base.scraper');
const logger = require('../utils/logger');

class SheinScraper extends BaseScraper {
  constructor() {
    super('shein');
  }

  async extractData(page) {
    const data = await page.evaluate(() => {
      // Título
      const titleEl = document.querySelector('h1.product-intro__head-name') ||
                      document.querySelector('.goods-title');
      const titulo = titleEl ? titleEl.innerText : null;

      // Preço
      const priceEl = document.querySelector('.product-intro__head-mainprice') ||
                      document.querySelector('.goods-price');
      let preco = 0;
      if (priceEl) {
        const text = priceEl.innerText.replace(/[^\d,\.]/g, '');
        preco = parseFloat(text.replace(',', '.'));
      }

      // Disponibilidade
      const stockEl = document.querySelector('.product-intro__head-stock');
      const disponibilidade = stockEl ? stockEl.innerText : 'Em estoque';

      // Rating
      const ratingEl = document.querySelector('.product-intro__head-reviews');
      const rating = ratingEl ? ratingEl.innerText : null;

      return {
        titulo,
        preco,
        disponibilidade,
        rating
      };
    });

    logger.debug(`[Shein] Extraído: ${data.titulo} - $ ${data.preco}`);

    return {
      title: data.titulo || 'Não encontrado',
      price: data.preco || 0,
      currency: 'USD',
      availability: data.disponibilidade,
      rating: data.rating
    };
  }
}

module.exports = SheinScraper;