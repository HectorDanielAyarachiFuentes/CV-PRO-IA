/**
 * Filtra el objeto CV para enviar únicamente datos semánticos relevantes a la IA.
 * Elimina imágenes en Base64, cachés SVG, gradientes y metadatos internos que inflan los tokens.
 */
function cleanCvForPrompt(cv) {
    if (!cv || typeof cv !== 'object') return null;
    return {
        avatar: cv.avatar ? {
            type: cv.avatar.type || 'initials',
            value: cv.avatar.type === 'initials' ? (cv.avatar.value || '') : (cv.avatar.type === 'photo' ? '[foto]' : (cv.avatar.value || ''))
        } : { type: 'initials', value: '' },
        personal: cv.personalInfo ? {
            firstName: cv.personalInfo.firstName || '',
            lastName: cv.personalInfo.lastName || '',
            title: cv.personalInfo.title || '',
            email: cv.personalInfo.email || '',
            phone: cv.personalInfo.phone || '',
            address: cv.personalInfo.address || '',
            summary: cv.personalInfo.summary || '',
            website: cv.personalInfo.website || ''
        } : {},
        experience: Array.isArray(cv.experience) ? cv.experience.map(e => ({
            id: e.id,
            position: e.position || '',
            company: e.company || '',
            startDate: e.startDate || '',
            endDate: e.endDate || '',
            current: Boolean(e.current),
            description: e.description || ''
        })) : [],
        education: Array.isArray(cv.education) ? cv.education.map(e => ({
            id: e.id,
            degree: e.degree || '',
            institution: e.institution || '',
            startDate: e.startDate || '',
            endDate: e.endDate || '',
            current: Boolean(e.current),
            description: e.description || ''
        })) : [],
        skills: Array.isArray(cv.skills) ? cv.skills.map(s => ({
            id: s.id,
            name: s.name || '',
            level: s.level || 'intermediate'
        })) : [],
        impacts: Array.isArray(cv.impacts) ? cv.impacts.map(i => ({
            id: i.id,
            description: i.description || ''
        })) : [],
        portfolio: Array.isArray(cv.portfolio) ? cv.portfolio.map(p => ({
            id: p.id,
            title: p.title || ''
        })) : [],
        footer: Array.isArray(cv.footer) ? cv.footer.map(f => ({
            id: f.id,
            type: f.type || 'text',
            label: f.label || '',
            value: f.value || ''
        })) : [],
        coverLetter: cv.coverLetter ? {
            template: cv.coverLetter.template || 'modern',
            companyName: cv.coverLetter.companyName || '',
            jobTitle: cv.coverLetter.jobTitle || '',
            recipientName: cv.coverLetter.recipientName || '',
            recipientTitle: cv.coverLetter.recipientTitle || '',
            companyAddress: cv.coverLetter.companyAddress || '',
            date: cv.coverLetter.date || '',
            salutation: cv.coverLetter.salutation || '',
            paragraphs: Array.isArray(cv.coverLetter.paragraphs) ? cv.coverLetter.paragraphs : [],
            signoff: cv.coverLetter.signoff || '',
            signature: cv.coverLetter.signature || ''
        } : null,
        design: {
            themeColor: cv.themeColor || '',
            textColorDark: cv.textColorDark || '',
            textColorMuted: cv.textColorMuted || '',
            sectionTitleColor: cv.sectionTitleColor || ''
        }
    };
}

/**
 * Limpia y normaliza texto extraído para no desperdiciar tokens con espacios o saltos redundantes.
 */
function cleanExtractedText(text, maxChars = 7500) {
    if (!text) return '';
    let cleaned = text
        .replace(/\r\n/g, '\n')
        .replace(/[ \t]+/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    if (cleaned.length > maxChars) {
        cleaned = cleaned.substring(0, maxChars) + '\n... [Texto truncado por límite de tamaño]';
    }
    return cleaned;
}

module.exports = {
    cleanCvForPrompt,
    cleanExtractedText
};
