// Diálogo de confirmación del sistema (en vez de window.confirm): lo muestra <DialogoConfirmacion />,
// montado en App.jsx, centrado en la pantalla. Devuelve una promesa: true = Aceptar, false = Cancelar.
// Uso: if (!(await confirmar('¿Eliminar el ejercicio?', { peligro: true, textoAceptar: 'Eliminar' }))) return;
// Opciones: titulo, textoAceptar ('Aceptar'), textoCancelar ('Cancelar'), peligro (botón rojo).
export const EVENTO_CONFIRMAR = 'app:confirmar';

let siguienteId = 1;

export function confirmar(mensaje, { titulo = 'Confirmar', textoAceptar = 'Aceptar', textoCancelar = 'Cancelar', peligro = false } = {}) {
  return new Promise((resolver) => {
    window.dispatchEvent(new CustomEvent(EVENTO_CONFIRMAR, {
      detail: { id: siguienteId++, mensaje: String(mensaje ?? ''), titulo, textoAceptar, textoCancelar, peligro, resolver },
    }));
  });
}
