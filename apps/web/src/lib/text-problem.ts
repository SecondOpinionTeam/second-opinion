type Schema = { safeParse(value: unknown): { success: boolean } };

// What to say about a text box, if anything. "whenEmpty" is empty for optional ones.
export function textProblem(schema: Schema, text: string, whenEmpty?: string): string | undefined {
  if (!text.trim()) return whenEmpty;
  return schema.safeParse(text).success ? undefined : 'Remove the unusual characters.';
}
