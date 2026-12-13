const express = require('express');
const path = require('path');
require('dotenv').config();

const { createApiRouter } = require('./routes/api');

const REMOTE_API_FALLBACK = process.env.REMOTE_API_FALLBACK || 'https://cv-pro-ia.onrender.com';

function createApp() {
    const app = express();

    app.use(express.json({ limit: '10mb' }));
    app.use(express.static(path.join(__dirname, '../public')));
    app.use('/api', createApiRouter({ remoteFallbackUrl: REMOTE_API_FALLBACK }));

    return app;
}

if (require.main === module) {
    const port = process.env.PORT || 3000;
    const app = createApp();
    app.listen(port, () => {
        console.log(`Servidor iniciado con éxito en http://localhost:${port}`);
    });
}

module.exports = { createApp };
