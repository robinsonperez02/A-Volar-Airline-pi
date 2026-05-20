const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const path = require('path');
const bcrypt = require('bcryptjs');
const pool = require('./db');

// Load .env located in the backend folder regardless of current working dir
dotenv.config({ path: path.resolve(__dirname, '..', '.env') });

const app = express();
const port = Number(process.env.PORT || 3000);
const corsOrigin = process.env.FRONTEND_ORIGIN || '*';

app.use(cors({ origin: corsOrigin === '*' ? true : corsOrigin }));
app.use(express.json());

app.get('/api/health', async (_req, res) => {
  try {
    const result = await pool.query('SELECT NOW() AS server_time');
    res.json({ ok: true, serverTime: result.rows[0].server_time });
  } catch (error) {
    res.status(500).json({ ok: false, error: 'No se pudo conectar a PostgreSQL' });
  }
});

app.get('/api/vuelos', async (req, res) => {
  const origen = String(req.query.origen || '').trim();
  const destino = String(req.query.destino || '').trim();
  const pasajeros = Math.max(Number(req.query.pasajeros || 1), 1);

  if (!origen || !destino) {
    return res.status(400).json({ error: 'Debes enviar origen y destino' });
  }

  try {
    const query = `
      SELECT
        v.id_vuelo,
        v.codigo,
        co.nombre AS origen,
        cd.nombre AS destino,
        v.fecha_salida,
        v.fecha_llegada,
        v.capacidad,
        v.precio_base,
        v.estado
      FROM vuelo v
      INNER JOIN ciudad co ON co.id_ciudad = v.id_origen
      INNER JOIN ciudad cd ON cd.id_ciudad = v.id_destino
      WHERE co.nombre ILIKE $1
        AND cd.nombre ILIKE $2
      ORDER BY v.fecha_salida ASC
    `;

    const result = await pool.query(query, [origen, destino]);
    const vuelos = result.rows.map((vuelo) => {
      const precioBase = Number(vuelo.precio_base || 0);
      return {
        id: vuelo.codigo,
        codigo: vuelo.codigo,
        origen: vuelo.origen,
        destino: vuelo.destino,
        hora: vuelo.fecha_salida ? new Date(vuelo.fecha_salida).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' }) : 'Sin hora',
        clase: 'ECONÓMICA',
        precio: precioBase,
        total: precioBase * pasajeros,
      };
    });

    res.json({ vuelos });
  } catch (error) {
    res.status(500).json({ error: 'Error consultando vuelos', detail: error.message });
  }
});

// Listar o buscar ciudades disponibles
app.get('/api/ciudades', async (req, res) => {
  const term = String(req.query.q || req.query.term || '').trim();
  const limit = Math.min(Math.max(Number(req.query.limit || 8), 1), 20);

  try {
    const params = [];
    let whereClause = '';

    if (term) {
      params.push(`%${term}%`);
      whereClause = `WHERE nombre ILIKE $1`;
    }

    params.push(limit);

    const query = `
      SELECT DISTINCT ON (LOWER(nombre)) id_ciudad, nombre
      FROM ciudad
      ${whereClause}
      ORDER BY LOWER(nombre), id_ciudad
      LIMIT $${params.length}
    `;

    const result = await pool.query(query, params);
    res.json({ ciudades: result.rows });
  } catch (error) {
    res.status(500).json({ error: 'Error listando ciudades', detail: error.message });
  }
});

app.post('/api/reservas/validar', async (req, res) => {
  const codigo = String(req.body.codigo || '').trim();
  const nombre = String(req.body.nombre || '').trim();

  if (!codigo || !nombre) {
    return res.status(400).json({ error: 'Debes enviar codigo y nombre' });
  }

  try {
    const query = `
      SELECT
        r.id_reserva,
        r.fecha_reserva,
        r.precio_total,
        r.numero_confirmacion,
        CONCAT(u.nombre, ' ', u.apellido) AS nombre_completo,
        v.codigo AS codigo_vuelo,
        co.nombre AS origen,
        cd.nombre AS destino,
        v.fecha_salida,
        v.fecha_llegada,
        er.nombre AS estado_reserva
      FROM reserva r
      INNER JOIN usuario u ON u.id_usuario = r.id_usuario
      INNER JOIN vuelo v ON v.id_vuelo = r.id_vuelo
      INNER JOIN ciudad co ON co.id_ciudad = v.id_origen
      INNER JOIN ciudad cd ON cd.id_ciudad = v.id_destino
      INNER JOIN estado_reserva er ON er.id_estado = r.id_estado
      WHERE (
        CAST(r.id_reserva AS TEXT) = $1
        OR r.numero_confirmacion = $1
        OR UPPER(v.codigo) = UPPER($1)
      )
      AND LOWER(REGEXP_REPLACE(CONCAT(COALESCE(u.nombre, ''), ' ', COALESCE(u.apellido, '')), '\\s+', ' ', 'g')) =
          LOWER(REGEXP_REPLACE($2, '\\s+', ' ', 'g'))
      LIMIT 1
    `;

    const result = await pool.query(query, [codigo, nombre]);

    if (result.rowCount === 0) {
      return res.status(404).json({ found: false, message: 'Reserva no encontrada' });
    }

    res.json({ found: true, reserva: result.rows[0] });
  } catch (error) {
    res.status(500).json({ error: 'Error validando la reserva', detail: error.message });
  }
});

app.post('/api/usuarios', async (req, res) => {
  const {
    nombre,
    apellido,
    email,
    telefono,
    numero_documento,
    fecha_nacimiento,
  } = req.body;

  if (!nombre || !apellido || !email) {
    return res.status(400).json({ error: 'Faltan datos obligatorios: nombre, apellido, email' });
  }

  try {
    const query = `
      INSERT INTO usuario (
        nombre, apellido, email, telefono, numero_documento, fecha_nacimiento
      ) VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING *
    `;

    const result = await pool.query(query, [
      nombre,
      apellido,
      email,
      telefono || null,
      numero_documento || null,
      fecha_nacimiento || null,
    ]);

    res.status(201).json({ usuario: result.rows[0] });
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ error: 'Ya existe un usuario con ese email o documento' });
    }
    res.status(500).json({ error: 'No se pudo crear el usuario', detail: error.message });
  }
});

app.post('/api/registro', async (req, res) => {
  // Soportar ambas estructuras: nueva (nombre, apellido) y antigua (firstName, lastName)
  let nombre = req.body.nombre || req.body.firstName || '';
  let apellido = req.body.apellido || req.body.lastName || '';
  const middleName = req.body.middleName || '';
  const email = req.body.email || '';
  const password = req.body.password || '';
  const telefono = req.body.telefono || req.body.phone || '';
  const countryCode = req.body.countryCode || '';
  const altPhone = req.body.altPhone || '';
  const numero_documento = req.body.numero_documento || '';
  const fecha_nacimiento = req.body.fecha_nacimiento || req.body.birthDate || null;

  // Combinar nombre si viene en dos partes
  nombre = [nombre, middleName].filter(Boolean).join(' ').trim();

  if (!nombre || !apellido || !email || !password) {
    return res.status(400).json({ 
      error: 'Faltan campos obligatorios: nombre, apellido, email, password',
      recibido: { nombre, apellido, email, passwordProvided: !!password }
    });
  }

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const passwordHash = await bcrypt.hash(String(password), 10);
    
    // Combinar teléfono con código de país si es necesario
    const telefonoFinal = countryCode && telefono ? `${countryCode}${telefono}`.replace(/\s+/g, '') : telefono;

    const usuarioResult = await client.query(
      `INSERT INTO usuario (
         nombre, apellido, email, password, telefono, numero_documento, fecha_nacimiento
       ) VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id_usuario, nombre, apellido, email`,
      [
        nombre,
        apellido,
        email,
        passwordHash,
        telefonoFinal || null,
        numero_documento || null,
        fecha_nacimiento || null,
      ]
    );

    await client.query('COMMIT');

    res.status(201).json({
      ok: true,
      usuario: usuarioResult.rows[0],
      mensaje: 'Usuario registrado exitosamente',
    });
  } catch (error) {
    await client.query('ROLLBACK');
    if (error.code === '23505') {
      const duplicate = error.detail || '';
      if (duplicate.includes('email')) {
        return res.status(409).json({ error: 'Ya existe un usuario con ese correo' });
      }
      return res.status(409).json({ error: 'Ya existe un usuario con esos datos' });
    }
    res.status(500).json({ error: 'No se pudo registrar el usuario', detail: error.message });
  } finally {
    client.release();
  }
});

app.post('/api/login', async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');

  if (!email || !password) {
    return res.status(400).json({ error: 'Debes enviar correo y contraseña' });
  }

  try {
    const result = await pool.query(
      `SELECT id_usuario, nombre, apellido, email, password
       FROM usuario
       WHERE LOWER(email) = LOWER($1)
       LIMIT 1`,
      [email]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ ok: false, error: 'Usuario no registrado' });
    }

    const user = result.rows[0];
    const validPassword = await bcrypt.compare(password, user.password);

    if (!validPassword) {
      return res.status(401).json({ ok: false, error: 'La contraseña es incorrecta' });
    }

    res.json({
      ok: true,
      user: {
        id: user.id_usuario,
        email: user.email,
        nombre: user.nombre,
        apellido: user.apellido,
        name: `${user.nombre} ${user.apellido}`.trim(),
      },
    });
  } catch (error) {
    res.status(500).json({ error: 'No se pudo iniciar sesión', detail: error.message });
  }
});

// Crear reserva (checkout)
app.post('/api/reservas', async (req, res) => {
  const {
    vuelo_codigo,
    cliente,
    usuario,
    pasajeros,
    precio_total,
    metodo_pago,
    asiento,
    clase,
  } = req.body;

  // Soportar ambas estructuras: nueva y antigua
  let clienteData = cliente || usuario || {};
  let nombre = clienteData.nombre || clienteData.nombres || 'Cliente';
  let apellido = clienteData.apellido || clienteData.apellidos || 'Anónimo';
  let email = clienteData.email || (`guest+${Date.now()}@local`);
  let cantidadPasajeros = pasajeros ? pasajeros.length : 1;
  let precioTotal = precio_total || 0;

  if (!vuelo_codigo || !nombre || !apellido) {
    return res.status(400).json({ 
      error: 'Faltan datos para crear la reserva',
      detalles: { vuelo_codigo, nombre, apellido }
    });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Buscar vuelo
    const vueloRes = await client.query(
      'SELECT id_vuelo, codigo, asientos_disponibles FROM vuelo WHERE UPPER(codigo) = UPPER($1) OR UPPER(codigo) = UPPER($2) LIMIT 1',
      [vuelo_codigo, vuelo_codigo]
    );
    
    if (vueloRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Vuelo no encontrado' });
    }

    const idVuelo = vueloRes.rows[0].id_vuelo;
    const asientosDisponibles = vueloRes.rows[0].asientos_disponibles;

    if (asientosDisponibles < cantidadPasajeros) {
      await client.query('ROLLBACK');
      return res.status(400).json({ 
        error: `No hay suficientes asientos disponibles. Disponibles: ${asientosDisponibles}` 
      });
    }

    // Buscar o crear usuario por email
    let usuarioRes = await client.query(
      'SELECT id_usuario FROM usuario WHERE LOWER(email) = LOWER($1) LIMIT 1',
      [email]
    );
    
    let idUsuario;
    if (usuarioRes.rowCount === 0) {
      // Crear usuario con contraseña temporal para usuarios anónimos
      const passwordHash = email.startsWith('guest+') 
        ? await bcrypt.hash(Math.random().toString(), 10)
        : await bcrypt.hash('temp123456', 10);

      const insertUsr = await client.query(
        `INSERT INTO usuario (nombre, apellido, email, password, telefono, numero_documento, fecha_nacimiento)
         VALUES ($1, $2, $3, $4, $5, $6, $7) 
         RETURNING id_usuario`,
        [
          nombre,
          apellido,
          email,
          passwordHash,
          clienteData.telefono || null,
          clienteData.numero_documento || null,
          clienteData.fecha_nacimiento || null,
        ]
      );
      idUsuario = insertUsr.rows[0].id_usuario;
    } else {
      idUsuario = usuarioRes.rows[0].id_usuario;
    }

    // Estado por defecto: confirmada
    let estadoRes = await client.query(
      "SELECT id_estado FROM estado_reserva WHERE LOWER(nombre) = 'confirmada' LIMIT 1"
    );
    
    let idEstado;
    if (estadoRes.rowCount) {
      idEstado = estadoRes.rows[0].id_estado;
    } else {
      const estadoInsert = await client.query(
        "INSERT INTO estado_reserva (nombre, descripcion) VALUES ('confirmada', 'Reserva confirmada') RETURNING id_estado"
      );
      idEstado = estadoInsert.rows[0].id_estado;
    }

    // Generar número de confirmación
    const numeroConfirmacion = `AV${Date.now().toString().slice(-10)}`;

    // Crear reserva
    const reservaIns = await client.query(
      `INSERT INTO reserva (id_usuario, id_vuelo, id_estado, cantidad_pasajeros, precio_total, numero_confirmacion)
       VALUES ($1, $2, $3, $4, $5, $6) 
       RETURNING id_reserva`,
      [idUsuario, idVuelo, idEstado, cantidadPasajeros, precioTotal, numeroConfirmacion]
    );

    const idReserva = reservaIns.rows[0].id_reserva;

    // Insertar pasajeros
    if (pasajeros && Array.isArray(pasajeros) && pasajeros.length > 0) {
      for (const pasajero of pasajeros) {
        await client.query(
          `INSERT INTO pasajero (id_reserva, nombre, apellido, numero_documento, tipo_documento, fecha_nacimiento, genero)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            idReserva,
            pasajero.nombre || pasajero.nombres || '',
            pasajero.apellido || pasajero.apellidos || '',
            pasajero.numero_documento || null,
            pasajero.tipo_documento || null,
            pasajero.fecha_nacimiento || null,
            pasajero.genero || null,
          ]
        );
      }
    } else {
      // Si no hay lista de pasajeros, usar el cliente como único pasajero
      await client.query(
        `INSERT INTO pasajero (id_reserva, nombre, apellido, numero_documento, tipo_documento, fecha_nacimiento, genero)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          idReserva,
          nombre,
          apellido,
          clienteData.numero_documento || clienteData.identificacion || null,
          clienteData.tipo_documento || null,
          clienteData.fecha_nacimiento || null,
          clienteData.genero || null,
        ]
      );
    }

    // Registrar pago si se proporciona método
    if (metodo_pago || precioTotal > 0) {
      await client.query(
        `INSERT INTO pago (id_reserva, monto, metodo_pago, estado_pago)
         VALUES ($1, $2, $3, 'completado')`,
        [idReserva, precioTotal, metodo_pago || 'sin_especificar']
      );
    }

    // Actualizar asientos disponibles
    await client.query(
      'UPDATE vuelo SET asientos_disponibles = asientos_disponibles - $1 WHERE id_vuelo = $2',
      [cantidadPasajeros, idVuelo]
    );

    await client.query('COMMIT');

    res.status(201).json({
      ok: true,
      id_reserva: idReserva,
      numero_confirmacion: numeroConfirmacion,
      vuelo: vuelo_codigo,
      cantidad_pasajeros: cantidadPasajeros,
      precio_total: precioTotal,
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Error en reserva:', error);
    res.status(500).json({ 
      error: 'No se pudo crear la reserva', 
      detail: error.message 
    });
  } finally {
    client.release();
  }
});

app.listen(port, () => {
  console.log(`Backend de A Volar escuchando en http://localhost:${port}`);
});
