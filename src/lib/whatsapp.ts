import type { Env } from '../types';

export interface SendWhatsAppTemplateParams {
  userId?: number | null;
  phoneE164: string;
  templateName: string;
  bodyParams: string[];
}

export interface WhatsAppDispatchResult {
  ok: boolean;
  status: 'sent' | 'failed';
  provider_msg_id: string | null;
  error_message: string | null;
}

export async function sendWhatsAppTemplate(
  env: Env,
  db: D1Database,
  params: SendWhatsAppTemplateParams
): Promise<WhatsAppDispatchResult> {
  const { userId = null, phoneE164, templateName, bodyParams } = params;
  const hasRealCreds = Boolean(
    env.WHATSAPP_API_TOKEN &&
      env.WHATSAPP_API_TOKEN !== 'mock' &&
      env.WHATSAPP_PHONE_NUMBER_ID &&
      env.WHATSAPP_API_URL
  );

  let status: 'sent' | 'failed' = 'sent';
  let providerMsgId: string | null = null;
  let errorMessage: string | null = null;

  if (hasRealCreds) {
    try {
      const res = await fetch(`${env.WHATSAPP_API_URL}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.WHATSAPP_API_TOKEN}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: phoneE164.replace('+', ''),
          type: 'template',
          template: {
            name: templateName,
            language: { code: 'en' },
            components: [
              {
                type: 'body',
                parameters: bodyParams.map((text) => ({ type: 'text', text }))
              }
            ]
          }
        })
      });

      if (res.ok) {
        const data = (await res.json()) as { messages?: Array<{ id?: string }> };
        providerMsgId = data.messages?.[0]?.id || null;
        status = 'sent';
      } else {
        errorMessage = `WhatsApp API ${res.status}`;
        status = 'failed';
      }
    } catch (err) {
      errorMessage = err instanceof Error ? err.message : 'WhatsApp dispatch error';
      status = 'failed';
    }
  } else {
    providerMsgId = `dev-wa-${crypto.randomUUID()}`;
    console.log(`[DEV WHATSAPP] template=${templateName} to=${phoneE164} params=${JSON.stringify(bodyParams)}`);
  }

  await db
    .prepare(
      `INSERT INTO notifications (user_id, phone_e164, channel, template_name, payload_json, provider_msg_id, status, error_message)
       VALUES (?, ?, 'whatsapp', ?, ?, ?, ?, ?)`
    )
    .bind(
      userId,
      phoneE164,
      templateName,
      JSON.stringify({ bodyParams }),
      providerMsgId,
      status,
      errorMessage
    )
    .run();

  return {
    ok: status === 'sent',
    status,
    provider_msg_id: providerMsgId,
    error_message: errorMessage
  };
}

export async function sendLoginOtpWhatsApp(
  env: Env,
  db: D1Database,
  phoneE164: string,
  otpCode: string
): Promise<WhatsAppDispatchResult> {
  return sendWhatsAppTemplate(env, db, {
    phoneE164,
    templateName: env.WHATSAPP_OTP_TEMPLATE || 'nityabloom_otp',
    bodyParams: [otpCode]
  });
}

export async function sendOrderConfirmedWhatsApp(
  env: Env,
  db: D1Database,
  params: {
    userId: number;
    phoneE164: string;
    orderNumber: string;
    trackingUrl: string;
    deliveryOtp: string;
  }
): Promise<WhatsAppDispatchResult> {
  return sendWhatsAppTemplate(env, db, {
    userId: params.userId,
    phoneE164: params.phoneE164,
    templateName: 'nityabloom_order_confirmed',
    bodyParams: [params.orderNumber, params.trackingUrl, params.deliveryOtp]
  });
}

export async function sendQuotationReadyWhatsApp(
  env: Env,
  db: D1Database,
  params: {
    userId: number;
    phoneE164: string;
    quoteNumber: string;
    totalRupees: string;
  }
): Promise<WhatsAppDispatchResult> {
  return sendWhatsAppTemplate(env, db, {
    userId: params.userId,
    phoneE164: params.phoneE164,
    templateName: 'nityabloom_quote_ready',
    bodyParams: [params.quoteNumber, params.totalRupees]
  });
}

export async function sendOrderDeliveredWhatsApp(
  env: Env,
  db: D1Database,
  params: {
    userId: number;
    phoneE164: string;
    orderNumber: string;
  }
): Promise<WhatsAppDispatchResult> {
  return sendWhatsAppTemplate(env, db, {
    userId: params.userId,
    phoneE164: params.phoneE164,
    templateName: 'nityabloom_order_delivered',
    bodyParams: [params.orderNumber]
  });
}
