// js/modules/translator.js — Traducción completa del CV con 1 clic (ES / EN / PT)
(function () {
    'use strict';
    window.CvApp = window.CvApp || {};

    const LANG_NAMES = {
        es: 'Español',
        en: 'Inglés (English)',
        pt: 'Portugués (Português)'
    };

    function getCustomAiConfig() {
        try {
            const raw = localStorage.getItem('cv_custom_ai_config');
            if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed && parsed.provider && parsed.provider !== 'server' && parsed.apiKey?.trim()) {
                    return parsed;
                }
            }
        } catch (e) { /* ignore */ }
        return null;
    }

    function mergeTranslatedContent(cvData, translated) {
        if (translated.personal) {
            if (translated.personal.title) cvData.personalInfo.title = translated.personal.title;
            if (translated.personal.summary) cvData.personalInfo.summary = translated.personal.summary;
            if (translated.personal.address) cvData.personalInfo.address = translated.personal.address;
        }
        if (Array.isArray(translated.experience)) {
            translated.experience.forEach((tItem, idx) => {
                const target = cvData.experience.find(e => String(e.id) === String(tItem.id)) || cvData.experience[idx];
                if (target) {
                    if (tItem.position) target.position = tItem.position;
                    if (tItem.company) target.company = tItem.company;
                    if (tItem.description) target.description = tItem.description;
                }
            });
        }
        if (Array.isArray(translated.education)) {
            translated.education.forEach((tItem, idx) => {
                const target = cvData.education.find(e => String(e.id) === String(tItem.id)) || cvData.education[idx];
                if (target) {
                    if (tItem.degree) target.degree = tItem.degree;
                    if (tItem.institution) target.institution = tItem.institution;
                    if (tItem.description) target.description = tItem.description;
                }
            });
        }
        if (Array.isArray(translated.skills)) {
            translated.skills.forEach((tItem, idx) => {
                const target = cvData.skills.find(s => String(s.id) === String(tItem.id)) || cvData.skills[idx];
                if (target && tItem.name) target.name = tItem.name;
            });
        }
        if (Array.isArray(translated.impacts)) {
            translated.impacts.forEach((tItem, idx) => {
                const target = cvData.impacts.find(im => String(im.id) === String(tItem.id)) || cvData.impacts[idx];
                if (target && tItem.description) target.description = tItem.description;
            });
        }
        if (translated.coverLetter && cvData.coverLetter) {
            Object.assign(cvData.coverLetter, translated.coverLetter);
        }
    }

    function extractJsonObject(raw) {
        if (!raw || typeof raw !== 'string') return null;
        const cleaned = raw
            .replace(/<think>[\s\S]*?<\/think>/gi, '')
            .replace(/```json\s*/gi, '')
            .replace(/```/g, '')
            .trim();

        const start = cleaned.indexOf('{');
        if (start === -1) return null;

        let depth = 0;
        let inString = false;
        let escaped = false;
        for (let i = start; i < cleaned.length; i++) {
            const ch = cleaned[i];
            if (escaped) {
                escaped = false;
                continue;
            }
            if (ch === '\\' && inString) {
                escaped = true;
                continue;
            }
            if (ch === '"') {
                inString = !inString;
                continue;
            }
            if (!inString) {
                if (ch === '{') depth++;
                else if (ch === '}') {
                    depth--;
                    if (depth === 0) {
                        try {
                            return JSON.parse(cleaned.slice(start, i + 1));
                        } catch (e) {
                            return null;
                        }
                    }
                }
            }
        }
        return null;
    }

    async function translateCv(targetLang) {
        const cvData = CvApp.state.cvData;
        const selectEl = document.getElementById('cv-language-select');
        const prevLang = cvData.language || 'es';

        if (CvApp.history?.record) CvApp.history.record();
        cvData.language = targetLang;
        CvApp.saveStateImmediate();
        if (typeof CvApp.renderCVPreview === 'function') CvApp.renderCVPreview(true);

        if (targetLang === prevLang) return;

        const translateContent = confirm(`Se actualizaron los títulos y fechas a ${LANG_NAMES[targetLang]}.\n¿Deseas que la IA traduzca también todo el contenido redactado de tu CV?`);
        if (!translateContent) return;

        if (selectEl) selectEl.disabled = true;
        try {
            const response = await fetch('/api/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    question: `Traduce este CV al idioma: ${LANG_NAMES[targetLang]}`,
                    mode: 'cv-translator',
                    currentCv: cvData,
                    customConfig: getCustomAiConfig()
                })
            });

            if (!response.ok) {
                const errData = await response.json().catch(() => ({}));
                throw new Error(errData.error || 'Error al traducir con IA');
            }
            const data = await response.json();
            const raw = data.choices?.[0]?.message?.content || '';
            const parsed = extractJsonObject(raw);
            if (!parsed) {
                const preview = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim().slice(0, 160);
                throw new Error(preview
                    ? `La IA no devolvió JSON válido. Respuesta: "${preview}"`
                    : 'La IA devolvió una respuesta vacía (verifica tu API Key o el límite de tokens).');
            }

            mergeTranslatedContent(cvData, parsed);
            CvApp.saveStateImmediate();
            if (typeof CvApp.renderCVPreview === 'function') CvApp.renderCVPreview(true);
            const activeNav = document.querySelector('.editor-nav .nav-item.active');
            if (activeNav && typeof CvApp.renderActiveSection === 'function') {
                CvApp.renderActiveSection(activeNav.getAttribute('href').substring(1));
            }
        } catch (err) {
            alert('No se pudo traducir el contenido automáticamente: ' + err.message);
        } finally {
            if (selectEl) selectEl.disabled = false;
        }
    }

    function init() {
        const selectEl = document.getElementById('cv-language-select');
        if (!selectEl) return;
        selectEl.value = CvApp.state.cvData.language || 'es';
        selectEl.addEventListener('change', (e) => {
            translateCv(e.target.value);
        });
    }

    CvApp.translator = { init, translateCv };
})();
