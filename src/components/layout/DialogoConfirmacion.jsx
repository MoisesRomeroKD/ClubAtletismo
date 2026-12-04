import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, HelpCircle } from 'lucide-react';
import { EVENTO_CONFIRMAR } from '../../utils/confirmar';
import '../../styles/layouts/DialogoConfirmacion.css';

/*
 * DIÁLOGO DE CONFIRMACIÓN (reemplaza a window.confirm): ventana centrada con Aceptar / Cancelar.
 * Se abre con confirmar() de utils/confirmar.js. Escape o clic fuera = Cancelar.
 * Si llegan varias a la vez, se muestran de a una.
 */
export default function DialogoConfirmacion() {
  const [cola, setCola] = useState([]);
  const botonAceptar = useRef(null);
  const actual = cola[0];

  useEffect(() => {
    const alPedir = (evento) => setCola((previa) => [...previa, evento.detail]);
    window.addEventListener(EVENTO_CONFIRMAR, alPedir);
    return () => window.removeEventListener(EVENTO_CONFIRMAR, alPedir);
  }, []);

  const responder = (respuesta) => {
    if (!actual) return;
    actual.resolver(respuesta);
    setCola((previa) => previa.slice(1));
  };

  useEffect(() => {
    if (!actual) return undefined;
    botonAceptar.current?.focus();
    const alTeclear = (evento) => {
      if (evento.key === 'Escape') {
        actual.resolver(false);
        setCola((previa) => previa.slice(1));
      }
    };
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  }, [actual]);

  if (!actual) return null;
  const Icono = actual.peligro ? AlertTriangle : HelpCircle;

  return (
    <div className="dialogo-confirmacion-fondo" onClick={() => responder(false)}>
      <div
        className={`dialogo-confirmacion${actual.peligro ? ' dialogo-confirmacion--peligro' : ''}`}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="dialogo-confirmacion-titulo"
        aria-describedby="dialogo-confirmacion-mensaje"
        onClick={(evento) => evento.stopPropagation()}
      >
        <div className="dialogo-confirmacion__cabecera">
          <span className="dialogo-confirmacion__icono" aria-hidden="true"><Icono size={22} /></span>
          <h3 id="dialogo-confirmacion-titulo">{actual.titulo}</h3>
        </div>
        <p id="dialogo-confirmacion-mensaje" className="dialogo-confirmacion__mensaje">{actual.mensaje}</p>
        <div className="dialogo-confirmacion__acciones">
          <button type="button" className="dialogo-confirmacion__cancelar" onClick={() => responder(false)}>
            {actual.textoCancelar}
          </button>
          <button type="button" ref={botonAceptar} className="dialogo-confirmacion__aceptar" onClick={() => responder(true)}>
            {actual.textoAceptar}
          </button>
        </div>
      </div>
    </div>
  );
}
