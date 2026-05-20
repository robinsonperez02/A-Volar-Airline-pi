-- =====================================================
-- SCRIPT DE CREACIÓN DE TABLAS PARA AVOLAR
-- Sistema de reservas de vuelos
-- =====================================================

-- Tabla de Ciudades
CREATE TABLE IF NOT EXISTS ciudad (
    id_ciudad SERIAL PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL UNIQUE,
    pais VARCHAR(100) NOT NULL,
    codigo_aeropuerto VARCHAR(10) UNIQUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Tabla de Usuarios
CREATE TABLE IF NOT EXISTS usuario (
    id_usuario SERIAL PRIMARY KEY,
    nombre VARCHAR(150) NOT NULL,
    apellido VARCHAR(150) NOT NULL,
    email VARCHAR(150) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL,
    telefono VARCHAR(20),
    fecha_nacimiento DATE,
    numero_documento VARCHAR(50) UNIQUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Tabla de Vuelos
CREATE TABLE IF NOT EXISTS vuelo (
    id_vuelo SERIAL PRIMARY KEY,
    codigo VARCHAR(10) NOT NULL UNIQUE,
    id_origen INTEGER NOT NULL REFERENCES ciudad(id_ciudad),
    id_destino INTEGER NOT NULL REFERENCES ciudad(id_ciudad),
    fecha_salida TIMESTAMP NOT NULL,
    fecha_llegada TIMESTAMP NOT NULL,
    capacidad INTEGER NOT NULL,
    asientos_disponibles INTEGER NOT NULL,
    precio_base DECIMAL(10, 2) NOT NULL,
    estado VARCHAR(20) DEFAULT 'activo',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CHECK (fecha_salida < fecha_llegada),
    CHECK (capacidad > 0),
    CHECK (asientos_disponibles >= 0)
);

-- Tabla de Estados de Reserva
CREATE TABLE IF NOT EXISTS estado_reserva (
    id_estado SERIAL PRIMARY KEY,
    nombre VARCHAR(50) NOT NULL UNIQUE,
    descripcion VARCHAR(255),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Tabla de Reservas
CREATE TABLE IF NOT EXISTS reserva (
    id_reserva SERIAL PRIMARY KEY,
    id_usuario INTEGER NOT NULL REFERENCES usuario(id_usuario),
    id_vuelo INTEGER NOT NULL REFERENCES vuelo(id_vuelo),
    id_estado INTEGER DEFAULT 1 REFERENCES estado_reserva(id_estado),
    cantidad_pasajeros INTEGER NOT NULL,
    precio_total DECIMAL(10, 2) NOT NULL,
    fecha_reserva TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    fecha_pago TIMESTAMP,
    numero_confirmacion VARCHAR(50) UNIQUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CHECK (cantidad_pasajeros > 0)
);

-- Tabla de Pasajeros (personas que viajarán)
CREATE TABLE IF NOT EXISTS pasajero (
    id_pasajero SERIAL PRIMARY KEY,
    id_reserva INTEGER NOT NULL REFERENCES reserva(id_reserva),
    nombre VARCHAR(150) NOT NULL,
    apellido VARCHAR(150) NOT NULL,
    numero_documento VARCHAR(50),
    tipo_documento VARCHAR(20),
    fecha_nacimiento DATE,
    genero VARCHAR(20),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Tabla de Paquetes/Ofertas
CREATE TABLE IF NOT EXISTS paquete (
    id_paquete SERIAL PRIMARY KEY,
    titulo VARCHAR(200) NOT NULL,
    descripcion TEXT,
    precio_base DECIMAL(10, 2) NOT NULL,
    id_origen INTEGER NOT NULL REFERENCES ciudad(id_ciudad),
    id_destino INTEGER NOT NULL REFERENCES ciudad(id_ciudad),
    fecha_inicio DATE NOT NULL,
    fecha_fin DATE NOT NULL,
    incluye_hospedaje BOOLEAN DEFAULT FALSE,
    incluye_tours BOOLEAN DEFAULT FALSE,
    duracion_dias INTEGER,
    disponible BOOLEAN DEFAULT TRUE,
    imagen_url VARCHAR(500),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Tabla de Ofertas Especiales
CREATE TABLE IF NOT EXISTS oferta (
    id_oferta SERIAL PRIMARY KEY,
    titulo VARCHAR(200) NOT NULL,
    descripcion TEXT,
    descuento_porcentaje DECIMAL(5, 2),
    descuento_monto DECIMAL(10, 2),
    fecha_inicio DATE NOT NULL,
    fecha_fin DATE NOT NULL,
    activa BOOLEAN DEFAULT TRUE,
    applicable_a_vuelos BOOLEAN DEFAULT FALSE,
    applicable_a_paquetes BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Tabla de Pagos
CREATE TABLE IF NOT EXISTS pago (
    id_pago SERIAL PRIMARY KEY,
    id_reserva INTEGER NOT NULL REFERENCES reserva(id_reserva),
    monto DECIMAL(10, 2) NOT NULL,
    metodo_pago VARCHAR(50) NOT NULL,
    estado_pago VARCHAR(20) DEFAULT 'pendiente',
    numero_transaccion VARCHAR(100) UNIQUE,
    fecha_pago TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Tabla de Auditoría (para registrar cambios)
CREATE TABLE IF NOT EXISTS auditoria (
    id_auditoria SERIAL PRIMARY KEY,
    tabla VARCHAR(50) NOT NULL,
    id_registro INTEGER NOT NULL,
    accion VARCHAR(20) NOT NULL,
    usuario_id INTEGER,
    datos_anteriores TEXT,
    datos_nuevos TEXT,
    fecha TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- =====================================================
-- INSERCIONES DE DATOS INICIALES
-- =====================================================

-- Insertar ciudades principales
INSERT INTO ciudad (nombre, pais, codigo_aeropuerto) VALUES
('Bogotá', 'Colombia', 'BOG'),
('Medellín', 'Colombia', 'MDE'),
('Cartagena', 'Colombia', 'CTG'),
('Cali', 'Colombia', 'CLO'),
('Santa Marta', 'Colombia', 'SMR'),
('Miami', 'Estados Unidos', 'MIA'),
('Orlando', 'Estados Unidos', 'MCO'),
('Nueva York', 'Estados Unidos', 'JFK'),
('Cancún', 'México', 'CUN'),
('Ciudad de México', 'México', 'MEX'),
('San Juan', 'Puerto Rico', 'SJU'),
('Panamá', 'Panamá', 'PTY')
ON CONFLICT (codigo_aeropuerto) DO NOTHING;

-- Insertar estados de reserva
INSERT INTO estado_reserva (nombre, descripcion) VALUES
('pendiente', 'Reserva creada, awaiting payment'),
('confirmada', 'Pago recibido, reserva confirmada'),
('pagada', 'Reserva pagada completamente'),
('check_in', 'Check-in realizado'),
('completada', 'Vuelo completado'),
('cancelada', 'Reserva cancelada'),
('reembolsada', 'Reserva reembolsada')
ON CONFLICT (nombre) DO NOTHING;

-- Insertar vuelos de ejemplo
INSERT INTO vuelo (codigo, id_origen, id_destino, fecha_salida, fecha_llegada, capacidad, asientos_disponibles, precio_base, estado) VALUES
('AV001', 1, 2, '2026-06-01 08:00:00', '2026-06-01 10:30:00', 180, 145, 150.00, 'activo'),
('AV002', 1, 3, '2026-06-01 14:00:00', '2026-06-01 16:15:00', 180, 120, 180.00, 'activo'),
('AV003', 2, 1, '2026-06-02 06:00:00', '2026-06-02 08:30:00', 180, 160, 150.00, 'activo'),
('AV004', 1, 6, '2026-06-05 09:00:00', '2026-06-05 14:30:00', 220, 80, 450.00, 'activo'),
('AV005', 3, 1, '2026-06-03 15:00:00', '2026-06-03 17:20:00', 180, 90, 180.00, 'activo'),
('AV006', 1, 9, '2026-06-10 10:00:00', '2026-06-10 17:00:00', 240, 100, 580.00, 'activo'),
('AV007', 4, 2, '2026-06-04 07:30:00', '2026-06-04 09:45:00', 150, 110, 120.00, 'activo'),
('AV008', 5, 1, '2026-06-06 18:00:00', '2026-06-06 20:30:00', 180, 75, 200.00, 'activo')
ON CONFLICT (codigo) DO NOTHING;

-- =====================================================
-- ÍNDICES PARA OPTIMIZAR CONSULTAS
-- =====================================================

CREATE INDEX IF NOT EXISTS idx_usuario_email ON usuario(email);
CREATE INDEX IF NOT EXISTS idx_vuelo_origen_destino ON vuelo(id_origen, id_destino);
CREATE INDEX IF NOT EXISTS idx_vuelo_fecha_salida ON vuelo(fecha_salida);
CREATE INDEX IF NOT EXISTS idx_reserva_usuario ON reserva(id_usuario);
CREATE INDEX IF NOT EXISTS idx_reserva_vuelo ON reserva(id_vuelo);
CREATE INDEX IF NOT EXISTS idx_reserva_estado ON reserva(id_estado);
CREATE INDEX IF NOT EXISTS idx_pasajero_reserva ON pasajero(id_reserva);
CREATE INDEX IF NOT EXISTS idx_pago_reserva ON pago(id_reserva);
CREATE INDEX IF NOT EXISTS idx_paquete_origen_destino ON paquete(id_origen, id_destino);
CREATE INDEX IF NOT EXISTS idx_paquete_fechas ON paquete(fecha_inicio, fecha_fin);
CREATE INDEX IF NOT EXISTS idx_oferta_vigencia ON oferta(fecha_inicio, fecha_fin);

-- =====================================================
-- CONFIRMACIÓN
-- =====================================================
-- Tablas creadas exitosamente. El sistema está listo para usar.
