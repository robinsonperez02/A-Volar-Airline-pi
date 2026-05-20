const API_BASE_URL = 'http://127.0.0.1:3000';

document.addEventListener('DOMContentLoaded', () => {
    
    // 1. CARGAR EL ENCABEZADO
    const contenedorHeader = document.getElementById('contenedor-header');
    if (contenedorHeader) {
        fetch('../componentes/header.html') 
            .then(response => {
                if (!response.ok) throw new Error("No se encontró header.html");
                return response.text();
            })
            .then(data => {
                contenedorHeader.innerHTML = data;
            })
            .catch(error => console.error('Error al cargar el header:', error));
    }

    // 2. CARGAR EL BUSCADOR DE VUELOS
    const placeholderBuscador = document.getElementById('contenedor-buscador');
    if (placeholderBuscador) {
        fetch('../ReservaInter_Nacio/reserva_IN.html')
            .then(response => {
                if (!response.ok) throw new Error("No se encontró reserva_IN.html");
                return response.text();
            })
            .then(html => {
                placeholderBuscador.innerHTML = html;
                inicializarLogica(); 
            })
            .catch(error => console.error('Error al cargar el buscador:', error));
    }

    // 3. CARGAR EL PIE DE PÁGINA (Agregado aquí)
    const contenedorFooter = document.getElementById('contenedor-footer');
    if (contenedorFooter) {
        fetch('../componentes/footer.html') 
            .then(response => {
                if (!response.ok) throw new Error("No se encontró footer.html");
                return response.text();
            })
            .then(data => {
                contenedorFooter.innerHTML = data;
            })
            .catch(error => console.error('Error al cargar el footer:', error));
    }

    // If the page already contains the search form (e.g., homepage), initialize logic
    const existingSearchForm = document.getElementById('search-form');
    if (existingSearchForm) {
        // Wait a tick so the rest of DOM is ready, then initialize
        setTimeout(() => inicializarLogica(), 50);
    }
});

// 4. LÓGICA DE FUNCIONAMIENTO
function inicializarLogica() {
    const tabBtns = document.querySelectorAll('.tab-btn');
    const returnGroup = document.getElementById('return-group');
    const returnInput = document.getElementById('return-date');
    const searchForm = document.getElementById('search-form');
    const resultsSection = document.getElementById('results-section');
    const resultsList = document.getElementById('results-list');
    const originInput = document.getElementById('origin');
    const destinationInput = document.getElementById('destination');
    const originSuggestions = document.getElementById('origin-suggestions');
    const destinationSuggestions = document.getElementById('destination-suggestions');

    if (!searchForm) return;

    const cityCache = new Map();
    const requestTokens = { origin: 0, destination: 0 };
    const selectedCities = { origin: '', destination: '' };

    async function buscarCiudades(term) {
        const normalized = String(term || '').trim().toLowerCase();
        if (cityCache.has(normalized)) {
            return cityCache.get(normalized);
        }

        const url = new URL(`${API_BASE_URL}/api/ciudades`);
        if (normalized) {
            url.searchParams.set('q', normalized);
        }
        url.searchParams.set('limit', '8');

        const resp = await fetch(url.toString());
        const json = await resp.json();
        const ciudades = Array.isArray(json.ciudades) ? json.ciudades : [];
        cityCache.set(normalized, ciudades);
        return ciudades;
    }

    function cerrarSugerencias() {
        [originSuggestions, destinationSuggestions].forEach((box) => {
            if (box) {
                box.innerHTML = '';
                box.style.display = 'none';
            }
        });
        // Also remove any floating suggestion containers appended to body
        try {
            const floatIds = [
                originSuggestions?.id ? originSuggestions.id + '-floating' : null,
                destinationSuggestions?.id ? destinationSuggestions.id + '-floating' : null
            ];
            floatIds.forEach(id => {
                if (!id) return;
                const el = document.getElementById(id);
                if (el) el.remove();
            });
        } catch (e) {
            // ignore
        }
    }

    // Render suggestions in a floating container appended to body to avoid being clipped by parent overflow
    function pintarSugerencias(container, cities, onSelect, inputEl) {
        if (!container) return;

        // Remove any previous floating suggestions for this container
        const floatId = container.id ? container.id + '-floating' : null;
        if (floatId) {
            const prev = document.getElementById(floatId);
            if (prev) prev.remove();
        }

        if (!cities.length) {
            // ensure original container hidden
            if (container) container.style.display = 'none';
            return;
        }

        // Create floating container
        const floating = document.createElement('div');
        if (floatId) floating.id = floatId;
        floating.className = container.className + ' floating';
        floating.style.position = 'absolute';
        floating.style.zIndex = '99999';
        floating.style.display = 'block';

        // Position relative to input element
        try {
            const rect = inputEl.getBoundingClientRect();
            floating.style.left = (rect.left + window.scrollX) + 'px';
            floating.style.top = (rect.bottom + window.scrollY + 8) + 'px';
            floating.style.width = rect.width + 'px';
        } catch (e) {
            // fallback to full width of container
            try {
                floating.style.left = container.getBoundingClientRect().left + 'px';
                floating.style.top = (container.getBoundingClientRect().bottom + 8) + 'px';
                floating.style.width = container.offsetWidth + 'px';
            } catch (ee) {
                // ignore
            }
        }

        // Populate
        cities.forEach((city) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'suggestion-item';
            button.innerHTML = `
                <span class="suggestion-city">${city.nombre}</span>
                <span class="suggestion-meta">Seleccionar ciudad</span>
            `;
            button.addEventListener('mousedown', (event) => {
                event.preventDefault();
                onSelect(city.nombre);
                // remove floating after selection
                const f = document.getElementById(floatId);
                if (f) f.remove();
            });
            floating.appendChild(button);
        });

        document.body.appendChild(floating);
    }

    async function actualizarSugerencias(tipo) {
        const input = tipo === 'origin' ? originInput : destinationInput;
        const container = tipo === 'origin' ? originSuggestions : destinationSuggestions;
        const otherInput = tipo === 'origin' ? destinationInput : originInput;
        const otherSelected = tipo === 'origin' ? selectedCities.destination : selectedCities.origin;

        if (!input || !container) return;

        const term = input.value.trim();
        const normalizedTerm = term.toLowerCase();

        if (String(selectedCities[tipo] || '').toLowerCase() !== normalizedTerm) {
            selectedCities[tipo] = '';
        }

        const token = ++requestTokens[tipo];

        try {
            const ciudades = await buscarCiudades(term);
            if (token !== requestTokens[tipo]) return;

            const otherValue = String(otherInput?.value || '').trim().toLowerCase();
            const blockedValue = String(otherSelected || '').trim().toLowerCase();
            const currentValue = normalizedTerm;
            const filtered = ciudades.filter((city) => {
                const name = String(city.nombre || '').trim().toLowerCase();
                if (!name) return false;
                if (name === otherValue) return false;
                if (name === blockedValue) return false;
                return !currentValue || name.includes(currentValue);
            });

            pintarSugerencias(container, filtered, (value) => {
                input.value = value;
                selectedCities[tipo] = value;
                cerrarSugerencias();

                if (otherInput && otherInput.value.trim().toLowerCase() === value.trim().toLowerCase()) {
                    otherInput.value = '';
                    selectedCities[tipo === 'origin' ? 'destination' : 'origin'] = '';
                }

                if (selectedCities.origin && selectedCities.destination) {
                    cerrarSugerencias();
                }
            }, input);
        } catch (err) {
            console.error('No se pudieron cargar ciudades', err);
            container.style.display = 'none';
        }
    }

    if (originInput && originSuggestions) {
        originInput.addEventListener('input', () => actualizarSugerencias('origin'));
        originInput.addEventListener('focus', () => {
            // Invalidate any pending destination requests and remove its floating panel
            try { requestTokens.destination++; } catch (e) {}
            if (destinationSuggestions) {
                destinationSuggestions.innerHTML = '';
                destinationSuggestions.style.display = 'none';
            }
            cerrarSugerencias();
            actualizarSugerencias('origin');
        });
    }

    if (destinationInput && destinationSuggestions) {
        destinationInput.addEventListener('input', () => actualizarSugerencias('destination'));
        destinationInput.addEventListener('focus', () => {
            // Invalidate any pending origin requests and remove its floating panel
            try { requestTokens.origin++; } catch (e) {}
            if (originSuggestions) {
                originSuggestions.innerHTML = '';
                originSuggestions.style.display = 'none';
            }
            cerrarSugerencias();
            actualizarSugerencias('destination');
        });
    }

    if (originInput) {
        originInput.addEventListener('blur', () => {
            if (destinationInput && originInput.value.trim().toLowerCase() === destinationInput.value.trim().toLowerCase()) {
                destinationInput.value = '';
                selectedCities.destination = '';
            }
        });
    }

    if (destinationInput) {
        destinationInput.addEventListener('blur', () => {
            if (originInput && destinationInput.value.trim().toLowerCase() === originInput.value.trim().toLowerCase()) {
                originInput.value = '';
                selectedCities.origin = '';
            }
        });
    }

    document.addEventListener('click', (event) => {
        if (!event.target.closest('.autocomplete-wrap')) {
            cerrarSugerencias();
        }
    });

    tabBtns.forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            tabBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            const isOneWay = btn.getAttribute('data-type') === 'one-way';
            returnGroup.style.display = isOneWay ? 'none' : 'block';
            returnInput.required = !isOneWay;
        });
    });

    searchForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const origin = String(document.getElementById('origin')?.value || '').trim();
        const destination = String(document.getElementById('destination')?.value || '').trim();
        const passengers = document.getElementById('passengers').value;

        if (!origin || !destination) {
            resultsList.innerHTML = '<p style="color: white;">Debes completar origen y destino.</p>';
            resultsSection.style.display = 'block';
            return;
        }

        if (origin.toLowerCase() === destination.toLowerCase()) {
            resultsList.innerHTML = '<p style="color: white;">Origen y destino no pueden ser iguales.</p>';
            resultsSection.style.display = 'block';
            return;
        }

        resultsList.innerHTML = '';
        resultsSection.style.display = 'block';

        fetch(`${API_BASE_URL}/api/vuelos?origen=${encodeURIComponent(origin)}&destino=${encodeURIComponent(destination)}&pasajeros=${encodeURIComponent(passengers)}`)
            .then(response => response.json().then(data => ({ ok: response.ok, data })))
            .then(({ ok, data }) => {
                if (!ok) {
                    throw new Error(data.error || 'No se pudieron buscar vuelos');
                }

                if (!data.vuelos || data.vuelos.length === 0) {
                    resultsList.innerHTML = '<p style="color: white;">No se encontraron vuelos para esa ruta.</p>';
                    return;
                }

                data.vuelos.forEach(vuelo => {
                    const card = document.createElement('div');
                    card.className = 'flight-card';
                    card.innerHTML = `
                        <div class="flight-main-info">
                            <h3>${vuelo.origen.toUpperCase()} ➔ ${vuelo.destino.toUpperCase()}</h3>
                            <div class="tags-row">
                                <span class="tag">ID: ${vuelo.id}</span>
                                <span class="tag">🕒 ${vuelo.hora}</span>
                            </div>
                        </div>
                        <div class="price-box">
                            <span class="amount">$${Number(vuelo.total || 0).toLocaleString('es-CO')}</span>
                            <button class="btn-reservar">Seleccionar</button>
                        </div>`;

                    card.querySelector('.btn-reservar').addEventListener('click', async () => {
                        // Crear reserva directamente en la base de datos mediante API
                        try {
                            // Intentar usar usuario logueado
                            let cliente = null;
                            const currentUserRaw = localStorage.getItem('currentUser');
                            if (currentUserRaw) {
                                try {
                                    const u = JSON.parse(currentUserRaw);
                                    const fullName = String(u.name || '').trim();
                                    const nameParts = fullName.split(/\s+/).filter(Boolean);
                                    const nombres = u.nombres || nameParts.slice(0, 1).join(' ') || 'Cliente';
                                    const apellidos = u.apellidos || nameParts.slice(1).join(' ');
                                    cliente = {
                                        nombres,
                                        apellidos,
                                        email: u.email || u.username || ('guest+' + Date.now() + '@local')
                                    };
                                } catch (e) {
                                    // ignore parse error
                                }
                            }

                            // Si no hay cliente, crear un cliente temporal "invitado"
                            if (!cliente) {
                                cliente = {
                                    nombres: 'Cliente',
                                    apellidos: 'Anónimo',
                                    email: 'guest+' + Date.now() + '@local'
                                };
                            }

                            const body = {
                                vuelo_codigo: vuelo.id || vuelo.codigo,
                                cliente: cliente,
                                asiento: null,
                                clase: vuelo.clase || 'ECONÓMICA',
                                precio_total: vuelo.total || vuelo.precio || 0
                            };

                            const resp = await fetch(`${API_BASE_URL}/api/reservas`, {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify(body)
                            });

                            const data = await resp.json();
                            if (!resp.ok) throw new Error(data.error || 'No se pudo crear la reserva');

                            // Guardar reserva localmente y redirigir a finalizar_compra
                            const reservaInfo = {
                                id_reserva: data.id_reserva,
                                vuelo: body.vuelo_codigo,
                                cliente: cliente,
                                total: body.precio_total
                            };
                            localStorage.setItem('ultimaReserva', JSON.stringify(reservaInfo));

                            alert('Reserva creada (ID: ' + data.id_reserva + '). Redirigiendo a finalizar compra...');
                            window.location.href = '../EstadoReserva/estado_reserva.html';
                        } catch (err) {
                            console.error('Error creando reserva:', err);
                            alert('Error al crear la reserva: ' + (err.message || err));
                        }
                    });
                    resultsList.appendChild(card);
                });
            })
            .catch(error => {
                resultsList.innerHTML = `<p>${error.message}</p>`;
            });
    });
}
