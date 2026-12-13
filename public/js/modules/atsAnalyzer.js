// js/modules/atsAnalyzer.js — Analizador de Vacante y Compatibilidad ATS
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

    function computeLocalAtsFallback(jobText, cvData) {
        const stopWords = new Set(['para', 'como', 'con', 'sin', 'por', 'que', 'los', 'las', 'una', 'uno', 'del', 'sobre', 'the', 'and', 'for', 'with', 'you', 'are', 'from', 'that', 'this', 'will', 'your', 'have']);
        const extractTokens = (str) => (str || '')
            .toLowerCase()
            .replace(/[^\p{L}\p{N}+#.\s]/gu, ' ')
            .split(/\s+/)
            .filter(w => w.length >= 3 && !stopWords.has(w));

        const jobFreq = {};
        extractTokens(jobText).forEach(w => { jobFreq[w] = (jobFreq[w] || 0) + 1; });

        const topKeywords = Object.entries(jobFreq)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 18)
            .map(([word]) => word);

        const cvText = JSON.stringify({
            title: cvData.personalInfo?.title,
            summary: cvData.personalInfo?.summary,
            experience: cvData.experience,
            skills: cvData.skills
        }).toLowerCase();

        const matchedKeywords = topKeywords.filter(k => cvText.includes(k));
        const missingKeywords = topKeywords.filter(k => !cvText.includes(k)).slice(0, 10);
        const score = topKeywords.length > 0 ? Math.round((matchedKeywords.length / topKeywords.length) * 100) : 50;

        return {
            score,
            summary: 'Análisis local por coincidencia de palabras clave (sin conexión a IA).',
            matchedKeywords,
            missingKeywords,
            suggestions: missingKeywords.length > 0 ? [{
                section: 'skills',
                title: 'Añadir palabras clave detectadas en la vacante',
                reason: 'Estas palabras aparecen en la oferta y no están en tu CV.',
                proposedValue: missingKeywords.slice(0, 5)
            }] : []
        };
    }

    function applySuggestion(suggestion) {
        const cvData = CvApp.state.cvData;
        if (CvApp.history?.record) CvApp.history.record();

        if (suggestion.section === 'summary' && typeof suggestion.proposedValue === 'string') {
            cvData.personalInfo.summary = suggestion.proposedValue;
        } else if (suggestion.section === 'experience' && typeof suggestion.proposedValue === 'string') {
            const idx = Number.isInteger(suggestion.experienceIndex) ? suggestion.experienceIndex : 0;
            if (cvData.experience[idx]) {
                cvData.experience[idx].description = suggestion.proposedValue;
            }
        } else if (suggestion.section === 'skills' && Array.isArray(suggestion.proposedValue)) {
            const existing = new Set((cvData.skills || []).map(s => (s.name || '').toLowerCase()));
            suggestion.proposedValue.forEach((skillName, i) => {
                if (skillName && !existing.has(skillName.toLowerCase())) {
                    cvData.skills.push({
                        id: Date.now() + i,
                        name: skillName,
                        level: 'intermediate'
                    });
                }
            });
        }

        CvApp.saveStateImmediate();
        if (typeof CvApp.renderCVPreview === 'function') CvApp.renderCVPreview(true);
        const activeNav = document.querySelector('.editor-nav .nav-item.active');
        if (activeNav && typeof CvApp.renderActiveSection === 'function') {
            CvApp.renderActiveSection(activeNav.getAttribute('href').substring(1));
        }
    }

    function renderResults(result) {
        const resultsEl = document.getElementById('ats-results-container');
        if (!resultsEl) return;

        const score = Math.max(0, Math.min(100, Number(result.score) || 0));
        const matched = Array.isArray(result.matchedKeywords) ? result.matchedKeywords : [];
        const missing = Array.isArray(result.missingKeywords) ? result.missingKeywords : [];
        const suggestions = Array.isArray(result.suggestions) ? result.suggestions : [];

        resultsEl.innerHTML = `
            <div class="ats-score-box">
                <div class="ats-score-circle">${score}%</div>
                <div>
                    <strong>Compatibilidad ATS</strong>
                    <p style="margin:0.2rem 0 0 0; font-size:0.85rem;">${result.summary || ''}</p>
                </div>
            </div>
            <div>
                <strong style="font-size:0.85rem;">Palabras clave presentes (${matched.length})</strong>
                <div class="ats-keywords-wrap" style="margin-top:0.35rem;">
                    ${matched.map(k => `<span class="ats-chip matched">✓ ${k}</span>`).join('') || '<span style="font-size:0.8rem;color:var(--color-muted-text)">Ninguna detectada</span>'}
                </div>
            </div>
            <div>
                <strong style="font-size:0.85rem;">Palabras clave faltantes (${missing.length})</strong>
                <div class="ats-keywords-wrap" style="margin-top:0.35rem;">
                    ${missing.map(k => `<span class="ats-chip missing">+ ${k}</span>`).join('') || '<span style="font-size:0.8rem;color:var(--color-muted-text)">¡Excelente cobertura!</span>'}
                </div>
            </div>
            ${suggestions.length > 0 ? `
                <div style="display:flex;flex-direction:column;gap:0.6rem;">
                    <strong style="font-size:0.85rem;">Mejoras recomendadas</strong>
                    ${suggestions.map((s, idx) => `
                        <div class="ats-suggestion-card">
                            <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;">
                                <h4>${s.title || 'Sugerencia'}</h4>
                                <button type="button" class="btn btn-sm btn-primary ats-apply-btn" data-idx="${idx}">Aplicar cambio</button>
                            </div>
                            ${s.reason ? `<span style="font-size:0.78rem;color:var(--color-muted-text);">${s.reason}</span>` : ''}
                            <div class="ats-suggestion-preview">${Array.isArray(s.proposedValue) ? s.proposedValue.join(', ') : (s.proposedValue || '')}</div>
                        </div>
                    `).join('')}
                </div>
            ` : ''}
        `;

        resultsEl.querySelectorAll('.ats-apply-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const idx = parseInt(btn.dataset.idx, 10);
                if (suggestions[idx]) {
                    applySuggestion(suggestions[idx]);
                    btn.textContent = '✓ Aplicado';
                    btn.disabled = true;
                }
            });
        });
    }

    async function runAnalysis() {
        const input = document.getElementById('ats-job-input');
        const analyzeBtn = document.getElementById('ats-analyze-btn');
        const resultsEl = document.getElementById('ats-results-container');
        const jobText = input?.value?.trim() || '';

        if (jobText.length < 20) {
            alert('Pega la descripción de la vacante (al menos 20 caracteres) para analizarla.');
            return;
        }

        if (analyzeBtn) {
            analyzeBtn.disabled = true;
            analyzeBtn.textContent = 'Analizando...';
        }
        if (resultsEl) {
            resultsEl.innerHTML = '<p style="font-size:0.9rem;color:var(--color-muted-text);">Comparando tu CV con la oferta laboral...</p>';
        }

        try {
            const response = await fetch('/api/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    question: jobText,
                    mode: 'ats-analyzer',
                    currentCv: CvApp.state.cvData,
                    customConfig: getCustomAiConfig()
                })
            });

            if (!response.ok) throw new Error('No se pudo conectar con la IA');
            const data = await response.json();
            const rawContent = (data.choices?.[0]?.message?.content || '')
                .replace(/<think>[\s\S]*?<\/think>/gi, '')
                .replace(/```json\s*/gi, '')
                .replace(/```/g, '')
                .trim();
            const jsonMatch = rawContent.match(/\{[\s\S]*\}/);
            if (!jsonMatch) throw new Error('Respuesta no estructurada');
            const parsed = JSON.parse(jsonMatch[0]);
            renderResults(parsed);
        } catch (err) {
            console.warn('[ATS Analyzer] Usando análisis local:', err.message);
            renderResults(computeLocalAtsFallback(jobText, CvApp.state.cvData));
        } finally {
            if (analyzeBtn) {
                analyzeBtn.disabled = false;
                analyzeBtn.textContent = 'Analizar Vacante';
            }
        }
    }

    function init() {
        const openBtn = document.getElementById('ats-analyzer-btn');
        const closeBtn = document.getElementById('ats-modal-close');
        const modal = document.getElementById('ats-modal');
        const analyzeBtn = document.getElementById('ats-analyze-btn');

        if (openBtn) openBtn.addEventListener('click', () => modal?.classList.add('open'));
        if (closeBtn) closeBtn.addEventListener('click', () => modal?.classList.remove('open'));
        if (modal) {
            modal.addEventListener('click', (e) => {
                if (e.target === modal) modal.classList.remove('open');
            });
        }
        if (analyzeBtn) analyzeBtn.addEventListener('click', runAnalysis);
    }

    CvApp.atsAnalyzer = { init, runAnalysis };
})();
