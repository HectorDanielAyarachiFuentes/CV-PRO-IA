// js/modules/inlineAi.js — Micro-asistencia IA por bloque y contadores de longitud
(function () {
    'use strict';
    window.CvApp = window.CvApp || {};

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

    function updateCounter(textarea, counterEl, maxRecommended) {
        if (!textarea || !counterEl) return;
        const len = textarea.value.length;
        const words = textarea.value.trim() ? textarea.value.trim().split(/\s+/).length : 0;
        counterEl.textContent = `${words} palabras • ${len} car.${len > maxRecommended ? ' (muy largo)' : ''}`;
        counterEl.classList.toggle('is-long', len > maxRecommended);
    }

    async function enhanceText(textarea, modeType, btn) {
        const currentText = textarea.value.trim();
        if (!currentText) {
            alert('Escribe primero un borrador para que la IA pueda mejorarlo.');
            return;
        }

        const originalHtml = btn.innerHTML;
        btn.disabled = true;
        btn.textContent = 'Mejorando...';

        const instruction = modeType === 'quantify'
            ? `Reescribe este texto añadiendo enfoque en resultados, verbos de acción y métricas concretas (usa placeholders como [X%] si falta el dato exacto):\n\n${currentText}`
            : `Mejora la redacción profesional de este texto para un CV moderno y compatible con ATS:\n\n${currentText}`;

        try {
            const response = await fetch('/api/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    question: instruction,
                    mode: 'inline-enhance',
                    customConfig: getCustomAiConfig()
                })
            });

            if (!response.ok) throw new Error('Error al conectar con la IA');
            const data = await response.json();
            const improved = data.choices?.[0]?.message?.content?.trim();
            if (!improved) throw new Error('Respuesta vacía');

            if (CvApp.history?.record) CvApp.history.record();
            textarea.value = improved;
            textarea.dispatchEvent(new Event('input', { bubbles: true }));
        } catch (err) {
            alert('No se pudo mejorar el texto: ' + err.message);
        } finally {
            btn.disabled = false;
            btn.innerHTML = originalHtml;
        }
    }

    function attachToForm(container) {
        if (!container) return;
        const targets = container.querySelectorAll('textarea[data-field="summary"], textarea[data-field="description"]');
        targets.forEach(textarea => {
            if (textarea.dataset.inlineAiAttached) return;
            textarea.dataset.inlineAiAttached = 'true';

            const field = textarea.dataset.field;
            const maxRecommended = field === 'summary' ? 450 : 600;

            const toolbar = document.createElement('div');
            toolbar.className = 'inline-ai-toolbar';

            const actions = document.createElement('div');
            actions.className = 'inline-ai-actions';

            const enhanceBtn = document.createElement('button');
            enhanceBtn.type = 'button';
            enhanceBtn.className = 'btn-inline-ai';
            enhanceBtn.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/></svg> Mejorar con IA';
            enhanceBtn.addEventListener('click', () => enhanceText(textarea, 'enhance', enhanceBtn));

            const quantifyBtn = document.createElement('button');
            quantifyBtn.type = 'button';
            quantifyBtn.className = 'btn-inline-ai';
            quantifyBtn.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg> Cuantificar';
            quantifyBtn.addEventListener('click', () => enhanceText(textarea, 'quantify', quantifyBtn));

            actions.appendChild(enhanceBtn);
            actions.appendChild(quantifyBtn);

            const counter = document.createElement('span');
            counter.className = 'char-counter-badge';
            updateCounter(textarea, counter, maxRecommended);
            textarea.addEventListener('input', () => updateCounter(textarea, counter, maxRecommended));

            toolbar.appendChild(actions);
            toolbar.appendChild(counter);
            textarea.insertAdjacentElement('afterend', toolbar);
        });
    }

    CvApp.inlineAi = { attachToForm };
})();
