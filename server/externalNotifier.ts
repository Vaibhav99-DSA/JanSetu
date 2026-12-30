type DeliveryChannel = 'whatsapp' | 'email' | 'sms';

interface NotificationRequest {
  eventKey: string;
  ticketRef: string;
  channel: DeliveryChannel;
  recipient: string;
  subject: string;
  body: string;
}

interface QueuedDelivery extends NotificationRequest {
  queuedAt: string;
  attempts: number;
  status: 'queued';
}

const deliveries = new Map<string, QueuedDelivery>();

export function normalizeIndianMobile(value: string): string | null {
  let digits = value.replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  if (digits.length !== 10 || !/^[6-9]\d{9}$/.test(digits)) return null;
  return `+91${digits}`;
}

export async function sendExternalNotification(request: NotificationRequest): Promise<{ status: 'queued' }> {
  const key = `${request.channel}:${request.eventKey}:${request.recipient}`;
  if (!deliveries.has(key)) {
    deliveries.set(key, { ...request, queuedAt: new Date().toISOString(), attempts: 0, status: 'queued' });
  }
  return { status: 'queued' };
}

export function getNotificationDeliveryStats() {
  const items = [...deliveries.values()];
  return {
    queued: items.length,
    delivered: 0,
    failed: 0,
    by_channel: {
      sms: items.filter((item) => item.channel === 'sms').length,
      email: items.filter((item) => item.channel === 'email').length,
      whatsapp: items.filter((item) => item.channel === 'whatsapp').length,
    },
    delivery_configured: false,
  };
}

export async function processNotificationRetries(): Promise<{ processed: number }> {
  // Delivery providers are not configured in this deployment; keep messages queued.
  return { processed: 0 };
}
