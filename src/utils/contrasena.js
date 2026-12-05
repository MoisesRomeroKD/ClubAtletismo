// Política de contraseñas (la misma de AUTH_PASSWORD_VALIDATORS en el backend): entre 12 y 16 caracteres.
export const CLAVE_MIN = 12;
export const CLAVE_MAX = 16;
export const AYUDA_CLAVE = `De ${CLAVE_MIN} a ${CLAVE_MAX} caracteres, no solo números`;

/** Mensaje si la longitud no sirve; '' si está bien. */
export function errorLongitudClave(clave) {
  if (clave.length < CLAVE_MIN) return `La contraseña debe tener al menos ${CLAVE_MIN} caracteres.`;
  if (clave.length > CLAVE_MAX) return `La contraseña no puede tener más de ${CLAVE_MAX} caracteres.`;
  return '';
}
