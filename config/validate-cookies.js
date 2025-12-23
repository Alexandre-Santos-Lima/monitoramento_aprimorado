const fs = require('fs');
const path = require('path');

const platforms = ['mercadolivre', 'shopee', 'shein', 'amazon', 'aliexpress'];

platforms.forEach(platform => {
  const cookiePath = path.join(__dirname, 'cookies', `${platform}.json`);
  try {
    const cookies = JSON.parse(fs.readFileSync(cookiePath, 'utf-8'));
    if (cookies.length === 0) {
      console.warn(`⚠️  Cookies vazios para ${platform}`);
    } else {
      console.log(`✅ ${platform}: ${cookies.length} cookies carregados`);
    }
  } catch (err) {
    console.error(`❌ Erro ao carregar cookies de ${platform}:`, err.message);
  }
});