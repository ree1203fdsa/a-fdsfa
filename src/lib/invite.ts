/** 친구 초대: remembers ?invite=CODE from the link until the player signs up. */
export function catchInvite() {
  try {
    const c = new URLSearchParams(location.search).get('invite')
    if (c && /^[0-9A-Za-z]{1,20}$/.test(c)) localStorage.setItem('cw:invite', c.toUpperCase())
  } catch { /* ignore */ }
}
export function savedInvite(): string | undefined {
  try { return localStorage.getItem('cw:invite') ?? undefined } catch { return undefined }
}
