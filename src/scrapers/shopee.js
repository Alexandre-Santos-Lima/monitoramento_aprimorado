const BaseScraper = require('./base.scraper');
const logger = require('../utils/logger');

class ShopeeScraper extends BaseScraper {
  constructor() {
    super('shopee');
  }

  async extractData(page) {
    const data = await page.evaluate(() => {
      // Título
      const findByPartialClass = (partial) => {
        return document.querySelector(`[class*="${partial}"]`);
      };

      const titleEl = findByPartialClass('product-name') || 
                      findByPartialClass('product-title');
      const titulo = titleEl ? titleEl.innerText : null;

      // Preço
      const priceEl = findByPartialClass('product-price') || 
                      findByPartialClass('price-current');
      let preco = 0;
      if (priceEl) {
        const text = priceEl.innerText.replace(/[^\d,]/g, '');
        preco = parseFloat(text.replace(',', '.'));
      }

      // Disponibilidade
      const stockEl = findByPartialClass('stock-');
      const disponibilidade = stockEl ? stockEl.innerText : 'Consultar';

      // Vendedor
      const sellerEl = findByPartialClass('seller-name');
      const vendedor = sellerEl ? sellerEl.innerText : null;

      return {
        titulo,
        preco,
        disponibilidade,
        vendedor
      };
    });

    logger.debug(`[Shopee] Extraído: ${data.titulo} - R$ ${data.preco}`);

    return {
      title: data.titulo || 'Não encontrado',
      price: data.preco || 0,
      currency: 'BRL',
      availability: data.disponibilidade,
      seller: data.vendedor
    };
  }
}

module.exports = ShopeeScraper;