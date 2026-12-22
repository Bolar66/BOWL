import { Router } from 'express';
import { rateLimit } from '../middleware/rateLimit';
import { cleanFault, faultSchema, saveFault } from '../monitoring/clientFaults';

const router = Router();

// Reports of faults in the browser. No login is needed, because a fault can also happen on the login page, and the report
// is not connected to a user in any case.
router.post('/', rateLimit({ name: 'faults', windowMs: 10 * 60 * 1000, max: 20, message: 'Too many reports' }), (req, res) => {
  const report = faultSchema.safeParse(req.body);
  if (!report.success) return res.status(400).json({ error: 'Invalid report' });
  // The page does not wait for the database, and a failed report must not become another fault
  res.status(204).end();
  saveFault(cleanFault(report.data, req.get('user-agent') ?? '')).catch(err => req.log.error({ err }, 'saving the fault of a browser failed'));
});

export default router;
