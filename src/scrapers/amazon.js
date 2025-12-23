const BaseScraper = require('./base.scraper');
const logger = require('../utils/logger');

class AmazonScraper extends BaseScraper {
  constructor() {
    super('amazon');
  }

  async extractData(page) {
    const data = await page.evaluate(() => {
      // Título
      const titleEl = document.querySelector('#productTitle') ||
                      document.querySelector('h1.product-title');
      const titulo = titleEl ? titleEl.innerText.trim() : null;

      // Preço
      const priceWhole = document.querySelector('.a-price-whole');
      const priceFraction = document.querySelector('.a-price-fraction');
      let preco = 0;

      if (priceWhole) {
        const whole = priceWhole.innerText.replace(/[^\d]/g, '');
        const fraction = priceFraction ? priceFraction.innerText : '00';
        preco = parseFloat(`${whole}.${fraction}`);
      } else {
        // Fallback para outros seletores
        const altPrice = document.querySelector('#priceblock_ourprice') ||
                        document.querySelector('#priceblock_dealprice');
        if (altPrice) {
          const text = altPrice.innerText.replace(/[^\d,\.]/g, '');
          preco = parseFloat(text.replace(',', '.'));
        }
      }

      // Disponibilidade
      const availEl = document.querySelector('#availability span');
      const disponibilidade = availEl ? availEl.innerText.trim() : 'Consultar';

      // Rating
      const ratingEl = document.querySelector('.a-icon-star span');
      const rating = ratingEl ? ratingEl.innerText : null;

      return {
        titulo,
        preco,
        disponibilidade,
        rating
      };
    });

    logger.debug(`[Amazon] Extraído: ${data.titulo} - R$ ${data.preco}`);

    return {
      title: data.titulo || 'Não encontrado',
      price: data.preco || 0,
      currency: 'BRL',
      availability: data.disponibilidade,
      rating: data.rating
    };
  }
}

module.exports = AmazonScraper;