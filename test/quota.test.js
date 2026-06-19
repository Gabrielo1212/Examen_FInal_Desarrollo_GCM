import { test, before } from 'node:test';
import assert from 'node:assert';

// Configure test to use an in-memory SQLite database before importing modules
process.env.DB_PATH = ':memory:';

// Import database and services
import { initDatabase, query } from '../database.js';
import { calculateClientQuota } from '../services/quotaService.js';

before(async () => {
  // Initialize the database tables and default parameters
  await initDatabase();
  
  // Clean up any test records from previous runs if using a persistent DB
  await query.run(`
    DELETE FROM ventas 
    WHERE cliente_id IN (
      SELECT id FROM clientes 
      WHERE placa IN ('ABC-123', 'XYZ-789')
    )
  `);
  await query.run(`
    DELETE FROM clientes 
    WHERE placa IN ('ABC-123', 'XYZ-789') 
       OR cedula_nit IN ('777888', '666555')
  `);
});

test('GCM Petrol - Sistema de Cupos e Inventario', async (t) => {
  
  await t.test('1. Inicialización de Base de Datos y Datos Semilla', async () => {
    // Check if the default company GCM Petrol was seeded
    const company = await query.get('SELECT * FROM empresa WHERE id = 1');
    assert.strictEqual(company.nombre, 'GCM Petrol');
    assert.strictEqual(company.factor_holgura, 0.10); // 10% slack
    assert.strictEqual(company.cupo_base, 50.0);      // 50 L base quota
    
    // Check if default tanks were seeded
    const tanks = await query.all('SELECT * FROM tanques');
    assert.strictEqual(tanks.length, 2);
    assert.strictEqual(tanks[0].identificador, 'Tanque T-01');
    assert.strictEqual(tanks[1].identificador, 'Tanque T-02');
  });

  await t.test('2. Algoritmo de Cupo: Cliente Nuevo (Menos de 7 días de registro)', async () => {
    // Insert a new client registered today with unique plate and CI/NIT
    await query.run(`
      INSERT INTO clientes (cedula_nit, nombre_completo, placa, tipo_cliente, estado, fecha_registro)
      VALUES ('777888', 'Cliente Nuevo Test', 'ABC-123', 'Particular', 'Activo', datetime('now', 'localtime'))
    `);
    
    const client = await query.get("SELECT id FROM clientes WHERE placa = 'ABC-123'");
    assert.ok(client);

    // Calculate quota
    const quota = await calculateClientQuota(client.id);
    
    // For a new client, weekly average (Ps) must be equal to company.cupo_base = 50.0 L
    assert.strictEqual(quota.promedioSemanal, 50.0);
    // Limit = Ps * (1 + factor_holgura) = 50 * 1.10 = 55.0 L
    assert.strictEqual(quota.limitePermitido, 55.0);
    assert.strictEqual(quota.esClienteNuevo, true);
  });

  await t.test('3. Algoritmo de Cupo: Cliente Antiguo con historial (Ps = Litros / 4)', async () => {
    // Insert an established client registered 10 days ago with unique plate and CI/NIT
    await query.run(`
      INSERT INTO clientes (cedula_nit, nombre_completo, placa, tipo_cliente, estado, fecha_registro)
      VALUES ('666555', 'Cliente Antiguo Test', 'XYZ-789', 'Particular', 'Activo', datetime('now', '-10 days', 'localtime'))
    `);
    
    const client = await query.get("SELECT id FROM clientes WHERE placa = 'XYZ-789'");
    const tank = await query.get("SELECT id FROM tanques WHERE identificador = 'Tanque T-01'");
    assert.ok(client);
    assert.ok(tank);

    // Mock sales over the last 28 days for this client (totaling 120 Liters)
    // 120 Liters / 4 weeks = 30 Liters weekly average (Ps)
    await query.run(`
      INSERT INTO ventas (cliente_id, tanque_id, cantidad, fecha_hora)
      VALUES 
        (?, ?, 40.0, datetime('now', '-5 days', 'localtime')),
        (?, ?, 50.0, datetime('now', '-12 days', 'localtime')),
        (?, ?, 30.0, datetime('now', '-20 days', 'localtime'))
    `, [client.id, tank.id, client.id, tank.id, client.id, tank.id]);

    // Calculate quota
    const quota = await calculateClientQuota(client.id);
    
    // Ps = 120 / 4 = 30.0 L
    assert.strictEqual(quota.promedioSemanal, 30.0);
    // Limit = 30 * 1.10 = 33.0 L
    assert.strictEqual(quota.limitePermitido, 33.0);
    assert.strictEqual(quota.esClienteNuevo, false);
  });

  await t.test('4. Cálculo de Stock de Tanques en Tiempo Real', async () => {
    const tank = await query.get("SELECT * FROM tanques WHERE identificador = 'Tanque T-01'");
    
    // In our seed + tests:
    // T-01 has 10,000 L of initial refill (ingreso)
    // We subtracted three sales: 40 L + 50 L + 30 L = 120 L
    // So real-time stock should be 10,000 - 120 = 9,880 L
    
    const stockQuery = await query.get(`
      SELECT 
        (COALESCE((SELECT SUM(cantidad) FROM ingresos WHERE tanque_id = t.id), 0) - 
         COALESCE((SELECT SUM(cantidad) FROM ventas WHERE tanque_id = t.id), 0)) as stock_actual
      FROM tanques t
      WHERE t.id = ?
    `, [tank.id]);
    
    assert.strictEqual(stockQuery.stock_actual, 9880.0);
  });
});
