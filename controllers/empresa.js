import { query } from '../database.js';

export async function getEmpresa(req, res) {
  try {
    const config = await query.get('SELECT * FROM empresa WHERE id = 1');
    if (!config) {
      return res.status(404).json({ error: 'Configuración de empresa no encontrada.' });
    }
    return res.json(config);
  } catch (error) {
    console.error('Error fetching company config:', error);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
}

export async function updateEmpresa(req, res) {
  try {
    const {
      nombre,
      nit,
      direccion,
      ciudad,
      contacto,
      factor_holgura,
      cupo_base,
      stock_minimo_alerta
    } = req.body;

    // Validation
    if (!nombre || !nit || !direccion || !ciudad || !contacto) {
      return res.status(400).json({ error: 'Todos los campos obligatorios deben ser provistos.' });
    }

    const fh = parseFloat(factor_holgura);
    const cb = parseFloat(cupo_base);
    const sma = parseFloat(stock_minimo_alerta);

    if (isNaN(fh) || fh < 0) {
      return res.status(400).json({ error: 'El factor de holgura debe ser un número positivo.' });
    }
    if (isNaN(cb) || cb < 0) {
      return res.status(400).json({ error: 'El cupo base debe ser un número positivo.' });
    }
    if (isNaN(sma) || sma < 0) {
      return res.status(400).json({ error: 'El stock mínimo de alerta debe ser un número positivo.' });
    }

    await query.run(`
      UPDATE empresa
      SET nombre = ?, nit = ?, direccion = ?, ciudad = ?, contacto = ?,
          factor_holgura = ?, cupo_base = ?, stock_minimo_alerta = ?
      WHERE id = 1
    `, [nombre, nit, direccion, ciudad, contacto, fh, cb, sma]);

    const updated = await query.get('SELECT * FROM empresa WHERE id = 1');
    return res.json({ message: 'Configuración de la empresa actualizada.', empresa: updated });
  } catch (error) {
    console.error('Error updating company config:', error);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
}
