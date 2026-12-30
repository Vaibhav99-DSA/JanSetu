import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import { createCitizenSession, createOfficerSession, verifyCitizenSession, verifyOfficerSession } from './auth';

test('Extension 04 Phase 3: HTTP authorization checks (401/403/200)', async () => {
  const app = express();
  app.use(express.json());

  const ownerId = 'CIT-OWNER-1';
  const otherId = 'CIT-OTHER-2';
  const ticketRef = 'GRV-2026-9001';

  app.post('/api/tickets/:ref/evidence', (req, res) => {
    const officer = verifyOfficerSession(req.headers.authorization);
    const citizen = verifyCitizenSession(req.headers.cookie, req.headers.authorization);
    if (!officer && (!citizen || citizen.citizenId !== ownerId)) {
      res.status(403).json({ error: 'Unauthorized' });
      return;
    }
    res.status(201).json({ ok: true, ref: req.params.ref });
  });

  app.get('/api/tickets/:ref/evidence', (req, res) => {
    const officer = verifyOfficerSession(req.headers.authorization);
    const citizen = verifyCitizenSession(req.headers.cookie, req.headers.authorization);
    if (!officer && (!citizen || citizen.citizenId !== ownerId)) {
      res.status(403).json({ error: 'Unauthorized' });
      return;
    }
    res.json({ items: [] });
  });

  app.post('/api/evidence/:id/review', (req, res) => {
    const officer = verifyOfficerSession(req.headers.authorization);
    if (!officer) {
      res.status(401).json({ error: 'Officer sign-in required.' });
      return;
    }
    res.json({ ok: true, id: req.params.id });
  });

  const server = app.listen(0);
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const base = `http://127.0.0.1:${port}`;

  try {
    const otherSession = createCitizenSession(otherId, 'other@example.com');
    const officerSession = createOfficerSession('officer@jansetu.local');

    // Cross-citizen upload -> 403
    const upRes = await fetch(`${base}/api/tickets/${ticketRef}/evidence`, {
      method: 'POST',
      headers: { Cookie: `jansetu_citizen_session=${otherSession.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ phase: 'before' }),
    });
    assert.equal(upRes.status, 403);

    // Cross-citizen retrieval -> 403
    const getRes = await fetch(`${base}/api/tickets/${ticketRef}/evidence`, {
      headers: { Cookie: `jansetu_citizen_session=${otherSession.token}` },
    });
    assert.equal(getRes.status, 403);

    // Unauthenticated review -> 401
    const unauthRev = await fetch(`${base}/api/evidence/EVD-1/review`, { method: 'POST' });
    assert.equal(unauthRev.status, 401);

    // Authorized officer review -> 200
    const offRev = await fetch(`${base}/api/evidence/EVD-1/review`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${officerSession.token}` },
    });
    assert.equal(offRev.status, 200);
  } finally {
    server.close();
  }
});
