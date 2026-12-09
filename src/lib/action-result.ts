export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

function isNextControlFlowError(err: unknown): boolean {
  if (!err || typeof err !== 'object' || !('digest' in err)) return false;
  const digest = String((err as { digest?: unknown }).digest ?? '');
  return digest.startsWith('NEXT_REDIRECT') || digest.startsWith('NEXT_NOT_FOUND');
}

export async function safeAction<T>(
  fn: () => Promise<T>,
  fallbackMessage = 'Terjadi kesalahan saat memproses permintaan.'
): Promise<ActionResult<T>> {
  try {
    const data = await fn();
    return { ok: true, data };
  } catch (err) {
    if (isNextControlFlowError(err)) throw err;
    const message = err instanceof Error && err.message ? err.message : fallbackMessage;
    return { ok: false, error: message };
  }
}
