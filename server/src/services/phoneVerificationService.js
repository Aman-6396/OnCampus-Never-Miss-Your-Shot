import { ApiError } from '../utils/ApiError.js';
import { randomInt } from 'node:crypto';

const localCodes = new Map();
const LOCAL_CODE_TTL_MS = 5 * 60 * 1000;
const LOCAL_CODE_MAX_ATTEMPTS = 5;

function hasTwilioConfig() {
  return ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_VERIFY_SERVICE_SID']
    .some((key) => Boolean(process.env[key]));
}

function useLocalDemoOtp() {
  const mode = process.env.PHONE_OTP_MODE || 'auto';
  return process.env.NODE_ENV !== 'production' &&
    (mode === 'console' || (mode !== 'twilio' && !hasTwilioConfig()));
}

const credentials = () => {
  const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_VERIFY_SERVICE_SID } = process.env;
  if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_VERIFY_SERVICE_SID) {
    throw new ApiError(503, 'PHONE_VERIFICATION_UNAVAILABLE', 'Phone verification is not configured. Ask the administrator to finish the Twilio setup.');
  }
  return { accountSid: TWILIO_ACCOUNT_SID, authToken: TWILIO_AUTH_TOKEN, serviceSid: TWILIO_VERIFY_SERVICE_SID };
};

async function twilioRequest(path, fields) {
  const { accountSid, authToken, serviceSid } = credentials();
  const form = new URLSearchParams(fields);
  let response;
  try {
    response = await fetch(`https://verify.twilio.com/v2/Services/${serviceSid}/${path}`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: form,
      signal: AbortSignal.timeout(10_000)
    });
  } catch {
    throw new ApiError(502, 'PHONE_VERIFICATION_FAILED', 'We could not reach the phone verification service. Please try again.');
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = response.status === 400 || response.status === 404
      ? 'The phone number or verification code could not be accepted. Check it and try again.'
      : 'The phone verification service could not complete the request. Please try again later.';
    throw new ApiError(response.status === 429 ? 429 : 502, 'PHONE_VERIFICATION_FAILED', message);
  }
  return result;
}

export async function sendPhoneCode(to) {
  if (useLocalDemoOtp()) {
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    localCodes.set(to, { code, expiresAt: Date.now() + LOCAL_CODE_TTL_MS, attempts: 0 });
    return { delivery: 'console', demoCode: code };
  }
  const result = await twilioRequest('Verifications', { To: to, Channel: 'sms' });
  if (result.status !== 'pending') {
    throw new ApiError(502, 'PHONE_VERIFICATION_FAILED', 'The SMS verification code could not be sent. Please try again.');
  }
  return { delivery: 'sms' };
}

export async function checkPhoneCode(to, code) {
  if (useLocalDemoOtp()) {
    const record = localCodes.get(to);
    if (!record || Date.now() > record.expiresAt || record.attempts >= LOCAL_CODE_MAX_ATTEMPTS) {
      localCodes.delete(to);
      return false;
    }
    record.attempts += 1;
    if (record.code !== code) return false;
    localCodes.delete(to);
    return true;
  }
  const result = await twilioRequest('VerificationCheck', { To: to, Code: code });
  return result.status === 'approved';
}
