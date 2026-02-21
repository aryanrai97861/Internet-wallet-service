import { Router } from 'express';
import * as walletController from '../controllers/walletController';

const router = Router();

// Transaction endpoints (mutation)
router.post('/topup', walletController.topUp);
router.post('/bonus', walletController.bonus);
router.post('/spend', walletController.spendCredits);

// Query endpoints
router.get('/:userId/balance', walletController.getBalance);
router.get('/:userId/transactions', walletController.getTransactions);

export default router;
