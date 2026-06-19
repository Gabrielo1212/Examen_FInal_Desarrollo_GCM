import express from 'express';
import { getEmpresa, updateEmpresa } from '../controllers/empresa.js';
import { 
  getTanques, 
  getTanqueById, 
  createTanque, 
  updateTanque, 
  deleteTanque 
} from '../controllers/tanques.js';
import { 
  getClientes, 
  getClienteById, 
  buscarCliente, 
  createCliente, 
  updateCliente, 
  deleteCliente 
} from '../controllers/clientes.js';
import { 
  getIngresos, 
  createIngreso, 
  getVentas, 
  createVenta 
} from '../controllers/transacciones.js';

const router = express.Router();

// Company Config
router.get('/empresa', getEmpresa);
router.put('/empresa', updateEmpresa);

// Tanks CRUD
router.get('/tanques', getTanques);
router.get('/tanques/:id', getTanqueById);
router.post('/tanques', createTanque);
router.put('/tanques/:id', updateTanque);
router.delete('/tanques/:id', deleteTanque);

// Clients CRUD and Search
router.get('/clientes', getClientes);
router.get('/clientes/buscar', buscarCliente);
router.get('/clientes/:id', getClienteById);
router.post('/clientes', createCliente);
router.put('/clientes/:id', updateCliente);
router.delete('/clientes/:id', deleteCliente);

// Transactions (Refills / Sales)
router.get('/ingresos', getIngresos);
router.post('/ingresos', createIngreso);
router.get('/ventas', getVentas);
router.post('/ventas', createVenta);

export default router;
