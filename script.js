// Sistema de Rifas - JavaScript
class RaffleSystem {
    constructor() {
        // IMPORTANTE: Reemplaza <TU_IP_LOCAL_AQUI> con la dirección IP de tu PC en la red local.
        // La URL base de la API ahora es una ruta relativa.
        // Esto permite que el frontend se comunique con el backend sin importar
        // la IP o el dominio, siempre que se sirvan desde el mismo origen.
        this.apiBaseUrl = ''; // URL base para la API (ruta relativa)
        this.raffles = this.loadRaffles();
        this.settings = this.loadSettings(); // Las configuraciones siguen en localStorage
        this.currentRaffle = null;
        this.editingRaffleId = null;
        this.deletingRaffleId = null;
        this.resettingRaffleId = null;
        this.deletingParticipantId = null; // Para saber qué participante eliminar
        this.isAuthenticated = false; // Controla si el usuario ya ingresó el PIN
        this.countdownInterval = null; // Para el temporizador de cuenta regresiva
        this.pendingParticipant = null; // Guarda los datos del participante antes de confirmar el pago
        this.pendingSection = null; // Guarda la sección a la que se quiere acceder
        this.adminSortColumn = 'name'; // Columna de ordenamiento por defecto
        this.adminSortDirection = 'asc'; // Dirección de ordenamiento por defecto
        this.lastScrollY = window.scrollY; // Para la visibilidad del footer
        this.pendingAction = null; // Guarda una acción a ejecutar después de la autenticación
        this.init();
    }

    async init() {
        this.handleFooterVisibility(); // Ejecutar al inicio para establecer el estado correcto
        this.setupEventListeners();
        this.applySettings();
        await this.loadRafflesFromDB(); // Cargar rifas desde la base de datos
        this.fetchDollarPrice(); // Obtener precio del dólar al iniciar
    }

    // Almacenamiento Local
    saveRaffles() {
        // Esta función ya no es necesaria para las rifas, pero la dejamos por si se usa en otro lado.
        // La fuente de verdad ahora es la base de datos.
        console.warn("saveRaffles() está obsoleto. Los datos se guardan en la DB.");
    }

    // Carga inicial de rifas desde la base de datos
    async loadRafflesFromDB() {
        const recentRafflesList = document.getElementById('recent-raffles-list');
        // Mostrar un indicador de carga mientras se obtienen los datos
        if (recentRafflesList) {
            recentRafflesList.innerHTML = '<div class="list-loader"><div class="spinner"></div><p>Cargando rifas...</p></div>';
        }
        try {
            const response = await fetch(`${this.apiBaseUrl}/api/raffles`);
            if (!response.ok) throw new Error('No se pudieron cargar las rifas desde el servidor.');
            const contentType = (response.headers.get('content-type') || '').toLowerCase();
            if (!contentType.includes('application/json')) {
                // If the server returned HTML (e.g. index.html) or plain text, read it and show a clearer error
                const text = await response.text();
                throw new Error(`Respuesta inválida del servidor (no JSON). Respuesta: ${text.substring(0, 200)}`);
            }
            this.raffles = await response.json();
            this.updateDashboard(); // Esto incluye la llamada a updateRecentRaffles()
            this.updateRaffleSelectors();
        } catch (error) {
            this.showToast(error.message, 'error');
            console.error("Error cargando rifas:", error);
        }
    }
    
    loadRaffles() {
        const saved = localStorage.getItem('raffles');
        return saved ? JSON.parse(saved) : [];
    }

    saveSettings() {
        localStorage.setItem('raffleSettings', JSON.stringify(this.settings));
    }

    loadSettings() {
        const saved = localStorage.getItem('raffleSettings');
        // El PIN ahora es fijo y no se puede cambiar desde la UI.
        const defaults = { primaryColor: '#8B5CF6', theme: 'dark', pin: '2020', paymentMethods: ['Pago Móvil'], manualDollarPrice: null };
        const settings = saved ? JSON.parse(saved) : defaults;
        // Forzar tema oscuro y el PIN por defecto, ignorando cualquier PIN guardado previamente.
        return { ...defaults, ...settings, theme: 'dark', pin: '2020' };
    }

    // Event Listeners
    setupEventListeners() {
        const that = this;

        // Navegación
        document.querySelectorAll('.nav-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                // Reproducir sonido de clic
                const clickSound = document.getElementById('click-sound');
                if (clickSound) {
                    clickSound.currentTime = 0; // Reiniciar el sonido por si se hace clic rápido
                    clickSound.play().catch(error => console.error("Error al reproducir el sonido de clic:", error));
                }

                const section = e.currentTarget.dataset.section;
                if (section) {
                    that.handleSectionSwitch(section);
                }
             });
        });

        // Menú hamburguesa
        document.querySelector('.hamburger-menu').addEventListener('click', () => {
            document.querySelector('.header').classList.toggle('nav-open');
            const isExpanded = document.querySelector('.header').classList.contains('nav-open');
            document.querySelector('.hamburger-menu').setAttribute('aria-expanded', isExpanded);
        });

        // Visibilidad del footer al hacer scroll
        window.addEventListener('scroll', () => this.handleFooterVisibility(), { passive: true });




        // Formulario de crear rifa
        document.getElementById('raffle-form').addEventListener('submit', (e) => {
            e.preventDefault();
            this.createRaffle(e.target.querySelector('button[type="submit"]'));
        });

        // Botón para agregar premio en el formulario de creación
        document.getElementById('add-prize-btn').addEventListener('click', () => {
            this.addPrizeField();
        });

        // Selector de rifa en participantes
        document.getElementById('select-raffle').addEventListener('change', (e) => {
            this.loadParticipants(e.target.value);
        });

        // Formulario de comprar ticket (público)
        document.getElementById('buy-ticket-form').addEventListener('submit', (e) => {
            e.preventDefault();
            this.initiatePurchase();
        });

        // Selector de rifa en la sección de compra
        document.getElementById('buy-raffle-select').addEventListener('change', (e) => {
            this.displayRaffleInfoForPurchase(e.target.value);
        });

        // Checkbox de términos y condiciones
        document.getElementById('terms-checkbox').addEventListener('change', (e) => {
            document.getElementById('buy-ticket-submit-btn').disabled = !e.target.checked;
        });

        // Enlace para mostrar modal de términos
        document.getElementById('show-terms-btn').addEventListener('click', (e) => {
            e.preventDefault();
            this.openTermsModal();
        });

        // Selector de rifa en sorteo
        document.getElementById('draw-raffle-select').addEventListener('change', (e) => {
            this.loadDrawInterface(e.target.value);
        });

        // Delegación de evento para el botón de sorteo
        document.getElementById('start-draw').addEventListener('click', (e) => {
            e.preventDefault();
            this.performDraw();
        });

        // Delegación de evento para el botón de reinicio
        document.getElementById('reset-raffle-btn').addEventListener('click', () => {
            this.openResetModal();
        })

        // Cálculo automático del monto en la sección de compra
        document.getElementById('buy-number-quantity').addEventListener('input', () => {
            this.calculatePurchaseAmount();
        });

        // Clic en rifa reciente del dashboard
        document.getElementById('recent-raffles-list').addEventListener('click', (e) => {
        const raffleItem = e.target.closest('.raffle-card[data-raffle-id]');
            if (!raffleItem) return;

            const raffleId = raffleItem.dataset.raffleId;

            if (e.target.closest('.edit-raffle-btn')) {
                this.handleProtectedAction(() => this.openEditModal(raffleId));
            } else if (e.target.closest('.delete-raffle-btn')) {
                this.handleProtectedAction(() => this.openDeleteModal(raffleId));
            } else {
                this.handleProtectedAction(() => this.goToRaffleParticipants(raffleId));
            }
        });

        // Búsqueda de participantes
        document.getElementById('participant-search').addEventListener('input', (e) => {
            this.filterParticipants(e.target.value);
        });

        // Botón de exportar a PDF
        document.getElementById('export-pdf-btn').addEventListener('click', () => {
            this.handleProtectedAction(() => this.exportParticipantsToPDF());
        });

        // Configuración de color
        const colorPicker = document.getElementById('primary-color-picker');
        colorPicker.addEventListener('input', (e) => this.updateColor(e.target.value));
        colorPicker.addEventListener('change', (e) => this.saveColor(e.target.value));

        document.querySelectorAll('.color-preset').forEach(preset => {
            preset.addEventListener('click', (e) => {
                const color = e.target.dataset.color;
                this.updateColor(color);
                this.saveColor(color);
            });
        });

        // Configuración de Métodos de Pago
        document.getElementById('add-payment-method-btn').addEventListener('click', () => this.addPaymentMethodField());
        document.getElementById('save-payment-methods-btn').addEventListener('click', (e) => this.savePaymentMethods(e.currentTarget));

        // Historial de Pagos
        const historySearch = document.getElementById('history-search');
        const historyStatusFilter = document.getElementById('history-status-filter');
        historySearch.addEventListener('input', () => this.renderPaymentHistory());
        historyStatusFilter.addEventListener('change', () => this.renderPaymentHistory());

        // Modal de PIN
        document.getElementById('pin-form').addEventListener('submit', (e) => {
            e.preventDefault();
            this.checkPin();
        });
        document.getElementById('cancel-pin-btn').addEventListener('click', () => this.closeCurrentModal());

        // Modal de edición
        document.getElementById('close-modal-btn').addEventListener('click', () => this.closeEditModal());
        document.getElementById('edit-raffle-form').addEventListener('submit', (e) => {
            e.preventDefault();
            this.updateRaffle(e.target.querySelector('button[type="submit"]'));
        });

        // Overlay para cerrar modales
        document.getElementById('modal-overlay').addEventListener('click', () => this.closeCurrentModal());

        // Botón para agregar premio en el formulario de edición
        document.getElementById('edit-add-prize-btn').addEventListener('click', () => {
            this.addPrizeField(null, 'edit-prizes-container');
        });

        // Modal de eliminación
        document.getElementById('cancel-delete-btn').addEventListener('click', () => this.closeCurrentModal());
        document.getElementById('confirm-delete-btn').addEventListener('click', () => this.deleteRaffle());

        // Modal de reinicio
        document.getElementById('cancel-reset-btn').addEventListener('click', () => this.closeCurrentModal());
        document.getElementById('confirm-reset-btn').addEventListener('click', () => this.confirmResetRaffle());

        // Modal de confirmación de pago
        document.getElementById('close-payment-modal-btn').addEventListener('click', () => this.closeCurrentModal());
        document.getElementById('register-pending-btn').addEventListener('click', () => this.saveParticipant('pending'));
        document.getElementById('confirm-payment-btn').addEventListener('click', () => this.saveParticipant('paid'));

        // Delegación de eventos en la lista de participantes (Admin)
        document.getElementById('participants-content').addEventListener('click', (e) => {
            const editBtn = e.target.closest('.btn-edit-participant');
            if (editBtn) {
                const participantId = editBtn.dataset.participantId;
                const raffleId = editBtn.dataset.raffleId;
                this.openEditParticipantModal(participantId, raffleId);
            }

            const deleteBtn = e.target.closest('.btn-delete-participant');
            if (deleteBtn) {
                const participantId = deleteBtn.closest('.participant-item').dataset.participantId;
                this.openDeleteParticipantModal(participantId);
            }
        });
        
        // Delegación de evento para cambiar estado de participante (en Historial y Admin)
        document.body.addEventListener('click', (e) => {
            const toggleBtn = e.target.closest('.btn-toggle-status');
            if (toggleBtn) {
                const participantId = toggleBtn.dataset.participantId;
                const raffleId = toggleBtn.dataset.raffleId;
                if (participantId && raffleId) {
                    this.toggleParticipantStatus(raffleId, participantId);
                }
            }
            // Añadimos la lógica para el botón de editar desde el historial
            const editBtn = e.target.closest('.btn-edit-participant-history');
            if (editBtn) {
                const participantId = editBtn.dataset.participantId;
                const raffleId = editBtn.dataset.raffleId;
                this.openEditParticipantModal(participantId, raffleId);
            }
        });

        // Modal de edición de participante
        document.getElementById('close-edit-participant-modal-btn').addEventListener('click', () => this.closeCurrentModal());
        document.getElementById('edit-participant-form').addEventListener('submit', (e) => this.updateParticipant(e));

        // Modal de eliminación de participante
        document.getElementById('cancel-delete-participant-btn').addEventListener('click', () => this.closeCurrentModal());
        document.getElementById('confirm-delete-participant-btn').addEventListener('click', () => this.deleteParticipant());

        // Delegación de eventos para los botones de copiar en el modal de pago
        document.getElementById('payment-confirm-modal').addEventListener('click', (e) => {
            const copyBtn = e.target.closest('.btn-copy');
            if (!copyBtn) return;

            if (copyBtn.id === 'copy-pago-movil-phone-btn') {
                const textEl = document.getElementById('pago-movil-phone-number');
                this.copyTextToClipboard(copyBtn, textEl.textContent, 'Número de teléfono copiado');
            } else if (copyBtn.id === 'copy-pago-movil-id-btn') {
                const textEl = document.getElementById('pago-movil-id-number');
                this.copyTextToClipboard(copyBtn, textEl.textContent, 'Cédula copiada');
            } else if (copyBtn.id === 'copy-binance-id-btn') {
                const textEl = document.getElementById('binance-pay-id');
                this.copyTextToClipboard(copyBtn, textEl.textContent, 'Binance ID copiado');
            }
        });
        // Modal de Términos y Condiciones
        document.getElementById('close-terms-modal-btn').addEventListener('click', () => this.closeCurrentModal());

        // Edición manual del dólar
        document.querySelector('.header-dollar-rate').addEventListener('click', (e) => {
            const editBtn = e.target.closest('#edit-dollar-btn');
            const cancelBtn = e.target.closest('#cancel-dollar-edit-btn');
            const saveBtn = e.target.closest('#save-dollar-price-btn');

            if (editBtn) {
                this.handleProtectedAction(() => this.toggleDollarEdit(true));
            } else if (cancelBtn) {
                this.toggleDollarEdit(false);
            } else if (saveBtn) {
                const newPrice = document.getElementById('manual-dollar-input').value;
                this.saveManualDollarPrice(newPrice);
            }
        });

        // Ordenamiento de tabla en panel de admin
        document.getElementById('participants-content').addEventListener('click', (e) => {
            const header = e.target.closest('th[data-sort]');
            if (header) {
                this.handleAdminSort(header.dataset.sort);
            }
        });

        // Navegación por pestañas en el panel de admin
        document.querySelectorAll('.admin-tab-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                this.switchAdminTab(e.currentTarget.dataset.tab);
            });
        });

        // Delegación de eventos para los botones de acción de la tabla de rifas
        document.getElementById('admin-raffles-list').addEventListener('click', (e) => {
            const button = e.target.closest('button[data-raffle-id]');
            if (!button) return;

            const raffleId = button.dataset.raffleId;
            const action = button.dataset.action;

            if (action === 'view') {
                this.goToRaffleParticipants(raffleId);
            } else if (action === 'edit') {
                this.handleProtectedAction(() => this.openEditModal(raffleId));
            } else if (action === 'delete') {
                this.handleProtectedAction(() => this.openDeleteModal(raffleId));
            }
        });

    }

    // Visibilidad del Footer al hacer Scroll
    handleFooterVisibility() {
        const footer = document.querySelector('.site-footer');
        if (!footer) return;

        const currentScrollY = window.scrollY;
        const scrollThreshold = 5; // Umbral para evitar activaciones por scrolls pequeños

        // Ocultar si se está en la parte superior de la página
        if (currentScrollY < 50) {
            footer.classList.remove('footer-hidden');
            this.lastScrollY = currentScrollY;
            return;
        }

        // Ocultar al hacer scroll hacia abajo, mostrar al hacer scroll hacia arriba
        if (Math.abs(currentScrollY - this.lastScrollY) > scrollThreshold) {
            if (currentScrollY > this.lastScrollY) {
                footer.classList.add('footer-hidden'); // Scroll hacia abajo -> Ocultar
            } else {
                footer.classList.remove('footer-hidden'); // Scroll hacia arriba -> Mostrar
            }
        }
        this.lastScrollY = currentScrollY;
    }
    // Navegación
    handleSectionSwitch(sectionId) {
        const protectedSections = ['admin']; // 'buy-ticket' no está aquí
        
        // Si la sección no está protegida o no hay PIN configurado, cambiar directamente.
        if (!protectedSections.includes(sectionId) || !this.settings.pin) {
            this.switchSection(sectionId); // Permitir acceso a secciones no protegidas como 'dashboard'
            return;
        }

        // Si la sección está protegida y hay un PIN, pedirlo siempre.
        this.pendingSection = sectionId;
        this.openPinModal();
    }

    handleProtectedAction(action) {
        // Si no hay PIN configurado, ejecutar la acción directamente
        if (!this.settings.pin) {
            action();
            return;
        }

        // Si no, guardar la acción y pedir el PIN
        this.pendingAction = action;
        this.openPinModal();
    }


    switchSection(sectionId) {
        const mainContainer = document.getElementById('main-container');

        // Remover clase active de todas las secciones y botones
        document.querySelectorAll('.section').forEach(section => {
            section.classList.remove('active');
        });
        document.querySelectorAll('.nav-btn').forEach(btn => {
            btn.classList.remove('active');
        });

        // Activar sección y botón seleccionados
        document.getElementById(sectionId).classList.add('active');
        document.querySelector(`[data-section="${sectionId}"]`).classList.add('active');

        // Actualizar datos según la sección
        if (sectionId === 'dashboard') {
            this.updateDashboard();
        } else if (sectionId === 'buy-ticket') {
            this.updateRaffleSelectors(); // Reutilizamos para poblar el selector de compra
        } else if (sectionId === 'admin') {
            this.renderAdminPanel();
            // Al entrar a admin, actualizamos los selectores y cargamos los datos necesarios para las pestañas
            this.updateRaffleSelectors();
            this.renderPaymentHistory();
            this.loadSettingsInterface();
        }

        // Si el menú hamburguesa está abierto, lo cerramos
        const header = document.querySelector('.header');
        if (header.classList.contains('nav-open')) {
            header.classList.remove('nav-open');
        }
    }

    // Crear Rifa
    createRaffle(submitButton) {
        const name = document.getElementById('raffle-name').value;
        const ticketPrice = parseFloat(document.getElementById('ticket-price').value) || 0;
        const maxNumbers = parseInt(document.getElementById('max-numbers').value) || 100;
        const drawDate = document.getElementById('draw-date').value;

        if (!name.trim()) {
            this.showToast('El nombre de la rifa es obligatorio', 'error');
            return;
        }

        // Recolectar premios
        const prizes = [];
        const prizeElements = document.querySelectorAll('#prizes-container .prize-item');
        if (prizeElements.length === 0) {
            this.showToast('Debes agregar al menos un premio', 'error');
            return;
        }

        prizeElements.forEach(item => {
            const description = item.querySelector('textarea').value;
            const imageInput = item.querySelector('input[type="file"]');
            prizes.push({
                description: description,
                imageFile: imageInput.files[0] || null
            });
        });

        if (maxNumbers < 1 || maxNumbers > 10000) {
            this.showToast('El número máximo debe estar entre 1 y 10,000', 'error');
            return;
        }

        // Usamos promesas para manejar la carga asíncrona de imágenes
        const imagePromises = prizes.map(prize => {
            return new Promise((resolve) => {
                if (!prize.imageFile) {
                    resolve({ description: prize.description, image: null });
                    return;
                }
                const reader = new FileReader();
                reader.onload = (e) => {
                    resolve({ description: prize.description, image: e.target.result });
                };
                reader.readAsDataURL(prize.imageFile);
            });
        });

        this.showLoading(submitButton);

        Promise.all(imagePromises).then(resolvedPrizes => {
            const formData = {
                id: Date.now().toString(),
                name,
                prizes: resolvedPrizes, // Array de premios
                ticketPrice,
                maxNumbers,
                drawDate,
                participants: [],
                soldNumbers: [],
                isCompleted: false,
                winners: [], // Array para múltiples ganadores
                createdAt: new Date().toISOString()
            };

            // Enviar los datos al backend para crear la rifa
            fetch(`${this.apiBaseUrl}/api/raffles`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(formData)
            })
            .then(async (response) => {
                const contentType = (response.headers.get('content-type') || '').toLowerCase();
                if (!response.ok) {
                    if (contentType.includes('application/json')) {
                        const err = await response.json().catch(() => null);
                        throw new Error((err && err.message) ? err.message : 'Error del servidor');
                    } else {
                        const text = await response.text().catch(() => '');
                        throw new Error(`Error del servidor: ${text.substring(0, 200)}`);
                    }
                }
                if (!contentType.includes('application/json')) {
                    const text = await response.text().catch(() => '');
                    throw new Error(`Respuesta inválida del servidor (no JSON). Respuesta: ${text.substring(0, 200)}`);
                }
                return response.json();
            })
            .then(newRaffleFromDB => {
                this.raffles.unshift(newRaffleFromDB); // Añadir al principio de la lista
                this.updateDashboard();
                this.updateRaffleSelectors();
                this.clearRaffleForm();
                this.showToast('Rifa creada exitosamente', 'success');
            })
            .catch(error => {
                this.showToast(`Error al crear la rifa: ${error.message}`, 'error');
                console.error(error);
            });
        }).finally(() => {
            this.hideLoading(submitButton);
        });
    }

    // Añade un campo de premio al formulario
    addPrizeField(prize = null, containerId = 'prizes-container') {
        const container = document.getElementById(containerId);
        const prizeItem = document.createElement('div');
        prizeItem.className = 'prize-item form-group';

        const prizeId = `prize-img-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
        prizeItem.innerHTML = `
            <div class="prize-item-content">
                <label>Descripción del Premio</label>
                <textarea placeholder="Ej: Un televisor 4K">${prize ? prize.description : ''}</textarea>
            </div>
            <div class="prize-image-upload">
                <input type="file" id="${prizeId}" class="prize-image-input" accept="image/*">
                <label for="${prizeId}" class="prize-image-label">
                    <div class="prize-image-preview">
                        ${prize && prize.image ? `<img src="${prize.image}" alt="Vista previa">` : '<i class="fas fa-image"></i>'}
                    </div>
                    <span class="prize-image-text">${prize && prize.image ? 'Cambiar imagen' : 'Añadir imagen'}</span>
                </label>
            </div>
            <button type="button" class="btn-remove-prize" title="Eliminar este premio"><i class="fas fa-trash-alt"></i></button>
        `;

        prizeItem.querySelector('.btn-remove-prize').addEventListener('click', () => {
            prizeItem.remove();
        });

        // Lógica para la vista previa de la imagen
        const imageInput = prizeItem.querySelector('.prize-image-input');
        const previewContainer = prizeItem.querySelector('.prize-image-preview');
        const previewText = prizeItem.querySelector('.prize-image-text');

        imageInput.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) {
                const reader = new FileReader();
                reader.onload = (event) => {
                    previewContainer.innerHTML = `<img src="${event.target.result}" alt="Vista previa">`;
                    previewText.textContent = 'Cambiar imagen';
                };
                reader.readAsDataURL(file);
            }
        });

        container.appendChild(prizeItem);
    }

    clearRaffleForm() {
        document.getElementById('raffle-form').reset();
        document.getElementById('prizes-container').innerHTML = '';
    }

    // Dashboard
    updateDashboard() {
        this.updateRecentRaffles();
        this.displayLatestWinner();
    }

    fetchDollarPrice() {
        const dollarPriceEl = document.getElementById('dollar-price-display');

        // Si hay un precio manual, lo usamos y no consultamos la API
        if (this.settings.manualDollarPrice) {
            dollarPriceEl.textContent = `Bs. ${this.settings.manualDollarPrice}`;
        } else {
            // Si no hay precio manual, mostramos un mensaje para que se configure.
            dollarPriceEl.innerHTML = `
                <span style="font-size: 1.5rem; font-weight: normal; cursor: pointer;" onclick="raffleApp.handleProtectedAction(() => raffleApp.toggleDollarEdit(true))">
                    Establecer tasa <i class="fas fa-edit" style="font-size: 1rem;"></i>
                </span>`;
        }
    }

    toggleDollarEdit(showEdit) {
        document.getElementById('dollar-price-display').style.display = showEdit ? 'none' : 'block';
        document.getElementById('edit-dollar-btn').style.display = showEdit ? 'none' : 'flex';
        document.getElementById('dollar-price-edit').style.display = showEdit ? 'flex' : 'none';

        if (showEdit) {
            const input = document.getElementById('manual-dollar-input');
            // Si hay un precio manual guardado, lo muestra en el input
            input.value = this.settings.manualDollarPrice || '';
            input.focus();
        }
    }

    saveManualDollarPrice(price) {
        const priceValue = parseFloat(price);

        if (!price.trim() || isNaN(priceValue)) {
            // Si el campo está vacío, eliminamos el precio manual y volvemos a la API
            this.settings.manualDollarPrice = null; // Eliminar el precio manual
            this.showToast('Precio manual eliminado. Se usará la tasa de la API.', 'success');
        } else if (priceValue > 0) {
            this.settings.manualDollarPrice = priceValue.toFixed(2);
            this.showToast('Precio del dólar guardado manualmente.', 'success');
        } else {
            this.showToast('Por favor, introduce un precio válido.', 'error');
            return;
        }
        this.saveSettings();
        this.fetchDollarPrice(); // Actualiza la vista con el nuevo precio
        this.toggleDollarEdit(false); // Oculta el formulario de edición
    }

    updateRecentRaffles() {
        const recentRafflesList = document.getElementById('recent-raffles-list');
        const recentRaffles = this.raffles
            .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
            .slice(0, 5);
 
        if (recentRaffles.length === 0) {
            recentRafflesList.innerHTML = '<p class="no-data">No hay rifas creadas aún</p>';
            return;
        }

        recentRafflesList.innerHTML = recentRaffles.map(raffle => {
            const soldPercentage = raffle.maxNumbers > 0 ? (raffle.soldNumbers.length / raffle.maxNumbers) * 100 : 0;
            const remainingPercentage = 100 - soldPercentage;
            const percentageClass = soldPercentage >= 80 ? 'high-percentage' : '';
            const progressClass = soldPercentage >= 80 ? 'progress-high' : '';
            // Usar la imagen del primer premio si existe
            const mainPrizeImage = raffle.prizes && raffle.prizes.length > 0 ? raffle.prizes[0].image : null;
            const imageHtml = mainPrizeImage ? `<div class="raffle-item-image" style="background-image: url('${mainPrizeImage}')"></div>` : '';

            return `
                <div class="raffle-card" data-raffle-id="${raffle._id}">
                    ${imageHtml}
                    <div class="raffle-card-content">
                        <div class="raffle-card-header">
                            <h3>${raffle.name}</h3>
                            <span class="raffle-status ${raffle.isCompleted ? 'completed' : 'active'}">${raffle.isCompleted ? 'Completada' : 'Activa'}</span>
                        </div>
                        <div class="raffle-card-stats" style="justify-content: center;">
                            <div class="stat-item">
                                <i class="fas fa-ticket-alt"></i>
                                <span class="${percentageClass}">${remainingPercentage.toFixed(1)}% <small>Disponible</small></span>
                            </div>
                        </div>
                        <div class="progress-section">
                            <div class="progress-bar ${progressClass}" style="width: ${soldPercentage.toFixed(1)}%;"></div>
                        </div>
                        <div class="raffle-card-actions">
                            <button class="btn-card-action edit-raffle-btn" title="Editar Rifa">
                                <i class="fas fa-edit"></i> Editar
                            </button>
                            <button class="btn-card-action delete-raffle-btn" title="Eliminar Rifa">
                                <i class="fas fa-trash-alt"></i> Eliminar
                            </div>
                        </div>
                    </div>
                </div>
            `;
        }).join('');
    }

    displayLatestWinner() {
        const winnerContainer = document.getElementById('latest-winner-announcement');
        winnerContainer.innerHTML = ''; // Limpiar por si acaso

        // 1. Encontrar todas las rifas completadas que tengan un ganador
        const completedRafflesWithWinners = this.raffles
            .filter(r => r.isCompleted && r.winners && r.winners.length > 0)
            .sort((a, b) => new Date(b.completedAt) - new Date(a.completedAt));

        // 2. Si no hay ninguna, no hacemos nada
        if (completedRafflesWithWinners.length === 0) return;

        // 3. Tomar la rifa más reciente y su ganador principal
        const latestRaffle = completedRafflesWithWinners[0];
        const mainWinner = latestRaffle.winners[0];

        // 3.5. Verificar si han pasado más de 24 horas
        const completedDate = new Date(latestRaffle.completedAt);
        const now = new Date();
        const hoursDifference = (now - completedDate) / (1000 * 60 * 60);

        if (hoursDifference > 24) {
            return; // No mostrar el anuncio si han pasado más de 24 horas
        }

        const mainPrizeImage = latestRaffle.prizes[0].image;

        // 4. Crear el HTML para la tarjeta del campeón
        const winnerCardHTML = `
            <div class="champion-card">
                <div class="champion-header">
                    <i class="fas fa-crown"></i> ¡Último Ganador! <i class="fas fa-crown"></i>
                </div>
                <div class="champion-body">
                    ${mainPrizeImage ? `<img src="${mainPrizeImage}" alt="Premio" class="champion-prize-image">` : ''}
                    <h3 class="champion-name">${mainWinner.participant.name}</h3>
                    <p class="champion-prize">Ganó: <strong>${mainWinner.prizeDescription}</strong></p>
                    <p class="champion-raffle">en la rifa "${latestRaffle.name}"</p>
                    <div class="champion-number">
                        <span>Número de la Suerte:</span>
                        <span class="number-badge">${mainWinner.number}</span>
                    </div>
                </div>
            </div>
        `;

        winnerContainer.innerHTML = winnerCardHTML;
    }

    // Navegación directa a participantes
    goToRaffleParticipants(raffleId) {
        this.switchSection('admin');
        document.getElementById('select-raffle').value = raffleId;
        this.loadParticipants(raffleId, true);
    }

    // Selectores de rifa
    updateRaffleSelectors() {
        const selectors = ['select-raffle', 'draw-raffle-select', 'buy-raffle-select'];
        
        selectors.forEach(selectorId => {
            const selector = document.getElementById(selectorId);
            const currentValue = selector.value;
            
            selector.innerHTML = '<option value="">Selecciona una rifa</option>';
            
            this.raffles.forEach(raffle => {
                // Solo mostrar rifas activas en el selector de compra
                if (selectorId === 'buy-raffle-select' && raffle.isCompleted) {
                    return;
                }
                const option = document.createElement('option');
                option.value = raffle._id;
                option.textContent = `${raffle.name} (${raffle.participants.length} participantes)`;
                selector.appendChild(option);
            });
            
            // Restaurar selección anterior si existe
            if (currentValue && this.raffles.find(r => r.id === currentValue)) {
                selector.value = currentValue;
            }
        });
    }

    // Lógica para la sección de Compra de Tickets (Pública)
    displayRaffleInfoForPurchase(raffleId) {
        const infoContainer = document.getElementById('buy-raffle-info');
        const buyForm = document.getElementById('buy-ticket-form');
        const raffle = this.raffles.find(r => r._id === raffleId);

        if (!raffle) {
            infoContainer.style.display = 'none';
            buyForm.style.display = 'none';
            return;
        }

        this.currentRaffle = raffle; // Establecer la rifa actual para el cálculo

        const prizesHTML = raffle.prizes.map(p => `<li>${p.description}</li>`).join('');
        const soldOut = raffle.soldNumbers.length >= raffle.maxNumbers;

        infoContainer.innerHTML = `
            <h4>${raffle.name}</h4>
            <p><strong>Precio por número:</strong> $${raffle.ticketPrice.toFixed(2)}</p>
            <ul><strong>Premios:</strong>${prizesHTML}</ul>
            ${soldOut ? '<p class="sold-out-message">¡Agotado! Todos los números han sido vendidos.</p>' : ''}
        `;

        infoContainer.style.display = 'block';
        buyForm.style.display = soldOut ? 'none' : 'block';

        // Poblar el selector de métodos de pago
        const paymentMethodSelect = document.getElementById('buy-payment-method');
        paymentMethodSelect.innerHTML = '<option value="">Selecciona un método de pago</option>';
        if (this.settings.paymentMethods && this.settings.paymentMethods.length > 0) {
            this.settings.paymentMethods.forEach(method => {
                const option = document.createElement('option');
                option.value = method;
                option.textContent = method;
                paymentMethodSelect.appendChild(option);
            });
        }
        // Limpiar y recalcular el monto
        document.getElementById('buy-number-quantity').value = '';
        this.calculatePurchaseAmount();
    }

    calculatePurchaseAmount() {
        const quantityText = document.getElementById('buy-number-quantity').value;
        const quantity = parseInt(quantityText) || 0;
        const ticketPrice = this.currentRaffle ? this.currentRaffle.ticketPrice : 0;
        const totalAmount = quantity * ticketPrice;
        
        document.getElementById('buy-total-amount').value = `$${totalAmount.toFixed(2)}`;
    }

    initiatePurchase() {
        // Validar que los términos y condiciones han sido aceptados
        if (!document.getElementById('terms-checkbox').checked) {
            this.showToast('Debes aceptar los Términos y Condiciones para continuar.', 'error');
            return;
        }

        // Esta función es un puente hacia addParticipant, pero leyendo desde el formulario público
        const formFields = {
            name: document.getElementById('buy-participant-name').value,
            phone: document.getElementById('buy-participant-phone').value,
            email: document.getElementById('buy-participant-email').value,
            quantity: document.getElementById('buy-number-quantity').value,
            amount: document.getElementById('buy-total-amount').value.replace('$', ''),
            paymentMethod: document.getElementById('buy-payment-method').value
        };

        this.addParticipant(formFields, true); // El `true` indica que es una compra pública
    }

    // Participantes
    async loadParticipants(raffleId, fromGoTo = false) {
        const participantsContent = document.getElementById('participants-content');
        const addParticipantForm = document.getElementById('add-participant-form');
        const exportBtn = document.getElementById('export-pdf-btn');
        const raffleFullMessage = document.getElementById('raffle-full-message');
        const searchContainer = document.getElementById('participant-search-container');

        // Si no venimos de un clic directo, y la sección de admin no está activa, no hacemos nada.
        // Esto evita que se carguen participantes al cambiar a otra sección como "Sorteo".
        if (!fromGoTo && !document.getElementById('admin').classList.contains('active')) {
            return;
        }

        if (!raffleId) {
            participantsContent.innerHTML = '<p class="no-data">Selecciona una rifa para ver los participantes</p>';
            if (addParticipantForm) addParticipantForm.style.display = 'none';
            exportBtn.style.display = 'none';
            searchContainer.style.display = 'none';
            raffleFullMessage.style.display = 'none';
            return; 
        }

        // Mostrar cargador inmediatamente
        participantsContent.innerHTML = `<div class="list-loader"><div class="spinner"></div></div>`;

        try {
            // Llamar a la nueva ruta para obtener la rifa con los participantes completos
            const response = await fetch(`${this.apiBaseUrl}/api/raffles/${raffleId}`);
            if (!response.ok) {
                throw new Error('No se pudo cargar la información de la rifa.');
            }
            const contentType = (response.headers.get('content-type') || '').toLowerCase();
            if (!contentType.includes('application/json')) {
                const text = await response.text();
                throw new Error(`Respuesta inválida del servidor (no JSON). Respuesta: ${text.substring(0, 200)}`);
            }
            const raffle = await response.json();
            this.currentRaffle = raffle;

            if (raffle.participants.length === 0) {
                searchContainer.style.display = 'none';
                participantsContent.innerHTML = '<p class="no-data">No hay participantes registrados</p>';
            } else {
                searchContainer.style.display = 'block';
                this.renderParticipants(raffle.participants, raffle._id);
            }

            // Ocultar formulario si la rifa está llena
            if (raffle.soldNumbers.length >= raffle.maxNumbers) {
                if (addParticipantForm) addParticipantForm.style.display = 'none';
                raffleFullMessage.innerHTML = '<p class="no-data" style="border-color: #38a169; color: #38a169;"><i class="fas fa-check-circle"></i> ¡Esta rifa ha vendido todos sus tickets!</p>';
                raffleFullMessage.style.display = 'block';
            } else {
                if (addParticipantForm) addParticipantForm.style.display = 'block';
                raffleFullMessage.style.display = 'none';
            }
            exportBtn.style.display = 'inline-flex';
            document.getElementById('participant-search').value = ''; // Limpiar búsqueda anterior
        } catch (error) {
            this.showToast(error.message, 'error');
            participantsContent.innerHTML = '<p class="no-data error">Error al cargar los participantes.</p>';
            console.error(error);
        }
    }

    renderParticipants(participants, raffleId) {
        const participantsContent = document.getElementById('participants-content');
        if (participants.length === 0) {
            participantsContent.innerHTML = '<p class="no-data">No se encontraron participantes con ese criterio.</p>';
            return;
        }

        participantsContent.innerHTML = `
            <div class="participants-list">
                ${participants.map((p, index) => this.createParticipantHTML(p, raffleId, index)).join('')}
            </div>
        `;
    }

    addParticipant(data, isPublicPurchase = false) {
        if (!this.currentRaffle) {
            this.showToast('Selecciona una rifa primero', 'error');
            return;
        }

        // Solo se pueden agregar participantes desde la compra pública ahora
        if (!isPublicPurchase) return;

        // Datos vienen del objeto `data`
        let { name, phone, email, quantity, amount, paymentMethod } = data;
        quantity = parseInt(quantity);
        amount = parseFloat(amount);

        // Verificar si la rifa ya está al 100%
        if (this.currentRaffle.soldNumbers.length >= this.currentRaffle.maxNumbers) {
            this.showToast('¡Rifa completa! Ya se han vendido todos los tickets.', 'warning');
            return;
        }

        // Validaciones
        if (!name.trim()) {
            this.showToast('El nombre es obligatorio', 'error');
            return;
        }

        // Validar que se ingrese nombre y apellido
        if (name.trim().split(' ').filter(n => n).length < 2) {
            this.showToast('Debes ingresar nombre y apellido.', 'error');
            return;
        }

        if (!phone.trim()) {
            this.showToast('El teléfono es obligatorio', 'error');
            return;
        }

        // Validar que el número de teléfono no esté duplicado en la misma rifa
        const phoneExists = this.currentRaffle.participants.some(p => p.phone === phone.trim());
        if (phoneExists) {
            this.showToast('Este número de teléfono ya está registrado en esta rifa.', 'error');
            return;
        }

        if (isNaN(quantity) || quantity < 1) {
            this.showToast('Debes solicitar al menos un número', 'error');
            return;
        }

        // Obtener números disponibles
        const availableNumbers = [];
        for (let i = 1; i <= this.currentRaffle.maxNumbers; i++) {
            if (!this.currentRaffle.soldNumbers.includes(i)) {
                availableNumbers.push(i);
            }
        }

        if (availableNumbers.length < quantity) {
            this.showToast(`No hay suficientes números disponibles. Solo quedan ${availableNumbers.length}.`, 'error');
            return;
        }

        // Crear participante
        this.pendingParticipant = {
            raffle: this.currentRaffle._id, // Añadir la referencia a la rifa
            name: name.trim(),
            phone: phone.trim(),
            email: email.trim(),
            quantity: quantity, // Guardamos la cantidad, los números se asignarán al guardar
            amount: amount,
            paymentMethod: paymentMethod,
            registeredAt: new Date().toISOString()
        };

        // Abrir modal de confirmación de pago
        this.openPaymentConfirmModal(amount);
    }

    async saveParticipant(status) {
        if (!this.pendingParticipant) return;

        const submitButton = document.querySelector('#participant-form button[type="submit"]');
        this.showLoading(submitButton);

        const referenceNumber = document.getElementById('payment-reference-input').value.trim();
        const screenshotFile = document.getElementById('payment-screenshot-input').files[0];

        // Si el estado es 'pagado', la referencia y el capture son obligatorios
        if (status === 'paid') {
            if (!referenceNumber) {
                this.showToast('El ID de la transferencia (referencia) es obligatorio.', 'error');
                this.hideLoading(submitButton);
                return;
            }
            if (!screenshotFile) {
                this.showToast('Debe adjuntar el capture de pantalla para confirmar el pago.', 'error');
                this.hideLoading(submitButton);
                return;
            }
        }

        let paymentScreenshot = null;
        if (screenshotFile) {
            paymentScreenshot = await this.readFileAsDataURL(screenshotFile);
        }

        // Asignar números aleatorios
        const availableNumbers = [];
        for (let i = 1; i <= this.currentRaffle.maxNumbers; i++) {
            if (!this.currentRaffle.soldNumbers.includes(i)) {
                availableNumbers.push(i);
            }
        }

        const assignedNumbers = [];
        for (let i = 0; i < this.pendingParticipant.quantity; i++) {
            const randomIndex = Math.floor(Math.random() * availableNumbers.length);
            const randomNumber = availableNumbers.splice(randomIndex, 1)[0];
            assignedNumbers.push(randomNumber);
        }

        const finalParticipant = {
            ...this.pendingParticipant,
            numbers: assignedNumbers,
            status: status, // 'paid' o 'pending'
            referenceNumber: referenceNumber,
            paymentScreenshot: paymentScreenshot
        };
        delete finalParticipant.quantity;

        // Crear el participante en su propia colección
        fetch(`${this.apiBaseUrl}/api/participants`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(finalParticipant)
        })
        .then(async (response) => {
            const contentType = (response.headers.get('content-type') || '').toLowerCase();
            if (!response.ok) {
                if (contentType.includes('application/json')) {
                    const err = await response.json().catch(() => null);
                    throw new Error((err && err.message) ? err.message : 'Error al guardar el participante.');
                } else {
                    const text = await response.text().catch(() => '');
                    throw new Error(`Error al guardar el participante: ${text.substring(0, 200)}`);
                }
            }
            if (!contentType.includes('application/json')) {
                const text = await response.text().catch(() => '');
                throw new Error(`Respuesta inválida del servidor (no JSON). Respuesta: ${text.substring(0, 200)}`);
            }
            return response.json();
        })
        .then(newParticipant => {
            // Actualizar la rifa para añadir los números vendidos
            this.currentRaffle.soldNumbers.push(...assignedNumbers);
            this.currentRaffle.participants.push(newParticipant); // Añadir el nuevo participante a la lista local
            
            return fetch(`${this.apiBaseUrl}/api/raffles/${this.currentRaffle._id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ soldNumbers: this.currentRaffle.soldNumbers }) // Solo enviamos los números vendidos
            });
        })
        .then(async (response) => {
            const contentType = (response.headers.get('content-type') || '').toLowerCase();
            if (!response.ok) {
                if (contentType.includes('application/json')) {
                    const err = await response.json().catch(() => null);
                    throw new Error((err && err.message) ? err.message : 'Error al actualizar los números vendidos de la rifa.');
                } else {
                    const text = await response.text().catch(() => '');
                    throw new Error(`Error al actualizar los números vendidos de la rifa: ${text.substring(0, 200)}`);
                }
            }
            if (!contentType.includes('application/json')) {
                const text = await response.text().catch(() => '');
                throw new Error(`Respuesta inválida del servidor (no JSON). Respuesta: ${text.substring(0, 200)}`);
            }
            return response.json();
        })
        .then((updatedRaffle) => {
            // Limpiar formularios y actualizar UI
            document.getElementById('buy-ticket-form').reset();
            document.getElementById('buy-total-amount').value = '$0.00';
            this.updateDashboard();
            this.closeCurrentModal();
            this.pendingParticipant = null;
            document.getElementById('payment-reference-input').value = '';
            document.getElementById('payment-screenshot-input').value = '';
            this.showToast(`Participante agregado como ${status === 'paid' ? 'Pagado' : 'Pendiente'}`, 'success');
            this.sendEmailConfirmation(finalParticipant, this.currentRaffle, assignedNumbers);
            this.loadParticipants(this.currentRaffle._id, true); // Recargar participantes
        })
        .catch(error => {
            this.showToast(error.message, 'error');
        })
        .finally(() => {
            this.hideLoading(submitButton);
        });
    }

    createParticipantHTML(participant, raffleId, index = 0) {
        const statusBadge = participant.status === 'paid'
            ? '<span class="status-badge paid">Pagado</span>'
            : '<span class="status-badge pending">Pendiente</span>';

        const screenshotLink = participant.paymentScreenshot
            ? `<a href="${participant.paymentScreenshot}" target="_blank" class="screenshot-link">Ver Capture</a>`
            : '';
        const animationDelay = `style="animation-delay: ${index * 0.05}s"`;

        return `
            <div class="participant-item" data-participant-id="${participant._id}" ${animationDelay}>
                <div class="participant-info">
                    <h4>${participant.name} ${statusBadge}</h4>
                    <p>Correo: ${participant.email || 'No proporcionado'}</p>
                    <p>Teléfono: ${participant.phone || 'No proporcionado'}</p>
                    <p><strong>Registrado:</strong> ${new Date(participant.registeredAt).toLocaleString()}</p>
                    <p>Referencia: <strong>${participant.referenceNumber || 'N/A'}</strong> ${screenshotLink}</p>
                    <p>Método de Pago: <strong>${participant.paymentMethod || 'N/A'}</strong></p>
                    <p>Monto: $${(participant.amount || 0).toFixed(2)}</p>
                </div>
                <div class="participant-numbers">
                    ${(participant.numbers || []).map(num => `<span class="number-badge">${num}</span>`).join('')}
                </div>
                <div class="participant-actions">
                    <button class="btn-toggle-status ${participant.status === 'paid' ? 'pending' : 'paid'}" data-raffle-id="${raffleId}" data-participant-id="${participant._id}" title="Cambiar a ${participant.status === 'paid' ? 'Pendiente' : 'Pagado'}">
                        <i class="fas fa-exchange-alt"></i>
                    </button>
                    <button class="btn-edit-participant" data-raffle-id="${raffleId}" data-participant-id="${participant._id}" title="Editar Participante">
                        <i class="fas fa-edit"></i>
                    </button>
                    <button class="btn-delete-participant" title="Eliminar Participante">
                        <i class="fas fa-trash-alt"></i>
                    </button>
                </div>
            </div>
        `;
    }

    readFileAsDataURL(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = error => reject(error);
            reader.readAsDataURL(file);
        });
    }
    
    toggleParticipantStatus(raffleId, participantId) {
        const raffle = this.raffles.find(r => r._id === raffleId);
        if (!raffle) return;

        const participant = raffle.participants.find(p => p._id === participantId);
        if (!participant) return;

        // Cambiar el estado y actualizar en la DB
        const newStatus = participant.status === 'paid' ? 'pending' : 'paid';
        participant.status = newStatus;

        // Llamamos a la nueva ruta dedicada para actualizar participantes
        fetch(`${this.apiBaseUrl}/api/participants/${participantId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: newStatus }) // Enviamos solo el campo que cambió
        })
        .then(response => {
            if (!response.ok) throw new Error('Error al actualizar el estado.');
            // Recargar las vistas donde se muestra el estado
            if (document.getElementById('admin').classList.contains('active')) {
                this.loadParticipants(raffleId, true);
            }
            if (document.getElementById('payment-history').classList.contains('active')) {
                this.renderPaymentHistory();
            }
            this.showToast(`Estado del participante cambiado a "${newStatus}"`, 'success');
        })
        .catch(error => {
            this.showToast(error.message, 'error');
            participant.status = participant.status === 'paid' ? 'pending' : 'paid'; // Revertir en caso de error
        });
    }

    async sendEmailConfirmation(participant, raffle, numbers) {
        if (!participant.email) {
            // No mostramos un toast, simplemente no hacemos nada si no hay correo.
            console.log('Participante sin correo, no se envía confirmación.');
            return;
        }

        // 1. Prepara el cuerpo de la petición para nuestro backend
        const numbersListHTML = numbers.map(n => `<li><b>${n}</b></li>`).join('');
        const emailData = {
            to_email: participant.email,
            participant_name: participant.name,
            raffle_name: raffle.name,
            numbers_list_html: numbersListHTML,
        }

        // 2. Llama a nuestra propia API en el backend
        const apiUrl = `${this.apiBaseUrl}/api/send-confirmation`;

        try {
            this.showToast('Enviando correo de confirmación...', 'success');

            const response = await fetch(apiUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(emailData),
            });

            if (!response.ok) {
                // Intentamos leer el mensaje de error específico del backend.
                const errorData = await response.json().catch(() => null); // Evita un error si la respuesta no es JSON.
                const errorMessage = errorData ? errorData.message : `Error del servidor: ${response.statusText}`;
                throw new Error(errorMessage);
            }

            this.showToast('Correo de confirmación enviado.', 'success');

        } catch (error) {
            console.error('Error al llamar a la API para enviar el correo:', error);
            // Mostramos el mensaje de error detallado que hemos capturado.
            this.showToast(error.message, 'error');
        }
    }

    sendWinnerWhatsAppNotification(winnerData) {
        if (!winnerData.phone) {
            this.showToast('El ganador no tiene un número de teléfono para notificar.', 'warning');
            return;
        }

        // 1. Formatear el número de teléfono
        let phoneNumber = winnerData.phone.replace(/\D/g, '');
        if (phoneNumber.startsWith('0')) {
            phoneNumber = '58' + phoneNumber.substring(1);
        } else if (phoneNumber.length === 10 && (phoneNumber.startsWith('412') || phoneNumber.startsWith('414') || phoneNumber.startsWith('416') || phoneNumber.startsWith('424') || phoneNumber.startsWith('426'))) {
            phoneNumber = '58' + phoneNumber;
        }

        // 2. Crear el mensaje de felicitación
        const message = `🏆 ¡Felicidades, ${winnerData.name}! 🏆\n\n` +
                        `¡Has resultado ganador(a) en la rifa *"${winnerData.raffleName}"*!\n\n` +
                        `*Premio:* ${winnerData.prizeDescription}\n` +
                        `*Número Ganador:* ${winnerData.winningNumber}\n\n` +
                        `Nos pondremos en contacto contigo pronto para coordinar la entrega del premio. ¡Gracias por participar! 🎉`;

        // 3. Codificar el mensaje para la URL
        const encodedMessage = encodeURIComponent(message);

        // 4. Crear y abrir la URL de WhatsApp
        const whatsappUrl = `https://wa.me/${phoneNumber}?text=${encodedMessage}`;
        
        window.open(whatsappUrl, '_blank');
        this.showToast(`Abriendo WhatsApp para notificar a ${winnerData.name}...`, 'success');
    }


    sendWhatsAppConfirmation(participant, raffle) {
        if (!participant.phone) {
            console.log("No se proporcionó número de teléfono para enviar confirmación de WhatsApp.");
            return;
        }

        // 1. Formatear el número de teléfono (asumiendo formato de Venezuela)
        let phoneNumber = participant.phone.replace(/\D/g, ''); // Quitar todo lo que no sea dígito
        if (phoneNumber.startsWith('0')) {
            phoneNumber = '58' + phoneNumber.substring(1);
        } else if (phoneNumber.length === 10 && (phoneNumber.startsWith('412') || phoneNumber.startsWith('414') || phoneNumber.startsWith('416') || phoneNumber.startsWith('424') || phoneNumber.startsWith('426'))) {
            phoneNumber = '58' + phoneNumber;
        }
        // Si ya tiene el código de país (ej. 58412...), no se modifica.

        // 2. Crear el mensaje
        const numbersList = participant.numbers.map(n => `*${n}*`).join(', ');
        const message = `🎉 ¡Hola, ${participant.name}! 🎉\n\n` +
                        `Gracias por participar en la rifa *"${raffle.name}"*.\n\n` +
                        `Tus números de la suerte son:\n` +
                        `${numbersList}\n\n` +
                        `¡Mucha suerte! 🍀`;

        // 3. Codificar el mensaje para la URL
        const encodedMessage = encodeURIComponent(message);

        // 4. Crear y abrir la URL de WhatsApp
        const whatsappUrl = `https://wa.me/${phoneNumber}?text=${encodedMessage}`;
        
        window.open(whatsappUrl, '_blank');
    }

    // Exportar a PDF
    exportParticipantsToPDF() {
        if (!this.currentRaffle) {
            this.showToast('No hay una rifa seleccionada para exportar', 'warning');
            return;
        }

        if (this.currentRaffle.participants.length === 0) {
            this.showToast('No hay participantes para exportar en esta rifa', 'warning');
            return;
        }

        const { jsPDF } = window.jspdf;
        const doc = new jsPDF();

        // Título del documento
        doc.setFontSize(18);
        doc.text(`Lista de Participantes - ${this.currentRaffle.name}`, 14, 22);
        doc.setFontSize(11);
        doc.setTextColor(100);
        doc.text(`Total de participantes: ${this.currentRaffle.participants.length}`, 14, 30);

        // Preparar datos para la tabla
        const tableColumn = ["Nombre", "Estado", "Referencia", "Teléfono", "Método de Pago", "Números"];
        const tableRows = [];

        this.currentRaffle.participants.forEach(participant => {
            const participantData = [
                participant.name,
                participant.status === 'paid' ? 'Pagado' : 'Pendiente',
                participant.referenceNumber || 'N/A',
                participant.phone || 'N/A',
                participant.paymentMethod || 'N/A',
                participant.numbers.join(', ')
            ];
            tableRows.push(participantData);
        });

        // Crear tabla
        doc.autoTable(tableColumn, tableRows, { startY: 35 });
        doc.save(`participantes_${this.currentRaffle.name.replace(/\s+/g, '_')}.pdf`);
    }

    // Sorteo
    loadDrawInterface(raffleId) {
        const raffle = this.raffles.find(r => r._id === raffleId);
        const drawContent = document.getElementById('draw-content');
        const drawInterface = document.getElementById('draw-interface');

        if (!raffle) {
            // Limpiar cualquier cuenta regresiva anterior
            if (this.countdownInterval) {
                clearInterval(this.countdownInterval);
                this.countdownInterval = null;
            }
            document.getElementById('countdown-timer').style.display = 'none';
            drawContent.innerHTML = '<p class="no-data">Selecciona una rifa para realizar el sorteo</p>';
            drawInterface.style.display = 'none';
            return;
        }

        this.currentRaffle = raffle;

        // Reiniciar automáticamente la rifa si ya fue completada al cargarla en esta sección.
        // if (raffle.isCompleted) {
        //     raffle.isCompleted = false;
        //     raffle.winners = [];
        //     raffle.completedAt = undefined;
        //     this.saveRaffles();
        //     this.updateDashboard(); // Actualizar contadores del dashboard
        //     this.showToast(`La rifa "${raffle.name}" se ha reiniciado para un nuevo sorteo.`, 'success');
        // }

        // Mostrar información de la rifa
        const descriptionContainer = document.getElementById('draw-raffle-description');
        document.getElementById('draw-raffle-name').textContent = raffle.name;
        // Compatibilidad con rifas antiguas: si no hay `prizes`, usa `description`.
        const prizesHTML = Array.isArray(raffle.prizes) && raffle.prizes.length > 0
            ? raffle.prizes.map(p => `<li>${p.description || 'Premio sin descripción'}</li>`).join('')
            : `<li>${raffle.description || 'Sin descripción de premio'}</li>`;
        descriptionContainer.innerHTML = `<strong>Premios:</strong><ul>${prizesHTML}</ul>`;
        document.getElementById('draw-participant-count').textContent = raffle.participants.length;
        document.getElementById('draw-sold-numbers').textContent = raffle.soldNumbers.length;

        // Iniciar o detener la cuenta regresiva
        if (this.countdownInterval) clearInterval(this.countdownInterval);
        if (raffle.drawDate) {
            document.getElementById('countdown-timer').style.display = 'block';
            this.startCountdown(raffle.drawDate);
        } else {
            document.getElementById('countdown-timer').style.display = 'none';
        }


        // Verificar si ya tiene ganador
        // Dado que la rifa se reinicia arriba, esta sección siempre mostrará la interfaz para un nuevo sorteo.
        document.getElementById('draw-result').style.display = 'none';
        document.getElementById('reset-raffle-btn').style.display = 'none'; // El botón de reinicio manual ya no es necesario aquí.

            const startButton = document.getElementById('start-draw');
            if (raffle.participants.length > 0 && !raffle.isCompleted) {
                startButton.style.display = 'inline-flex';
                startButton.disabled = false;
            } else {
                startButton.style.display = 'none';
            }

        drawInterface.style.display = 'block';
    }

    async performDraw() {
        // --- SOLUCIÓN: "Pre-cargar" el sonido con un clic del usuario ---
        // Los navegadores modernos bloquean la reproducción de audio si no es iniciada
        // directamente por el usuario. Al hacer un play() y pause() inmediato,
        // "engañamos" al navegador para que nos permita reproducirlo más tarde
        // después de las operaciones asíncronas.
        const winnerSound = document.getElementById('winner-sound');
        if (winnerSound) {
            winnerSound.play().then(() => winnerSound.pause()).catch(() => {});
        }

        // --- SOLUCIÓN: Detener y reiniciar el contador al iniciar el sorteo ---
        if (this.countdownInterval) {
            clearInterval(this.countdownInterval);
            this.countdownInterval = null;
        }
        const countdownTimerEl = document.getElementById('countdown-timer');
        if (countdownTimerEl && countdownTimerEl.style.display !== 'none') {
            countdownTimerEl.querySelector('h4').textContent = '¡Sorteo en progreso!';
            document.getElementById('countdown-days').textContent = '00';
            document.getElementById('countdown-hours').textContent = '00';
            document.getElementById('countdown-minutes').textContent = '00';
            document.getElementById('countdown-seconds').textContent = '00';
        }

        if (!this.currentRaffle) {
            this.showToast('Selecciona una rifa primero', 'error');
            return;
        }
    
        if (this.currentRaffle.participants.length === 0) {
            this.showToast('No hay participantes para el sorteo', 'error');
            return;
        }
    
        if (this.currentRaffle.isCompleted) {
            this.currentRaffle.isCompleted = false;
            this.currentRaffle.winners = [];
            this.currentRaffle.completedAt = undefined;
            this.showToast('Rifa reiniciada. Realizando nuevo sorteo...', 'success');
        }
    
        const hasPendingParticipants = this.currentRaffle.participants.some(p => p.status === 'pending');
        if (hasPendingParticipants) {
            this.showToast('No se puede iniciar el sorteo. Hay participantes con pagos pendientes.', 'error');
            return;
        }
    
        const prizesToDraw = Array.isArray(this.currentRaffle.prizes) && this.currentRaffle.prizes.length > 0
            ? this.currentRaffle.prizes
            : [{ description: this.currentRaffle.description || 'Premio Principal' }];
    
        const availableNumbers = [...this.currentRaffle.soldNumbers];
        const winners = [];
    
        if (availableNumbers.length < prizesToDraw.length) {
            this.showToast('No hay suficientes números vendidos para sortear todos los premios.', 'error');
            return;
        }
    
        // Ocultar botón de inicio y mostrar animación
        document.getElementById('start-draw').style.display = 'none';
        document.getElementById('draw-animation-container').style.display = 'block';
    
        // --- Lógica de la animación de la ruleta (MEJORADA) ---
        const rouletteNumberEl = document.getElementById('roulette-number');
        const tickSound = document.getElementById('roulette-tick-sound');
        const animationDuration = 4000; // 4 segundos de animación
        const initialInterval = 40; // Intervalo inicial más rápido
        const finalInterval = 600; // Intervalo final más lento para mayor suspenso
    
        const runRoulette = () => new Promise(resolve => {
            let currentInterval = initialInterval;
            let elapsedTime = 0;
    
            // Obtenemos la lista de participantes válidos para la ruleta
            const participantsForRoulette = this.currentRaffle.participants.filter(p => p.status === 'paid');

            const runStep = () => {
                // Mostrar un nombre de participante aleatorio
                const randomIndex = Math.floor(Math.random() * participantsForRoulette.length);
                const randomParticipant = participantsForRoulette[randomIndex];
                rouletteNumberEl.textContent = randomParticipant.name;

                rouletteNumberEl.style.animation = 'none'; // Reset animation
                void rouletteNumberEl.offsetWidth; // Trigger reflow
                rouletteNumberEl.style.animation = 'number-pop 0.1s ease-out';
    
                // Reproducir sonido de tick
                if (tickSound) {
                    tickSound.currentTime = 0;
                    tickSound.play().catch(() => {});
                }
    
                elapsedTime += currentInterval;
    
                // Aumentar el intervalo para ralentizar la ruleta usando una curva "ease-out"
                // Esto hace que se mantenga rápido por más tiempo y se ralentice bruscamente al final.
                const progress = elapsedTime / animationDuration;
                const easeOutProgress = 1 - Math.pow(1 - progress, 3); // Curva cúbica (más dramática)
                currentInterval = initialInterval + (finalInterval - initialInterval) * easeOutProgress;
    
                if (elapsedTime >= animationDuration) {
                    resolve();
                } else {
                    setTimeout(runStep, currentInterval);
                }
            };
            runStep(); // Iniciar el primer paso
        });
    
        // Ejecutar la animación y luego determinar los ganadores
        await runRoulette();
    
        // Ocultar la animación
        document.getElementById('draw-animation-container').style.display = 'none';
        
        // Detener cualquier sonido de tick que pueda haber quedado en bucle
        if (tickSound) {
            tickSound.pause();
        }
    
        // --- Lógica del sorteo (después de la animación) ---
        for (const prize of prizesToDraw) {
            const randomIndex = Math.floor(Math.random() * availableNumbers.length);
            const winningNumber = availableNumbers.splice(randomIndex, 1)[0];
            const winnerParticipant = this.currentRaffle.participants.find(p => p.numbers.includes(winningNumber));
    
            if (winnerParticipant) {
                winners.push({
                    prizeDescription: prize.description,
                    number: winningNumber,
                    participant: winnerParticipant,
                });
            }
        }
    
        this.currentRaffle.winners = winners;
        this.currentRaffle.isCompleted = true;
        this.currentRaffle.completedAt = new Date().toISOString();
    
        // Obtenemos los IDs de los participantes para eliminarlos
        const participantIdsToDelete = this.currentRaffle.participants.map(p => p._id);

        // Vaciamos las listas en el objeto local
        this.currentRaffle.participants = []; // Array de IDs
        this.currentRaffle.soldNumbers = []; // Array de números

        // Guardar el resultado en la base de datos
        fetch(`${this.apiBaseUrl}/api/raffles/${this.currentRaffle._id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(this.currentRaffle)
        })
        .then(async (response) => {
            const contentType = (response.headers.get('content-type') || '').toLowerCase();
            if (!response.ok) {
                if (contentType.includes('application/json')) {
                    const err = await response.json().catch(() => null);
                    throw new Error((err && err.message) ? err.message : 'Error al guardar el resultado del sorteo.');
                }
                const text = await response.text().catch(() => '');
                throw new Error(`Error al guardar el resultado del sorteo: ${text.substring(0,200)}`);
            }
            // Not strictly necessary to parse JSON here, but keep parity
            if (contentType.includes('application/json')) await response.json().catch(() => null);

            // Ahora, eliminamos los participantes de la base de datos en segundo plano
            participantIdsToDelete.forEach(pId => {
                fetch(`${this.apiBaseUrl}/api/raffles/${this.currentRaffle._id}/participants/${pId}`, {
                    method: 'DELETE'
                }).then(resp => {
                    if (!resp.ok) console.error(`Fallo al eliminar participante ${pId} después del sorteo: HTTP ${resp.status}`);
                }).catch(err => console.error(`Fallo al eliminar participante ${pId} después del sorteo:`, err));
            });

            this.showWinners(this.currentRaffle.winners);
            this.updateDashboard();
            this.showToast('¡Sorteo completado!', 'success');
        })
        .catch(error => {
            this.showToast(error.message, 'error');
            // Podríamos revertir el estado de la rifa si falla el guardado
        });
    }

    showWinners(winners) {
        const winnersList = document.getElementById('winners-list');
        winnersList.innerHTML = winners.map((winner, index) => {
            const isMainWinner = index === 0;
            const cardClass = isMainWinner ? 'winner-card main-winner' : 'winner-card';
            const animationDelay = `style="animation-delay: ${index * 0.15}s"`;
            return `
            <div class="${cardClass}" ${animationDelay}>
                ${isMainWinner ? '<div class="main-prize-banner">Premio Principal</div>' : ''}
                <p class="prize-description"><i class="fas fa-trophy"></i> ${winner.prizeDescription}</p>
                <div class="winner-details">
                    <p><i class="fas fa-ticket-alt"></i> <strong>Número Ganador:</strong> <span class="number-badge">${winner.number}</span></p>
                    <p><i class="fas fa-user"></i> <strong>Ganador:</strong> ${winner.participant.name}</p>
                    <p><i class="fas fa-phone"></i> <strong>Teléfono:</strong> ${winner.participant.phone || 'No proporcionado'}</p>
                    <p><i class="fas fa-envelope"></i> <strong>Correo:</strong> ${winner.participant.email || 'No proporcionado'}</p>
                    <button class="btn-card-action btn-whatsapp-winner" data-winner-phone="${winner.participant.phone}" data-winner-name="${winner.participant.name}" data-raffle-name="${this.currentRaffle.name}" data-prize-desc="${winner.prizeDescription}" data-winning-number="${winner.number}">
                        <i class="fab fa-whatsapp"></i> Notificar por WhatsApp
                    </button>
                </div>
            </div>
        `}).join('');

        document.getElementById('draw-result').style.display = 'block';
        document.getElementById('start-draw').style.display = 'none';

        // Añadir event listeners para los nuevos botones de WhatsApp
        winnersList.querySelectorAll('.btn-whatsapp-winner').forEach(button => {
            button.addEventListener('click', (e) => {
                const winnerData = {
                    phone: e.currentTarget.dataset.winnerPhone,
                    name: e.currentTarget.dataset.winnerName,
                    raffleName: e.currentTarget.dataset.raffleName,
                    prizeDescription: e.currentTarget.dataset.prizeDesc,
                    winningNumber: e.currentTarget.dataset.winningNumber
                };
                this.sendWinnerWhatsAppNotification(winnerData);
            });
        });
        // ¡Lanzar confeti!
        this.launchConfetti();

        // Reproducir el sonido de celebración
        const winnerSound = document.getElementById('winner-sound');
        if (winnerSound) {
            winnerSound.currentTime = 0; // Reiniciar por si se reproduce de nuevo
            winnerSound.play().catch(error => console.error("Error al reproducir el sonido:", error));
        }
    }

    launchConfetti() {
        const duration = 5 * 1000; // 5 segundos
        const animationEnd = Date.now() + duration;
        const defaults = { startVelocity: 30, spread: 360, ticks: 60, zIndex: 1002 };

        const interval = setInterval(() => {
            if (Date.now() > animationEnd) return clearInterval(interval);
            const particleCount = 200 * (Math.random());
            confetti({ ...defaults, particleCount, origin: { x: Math.random(), y: Math.random() - 0.2 } });
        }, 250);
    }

    startCountdown(drawDateStr) {
        const countdownDate = new Date(drawDateStr).getTime();

        this.countdownInterval = setInterval(() => {
            const now = new Date().getTime();
            const distance = countdownDate - now;

            if (distance < 0) {
                clearInterval(this.countdownInterval);
                document.getElementById('countdown-timer').innerHTML = '<h4>¡El momento del sorteo ha llegado!</h4>';
                return;
            }

            // Cálculos de tiempo
            const days = Math.floor(distance / (1000 * 60 * 60 * 24));
            const hours = Math.floor((distance % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
            const minutes = Math.floor((distance % (1000 * 60 * 60)) / (1000 * 60));
            const seconds = Math.floor((distance % (1000 * 60)) / 1000);

            // Función para formatear con dos dígitos
            const format = (num) => num.toString().padStart(2, '0');

            // Actualizar el DOM
            const daysEl = document.getElementById('countdown-days');
            const hoursEl = document.getElementById('countdown-hours');
            const minutesEl = document.getElementById('countdown-minutes');
            const secondsEl = document.getElementById('countdown-seconds');

            if (daysEl) daysEl.textContent = format(days);
            if (hoursEl) hoursEl.textContent = format(hours);
            if (minutesEl) minutesEl.textContent = format(minutes);
            if (secondsEl) secondsEl.textContent = format(seconds);

        }, 1000);
    }


    // Notificaciones
    showToast(message, type = 'success') {
        const toastContainer = document.getElementById('toast-container');
        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        toast.textContent = message;

        toastContainer.appendChild(toast);

        // Remover toast después de 3 segundos
        setTimeout(() => {
            toast.remove();
        }, 3000);
    }

    // Configuración
    loadSettingsInterface() {
        document.getElementById('primary-color-picker').value = this.settings.primaryColor;
        document.getElementById('color-value-display').textContent = this.settings.primaryColor;
        this.loadPaymentMethodsInterface();
    }

    updateColor(color) {
        document.getElementById('primary-color-picker').value = color;
        document.getElementById('color-value-display').textContent = color;
        this.applyColor(color);
    }

    saveColor(color) {
        this.settings.primaryColor = color;
        this.saveSettings();
        this.showToast('Color guardado. Se aplicará en toda la app.', 'success');
    }

    applySettings() {
        this.applyTheme();
        this.applyColor(this.settings.primaryColor);
    }

    applyColor(color) {
        const style = document.documentElement.style;
        const shadowColor = this.hexToRgba(color, 0.4); 
        const gradientEnd = this.adjustColor(color, 40);

        style.setProperty('--primary-color', color);
        style.setProperty('--primary-gradient-start', color);
        style.setProperty('--primary-gradient-end', gradientEnd);
        style.setProperty('--primary-shadow-color', shadowColor);
    }

    applyTheme() {
        document.body.classList.add('dark-theme');
    }

    hexToRgba(hex, alpha) {
        const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
        return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }

    adjustColor(color, amount) {
        return '#' + color.replace(/^#/, '').replace(/../g, c => ('0'+Math.min(255, Math.max(0, parseInt(c, 16) + amount)).toString(16)).substr(-2));
    }

    openPinModal() {
        document.getElementById('modal-overlay').classList.add('active');
        document.getElementById('pin-modal').classList.add('active');
        document.getElementById('pin-input').focus();
    }

    closePinModal() {
        document.getElementById('pin-modal').classList.remove('active');
        document.getElementById('pin-form').reset();
        this.pendingSection = null;
        this.pendingAction = null;
    }

    closeCurrentModal() {
        // Cierra cualquier modal que esté activo
        if (document.getElementById('pin-modal').classList.contains('active')) {
            this.closePinModal();
        }
        if (document.getElementById('edit-raffle-modal').classList.contains('active')) {
            this.closeEditModal();
        }
        if (document.getElementById('delete-confirm-modal').classList.contains('active')) {
            this.closeDeleteModal();
        }
        if (document.getElementById('reset-confirm-modal').classList.contains('active')) {
            this.closeResetModal();
        }
        if (document.getElementById('edit-participant-modal').classList.contains('active')) {
            document.getElementById('edit-participant-modal').classList.remove('active');
            document.getElementById('edit-participant-form').reset();
        }
        if (document.getElementById('payment-confirm-modal').classList.contains('active')) {
            document.getElementById('payment-confirm-modal').classList.remove('active');
            this.pendingParticipant = null; // Limpiar por si acaso
            document.getElementById('payment-reference-input').value = '';
            document.getElementById('payment-screenshot-input').value = '';
        }
        document.getElementById('modal-overlay').classList.remove('active');
    }

    checkPin() {
        const enteredPin = document.getElementById('pin-input').value;
        if (enteredPin === this.settings.pin) {
            this.isAuthenticated = true;
            const sectionToNavigate = this.pendingSection; // Guardar la sección antes de que se borre
            const actionToExecute = this.pendingAction; // Guardar la acción

            this.closeCurrentModal();

            // Ejecutar lo que estaba pendiente
            if (sectionToNavigate) this.switchSection(sectionToNavigate);
            if (actionToExecute) actionToExecute();

        } else {
            this.showToast('PIN incorrecto. Inténtalo de nuevo.', 'error');
            document.getElementById('pin-form').reset();
        }
    }

    // Modal de Términos y Condiciones
    openTermsModal() {
        document.getElementById('modal-overlay').classList.add('active');
        document.getElementById('terms-modal').classList.add('active');
    }

    // Modal de confirmación de pago
    openPaymentConfirmModal(amount) {
        const amountUSD = amount;
        const dollarRate = this.getCurrentDollarRate();
        const paymentMethod = this.pendingParticipant.paymentMethod;

        // Elementos de los detalles de pago
        const pagoMovilDetails = document.getElementById('pago-movil-details');
        const binanceDetails = document.getElementById('binance-details');

        // Mostrar/ocultar detalles según el método de pago
        if (paymentMethod && paymentMethod.toLowerCase().includes('binance')) {
            pagoMovilDetails.style.display = 'none';
            binanceDetails.style.display = 'block';
        } else {
            // Por defecto, o para cualquier otro método, mostrar Pago Móvil
            pagoMovilDetails.style.display = 'block';
            binanceDetails.style.display = 'none';
        }

        const amountUSDText = `$${amountUSD.toFixed(2)}`;
        let amountVESText = 'Tasa no disponible';

        if (dollarRate) {
            const amountVES = amountUSD * dollarRate;
            amountVESText = `Bs. ${amountVES.toFixed(2)}`;
        }

        document.getElementById('payment-modal-amount-usd').textContent = amountUSDText;
        document.getElementById('payment-modal-amount-ves').textContent = amountVESText;

        document.getElementById('modal-overlay').classList.add('active');
        document.getElementById('payment-confirm-modal').classList.add('active');
    }

    getCurrentDollarRate() {
        if (this.settings.manualDollarPrice) return parseFloat(this.settings.manualDollarPrice);
        const text = document.getElementById('dollar-price-display').textContent;
        return text.startsWith('Bs. ') ? parseFloat(text.replace('Bs. ', '')) : null;
    }

    copyTextToClipboard(button, text, successMessage) {
        navigator.clipboard.writeText(text).then(() => {
            this.showToast(successMessage, 'success');
            // Cambiar ícono para dar feedback visual
            const icon = button.querySelector('i');
            const originalClasses = Array.from(icon.classList);
            icon.className = 'fas fa-check';
            setTimeout(() => {
                icon.className = originalClasses.join(' ');
            }, 2000);
        }).catch(err => {
            this.showToast('Error al copiar el texto', 'error');
            console.error('Error al copiar: ', err);
        });
    }
    // Métodos de Pago
    loadPaymentMethodsInterface() {
        const container = document.getElementById('payment-methods-container');
        container.innerHTML = '';
        this.settings.paymentMethods.forEach(method => {
            this.addPaymentMethodField(method);
        });
    }

    addPaymentMethodField(methodName = '') {
        const container = document.getElementById('payment-methods-container');
        const item = document.createElement('div');
        item.className = 'prize-item form-group'; // Reutilizamos estilos
        item.innerHTML = `
            <input type="text" value="${methodName}" placeholder="Ej: Efectivo">
            <button type="button" class="btn-remove-item"><i class="fas fa-trash-alt"></i></button>
        `;
        item.querySelector('.btn-remove-item').addEventListener('click', () => item.remove());
        container.appendChild(item);
    }

    savePaymentMethods(button) {
        this.showLoading(button);
        const methods = [];
        document.querySelectorAll('#payment-methods-container input').forEach(input => {
            const value = input.value.trim();
            if (value) {
                methods.push(value);
            }
        });

        this.settings.paymentMethods = methods;
        this.saveSettings();
        this.hideLoading(button);
        this.showToast('Métodos de pago guardados.', 'success');
    }

    // Historial de Pagos
    renderPaymentHistory() {
        const listContainer = document.getElementById('payment-history-list');
        const searchTerm = document.getElementById('history-search').value.toLowerCase().trim();
        const statusFilter = document.getElementById('history-status-filter').value;

        // 1. Recopilar todos los pagos de todas las rifas
        let allPayments = [];
        this.raffles.forEach(raffle => {
            raffle.participants.forEach(participant => {
                allPayments.push({
                    ...participant,
                    raffleName: raffle.name, // Nombre de la rifa
                    raffleId: raffle._id // ID de la rifa
                });
            });
        });

        // 2. Ordenar por fecha de registro (más reciente primero)
        allPayments.sort((a, b) => new Date(b.registeredAt) - new Date(a.registeredAt));

        // 3. Filtrar según los controles
        const filteredPayments = allPayments.filter(p => {
            const statusMatch = statusFilter === 'all' || p.status === statusFilter;
            const searchMatch = !searchTerm ||
                p.name.toLowerCase().includes(searchTerm) ||
                p.raffleName.toLowerCase().includes(searchTerm) ||
                (p.referenceNumber && p.referenceNumber.toLowerCase().includes(searchTerm));
            
            return statusMatch && searchMatch;
        });

        // 4. Renderizar la lista
        if (filteredPayments.length === 0) {
            listContainer.innerHTML = '<p class="no-data">No se encontraron pagos que coincidan con los filtros.</p>';
            return;
        }

        listContainer.innerHTML = filteredPayments.map(payment => {
            const statusBadge = payment.status === 'paid'
                ? '<span class="status-badge paid">Pagado</span>'
                : '<span class="status-badge pending">Pendiente</span>';

            const screenshotLink = payment.paymentScreenshot
                ? `<a href="${payment.paymentScreenshot}" target="_blank" class="screenshot-link">Ver Capture</a>`
                : '';

            return `
                <div class="payment-history-item participant-item">
                    <div class="participant-info">
                        <h4>${payment.name} ${statusBadge}</h4>
                        <p><strong>Rifa:</strong> ${payment.raffleName}</p>
                        <p><strong>Teléfono:</strong> ${payment.phone || 'N/A'}</p>
                        <p><strong>Referencia:</strong> ${payment.referenceNumber || 'N/A'} ${screenshotLink}</p>
                        <p><strong>Monto:</strong> $${payment.amount.toFixed(2)} | <strong>Fecha:</strong> ${new Date(payment.registeredAt).toLocaleString()}</p>
                    </div>
                    <div class="participant-actions">
                        <button class="btn-toggle-status ${payment.status === 'paid' ? 'pending' : 'paid'}" data-raffle-id="${payment.raffleId}" data-participant-id="${payment._id}" title="Cambiar a ${payment.status === 'paid' ? 'Pendiente' : 'Pagado'}">
                            <i class="fas fa-exchange-alt"></i>
                        </button>
                        <button class="btn-edit-participant-history" data-raffle-id="${payment.raffleId}" data-participant-id="${payment._id}" title="Editar Participante">
                            <i class="fas fa-edit"></i>
                        </button>
                    </div>
                </div>
            `;
        }).join('');
    }

    // Funcionalidad de Edición
    openEditModal(raffleId) {
        const raffle = this.raffles.find(r => r._id === raffleId);
        if (!raffle) return;
 
        this.editingRaffleId = raffleId;
 
        document.getElementById('edit-raffle-id').value = raffle.id;
        document.getElementById('edit-raffle-name').value = raffle.name;
        document.getElementById('edit-ticket-price').value = raffle.ticketPrice;
        document.getElementById('edit-max-numbers').value = raffle.maxNumbers;
 
        // Cargar los premios existentes en el formulario de edición
        const prizesContainer = document.getElementById('edit-prizes-container');
        prizesContainer.innerHTML = ''; // Limpiar antes de agregar
        raffle.prizes.forEach(prize => {
            this.addPrizeField(prize, 'edit-prizes-container');
        });
 
        document.getElementById('modal-overlay').classList.add('active');
        document.getElementById('edit-raffle-modal').classList.add('active');
    }
 
    closeEditModal() {
        document.getElementById('edit-raffle-modal').classList.remove('active');
        this.editingRaffleId = null;
        document.getElementById('edit-raffle-form').reset();
        document.getElementById('edit-prizes-container').innerHTML = ''; // Limpiar premios del modal
    }
 
    updateRaffle(submitButton) {
        if (!this.editingRaffleId) return;
 
        const raffleIndex = this.raffles.findIndex(r => r._id === this.editingRaffleId);
        if (raffleIndex === -1) return;
 
        const name = document.getElementById('edit-raffle-name').value;
        const maxNumbers = parseInt(document.getElementById('edit-max-numbers').value);
 
        if (!name.trim()) {
            this.showToast('El nombre de la rifa es obligatorio', 'error');
            return;
        }

        // Recolectar premios del formulario de edición
        const prizeElements = document.querySelectorAll('#edit-prizes-container .prize-item');
        if (prizeElements.length === 0) {
            this.showToast('La rifa debe tener al menos un premio.', 'error');
            return;
        }

        this.showLoading(submitButton);

        const imagePromises = Array.from(prizeElements).map(item => {
            return new Promise(resolve => {
                const description = item.querySelector('textarea').value;
                const imageInput = item.querySelector('input[type="file"]');
                const existingImage = item.querySelector('.prize-image-preview img');

                if (imageInput && imageInput.files[0]) {
                    // Nueva imagen seleccionada
                    const reader = new FileReader();
                    reader.onload = e => resolve({ description, image: e.target.result });
                    reader.readAsDataURL(imageInput.files[0]);
                } else if (existingImage) {
                    // Mantener imagen existente
                    resolve({ description, image: existingImage.src });
                } else {
                    // Sin imagen
                    resolve({ description, image: null });
                }
            });
        });

        Promise.all(imagePromises).then(resolvedPrizes => {
            const raffle = this.raffles[raffleIndex];

            // Creamos un objeto solo con los datos a actualizar, excluyendo los participantes
            const updatedData = {
                name: name,
                ticketPrice: parseFloat(document.getElementById('edit-ticket-price').value) || 0,
                maxNumbers: maxNumbers || 100,
                prizes: resolvedPrizes
            };
 
            // Enviar actualización al backend
            fetch(`${this.apiBaseUrl}/api/raffles/${raffle._id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(updatedData)
            })
            .then(async (response) => {
                const contentType = (response.headers.get('content-type') || '').toLowerCase();
                if (!response.ok) {
                    if (contentType.includes('application/json')) {
                        const err = await response.json().catch(() => null);
                        throw new Error((err && err.message) ? err.message : 'Error al actualizar la rifa.');
                    }
                    const text = await response.text().catch(() => '');
                    throw new Error(`Error al actualizar la rifa: ${text.substring(0,200)}`);
                }
                // Si es JSON, consumirlo para evitar problemas con algunos servidores
                if (contentType.includes('application/json')) await response.json().catch(() => null);
                // Recargamos los datos desde la DB para asegurar consistencia
                this.loadRafflesFromDB(); 
                this.closeEditModal();
                this.showToast('Rifa actualizada exitosamente', 'success');
            })
            .catch(error => this.showToast(error.message, 'error'));
        }).finally(() => {
            this.hideLoading(submitButton);
        });
    }

    // Funcionalidad de Edición de Participante
    async openEditParticipantModal(participantId, raffleId) {
        // Si no se proporciona un raffleId, o si el currentRaffle no coincide,
        // necesitamos cargar la información correcta primero.
        if (!this.currentRaffle || this.currentRaffle._id !== raffleId) {
            try {
                const response = await fetch(`${this.apiBaseUrl}/api/raffles/${raffleId}`);
                if (!response.ok) throw new Error('No se pudo cargar la información de la rifa para editar.');
                this.currentRaffle = await response.json();
            } catch (error) {
                this.showToast(error.message, 'error');
                return;
            }
        }
        // Buscamos al participante por su _id. Usamos `p._id &&` para evitar errores
        // si un participante recién creado en el frontend aún no tiene _id.
        const participant = this.currentRaffle.participants.find(p => p._id && p._id.toString() === participantId);

        if (!participant) {
            console.error("Participante no encontrado con ID:", participantId);
            return;
        }
        document.getElementById('edit-participant-id').value = participant._id;
        document.getElementById('edit-participant-name').value = participant.name;
        document.getElementById('edit-participant-phone').value = participant.phone;
        document.getElementById('edit-participant-email').value = participant.email || '';

        document.getElementById('modal-overlay').classList.add('active');
        document.getElementById('edit-participant-modal').classList.add('active');
    }

    updateParticipant(event) {
        event.preventDefault();
        const form = event.target;
        const submitButton = form.querySelector('button[type="submit"]');
        const participantId = document.getElementById('edit-participant-id').value;

        if (!this.currentRaffle || !participantId) return;

        const participantIndex = this.currentRaffle.participants.findIndex(p => p._id.toString() === participantId);
        if (participantIndex === -1) return;

        const name = document.getElementById('edit-participant-name').value.trim();
        const phone = document.getElementById('edit-participant-phone').value.trim();
        const email = document.getElementById('edit-participant-email').value.trim();

        // Validaciones
        if (!name || !phone) {
            this.showToast('El nombre y el teléfono son obligatorios.', 'error');
            return;
        }

        // Validar que el número de teléfono no esté duplicado (excluyendo al propio participante)
        const phoneExists = this.currentRaffle.participants.some(p => p.phone === phone && p._id.toString() !== participantId);
        if (phoneExists) {
            this.showToast('Este número de teléfono ya está registrado por otro participante.', 'error');
            return;
        }

        this.showLoading(submitButton);

        const updatedData = {
            name: name,
            phone: phone,
            email: email
        };

        // Usar el endpoint dedicado para actualizar participantes
        fetch(`${this.apiBaseUrl}/api/participants/${participantId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(updatedData)
        })
        .then(async (response) => {
            const contentType = (response.headers.get('content-type') || '').toLowerCase();
            if (!response.ok) {
                if (contentType.includes('application/json')) {
                    const err = await response.json().catch(() => null);
                    throw new Error((err && err.message) ? err.message : 'Error al actualizar el participante.');
                }
                const text = await response.text().catch(() => '');
                throw new Error(`Error al actualizar el participante: ${text.substring(0,200)}`);
            }
            if (!contentType.includes('application/json')) {
                const text = await response.text().catch(() => '');
                throw new Error(`Respuesta inválida del servidor (no JSON). Respuesta: ${text.substring(0,200)}`);
            }
            return response.json();
        })
        .then(updatedParticipant => {
            // Actualizar el participante en el estado local
            this.currentRaffle.participants[participantIndex] = updatedParticipant;
            this.closeCurrentModal();
            // Recargar la lista para mostrar los cambios
            this.loadParticipants(this.currentRaffle._id, true);
            this.showToast('Participante actualizado exitosamente.', 'success');
        })
        .catch(error => {
            this.showToast(error.message, 'error');
        })
        .finally(() => {
            this.hideLoading(submitButton);
        });
    }

    // Funcionalidad de Eliminación de Participante
    openDeleteParticipantModal(participantId) {
        if (!this.currentRaffle) return;
        const participant = this.currentRaffle.participants.find(p => p._id === participantId);
        if (!participant) return;

        this.deletingParticipantId = participantId;
        document.getElementById('delete-participant-name').textContent = participant.name;

        document.getElementById('modal-overlay').classList.add('active');
        document.getElementById('delete-participant-confirm-modal').classList.add('active');
    }

    deleteParticipant() {
        if (!this.currentRaffle || !this.deletingParticipantId) return;

        const raffleId = this.currentRaffle._id;
        const participantId = this.deletingParticipantId;

        // Mostrar indicador de carga en el botón de confirmación
        const submitButton = document.getElementById('confirm-delete-participant-btn');
        this.showLoading(submitButton);

        fetch(`${this.apiBaseUrl}/api/raffles/${raffleId}/participants/${participantId}`, {
            method: 'DELETE'
        })
        .then(async (response) => {
            const contentType = (response.headers.get('content-type') || '').toLowerCase();
            if (!response.ok) {
                if (contentType.includes('application/json')) {
                    const err = await response.json().catch(() => null);
                    throw new Error((err && err.message) ? err.message : 'Error del servidor');
                }
                const text = await response.text().catch(() => '');
                throw new Error(`Error del servidor: ${text.substring(0,200)}`);
            }
            if (!contentType.includes('application/json')) {
                const text = await response.text().catch(() => '');
                throw new Error(`Respuesta inválida del servidor (no JSON). Respuesta: ${text.substring(0,200)}`);
            }
            return response.json();
        })
        .then(data => {
            // Actualizar la rifa en el frontend con los datos del servidor
            const raffleIndex = this.raffles.findIndex(r => r._id === raffleId);
            if (raffleIndex !== -1) {
                this.raffles[raffleIndex] = data.updatedRaffle;
            }

            this.loadParticipants(raffleId, true); // Recargar la lista de participantes
            this.updateDashboard(); // Actualizar contadores
            this.showToast(data.message, 'success');
        })
        .catch(error => this.showToast(error.message, 'error'))
        .finally(() => {
            this.hideLoading(submitButton);
            this.closeCurrentModal(); // Asegurarse de cerrar el modal siempre
            this.deletingParticipantId = null;
        });
    }

    // Funcionalidad de Eliminación
    openDeleteModal(raffleId) {
        const raffle = this.raffles.find(r => r._id === raffleId);
        if (!raffle) return;

        this.deletingRaffleId = raffleId;
        document.getElementById('delete-raffle-name').textContent = raffle.name;

        document.getElementById('modal-overlay').classList.add('active');
        document.getElementById('delete-confirm-modal').classList.add('active');
    }

    closeDeleteModal() {
        document.getElementById('delete-confirm-modal').classList.remove('active');
        this.deletingRaffleId = null;
    }

    deleteRaffle() {
        if (!this.deletingRaffleId) return;

        const submitButton = document.getElementById('confirm-delete-btn');
        this.showLoading(submitButton);

        fetch(`${this.apiBaseUrl}/api/raffles/${this.deletingRaffleId}`, {
            method: 'DELETE'
        })
        .then(async (response) => {
            const contentType = (response.headers.get('content-type') || '').toLowerCase();
            if (!response.ok) {
                if (contentType.includes('application/json')) {
                    const err = await response.json().catch(() => null);
                    throw new Error((err && err.message) ? err.message : 'Error del servidor');
                }
                const text = await response.text().catch(() => '');
                throw new Error(`Error del servidor: ${text.substring(0,200)}`);
            }
            if (!contentType.includes('application/json')) {
                const text = await response.text().catch(() => '');
                throw new Error(`Respuesta inválida del servidor (no JSON). Respuesta: ${text.substring(0,200)}`);
            }
            return response.json();
        })
        .then(data => {
            // Si la eliminación fue exitosa, actualizamos el estado del frontend.
            this.raffles = this.raffles.filter(r => r._id !== this.deletingRaffleId);
            this.updateDashboard();
            this.updateRaffleSelectors();
            this.showToast(data.message || 'Rifa eliminada exitosamente', 'success');
        })
        .catch(error => this.showToast(error.message, 'error'))
        .finally(() => {
            this.hideLoading(submitButton);
            this.closeCurrentModal(); // Asegurarse de cerrar el modal siempre
            this.deletingRaffleId = null;
        });
    }

    // Funcionalidad de Reinicio
    openResetModal() {
        if (!this.currentRaffle) return;

        this.resettingRaffleId = this.currentRaffle.id;
        document.getElementById('reset-raffle-name').textContent = this.currentRaffle.name;

        document.getElementById('modal-overlay').classList.add('active');
        document.getElementById('reset-confirm-modal').classList.add('active');
    }

    closeResetModal() {
        document.getElementById('reset-confirm-modal').classList.remove('active');
        this.resettingRaffleId = null;
    }

    confirmResetRaffle() {
        if (!this.resettingRaffleId) return;

        const raffleIndex = this.raffles.findIndex(r => r._id === this.resettingRaffleId);
        if (raffleIndex === -1) return;

        const raffle = this.raffles[raffleIndex];
        raffle.isCompleted = false;
        raffle.winners = [];

        fetch(`${this.apiBaseUrl}/api/raffles/${raffle._id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(raffle)
        })
        .then(async (response) => {
            const contentType = (response.headers.get('content-type') || '').toLowerCase();
            if (!response.ok) {
                if (contentType.includes('application/json')) {
                    const err = await response.json().catch(() => null);
                    throw new Error((err && err.message) ? err.message : 'Error al reiniciar la rifa.');
                }
                const text = await response.text().catch(() => '');
                throw new Error(`Error al reiniciar la rifa: ${text.substring(0,200)}`);
            }
            this.closeResetModal();
            this.updateDashboard();
            this.loadDrawInterface(raffle._id); // Recargar la interfaz de sorteo
            this.showToast('Rifa reiniciada exitosamente.', 'success');
        })
        .catch(error => this.showToast(error.message, 'error'));
    }

    // Indicador de carga en botones
    showLoading(button) {
        if (!button) return;
        document.getElementById('loading-overlay').classList.add('active'); // Mostrar el overlay de carga
        button.disabled = true;
    }

    hideLoading(button) {
        if (!button) return;
        document.getElementById('loading-overlay').classList.remove('active'); // Ocultar el overlay de carga
        button.disabled = false;
    }

    handleAdminSort(column) {
        if (this.adminSortColumn === column) {
            // Si se hace clic en la misma columna, se invierte la dirección
            this.adminSortDirection = this.adminSortDirection === 'asc' ? 'desc' : 'asc';
        } else {
            // Si es una nueva columna, se establece y se ordena de forma ascendente
            this.adminSortColumn = column;
            this.adminSortDirection = 'asc';
        }
        // Volver a renderizar la lista con el nuevo orden
        this.renderAdminParticipantsList(document.getElementById('admin-participant-search').value);
    }

    // --- Panel de Administración ---

     renderAdminPanel() {
         this.renderAdminRafflesList();
         this.loadParticipants(document.getElementById('select-raffle').value);
     }
 
     renderAdminRafflesList() {
         const container = document.getElementById('admin-raffles-list');
         if (this.raffles.length === 0) {
             container.innerHTML = '<p class="no-data">No hay rifas creadas.</p>';
             return;
         }
 
         const tableHTML = `
             <table class="admin-table">
                 <thead>
                     <tr>
                         <th>Nombre</th>
                         <th>Estado</th>
                         <th>Tickets</th>
                         <th>Participantes</th>
                         <th>Precio</th>
                         <th>Acciones</th>
                     </tr>
                 </thead>
                 <tbody>
                     ${this.raffles.map(raffle => {
                         const percentage = raffle.maxNumbers > 0 ? (raffle.soldNumbers.length / raffle.maxNumbers) * 100 : 0;
                         return `
                             <tr>
                                 <td data-label="Nombre">${raffle.name}</td>
                                 <td data-label="Estado">
                                     <span class="raffle-status ${raffle.isCompleted ? 'completed' : 'active'}">
                                         ${raffle.isCompleted ? 'Completada' : 'Activa'}
                                     </span>
                                 </td>
                                 <td data-label="Tickets">${raffle.soldNumbers.length} / ${raffle.maxNumbers} (${percentage.toFixed(1)}%)</td>
                                 <td data-label="Participantes">${raffle.participants.length}</td>
                                 <td data-label="Precio">$${raffle.ticketPrice.toFixed(2)}</td>
                                 <td data-label="Acciones" class="actions">
                                     <button class="btn-icon view" title="Ver Participantes" data-raffle-id="${raffle._id}" data-action="view"><i class="fas fa-users"></i></button>
                                     <button class="btn-icon edit" title="Editar Rifa" data-raffle-id="${raffle._id}" data-action="edit"><i class="fas fa-edit"></i></button>
                                     <button class="btn-icon delete" title="Eliminar Rifa" data-raffle-id="${raffle._id}" data-action="delete"><i class="fas fa-trash-alt"></i></button>
                                 </td>
                             </tr>
                         `;
                     }).join('')}
                 </tbody>
             </table>
         `;
         container.innerHTML = tableHTML;
     }
 
    createAdminSortableHeader(column, title) {
        let indicator = '';
        if (this.adminSortColumn === column) {
            indicator = this.adminSortDirection === 'asc' ? 'fa-sort-up' : 'fa-sort-down';
        }
        return `<th data-sort="${column}">${title} <span class="sort-indicator fas ${indicator}"></span></th>`;
    }

    switchAdminTab(tabId) {
        // Ocultar todos los contenidos de las pestañas y desactivar botones
        document.querySelectorAll('.admin-tab-content').forEach(content => {
            content.classList.remove('active');
        });
        document.querySelectorAll('.admin-tab-btn').forEach(btn => {
            btn.classList.remove('active');
        });

        // Mostrar el contenido de la pestaña seleccionada y activar el botón
        document.getElementById(tabId).classList.add('active');
        document.querySelector(`.admin-tab-btn[data-tab="${tabId}"]`).classList.add('active');

        // Lógica específica al cambiar de pestaña
        if (tabId === 'management') {
            this.renderAdminRafflesList();
        }
    }
}

// Inicializar la aplicación cuando el DOM esté listo
document.addEventListener('DOMContentLoaded', () => {
    window.raffleApp = new RaffleSystem();
});
