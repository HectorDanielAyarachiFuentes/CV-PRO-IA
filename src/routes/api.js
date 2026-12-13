const express = require('express');
const fetch = require('node-fetch');
const multer = require('multer');
const { Packer } = require('docx');
const { buildNativeDocx } = require('../docxBuilder');
const {
    getGroqApiKeys,
    callCustomAI,
    buildChatMessages,
    callGroqWithFallback
} = require('../services/aiService');
const { extractCvTextFromFile } = require('../services/cvExtractor');

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 15 * 1024 * 1024 } // 15MB máx
});

function createApiRouter({ remoteFallbackUrl }) {
    const router = express.Router();

    router.post('/test-key', async (req, res) => {
        try {
            const { provider = 'gemini', apiKey = '', model = '' } = req.body;
            if (!apiKey || apiKey.trim() === '') {
                return res.status(400).json({ ok: false, error: 'Por favor proporciona una API Key válida.' });
            }

            const testMessages = [
                { role: 'user', content: 'Responde únicamente con la palabra OK si estás funcionando.' }
            ];

            const result = await callCustomAI({
                provider,
                apiKey,
                model,
                messages: testMessages,
                maxTokens: 50
            });

            const reply = result.choices?.[0]?.message?.content || 'OK';
            res.json({
                ok: true,
                provider,
                model: model || (provider === 'gemini' ? 'gemini-2.0-flash' : (provider === 'openai' ? 'gpt-4o-mini' : 'llama-3.3-70b-versatile')),
                reply: reply.trim()
            });
        } catch (error) {
            res.status(400).json({ ok: false, error: error.message });
        }
    });

    router.post('/chat', async (req, res) => {
        try {
            const { question = '', mode = 'cv-generator', history = [], currentCv = null, customConfig = null } = req.body;
            const messages = buildChatMessages({ question, mode, history, currentCv });

            if (customConfig && customConfig.apiKey && customConfig.apiKey.trim() !== '' && customConfig.provider !== 'server') {
                console.log(`[API Chat] Usando proveedor personalizado: ${customConfig.provider} (Modelo: ${customConfig.model || 'default'})`);
                const customResult = await callCustomAI({
                    provider: customConfig.provider,
                    apiKey: customConfig.apiKey,
                    model: customConfig.model,
                    messages,
                    temperature: 0.2,
                    maxTokens: 3000
                });
                return res.json(customResult);
            }

            const groqApiKeys = getGroqApiKeys();

            if (groqApiKeys.length === 0) {
                console.log(`[API Chat] No hay claves en .env local. Usando servidor de respaldo (${remoteFallbackUrl})...`);
                try {
                    const isProMode = ['ats-analyzer', 'cv-translator', 'inline-enhance'].includes(mode);
                    const fallbackBody = isProMode
                        ? {
                            ...req.body,
                            mode: 'general',
                            question: messages.map(m => `${m.role === 'system' ? '[INSTRUCCIONES DEL SISTEMA]\n' : ''}${m.content}`).join('\n\n')
                        }
                        : req.body;

                    const remoteRes = await fetch(`${remoteFallbackUrl}/api/chat`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(fallbackBody)
                    });
                    if (remoteRes.ok) {
                        const remoteData = await remoteRes.json();
                        console.log('[API Chat] Éxito a través del servidor remoto de respaldo.');
                        return res.json(remoteData);
                    }
                    const errorRemote = await remoteRes.json().catch(() => ({}));
                    console.warn(`[API Chat] Servidor remoto devolvió HTTP ${remoteRes.status}:`, errorRemote);
                } catch (err) {
                    console.warn(`[API Chat] No se pudo conectar al servidor de respaldo: ${err.message}`);
                }

                return res.status(500).json({
                    error: 'No hay claves de API (GROQ_API_KEY) configuradas en el servidor local y el servidor de respaldo no respondió. Puedes configurar tu propia API Key con el botón superior "API Key IA".'
                });
            }

            const data = await callGroqWithFallback({
                groqApiKeys,
                messages,
                temperature: 0.2,
                maxTokens: 3000
            });

            res.json(data);
        } catch (error) {
            console.error('[Servidor] Error en /api/chat:', error.message);
            res.status(500).json({ error: error.message });
        }
    });

    router.post('/upload-cv', upload.single('cvFile'), async (req, res) => {
        try {
            if (!req.file) {
                return res.status(400).json({ error: 'No se ha subido ningún archivo.' });
            }

            const result = await extractCvTextFromFile(req.file, { remoteFallbackUrl });
            res.json(result);
        } catch (error) {
            const status = error.statusCode || 500;
            if (status === 500) {
                console.error('Error procesando archivo:', error);
            }
            res.status(status).json({ error: error.statusCode ? error.message : 'Error al procesar el archivo CV.' });
        }
    });

    router.post('/export/docx', async (req, res) => {
        try {
            const { cvData } = req.body;
            if (!cvData) {
                return res.status(400).json({ error: 'Faltan datos del CV.' });
            }

            const doc = buildNativeDocx(cvData);
            const docxBuffer = await Packer.toBuffer(doc);

            const p = cvData.personalInfo || {};
            const firstName = (p.firstName || 'CV').replace(/ /g, '_');
            const lastName = (p.lastName || 'Profesional').replace(/ /g, '_');

            res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
            res.setHeader('Content-Disposition', `attachment; filename="CV_${firstName}_${lastName}.docx"`);
            res.send(docxBuffer);
        } catch (err) {
            console.error('Error en endpoint /api/export/docx:', err);
            res.status(500).json({ error: 'Error generando documento Word: ' + err.message });
        }
    });

    return router;
}

module.exports = { createApiRouter };
