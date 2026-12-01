const { WebSocketServer } = require('ws');
const jwt = require('jsonwebtoken');

let wss = null;
const sseClients = new Set();

const JWT_SECRET = process.env.JWT_SECRET;

const initWebSocket = (server) => {
  wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws, req) => {
    let userId = null;
    let userRole = null;

    try {
      const url = new URL(req.url, 'http://localhost');
      const token = url.searchParams.get('token');
      if (token && JWT_SECRET) {
        const decoded = jwt.verify(token, JWT_SECRET);
        userId = decoded.userId;
        userRole = decoded.role;
      }
    } catch (_) {}

    ws.isAlive = true;
    ws.userId = userId;
    ws.userRole = userRole;

    ws.on('pong', () => {
      ws.isAlive = true;
    });

    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'AUTH' && msg.token && JWT_SECRET) {
          const decoded = jwt.verify(msg.token, JWT_SECRET);
          ws.userId = decoded.userId;
          ws.userRole = decoded.role;
          ws.send(JSON.stringify({ type: 'AUTH_OK', userId: ws.userId }));
        } else if (msg.type === 'PING') {
          ws.send(JSON.stringify({ type: 'PONG' }));
        }
      } catch (_) {}
    });

    ws.send(JSON.stringify({ type: 'CONNECTED', message: 'SafeNest Realtime Stream Connected' }));
  });

  const interval = setInterval(() => {
    if (!wss) return;
    wss.clients.forEach((ws) => {
      if (ws.isAlive === false) return ws.terminate();
      ws.isAlive = false;
      ws.ping();
    });
  }, 30000);

  wss.on('close', () => {
    clearInterval(interval);
  });

  console.log('[Realtime Service] WebSocket server listening on /ws');
};

const addSseClient = (res, req) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'Access-Control-Allow-Origin': '*',
  });

  res.write(`data: ${JSON.stringify({ type: 'CONNECTED', message: 'SafeNest SSE Stream Connected' })}\n\n`);

  sseClients.add(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch (_) {
      clearInterval(heartbeat);
      sseClients.delete(res);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    sseClients.delete(res);
  });
};

const broadcast = (event) => {
  const payload = JSON.stringify(event);

  if (wss && wss.clients) {
    wss.clients.forEach((client) => {
      if (client.readyState === 1 /* OPEN */) {
        try {
          client.send(payload);
        } catch (e) {
          console.error('[Realtime Service] Error sending to WS client:', e.message);
        }
      }
    });
  }

  sseClients.forEach((res) => {
    try {
      res.write(`data: ${payload}\n\n`);
    } catch (_) {
      sseClients.delete(res);
    }
  });

  console.log(`[Realtime Service] Broadcasted: ${event.type}`);
};

const broadcastAlert = async (alert, child) => {
  const childIdStr = (child?._id || alert.childId?._id || alert.childId)?.toString();

  // Find ONLY guardians linked to this child
  let allowedGuardianIds = new Set();
  try {
    const User = require('../models/User');
    const guardianIds = (child?.linkedGuardianIds || []).map(id => id.toString());
    const guardians = await User.find({
      role: 'guardian',
      $or: [
        { _id: { $in: guardianIds } },
        { linkedChildId: childIdStr }
      ]
    }).select('_id');
    allowedGuardianIds = new Set(guardians.map(g => g._id.toString()));
  } catch (err) {
    console.error('[Realtime Service] Error fetching child guardians for alert routing:', err.message);
  }

  const alertData = {
    _id: alert._id,
    childId: {
      _id: childIdStr,
      name: child?.name || alert.childId?.name || 'Child',
      school: child?.school || alert.childId?.school || '',
    },
    triggeredAt: alert.triggeredAt,
    severity: alert.severity,
    alertType: alert.alertType,
    sensorValues: alert.sensorValues,
    location: alert.location,
    alertMethodsFired: alert.alertMethodsFired,
    acknowledgedAt: alert.acknowledgedAt,
  };

  const emergencyPayload = JSON.stringify({
    type: 'NEW_ALERT',
    alert: alertData,
    isEmergency: true,
    timestamp: new Date().toISOString(),
  });

  const adminLogPayload = JSON.stringify({
    type: 'ADMIN_ALERT_LOG',
    alert: alertData,
    isEmergency: false,
    timestamp: new Date().toISOString(),
  });

  if (wss && wss.clients) {
    wss.clients.forEach((client) => {
      if (client.readyState === 1 /* OPEN */) {
        try {
          if (client.userRole === 'guardian') {
            // ONLY deliver emergency alert if this client is the linked guardian of THIS child
            if (client.userId && allowedGuardianIds.has(client.userId.toString())) {
              client.send(emergencyPayload);
            }
          } else if (client.userRole === 'admin') {
            // Deliver silent administrative log update, NEVER an emergency alert
            client.send(adminLogPayload);
          }
        } catch (e) {
          console.error('[Realtime Service] Error sending to WS client:', e.message);
        }
      }
    });
  }

  console.log(`[Realtime Service] Alert for child ${childIdStr} routed to ${allowedGuardianIds.size} guardian(s). Admin notified as log only.`);
};

const broadcastAcknowledgement = (alertId, acknowledgedAt, userId) => {
  broadcast({
    type: 'ALERT_ACKNOWLEDGED',
    alertId,
    acknowledgedAt,
    acknowledgedBy: userId,
    timestamp: new Date().toISOString(),
  });
};

const broadcastReading = (childId, status, reading) => {
  broadcast({
    type: 'READING_UPDATE',
    childId,
    status,
    reading,
    timestamp: new Date().toISOString(),
  });
};

module.exports = {
  initWebSocket,
  addSseClient,
  broadcast,
  broadcastAlert,
  broadcastAcknowledgement,
  broadcastReading,
};
