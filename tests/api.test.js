const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createApp } = require('../src/server');

describe('API endpoints', () => {
    let server;
    let baseUrl;

    before(async () => {
        const app = createApp();
        await new Promise((resolve) => {
            server = http.createServer(app);
            server.listen(0, '127.0.0.1', () => {
                const { port } = server.address();
                baseUrl = `http://127.0.0.1:${port}`;
                resolve();
            });
        });
    });

    after(async () => {
        if (server) {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    it('POST /api/test-key devuelve 400 si falta apiKey', async () => {
        const res = await fetch(`${baseUrl}/api/test-key`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ provider: 'gemini', apiKey: '' })
        });
        assert.equal(res.status, 400);
        const data = await res.json();
        assert.equal(data.ok, false);
    });

    it('POST /api/upload-cv devuelve 400 si no se adjunta archivo', async () => {
        const res = await fetch(`${baseUrl}/api/upload-cv`, {
            method: 'POST'
        });
        assert.equal(res.status, 400);
        const data = await res.json();
        assert.ok(data.error);
    });

    it('POST /api/export/docx devuelve 400 si falta cvData', async () => {
        const res = await fetch(`${baseUrl}/api/export/docx`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({})
        });
        assert.equal(res.status, 400);
    });

    it('POST /api/export/docx genera un archivo DOCX válido cuando recibe cvData', async () => {
        const res = await fetch(`${baseUrl}/api/export/docx`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                cvData: {
                    personalInfo: {
                        firstName: 'Lucía',
                        lastName: 'Gómez',
                        title: 'Ingeniera de Software',
                        email: 'lucia@example.com'
                    },
                    experience: [],
                    education: [],
                    skills: []
                }
            })
        });

        assert.equal(res.status, 200);
        assert.equal(
            res.headers.get('content-type'),
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        );
        const buffer = Buffer.from(await res.arrayBuffer());
        // DOCX es un contenedor ZIP (firma PK)
        assert.equal(buffer.subarray(0, 2).toString('utf8'), 'PK');
    });
});
