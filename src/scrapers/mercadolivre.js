const BaseScraper = require('./base.scraper');
const logger = require('../utils/logger');

class MercadoLivreScraper extends BaseScraper {
  constructor() {
    super('mercadolivre');
  }

  async extractData(page) {
    const data = await page.evaluate(() => {
      // Título
      const titleSelectors = [
        'h1.ui-pdp-title',
        '.ui-pdp-title',
        '.ui-search-item__title'
      ];
      let titulo = null;
      for (const selector of titleSelectors) {
        const el = document.querySelector(selector);
        if (el) {
          titulo = el.innerText;
          break;
        }
      }

      // Preço
      const metaPrice = document.querySelector('meta[itemprop="price"]');
      const priceVisual = document.querySelector('.andes-money-amount__fraction');
      let preco = 0;

      if (metaPrice) {
        preco = parseFloat(metaPrice.content);
      } else if (priceVisual) {
        const text = priceVisual.innerText.replace(/\./g, '').replace(',', '.');
        preco = parseFloat(text);
      }

      // Disponibilidade
      const stockEl = document.querySelector('.ui-pdp-buybox__quantity__available');
      const disponibilidade = stockEl ? stockEl.innerText : 'Disponível';

      // Vendedor
      const vendedorEl = document.querySelector('.ui-pdp-seller__header__title');
      const vendedor = vendedorEl ? vendedorEl.innerText : null;

      return {
        titulo,
        preco,
        disponibilidade,
        vendedor
      };
    });

    logger.debug(`[ML] Extraído: ${data.titulo} - R$ ${data.preco}`);

    return {
      title: data.titulo || 'Não encontrado',
      price: data.preco || 0,
      currency: 'BRL',
      availability: data.disponibilidade,
      seller: data.vendedor
    };
  }
}

module.exports = MercadoLivreScraper;