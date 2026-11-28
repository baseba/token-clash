export const PASSWORD_MIN_LENGTH = 8;

export function passwordProblem(password: string, repeated: string = password): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) return `La contraseña necesita al menos ${PASSWORD_MIN_LENGTH} caracteres.`;
  if (password !== repeated) return 'Las contraseñas no coinciden.';
  return null;
}
