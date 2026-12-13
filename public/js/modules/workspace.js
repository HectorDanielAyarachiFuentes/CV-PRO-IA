// js/modules/workspace.js — Gestor de múltiples CVs y respaldo JSON
(function () {
    'use strict';
    window.CvApp = window.CvApp || {};

    const STORAGE_KEY = 'cvProWorkspaces';

    function loadStore() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed && Array.isArray(parsed.profiles) && parsed.profiles.length > 0) {
                    return parsed;
                }
            }
        } catch (e) {
            console.error('[Workspace] Error leyendo perfiles:', e);
        }
        return null;
    }

    function saveStore(store) {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
        } catch (e) {
            console.error('[Workspace] Error guardando perfiles:', e);
        }
    }

    function ensureStoreInitialized() {
        let store = loadStore();
        if (!store) {
            const currentData = JSON.parse(JSON.stringify(CvApp.state.cvData));
            const initialId = 'cv-' + Date.now();
            store = {
                activeId: initialId,
                profiles: [
                    {
                        id: initialId,
                        name: 'Mi CV Principal',
                        updatedAt: new Date().toISOString(),
                        data: currentData
                    }
                ]
            };
            saveStore(store);
        }
        return store;
    }

    function syncActiveProfileData() {
        const store = ensureStoreInitialized();
        const active = store.profiles.find(p => p.id === store.activeId) || store.profiles[0];
        if (active) {
            active.data = JSON.parse(JSON.stringify(CvApp.state.cvData));
            active.updatedAt = new Date().toISOString();
            saveStore(store);
        }
        updateHeaderLabel();
    }

    function updateHeaderLabel() {
        const labelEl = document.getElementById('workspace-active-name');
        if (!labelEl) return;
        const store = ensureStoreInitialized();
        const active = store.profiles.find(p => p.id === store.activeId) || store.profiles[0];
        labelEl.textContent = active ? active.name : 'Mi CV';
    }

    function refreshAppAfterLoad() {
        CvApp.saveStateImmediate();
        if (typeof CvApp.renderCVPreview === 'function') CvApp.renderCVPreview(true);
        const activeNav = document.querySelector('.editor-nav .nav-item.active');
        const sectionName = activeNav ? activeNav.getAttribute('href').substring(1) : 'welcome';
        if (typeof CvApp.renderActiveSection === 'function') {
            CvApp.renderActiveSection(sectionName);
        }
        updateHeaderLabel();
    }

    function switchProfile(id) {
        syncActiveProfileData();
        const store = ensureStoreInitialized();
        const target = store.profiles.find(p => p.id === id);
        if (!target) return;

        store.activeId = target.id;
        saveStore(store);
        CvApp.state.replaceCvData(JSON.parse(JSON.stringify(target.data)));
        if (CvApp.history && typeof CvApp.history.reset === 'function') {
            CvApp.history.reset();
        }
        refreshAppAfterLoad();
        renderModalList();
    }

    function createProfile(name, duplicateCurrent = true) {
        syncActiveProfileData();
        const store = ensureStoreInitialized();
        const cleanName = (name || '').trim() || `CV ${store.profiles.length + 1}`;
        const baseData = duplicateCurrent
            ? JSON.parse(JSON.stringify(CvApp.state.cvData))
            : JSON.parse(JSON.stringify(CvApp.state.defaultCvData));

        const newProfile = {
            id: 'cv-' + Date.now(),
            name: cleanName,
            updatedAt: new Date().toISOString(),
            data: baseData
        };

        store.profiles.push(newProfile);
        store.activeId = newProfile.id;
        saveStore(store);

        CvApp.state.replaceCvData(JSON.parse(JSON.stringify(newProfile.data)));
        refreshAppAfterLoad();
        renderModalList();
    }

    function renameProfile(id, newName) {
        const clean = (newName || '').trim();
        if (!clean) return;
        const store = ensureStoreInitialized();
        const target = store.profiles.find(p => p.id === id);
        if (!target) return;
        target.name = clean;
        target.updatedAt = new Date().toISOString();
        saveStore(store);
        updateHeaderLabel();
        renderModalList();
    }

    function deleteProfile(id) {
        const store = ensureStoreInitialized();
        if (store.profiles.length <= 1) {
            alert('Debes conservar al menos un perfil de CV.');
            return;
        }
        store.profiles = store.profiles.filter(p => p.id !== id);
        if (store.activeId === id) {
            store.activeId = store.profiles[0].id;
            CvApp.state.replaceCvData(JSON.parse(JSON.stringify(store.profiles[0].data)));
            refreshAppAfterLoad();
        }
        saveStore(store);
        updateHeaderLabel();
        renderModalList();
    }

    function exportJsonBackup() {
        syncActiveProfileData();
        const data = CvApp.state.cvData;
        const p = data.personalInfo || {};
        const fileName = `CV_${(p.firstName || 'Respaldo').replace(/\s+/g, '_')}_${new Date().toISOString().slice(0, 10)}.json`;
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
    }

    function importJsonBackup(file) {
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const parsed = JSON.parse(e.target.result);
                if (!parsed || typeof parsed !== 'object' || (!parsed.personalInfo && !parsed.experience)) {
                    throw new Error('El archivo JSON no tiene una estructura válida de CV Pro IA.');
                }
                const merged = {
                    ...JSON.parse(JSON.stringify(CvApp.state.defaultCvData)),
                    ...parsed
                };
                CvApp.state.replaceCvData(merged);
                syncActiveProfileData();
                refreshAppAfterLoad();
                if (typeof CvApp.showToast === 'function') {
                    CvApp.showToast('Respaldo JSON importado correctamente', 'success');
                }
                closeModal();
            } catch (err) {
                alert('Error al importar respaldo JSON: ' + err.message);
            }
        };
        reader.readAsText(file);
    }

    function renderModalList() {
        const listEl = document.getElementById('workspace-profiles-list');
        if (!listEl) return;
        const store = ensureStoreInitialized();

        listEl.innerHTML = store.profiles.map(profile => {
            const isActive = profile.id === store.activeId;
            const dateStr = new Date(profile.updatedAt).toLocaleDateString();
            const fullName = `${profile.data?.personalInfo?.firstName || ''} ${profile.data?.personalInfo?.lastName || ''}`.trim();
            return `
                <div class="workspace-item ${isActive ? 'active' : ''}" data-profile-id="${profile.id}">
                    <div class="workspace-item-info">
                        <span class="workspace-item-name">${profile.name} ${isActive ? '✓' : ''}</span>
                        <span class="workspace-item-meta">${fullName || 'Sin nombre'} • Actualizado: ${dateStr}</span>
                    </div>
                    <div class="workspace-item-actions">
                        ${!isActive ? `<button type="button" class="btn btn-sm btn-primary ws-switch-btn" data-id="${profile.id}">Abrir</button>` : ''}
                        <button type="button" class="btn btn-sm ws-rename-btn" data-id="${profile.id}" title="Renombrar" style="display:inline-flex;align-items:center;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg></button>
                        ${store.profiles.length > 1 ? `<button type="button" class="btn btn-sm btn-destructive ws-delete-btn" data-id="${profile.id}" title="Eliminar" style="display:inline-flex;align-items:center;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg></button>` : ''}
                    </div>
                </div>
            `;
        }).join('');
    }

    function openModal() {
        syncActiveProfileData();
        renderModalList();
        const modal = document.getElementById('workspace-modal');
        if (modal) modal.classList.add('open');
    }

    function closeModal() {
        const modal = document.getElementById('workspace-modal');
        if (modal) modal.classList.remove('open');
    }

    function init() {
        ensureStoreInitialized();
        updateHeaderLabel();

        const openBtn = document.getElementById('workspace-btn');
        const closeBtn = document.getElementById('workspace-modal-close');
        const modal = document.getElementById('workspace-modal');
        const createBtn = document.getElementById('ws-create-btn');
        const duplicateBtn = document.getElementById('ws-duplicate-btn');
        const nameInput = document.getElementById('ws-new-name');
        const exportJsonBtn = document.getElementById('ws-export-json-btn');
        const importJsonBtn = document.getElementById('ws-import-json-btn');
        const importJsonInput = document.getElementById('ws-import-json-input');
        const dropdownExportJson = document.getElementById('download-json-btn');
        const dropdownImportJson = document.getElementById('import-json-btn');
        const listEl = document.getElementById('workspace-profiles-list');

        if (openBtn) openBtn.addEventListener('click', openModal);
        if (closeBtn) closeBtn.addEventListener('click', closeModal);
        if (modal) {
            modal.addEventListener('click', (e) => {
                if (e.target === modal) closeModal();
            });
        }

        if (createBtn) {
            createBtn.addEventListener('click', () => {
                createProfile(nameInput?.value, false);
                if (nameInput) nameInput.value = '';
            });
        }

        if (duplicateBtn) {
            duplicateBtn.addEventListener('click', () => {
                createProfile(nameInput?.value || 'Copia de CV', true);
                if (nameInput) nameInput.value = '';
            });
        }

        if (exportJsonBtn) exportJsonBtn.addEventListener('click', exportJsonBackup);
        if (dropdownExportJson) dropdownExportJson.addEventListener('click', exportJsonBackup);

        const triggerImport = () => importJsonInput?.click();
        if (importJsonBtn) importJsonBtn.addEventListener('click', triggerImport);
        if (dropdownImportJson) dropdownImportJson.addEventListener('click', triggerImport);

        if (importJsonInput) {
            importJsonInput.addEventListener('change', (e) => {
                const file = e.target.files?.[0];
                if (file) importJsonBackup(file);
                e.target.value = '';
            });
        }

        if (listEl) {
            listEl.addEventListener('click', (e) => {
                const switchBtn = e.target.closest('.ws-switch-btn');
                const renameBtn = e.target.closest('.ws-rename-btn');
                const deleteBtn = e.target.closest('.ws-delete-btn');

                if (switchBtn) {
                    switchProfile(switchBtn.dataset.id);
                } else if (renameBtn) {
                    const id = renameBtn.dataset.id;
                    const newName = prompt('Nuevo nombre para este CV:');
                    if (newName) renameProfile(id, newName);
                } else if (deleteBtn) {
                    if (confirm('¿Eliminar este perfil de CV?')) {
                        deleteProfile(deleteBtn.dataset.id);
                    }
                }
            });
        }
    }

    CvApp.workspace = {
        init,
        syncActiveProfileData,
        exportJsonBackup,
        importJsonBackup,
        openModal
    };
})();
