import { useEffect, useId, useRef, useState } from 'react';
import { Info } from 'lucide-react';

/*
 * Ícono "i" con un texto informativo. Se ve al pasar el mouse, con el foco del teclado o al tocarlo (celular);
 * se cierra al tocar fuera o con Escape. Se usa en lugar de párrafos explicativos bajo los títulos.
 * Estilos globales en App.css (.info-ayuda).
 *
 *   <h2>Título <InfoAyuda>Texto que explica la pantalla.</InfoAyuda></h2>
 */
export default function InfoAyuda({ children, etiqueta = 'Más información' }) {
  const [abierto, setAbierto] = useState(false);
  const ref = useRef(null);
  const id = useId();

  useEffect(() => {
    if (!abierto) return undefined;
    const fuera = (event) => { if (ref.current && !ref.current.contains(event.target)) setAbierto(false); };
    const escape = (event) => { if (event.key === 'Escape') setAbierto(false); };
    document.addEventListener('pointerdown', fuera);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', fuera);
      document.removeEventListener('keydown', escape);
    };
  }, [abierto]);

  return (
    <span ref={ref} className={`info-ayuda${abierto ? ' is-abierto' : ''}`}>
      <button
        type="button"
        className="info-ayuda__boton"
        aria-label={etiqueta}
        aria-describedby={id}
        aria-expanded={abierto}
        onClick={() => setAbierto((valor) => !valor)}
      >
        <Info size={16} aria-hidden="true" />
      </button>
      <span id={id} role="tooltip" className="info-ayuda__texto">{children}</span>
    </span>
  );
}
