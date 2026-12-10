export function pastedVerificationCode(text: string) {
  const singleCode = text.trim().replace(/[\s\u200b-\u200d-]/g, '');
  if (/^[0-9]{6}$/.test(singleCode)) return singleCode;
  const codes = [...text.matchAll(/(?:^|[^0-9])([0-9]{6})(?![0-9])/g)];
  return codes.length === 1 ? codes[0][1] : '';
}
