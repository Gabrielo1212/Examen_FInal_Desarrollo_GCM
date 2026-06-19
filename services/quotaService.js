import { query } from '../database.js';

/**
 * Calculates the weekly average (Ps) and the maximum purchase limit for a client.
 * @param {number} clienteId - The ID of the client.
 * @returns {Promise<{ promedioSemanal: number, limitePermitido: number, esClienteNuevo: boolean }>}
 */
export async function calculateClientQuota(clienteId) {
  // 1. Get client registration details & total transaction history count
  const clientInfo = await query.get(`
    SELECT 
      fecha_registro,
      (julianday('now', 'localtime') - julianday(fecha_registro)) as dias_registro,
      (SELECT COUNT(*) FROM ventas WHERE cliente_id = ?) as total_ventas
    FROM clientes 
    WHERE id = ?
  `, [clienteId, clienteId]);

  if (!clientInfo) {
    throw new Error('Cliente no encontrado');
  }

  // 2. Get company control parameters (factor_holgura, cupo_base)
  const config = await query.get('SELECT factor_holgura, cupo_base FROM empresa WHERE id = 1');
  const factorHolgura = config ? config.factor_holgura : 0.10;
  const cupoBase = config ? config.cupo_base : 50.0;

  // 3. Determine if the client is new: registered less than 7 days ago or has 0 lifetime purchases
  const esClienteNuevo = (clientInfo.dias_registro < 7) || (clientInfo.total_ventas === 0);

  let promedioSemanal = 0;

  if (esClienteNuevo) {
    // Applying baseline quota for new clients
    promedioSemanal = cupoBase;
  } else {
    // 4. Query total liters purchased in the last 28 days
    const purchases = await query.get(`
      SELECT COALESCE(SUM(cantidad), 0) as total_litros 
      FROM ventas 
      WHERE cliente_id = ? 
        AND fecha_hora >= datetime('now', '-28 days', 'localtime')
    `, [clienteId]);

    // Divide the last 28 days total by 4 weeks to obtain Ps
    promedioSemanal = purchases.total_litros / 4;
  }

  // 5. Apply the holgura (slack) factor: limit = Ps * (1 + factor_holgura)
  const limitePermitido = promedioSemanal * (1 + factorHolgura);

  return {
    promedioSemanal: Number(promedioSemanal.toFixed(2)),
    limitePermitido: Number(limitePermitido.toFixed(2)),
    esClienteNuevo
  };
}
