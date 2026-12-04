// Marca de campo obligatorio (* rojo junto a la etiqueta) y la leyenda que la explica.
// Estilos globales en App.css (.campo-requerido y .leyenda-requeridos).

export function Requerido() {
  return <span className="campo-requerido" aria-hidden="true">*</span>;
}

export function LeyendaRequeridos({ className = '' }) {
  return (
    <p className={`leyenda-requeridos ${className}`.trim()}>
      <span className="campo-requerido" aria-hidden="true">*</span>Campo requerido
    </p>
  );
}
