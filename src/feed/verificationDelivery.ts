export type VerificationResult = { kind: 'verified' } | { kind: 'code' | 'link'; resendAfter?: number };

export async function dispatchVerification(
  sendCode: () => Promise<{ verified: boolean; resendAfter?: number }>,
  sendLink: () => Promise<VerificationResult>,
): Promise<VerificationResult> {
  try {
    const result = await sendCode();
    return result.verified ? { kind: 'verified' } : { kind: 'code', resendAfter: result.resendAfter };
  } catch (error) {
    const failure = error as { code?: string; details?: { useVerificationLink?: boolean } } | null;
    if (failure?.details?.useVerificationLink === true &&
        (failure.code === 'functions/unavailable' || failure.code === 'functions/resource-exhausted')) {
      return sendLink();
    }
    throw error;
  }
}
