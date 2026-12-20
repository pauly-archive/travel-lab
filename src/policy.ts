/**
 * 이메일 회원가입 규칙. Music Lab 과 같은 규칙입니다.
 * 이메일 계정 서버는 아직 연결되지 않아 지금은 입력 안내에만 씁니다.
 */

/**
 * 가입을 허용하는 메일 서비스 도메인.
 * 누구나 즉석에서 만드는 일회용 메일과 스팸용 도메인을 막기 위해, 허용 목록 방식으로 운영한다.
 * 도메인을 추가할 때는 그 서비스가 실제 개인 메일 서비스인지 확인한다.
 */
export const ALLOWED_EMAIL_DOMAINS: Record<string, string> = {
  'gmail.com': 'Gmail',
  'googlemail.com': 'Gmail',
  'naver.com': '네이버',
  'kakao.com': '카카오',
  'daum.net': '다음',
  'hanmail.net': '다음',
  'nate.com': '네이트',
  'icloud.com': 'iCloud',
  'me.com': 'iCloud',
  'outlook.com': 'Outlook',
  'hotmail.com': 'Outlook',
  'live.com': 'Outlook',
  'yahoo.com': 'Yahoo',
  'proton.me': 'Proton',
  'protonmail.com': 'Proton',
};

export const PASSWORD_MIN = 15;
export const PASSWORD_MAX = 128;
export const EMAIL_MAX = 254;

export type EmailCheck = { ok: true; email: string; provider: string } | { ok: false; reason: string };

/** 이메일을 정리하고 형식과 도메인을 검사한다. 대소문자는 구분하지 않는다. */
export function checkEmail(raw: string): EmailCheck {
  const email = raw.trim().toLowerCase();
  if (!email) return { ok: false, reason: '이메일을 입력해 주세요.' };
  if (email.length > EMAIL_MAX) return { ok: false, reason: '이메일이 너무 깁니다.' };
  const at = email.lastIndexOf('@');
  if (at <= 0 || at !== email.indexOf('@')) return { ok: false, reason: '이메일 형식이 올바르지 않습니다.' };
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  if (!/^[a-z0-9._%+-]{1,64}$/.test(local) || local.startsWith('.') || local.endsWith('.') || local.includes('..'))
    return { ok: false, reason: '이메일 형식이 올바르지 않습니다.' };
  const provider = ALLOWED_EMAIL_DOMAINS[domain];
  if (!provider)
    return {
      ok: false,
      reason: 'Gmail, 네이버, 카카오, 다음, 네이트, iCloud, Outlook, Yahoo, Proton 메일로만 가입할 수 있습니다.',
    };
  return { ok: true, email, provider };
}

export type PasswordCheck = { ok: true } | { ok: false; reason: string };

/**
 * 비밀번호 길이 검사. NIST SP 800-63B 기준을 따라 문자 종류 조합은 강제하지 않고 길이만 본다.
 * 유출된 비밀번호인지는 서버가 따로 확인한다.
 */
export function checkPassword(pw: string, email = ''): PasswordCheck {
  const len = [...pw].length;
  if (len < PASSWORD_MIN) return { ok: false, reason: `비밀번호는 ${PASSWORD_MIN}자 이상이어야 합니다. 띄어쓰기를 넣은 긴 문장도 됩니다.` };
  if (len > PASSWORD_MAX) return { ok: false, reason: `비밀번호는 ${PASSWORD_MAX}자 이하로 정해 주세요.` };
  if (email && pw.toLowerCase().includes(email.split('@')[0].toLowerCase()) && email.split('@')[0].length >= 4)
    return { ok: false, reason: '비밀번호에 이메일 아이디를 넣지 말아 주세요.' };
  if (/^(.)\1+$/.test(pw)) return { ok: false, reason: '같은 글자만 반복한 비밀번호는 쓸 수 없습니다.' };
  return { ok: true };
}
