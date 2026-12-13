const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { formatMessagesForGemini, buildChatMessages } = require('../src/services/aiService');

describe('formatMessagesForGemini', () => {
    it('extrae system instructions y fusiona turnos consecutivos del mismo rol', () => {
        const messages = [
            { role: 'system', content: 'Regla 1' },
            { role: 'system', content: 'Regla 2' },
            { role: 'user', content: 'Hola' },
            { role: 'user', content: '¿Cómo estás?' },
            { role: 'assistant', content: 'Muy bien' }
        ];

        const { systemInstructionText, contents } = formatMessagesForGemini(messages);
        assert.equal(systemInstructionText, 'Regla 1\n\nRegla 2');
        assert.equal(contents.length, 2);
        assert.equal(contents[0].role, 'user');
        assert.equal(contents[0].parts.length, 2);
        assert.equal(contents[1].role, 'model');
    });

    it('antepone un turno user si la conversación empieza con model', () => {
        const { contents } = formatMessagesForGemini([
            { role: 'assistant', content: 'Bienvenido' }
        ]);
        assert.equal(contents[0].role, 'user');
        assert.equal(contents[1].role, 'model');
    });
});

describe('buildChatMessages', () => {
    it('limita el historial a los últimos 4 mensajes y normaliza rol ai a assistant', () => {
        const history = [
            { role: 'user', content: '1' },
            { role: 'ai', content: '2' },
            { role: 'user', content: '3' },
            { role: 'ai', content: '4' },
            { role: 'user', content: '5' }
        ];

        const result = buildChatMessages({
            question: 'Pregunta final',
            mode: 'general',
            history
        });

        // 1 system + 4 history + 1 current user = 6
        assert.equal(result.length, 6);
        assert.equal(result[1].content, '2');
        assert.equal(result[1].role, 'assistant');
        assert.equal(result[5].content, 'Pregunta final');
    });

    it('incluye el estado del CV limpio en modo cv-generator', () => {
        const result = buildChatMessages({
            question: 'Mejora mi perfil',
            mode: 'cv-generator',
            currentCv: {
                personalInfo: { firstName: 'Carlos', lastName: 'Ruiz' }
            }
        });

        assert.equal(result[0].role, 'system');
        assert.ok(result[0].content.includes('ESTADO ACTUAL DEL CV'));
        assert.ok(result[0].content.includes('Carlos'));
    });

    it('construye prompts especializados para ats-analyzer, cv-translator e inline-enhance', () => {
        const ats = buildChatMessages({
            question: 'Buscamos Dev Node.js',
            mode: 'ats-analyzer',
            currentCv: { personalInfo: { firstName: 'Ana' } }
        });
        assert.ok(ats[0].content.includes('sistemas ATS'));
        assert.ok(ats[0].content.includes('Ana'));

        const tr = buildChatMessages({
            question: 'Traduce al inglés',
            mode: 'cv-translator',
            currentCv: { personalInfo: { firstName: 'Luis' } }
        });
        assert.ok(tr[0].content.includes('traductor profesional'));
        assert.ok(tr[0].content.includes('Luis'));

        const inline = buildChatMessages({
            question: 'Desarrollé APIs',
            mode: 'inline-enhance'
        });
        assert.ok(inline[0].content.includes('redactor experto'));
    });
});
