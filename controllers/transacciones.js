import { query } from '../database.js';
import { calculateClientQuota } from '../services/quotaService.js';

export async function getIngresos(req, res) {
  try {
    const list = await query.all(`
      SELECT 
        i.id,
        i.tanque_id,
        t.identificador as tanque_identificador,
        t.tipo_carburante,
        i.cantidad,
        i.nro_factura,
        i.fecha_hora
      FROM ingresos i
      JOIN tanques t ON i.tanque_id = t.id
      ORDER BY i.fecha_hora DESC
      LIMIT 100
    `);
    return res.json(list);
  } catch (error) {
    console.error('Error fetching refills:', error);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
}

export async function createIngreso(req, res) {
  try {
    const { tanque_id, cantidad, nro_factura } = req.body;

    if (!tanque_id || cantidad === undefined || !nro_factura) {
      return res.status(400).json({ error: 'Todos los campos son obligatorios.' });
    }

    const qty = parseFloat(cantidad);
    if (isNaN(qty) || qty <= 0) {
      return res.status(400).json({ error: 'La cantidad debe ser un número positivo mayor a 0.' });
    }

    // Verify tank exists and calculate capacity space
    const tank = await query.get(`
      SELECT 
        t.id,
        t.identificador,
        t.capacidad_maxima,
        (COALESCE((SELECT SUM(cantidad) FROM ingresos WHERE tanque_id = t.id), 0) - 
         COALESCE((SELECT SUM(cantidad) FROM ventas WHERE tanque_id = t.id), 0)) as stock_actual
      FROM tanques t
      WHERE t.id = ?
    `, [tanque_id]);

    if (!tank) {
      return res.status(404).json({ error: 'Tanque de destino no encontrado.' });
    }

    const newStock = tank.stock_actual + qty;
    if (newStock > tank.capacidad_maxima) {
      return res.status(400).json({ 
        error: `Error de reabastecimiento: La cantidad ingresada (${qty} L) sumada al stock actual (${Number(tank.stock_actual.toFixed(2))} L) supera la capacidad máxima del tanque (${tank.capacidad_maxima} L) por ${Number((newStock - tank.capacidad_maxima).toFixed(2))} L.` 
      });
    }

    const result = await query.run(`
      INSERT INTO ingresos (tanque_id, cantidad, nro_factura)
      VALUES (?, ?, ?)
    `, [tanque_id, qty, nro_factura.trim()]);

    return res.status(201).json({
      message: 'Ingreso de carburante registrado con éxito.',
      ingreso: {
        id: result.lastID,
        tanque_id,
        tanque_identificador: tank.identificador,
        cantidad: qty,
        nro_factura,
        fecha_hora: new Date().toISOString()
      },
      stock_actual: Number(newStock.toFixed(2))
    });
  } catch (error) {
    console.error('Error creating refill:', error);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
}

export async function getVentas(req, res) {
  try {
    const list = await query.all(`
      SELECT 
        v.id,
        v.cliente_id,
        c.nombre_completo as cliente_nombre,
        c.placa as cliente_placa,
        v.tanque_id,
        t.identificador as tanque_identificador,
        t.tipo_carburante,
        v.cantidad,
        v.fecha_hora
      FROM ventas v
      JOIN clientes c ON v.cliente_id = c.id
      JOIN tanques t ON v.tanque_id = t.id
      ORDER BY v.fecha_hora DESC
      LIMIT 100
    `);
    return res.json(list);
  } catch (error) {
    console.error('Error fetching sales:', error);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
}

export async function createVenta(req, res) {
  try {
    const {
      placa,
      cedula_nit,
      nombre_completo,
      tipo_cliente,
      tanque_id,
      cantidad,
      forzar_limite
    } = req.body;

    // Basic Validation
    if (!placa || !cedula_nit || !nombre_completo || !tipo_cliente || !tanque_id || cantidad === undefined) {
      return res.status(400).json({ error: 'Todos los campos son obligatorios.' });
    }

    const qtyRequested = parseFloat(cantidad);
    if (isNaN(qtyRequested) || qtyRequested <= 0) {
      return res.status(400).json({ error: 'La cantidad de venta debe ser mayor a 0 litros.' });
    }

    // 1. Verify Tank details and current stock
    const tank = await query.get(`
      SELECT 
        t.id,
        t.identificador,
        t.tipo_carburante,
        (COALESCE((SELECT SUM(cantidad) FROM ingresos WHERE tanque_id = t.id), 0) - 
         COALESCE((SELECT SUM(cantidad) FROM ventas WHERE tanque_id = t.id), 0)) as stock_actual
      FROM tanques t
      WHERE t.id = ?
    `, [tanque_id]);

    if (!tank) {
      return res.status(404).json({ error: 'Tanque no encontrado.' });
    }

    // 2. Fetch or create client automatically
    let client = await query.get(
      'SELECT * FROM clientes WHERE UPPER(placa) = ? OR cedula_nit = ?', 
      [placa.trim().toUpperCase(), cedula_nit.trim()]
    );

    let clientWasCreated = false;

    if (!client) {
      // Create client on the fly (auto-register)
      console.log(`Client not found for plate: ${placa} or CI/NIT: ${cedula_nit}. Registering automatically...`);
      try {
        const result = await query.run(`
          INSERT INTO clientes (cedula_nit, nombre_completo, placa, tipo_cliente, estado)
          VALUES (?, ?, ?, ?, 'Activo')
        `, [cedula_nit.trim(), nombre_completo.trim(), placa.trim().toUpperCase(), tipo_cliente]);
        
        client = await query.get('SELECT * FROM clientes WHERE id = ?', [result.lastID]);
        clientWasCreated = true;
      } catch (insertError) {
        // In case of conflict during race condition or unique checks
        if (insertError.message.includes('UNIQUE constraint failed')) {
          return res.status(400).json({ 
            error: 'Conflicto de duplicidad: La placa o el NIT ya están asociados a otro registro.' 
          });
        }
        throw insertError;
      }
    } else {
      // If client exists, check if their status is suspended
      if (client.estado === 'Suspendido') {
        return res.status(403).json({ 
          error: `Transacción Bloqueada: El cliente con placa ${client.placa} (${client.nombre_completo}) está SUSPENDIDO y no tiene permitido comprar carburante.` 
        });
      }
    }

    // 3. Evaluate Weekly Quota Limits
    const quota = await calculateClientQuota(client.id);
    let qtyToProcess = qtyRequested;
    let isAdjusted = false;

    if (qtyRequested > quota.limitePermitido) {
      if (forzar_limite === true || forzar_limite === 'true') {
        qtyToProcess = quota.limitePermitido;
        isAdjusted = true;
        
        if (qtyToProcess <= 0) {
          return res.status(400).json({
            error: `Transacción Bloqueada: El cupo límite permitido para el cliente es de 0.00 Litros. No se puede realizar la venta.`,
            quota
          });
        }
      } else {
        return res.status(400).json({
          error: `Límite de Compra Excedido: La cantidad solicitada (${qtyRequested} L) supera el límite permitido (${quota.limitePermitido} L).`,
          quota,
          exceeded: true
        });
      }
    }

    // 4. Verify Tank Fuel Stock is sufficient
    if (tank.stock_actual < qtyToProcess) {
      return res.status(400).json({
        error: `Inventario Insuficiente: El tanque seleccionado (${tank.identificador} - ${tank.tipo_carburante}) solo cuenta con ${Number(tank.stock_actual.toFixed(2))} Litros disponibles. Venta solicitada: ${qtyToProcess} Litros.`
      });
    }

    // 5. Insert Sale transaction
    const saleResult = await query.run(`
      INSERT INTO ventas (cliente_id, tanque_id, cantidad)
      VALUES (?, ?, ?)
    `, [client.id, tank.id, qtyToProcess]);

    const finalStock = tank.stock_actual - qtyToProcess;

    return res.status(201).json({
      message: isAdjusted 
        ? `Venta procesada con ajuste automático al límite de cupo permitido (${qtyToProcess} Litros).`
        : 'Venta registrada con éxito.',
      venta: {
        id: saleResult.lastID,
        cliente_id: client.id,
        cliente_nombre: client.nombre_completo,
        cliente_placa: client.placa,
        tanque_id: tank.id,
        tanque_identificador: tank.identificador,
        tipo_carburante: tank.tipo_carburante,
        cantidad: qtyToProcess,
        fecha_hora: new Date().toISOString()
      },
      clientWasCreated,
      isAdjusted,
      stock_restante: Number(finalStock.toFixed(2)),
      limite_restante: Number((quota.limitePermitido - qtyToProcess).toFixed(2))
    });

  } catch (error) {
    console.error('Error creating sale:', error);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
}
