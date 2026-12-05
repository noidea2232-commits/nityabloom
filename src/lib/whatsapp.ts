import type { Env } from '../types';

export interface WhatsAppDispatchResult {
  ok: boolean;
  provider_msg_id: string | null;
  error_message: string | null;
}

export async function sendWhatsAppTemplate(
  env: Env,
  params: { phone: string; templateName: string; bodyParams: string[] }
): Promise<WhatsAppDispatchResult> {
  const hasRealCreds = Boolean(
    env.WHATSAPP_API_TOKEN &&
      env.WHATSAPP_API_TOKEN !== 'mock' &&
      env.WHATSAPP_PHONE_NUMBER_ID &&
      env.WHATSAPP_API_URL
  );

  if (!hasRealCreds) {
    console.log(
      `[DEV WHATSAPP] template=${params.templateName} to=${params.phone} params=${JSON.stringify(params.bodyParams)}`
    );
    return { ok: true, provider_msg_id: `dev-wa-${crypto.randomUUID()}`, error_message: null };
  }

  try {
    const res = await fetch(`${env.WHATSAPP_API_URL}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: 'POST',
      signal: AbortSignal.timeout(8000),
      headers: {
        Authorization: `Bearer ${env.WHATSAPP_API_TOKEN}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: params.phone.replace('+', ''),
        type: 'template',
        template: {
          name: params.templateName,
          language: { code: 'en' },
          components: [
            {
              type: 'body',
              parameters: params.bodyParams.map((text) => ({ type: 'text', text }))
            }
          ]
        }
      })
    });

    if (res.ok) {
      const data = (await res.json()) as { messages?: Array<{ id?: string }> };
      return { ok: true, provider_msg_id: data.messages?.[0]?.id || null, error_message: null };
    }
    return { ok: false, provider_msg_id: null, error_message: `WhatsApp API ${res.status}` };
  } catch (err) {
    return {
      ok: false,
      provider_msg_id: null,
      error_message: err instanceof Error ? err.message : 'WhatsApp dispatch error'
    };
  }
}

export async function sendLoginOtpWhatsApp(env: Env, phone: string, otpCode: string) {
  return sendWhatsAppTemplate(env, {
    phone,
    templateName: env.WHATSAPP_OTP_TEMPLATE || 'nityabloom_otp',
    bodyParams: [otpCode]
  });
}

export async function sendOrderConfirmedWhatsApp(
  env: Env,
  params: { phone: string; orderId: string; trackingUrl: string; deliveryOtp: string }
) {
  return sendWhatsAppTemplate(env, {
    phone: params.phone,
    templateName: 'nityabloom_order_confirmed',
    bodyParams: [params.orderId, params.trackingUrl, params.deliveryOtp]
  });
}

export async function sendQuotationReadyWhatsApp(
  env: Env,
  params: { phone: string; quoteId: string; totalRupees: string }
) {
  return sendWhatsAppTemplate(env, {
    phone: params.phone,
    templateName: 'nityabloom_quote_ready',
    bodyParams: [params.quoteId, params.totalRupees]
  });
}

export async function sendOrderDeliveredWhatsApp(env: Env, params: { phone: string; orderId: string }) {
  return sendWhatsAppTemplate(env, {
    phone: params.phone,
    templateName: 'nityabloom_order_delivered',
    bodyParams: [params.orderId]
  });
}
