// Never display arbitrary provider responses, callback parameters, tokens or stack traces.
export function authError(error:unknown){
 const value=error&&typeof error==='object'?error as {code?:unknown;message?:unknown}:{};
 const code=typeof value.code==='string'?value.code:'';
 const message=typeof value.message==='string'?value.message:'';
 if(code==='invalid_credentials'||message==='Invalid login credentials')return 'That email and password did not work. Check them and try again.';
 if(code==='email_not_confirmed')return 'Verify your email before logging in. You can request a fresh link below.';
 if(['weak_password','same_password'].includes(code))return 'Choose a new, stronger password of 10–64 characters.';
 if(['otp_expired','flow_state_expired','flow_state_not_found','bad_code_verifier','bad_jwt'].includes(code)||/expired|invalid.*link/i.test(message))return 'This sign-in link has expired or is invalid. Request a new link and open it in this browser.';
 if(['over_email_send_rate_limit','over_request_rate_limit','over_sms_send_rate_limit'].includes(code))return 'Too many requests. Wait a moment before trying again.';
 if(['provider_disabled','oauth_provider_not_supported'].includes(code)||/google.*disabled/i.test(message))return 'Google sign-in is not configured yet. Use email or contact the club.';
 if(/cancelled|access.denied/i.test(message)||code==='access_denied')return 'Google sign-in was cancelled. You can try again or use email.';
 if(/email.*(sender|provider).*unavailable|smtp|email.*not.*authorized/i.test(message)||code==='email_address_not_authorized')return 'The email service could not send a link. Retry later or contact the club.';
 if(/fetch|network|timed out|timeout|abort/i.test(message))return 'Check your connection and try again.';
 if(message==='Sign-in did not create a session. Please retry.'||message==='Open the password-reset link from your email first.'||message==='Connect your Supabase project using the README setup steps.')return message;
 return 'Sign-in could not finish. Check your details and retry. If it continues, contact the club.';
}
