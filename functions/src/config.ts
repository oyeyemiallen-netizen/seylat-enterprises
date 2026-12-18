import { defineBoolean, defineSecret, defineString } from 'firebase-functions/params';

/** The app's named Firestore database (the one the web app uses). */
export const DATABASE_ID = 'ai-studio-dropcraftmobileg-e20a10ec-dc44-42d9-9b21-4e587d67f8ae';

/** Region the functions run in. Must match the database location (see EMAIL_SETUP.md). */
export const REGION = 'europe-west3';

/** Business time zone, used for dates in emails and for the daily summary. */
export const TIME_ZONE = 'Africa/Lagos';

// The API key is a Secret Manager secret: it never appears in code, in the web app or in logs.
export const RESEND_API_KEY = defineSecret('RESEND_API_KEY');

export const EMAIL_FROM = defineString('EMAIL_FROM', {
  description: 'Sender on your verified domain, e.g. "Seylat Enterprises <orders@yourdomain.com>"',
});
export const EMAIL_REPLY_TO = defineString('EMAIL_REPLY_TO', {
  default: '',
  description: 'Optional support address customers reply to.',
});
export const APP_URL = defineString('APP_URL', {
  description: 'Public address of the shop, e.g. https://yourdomain.com (used for buttons in emails).',
});
export const ADMIN_ALERT_EMAILS = defineString('ADMIN_ALERT_EMAILS', {
  default: '',
  description: 'Optional extra admin alert addresses, comma separated. Staff emails are added automatically.',
});

// Safety switches for development: nothing is sent until EMAIL_SENDING_ENABLED is true, and
// while EMAIL_TEST_RECIPIENT is set every email goes to that one address instead of the real one.
export const EMAIL_SENDING_ENABLED = defineBoolean('EMAIL_SENDING_ENABLED', {
  default: false,
  description: 'Master switch. While false, emails are written to the log but not sent.',
});
export const EMAIL_TEST_RECIPIENT = defineString('EMAIL_TEST_RECIPIENT', {
  default: '',
  description: 'If set, every email is redirected to this address (for testing). Leave empty in production.',
});

/** Generated sign-in emails for phone-only accounts. These inboxes do not exist. */
export const GENERATED_EMAIL_DOMAIN = '@phone.seylat.app';
