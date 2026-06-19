import sqlite3 from 'sqlite3';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const dbPath = process.env.DB_PATH || path.join(__dirname, 'gcm_petrol.db');
console.log(`Connecting to database at: ${dbPath}`);

const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error('Could not connect to SQLite database:', err);
    process.exit(1);
  }
  console.log('Connected to SQLite database successfully.');
});

// Wrap DB calls in Promises for async/await usage
export const query = {
  run(sql, params = []) {
    return new Promise((resolve, reject) => {
      db.run(sql, params, function (err) {
        if (err) reject(err);
        else resolve({ lastID: this.lastID, changes: this.changes });
      });
    });
  },
  get(sql, params = []) {
    return new Promise((resolve, reject) => {
      db.get(sql, params, (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });
  },
  all(sql, params = []) {
    return new Promise((resolve, reject) => {
      db.all(sql, params, (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      });
    });
  },
  exec(sql) {
    return new Promise((resolve, reject) => {
      db.exec(sql, (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  }
};

// Enable Foreign Keys in SQLite
db.serialize(() => {
  db.run('PRAGMA foreign_keys = ON;', (err) => {
    if (err) console.error('Failed to enable foreign keys:', err);
  });
});

export async function initDatabase() {
  console.log('Initializing database tables...');

  // 1. Table: empresa
  await query.run(`
    CREATE TABLE IF NOT EXISTS empresa (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      nombre TEXT NOT NULL,
      nit TEXT NOT NULL,
      direccion TEXT NOT NULL,
      ciudad TEXT NOT NULL,
      contacto TEXT NOT NULL,
      factor_holgura REAL NOT NULL DEFAULT 0.10,
      cupo_base REAL NOT NULL DEFAULT 50.0,
      stock_minimo_alerta REAL NOT NULL DEFAULT 1000.0
    )
  `);

  // 2. Table: tanques
  await query.run(`
    CREATE TABLE IF NOT EXISTS tanques (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      identificador TEXT UNIQUE NOT NULL,
      tipo_carburante TEXT CHECK(tipo_carburante IN ('Gasolina', 'Diésel')) NOT NULL,
      capacidad_maxima REAL NOT NULL CHECK(capacidad_maxima > 0),
      stock_minimo REAL NOT NULL CHECK(stock_minimo >= 0)
    )
  `);

  // 3. Table: clientes
  await query.run(`
    CREATE TABLE IF NOT EXISTS clientes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cedula_nit TEXT UNIQUE NOT NULL,
      nombre_completo TEXT NOT NULL,
      placa TEXT UNIQUE NOT NULL,
      tipo_cliente TEXT CHECK(tipo_cliente IN ('Particular', 'Transporte Público', 'Empresa')) NOT NULL,
      estado TEXT CHECK(estado IN ('Activo', 'Suspendido')) NOT NULL DEFAULT 'Activo',
      fecha_registro TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    )
  `);

  // 4. Table: ingresos
  await query.run(`
    CREATE TABLE IF NOT EXISTS ingresos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tanque_id INTEGER NOT NULL REFERENCES tanques(id) ON DELETE CASCADE,
      cantidad REAL NOT NULL CHECK(cantidad > 0),
      nro_factura TEXT NOT NULL,
      fecha_hora TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    )
  `);

  // 5. Table: ventas
  await query.run(`
    CREATE TABLE IF NOT EXISTS ventas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cliente_id INTEGER NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
      tanque_id INTEGER NOT NULL REFERENCES tanques(id) ON DELETE RESTRICT,
      cantidad REAL NOT NULL CHECK(cantidad > 0),
      fecha_hora TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    )
  `);

  console.log('Database tables created or verified.');

  // Seed default company configurations
  const companyCount = await query.get('SELECT COUNT(*) as count FROM empresa');
  if (companyCount.count === 0) {
    console.log('Seeding default company information...');
    await query.run(`
      INSERT INTO empresa (id, nombre, nit, direccion, ciudad, contacto, factor_holgura, cupo_base, stock_minimo_alerta)
      VALUES (1, 'GCM Petrol', '123456789-0', 'Av. Circunvalación #456', 'Cochabamba', '+591 4 4567890', 0.10, 50.0, 1000.0)
    `);
  }

  // Seed default tanks
  const tankCount = await query.get('SELECT COUNT(*) as count FROM tanques');
  if (tankCount.count === 0) {
    console.log('Seeding default fuel tanks...');
    await query.run(`
      INSERT INTO tanques (identificador, tipo_carburante, capacidad_maxima, stock_minimo)
      VALUES 
        ('Tanque T-01', 'Gasolina', 15000.0, 1500.0),
        ('Tanque T-02', 'Diésel', 20000.0, 2000.0)
    `);

    // Let's add an initial fuel receipt (ingreso) so tanks are not empty
    const t1 = await query.get("SELECT id FROM tanques WHERE identificador = 'Tanque T-01'");
    const t2 = await query.get("SELECT id FROM tanques WHERE identificador = 'Tanque T-02'");
    
    if (t1 && t2) {
      await query.run(`
        INSERT INTO ingresos (tanque_id, cantidad, nro_factura)
        VALUES 
          (?, 10000.0, 'FAC-0001'),
          (?, 12000.0, 'FAC-0002')
      `, [t1.id, t2.id]);
      console.log('Seeded initial fuel stock in tanks T-01 and T-02.');
    }
  }

  // Seed test clients
  const clientCount = await query.get('SELECT COUNT(*) as count FROM clientes');
  if (clientCount.count === 0) {
    console.log('Seeding default test clients...');
    await query.run(`
      INSERT INTO clientes (cedula_nit, nombre_completo, placa, tipo_cliente, estado)
      VALUES 
        ('8877665', 'Juan Perez', '1234XYZ', 'Particular', 'Activo'),
        ('9988776', 'Cooperativa San Juan', '5678ABC', 'Transporte Público', 'Activo'),
        ('1122334', 'Servicios Industriales SRL', '9012DEF', 'Empresa', 'Suspendido')
    `);
  }
}

export default db;
