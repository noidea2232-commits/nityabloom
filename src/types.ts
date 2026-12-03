export type UserRole = 'customer' | 'rider' | 'admin';
export type CategoryMode = 'home' | 'hotel' | 'custom';

export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  SESSIONS: KVNamespace;
  ENVIRONMENT?: string;
  SESSION_SECRET: string;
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
}

export interface AuthUser {
  id: number;
  phone_e164: string;
  full_name: string;
  role: UserRole;
  category_mode: CategoryMode;
  default_zone_id: number | null;
  saved_address_json: string | null;
  is_active: number;
}

export interface AppVariables {
  user?: AuthUser;
  sessionTokenHash?: string;
}
