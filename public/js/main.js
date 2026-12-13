// script.js — Orquestador principal (modularizado)
// Los módulos individuales están en js/ y exponen funciones a través de window.CvApp
document.addEventListener('DOMContentLoaded', () => {

    // --- REFERENCIAS DOM ---
    const formWrapper = document.getElementById('form-section-wrapper');
    const downloadPdfBtn = document.getElementById('download-pdf-btn');
    const downloadHtmlBtn = document.getElementById('download-html-btn');
    const downloadTypstBtn = document.getElementById('download-typst-btn');
    const downloadWordBtn = document.getElementById('download-word-btn');
    const resetCvBtn = document.getElementById('reset-cv-btn');
    const themeToggleBtn = document.getElementById('theme-toggle-btn');
    const toggleFullscreenBtn = document.getElementById('toggle-fullscreen-btn');
    const shareCvBtn = document.getElementById('share-cv-btn');
    const cvPreviewWrapper = document.getElementById('cv-preview-wrapper');
    const aboutBtn = document.getElementById('about-btn');
    const aboutModal = document.getElementById('about-modal');
    const modalCloseBtn = document.getElementById('modal-close-btn');
    const undoBtn = document.getElementById('undo-btn');
    const redoBtn = document.getElementById('redo-btn');

    const aboutAudio = new Audio('assets/audio/Dulce-song.mp3');

    // Alias cortos para el acceso a los módulos
    const state = CvApp.state;

    // --- FORM RENDERERS ---
    let formRenderers = {};

    const renderForm = (html) => {
        formWrapper.innerHTML = html;
        if (CvApp.inlineAi && typeof CvApp.inlineAi.attachToForm === 'function') {
            CvApp.inlineAi.attachToForm(formWrapper);
        }
        requestAnimationFrame(() => formWrapper.querySelector('.form-section')?.classList.add('active'));
    };

    // --- RENDER CV PREVIEW ---
    const renderCVPreview = (force = false) => {
        const cvData = state.cvData;
        const themeColor = cvData.themeColor || '#525f7f';
        document.documentElement.style.setProperty('--primary-accent', themeColor);
        const layout = cvData.layout || 'classic';
        cvPreviewWrapper.dataset.layout = layout;

        const pageCfg = cvData.pageSettings || { format: 'a4', density: 'normal', showPageBreaks: true };
        cvPreviewWrapper.classList.remove('page-a4', 'page-letter', 'density-compact', 'density-normal', 'density-comfortable', 'show-page-breaks');
        cvPreviewWrapper.classList.add(pageCfg.format === 'letter' ? 'page-letter' : 'page-a4');
        cvPreviewWrapper.classList.add(`density-${pageCfg.density || 'normal'}`);
        if (pageCfg.showPageBreaks !== false) {
            cvPreviewWrapper.classList.add('show-page-breaks');
        }

        if (CvApp.activeDocMode === 'letter') {
            if (CvApp.coverLetterRenderer && typeof CvApp.coverLetterRenderer.render === 'function') {
                cvPreviewWrapper.innerHTML = CvApp.coverLetterRenderer.render(cvData);
            }
            if (CvApp.templateHelpers && typeof CvApp.templateHelpers.ensureReadableContrast === 'function') {
            CvApp.templateHelpers.ensureReadableContrast(cvPreviewWrapper);
        }

        if (document.body.classList.contains('fullscreen-preview')) {
                cvPreviewWrapper.setAttribute('contenteditable', 'true');
            }
            return;
        }

        // En modo pantalla completa solo evitamos pisar el DOM si no se forzó el renderizado
        if (document.body.classList.contains('fullscreen-preview') && !force) {
            return;
        }

        if (document.body.classList.contains('read-only-mode') && cvData.customHtml) {
            cvPreviewWrapper.innerHTML = cvData.customHtml;
            return;
        }

        const templateFn = state.templates[layout];
        if (typeof templateFn !== 'function') {
            console.error(`La plantilla "${layout}" no existe o no es una función.`);
            cvPreviewWrapper.innerHTML = `<div style="padding:2rem; text-align:center; color:red;">Error: La plantilla seleccionada no se pudo cargar.</div>`;
            return;
        }
        try {
            cvPreviewWrapper.innerHTML = templateFn(cvData, CvApp.templateHelpers);
        } catch (err) {
            console.error(`Error al renderizar plantilla "${layout}":`, err);
            cvPreviewWrapper.innerHTML = `<div style="padding:2rem; text-align:center; color:#dc3545;"><h3>Error al generar vista previa</h3><p>Los datos ingresados no pudieron procesarse con la plantilla "${layout}".</p></div>`;
            return;
        }

        // Inyectar secciones personalizadas en el área principal del template renderizado
        if (cvData.customSections && cvData.customSections.length > 0) {
            const mainEl = cvPreviewWrapper.querySelector('[data-cv-background="main"] main, [data-cv-background="main"]') ||
                cvPreviewWrapper.querySelector('main') ||
                cvPreviewWrapper.firstElementChild;
            if (mainEl) {
                const accentColor = cvData.themeColor || '#333';
                const textColor = cvData.textColorDark || '#222';
                const titleColor = cvData.sectionTitleColor || accentColor;
                const customHtml = cvData.customSections.map(cs =>
                    `<div style="margin-top:1.5rem;">
                        <h3 style="font-family:var(--font-heading);font-size:1rem;font-weight:600;color:${titleColor};border-bottom:2px solid ${titleColor};padding-bottom:.25rem;margin-bottom:1rem;display:inline-block;text-transform:uppercase;">${cs.title || 'NUEVA SECCIÓN'}</h3>
                        <p style="font-size:.85rem;line-height:1.65;color:${textColor};white-space:pre-wrap;">${cs.content || ''}</p>
                    </div>`
                ).join('');
                mainEl.insertAdjacentHTML('beforeend', customHtml);
            }
        }

        if (CvApp.templateHelpers && typeof CvApp.templateHelpers.ensureReadableContrast === 'function') {
            CvApp.templateHelpers.ensureReadableContrast(cvPreviewWrapper);
        }

        if (document.body.classList.contains('fullscreen-preview')) {
            cvPreviewWrapper.setAttribute('contenteditable', 'true');
            setTimeout(CvApp.markAvatarClickable, 50);
        }
    };

    // Inicialización del modo de documento ('cv' o 'letter')
    CvApp.activeDocMode = CvApp.activeDocMode || 'cv';

    const setDocMode = (mode) => {
        if (typeof CvApp.syncFromInlinePreview === 'function') {
            CvApp.syncFromInlinePreview();
        }
        CvApp.activeDocMode = mode;
        const tabCv = document.getElementById('tab-mode-cv');
        const tabLetter = document.getElementById('tab-mode-letter');
        if (tabCv) tabCv.classList.toggle('active', mode === 'cv');
        if (tabLetter) tabLetter.classList.toggle('active', mode === 'letter');
        renderCVPreview(true);
    };
    CvApp.setDocMode = setDocMode;

    // Exponer renderCVPreview para que los módulos puedan llamarlo
    CvApp.renderCVPreview = renderCVPreview;

    // --- SET ACTIVE SECTION ---
    const setActiveSection = (sectionName) => {
        if (!sectionName) return;
        localStorage.setItem('cvProLastSection', sectionName);

        // Si el usuario entra a la sección de la carta, cambiar vista previa a la carta
        if (sectionName === 'cover-letter') {
            setDocMode('letter');
        } else if (CvApp.activeDocMode === 'letter' && (sectionName === 'design' || sectionName === 'experience' || sectionName === 'skills' || sectionName === 'education')) {
            // Si el usuario vuelve a secciones puras de CV, regresar la vista previa a CV
            setDocMode('cv');
        }

        document.querySelectorAll('.editor-nav .nav-item').forEach(item => item.classList.toggle('active', item.getAttribute('href') === `#${sectionName}`));

        const renderer = formRenderers[sectionName];
        if (typeof renderer === 'function') {
            let activeSubTab = null;
            if (sectionName === 'design') {
                const activeTabEl = formWrapper.querySelector('.design-tab.active');
                if (activeTabEl) activeSubTab = activeTabEl.dataset.tab;
            }
            renderer();

            if (sectionName === 'design') {
                document.querySelectorAll('.layout-selector .mini-preview-container').forEach(container => {
                    const layoutCard = container.closest('.layout-card');
                    if (layoutCard) {
                        const layoutName = layoutCard.dataset.layout;
                        const templateFn = state.templates[layoutName];
                        if (templateFn) {
                            try {
                                container.innerHTML = templateFn(state.cvData, CvApp.templateHelpers);
                                const child = container.firstElementChild;
                                if (child) {
                                    const containerWidth = container.clientWidth || 120;
                                    const scale = containerWidth / 794;
                                    child.style.width = '794px';
                                    child.style.height = '1123px';
                                    child.style.transform = `scale(${scale})`;
                                    child.style.transformOrigin = 'top left';
                                    child.style.pointerEvents = 'none';
                                }
                            } catch (err) {
                                console.warn(`Error al renderizar mini-previsualización de "${layoutName}":`, err);
                            }
                        }
                    }
                });

                if (activeSubTab) {
                    const designTabs = formWrapper.querySelectorAll('.design-tab');
                    const designContents = formWrapper.querySelectorAll('.design-content');
                    designTabs.forEach(t => t.classList.toggle('active', t.dataset.tab === activeSubTab));
                    designContents.forEach(c => c.classList.toggle('active', c.dataset.content === activeSubTab));
                }
            }

            if (sectionName === 'structure') {
                setupDragAndDrop();
            }
            if (sectionName === 'design') {
                setupDesignHighlightListeners();
            }
        } else {
            console.error(`No se encontró un renderer para la sección: "${sectionName}"`);
            formWrapper.innerHTML = `<div class="form-section active"><h2 class="section-title">Error</h2><p>No se pudo cargar esta sección.</p></div>`;
        }
    };

    // Exponer setActiveSection para que los módulos puedan llamarlo
    CvApp.setActiveSection = setActiveSection;

    // --- DRAG & DROP LOGIC ---
    const setupDragAndDrop = () => {
        const list = document.getElementById('section-order-list');
        if (!list || list._hasDragDropListeners) return;
        list._hasDragDropListeners = true;

        let draggedItem = null;

        list.addEventListener('dragstart', e => {
            draggedItem = e.target;
            setTimeout(() => e.target.classList.add('dragging'), 0);
        });

        list.addEventListener('dragend', e => {
            if (!draggedItem) return;
            draggedItem.classList.remove('dragging');
            draggedItem = null;
            const newOrder = [...list.querySelectorAll('.draggable-item')].map(item => item.dataset.sectionKey);
            state.cvData.sectionOrder = newOrder;
            CvApp.updateAndRender();
        });

        list.addEventListener('dragover', e => {
            e.preventDefault();
            if (!draggedItem) return;
            const afterElement = [...list.querySelectorAll('.draggable-item:not(.dragging)')].reduce((closest, child) => {
                const box = child.getBoundingClientRect();
                const offset = e.clientY - box.top - box.height / 2;
                return (offset < 0 && offset > closest.offset) ? { offset: offset, element: child } : closest;
            }, { offset: Number.NEGATIVE_INFINITY }).element;

            if (afterElement == null) { list.appendChild(draggedItem); }
            else { list.insertBefore(draggedItem, afterElement); }
        });
    };

    // --- DESIGN HIGHLIGHT LISTENERS ---
    const setupDesignHighlightListeners = () => {
        const highlightableElements = formWrapper.querySelectorAll('[data-highlight-selector]');

        highlightableElements.forEach(element => {
            if (element._hasHighlightListeners) return;
            element._hasHighlightListeners = true;
            const selector = element.dataset.highlightSelector;
            if (!selector) return;

            element.addEventListener('mouseenter', () => {
                cvPreviewWrapper.querySelectorAll(selector).forEach(el => {
                    el.style.transition = 'outline 0.2s ease';
                    el.style.outline = '2px dashed var(--primary-accent)';
                });
            });
            element.addEventListener('mouseleave', () => {
                cvPreviewWrapper.querySelectorAll(selector).forEach(el => el.style.outline = 'none');
            });
        });
    };

    // --- THEME & FULLSCREEN ---
    const handleThemeToggle = () => {
        const currentTheme = document.body.dataset.editorTheme || 'light';
        const newTheme = currentTheme === 'light' ? 'dark' : 'light';
        document.body.dataset.editorTheme = newTheme;
        localStorage.setItem('cvProEditorTheme', newTheme);
    };

    const handleFullscreenToggle = () => {
        const isFullscreen = document.body.classList.toggle('fullscreen-preview');
        if (isFullscreen) {
            cvPreviewWrapper.setAttribute('contenteditable', 'true');
            CvApp.history.initFsHistory();
            renderCVPreview(true);
            setTimeout(CvApp.markAvatarClickable, 100);
        } else {
            cvPreviewWrapper.removeAttribute('contenteditable');
            CvApp.hideInlineToolbar();
            CvApp.hideAvatarPanel();
            if (typeof CvApp.syncFromInlinePreview === 'function') {
                CvApp.syncFromInlinePreview();
            }
            if (typeof CvApp.saveStateImmediate === 'function') {
                CvApp.saveStateImmediate();
            } else if (typeof CvApp.saveState === 'function') {
                CvApp.saveState(true);
            }
            CvApp.history.clearFsHistory();
            renderCVPreview();
        }
    };

    const applySavedTheme = () => {
        const savedTheme = localStorage.getItem('cvProEditorTheme');
        if (savedTheme) {
            document.body.dataset.editorTheme = savedTheme;
        }
    };

    // --- RESET ---
    const resetCvData = () => {
        CvApp.showModal("Confirmar Limpieza", "¿Estás seguro de que quieres limpiar todo el formulario? Se perderán todos los cambios y se volverá a los datos de ejemplo.", "confirm", (confirmed) => {
            if (confirmed) {
                state.replaceCvData(JSON.parse(JSON.stringify(state.defaultCvData)));

                document.querySelectorAll('.form-section input.invalid, .form-section textarea.invalid').forEach(el => {
                    el.classList.remove('invalid');
                });

                CvApp.saveState(true);
                setActiveSection('welcome');
                CvApp.resetHistory();
                renderCVPreview();
            }
        });
    };

    // --- FORM EVENT HANDLERS ---
    const handleFormInput = (e) => {
        const { target } = e;
        const cvData = state.cvData;
        const section = target.closest('.form-section')?.dataset.section;
        if (!section) return;

        const inputHandlers = {
            personal: () => {
                cvData.personalInfo[target.name] = target.value;
                if ((target.name === 'firstName' || target.name === 'lastName') && cvData.avatar?.type === 'initials') {
                    if (!cvData.avatar.isCustom) {
                        const newInitials = CvApp.templateHelpers ? CvApp.templateHelpers.getInitials(cvData.personalInfo) : '';
                        if (newInitials) {
                            cvData.avatar.value = newInitials;
                            const initialsInput = document.getElementById('initials-input');
                            if (initialsInput) initialsInput.value = newInitials;
                            const panelInitials = document.getElementById('avatar-panel-initials');
                            if (panelInitials) panelInitials.value = newInitials;
                        }
                    }
                }
            },
            experience: () => handleDynamicListInput(target, 'experience'),
            education: () => handleDynamicListInput(target, 'education'),
            impacts: () => handleDynamicListInput(target, 'impacts'),
            portfolio: () => handleDynamicListInput(target, 'portfolio'),
            avatar: () => {
                const handler = {
                    'initials-input': () => {
                        const val = target.value.toUpperCase();
                        cvData.avatar = { type: 'initials', value: val, isCustom: val.length > 0 };
                    },
                    'image-url-input': () => cvData.avatar = { type: 'url', value: target.value },
                    'svg-code-input': () => cvData.avatar = { type: 'svg', value: target.value },
                    'quote-input': () => cvData.avatar = { type: 'quote', value: target.value },
                    'qr-url-input': () => cvData.avatar = { type: 'qr', value: target.value },
                }[target.id];
                handler?.();
            },
            design: () => {
                if (target.id === 'custom-color-picker') cvData.themeColor = target.value;
                else if (target.dataset.colorType) {
                    cvData[target.dataset.colorType] = target.value;
                    setActiveSection('design');
                } else if (target.dataset.bgInputTarget) {
                    const targetType = target.dataset.bgInputTarget;
                    cvData[`background${targetType.charAt(0).toUpperCase() + targetType.slice(1)}`] = target.value;
                }
            },
            'cover-letter': () => {
                if (!cvData.coverLetter) cvData.coverLetter = {};
                if (target.name === 'paragraphs') {
                    cvData.coverLetter.paragraphs = target.value.split('\n\n').map(p => p.trim()).filter(Boolean);
                } else if (target.name) {
                    cvData.coverLetter[target.name] = target.value;
                }
            }
        };

        (inputHandlers[section] || inputHandlers[target.id])?.();
        CvApp.updateAndRender();
    };

    const handleDynamicListInput = (target, section) => {
        const cvData = state.cvData;
        const itemEl = target.closest('.item');
        if (!itemEl) return;
        const itemId = itemEl.dataset.id;
        const itemIndex = cvData[section].findIndex(i => i.id == itemId);
        if (itemIndex === -1) return;

        const item = cvData[section][itemIndex];
        if (item) {
            item[target.name] = target.type === 'checkbox' ? target.checked : target.value;
            if (target.name === 'current') {
                const endDateInput = itemEl.querySelector('input[name="endDate"]');
                if (endDateInput) {
                    endDateInput.disabled = target.checked;
                    if (target.checked) {
                        endDateInput.classList.remove('invalid');
                        const validationMessageEl = itemEl.querySelector('[data-validation-for="dateRange"]');
                        if (validationMessageEl) {
                            validationMessageEl.textContent = '';
                        }
                    }
                }
                if (target.checked) item.endDate = '';
            } else if (target.name === 'startDate' || target.name === 'endDate') {
                CvApp.validateDateRange(itemEl);
            }
            if (section === 'portfolio') {
                if (target.name === 'img') {
                    const previewImg = itemEl.querySelector('.portfolio-preview');
                    previewImg.src = target.value || 'https://via.placeholder.com/100x75/e9ecef/6c757d?text=Vista';
                }
                if (target.name === 'title') {
                    itemEl.querySelector('.item-header h4').textContent = target.value || 'Nuevo Proyecto';
                }
            }
        }
    };

    const triggerAiCoverLetterGeneration = () => {
        const cvData = state.cvData;
        const letter = cvData.coverLetter || {};
        const p = cvData.personalInfo || {};

        const chatWindow = document.getElementById('ai-chat-window');
        const chatInput = document.getElementById('ai-chat-input');
        const chatSend = document.getElementById('ai-chat-send');

        if (chatWindow && chatWindow.classList.contains('hidden')) {
            chatWindow.classList.remove('hidden');
        }

        const comp = letter.companyName ? `en la empresa ${letter.companyName}` : '';
        const job = letter.jobTitle || p.title || 'mi perfil profesional';
        const prompt = `Redacta una carta de presentación profesional, convincente y moderna para postular al puesto de ${job} ${comp}. Conecta mi experiencia y habilidades de mi CV con la vacante y resalta el valor que puedo aportar.`;

        if (chatInput) {
            chatInput.value = prompt;
            chatInput.focus();
        }

        if (typeof CvApp.showToast === 'function') {
            CvApp.showToast("Solicitando a la IA la redacción de tu carta...", "info");
        }

        if (chatSend) {
            setTimeout(() => {
                chatSend.click();
            }, 180);
        }
    };
    CvApp.triggerAiCoverLetterGeneration = triggerAiCoverLetterGeneration;

    const handleFormClick = (e) => {
        const cvData = state.cvData;
        const colorPalettes = state.colorPalettes;
        const loadedIcons = state.loadedIcons;
        const button = e.target.closest('button, .avatar-tab, .icon-option, .layout-card, .color-dot, .gradient-swatch, .gradient-tab, .design-tab, .palette-swatch, .background-target-selector');
        if (!button) return;

        if (button.id === 'ai-generate-letter-btn' || button.closest('#ai-generate-letter-btn')) {
            e.preventDefault();
            triggerAiCoverLetterGeneration();
            return;
        }

        const section = button.dataset.section || button.closest('.form-section')?.dataset.section;
        const action = getActionFromElement(button);

        const actionHandlers = {
            switchAvatarTab: (btn) => {
                const parent = btn.closest('.form-section');
                if (!parent) return;
                cvData.avatar.type = btn.dataset.type;
                parent.querySelectorAll('.avatar-tab').forEach(tab => tab.classList.remove('active'));
                btn.classList.add('active');
                parent.querySelectorAll('.avatar-content').forEach(content => content.classList.toggle('active', content.dataset.content === btn.dataset.type));
            },
            add: () => handleAddItem(section),
            delete: () => { cvData[section] = cvData[section].filter(i => i.id != button.dataset.id); },
            switchTab: () => {
                cvData.avatar.type = button.dataset.type;
                if (button.dataset.type === 'icon' && loadedIcons.length > 0) {
                    cvData.avatar.value = loadedIcons[0];
                }
            },
            selectIcon: () => { cvData.avatar = { type: 'icon', value: button.dataset.iconPath }; },
            removePhoto: () => { cvData.avatar = { type: 'photo', value: '' }; },
            selectLayout: (btn) => {
                cvData.layout = btn.dataset.layout;
                const selector = btn.closest('.layout-selector');
                if (selector) {
                    selector.querySelectorAll('.layout-card').forEach(card => {
                        card.classList.toggle('active', card === btn);
                    });
                }
            },
            selectColor: () => { cvData.themeColor = button.dataset.colorValue; },
            selectPalette: () => {
                const palette = colorPalettes[button.dataset.paletteIndex];
                cvData.themeColor = palette.accent;
                cvData.textColorDark = palette.dark;
                cvData.textColorLight = palette.light;
                cvData.textColorMuted = palette.muted;
                cvData.sectionTitleColor = palette.title || '';
            },
            resetColors: () => Object.assign(cvData, colorPalettes[0]),
            selectGradient: () => {
                const targetType = button.closest('.gradient-content-wrapper').dataset.bgTypeTarget;
                const propertyName = `background${targetType.charAt(0).toUpperCase() + targetType.slice(1)}`;
                cvData[propertyName] = button.dataset.gradientValue;
            },
            switchBgTarget: () => {
                const targetType = button.dataset.bgTarget;
                const parent = button.closest('.design-content');
                parent.querySelectorAll('.background-target-selector').forEach(s => s.classList.remove('active'));
                button.classList.add('active');
                parent.querySelectorAll('.gradient-content-wrapper').forEach(w => w.style.display = w.dataset.bgTypeTarget === targetType ? 'block' : 'none');
            },
            switchGradientTab: () => switchTab(button, '.gradient-tab', '.gradient-content'),
            switchDesignTab: () => switchTab(button, '.design-tab', '.design-content'),
        };

        if (actionHandlers[action]) {
            actionHandlers[action](button);

            const isUiOnlyAction = action.toLowerCase().includes('tab') || action === 'switchBgTarget';

            if (section && !isUiOnlyAction) {
                if ((section === 'design' && action !== 'selectLayout') || action === 'delete') {
                    setActiveSection(section);
                }
            }

            if (!isUiOnlyAction) CvApp.updateAndRender(true);
        }
    };

    const getActionFromElement = (el) => {
        if (el.dataset.action) return el.dataset.action;
        const classMap = { 'avatar-tab': 'switchAvatarTab', 'icon-option': 'selectIcon', 'layout-card': 'selectLayout', 'color-dot': 'selectColor', 'gradient-swatch': 'selectGradient', 'gradient-tab': 'switchGradientTab', 'design-tab': 'switchDesignTab', 'palette-swatch': 'selectPalette', 'background-target-selector': 'switchBgTarget' };
        for (const className in classMap) {
            if (el.classList.contains(className)) return classMap[className];
        }
        if (el.id === 'reset-colors-btn') return 'resetColors';
        if (el.id === 'remove-photo-btn') return 'removePhoto';
        return null;
    };

    const handleAddItem = (section) => {
        const cvData = state.cvData;
        if (section === 'footer') {
            const typeInput = document.getElementById('footer-item-type');
            const labelInput = document.getElementById('footer-item-label');
            const valueInput = document.getElementById('footer-item-value');
            if (valueInput.value.trim()) {
                cvData.footer.push({ id: Date.now(), type: typeInput.value, label: labelInput.value.trim(), value: valueInput.value.trim() });
                labelInput.value = ''; valueInput.value = '';
            }
            return;
        }
        const newItem = {
            impacts: { id: Date.now(), description: '' },
            portfolio: { id: Date.now(), title: 'Nuevo Proyecto', img: '' },
            experience: { id: Date.now(), description: '' },
            education: { id: Date.now(), description: '' },
        }[section] || { id: Date.now() };

        if (cvData[section]) cvData[section].push(newItem);
    };

    const switchTab = (tabElement, tabSelector, contentSelector) => {
        const parent = tabElement.closest('.form-section, .design-content, .gradient-content-wrapper');
        if (!parent) return;

        const tabName = tabElement.dataset.tab;

        parent.querySelectorAll(tabSelector).forEach(tab => {
            tab.classList.remove('active');
        });
        tabElement.classList.add('active');

        parent.querySelectorAll(contentSelector).forEach(content => content.classList.remove('active'));
        parent.querySelector(`${contentSelector}[data-content="${tabName}"]`)?.classList.add('active');
    };

    // --- INITIALIZATION ---
    async function postInitLoading() {
        applySavedTheme();

        // 1. Carga crítica que bloquea la interfaz (las plantillas)
        await CvApp.loadTemplates();

        // 2. Construimos los form renderers DESPUÉS de cargar las plantillas
        formRenderers = CvApp.buildFormRenderers(renderForm);

        // 3. Renderiza la interfaz inicial
        const lastSection = localStorage.getItem('cvProLastSection');
        if (!document.body.classList.contains('read-only-mode')) {
            setActiveSection(lastSection || 'welcome');
            const activeBgTarget = document.querySelector('.background-target-selector.active')?.dataset.bgTarget || 'main';
            document.querySelectorAll('.gradient-content-wrapper').forEach(w => {
                w.style.display = w.dataset.bgTypeTarget === activeBgTarget ? 'block' : 'none';
            });

            document.querySelectorAll('.form-section.active input, .form-section.active textarea').forEach(input => {
                CvApp.validateInput(input);
            });
            document.querySelectorAll('.form-section.active .item').forEach(itemEl => {
                CvApp.validateDateRange(itemEl);
            });
        }
        renderCVPreview();
        CvApp.initBaseline();

        // 4. Carga diferida de recursos menos urgentes
        Promise.all([
            CvApp.loadGradientPresets(),
            CvApp.loadIcons()
        ]).then(() => {
            renderCVPreview();
            const currentSection = localStorage.getItem('cvProLastSection');
            if (currentSection === 'design' || currentSection === 'avatar') {
                setActiveSection(currentSection);
            }
        });
    }

    async function init() {
        const urlParams = new URLSearchParams(window.location.search);
        let sharedData = urlParams.get('data');
        
        if (!sharedData && window.location.hash && window.location.hash.startsWith('#cv=')) {
            sharedData = window.location.hash.substring(4);
        }

        if (sharedData) {
            const loadingScreen = document.getElementById('loading-screen');
            if (loadingScreen) loadingScreen.style.display = 'flex';

            setTimeout(async () => {
                try {
                    let jsonString = null;
                    
                    if (typeof LZString !== 'undefined') {
                        jsonString = LZString.decompressFromEncodedURIComponent(sharedData);
                    }
                    
                    if (!jsonString) {
                        jsonString = atob(decodeURIComponent(sharedData));
                    }

                    const parsedData = JSON.parse(jsonString);
                    Object.assign(state.cvData, parsedData);

                    document.body.classList.add('read-only-mode');
                } catch (error) {
                    console.error("Error al decodificar los datos compartidos:", error);
                    CvApp.showToast("El enlace parece estar dañado. Cargando la versión por defecto.", "error");
                    CvApp.loadState(); 
                }
                
                await postInitLoading();
                if (loadingScreen) loadingScreen.style.display = 'none';
            }, 100);
            
        } else {
            CvApp.loadState();
            await postInitLoading();
        }

        // --- EVENT LISTENERS (EXPORTACIÓN Y CONTROL) ---
        downloadPdfBtn.addEventListener('click', () => CvApp.exporter.downloadPdf('paged'));
        const downloadPdfPagedBtn = document.getElementById('download-pdf-paged-btn');
        const downloadPdfContinuousBtn = document.getElementById('download-pdf-continuous-btn');
        if (downloadPdfPagedBtn) {
            downloadPdfPagedBtn.addEventListener('click', () => CvApp.exporter.downloadPdf('paged'));
        }
        if (downloadPdfContinuousBtn) {
            downloadPdfContinuousBtn.addEventListener('click', () => CvApp.exporter.downloadPdf('continuous'));
        }
        downloadHtmlBtn.addEventListener('click', CvApp.exporter.downloadHtml);
        if (downloadTypstBtn) {
            downloadTypstBtn.addEventListener('click', CvApp.exporter.downloadTypst);
        }
        if (downloadWordBtn) {
            downloadWordBtn.addEventListener('click', CvApp.exporter.downloadWord);
        }
        shareCvBtn.addEventListener('click', CvApp.exporter.shareCv);

        // --- Dropdown de Exportación (Word, HTML, Typst) ---
        const exportDropdownWrapper = document.getElementById('export-dropdown-wrapper');
        const exportDropdownBtn = document.getElementById('export-dropdown-btn');

        if (exportDropdownBtn && exportDropdownWrapper) {
            exportDropdownBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                const isOpen = exportDropdownWrapper.classList.toggle('open');
                exportDropdownBtn.setAttribute('aria-expanded', isOpen);
            });

            // Cerrar menú al hacer clic en cualquiera de las opciones
            exportDropdownWrapper.querySelectorAll('.dropdown-menu-item').forEach(item => {
                item.addEventListener('click', () => {
                    exportDropdownWrapper.classList.remove('open');
                    exportDropdownBtn.setAttribute('aria-expanded', 'false');
                });
            });

            // Cerrar menú al hacer clic fuera
            document.addEventListener('click', (e) => {
                if (!exportDropdownWrapper.contains(e.target)) {
                    exportDropdownWrapper.classList.remove('open');
                    exportDropdownBtn.setAttribute('aria-expanded', 'false');
                }
            });
        }
        themeToggleBtn.addEventListener('click', handleThemeToggle);
        toggleFullscreenBtn.addEventListener('click', handleFullscreenToggle);
        resetCvBtn.addEventListener('click', resetCvData);

        // --- Selector de Modo de Documento: CV vs Carta de Presentación ---
        const tabCv = document.getElementById('tab-mode-cv');
        const tabLetter = document.getElementById('tab-mode-letter');
        if (tabCv) {
            tabCv.addEventListener('click', () => setDocMode('cv'));
        }
        if (tabLetter) {
            tabLetter.addEventListener('click', () => setDocMode('letter'));
        }

        // --- Historial: botones y teclado ---
        if (undoBtn) {
            undoBtn.addEventListener('click', CvApp.applyUndo);
            undoBtn.addEventListener('mousedown', (e) => e.preventDefault());
        }
        if (redoBtn) {
            redoBtn.addEventListener('click', CvApp.applyRedo);
            redoBtn.addEventListener('mousedown', (e) => e.preventDefault());
        }
        document.addEventListener('keydown', (e) => {
            if (!(e.ctrlKey || e.metaKey)) return;
            const inFs = document.body.classList.contains('fullscreen-preview');
            const isInlineEditing = inFs && cvPreviewWrapper.contains(document.activeElement);
            if (isInlineEditing) return;

            if (!e.shiftKey && e.key === 'z') {
                const canUndo = inFs
                    ? (CvApp.history.fsHistoryStack.length > 0 || CvApp.history.historyStack.length > 0)
                    : CvApp.history.historyStack.length > 0;
                if (canUndo) {
                    e.preventDefault();
                    CvApp.applyUndo();
                }
            } else if (e.key === 'y' || (e.shiftKey && e.key === 'z')) {
                const canRedo = inFs
                    ? (CvApp.history.fsRedoStack.length > 0)
                    : false;
                if (canRedo) {
                    e.preventDefault();
                    CvApp.applyRedo();
                }
            }
        });
        CvApp.updateHistoryBtns();

        // About modal
        aboutBtn.addEventListener('click', (e) => {
            e.preventDefault();
            aboutModal.classList.add('show');
            aboutAudio.play().catch(err => console.log("Audio play blocked:", err));
        });
        modalCloseBtn.addEventListener('click', () => {
            aboutModal.classList.remove('show');
            aboutAudio.pause();
            aboutAudio.currentTime = 0;
        });
        aboutModal.addEventListener('click', (e) => {
            if (e.target === aboutModal) {
                aboutModal.classList.remove('show');
                aboutAudio.pause();
                aboutAudio.currentTime = 0;
            }
        });

        // Nav
        document.querySelectorAll('.editor-nav .nav-item').forEach(item => {
            item.addEventListener('click', (e) => {
                e.preventDefault();
                item.blur();
                setActiveSection(item.getAttribute('href').substring(1));
            });
        });

        // Inline editor & avatar panel
        CvApp.setupInlineEditorListeners();
        CvApp.setupAvatarEditorPanel();

        // Form events
        formWrapper.addEventListener('input', (e) => {
            handleFormInput(e);
            if (e.target.name !== 'startDate' && e.target.name !== 'endDate') {
                CvApp.validateInput(e.target);
            }
        });
        formWrapper.addEventListener('click', handleFormClick);

        formWrapper.addEventListener('submit', (e) => {
            if (e.target.id === 'skills-form') {
                e.preventDefault();
                const nameInput = e.target.querySelector('#skillName');
                const level = e.target.querySelector('#skillLevel').value;
                if (nameInput.value.trim()) {
                    state.cvData.skills.push({ id: Date.now(), name: nameInput.value.trim(), level });
                    CvApp.updateAndRender(true);
                    setActiveSection('skills');
                }
            }
        });

        formWrapper.addEventListener('change', async (e) => {
            if (e.target.dataset.pageSetting) {
                const key = e.target.dataset.pageSetting;
                state.cvData.pageSettings = state.cvData.pageSettings || { format: 'a4', density: 'normal', showPageBreaks: true };
                state.cvData.pageSettings[key] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
                CvApp.updateAndRender(true);
                return;
            }
            if (e.target.id === 'photo-input' && e.target.files[0]) {
                const base64 = await CvApp.resizeImageAndGetBase64(e.target.files[0], 250);
                state.cvData.avatar = { type: 'photo', value: base64 };
                CvApp.updateAndRender(true);
                setActiveSection('avatar');
            }
        });

        // Preview navigation
        cvPreviewWrapper.addEventListener('click', CvApp.handlePreviewElementClick);

        // Exponer helpers y arrancar módulos Pro
        CvApp.renderCVPreview = renderCVPreview;
        CvApp.renderActiveSection = (sec) => setActiveSection(sec);
        if (CvApp.workspace && typeof CvApp.workspace.init === 'function') CvApp.workspace.init();
        if (CvApp.atsAnalyzer && typeof CvApp.atsAnalyzer.init === 'function') CvApp.atsAnalyzer.init();
        if (CvApp.translator && typeof CvApp.translator.init === 'function') CvApp.translator.init();
    }

    init();
});