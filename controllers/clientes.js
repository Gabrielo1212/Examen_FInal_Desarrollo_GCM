import { query } from '../database.js';
import { calculateClientQuota } from '../services/quotaService.js';

export async function getClientes(req, res) {
  try {
    const clients = await query.all('SELECT * FROM clientes ORDER BY nombre_completo ASC');
    return res.json(clients);
  } catch (error) {
    console.error('Error fetching clients:', error);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
}

export async function getClienteById(req, res) {
  try {
    const { id } = req.params;
    const client = await query.get('SELECT * FROM clientes WHERE id = ?', [id]);
    if (!client) {
      return res.status(404).json({ error: 'Cliente no encontrado' });
    }

    // Calculate their current quota limits
    const quota = await calculateClientQuota(client.id);
    return res.json({
      ...client,
      quota
    });
  } catch (error) {
    console.error('Error fetching client by ID:', error);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
}

export async function buscarCliente(req, res) {
  try {
    const { placa, cedula_nit } = req.query;

    if (!placa && !cedula_nit) {
      return res.status(400).json({ error: 'Debe proveer placa o cedula_nit para la búsqueda.' });
    }

    let client = null;
    if (placa) {
      client = await query.get('SELECT * FROM clientes WHERE UPPER(placa) = ?', [placa.trim().toUpperCase()]);
    } else if (cedula_nit) {
      client = await query.get('SELECT * FROM clientes WHERE cedula_nit = ?', [cedula_nit.trim()]);
    }

    if (!client) {
      return res.status(404).json({ 
        error: 'Cliente no registrado',
        autoRegister: true, 
        message: 'El cliente no está registrado. Se guardará automáticamente al confirmar la venta.'
      });
    }

    // Calculate quota
    const quota = await calculateClientQuota(client.id);
    return res.json({
      ...client,
      quota
    });
  } catch (error) {
    console.error('Error searching client:', error);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
}

export async function createCliente(req, res) {
  try {
    const { cedula_nit, nombre_completo, placa, tipo_cliente, estado } = req.body;

    if (!cedula_nit || !nombre_completo || !placa || !tipo_cliente) {
      return res.status(400).json({ error: 'Todos los campos requeridos deben ser provistos.' });
    }

    if (!['Particular', 'Transporte Público', 'Empresa'].includes(tipo_cliente)) {
      return res.status(400).json({ error: 'Tipo de cliente inválido.' });
    }

    const state = estado || 'Activo';
    if (!['Activo', 'Suspendido'].includes(state)) {
      return res.status(400).json({ error: 'Estado de cliente inválido.' });
    }

    const result = await query.run(`
      INSERT INTO clientes (cedula_nit, nombre_completo, placa, tipo_cliente, estado)
      VALUES (?, ?, ?, ?, ?)
    `, [cedula_nit.trim(), nombre_completo.trim(), placa.trim().toUpperCase(), tipo_cliente, state]);

    const newClient = await query.get('SELECT * FROM clientes WHERE id = ?', [result.lastID]);
    const quota = await calculateClientQuota(newClient.id);

    return res.status(201).json({
      message: 'Cliente creado exitosamente.',
      cliente: { ...newClient, quota }
    });
  } catch (error) {
    if (error.message.includes('UNIQUE constraint failed')) {
      if (error.message.includes('placa')) {
        return res.status(400).json({ error: 'La placa ya está registrada a otro vehículo.' });
      }
      if (error.message.includes('cedula_nit')) {
        return res.status(400).json({ error: 'El NIT/Cédula ya está registrado a otro cliente.' });
      }
    }
    console.error('Error creating client:', error);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
}

export async function updateCliente(req, res) {
  try {
    const { id } = req.params;
    const { cedula_nit, nombre_completo, placa, tipo_cliente, estado } = req.body;

    if (!cedula_nit || !nombre_completo || !placa || !tipo_cliente || !estado) {
      return res.status(400).json({ error: 'Todos los campos son obligatorios.' });
    }

    if (!['Particular', 'Transporte Público', 'Empresa'].includes(tipo_cliente)) {
      return res.status(400).json({ error: 'Tipo de cliente inválido.' });
    }

    if (!['Activo', 'Suspendido'].includes(estado)) {
      return res.status(400).json({ error: 'Estado de cliente inválido.' });
    }

    await query.run(`
      UPDATE clientes
      SET cedula_nit = ?, nombre_completo = ?, placa = ?, tipo_cliente = ?, estado = ?
      WHERE id = ?
    `, [cedula_nit.trim(), nombre_completo.trim(), placa.trim().toUpperCase(), tipo_cliente, estado, id]);

    const updatedClient = await query.get('SELECT * FROM clientes WHERE id = ?', [id]);
    if (!updatedClient) {
      return res.status(404).json({ error: 'Cliente no encontrado' });
    }
    const quota = await calculateClientQuota(updatedClient.id);

    return res.json({
      message: 'Cliente actualizado exitosamente.',
      cliente: { ...updatedClient, quota }
    });
  } catch (error) {
    if (error.message.includes('UNIQUE constraint failed')) {
      if (error.message.includes('placa')) {
        return res.status(400).json({ error: 'La placa ya está registrada a otro vehículo.' });
      }
      if (error.message.includes('cedula_nit')) {
        return res.status(400).json({ error: 'El NIT/Cédula ya está registrado a otro cliente.' });
      }
    }
    console.error('Error updating client:', error);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
}

export async function deleteCliente(req, res) {
  try {
    const { id } = req.params;
    await query.run('DELETE FROM clientes WHERE id = ?', [id]);
    return res.json({ message: 'Cliente eliminado exitosamente.' });
  } catch (error) {
    console.error('Error deleting client:', error);
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
}
