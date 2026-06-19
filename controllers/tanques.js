import { query } from '../database.js';

export async function getTanques(req, res) {
  try {
    const tanques = await query.all(`
      SELECT 
        t.id,
        t.identificador,
        t.tipo_carburante,
        t.capacidad_maxima,
        t.stock_minimo,
        (COALESCE((SELECT SUM(cantidad) FROM ingresos WHERE tanque_id = t.id), 0) - 
         COALESCE((SELECT SUM(cantidad) FROM ventas WHERE tanque_id = t.id), 0)) as stock_actual
      FROM tanques t
    `);
    
    // Format numeric values
    const formatted = tanques.map(tank => ({
      ...tank,
      stock_actual: Number(Number(tank.stock_actual).toFixed(2)),
      alerta_stock: tank.stock_actual <= tank.stock_minimo
    }));

    return res.json(formatted);
  } catch (error) {
    console.error('Error fetching tanks:', error);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
}

export async function getTanqueById(req, res) {
  try {
    const { id } = req.params;
    const tank = await query.get(`
      SELECT 
        t.id,
        t.identificador,
        t.tipo_carburante,
        t.capacidad_maxima,
        t.stock_minimo,
        (COALESCE((SELECT SUM(cantidad) FROM ingresos WHERE tanque_id = t.id), 0) - 
         COALESCE((SELECT SUM(cantidad) FROM ventas WHERE tanque_id = t.id), 0)) as stock_actual
      FROM tanques t
      WHERE t.id = ?
    `, [id]);

    if (!tank) {
      return res.status(404).json({ error: 'Tanque no encontrado' });
    }

    tank.stock_actual = Number(Number(tank.stock_actual).toFixed(2));
    tank.alerta_stock = tank.stock_actual <= tank.stock_minimo;

    return res.json(tank);
  } catch (error) {
    console.error('Error fetching tank details:', error);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
}

export async function createTanque(req, res) {
  try {
    const { identificador, tipo_carburante, capacidad_maxima, stock_minimo } = req.body;

    if (!identificador || !tipo_carburante || capacidad_maxima === undefined || stock_minimo === undefined) {
      return res.status(400).json({ error: 'Todos los campos son obligatorios.' });
    }

    if (tipo_carburante !== 'Gasolina' && tipo_carburante !== 'Diésel') {
      return res.status(400).json({ error: 'Tipo de carburante inválido. Debe ser Gasolina o Diésel.' });
    }

    const capMax = parseFloat(capacidad_maxima);
    const stMin = parseFloat(stock_minimo);

    if (isNaN(capMax) || capMax <= 0) {
      return res.status(400).json({ error: 'La capacidad máxima debe ser mayor a 0.' });
    }
    if (isNaN(stMin) || stMin < 0) {
      return res.status(400).json({ error: 'El stock mínimo debe ser un número positivo.' });
    }
    if (stMin > capMax) {
      return res.status(400).json({ error: 'El stock mínimo no puede superar la capacidad máxima.' });
    }

    const result = await query.run(`
      INSERT INTO tanques (identificador, tipo_carburante, capacidad_maxima, stock_minimo)
      VALUES (?, ?, ?, ?)
    `, [identificador, tipo_carburante, capMax, stMin]);

    const newTank = await query.get('SELECT * FROM tanques WHERE id = ?', [result.lastID]);
    newTank.stock_actual = 0;
    newTank.alerta_stock = true; // Since stock is 0 and stock_minimo >= 0

    return res.status(201).json({ message: 'Tanque creado exitosamente.', tanque: newTank });
  } catch (error) {
    if (error.message.includes('UNIQUE constraint failed')) {
      return res.status(400).json({ error: 'El identificador del tanque ya existe.' });
    }
    console.error('Error creating tank:', error);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
}

export async function updateTanque(req, res) {
  try {
    const { id } = req.params;
    const { identificador, tipo_carburante, capacidad_maxima, stock_minimo } = req.body;

    if (!identificador || !tipo_carburante || capacidad_maxima === undefined || stock_minimo === undefined) {
      return res.status(400).json({ error: 'Todos los campos son obligatorios.' });
    }

    if (tipo_carburante !== 'Gasolina' && tipo_carburante !== 'Diésel') {
      return res.status(400).json({ error: 'Tipo de carburante inválido. Debe ser Gasolina o Diésel.' });
    }

    const capMax = parseFloat(capacidad_maxima);
    const stMin = parseFloat(stock_minimo);

    if (isNaN(capMax) || capMax <= 0) {
      return res.status(400).json({ error: 'La capacidad máxima debe ser mayor a 0.' });
    }
    if (isNaN(stMin) || stMin < 0) {
      return res.status(400).json({ error: 'El stock mínimo debe ser un número positivo.' });
    }
    if (stMin > capMax) {
      return res.status(400).json({ error: 'El stock mínimo no puede superar la capacidad máxima.' });
    }

    // Verify current stock level to avoid updating capacity below current fuel volume
    const currentStockQuery = await query.get(`
      SELECT 
        (COALESCE((SELECT SUM(cantidad) FROM ingresos WHERE tanque_id = ?), 0) - 
         COALESCE((SELECT SUM(cantidad) FROM ventas WHERE tanque_id = ?), 0)) as stock_actual
    `, [id, id]);

    const stockActual = currentStockQuery ? currentStockQuery.stock_actual : 0;
    if (capMax < stockActual) {
      return res.status(400).json({ 
        error: `La capacidad máxima no puede ser inferior al stock actual de combustible (${Number(stockActual.toFixed(2))} L).` 
      });
    }

    await query.run(`
      UPDATE tanques
      SET identificador = ?, tipo_carburante = ?, capacidad_maxima = ?, stock_minimo = ?
      WHERE id = ?
    `, [identificador, tipo_carburante, capMax, stMin, id]);

    const updatedTank = await query.get(`
      SELECT 
        t.id,
        t.identificador,
        t.tipo_carburante,
        t.capacidad_maxima,
        t.stock_minimo,
        (COALESCE((SELECT SUM(cantidad) FROM ingresos WHERE tanque_id = t.id), 0) - 
         COALESCE((SELECT SUM(cantidad) FROM ventas WHERE tanque_id = t.id), 0)) as stock_actual
      FROM tanques t
      WHERE t.id = ?
    `, [id]);

    if (!updatedTank) {
      return res.status(404).json({ error: 'Tanque no encontrado' });
    }

    updatedTank.stock_actual = Number(Number(updatedTank.stock_actual).toFixed(2));
    updatedTank.alerta_stock = updatedTank.stock_actual <= updatedTank.stock_minimo;

    return res.json({ message: 'Tanque actualizado exitosamente.', tanque: updatedTank });
  } catch (error) {
    if (error.message.includes('UNIQUE constraint failed')) {
      return res.status(400).json({ error: 'El identificador del tanque ya existe.' });
    }
    console.error('Error updating tank:', error);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
}

export async function deleteTanque(req, res) {
  try {
    const { id } = req.params;

    // Delete check is handled by SQLite's ON DELETE RESTRICT on ventas table.
    // However, we can provide a friendly message.
    const salesCount = await query.get('SELECT COUNT(*) as count FROM ventas WHERE tanque_id = ?', [id]);
    if (salesCount.count > 0) {
      return res.status(400).json({ 
        error: 'No se puede eliminar el tanque porque tiene transacciones de ventas registradas.' 
      });
    }

    await query.run('DELETE FROM tanques WHERE id = ?', [id]);
    return res.json({ message: 'Tanque eliminado exitosamente.' });
  } catch (error) {
    console.error('Error deleting tank:', error);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
}
