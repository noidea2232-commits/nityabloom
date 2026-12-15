export type UserRole = 'customer' | 'rider' | 'admin';
export type PortalType = 'home' | 'hotel' | 'custom';

export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  SESSIONS: KVNamespace;
  ORDER_TRACKING: DurableObjectNamespace;
  ENVIRONMENT?: string;
  ALLOWED_ORIGINS?: string;
  SESSION_SECRET: string;
  TURNSTILE_SECRET_KEY?: string;
  WHATSAPP_API_URL?: string;
  WHATSAPP_API_TOKEN?: string;
  WHATSAPP_PHONE_NUMBER_ID?: string;
  WHATSAPP_OTP_TEMPLATE?: string;
  PHONEPE_MERCHANT_ID?: string;
  PHONEPE_SALT_KEY?: string;
  PHONEPE_SALT_INDEX?: string;
  PHONEPE_BASE_URL?: string;
  PHONEPE_CALLBACK_URL?: string;
  PHONEPE_REDIRECT_URL?: string;
  ADMIN_PHONES?: string;
  RIDER_APP_KEY?: string;
  GOOGLE_MAPS_API_KEY?: string;
}

export interface AuthUser {
  id: string;
  name: string;
  phone: string;
  role: UserRole;
  active_portal: string | null;
  zone_id: number | null;
  created_at: string;
}

export interface AppVariables {
  user?: AuthUser;
}
