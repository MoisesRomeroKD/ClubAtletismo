import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, CalendarClock, Plus, SlidersHorizontal, X } from 'lucide-react';
import { Legend, PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer, Tooltip } from 'recharts';
import CineantropometriaService from '../../../api/services/Cineantropometriaservice';
import UserService from '../../../api/services/Userservice';
import { exportToExcel, exportToPdf } from '../../../api/services/reportExport';
// Misma presentación que la consulta del administrador (mismas clases antro-adm-*).
import '../../../styles/components/admin/antropometria/AntropometriaAdmin.css';
import { notificar } from '../../../utils/notificar';
import { Requerido, LeyendaRequeridos } from '../../layout/CamposRequeridos';
import { confirmar } from '../../../utils/confirmar';

// Hoy en hora de Caracas: las fechas que se programan son desde hoy en adelante.
const hoyCaracas = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Caracas' });

const PAGE_SIZE = 15;

const EJES = [
  ['potencia', 'Potencia'],
  ['velocidad', 'Velocidad'],
  ['resistencia', 'Resistencia'],
  ['envergadura', 'Envergadura'],
  ['fuerza', 'Fuerza'],
  ['flexibilidad', 'Flexibilidad'],
];

const ESTADOS = [
  ['programada', 'Programada'],
  ['realizada', 'Realizada'],
  ['cancelada', 'Cancelada'],
];

const formatFecha = (iso) => {
  if (!iso) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
};

const numero = (valor, sufijo = '') => (valor === null || valor === undefined ? '—' : `${valor}${sufijo}`);

const mensajeError = (error, fallback) => {
  const data = error?.response?.data;
  if (!data) return fallback;
  if (typeof data.detail === 'string') return data.detail;
  const primero = Object.values(data).flat()[0];
  return typeof primero === 'string' ? primero : fallback;
};

function usePaginado(fetchPage, version = 0) {
  const [pagina, setPagina] = useState({ fetchPage, page: 1 });
  const [estado, setEstado] = useState({ fetchPage: null, version: -1, page: 0, filas: [], total: 0, error: '' });
  const page = pagina.fetchPage === fetchPage ? pagina.page : 1;

  useEffect(() => {
    let activo = true;
    fetchPage(page)
      .then((data) => { if (activo) setEstado({ fetchPage, version, page, filas: data?.results ?? [], total: data?.count ?? 0, error: '' }); })
      .catch((error) => { if (activo) setEstado({ fetchPage, version, page, filas: [], total: 0, error: mensajeError(error, 'No se pudo cargar la lista.') }); });
    return () => { activo = false; };
  }, [fetchPage, page, version]);

  return {
    ...estado,
    page,
    cargando: estado.fetchPage !== fetchPage || estado.version !== version || estado.page !== page,
    setPage: (nueva) => setPagina({ fetchPage, page: nueva }),
  };
}

function Paginacion({ page, total, onChange }) {
  const paginas = Math.ceil(total / PAGE_SIZE);
  if (paginas <= 1) return null;
  return (
    <div className="antro-adm-paginacion">
      <button type="button" onClick={() => onChange(page - 1)} disabled={page <= 1}>← Anterior</button>
      <span>Página {page} de {paginas}</span>
      <button type="button" onClick={() => onChange(page + 1)} disabled={page >= paginas}>Siguiente →</button>
    </div>
  );
}

function EstadoBadge({ estado, label }) {
  return <span className={`antro-adm-estado antro-adm-estado--${estado}`}>{label}</span>;
}

/* Radar de los 6 ejes (puntaje de 0 a 100 de la última evaluación). */
function RadarEjes({ ejes }) {
  const data = EJES.map(([eje, label]) => ({ label, puntaje: Number(ejes?.[eje] ?? 0) }));
  return (
    <div className="antro-adm-radar" role="img" aria-label={`Radar de 6 ejes: ${data.map((d) => `${d.label} ${d.puntaje}`).join(', ')}`}>
      <ResponsiveContainer width="100%" height="100%">
        <RadarChart data={data} outerRadius="72%">
          <PolarGrid stroke="var(--border-main)" />
          <PolarAngleAxis dataKey="label" tick={{ fill: 'var(--text-main)', fontSize: 11 }} />
          <PolarRadiusAxis domain={[0, 100]} tick={{ fill: 'var(--text-muted)', fontSize: 9 }} axisLine={false} />
          <Radar
            name="Puntaje"
            dataKey="puntaje"
            stroke="var(--accent-card)"
            fill="var(--accent-card)"
            fillOpacity={0.25}
            strokeWidth={2}
            dot={{ r: 3, fill: 'var(--accent-card)' }}
          />
          <Tooltip
            formatter={(valor) => [`${valor} pts`, 'Puntaje']}
            contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border-main)', borderRadius: 8, color: 'var(--text-main)' }}
            labelStyle={{ color: 'var(--text-main)' }}
          />
        </RadarChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ---------------- Formulario de mediciones de un atleta ---------------- */
// Rango de cada medición (lo manda el backend, que también lo valida): '' si el valor sirve.
const errorDeRango = (valor, nombre, unidad, limites) => {
  if (!limites || valor === '' || valor === undefined) return '';
  const numero = Number(valor);
  if (!Number.isFinite(numero)) return `${nombre}: debe ser un número.`;
  if (numero < 0) return `${nombre}: no puede ser negativo.`;
  if (numero < limites.minimo || numero > limites.maximo) return `${nombre}: debe estar entre ${limites.minimo} y ${limites.maximo} ${unidad}.`;
  const decimales = (String(valor).split('.')[1] || '').replace(/0+$/, '').length;
  if (decimales > limites.decimales) return `${nombre}: admite hasta ${limites.decimales} decimales.`;
  return '';
};
const pasoDe = (decimales) => (decimales === 0 ? '1' : decimales === 1 ? '0.1' : '0.01');

function FormularioMediciones({ medicionId, atleta, medicionesPorEje, onGuardado, onCancelar }) {
  const [valores, setValores] = useState({});
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  const guardar = async (event) => {
    event.preventDefault();
    const errores = Object.entries(medicionesPorEje).flatMap(([eje, config]) => config.campos
      .map(([campo, nombre, unidad, limites]) => errorDeRango(valores[`${eje}.${campo}`], nombre, unidad, limites))
      .filter(Boolean));
    if (errores.length) {
      setError(errores.join(' '));
      return;
    }
    setGuardando(true);
    setError('');
    const measurements = Object.fromEntries(Object.entries(medicionesPorEje).map(([eje, config]) => [
      eje,
      Object.fromEntries(config.campos.map(([campo]) => [campo, valores[`${eje}.${campo}`]])),
    ]));
    try {
      await CineantropometriaService.registrarMedicion(medicionId, { atleta: atleta.atleta_id, measurements });
      notificar(`Mediciones de ${atleta.nombre} ${atleta.apellido} guardadas.`, { tipo: 'exito' });
      onGuardado();
    } catch (err) {
      setError(mensajeError(err, 'No se pudieron guardar las mediciones.'));
      setGuardando(false);
    }
  };

  return (
    <form className="antro-adm-form-medicion" onSubmit={guardar}>
      <p className="antro-adm-muted">Mediciones de {atleta.nombre} {atleta.apellido}</p>
      <LeyendaRequeridos />
      <div className="antro-adm-form-ejes">
        {Object.entries(medicionesPorEje).map(([eje, config]) => (
          <fieldset key={eje}>
            <legend>{EJES.find(([id]) => id === eje)?.[1] || eje}</legend>
            {config.campos.map(([campo, nombre, unidad, limites]) => (
              <label key={campo}>
                <span>{nombre} ({unidad})<Requerido />{limites && ` · ${limites.minimo} a ${limites.maximo}`}</span>
                <input
                  type="number" inputMode="decimal" required
                  min={limites?.minimo ?? 0} max={limites?.maximo} step={pasoDe(limites?.decimales ?? 2)}
                  value={valores[`${eje}.${campo}`] ?? ''}
                  onChange={(event) => setValores((prev) => ({ ...prev, [`${eje}.${campo}`]: event.target.value }))}
                />
              </label>
            ))}
          </fieldset>
        ))}
      </div>
      {error && <p className="antro-adm-error" role="alert">{error}</p>}
      <div className="antro-adm-acciones">
        <button type="button" className="antro-adm-btn antro-adm-btn--ghost" onClick={onCancelar} disabled={guardando}>Cancelar</button>
        <button type="submit" className="antro-adm-btn" disabled={guardando}>{guardando ? 'Guardando...' : 'Guardar mediciones'}</button>
      </div>
    </form>
  );
}

/* ---------------- Detalle de una medición programada ---------------- */
/* ---------------- Reprogramar a quienes no se midieron (medición realizada) ----------------
   Crea una medición de recuperación en otra fecha solo para ellos, hasta 3 meses después de la original. */
function ReprogramarMedicion({ medicion, onReprogramado }) {
  const [elegidos, setElegidos] = useState(() => medicion.sin_medir.map((fila) => fila.atleta_id));
  const [fecha, setFecha] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const limite = medicion.limite_reprogramar;
  const plazoVencido = hoyCaracas() > limite;

  const alternar = (atletaId) => {
    setElegidos((actual) => (actual.includes(atletaId) ? actual.filter((id) => id !== atletaId) : [...actual, atletaId]));
  };

  const enviar = async (event) => {
    event.preventDefault();
    setGuardando(true);
    setError('');
    try {
      await CineantropometriaService.reprogramarMedicion(medicion.id, { atletas: elegidos, fecha });
      notificar(`Recuperación programada para el ${formatFecha(fecha)}.`, { tipo: 'exito' });
      onReprogramado();
    } catch (err) {
      setError(mensajeError(err, 'No se pudo reprogramar.'));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <form className="antro-adm-reprogramar" onSubmit={enviar}>
      <h4>Reprogramar a quienes no se midieron</h4>
      {plazoVencido ? (
        <p className="antro-adm-muted">
          El plazo para recuperar esta medición venció el {formatFecha(limite)} (3 meses después de la medición).
        </p>
      ) : (
        <>
          <LeyendaRequeridos />
          <div className="antro-adm-reprogramar-lista">
            {medicion.sin_medir.map((fila) => (
              <label key={fila.atleta_id} className="antro-adm-reprogramar-atleta">
                <input type="checkbox" checked={elegidos.includes(fila.atleta_id)} onChange={() => alternar(fila.atleta_id)} />
                <span>{fila.nombre} {fila.apellido} · Cédula {fila.cedula}</span>
              </label>
            ))}
          </div>
          <label className="antro-adm-reprogramar-fecha">
            <span>Fecha de recuperación<Requerido /></span>
            <input type="date" value={fecha} min={hoyCaracas()} max={limite} onChange={(event) => setFecha(event.target.value)} required />
            <small>A más tardar el {formatFecha(limite)} (3 meses después de la medición).</small>
          </label>
          {error && <p className="antro-adm-error" role="alert">{error}</p>}
          <button type="submit" className="antro-adm-btn" disabled={guardando || !elegidos.length || !fecha}>
            <CalendarClock size={16} aria-hidden="true" />
            {guardando ? 'Guardando...' : `Reprogramar (${elegidos.length})`}
          </button>
        </>
      )}
    </form>
  );
}

function DetalleMedicion({ medicionId, puedeRegistrar, onVolver }) {
  const [detalle, setDetalle] = useState({ id: null, version: -1, data: null, error: '' });
  const [recarga, setRecarga] = useState(0);
  const [abierto, setAbierto] = useState(null);

  useEffect(() => {
    let activo = true;
    CineantropometriaService.getMedicion(medicionId)
      .then((data) => { if (activo) setDetalle({ id: medicionId, version: recarga, data, error: '' }); })
      .catch((error) => { if (activo) setDetalle({ id: medicionId, version: recarga, data: null, error: mensajeError(error, 'No se pudo cargar la medición.') }); });
    return () => { activo = false; };
  }, [medicionId, recarga]);

  if (detalle.id !== medicionId || (detalle.version !== recarga && !detalle.data)) return <p className="antro-adm-vacio">Cargando medición...</p>;
  if (detalle.error) return <p className="antro-adm-vacio antro-adm-error" role="alert">{detalle.error}</p>;

  const medicion = detalle.data;
  const editable = puedeRegistrar && medicion.estado !== 'cancelada';
  const pendientes = medicion.convocados.filter((fila) => !fila.evaluacion && !fila.medido_en).length;

  return (
    <section className="antro-adm-panel">
      <button type="button" className="antro-adm-btn antro-adm-btn--ghost antro-adm-volver" onClick={onVolver}>
        <ArrowLeft size={16} aria-hidden="true" />Volver a la lista
      </button>
      <div className="antro-adm-detalle-head">
        <div>
          <h3>{medicion.es_recuperacion ? 'Recuperación' : 'Medición'} · {medicion.area_nombre} · {medicion.subarea_nombre}</h3>
          <p>{formatFecha(medicion.fecha)} · {medicion.evaluados} de {medicion.convocados.length} atletas registrados</p>
          {medicion.observaciones && <p className="antro-adm-observaciones">{medicion.observaciones}</p>}
        </div>
        <EstadoBadge estado={medicion.estado} label={medicion.estado_label} />
      </div>

      {!medicion.convocados.length ? (
        <p className="antro-adm-vacio">La subárea no tiene atletas activos convocados.</p>
      ) : (
        <div className="antro-adm-convocados">
          {medicion.convocados.map((fila) => (
            <article className="antro-adm-convocado" key={fila.atleta_id}>
              <div className="antro-adm-convocado-head">
                <div>
                  <h4>{fila.nombre} {fila.apellido}</h4>
                  <p className="antro-adm-muted">Cédula {fila.cedula} · {fila.categoria || 'Sin categoría'}</p>
                </div>
                {fila.evaluacion ? (
                  <span className="antro-adm-registrado">
                    ✓ Registrado · {numero(fila.evaluacion.altura_cm, ' cm')} · {numero(fila.evaluacion.peso_kg, ' kg')}
                  </span>
                ) : fila.medido_en ? (
                  <span className="antro-adm-muted">Ya medido ese día en {fila.medido_en}</span>
                ) : editable && abierto !== fila.atleta_id ? (
                  <button type="button" className="antro-adm-btn antro-adm-btn--chico" onClick={() => setAbierto(fila.atleta_id)}>
                    Registrar mediciones
                  </button>
                ) : (
                  <span className="antro-adm-muted">Pendiente</span>
                )}
              </div>
              {abierto === fila.atleta_id && (
                <FormularioMediciones
                  medicionId={medicionId}
                  atleta={fila}
                  medicionesPorEje={medicion.mediciones_por_eje}
                  onCancelar={() => setAbierto(null)}
                  onGuardado={() => { setAbierto(null); setRecarga((n) => n + 1); }}
                />
              )}
            </article>
          ))}
        </div>
      )}
      {editable && pendientes === 0 && medicion.estado === 'programada' && (
        <p className="antro-adm-ok">Todos los convocados están registrados. Puedes marcar la medición como realizada desde la lista.</p>
      )}
      {puedeRegistrar && medicion.estado === 'realizada' && medicion.sin_medir?.length > 0 && (
        <ReprogramarMedicion key={medicion.id} medicion={medicion} onReprogramado={() => setRecarga((n) => n + 1)} />
      )}
    </section>
  );
}

/* ---------------- Sección 1: programar medición ---------------- */
function ProgramarMedicion({ subareas, puedeEditar, puedeRegistrar }) {
  const [filtros, setFiltros] = useState({ subarea: '', estado: '' });
  const [recarga, setRecarga] = useState(0);
  const [form, setForm] = useState(null);
  const [detalleId, setDetalleId] = useState(null);
  const [error, setError] = useState('');
  const [pendientes, setPendientes] = useState([]);
  // En celular los filtros van detrás del botón "Filtros" (en monitores siempre se ven).
  const [filtrosAbiertos, setFiltrosAbiertos] = useState(false);

  const params = useMemo(() => Object.fromEntries(Object.entries(filtros).filter(([, valor]) => valor)), [filtros]);
  const fetchPage = useMemo(() => (page) => CineantropometriaService.getMediciones({ ...params, page }), [params]);
  const lista = usePaginado(fetchPage, recarga);

  useEffect(() => {
    let activo = true;
    CineantropometriaService.getMediciones({ estado: 'programada' })
      .then((filas) => { if (activo) setPendientes(Array.isArray(filas) ? filas : []); })
      .catch(() => { if (activo) setPendientes([]); });
    return () => { activo = false; };
  }, [recarga]);

  const subareasPendientes = new Set(pendientes.map((fila) => String(fila.subarea)));
  const conflicto = form?.subarea && subareasPendientes.has(form.subarea);

  const programar = async (event) => {
    event.preventDefault();
    setError('');
    try {
      await CineantropometriaService.createMedicion(form);
      notificar('Medición programada correctamente.', { tipo: 'exito' });
      setForm(null);
      setRecarga((n) => n + 1);
    } catch (err) {
      setError(mensajeError(err, 'No se pudo programar la medición.'));
    }
  };

  const cambiarEstado = async (medicion, estado, pregunta) => {
    if (pregunta && !(await confirmar(pregunta, { titulo: 'Confirmar cambio' }))) return;
    setError('');
    try {
      await CineantropometriaService.updateMedicion(medicion.id, { estado });
      notificar(estado === 'cancelada' ? 'Medición cancelada.' : 'Medición marcada como realizada.', { tipo: 'exito' });
      setRecarga((n) => n + 1);
    } catch (err) {
      setError(mensajeError(err, 'No se pudo actualizar la medición.'));
    }
  };

  if (detalleId) {
    return <DetalleMedicion medicionId={detalleId} puedeRegistrar={puedeRegistrar} onVolver={() => { setDetalleId(null); setRecarga((n) => n + 1); }} />;
  }

  // Las mediciones de otras subáreas (las ve el suplente) solo se registran: programar, marcar realizada o
  // cancelar sigue siendo en las subáreas propias.
  const mias = new Set(subareas.map((subarea) => String(subarea.id)));
  const acciones = (medicion) => (
    <div className="antro-adm-fila-acciones">
      <button type="button" className="antro-adm-btn antro-adm-btn--chico" onClick={() => setDetalleId(medicion.id)}>
        {puedeRegistrar && medicion.estado !== 'cancelada' ? 'Registrar mediciones' : 'Ver atletas'}
      </button>
      {puedeEditar && medicion.estado === 'programada' && mias.has(String(medicion.subarea)) && (
        <>
          {/* Realizada sin ningún dato no tiene sentido: primero se registra al menos un atleta. */}
          <button
            type="button"
            className="antro-adm-btn antro-adm-btn--chico antro-adm-btn--ghost"
            onClick={() => cambiarEstado(medicion, 'realizada')}
            disabled={!medicion.evaluados}
            title={medicion.evaluados ? undefined : 'Registra al menos un atleta antes de marcarla realizada'}
          >
            Marcar realizada
          </button>
          <button
            type="button"
            className="antro-adm-btn antro-adm-btn--chico antro-adm-btn--peligro"
            onClick={() => cambiarEstado(medicion, 'cancelada', `¿Cancelar la medición de ${medicion.subarea_nombre} del ${formatFecha(medicion.fecha)}?`)}
          >
            Cancelar
          </button>
        </>
      )}
      {/* Reprogramar solo si alguien no se midió (y aún no tiene recuperación). */}
      {puedeEditar && medicion.estado === 'realizada' && medicion.por_reprogramar > 0 && mias.has(String(medicion.subarea)) && (
        <button type="button" className="antro-adm-btn antro-adm-btn--chico antro-adm-btn--ghost" onClick={() => setDetalleId(medicion.id)}>
          <CalendarClock size={15} aria-hidden="true" />
          Reprogramar
        </button>
      )}
    </div>
  );

  // Filtros: se pintan en la barra (monitores) y en el panel "Filtros" (celular).
  const controlesFiltro1 = (
    <>
        <select value={filtros.subarea} onChange={(event) => setFiltros({ ...filtros, subarea: event.target.value })} aria-label="Filtrar por subárea">
          <option value="">Todas las subáreas</option>
          {subareas.map((subarea) => <option key={subarea.id} value={String(subarea.id)}>{subarea.nombre}</option>)}
        </select>
        <select value={filtros.estado} onChange={(event) => setFiltros({ ...filtros, estado: event.target.value })} aria-label="Filtrar por estado">
          <option value="">Todos los estados</option>
          {ESTADOS.map(([valor, label]) => <option key={valor} value={valor}>{label}</option>)}
        </select>
    </>
  );

  return (
    <>
      <div className="antro-adm-toolbar">
        <button type="button" className="filtros-fab" onClick={() => setFiltrosAbiertos(true)}>
          <SlidersHorizontal size={18} aria-hidden="true" />Filtros
        </button>
        {filtrosAbiertos && createPortal(
          <div className="filtros-sheet" role="dialog" aria-modal="true" aria-label="Filtros">
            <header className="filtros-sheet__header">
              <h2>Filtros</h2>
              <button type="button" className="filtros-sheet__cerrar" onClick={() => setFiltrosAbiertos(false)} aria-label="Cerrar filtros">
                <X size={18} />
              </button>
            </header>
            <div className="filtros-sheet__body">
              {controlesFiltro1}
            </div>
            <footer className="filtros-sheet__footer">
              <button type="button" className="filtros-sheet__btn" onClick={() => setFiltrosAbiertos(false)}>Cerrar</button>
              <button type="button" className="filtros-sheet__btn filtros-sheet__btn--primario" onClick={() => setFiltrosAbiertos(false)}>Aplicar filtros</button>
            </footer>
          </div>,
          document.body,
        )}
        <div className="filtros-escritorio">{controlesFiltro1}</div>
        {puedeEditar && !form && (
          <button type="button" className="antro-adm-btn antro-adm-toolbar-derecha" onClick={() => setForm({ subarea: '', fecha: '', observaciones: '' })}>
            <Plus size={16} aria-hidden="true" />Programar medición
          </button>
        )}
      </div>

      {form && (
        <form className="antro-adm-panel" onSubmit={programar}>
          <h3>Programar medición</h3>
          <LeyendaRequeridos />
          <div className="antro-adm-form-grid">
            <label>
              <span>Subárea<Requerido /></span>
              <select value={form.subarea} onChange={(event) => setForm({ ...form, subarea: event.target.value })} required>
                <option value="">Selecciona una subárea</option>
                {subareas.map((subarea) => (
                  <option key={subarea.id} value={String(subarea.id)}>
                    {subarea.area?.nombre ? `${subarea.area.nombre} · ` : ''}{subarea.nombre}{subareasPendientes.has(String(subarea.id)) ? ' (ya programada)' : ''}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Fecha<Requerido /></span>
              <input type="date" value={form.fecha} min={hoyCaracas()} onChange={(event) => setForm({ ...form, fecha: event.target.value })} required />
            </label>
            <label className="antro-adm-form-ancho">
              <span>Observaciones (opcional)</span>
              <textarea rows={2} value={form.observaciones} onChange={(event) => setForm({ ...form, observaciones: event.target.value })} />
            </label>
          </div>
          {conflicto && <p className="antro-adm-error" role="alert">Esta subárea ya tiene una medición programada pendiente. Realízala o cancélala primero.</p>}
          <div className="antro-adm-acciones">
            <button type="button" className="antro-adm-btn antro-adm-btn--ghost" onClick={() => { setForm(null); setError(''); }}>Cancelar</button>
            <button type="submit" className="antro-adm-btn" disabled={conflicto}>Programar</button>
          </div>
        </form>
      )}

      {error && <p className="antro-adm-error" role="alert">{error}</p>}

      {lista.error ? (
        <p className="antro-adm-vacio antro-adm-error" role="alert">{lista.error}</p>
      ) : lista.cargando ? (
        <p className="antro-adm-vacio">Cargando mediciones...</p>
      ) : !lista.filas.length ? (
        <p className="antro-adm-vacio">No hay mediciones con esos filtros.</p>
      ) : (
        <div className="responsive-list">
          <div className="responsive-list__table antro-adm-tabla-wrap">
            <table className="antro-adm-tabla">
              <thead>
                <tr><th>Fecha</th><th>Subárea</th><th>Estado</th><th>Registrados</th><th>Acciones</th></tr>
              </thead>
              <tbody>
                {lista.filas.map((medicion) => (
                  <tr key={medicion.id}>
                    <td className="antro-adm-fuerte">{formatFecha(medicion.fecha)}</td>
                    <td>{medicion.subarea_nombre}{medicion.es_recuperacion && <small className="antro-adm-recuperacion">Recuperación</small>}</td>
                    <td><EstadoBadge estado={medicion.estado} label={medicion.estado_label} /></td>
                    <td>{medicion.evaluados}</td>
                    <td>{acciones(medicion)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="responsive-list__cards">
            <div className="antro-adm-cards">
              {lista.filas.map((medicion) => (
                <article className="antro-adm-card" key={medicion.id}>
                  <div className="antro-adm-card-head">
                    <h4>{medicion.subarea_nombre}{medicion.es_recuperacion && <small className="antro-adm-recuperacion">Recuperación</small>}</h4>
                    <EstadoBadge estado={medicion.estado} label={medicion.estado_label} />
                  </div>
                  <dl>
                    <div><dt>Fecha</dt><dd>{formatFecha(medicion.fecha)}</dd></div>
                    <div><dt>Registrados</dt><dd>{medicion.evaluados}</dd></div>
                  </dl>
                  {acciones(medicion)}
                </article>
              ))}
            </div>
          </div>
        </div>
      )}
      <Paginacion page={lista.page} total={lista.total} onChange={lista.setPage} />
    </>
  );
}

/* Diferencia de puntaje entre dos evaluaciones: ▲ sube, ▼ baja, = igual. */
function Diferencia({ valor }) {
  if (valor === 0) return <span className="antro-adm-dif">= 0.00</span>;
  const sube = valor > 0;
  return (
    <span className={`antro-adm-dif antro-adm-dif--${sube ? 'sube' : 'baja'}`}>
      {sube ? '▲ +' : '▼ −'}{Math.abs(valor).toFixed(2)}
    </span>
  );
}

/* ---------------- Comparar dos evaluaciones del atleta (por fecha) ---------------- */
function CompararEvaluaciones({ evaluaciones }) {
  // Por defecto: actual = la más reciente, anterior = la penúltima (la lista viene de la más nueva a la más vieja).
  const [eleccion, setEleccion] = useState({ actual: evaluaciones[0]?.id ?? null, anterior: evaluaciones[1]?.id ?? null });
  const [resultado, setResultado] = useState({ clave: '', data: null, error: '' });
  const clave = `${eleccion.actual}-${eleccion.anterior}`;
  const valida = evaluaciones.length >= 2 && eleccion.actual && eleccion.anterior && eleccion.actual !== eleccion.anterior;

  useEffect(() => {
    if (!valida) return undefined;
    let activo = true;
    CineantropometriaService.compareEvaluations(eleccion.actual, eleccion.anterior)
      .then((data) => { if (activo) setResultado({ clave, data, error: '' }); })
      .catch((error) => { if (activo) setResultado({ clave, data: null, error: mensajeError(error, 'No se pudo comparar las evaluaciones.') }); });
    return () => { activo = false; };
  }, [valida, clave, eleccion.actual, eleccion.anterior]);

  if (evaluaciones.length < 2) {
    return (
      <section className="antro-adm-comparar">
        <h4 className="antro-adm-subtitulo">Comparar evaluaciones</h4>
        <p className="antro-adm-vacio">Se necesitan al menos dos evaluaciones para comparar.</p>
      </section>
    );
  }

  const etiqueta = (evaluacion) => `${formatFecha(evaluacion.fecha)} · ${evaluacion.subarea}`;
  const fechaDe = (id) => formatFecha(evaluaciones.find((evaluacion) => evaluacion.id === id)?.fecha);
  const listo = resultado.clave === clave;
  const filas = listo && resultado.data ? resultado.data.comparison : [];
  const radar = filas.map((fila) => ({ label: fila.axis, actual: fila.current_score, anterior: fila.previous_score }));
  const nombreActual = `Actual (${fechaDe(eleccion.actual)})`;
  const nombreAnterior = `Anterior (${fechaDe(eleccion.anterior)})`;

  return (
    <section className="antro-adm-comparar">
      <h4 className="antro-adm-subtitulo">Comparar evaluaciones</h4>
      <div className="antro-adm-comparar-selects">
        <label>
          Evaluación actual
          <select
            value={eleccion.actual ?? ''}
            onChange={(e) => setEleccion((previa) => ({ ...previa, actual: Number(e.target.value) }))}
          >
            {evaluaciones.map((evaluacion) => (
              <option key={evaluacion.id} value={evaluacion.id} disabled={evaluacion.id === eleccion.anterior}>{etiqueta(evaluacion)}</option>
            ))}
          </select>
        </label>
        <label>
          Evaluación anterior
          <select
            value={eleccion.anterior ?? ''}
            onChange={(e) => setEleccion((previa) => ({ ...previa, anterior: Number(e.target.value) }))}
          >
            {evaluaciones.map((evaluacion) => (
              <option key={evaluacion.id} value={evaluacion.id} disabled={evaluacion.id === eleccion.actual}>{etiqueta(evaluacion)}</option>
            ))}
          </select>
        </label>
      </div>

      {!listo ? (
        <p className="antro-adm-vacio">Comparando...</p>
      ) : resultado.error ? (
        <p className="antro-adm-vacio antro-adm-error" role="alert">{resultado.error}</p>
      ) : (
        <div className="antro-adm-comparar-grid">
          <div className="antro-adm-radar" role="img" aria-label={`Comparación de 6 ejes: ${filas.map((f) => `${f.axis} ${f.previous_score} a ${f.current_score}`).join(', ')}`}>
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={radar} outerRadius="68%">
                <PolarGrid stroke="var(--border-main)" />
                <PolarAngleAxis dataKey="label" tick={{ fill: 'var(--text-main)', fontSize: 11 }} />
                <PolarRadiusAxis domain={[0, 100]} tick={{ fill: 'var(--text-muted)', fontSize: 9 }} axisLine={false} />
                <Radar name={nombreAnterior} dataKey="anterior" stroke="var(--text-muted)" fill="var(--text-muted)" fillOpacity={0.1} strokeWidth={2} strokeDasharray="4 4" />
                <Radar name={nombreActual} dataKey="actual" stroke="var(--accent-card)" fill="var(--accent-card)" fillOpacity={0.25} strokeWidth={2} dot={{ r: 3, fill: 'var(--accent-card)' }} />
                <Tooltip
                  formatter={(valor, nombre) => [`${valor} pts`, nombre]}
                  contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border-main)', borderRadius: 8, color: 'var(--text-main)' }}
                  labelStyle={{ color: 'var(--text-main)' }}
                />
                <Legend wrapperStyle={{ fontSize: 12, color: 'var(--text-muted)' }} />
              </RadarChart>
            </ResponsiveContainer>
          </div>

          <div className="responsive-list">
            <div className="responsive-list__table antro-adm-tabla-wrap">
              <table className="antro-adm-tabla">
                <thead>
                  <tr><th>Eje</th><th>Puntaje anterior</th><th>Puntaje actual</th><th>Diferencia</th></tr>
                </thead>
                <tbody>
                  {filas.map((fila) => (
                    <tr key={fila.axis}>
                      <td className="antro-adm-fuerte">{fila.axis}</td>
                      <td>{fila.previous_score.toFixed(2)}</td>
                      <td>{fila.current_score.toFixed(2)}</td>
                      <td><Diferencia valor={fila.difference} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="responsive-list__cards">
              <div className="antro-adm-cards">
                {filas.map((fila) => (
                  <article className="antro-adm-card" key={fila.axis}>
                    <div className="antro-adm-card-head">
                      <h4>{fila.axis}</h4>
                      <Diferencia valor={fila.difference} />
                    </div>
                    <dl>
                      <div><dt>Anterior</dt><dd>{fila.previous_score.toFixed(2)}</dd></div>
                      <div><dt>Actual</dt><dd>{fila.current_score.toFixed(2)}</dd></div>
                    </dl>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

/* ---------------- Historial de un atleta ---------------- */
function HistorialAtleta({ atletaId, onVolver }) {
  const [estado, setEstado] = useState({ id: null, data: null, error: '' });

  useEffect(() => {
    let activo = true;
    CineantropometriaService.getHistorialAtleta(atletaId)
      .then((data) => { if (activo) setEstado({ id: atletaId, data, error: '' }); })
      .catch((error) => { if (activo) setEstado({ id: atletaId, data: null, error: mensajeError(error, 'No se pudo cargar el historial.') }); });
    return () => { activo = false; };
  }, [atletaId]);

  if (estado.id !== atletaId) return <p className="antro-adm-vacio">Cargando historial...</p>;
  if (estado.error) return <p className="antro-adm-vacio antro-adm-error" role="alert">{estado.error}</p>;

  const { atleta, evaluaciones, mediciones_por_eje: medicionesPorEje } = estado.data;
  const ultima = evaluaciones[0];

  return (
    <section className="antro-adm-panel">
      <button type="button" className="antro-adm-btn antro-adm-btn--ghost antro-adm-volver" onClick={onVolver}>
        <ArrowLeft size={16} aria-hidden="true" />Volver a los datos
      </button>
      <div className="antro-adm-detalle-head">
        <div>
          <h3>{atleta.nombre} {atleta.apellido}</h3>
          <p>Cédula {atleta.cedula} · {atleta.edad} años · {atleta.categoria || 'Sin categoría'} · {evaluaciones.length} evaluaciones</p>
        </div>
      </div>

      {!ultima ? (
        <p className="antro-adm-vacio">El atleta no tiene evaluaciones registradas.</p>
      ) : (
        <>
          <div className="antro-adm-resumen">
            <div><strong>{numero(ultima.altura_cm, ' cm')}</strong><span>Altura</span></div>
            <div><strong>{numero(ultima.peso_kg, ' kg')}</strong><span>Peso</span></div>
            <div><strong>{formatFecha(ultima.fecha)}</strong><span>Última evaluación</span></div>
          </div>
          <RadarEjes ejes={ultima.ejes} />
          <div className="antro-adm-mediciones">
            {EJES.map(([eje, label]) => (
              <article key={eje}>
                <header><strong>{label}</strong><span>{numero(ultima.ejes?.[eje])} pts</span></header>
                {(medicionesPorEje[eje]?.campos || []).map(([campo, nombre, unidad]) => (
                  <p key={campo}><span>{nombre}</span><b>{numero(ultima.mediciones?.[eje]?.[campo], ` ${unidad}`)}</b></p>
                ))}
              </article>
            ))}
          </div>

          <CompararEvaluaciones key={atleta.id} evaluaciones={evaluaciones} />

          <h4 className="antro-adm-subtitulo">Historial de evaluaciones</h4>
          <div className="responsive-list">
            <div className="responsive-list__table antro-adm-tabla-wrap">
              <table className="antro-adm-tabla">
                <thead>
                  <tr><th>Fecha</th><th>Subárea</th><th>Altura</th><th>Peso</th>{EJES.map(([eje, label]) => <th key={eje}>{label}</th>)}</tr>
                </thead>
                <tbody>
                  {evaluaciones.map((evaluacion) => (
                    <tr key={evaluacion.id}>
                      <td className="antro-adm-fuerte">{formatFecha(evaluacion.fecha)}</td>
                      <td>{evaluacion.subarea}</td>
                      <td>{numero(evaluacion.altura_cm, ' cm')}</td>
                      <td>{numero(evaluacion.peso_kg, ' kg')}</td>
                      {EJES.map(([eje]) => <td key={eje}>{numero(evaluacion.ejes?.[eje])}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="responsive-list__cards">
              <div className="antro-adm-cards">
                {evaluaciones.map((evaluacion) => (
                  <article className="antro-adm-card" key={evaluacion.id}>
                    <div className="antro-adm-card-head">
                      <h4>{formatFecha(evaluacion.fecha)}</h4>
                      <span className="antro-adm-muted">{evaluacion.subarea}</span>
                    </div>
                    <dl>
                      <div><dt>Altura</dt><dd>{numero(evaluacion.altura_cm, ' cm')}</dd></div>
                      <div><dt>Peso</dt><dd>{numero(evaluacion.peso_kg, ' kg')}</dd></div>
                    </dl>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
}

/* ---------------- Sección 2: datos registrados ---------------- */
function DatosRegistrados({ subareas }) {
  const [inputBuscar, setInputBuscar] = useState('');
  const [filtros, setFiltros] = useState({ buscar: '', subarea: '', desde: '', hasta: '' });
  const [atletaId, setAtletaId] = useState(null);
  // En celular los filtros van detrás del botón "Filtros" (en monitores siempre se ven).
  const [filtrosAbiertos, setFiltrosAbiertos] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setFiltros((prev) => (prev.buscar === inputBuscar.trim() ? prev : { ...prev, buscar: inputBuscar.trim() })), 400);
    return () => clearTimeout(t);
  }, [inputBuscar]);

  const params = useMemo(() => Object.fromEntries(Object.entries(filtros).filter(([, valor]) => valor)), [filtros]);
  // Un atleta por fila (sin repetir), con su última medición; la exportación lleva todas las mediciones.
  const fetchPage = useMemo(() => (page) => CineantropometriaService.getDatos({ ...params, por_atleta: 1, page }), [params]);
  const lista = usePaginado(fetchPage);

  const exportar = async (formato) => {
    const filas = await CineantropometriaService.getDatos(params);
    const secciones = [{
      title: 'Antropometría',
      columns: [
        { key: 'fecha', label: 'Fecha', exportValue: (fila) => formatFecha(fila.fecha) },
        { key: 'nombre', label: 'Nombre' },
        { key: 'apellido', label: 'Apellido' },
        { key: 'cedula', label: 'Cédula' },
        { key: 'categoria', label: 'Categoría' },
        { key: 'subarea', label: 'Subárea' },
        { key: 'altura_cm', label: 'Altura (cm)' },
        { key: 'peso_kg', label: 'Peso (kg)' },
        ...EJES.map(([eje, label]) => ({ key: eje, label, exportValue: (fila) => fila.ejes?.[eje] ?? '—' })),
      ],
      rows: Array.isArray(filas) ? filas : [],
    }];
    if (formato === 'excel') exportToExcel('antropometria', secciones);
    else exportToPdf('antropometria', 'Datos de antropometría', secciones);
  };

  if (atletaId) return <HistorialAtleta atletaId={atletaId} onVolver={() => setAtletaId(null)} />;

  // Filtros: se pintan en la barra (monitores) y en el panel "Filtros" (celular).
  const controlesFiltro2 = (
    <>
        <input
          type="search"
          className="antro-adm-buscar"
          placeholder="Buscar atleta por nombre o cédula..."
          value={inputBuscar}
          onChange={(event) => setInputBuscar(event.target.value)}
          aria-label="Buscar atleta"
        />
        <select value={filtros.subarea} onChange={(event) => setFiltros({ ...filtros, subarea: event.target.value })} aria-label="Filtrar por subárea">
          <option value="">Todas las subáreas</option>
          {subareas.map((subarea) => <option key={subarea.id} value={String(subarea.id)}>{subarea.nombre}</option>)}
        </select>
        <label className="antro-adm-fecha">
          <span>Desde</span>
          <input type="date" value={filtros.desde} max={filtros.hasta || undefined} onChange={(event) => setFiltros({ ...filtros, desde: event.target.value })} />
        </label>
        <label className="antro-adm-fecha">
          <span>Hasta</span>
          <input type="date" value={filtros.hasta} min={filtros.desde || undefined} onChange={(event) => setFiltros({ ...filtros, hasta: event.target.value })} />
        </label>
    </>
  );

  return (
    <>
      <div className="antro-adm-toolbar">
        <button type="button" className="filtros-fab" onClick={() => setFiltrosAbiertos(true)}>
          <SlidersHorizontal size={18} aria-hidden="true" />Filtros
        </button>
        {filtrosAbiertos && createPortal(
          <div className="filtros-sheet" role="dialog" aria-modal="true" aria-label="Filtros">
            <header className="filtros-sheet__header">
              <h2>Filtros</h2>
              <button type="button" className="filtros-sheet__cerrar" onClick={() => setFiltrosAbiertos(false)} aria-label="Cerrar filtros">
                <X size={18} />
              </button>
            </header>
            <div className="filtros-sheet__body">
              {controlesFiltro2}
            </div>
            <footer className="filtros-sheet__footer">
              <button type="button" className="filtros-sheet__btn" onClick={() => setFiltrosAbiertos(false)}>Cerrar</button>
              <button type="button" className="filtros-sheet__btn filtros-sheet__btn--primario" onClick={() => setFiltrosAbiertos(false)}>Aplicar filtros</button>
            </footer>
          </div>,
          document.body,
        )}
        <div className="filtros-escritorio">{controlesFiltro2}</div>
        <div className="antro-adm-toolbar-derecha antro-adm-fila-acciones">
          <button type="button" className="antro-adm-btn antro-adm-btn--ghost" onClick={() => exportar('excel')}>Excel</button>
          <button type="button" className="antro-adm-btn antro-adm-btn--ghost" onClick={() => exportar('pdf')}>PDF</button>
        </div>
      </div>

      {/* Paginación arriba de la lista (para no bajar hasta el final) y también al final. */}
      <Paginacion page={lista.page} total={lista.total} onChange={lista.setPage} />
      {lista.error ? (
        <p className="antro-adm-vacio antro-adm-error" role="alert">{lista.error}</p>
      ) : lista.cargando ? (
        <p className="antro-adm-vacio">Cargando datos...</p>
      ) : !lista.filas.length ? (
        <p className="antro-adm-vacio">No hay atletas con esos filtros.</p>
      ) : (
        <div className="responsive-list">
          <div className="responsive-list__table antro-adm-tabla-wrap">
            <table className="antro-adm-tabla">
              <thead>
                <tr><th>Atleta</th><th>Cédula</th><th>Categoría</th><th>Subárea</th><th>Última medición</th><th>Altura</th><th>Peso</th><th>Mediciones</th><th>Acciones</th></tr>
              </thead>
              <tbody>
                {lista.filas.map((fila) => (
                  <tr key={fila.atleta_id}>
                    <td className="antro-adm-fuerte">{fila.nombre} {fila.apellido}</td>
                    <td>{fila.cedula}</td>
                    <td>{fila.categoria || '—'}</td>
                    <td>{fila.subarea}</td>
                    <td>{fila.fecha ? formatFecha(fila.fecha) : 'Sin medición'}</td>
                    <td>{numero(fila.altura_cm, ' cm')}</td>
                    <td>{numero(fila.peso_kg, ' kg')}</td>
                    <td>{fila.evaluaciones}</td>
                    <td>
                      <button type="button" className="antro-adm-btn antro-adm-btn--chico" disabled={!fila.evaluaciones} onClick={() => setAtletaId(fila.atleta_id)}>Ver historial</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="responsive-list__cards">
            <div className="antro-adm-cards">
              {lista.filas.map((fila) => (
                <article className="antro-adm-card" key={fila.atleta_id}>
                  <div className="antro-adm-card-head">
                    <h4>{fila.nombre} {fila.apellido}</h4>
                    <span className="antro-adm-muted">{fila.fecha ? formatFecha(fila.fecha) : 'Sin medición'}</span>
                  </div>
                  <dl>
                    <div><dt>Cédula</dt><dd>{fila.cedula}</dd></div>
                    <div><dt>Subárea</dt><dd>{fila.subarea} · {fila.categoria || 'Sin categoría'}</dd></div>
                    <div><dt>Altura / Peso</dt><dd>{numero(fila.altura_cm, ' cm')} · {numero(fila.peso_kg, ' kg')}</dd></div>
                    <div><dt>Mediciones</dt><dd>{fila.evaluaciones}</dd></div>
                  </dl>
                  <button type="button" className="antro-adm-btn antro-adm-btn--chico" disabled={!fila.evaluaciones} onClick={() => setAtletaId(fila.atleta_id)}>Ver historial</button>
                </article>
              ))}
            </div>
          </div>
        </div>
      )}
      <Paginacion page={lista.page} total={lista.total} onChange={lista.setPage} />
    </>
  );
}

/* ---------------- Vista principal (entrenador) ---------------- */
// El entrenador programa la medición, registra los datos de cada atleta y los consulta,
// siempre en las subáreas en las que está habilitado (el backend lo verifica).
const SECCIONES = {
  programar: {
    titulo: 'Mediciones cineantropométricas',
  },
  datos: {
    titulo: 'Análisis',
    descripcion: 'Tus atletas, cada uno una vez, con su última medición. Abre su historial para ver cómo se desarrolla.',
  },
};

export default function MedicionesTrainer({ seccion = 'programar' }) {
  const [subareas, setSubareas] = useState({ filas: [], error: '' });

  useEffect(() => {
    let activo = true;
    UserService.getMySubareas()
      .then((filas) => {
        if (!activo) return;
        // mis-subareas devuelve las habilitaciones: se toma el detalle de cada subárea.
        const lista = (Array.isArray(filas) ? filas : []).map((fila) => fila.subarea_detalle || { id: fila.subarea, nombre: '' });
        setSubareas({ filas: lista, error: '' });
      })
      .catch((error) => { if (activo) setSubareas({ filas: [], error: mensajeError(error, 'No se pudieron cargar tus subáreas.') }); });
    return () => { activo = false; };
  }, []);

  const actual = SECCIONES[seccion] || SECCIONES.programar;

  return (
    <div className="antro-adm">
      <header className="antro-adm-header">
        <h2>{actual.titulo}</h2>
        {actual.descripcion && <p>{actual.descripcion}</p>}
      </header>
      {subareas.error && <p className="antro-adm-error" role="alert">{subareas.error}</p>}
      {seccion === 'datos' ? (
        <DatosRegistrados subareas={subareas.filas} />
      ) : (
        <ProgramarMedicion
          subareas={subareas.filas}
          puedeEditar
          puedeRegistrar
        />
      )}
    </div>
  );
}
