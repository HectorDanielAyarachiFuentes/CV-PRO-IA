const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { cleanCvForPrompt, cleanExtractedText } = require('../src/services/cvSanitizer');

describe('cleanCvForPrompt', () => {
    it('devuelve null si el CV es nulo o no es objeto', () => {
        assert.equal(cleanCvForPrompt(null), null);
        assert.equal(cleanCvForPrompt(undefined), null);
        assert.equal(cleanCvForPrompt('invalid'), null);
    });

    it('reemplaza avatar tipo photo por marcador [foto] para ahorrar tokens', () => {
        const result = cleanCvForPrompt({
            avatar: { type: 'photo', value: 'data:image/png;base64,AAAABBBBCCCC' },
            personalInfo: { firstName: 'Ana', lastName: 'Pérez', title: 'Dev' }
        });

        assert.deepEqual(result.avatar, { type: 'photo', value: '[foto]' });
        assert.equal(result.personal.firstName, 'Ana');
        assert.equal(result.personal.lastName, 'Pérez');
    });

    it('conserva iniciales y normaliza listas faltantes como arreglos vacíos', () => {
        const result = cleanCvForPrompt({
            avatar: { type: 'initials', value: 'AP' },
            skills: [{ id: 's1', name: 'Node.js' }]
        });

        assert.deepEqual(result.avatar, { type: 'initials', value: 'AP' });
        assert.deepEqual(result.experience, []);
        assert.deepEqual(result.education, []);
        assert.deepEqual(result.skills, [{ id: 's1', name: 'Node.js', level: 'intermediate' }]);
    });
});

describe('cleanExtractedText', () => {
    it('normaliza saltos de línea y espacios redundantes', () => {
        const input = 'Hola   mundo\r\n\r\n\r\n\r\nLinea   2\t\tfin';
        assert.equal(cleanExtractedText(input), 'Hola mundo\n\nLinea 2 fin');
    });

    it('trunca el texto cuando supera maxChars', () => {
        const input = 'a'.repeat(50);
        const result = cleanExtractedText(input, 20);
        assert.ok(result.startsWith('a'.repeat(20)));
        assert.ok(result.includes('[Texto truncado por límite de tamaño]'));
    });

    it('devuelve cadena vacía si recibe entrada vacía', () => {
        assert.equal(cleanExtractedText(''), '');
        assert.equal(cleanExtractedText(null), '');
    });
});
