const fetch = require('node-fetch');
const mammoth = require('mammoth');
const FormData = require('form-data');
const { cleanExtractedText } = require('./cvSanitizer');
const { GROQ_VISION_MODELS, getGroqApiKeys } = require('./aiService');

const IMAGE_EXT_REGEX = /\.(jpg|jpeg|png|webp|avif)$/i;

function isImageFile(mimeType, originalName) {
    return (mimeType && mimeType.startsWith('image/')) || IMAGE_EXT_REGEX.test(originalName);
}

function isPdfFile(mimeType, originalName) {
    return mimeType === 'application/pdf' || originalName.endsWith('.pdf');
}

function isWordFile(mimeType, originalName) {
    return (
        mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
        mimeType === 'application/msword' ||
        originalName.endsWith('.docx') ||
        originalName.endsWith('.doc')
    );
}

async function extractTextFromImage({ fileBuffer, mimeType, originalName, remoteFallbackUrl }) {
    const base64Image = fileBuffer.toString('base64');
    const dataUri = `data:${mimeType || 'image/jpeg'};base64,${base64Image}`;
    const groqApiKeys = getGroqApiKeys();

    if (groqApiKeys.length === 0 && remoteFallbackUrl) {
        console.log(`[Upload Vision] Sin claves locales. Reenviando imagen al servidor de respaldo (${remoteFallbackUrl})...`);
        try {
            const form = new FormData();
            form.append('cvFile', fileBuffer, {
                filename: originalName,
                contentType: mimeType
            });
            const remoteRes = await fetch(`${remoteFallbackUrl}/api/upload-cv`, {
                method: 'POST',
                body: form,
                headers: form.getHeaders()
            });
            if (remoteRes.ok) {
                return { remoteResponse: await remoteRes.json() };
            }
        } catch (remoteErr) {
            console.warn(`[Upload Vision] Falló fallback remoto: ${remoteErr.message}`);
        }
    }

    for (const apiKey of groqApiKeys) {
        for (const vModel of GROQ_VISION_MODELS) {
            try {
                const vResponse = await fetch('https://api.groq.com/openai/v1/chat/completions', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${apiKey}`
                    },
                    body: JSON.stringify({
                        model: vModel,
                        messages: [
                            {
                                role: 'user',
                                content: [
                                    {
                                        type: 'text',
                                        text: 'Analiza minuciosamente esta imagen (es un currículum, certificado de estudios, diploma o constancia laboral). Extrae de forma limpia, estructurada y completa toda la información relevante legible: datos personales, títulos obtenidos, institución, fechas, tecnologías, habilidades y detalles importantes.'
                                    },
                                    {
                                        type: 'image_url',
                                        image_url: { url: dataUri }
                                    }
                                ]
                            }
                        ],
                        max_tokens: 2500
                    })
                });

                if (vResponse.ok) {
                    const vData = await vResponse.json();
                    console.log(`[Qwen Vision] Imagen procesada exitosamente con modelo: ${vModel}`);
                    return { text: vData.choices[0].message.content };
                }
            } catch (err) {
                console.warn(`[Qwen Vision] Falló modelo ${vModel}:`, err.message);
            }
        }
    }

    const error = new Error('No se pudo procesar la imagen con los modelos Qwen Vision de Groq.');
    error.statusCode = 500;
    throw error;
}

/**
 * Extrae y limpia texto desde archivos PDF, Word (.docx/.doc) o imágenes.
 */
async function extractCvTextFromFile(file, { remoteFallbackUrl } = {}) {
    const fileBuffer = file.buffer;
    const mimeType = file.mimetype || '';
    const originalName = (file.originalname || '').toLowerCase();
    const isImage = isImageFile(mimeType, originalName);

    let text = '';

    if (isImage) {
        const visionResult = await extractTextFromImage({
            fileBuffer,
            mimeType,
            originalName: file.originalname,
            remoteFallbackUrl
        });
        if (visionResult.remoteResponse) {
            return visionResult.remoteResponse;
        }
        text = visionResult.text;
    } else if (isPdfFile(mimeType, originalName)) {
        const { extractText } = await import('unpdf');
        const data = await extractText(new Uint8Array(fileBuffer));
        text = Array.isArray(data.text) ? data.text.join('\n') : data.text;
    } else if (isWordFile(mimeType, originalName)) {
        const result = await mammoth.extractRawText({ buffer: fileBuffer });
        text = result.value;
    } else {
        const error = new Error('Formato no soportado. Por favor sube un PDF, Word (.docx) o Imagen (.jpg, .png).');
        error.statusCode = 400;
        throw error;
    }

    if (!text || text.trim() === '') {
        const error = new Error('No se pudo extraer texto legible del archivo.');
        error.statusCode = 400;
        throw error;
    }

    return {
        text: cleanExtractedText(text),
        isImage
    };
}

module.exports = {
    extractCvTextFromFile,
    isImageFile,
    isPdfFile,
    isWordFile
};
