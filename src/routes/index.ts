import { Router } from 'express';
import walletRoutes from './walletRoutes';

const router = Router();

router.use('/wallets', walletRoutes);

export default router;
