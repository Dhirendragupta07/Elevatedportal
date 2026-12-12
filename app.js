import express from 'express';
import helmet from 'helmet';
import compression from 'compression';
import { fileURLToPath } from 'node:url';
import { sessionLayer, identify, requireRole, csrf, errors } from './middleware/security.js';
import publicRoutes from './routes/publicRoutes.js';
import authRoutes from './routes/authRoutes.js';
import userRoutes from './routes/userRoutes.js';
import applicationRoutes from './routes/applicationRoutes.js';
import employerRoutes from './routes/employerRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import { dashboard } from './controllers/dashboardController.js';
import pages from './routes/pages.js';

const folder = (name) => fileURLToPath(new URL(name, import.meta.url));
export function createApp() {
  const app = express(),
    embed = process.env.ALLOW_EMBED === 'true';
  app.disable('x-powered-by');
  if (Number(process.env.TRUST_PROXY) > 0) app.set('trust proxy', Number(process.env.TRUST_PROXY));
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          imgSrc: ["'self'", 'data:'],
          styleSrc: ["'self'", "'unsafe-inline'"],
          frameAncestors: embed ? null : ["'none'"],
          upgradeInsecureRequests: null,
        },
      },
      referrerPolicy: { policy: 'no-referrer' },
      frameguard: embed ? false : { action: 'deny' },
      strictTransportSecurity: process.env.NODE_ENV === 'production' ? undefined : false,
    })
  );
  app.use(compression());
  app.use(
    '/vendor/fa',
    express.static(folder('./node_modules/@fortawesome/fontawesome-free'), { maxAge: '7d' })
  );
  app.use(
    express.static(folder('./public'), {
      index: false,
      maxAge: process.env.NODE_ENV === 'production' ? '30m' : 0,
    })
  );
  app.use(sessionLayer(), identify);
  app.use('/api', csrf, express.json({ limit: '192kb' }), publicRoutes, userRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/applications', applicationRoutes);
  app.use('/api/manage', employerRoutes);
  app.use('/api/admin', adminRoutes);
  app.get('/api/dashboard', requireRole(), dashboard);
  app.use('/api', (req, res) => res.status(404).json({ error: 'Endpoint not found.' }));
  app.use(pages);
  app.use(errors);
  return app;
}
