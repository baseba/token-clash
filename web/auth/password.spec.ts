import { expect, test } from 'vitest';
import { PASSWORD_MIN_LENGTH, passwordProblem } from './password.ts';

test('a password needs eight characters and, when repeated, the same eight', () => {
  expect(PASSWORD_MIN_LENGTH).toBe(8);
  expect(passwordProblem('1234567')).toBe('La contraseña necesita al menos 8 caracteres.');
  expect(passwordProblem('12345678')).toBeNull();
  expect(passwordProblem('12345678', '12345679')).toBe('Las contraseñas no coinciden.');
  expect(passwordProblem('1234567', '7654321')).toBe('La contraseña necesita al menos 8 caracteres.');
});
