const BaseScraper = require('./base.scraper');
const logger = require('../utils/logger');

class AliExpressScraper extends BaseScraper {
  constructor() {
    super('aliexpress');
  }

  async extractData(page) {
    const data = await page.evaluate(() => {
      // Título
      const titleEl = document.querySelector('h1.product-title-text') ||
                      document.querySelector('.product-name');
      const titulo = titleEl ? titleEl.innerText.trim() : null;

      // Preço
      const priceEl = document.querySelector('.product-price-value') ||
                      document.querySelector('.uniform-banner-box-price');
      let preco = 0;
      if (priceEl) {
        const text = priceEl.innerText.replace(/[^\d,\.]/g, '');
        preco = parseFloat(text.replace(',', '.'));
      }

      // Disponibilidade
      const stockEl = document.querySelector('.product-quantity-tip');
      const disponibilidade = stockEl ? stockEl.innerText : 'Disponível';

      // Rating e vendas
      const ratingEl = document.querySelector('.overview-rating-average');
      const rating = ratingEl ? ratingEl.innerText : null;

      const ordersEl = document.querySelector('.product-reviewer-sold');
      const orders = ordersEl ? ordersEl.innerText : null;

      return {
        titulo,
        preco,
        disponibilidade,
        rating,
        orders
      };
    });

    logger.debug(`[AliExpress] Extraído: ${data.titulo} - $ ${data.preco}`);

    return {
      title: data.titulo || 'Não encontrado',
      price: data.preco || 0,
      currency: 'USD',
      availability: data.disponibilidade,
      rating: data.rating,
      orders: data.orders
    };
  }
}

module.exports = AliExpressScraper;