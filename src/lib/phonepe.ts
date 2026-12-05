import type { Env } from '../types';
import { constantTimeEqual, sha256Hex } from './crypto';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function encodeBase64Utf8(input: string): string {
  const bytes = encoder.encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function decodeBase64Utf8(b64: string): string {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return decoder.decode(bytes);
}

export function isPhonePeMockMode(env: Env): boolean {
  const isDev = env.ENVIRONMENT === 'development';
  const missingOrPlaceholder =
    !env.PHONEPE_SALT_KEY ||
    env.PHONEPE_SALT_KEY === 'mock' ||
    env.PHONEPE_MERCHANT_ID === 'PGTESTPAYUAT';
  return isDev && missingOrPlaceholder;
}

export async function computePhonePeXVerify(
  dataToHash: string,
  saltKey: string,
  saltIndex: string | number = '1'
): Promise<string> {
  const hash = await sha256Hex(`${dataToHash}${saltKey}`);
  return `${hash}###${saltIndex}`;
}

export async function verifyPhonePeXVerify(
  base64Response: string,
  incomingHeader: string | undefined,
  saltKey: string,
  saltIndex: string | number = '1'
): Promise<boolean> {
  if (!incomingHeader || !base64Response || !saltKey) return false;
  const expected = await computePhonePeXVerify(base64Response, saltKey, saltIndex);
  return constantTimeEqual(expected, incomingHeader.trim());
}

export interface PhonePeInitiateParams {
  merchantTransactionId: string;
  merchantUserId: string;
  amountPaise: number;
  mobileNumber: string;
}

export async function initiatePhonePePayment(
  env: Env,
  params: PhonePeInitiateParams
): Promise<{ ok: true; redirect_url: string; mock: boolean } | { ok: false; error: string }> {
  if (isPhonePeMockMode(env)) {
    return {
      ok: true,
      redirect_url: `/api/payments/mock-complete?txn=${encodeURIComponent(params.merchantTransactionId)}`,
      mock: true
    };
  }

  const merchantId = env.PHONEPE_MERCHANT_ID || '';
  const saltKey = env.PHONEPE_SALT_KEY || '';
  const saltIndex = env.PHONEPE_SALT_INDEX || '1';
  const baseUrl = (env.PHONEPE_BASE_URL || 'https://api-preprod.phonepe.com/apis/pg-sandbox').replace(/\/$/, '');

  const payload = {
    merchantId,
    merchantTransactionId: params.merchantTransactionId,
    merchantUserId: params.merchantUserId,
    amount: params.amountPaise,
    redirectUrl: env.PHONEPE_REDIRECT_URL || '',
    redirectMode: 'REDIRECT',
    callbackUrl: env.PHONEPE_CALLBACK_URL || '',
    mobileNumber: params.mobileNumber.replace('+91', ''),
    paymentInstrument: { type: 'PAY_PAGE' }
  };

  const base64Payload = encodeBase64Utf8(JSON.stringify(payload));
  const xVerify = await computePhonePeXVerify(`${base64Payload}/pg/v1/pay`, saltKey, saltIndex);

  const res = await fetch(`${baseUrl}/pg/v1/pay`, {
    method: 'POST',
    signal: AbortSignal.timeout(8000),
    headers: {
      'Content-Type': 'application/json',
      'X-VERIFY': xVerify
    },
    body: JSON.stringify({ request: base64Payload })
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    return { ok: false, error: `PhonePe initiate failed (${res.status}): ${errText}` };
  }

  const json = (await res.json()) as {
    success?: boolean;
    message?: string;
    data?: { instrumentResponse?: { redirectInfo?: { url?: string } } };
  };

  const redirectUrl = json.data?.instrumentResponse?.redirectInfo?.url;
  if (!json.success || !redirectUrl) {
    return { ok: false, error: json.message || 'PhonePe did not return a redirect URL' };
  }

  return { ok: true, redirect_url: redirectUrl, mock: false };
}

export interface PhonePeStatusResponse {
  success?: boolean;
  code?: string;
  message?: string;
  data?: {
    merchantId?: string;
    merchantTransactionId?: string;
    transactionId?: string;
    amount?: number;
    state?: string;
  };
}

export async function checkPhonePeStatus(
  env: Env,
  merchantTransactionId: string
): Promise<PhonePeStatusResponse | null> {
  if (isPhonePeMockMode(env)) {
    return null;
  }

  const merchantId = env.PHONEPE_MERCHANT_ID || '';
  const saltKey = env.PHONEPE_SALT_KEY || '';
  const saltIndex = env.PHONEPE_SALT_INDEX || '1';
  const baseUrl = (env.PHONEPE_BASE_URL || 'https://api-preprod.phonepe.com/apis/pg-sandbox').replace(/\/$/, '');
  const path = `/pg/v1/status/${merchantId}/${merchantTransactionId}`;
  const xVerify = await computePhonePeXVerify(path, saltKey, saltIndex);

  const res = await fetch(`${baseUrl}${path}`, {
    method: 'GET',
    signal: AbortSignal.timeout(8000),
    headers: {
      'Content-Type': 'application/json',
      'X-VERIFY': xVerify,
      'X-MERCHANT-ID': merchantId
    }
  });

  if (!res.ok) return null;
  return (await res.json()) as PhonePeStatusResponse;
}
