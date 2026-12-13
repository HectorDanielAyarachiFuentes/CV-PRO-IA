const fetch = require('node-fetch');
const { cleanCvForPrompt, cleanExtractedText } = require('./cvSanitizer');

const GROQ_CHAT_MODELS = [
    'qwen/qwen3.8-27b',
    'qwen/qwen3.6-27b',
    'openai/gpt-oss-120b',
    'openai/gpt-oss-20b',
    'llama-3.3-70b-versatile',
    'llama-3.1-8b-instant'
];

const GROQ_VISION_MODELS = ['qwen/qwen3.8-27b', 'qwen/qwen3.6-27b'];

const PROVIDER_CONFIGS = {
    openai: {
        endpoint: 'https://api.openai.com/v1/chat/completions',
        defaultModel: 'gpt-4o-mini'
    },
    deepseek: {
        endpoint: 'https://api.deepseek.com/v1/chat/completions',
        defaultModel: 'deepseek-chat'
    },
    groq: {
        endpoint: 'https://api.groq.com/openai/v1/chat/completions',
        defaultModel: 'llama-3.3-70b-versatile'
    }
};

function getGroqApiKeys() {
    return Object.keys(process.env)
        .filter(key => key.startsWith('GROQ_API_KEY'))
        .map(key => process.env[key])
        .filter(Boolean);
}

/**
 * Formatea mensajes respetando las reglas de Gemini (alternancia estricta user <-> model).
 */
function formatMessagesForGemini(messages) {
    let systemInstructionText = '';
    const rawTurns = [];

    for (const msg of messages) {
        if (!msg || msg.content === undefined || msg.content === null) continue;
        const text = typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content);
        if (!text.trim()) continue;

        if (msg.role === 'system') {
            systemInstructionText += (systemInstructionText ? '\n\n' : '') + text;
        } else {
            const role = (msg.role === 'assistant' || msg.role === 'model') ? 'model' : 'user';
            rawTurns.push({ role, text });
        }
    }

    if (rawTurns.length === 0) {
        rawTurns.push({ role: 'user', text: 'Hola' });
    }

    const mergedContents = [];
    for (const turn of rawTurns) {
        if (mergedContents.length > 0 && mergedContents[mergedContents.length - 1].role === turn.role) {
            mergedContents[mergedContents.length - 1].parts.push({ text: turn.text });
        } else {
            mergedContents.push({
                role: turn.role,
                parts: [{ text: turn.text }]
            });
        }
    }

    if (mergedContents.length > 0 && mergedContents[0].role !== 'user') {
        mergedContents.unshift({ role: 'user', parts: [{ text: 'Hola' }] });
    }

    return { systemInstructionText, contents: mergedContents };
}

/**
 * Llama nativamente a la API de Google Gemini (Google AI Studio).
 */
async function callGeminiNative({ apiKey, model, messages, temperature = 0.2, maxTokens = 3000 }) {
    const cleanApiKey = apiKey.trim();
    const { systemInstructionText, contents } = formatMessagesForGemini(messages);

    const payload = {
        contents,
        generationConfig: {
            temperature,
            maxOutputTokens: maxTokens
        }
    };

    if (systemInstructionText) {
        payload.systemInstruction = {
            parts: [{ text: systemInstructionText }]
        };
    }

    let availableModels = [];
    try {
        const listRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${cleanApiKey}`);
        if (listRes.ok) {
            const listData = await listRes.json();
            if (listData.models && Array.isArray(listData.models)) {
                availableModels = listData.models
                    .filter(m => m.supportedGenerationMethods && m.supportedGenerationMethods.includes('generateContent'))
                    .map(m => m.name.replace('models/', ''));
            }
        }
    } catch (e) {
        console.warn('[Gemini] No se pudo consultar lista dinámica de modelos:', e.message);
    }

    const requested = (model && model.trim() !== '') ? model.trim() : '';
    const candidateModels = Array.from(new Set([
        requested,
        ...availableModels.filter(m => m.includes('flash')),
        ...availableModels,
        'gemini-1.5-flash',
        'gemini-1.5-flash-latest',
        'gemini-1.5-pro',
        'gemini-pro'
    ])).filter(Boolean);

    let lastError = null;

    for (const currentModel of candidateModels) {
        try {
            const url = `https://generativelanguage.googleapis.com/v1beta/models/${currentModel}:generateContent?key=${cleanApiKey}`;
            const response = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                lastError = errorData.error?.message || `HTTP ${response.status}: ${response.statusText}`;
                console.warn(`[Gemini] Modelo ${currentModel} falló (${lastError}). Intentando siguiente modelo compatible...`);
                continue;
            }

            const data = await response.json();
            const candidate = data.candidates?.[0];
            const textContent = candidate?.content?.parts?.map(p => p.text).join('') || '';

            console.log(`[Gemini] Respuesta generada exitosamente con modelo: ${currentModel}`);
            return {
                choices: [
                    {
                        message: {
                            role: 'assistant',
                            content: textContent
                        }
                    }
                ]
            };
        } catch (err) {
            lastError = err.message;
            console.warn(`[Gemini] Error con modelo ${currentModel}: ${err.message}. Probando siguiente...`);
        }
    }

    throw new Error(`[GEMINI] ${lastError}`);
}

/**
 * Llama a proveedores de IA personalizados (Google AI Studio, Groq, OpenAI, DeepSeek).
 */
async function callCustomAI({ provider = 'gemini', apiKey, model, messages, temperature = 0.2, maxTokens = 3000 }) {
    if (provider === 'gemini') {
        return await callGeminiNative({ apiKey, model, messages, temperature, maxTokens });
    }

    const config = PROVIDER_CONFIGS[provider] || PROVIDER_CONFIGS.groq;
    const selectedModel = model && model.trim() !== '' ? model.trim() : config.defaultModel;

    const response = await fetch(config.endpoint, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey.trim()}`
        },
        body: JSON.stringify({
            model: selectedModel,
            messages,
            temperature,
            max_tokens: maxTokens
        })
    });

    if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        const msg = errorData.error?.message || `HTTP ${response.status}: ${response.statusText}`;
        throw new Error(`[${provider.toUpperCase()}] ${msg}`);
    }

    return await response.json();
}

/**
 * Construye el arreglo de mensajes para el endpoint de chat según el modo.
 */
function buildChatMessages({ question = '', mode = 'cv-generator', history = [], currentCv = null }) {
    const sanitizedHistory = (Array.isArray(history) ? history.slice(-4) : []).map(msg => ({
        role: msg.role === 'ai' ? 'assistant' : msg.role,
        content: typeof msg.content === 'string' && msg.content.length > 1500
            ? msg.content.substring(0, 1500) + '... [resumido]'
            : msg.content
    }));

    const sanitizedQuestion = cleanExtractedText(question, 8000);

    if (mode === 'ats-analyzer') {
        const cleanCv = cleanCvForPrompt(currentCv);
        const systemPrompt = `Eres un experto en selección técnica y sistemas ATS (Applicant Tracking Systems).
Analiza el CV proporcionado frente a la descripción de la vacante del usuario.
Responde ÚNICAMENTE con un objeto JSON válido (sin markdown, sin \`\`\`json) con esta estructura exacta:
{
  "score": 78,
  "summary": "Breve diagnóstico de 1-2 frases sobre el encaje del candidato.",
  "matchedKeywords": ["palabra1", "palabra2"],
  "missingKeywords": ["keyword1", "keyword2"],
  "suggestions": [
    {
      "section": "summary",
      "title": "Optimizar resumen profesional para la vacante",
      "reason": "Por qué mejora el ATS",
      "proposedValue": "Nuevo texto completo sugerido para el resumen"
    },
    {
      "section": "skills",
      "title": "Añadir habilidades clave faltantes",
      "reason": "Palabras clave detectadas en la oferta",
      "proposedValue": ["Skill 1", "Skill 2"]
    }
  ]
}
Reglas:
- "section" solo puede ser "summary", "skills" o "experience". Si es "experience", incluye "experienceIndex": 0 (índice del puesto a mejorar) y "proposedValue" como texto completo mejorado de su descripción.
- Propón entre 2 y 4 sugerencias concretas, honestas y basadas en el perfil real.
--- CV DEL CANDIDATO ---
${JSON.stringify(cleanCv || {})}`;

        return [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: sanitizedQuestion }
        ];
    }

    if (mode === 'cv-translator') {
        const cleanCv = cleanCvForPrompt(currentCv);
        const systemPrompt = `Eres un traductor profesional especializado en currículums y cartas de presentación.
Traduce todos los textos del CV al idioma indicado por el usuario, manteniendo intactos los IDs, fechas (YYYY-MM), emails, teléfonos, URLs y colores.
Responde ÚNICAMENTE con un objeto JSON válido (sin markdown, sin \`\`\`json) con esta estructura:
{
  "personal": { "title": "", "summary": "", "address": "" },
  "experience": [ { "id": "", "position": "", "company": "", "description": "" } ],
  "education": [ { "id": "", "degree": "", "institution": "", "description": "" } ],
  "skills": [ { "id": "", "name": "" } ],
  "impacts": [ { "id": "", "description": "" } ],
  "coverLetter": { "jobTitle": "", "recipientTitle": "", "salutation": "", "paragraphs": [], "signoff": "" }
}
--- CV ACTUAL ---
${JSON.stringify(cleanCv || {})}`;

        return [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: sanitizedQuestion }
        ];
    }

    if (mode === 'inline-enhance') {
        const systemPrompt = `Eres un redactor experto de currículums de alto impacto.
Mejora el texto proporcionado por el usuario para que sea más claro, profesional, orientado a logros y compatible con ATS.
Responde ÚNICAMENTE con el texto mejorado en el mismo idioma del texto original, sin comillas ni explicaciones adicionales.`;

        return [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: sanitizedQuestion }
        ];
    }

    if (mode !== 'cv-generator') {
        return [
            { role: 'system', content: 'Eres un asistente experto y conciso.' },
            ...sanitizedHistory,
            { role: 'user', content: sanitizedQuestion }
        ];
    }

    const cleanCv = cleanCvForPrompt(currentCv);
    const cvActualContexto = cleanCv ? `\n--- ESTADO ACTUAL DEL CV ---\n${JSON.stringify(cleanCv)}\n----------------------------\n` : '';

    const systemPrompt = `Eres un asistente experto en Recursos Humanos diseñado para ayudar al usuario a crear o modificar su currículum profesional.
Tu objetivo es interactuar de manera amigable. Si el usuario te pide crear su CV desde cero, hazle preguntas conversacionales (1 o 2 a la vez) para obtener su información. 
Si el usuario te pide que modifiques o añadas algo al CV existente, aplica esos cambios sobre el 'ESTADO ACTUAL DEL CV' proporcionado.

IMPORTANTE: Cuando el usuario te pida explícitamente generar el CV, actualizar un dato, o cuando consideres que tienes suficiente información básica, debes responder ÚNICAMENTE con un objeto JSON válido con los datos actualizados, sin ningún texto adicional (sin markdown, sin \`\`\`json). El formato debe ser estrictamente este:
{
  "isJson": true,
  "data": {
    "avatar": { "type": "initials", "value": "INICIALES_EN_MAYUSCULAS" },
    "personal": { "firstName": "", "lastName": "", "title": "", "email": "", "phone": "", "address": "", "summary": "" },
    "experience": [ { "id": "exp-1", "position": "", "company": "", "startDate": "", "endDate": "", "description": "" } ],
    "education": [ { "id": "edu-1", "degree": "", "institution": "", "startDate": "", "endDate": "", "description": "" } ],
    "skills": [ { "id": "skill-1", "name": "", "level": "advanced" } ],
    "impacts": [ { "id": "imp-1", "description": "" } ],
    "portfolio": [ { "id": "port-1", "title": "", "img": "" } ],
    "footer": [ { "id": "foot-1", "type": "text", "label": "", "value": "" } ],
    "coverLetter": {
      "template": "modern",
      "companyName": "Nombre de la empresa",
      "jobTitle": "Puesto al que aspira",
      "recipientName": "Nombre de la persona o 'Equipo de Selección'",
      "recipientTitle": "Cargo del destinatario (opcional)",
      "companyAddress": "Ciudad, País",
      "date": "Fecha (opcional)",
      "salutation": "Estimado/a Equipo de Selección,",
      "paragraphs": [
        "Párrafo 1 introductorio conectando con la vacante...",
        "Párrafo 2 destacando logros cuantificables y experiencia clave...",
        "Párrafo 3 sobre valor diferencial y encaje cultural...",
        "Párrafo 4 de llamada a la acción y agradecimiento..."
      ],
      "signoff": "Atentamente,",
      "signature": "Nombre del candidato"
    },
    "design": { "themeColor": "", "textColorDark": "", "textColorMuted": "", "sectionTitleColor": "" }
  }
}
IMPORTANTE SOBRE CARTA DE PRESENTACIÓN (coverLetter):
- Si el usuario te pide redactar, modificar, adaptar o pulir su carta de presentación (cover letter), incluye el campo "coverLetter" en "data" con párrafos persuasivos, profesionales y alineados con su experiencia real del CV.
- Puedes sugerir o usar las plantillas: "modern" (por defecto), "executive" (elegante / serif), "sidebar" o "minimalist".
IMPORTANTE SOBRE INICIALES / AVATAR:
- Si el avatar es de tipo "initials" o si estás cambiando o generando el nombre de la persona (firstName / lastName), debes actualizar SIEMPRE "avatar": { "type": "initials", "value": "..." } con las iniciales en mayúsculas del nuevo nombre (por ejemplo: Homer Simpson -> "HS", Homero Simpson -> "HS", Bruce Wayne -> "BW"). ¡Nunca dejes las iniciales anteriores si cambias el nombre!
Asegúrate de conservar en el JSON final cualquier dato que ya existiera en el 'ESTADO ACTUAL DEL CV' si el usuario no pidió borrarlo. Sin embargo, si estás extrayendo datos de un documento nuevo proporcionado por el usuario, DEBES enviar arreglos vacíos [] para impacts, portfolio, footer y cualquier otra lista si la información no está presente en el documento, para que se borren los datos de ejemplo.
Si aún estás recolectando información y no es momento de actualizar el documento, responde de manera normal y conversacional en texto plano.${cvActualContexto}`;

    return [
        { role: 'system', content: systemPrompt },
        ...sanitizedHistory,
        { role: 'user', content: sanitizedQuestion }
    ];
}

/**
 * Rota entre claves de Groq y modelos de contingencia hasta obtener respuesta.
 */
async function callGroqWithFallback({ groqApiKeys, messages, temperature = 0.2, maxTokens = 3000 }) {
    let data = null;
    let ultimoError = null;

    for (const apiKey of groqApiKeys) {
        const keyOculta = apiKey.slice(-4);

        for (const modeloActual of GROQ_CHAT_MODELS) {
            try {
                const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${apiKey}`
                    },
                    body: JSON.stringify({
                        model: modeloActual,
                        messages,
                        temperature,
                        max_tokens: maxTokens
                    })
                });

                if (!response.ok) {
                    const errorData = await response.json().catch(() => ({}));
                    ultimoError = errorData.error?.message || `HTTP ${response.status}: ${response.statusText}`;
                    console.warn(`[API Groq] Clave ...${keyOculta} con modelo ${modeloActual} falló (${ultimoError}). Probando siguiente modelo de contingencia...`);
                    continue;
                }

                data = await response.json();
                console.log(`[API Groq] Éxito total usando modelo: ${modeloActual} (Clave ...${keyOculta})`);
                break;
            } catch (err) {
                ultimoError = err.message;
                console.warn(`[API Groq] Error de red con modelo ${modeloActual}: ${err.message}. Probando siguiente...`);
            }
        }
        if (data) break;
    }

    if (!data) {
        throw new Error(`Se agotaron los tokens en todas las claves y modelos del servidor. Configura tu propia clave gratuita con el botón "API Key IA". Último error: ${ultimoError}`);
    }

    return data;
}

module.exports = {
    GROQ_VISION_MODELS,
    getGroqApiKeys,
    formatMessagesForGemini,
    callGeminiNative,
    callCustomAI,
    buildChatMessages,
    callGroqWithFallback
};
