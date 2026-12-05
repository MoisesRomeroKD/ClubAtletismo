import { useEffect, useMemo, useState } from 'react';
import TestService from '../../../api/services/Testservice';
import ResumenTestsAtleta from './ResumenTestsAtleta';
import '../../../styles/components/atleta/TestsAtleta.css';

const formatFecha = (iso) => {
  if (!iso) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
};

// Resultado del atleta: ausente, la marca con su unidad o pendiente si todavía no lo miden.
const miResultado = (fila) => {
  if (fila.recuperacion_pendiente) return `Recuperación el ${formatFecha(fila.fecha_recuperacion)}`;
  if (fila.ausente) return 'Ausente';
  if (fila.valor === null || fila.valor === undefined) return 'Pendiente';
  return `${fila.valor} ${fila.unidad}`;
};

const mensajeError = (error, fallback) => {
  const data = error?.response?.data;
  return typeof data?.detail === 'string' ? data.detail : fallback;
};

// Observación de un resultado: si se registró (marca o ausencia) y no tiene observación, "Sin novedad";
// si todavía no se registró nada, "Sin registro".
const observacionDe = (fila) => {
  const registrado = fila.ausente || (fila.valor !== null && fila.valor !== undefined && fila.valor !== '');
  if (!registrado) return 'Sin registro';
  return fila.observacion || 'Sin novedad';
};

export default function TestsAtleta() {
  const [estado, setEstado] = useState({ cargando: true, filas: [], error: '' });
  const [prueba, setPrueba] = useState('');

  // Pruebas del atleta para el selector (orden alfabético) y las filas de la prueba elegida.
  const pruebas = useMemo(
    () => [...new Set(estado.filas.map((fila) => fila.prueba).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')),
    [estado.filas],
  );
  const filas = useMemo(
    () => (prueba ? estado.filas.filter((fila) => fila.prueba === prueba) : estado.filas),
    [estado.filas, prueba],
  );

  useEffect(() => {
    let activo = true;
    TestService.getMisResultados()
      .then((data) => { if (activo) setEstado({ cargando: false, filas: Array.isArray(data) ? data : [], error: '' }); })
      .catch((error) => { if (activo) setEstado({ cargando: false, filas: [], error: mensajeError(error, 'No se pudieron cargar tus tests.') }); });
    return () => { activo = false; };
  }, []);

  return (
    <div className="tests-atl">
      <header className="tests-atl-header">
        <h2>Mis tests</h2>
        {pruebas.length > 1 && (
          <label className="tests-atl-selector">
            <span>Prueba</span>
            <select value={prueba} onChange={(event) => setPrueba(event.target.value)}>
              <option value="">Todas las pruebas</option>
              {pruebas.map((nombre) => <option key={nombre} value={nombre}>{nombre}</option>)}
            </select>
          </label>
        )}
      </header>

      {estado.cargando ? (
        <p className="tests-atl-vacio">Cargando tus tests...</p>
      ) : estado.error ? (
        <p className="tests-atl-vacio tests-atl-error" role="alert">{estado.error}</p>
      ) : !estado.filas.length ? (
        <p className="tests-atl-vacio">Todavía no tienes tests asignados.</p>
      ) : (
        <>
        <ResumenTestsAtleta filas={filas} />
        <h3 className="tests-atl-subtitulo">Historial</h3>
        <div className="responsive-list">
          <div className="responsive-list__table tests-atl-tabla-wrap">
            <table className="tests-atl-tabla">
              <thead>
                <tr><th>Fecha</th><th>Prueba</th><th>Subárea</th><th>Entrenador</th><th>Estado</th><th>Mi resultado</th><th>Observación</th></tr>
              </thead>
              <tbody>
                {filas.map((fila) => (
                  <tr key={fila.id}>
                    <td>{formatFecha(fila.fecha)}</td>
                    <td className="tests-atl-fuerte">{fila.prueba}</td>
                    <td>{fila.area ? `${fila.area} · ` : ''}{fila.subarea}</td>
                    <td>{fila.entrenador || '—'}</td>
                    <td><span className={`tests-atl-estado tests-atl-estado--${fila.estado}`}>{fila.estado_label}</span></td>
                    <td className="tests-atl-fuerte">{miResultado(fila)}</td>
                    <td>{observacionDe(fila)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="responsive-list__cards">
            <div className="tests-atl-cards">
              {filas.map((fila) => (
                <article className="tests-atl-card" key={fila.id}>
                  <div className="tests-atl-card-head">
                    <h4>{fila.prueba}</h4>
                    <span className={`tests-atl-estado tests-atl-estado--${fila.estado}`}>{fila.estado_label}</span>
                  </div>
                  <dl>
                    <div><dt>Fecha</dt><dd>{formatFecha(fila.fecha)}</dd></div>
                    <div><dt>Subárea</dt><dd>{fila.area ? `${fila.area} · ` : ''}{fila.subarea}</dd></div>
                    <div><dt>Entrenador</dt><dd>{fila.entrenador || '—'}</dd></div>
                    <div><dt>Mi resultado</dt><dd className="tests-atl-fuerte">{miResultado(fila)}</dd></div>
                    <div><dt>Observación</dt><dd>{observacionDe(fila)}</dd></div>
                  </dl>
                </article>
              ))}
            </div>
          </div>
        </div>
        </>
      )}
    </div>
  );
}
