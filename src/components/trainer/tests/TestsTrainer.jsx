import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Ban, CalendarClock, ClipboardPen, Eye, Pencil, PencilLine, Plus, SlidersHorizontal, X } from 'lucide-react';
import TestService from '../../../api/services/Testservice';
import UserService from '../../../api/services/Userservice';
import { useApplicationPermissions } from '../../../context/ApplicationPermissionsContext';
import '../../../styles/components/trainer/TestsTrainer.css';
import { notificar } from '../../../utils/notificar';
import { Requerido, LeyendaRequeridos } from '../../layout/CamposRequeridos';
import { confirmar } from '../../../utils/confirmar';
import { llevarAlFormulario } from '../../../utils/llevarAlFormulario';

// Hoy en hora de Caracas: las fechas que se programan son desde hoy en adelante.
// Icono del botón principal de cada test, según lo que hace.
const iconoPlanilla = (texto) => {
  if (texto === 'Ver resultados') return <Eye size={15} aria-hidden="true" />;
  if (texto === 'Rectificar') return <PencilLine size={15} aria-hidden="true" />;
  return <ClipboardPen size={15} aria-hidden="true" />;
};
const hoyCaracas = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Caracas' });

const PAGE_SIZE = 15;

// Un test finalizado se puede corregir (permiso corregir_resultados_test) hasta una semana después de su fecha.
const DIAS_PARA_CORREGIR = 7;
const diasDesde = (fecha) => Math.round((new Date(hoyCaracas()) - new Date(fecha)) / 86400000);
const sePuedeCorregir = (test) => test.estado === 'realizado' && diasDesde(test.fecha) <= DIAS_PARA_CORREGIR;

const UNIDADES = [
  ['s', 'Segundos (s)'],
  ['min', 'Minutos (min)'],
  ['m', 'Metros (m)'],
  ['cm', 'Centímetros (cm)'],
  ['kg', 'Kilogramos (kg)'],
  ['rep', 'Repeticiones'],
  ['pts', 'Puntos'],
];

// Vencido: programado y ya pasó su fecha sin finalizarse (aún se cargan resultados, se finaliza o se cancela).
const ESTADOS = [
  ['programado', 'Programado'],
  ['vencido', 'Vencido'],
  ['realizado', 'Realizado'],
  ['cancelado', 'Cancelado'],
];

const formatFecha = (iso) => {
  if (!iso) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
};

const conUnidad = (valor, unidad) => (valor === null || valor === undefined ? '—' : `${valor} ${unidad}`);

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
    <div className="tests-ent-paginacion">
      <button type="button" onClick={() => onChange(page - 1)} disabled={page <= 1}>← Anterior</button>
      <span>Página {page} de {paginas}</span>
      <button type="button" onClick={() => onChange(page + 1)} disabled={page >= paginas}>Siguiente →</button>
    </div>
  );
}

function EstadoBadge({ test }) {
  const estado = test.vencido ? 'vencido' : test.estado;
  return <span className={`tests-ent-estado tests-ent-estado--${estado}`}>{test.estado_label}</span>;
}

/* ---------------- Planilla de toma: cada fila se guarda al momento ---------------- */
const filaVacia = { valor: '', ausente: false, observacion: '' };

const valoresDeFila = (fila) => ({
  valor: fila.valor === null || fila.valor === undefined ? '' : String(fila.valor),
  ausente: Boolean(fila.ausente),
  observacion: fila.observacion || '',
});

const mismaFila = (a, b) => a.valor === b.valor && a.ausente === b.ausente && a.observacion === b.observacion;

// Límites de la prueba: de 0 a su valor máximo y con sus decimales ('' si el valor sirve).
const errorDeLimites = (valor, test) => {
  if (valor === '') return '';
  const numero = Number(valor);
  if (!Number.isFinite(numero)) return 'Escribe un número.';
  if (numero < 0) return 'No puede ser negativo.';
  if (numero > Number(test.prueba_valor_maximo)) return `Máximo ${Number(test.prueba_valor_maximo)} ${test.prueba_unidad}.`;
  const decimales = (String(valor).split('.')[1] || '').replace(/0+$/, '').length;
  if (decimales > test.prueba_decimales) {
    return test.prueba_decimales === 0 ? 'Debe ser un número entero.' : `Hasta ${test.prueba_decimales} decimales.`;
  }
  return '';
};
const pasoDe = (decimales) => (decimales === 0 ? '1' : decimales === 1 ? '0.1' : '0.01');

function PlanillaTest({ testId, onVolver }) {
  const [detalle, setDetalle] = useState({ id: null, data: null, error: '' });
  const [valores, setValores] = useState({});
  const [guardados, setGuardados] = useState({});
  const [estadoFila, setEstadoFila] = useState({});
  const [finalizando, setFinalizando] = useState(false);
  const [mensaje, setMensaje] = useState({ tipo: '', texto: '' });
  const [recarga, setRecarga] = useState(0);
  // Lo último guardado en el servidor (al día, sin esperar al render) y los guardados en curso por atleta:
  // "Finalizar" espera a que terminen antes de contar quién falta (si no, el test se cerraba antes de
  // que llegara el último resultado y el servidor lo rechazaba).
  const guardadosRef = useRef({});
  const pendientes = useRef(new Map());

  useEffect(() => {
    let activo = true;
    TestService.getTest(testId)
      .then((data) => {
        if (!activo) return;
        const iniciales = Object.fromEntries(data.convocados.map((fila) => [fila.atleta_id, valoresDeFila(fila)]));
        setDetalle({ id: testId, data, error: '' });
        setValores(iniciales);
        setGuardados(iniciales);
        guardadosRef.current = iniciales;
        setEstadoFila({});
      })
      .catch((error) => { if (activo) setDetalle({ id: testId, data: null, error: mensajeError(error, 'No se pudo cargar el test.') }); });
    return () => { activo = false; };
  }, [testId, recarga]);

  if (detalle.id !== testId) return <p className="tests-ent-vacio">Cargando planilla...</p>;
  if (detalle.error) return <p className="tests-ent-vacio tests-ent-error" role="alert">{detalle.error}</p>;

  const test = detalle.data;
  // Qué puede hacer lo dice el servidor: el dueño con sus permisos, o un suplente (suplir_entrenador) que carga
  // los resultados cuando falta el responsable. Los tests de otro entrenador, sin suplencia, solo se consultan.
  const registra = Boolean(test.puede_registrar);
  const suplente = registra && !test.es_propio;
  const corrigiendo = Boolean(test.puede_corregir) && sePuedeCorregir(test);
  // Los resultados se cargan desde el día programado (antes, el sistema lo rechaza).
  const antesDeSuDia = test.estado === 'programado' && test.fecha > hoyCaracas();
  const editable = (test.estado === 'programado' && !antesDeSuDia && registra) || corrigiendo;
  // Test finalizado: solo los atletas con recuperación pendiente, desde su fecha, se cargan aquí.
  const recuperaHoy = (fila) => registra && test.estado === 'realizado' && fila.recuperacion_pendiente
    && fila.fecha_recuperacion <= hoyCaracas();
  const editableFila = (fila) => editable || recuperaHoy(fila);
  const columnaEstado = editable || test.convocados.some(recuperaHoy);
  const actualDe = (atletaId) => valores[atletaId] || filaVacia;

  // Guarda una fila; devuelve true si quedó guardada (o no había cambios) y false si hubo error.
  const guardarFilaAhora = async (atletaId, fila) => {
    const guardadaAntes = guardadosRef.current[atletaId];
    if (guardadaAntes && mismaFila(guardadaAntes, fila)) return true;
    const errorLimite = fila.ausente ? '' : errorDeLimites(fila.valor, test);
    if (errorLimite) {
      setEstadoFila((prev) => ({ ...prev, [atletaId]: { tipo: 'error', texto: errorLimite } }));
      return false;
    }
    setEstadoFila((prev) => ({ ...prev, [atletaId]: { tipo: 'guardando', texto: 'Guardando...' } }));
    try {
      const guardada = await TestService.saveResultadoAtleta(testId, atletaId, {
        valor: fila.ausente ? null : fila.valor,
        ausente: fila.ausente,
        observacion: fila.observacion,
      });
      guardadosRef.current = { ...guardadosRef.current, [atletaId]: valoresDeFila(guardada) };
      setGuardados(guardadosRef.current);
      setEstadoFila((prev) => ({ ...prev, [atletaId]: { tipo: 'ok', texto: 'Guardado' } }));
      return true;
    } catch (error) {
      setEstadoFila((prev) => ({ ...prev, [atletaId]: { tipo: 'error', texto: mensajeError(error, 'No se guardó') } }));
      return false;
    }
  };

  // Los guardados de un mismo atleta van en fila (uno detrás del otro), y quedan anotados como pendientes.
  const guardarFila = (atletaId, fila) => {
    const anterior = pendientes.current.get(atletaId) || Promise.resolve(true);
    const tarea = anterior.then(() => guardarFilaAhora(atletaId, fila));
    pendientes.current.set(atletaId, tarea);
    tarea.finally(() => {
      if (pendientes.current.get(atletaId) === tarea) pendientes.current.delete(atletaId);
    });
    return tarea;
  };

  const cambiar = (atletaId, campo, valor) => {
    setValores((prev) => ({ ...prev, [atletaId]: { ...actualDe(atletaId), [campo]: valor } }));
  };

  // El check de ausente se guarda al marcarlo; el resultado y la observación al salir del campo.
  const cambiarAusente = (atletaId, ausente) => {
    const fila = { ...actualDe(atletaId), ausente, valor: ausente ? '' : actualDe(atletaId).valor };
    setValores((prev) => ({ ...prev, [atletaId]: fila }));
    guardarFila(atletaId, fila);
  };

  const sinResultado = test.convocados.filter((fila) => {
    const guardada = guardados[fila.atleta_id] || filaVacia;
    return !guardada.ausente && guardada.valor === '';
  }).length;

  const finalizar = async () => {
    setFinalizando(true);
    setMensaje({ tipo: '', texto: '' });
    // Primero se guarda lo escrito (el clic en Finalizar llega antes de que termine de guardarse el último
    // resultado) y se espera a los guardados en curso; recién entonces se cuenta quién falta.
    const filasEditables = test.convocados.filter(editableFila);
    const guardadas = await Promise.all(
      filasEditables.map((fila) => guardarFila(fila.atleta_id, actualDe(fila.atleta_id))),
    );
    if (guardadas.includes(false)) {
      setFinalizando(false);
      setMensaje({ tipo: 'error', texto: 'Hay resultados que no se pudieron guardar (en rojo). Corrígelos antes de finalizar.' });
      return;
    }
    const faltan = test.convocados.filter((fila) => {
      const guardada = guardadosRef.current[fila.atleta_id] || filaVacia;
      return !guardada.ausente && guardada.valor === '';
    }).length;
    const aviso = faltan
      ? `Hay ${faltan} atleta(s) sin resultado ni marcados como ausentes. ¿Finalizar el test de todas formas?`
      : '¿Finalizar el test? Después solo se podrán corregir los resultados con el permiso de corregir resultados, hasta una semana después de su fecha.';
    if (!(await confirmar(aviso, { titulo: 'Finalizar test', textoAceptar: 'Finalizar', peligro: Boolean(faltan) }))) {
      setFinalizando(false);
      return;
    }
    try {
      await TestService.finalizarTest(testId);
      setMensaje({ tipo: 'ok', texto: 'Test finalizado.' });
      setRecarga((n) => n + 1);
    } catch (error) {
      setMensaje({ tipo: 'error', texto: mensajeError(error, 'No se pudo finalizar el test.') });
    } finally {
      setFinalizando(false);
    }
  };

  const estadoDe = (atletaId) => {
    const estado = estadoFila[atletaId];
    if (!estado) return null;
    return <span className={`tests-ent-fila-estado tests-ent-fila-estado--${estado.tipo}`} role={estado.tipo === 'error' ? 'alert' : 'status'}>{estado.texto}</span>;
  };

  return (
    <section className="tests-ent-panel">
      <button type="button" className="tests-ent-btn tests-ent-btn--ghost" onClick={onVolver}>
        <ArrowLeft size={16} aria-hidden="true" />Volver a mis tests
      </button>
      <div className="tests-ent-detalle-head">
        <div>
          <h3>{test.prueba_nombre}</h3>
          <p>{test.area_nombre} · {test.subarea_nombre} · {formatFecha(test.fecha)} · unidad: {test.prueba_unidad} · resultado de 0 a {Number(test.prueba_valor_maximo)}</p>
        </div>
        <EstadoBadge test={test} />
      </div>

      {suplente && (
        <p className="tests-ent-aviso" role="status">
          Estás cargando como suplente: este test es de {test.entrenador_nombre || 'otro entrenador'}. Queda registrado quién cargó cada resultado.
        </p>
      )}

      {test.vencido && registra && (
        <p className="tests-ent-aviso" role="status">
          Este test está vencido: pasó su fecha ({formatFecha(test.fecha)}) y no se finalizó. Carga los resultados y finalízalo.
        </p>
      )}

      {registra && antesDeSuDia && (
        <p className="tests-ent-aviso" role="status">
          Todavía no es el día programado: este test es el {formatFecha(test.fecha)}. Los resultados se cargan desde ese día.
        </p>
      )}

      {corrigiendo && (
        <p className="tests-ent-progreso">
          Estás corrigiendo un test finalizado: cada cambio se guarda solo y queda en la auditoría.
          {' '}Se puede corregir hasta una semana después de la fecha del test.
        </p>
      )}

      {!editable && test.convocados.some(recuperaHoy) && (
        <p className="tests-ent-progreso">
          Recuperación: carga aquí el resultado de los atletas reprogramados. Cada fila se guarda sola.
        </p>
      )}

      {editable && !corrigiendo && (
        <p className="tests-ent-progreso">
          Cada fila se guarda sola: el resultado y la observación al salir del campo, y "Ausente" al marcarlo.
          {' '}Faltan {sinResultado} de {test.convocados.length} atletas.
        </p>
      )}

      {!test.convocados.length ? (
        <p className="tests-ent-vacio">Este test no tiene atletas.</p>
      ) : (
        <div className="responsive-list">
          <div className="responsive-list__table tests-ent-tabla-wrap">
            <table className="tests-ent-tabla">
              <thead>
                <tr><th>Atleta</th><th>Cédula</th><th>Categoría</th><th>Resultado ({test.prueba_unidad})</th><th>Ausente</th><th>Observación</th>{columnaEstado && <th>Estado</th>}</tr>
              </thead>
              <tbody>
                {test.convocados.map((fila) => {
                  const actual = actualDe(fila.atleta_id);
                  return (
                    <tr key={fila.atleta_id}>
                      <td className="tests-ent-fuerte">
                        {fila.nombre} {fila.apellido}
                        {fila.fecha_recuperacion && (
                          <small className="tests-ent-muted"> · Recuperación {formatFecha(fila.fecha_recuperacion)}{fila.recuperacion_pendiente ? '' : ' (presentó)'}</small>
                        )}
                      </td>
                      <td>{fila.cedula}</td>
                      <td>{fila.categoria || '—'}</td>
                      <td>
                        {editableFila(fila) ? (
                          <input
                            type="number" min="0" max={test.prueba_valor_maximo} step={pasoDe(test.prueba_decimales)} inputMode="decimal"
                            className="tests-ent-input-valor"
                            value={actual.ausente ? '' : actual.valor}
                            disabled={actual.ausente}
                            onChange={(event) => cambiar(fila.atleta_id, 'valor', event.target.value)}
                            onBlur={() => guardarFila(fila.atleta_id, actual)}
                            aria-label={`Resultado de ${fila.nombre} ${fila.apellido}`}
                          />
                        ) : (fila.ausente ? 'Ausente' : conUnidad(fila.valor, test.prueba_unidad))}
                      </td>
                      <td>
                        <input
                          type="checkbox"
                          checked={actual.ausente}
                          disabled={!editableFila(fila)}
                          onChange={(event) => cambiarAusente(fila.atleta_id, event.target.checked)}
                          aria-label={`${fila.nombre} ${fila.apellido} ausente`}
                        />
                      </td>
                      <td>
                        {editableFila(fila) ? (
                          <input
                            type="text" className="tests-ent-input-obs"
                            value={actual.observacion}
                            onChange={(event) => cambiar(fila.atleta_id, 'observacion', event.target.value)}
                            onBlur={() => guardarFila(fila.atleta_id, actual)}
                            aria-label={`Observación de ${fila.nombre} ${fila.apellido}`}
                          />
                        ) : observacionDe(fila)}
                      </td>
                      {columnaEstado && <td>{editableFila(fila) && estadoDe(fila.atleta_id)}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="responsive-list__cards">
            <div className="tests-ent-cards">
              {test.convocados.map((fila) => {
                const actual = actualDe(fila.atleta_id);
                return (
                  <article className="tests-ent-card" key={fila.atleta_id}>
                    <div className="tests-ent-card-head">
                      <h4>{fila.nombre} {fila.apellido}</h4>
                      {editableFila(fila) && estadoDe(fila.atleta_id)}
                    </div>
                    <p className="tests-ent-card-sub">
                      Cédula {fila.cedula} · {fila.categoria || 'Sin categoría'}
                      {fila.fecha_recuperacion && ` · Recuperación ${formatFecha(fila.fecha_recuperacion)}${fila.recuperacion_pendiente ? '' : ' (presentó)'}`}
                    </p>
                    {editableFila(fila) ? (
                      <div className="tests-ent-card-campos">
                        <label>
                          <span>Resultado ({test.prueba_unidad})</span>
                          <input
                            type="number" min="0" max={test.prueba_valor_maximo} step={pasoDe(test.prueba_decimales)} inputMode="decimal"
                            value={actual.ausente ? '' : actual.valor}
                            disabled={actual.ausente}
                            onChange={(event) => cambiar(fila.atleta_id, 'valor', event.target.value)}
                            onBlur={() => guardarFila(fila.atleta_id, actual)}
                          />
                        </label>
                        <label className="tests-ent-check">
                          <input type="checkbox" checked={actual.ausente} onChange={(event) => cambiarAusente(fila.atleta_id, event.target.checked)} />
                          Ausente
                        </label>
                        <label>
                          <span>Observación</span>
                          <input
                            type="text" value={actual.observacion}
                            onChange={(event) => cambiar(fila.atleta_id, 'observacion', event.target.value)}
                            onBlur={() => guardarFila(fila.atleta_id, actual)}
                          />
                        </label>
                      </div>
                    ) : (
                      <dl>
                        <div><dt>Resultado</dt><dd>{fila.ausente ? 'Ausente' : conUnidad(fila.valor, test.prueba_unidad)}</dd></div>
                        <div><dt>Observación</dt><dd>{observacionDe(fila)}</dd></div>
                      </dl>
                    )}
                  </article>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {mensaje.texto && (
        <p className={mensaje.tipo === 'ok' ? 'tests-ent-ok' : 'tests-ent-error'} role={mensaje.tipo === 'ok' ? 'status' : 'alert'}>{mensaje.texto}</p>
      )}

      {editable && !corrigiendo && test.convocados.length > 0 && (
        <div className="tests-ent-acciones">
          <button type="button" className="tests-ent-btn" disabled={finalizando} onClick={finalizar}>
            Finalizar test
          </button>
        </div>
      )}
    </section>
  );
}

/* ---------------- Asignar test: prueba, subárea, fecha y atletas elegidos ---------------- */
function CrearTest({ pruebas, subareas, onCreado, onCancelar }) {
  const [form, setForm] = useState({ prueba: '', subarea: '', fecha: '' });
  const [disponibles, setDisponibles] = useState({ clave: '', filas: [], error: '' });
  const [seleccion, setSeleccion] = useState({ clave: '', ids: [] });
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  const clave = form.subarea ? `${form.subarea}-${form.prueba}` : '';

  useEffect(() => {
    if (!clave) return undefined;
    let activo = true;
    const params = { subarea: form.subarea };
    if (form.prueba) params.prueba = form.prueba;
    TestService.getAtletasDisponibles(params)
      .then((filas) => { if (activo) setDisponibles({ clave, filas: Array.isArray(filas) ? filas : [], error: '' }); })
      .catch((err) => { if (activo) setDisponibles({ clave, filas: [], error: mensajeError(err, 'No se pudieron cargar tus atletas.') }); });
    return () => { activo = false; };
  }, [clave, form.subarea, form.prueba]);

  // Cada prueba es de un área: solo se ofrecen las del área de la subárea elegida.
  const areaElegida = subareas.find((subarea) => String(subarea.id) === form.subarea)?.areaId ?? null;
  const pruebasDelArea = pruebas.filter((prueba) => prueba.activa && areaElegida !== null && prueba.area === areaElegida);
  const nombreAreaElegida = subareas.find((subarea) => String(subarea.id) === form.subarea)?.areaNombre || 'esta área';
  // Sin pruebas guardadas no se puede asignar un test: se avisa por qué y dónde crearlas.
  const hayPruebasActivas = pruebas.some((prueba) => prueba.activa);
  const avisoSinPruebas = !hayPruebasActivas
    ? 'No se puede asignar un test porque no hay pruebas registradas. Créalas primero en "Crear test".'
    : form.subarea && !pruebasDelArea.length
      ? `No se puede asignar un test en esta subárea porque no hay pruebas registradas de ${nombreAreaElegida}. Créala primero en "Crear test".`
      : '';
  const cambiarSubarea = (valor) => {
    const area = subareas.find((subarea) => String(subarea.id) === valor)?.areaId ?? null;
    const sigueValida = pruebas.some((prueba) => String(prueba.id) === form.prueba && prueba.area === area);
    setForm({ ...form, subarea: valor, prueba: sigueValida ? form.prueba : '' });
  };

  const cargandoAtletas = Boolean(clave) && disponibles.clave !== clave;
  const atletas = disponibles.clave === clave ? disponibles.filas : [];
  const elegibles = atletas.filter((atleta) => !atleta.pendiente);
  const elegidos = (seleccion.clave === clave ? seleccion.ids : []).filter((id) => elegibles.some((atleta) => atleta.atleta_id === id));
  const todosMarcados = elegibles.length > 0 && elegidos.length === elegibles.length;

  const alternar = (atletaId) => {
    const nuevos = elegidos.includes(atletaId) ? elegidos.filter((id) => id !== atletaId) : [...elegidos, atletaId];
    setSeleccion({ clave, ids: nuevos });
  };

  const alternarTodos = () => {
    setSeleccion({ clave, ids: todosMarcados ? [] : elegibles.map((atleta) => atleta.atleta_id) });
  };

  const enviar = async (event) => {
    event.preventDefault();
    if (!elegidos.length) {
      setError('Elige al menos un atleta.');
      return;
    }
    setGuardando(true);
    setError('');
    try {
      const creado = await TestService.createTest({ ...form, atletas: elegidos });
      notificar('Test creado correctamente.', { tipo: 'exito' });
      onCreado(creado);
    } catch (err) {
      setError(mensajeError(err, 'No se pudo crear el test.'));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <form className="tests-ent-panel tests-ent-form" onSubmit={enviar}>
      <h3>Asignar test</h3>
      <LeyendaRequeridos />
      {avisoSinPruebas && <p className="tests-ent-error" role="alert">{avisoSinPruebas}</p>}
      <div className="tests-ent-form-grid">
        <label>
          <span>Subárea<Requerido /></span>
          <select value={form.subarea} onChange={(event) => cambiarSubarea(event.target.value)} required>
            <option value="">Selecciona una subárea</option>
            {subareas.map((subarea) => (
              <option key={subarea.id} value={String(subarea.id)}>
                {subarea.areaNombre ? `${subarea.areaNombre} · ` : ''}{subarea.nombre}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Prueba<Requerido /></span>
          <select value={form.prueba} onChange={(event) => setForm({ ...form, prueba: event.target.value })} required disabled={!form.subarea}>
            <option value="">
              {!form.subarea ? 'Primero elige la subárea' : pruebasDelArea.length ? 'Selecciona una prueba' : 'No hay pruebas de esta área'}
            </option>
            {pruebasDelArea.map((prueba) => (
              <option key={prueba.id} value={String(prueba.id)}>{prueba.nombre} ({prueba.unidad})</option>
            ))}
          </select>
        </label>
        <label>
          <span>Fecha<Requerido /></span>
          <input type="date" value={form.fecha} min={hoyCaracas()} onChange={(event) => setForm({ ...form, fecha: event.target.value })} required />
        </label>
      </div>

      <div className="tests-ent-atletas">
        <div className="tests-ent-atletas-head">
          <strong>Atletas de la subárea<Requerido /></strong>
          {elegibles.length > 0 && (
            <label className="tests-ent-check">
              <input type="checkbox" checked={todosMarcados} onChange={alternarTodos} />
              Seleccionar todos ({elegidos.length}/{elegibles.length})
            </label>
          )}
        </div>
        {!form.subarea ? (
          <p className="tests-ent-muted">Elige una subárea para ver tus atletas.</p>
        ) : cargandoAtletas ? (
          <p className="tests-ent-muted">Cargando atletas...</p>
        ) : disponibles.error ? (
          <p className="tests-ent-error" role="alert">{disponibles.error}</p>
        ) : !atletas.length ? (
          <p className="tests-ent-muted">No tienes atletas activos en esta subárea.</p>
        ) : (
          <div className="tests-ent-atletas-lista">
            {atletas.map((atleta) => (
              <label key={atleta.atleta_id} className={`tests-ent-atleta${atleta.pendiente ? ' tests-ent-atleta--bloqueado' : ''}`}>
                <input
                  type="checkbox"
                  checked={elegidos.includes(atleta.atleta_id)}
                  disabled={atleta.pendiente}
                  onChange={() => alternar(atleta.atleta_id)}
                />
                <span className="tests-ent-atleta-info">
                  <strong>{atleta.nombre} {atleta.apellido}</strong>
                  <small>Cédula {atleta.cedula}{atleta.categoria ? ` · ${atleta.categoria}` : ''}</small>
                  {atleta.pendiente && <small className="tests-ent-aviso">Ya tiene esta prueba pendiente</small>}
                </span>
              </label>
            ))}
          </div>
        )}
      </div>

      {error && <p className="tests-ent-error" role="alert">{error}</p>}

      <div className="tests-ent-acciones">
        <button type="button" className="tests-ent-btn tests-ent-btn--ghost" onClick={onCancelar}>Cancelar</button>
        <button type="submit" className="tests-ent-btn" disabled={guardando || !elegidos.length || Boolean(avisoSinPruebas)}>Asignar test</button>
      </div>
    </form>
  );
}

/* ---------------- Editar o reprogramar un test aún no finalizado (permiso editar_test) ----------------
   Cambia fecha, prueba, observaciones o atletas. Si todavía no llegó su fecha es "Editar"; si ya está vencido es
   "Reprogramar" y obliga a una fecha nueva. Corregir un resultado de un test finalizado es "Rectificar". */
function EditarTest({ test, pruebas, subareas, onGuardado, onCancelar }) {
  const [detalle, setDetalle] = useState({ id: null, convocados: [], error: '' });
  const [form, setForm] = useState({
    prueba: String(test.prueba),
    fecha: test.fecha < hoyCaracas() ? '' : test.fecha,
    observaciones: test.observaciones || '',
  });
  const [disponibles, setDisponibles] = useState({ clave: '', filas: [], error: '' });
  const [seleccion, setSeleccion] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  // Vencido: "Reprogramar" (hay que moverlo a una fecha nueva). Aún no vencido: "Editar".
  const reprogramar = Boolean(test.vencido);

  useEffect(() => {
    let activo = true;
    TestService.getTest(test.id)
      .then((data) => { if (activo) setDetalle({ id: test.id, convocados: data.convocados || [], error: '' }); })
      .catch((err) => { if (activo) setDetalle({ id: test.id, convocados: [], error: mensajeError(err, 'No se pudo cargar el test.') }); });
    return () => { activo = false; };
  }, [test.id]);

  const clave = `${test.subarea}-${form.prueba}`;
  useEffect(() => {
    let activo = true;
    TestService.getAtletasDisponibles({ subarea: test.subarea, prueba: form.prueba, excluir_test: test.id })
      .then((filas) => { if (activo) setDisponibles({ clave, filas: Array.isArray(filas) ? filas : [], error: '' }); })
      .catch((err) => { if (activo) setDisponibles({ clave, filas: [], error: mensajeError(err, 'No se pudieron cargar tus atletas.') }); });
    return () => { activo = false; };
  }, [clave, test.subarea, test.id, form.prueba]);

  const cargando = detalle.id !== test.id;
  // Quien ya tiene resultado cargado no se puede quitar, y con resultados la prueba ya no cambia.
  const conResultado = new Set(
    detalle.convocados.filter((fila) => fila.ausente || fila.valor !== null).map((fila) => fila.atleta_id),
  );
  const elegidos = seleccion ?? detalle.convocados.map((fila) => fila.atleta_id);
  const areaId = subareas.find((subarea) => subarea.id === test.subarea)?.areaId ?? null;
  const pruebasDelArea = pruebas.filter((prueba) => prueba.area === areaId && (prueba.activa || prueba.id === test.prueba));

  // La lista: los atletas que lleva en la subárea, más los convocados que ya no estén ahí.
  const filas = disponibles.clave === clave ? disponibles.filas : [];
  const lista = [
    ...filas,
    ...detalle.convocados
      .filter((fila) => !filas.some((atleta) => atleta.atleta_id === fila.atleta_id))
      .map((fila) => ({ ...fila, pendiente: false })),
  ];

  const alternar = (atletaId) => {
    setSeleccion(elegidos.includes(atletaId) ? elegidos.filter((id) => id !== atletaId) : [...elegidos, atletaId]);
  };

  const enviar = async (event) => {
    event.preventDefault();
    if (!elegidos.length) {
      setError('Elige al menos un atleta.');
      return;
    }
    const mismosAtletas = elegidos.length === detalle.convocados.length
      && elegidos.every((id) => detalle.convocados.some((fila) => fila.atleta_id === id));
    if (form.prueba === String(test.prueba) && form.fecha === test.fecha
      && form.observaciones === (test.observaciones || '') && mismosAtletas) {
      setError('No cambiaste nada: elige otra fecha, prueba, observación o atletas.');
      return;
    }
    setGuardando(true);
    setError('');
    try {
      await TestService.updateTest(test.id, { ...form, atletas: elegidos });
      notificar(reprogramar ? 'Test reprogramado correctamente.' : 'Test editado correctamente.', { tipo: 'exito' });
      onGuardado();
    } catch (err) {
      setError(mensajeError(err, 'No se pudo guardar el test.'));
    } finally {
      setGuardando(false);
    }
  };

  if (cargando) return <p className="tests-ent-vacio">Cargando test...</p>;
  if (detalle.error) return <p className="tests-ent-vacio tests-ent-error" role="alert">{detalle.error}</p>;

  return (
    <form className="tests-ent-panel tests-ent-form" onSubmit={enviar}>
      <h3>{reprogramar ? 'Reprogramar' : 'Editar'} test · {test.subarea_nombre}</h3>
      <LeyendaRequeridos />
      <div className="tests-ent-form-grid">
        <label>
          <span>Prueba<Requerido /></span>
          <select
            value={form.prueba}
            onChange={(event) => setForm({ ...form, prueba: event.target.value })}
            disabled={conResultado.size > 0}
            required
          >
            {pruebasDelArea.map((prueba) => (
              <option key={prueba.id} value={String(prueba.id)}>{prueba.nombre} ({prueba.unidad})</option>
            ))}
          </select>
          {conResultado.size > 0 && <small className="tests-ent-muted">Ya tiene resultados: la prueba no se puede cambiar.</small>}
        </label>
        <label>
          <span>Fecha<Requerido /></span>
          {/* Desde hoy en adelante. Un test vencido llega con la fecha vacía: hay que elegir la nueva
              (antes se podía guardar con la fecha vieja, salía "reprogramado" y seguía vencido). */}
          <input
            type="date"
            value={form.fecha}
            min={hoyCaracas()}
            onChange={(event) => setForm({ ...form, fecha: event.target.value })}
            required
          />
        </label>
        <label>
          <span>Observaciones</span>
          <input
            type="text"
            value={form.observaciones}
            onChange={(event) => setForm({ ...form, observaciones: event.target.value })}
          />
        </label>
      </div>

      <div className="tests-ent-atletas">
        <div className="tests-ent-atletas-head">
          <strong>Atletas convocados ({elegidos.length})<Requerido /></strong>
        </div>
        {disponibles.error ? (
          <p className="tests-ent-error" role="alert">{disponibles.error}</p>
        ) : disponibles.clave !== clave ? (
          <p className="tests-ent-muted">Cargando atletas...</p>
        ) : (
          <div className="tests-ent-atletas-lista">
            {lista.map((atleta) => {
              const bloqueado = atleta.pendiente || conResultado.has(atleta.atleta_id);
              return (
                <label key={atleta.atleta_id} className={`tests-ent-atleta${bloqueado ? ' tests-ent-atleta--bloqueado' : ''}`}>
                  <input
                    type="checkbox"
                    checked={elegidos.includes(atleta.atleta_id)}
                    disabled={bloqueado}
                    onChange={() => alternar(atleta.atleta_id)}
                  />
                  <span className="tests-ent-atleta-info">
                    <strong>{atleta.nombre} {atleta.apellido}</strong>
                    <small>Cédula {atleta.cedula}{atleta.categoria ? ` · ${atleta.categoria}` : ''}</small>
                    {conResultado.has(atleta.atleta_id) && <small className="tests-ent-aviso">Ya tiene resultado cargado</small>}
                    {atleta.pendiente && <small className="tests-ent-aviso">Ya tiene esta prueba pendiente en otro test</small>}
                  </span>
                </label>
              );
            })}
          </div>
        )}
      </div>

      {error && <p className="tests-ent-error" role="alert">{error}</p>}

      <div className="tests-ent-acciones">
        <button type="button" className="tests-ent-btn tests-ent-btn--ghost" onClick={onCancelar}>Cancelar</button>
        <button type="submit" className="tests-ent-btn" disabled={guardando || !elegidos.length}>
          {guardando ? 'Guardando...' : 'Guardar cambios'}
        </button>
      </div>
    </form>
  );
}

/* ---------------- Pestaña: mis tests ---------------- */
function MisTests({ pruebas, subareas }) {
  const [filtros, setFiltros] = useState({ subarea: '', estado: '', prueba: '' });
  const [recarga, setRecarga] = useState(0);
  const [formAbierto, setFormAbierto] = useState(false);
  const [planillaId, setPlanillaId] = useState(null);
  const [editando, setEditando] = useState(null);
  const { hasPermission } = useApplicationPermissions();
  const puedeRegistrar = hasPermission('registrar_test');
  // En celular los filtros van en el panel del botón flotante "Filtros" (mismo diseño que Reportes).
  const [filtrosAbiertos, setFiltrosAbiertos] = useState(false);
  const [error, setError] = useState('');

  const params = useMemo(() => Object.fromEntries(Object.entries(filtros).filter(([, valor]) => valor)), [filtros]);
  const fetchPage = useMemo(
    () => (page) => TestService.getTests({ ...params, page }),
    [params],
  );
  const lista = usePaginado(fetchPage, recarga);

  const cancelarTest = async (test) => {
    if (!(await confirmar(`¿Cancelar el test "${test.prueba_nombre}" de ${test.subarea_nombre} del ${formatFecha(test.fecha)}?`, { titulo: 'Cancelar test', textoAceptar: 'Sí, cancelar test', textoCancelar: 'No', peligro: true }))) return;
    setError('');
    try {
      await TestService.updateTest(test.id, { estado: 'cancelado' });
      notificar(`Test "${test.prueba_nombre}" cancelado.`, { tipo: 'exito' });
      setRecarga((n) => n + 1);
    } catch (err) {
      setError(mensajeError(err, 'No se pudo cancelar el test.'));
    }
  };

  if (planillaId) {
    return <PlanillaTest testId={planillaId} onVolver={() => { setPlanillaId(null); setRecarga((n) => n + 1); }} />;
  }

  if (editando) {
    return (
      <EditarTest
        test={editando}
        pruebas={pruebas}
        subareas={subareas}
        onCancelar={() => setEditando(null)}
        onGuardado={() => { setEditando(null); setRecarga((n) => n + 1); }}
      />
    );
  }

  // Lo que puede hacer en cada test lo dice el servidor (dueño o suplente); los demás solo se consultan.
  const textoPlanilla = (test) => {
    if (test.estado === 'programado' && test.puede_registrar) return test.es_propio ? 'Abrir planilla' : 'Cargar como suplente';
    if (test.estado === 'realizado' && test.puede_registrar && test.recuperaciones_pendientes > 0) return 'Registrar recuperación';
    // Rectificar: corregir un resultado mal cargado en un test finalizado (hasta una semana después).
    if (test.puede_corregir && sePuedeCorregir(test)) return 'Rectificar';
    return 'Ver resultados';
  };

  const accionesDe = (test) => (
    <div className="tests-ent-fila-acciones">
      <button type="button" className="tests-ent-btn tests-ent-btn--chico" onClick={() => setPlanillaId(test.id)}>
        {iconoPlanilla(textoPlanilla(test))}
        {textoPlanilla(test)}
      </button>
      {test.puede_editar && (
        <button type="button" className="tests-ent-btn tests-ent-btn--chico tests-ent-btn--ghost" onClick={() => setEditando(test)}>
          {test.vencido ? <CalendarClock size={15} aria-hidden="true" /> : <Pencil size={15} aria-hidden="true" />}
          {test.vencido ? 'Reprogramar' : 'Editar'}
        </button>
      )}
      {test.puede_editar && (
        // Cancelar va como icono (con su nombre al pasar el ratón) para que todo quepa en una línea.
        <button type="button" className="tests-ent-btn tests-ent-btn--chico tests-ent-btn--peligro tests-ent-btn--icono"
          onClick={() => cancelarTest(test)} title="Cancelar test" aria-label="Cancelar test">
          <Ban size={15} aria-hidden="true" />
        </button>
      )}
    </div>
  );

  // Filtros: se pintan en la barra (monitores) y en el panel "Filtros" (celular).
  const controlesFiltro1 = (
    <>
        <select value={filtros.subarea} onChange={(event) => setFiltros({ ...filtros, subarea: event.target.value })} aria-label="Filtrar por subárea">
          <option value="">Todas mis subáreas</option>
          {subareas.map((subarea) => <option key={subarea.id} value={String(subarea.id)}>{subarea.nombre}</option>)}
        </select>
        <select value={filtros.prueba} onChange={(event) => setFiltros({ ...filtros, prueba: event.target.value })} aria-label="Filtrar por prueba">
          <option value="">Todas las pruebas</option>
          {pruebas.map((prueba) => <option key={prueba.id} value={String(prueba.id)}>{prueba.nombre}</option>)}
        </select>
        <select value={filtros.estado} onChange={(event) => setFiltros({ ...filtros, estado: event.target.value })} aria-label="Filtrar por estado">
          <option value="">Todos los estados</option>
          {ESTADOS.map(([valor, label]) => <option key={valor} value={valor}>{label}</option>)}
        </select>
    </>
  );

  return (
    <>
      <div className="tests-ent-toolbar">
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
        {!formAbierto && puedeRegistrar && (
          <div className="tests-ent-toolbar-acciones">
            <button type="button" className="tests-ent-btn" onClick={() => setFormAbierto(true)}>
              <Plus size={16} aria-hidden="true" />Asignar test
            </button>
          </div>
        )}
      </div>

      {formAbierto && (
        <CrearTest
          pruebas={pruebas}
          subareas={subareas}
          onCancelar={() => setFormAbierto(false)}
          onCreado={(creado) => { setFormAbierto(false); setRecarga((n) => n + 1); setPlanillaId(creado?.id ?? null); }}
        />
      )}

      {error && <p className="tests-ent-error" role="alert">{error}</p>}

      {/* Paginación arriba de la lista (para no bajar hasta el final) y también al final. */}
      <Paginacion page={lista.page} total={lista.total} onChange={lista.setPage} />
      {lista.error ? (
        <p className="tests-ent-vacio tests-ent-error" role="alert">{lista.error}</p>
      ) : lista.cargando ? (
        <p className="tests-ent-vacio">Cargando tests...</p>
      ) : !lista.filas.length ? (
        <p className="tests-ent-vacio">No tienes tests con esos filtros.</p>
      ) : (
        <div className="responsive-list">
          <div className="responsive-list__table tests-ent-tabla-wrap">
            <table className="tests-ent-tabla">
              <thead>
                <tr><th>Fecha</th><th>Prueba</th><th>Subárea</th><th>Estado</th><th>Resultados</th><th>Acciones</th></tr>
              </thead>
              <tbody>
                {lista.filas.map((test) => (
                  <tr key={test.id}>
                    <td>{formatFecha(test.fecha)}</td>
                    <td className="tests-ent-fuerte">
                      {test.prueba_nombre}
                      {!test.es_propio && <small className="tests-ent-muted"> · {test.entrenador_nombre}</small>}
                    </td>
                    <td>{test.subarea_nombre}</td>
                    <td><EstadoBadge test={test} /></td>
                    <td>{test.resultados_registrados} de {test.convocados_total}</td>
                    <td>{accionesDe(test)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="responsive-list__cards">
            <div className="tests-ent-cards">
              {lista.filas.map((test) => (
                <article className="tests-ent-card" key={test.id}>
                  <div className="tests-ent-card-head">
                    <h4>{test.prueba_nombre}</h4>
                    <EstadoBadge test={test} />
                  </div>
                  <dl>
                    <div><dt>Fecha</dt><dd>{formatFecha(test.fecha)}</dd></div>
                    <div><dt>Subárea</dt><dd>{test.subarea_nombre}</dd></div>
                    {!test.es_propio && <div><dt>Entrenador</dt><dd>{test.entrenador_nombre}</dd></div>}
                    <div><dt>Resultados</dt><dd>{test.resultados_registrados} de {test.convocados_total}</dd></div>
                  </dl>
                  {accionesDe(test)}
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

/* ---------------- Pestaña: catálogo de pruebas (cualquier entrenador crea y edita) ---------------- */
const PRUEBA_VACIA = { nombre: '', area: '', unidad: 's', criterio: 'menor', descripcion: '', valor_maximo: '', decimales: 2 };

function CatalogoPruebas({ pruebas, subareas, onCambio }) {
  const formRef = useRef(null);
  // Áreas donde el entrenador tiene subáreas: ahí puede crear pruebas.
  const misAreas = [...new Map(
    subareas.filter((subarea) => subarea.areaId !== null).map((subarea) => [subarea.areaId, subarea.areaNombre])
  ).entries()].sort((a, b) => a[1].localeCompare(b[1], 'es'));
  const [form, setForm] = useState(PRUEBA_VACIA);
  const [editandoId, setEditandoId] = useState(null);
  const [mensaje, setMensaje] = useState({ tipo: '', texto: '' });
  const [guardando, setGuardando] = useState(false);
  const [paginaCatalogo, setPaginaCatalogo] = useState(1);
  // Catálogo paginado de 15 (arriba y abajo)
  const paginasCatalogo = Math.max(1, Math.ceil(pruebas.length / PAGE_SIZE));
  const paginaCatalogoActual = Math.min(paginaCatalogo, paginasCatalogo);
  const pruebasPagina = pruebas.slice((paginaCatalogoActual - 1) * PAGE_SIZE, paginaCatalogoActual * PAGE_SIZE);

  const enviar = async (event) => {
    event.preventDefault();
    setGuardando(true);
    setMensaje({ tipo: '', texto: '' });
    try {
      if (editandoId) await TestService.updatePrueba(editandoId, form);
      else await TestService.createPrueba(form);
      setMensaje({ tipo: 'ok', texto: editandoId ? 'Prueba actualizada.' : 'Prueba creada.' });
      setForm(PRUEBA_VACIA);
      setEditandoId(null);
      onCambio();
    } catch (error) {
      setMensaje({ tipo: 'error', texto: mensajeError(error, 'No se pudo guardar la prueba.') });
    } finally {
      setGuardando(false);
    }
  };

  const alternarActiva = async (prueba) => {
    try {
      await TestService.updatePrueba(prueba.id, { activa: !prueba.activa });
      notificar(`"${prueba.nombre}" ${prueba.activa ? 'desactivada' : 'activada'}.`, { tipo: 'exito' });
      onCambio();
    } catch (error) {
      setMensaje({ tipo: 'error', texto: mensajeError(error, 'No se pudo actualizar la prueba.') });
    }
  };

  const editar = (prueba) => {
    setEditandoId(prueba.id);
    setForm({
      nombre: prueba.nombre, area: String(prueba.area ?? ''), unidad: prueba.unidad, criterio: prueba.criterio,
      descripcion: prueba.descripcion || '', valor_maximo: String(Number(prueba.valor_maximo)), decimales: prueba.decimales,
    });
    setMensaje({ tipo: '', texto: '' });
    llevarAlFormulario(formRef);
  };

  const accionesDe = (prueba) => (
    <div className="tests-ent-fila-acciones">
      <button type="button" className="tests-ent-btn tests-ent-btn--chico tests-ent-btn--ghost" onClick={() => editar(prueba)}>Editar</button>
      <button type="button" className="tests-ent-btn tests-ent-btn--chico tests-ent-btn--ghost" onClick={() => alternarActiva(prueba)}>
        {prueba.activa ? 'Desactivar' : 'Activar'}
      </button>
    </div>
  );

  return (
    <>
      <form ref={formRef} className="tests-ent-panel tests-ent-form" onSubmit={enviar}>
        <h3>{editandoId ? 'Editar test' : 'Crear test'}</h3>
        <LeyendaRequeridos />
        <div className="tests-ent-form-grid">
          <label>
            <span>Nombre<Requerido /></span>
            <input type="text" value={form.nombre} onChange={(event) => setForm({ ...form, nombre: event.target.value })} placeholder="Ej. Sprint 50 m" required maxLength={80} />
          </label>
          <label>
            <span>Área<Requerido /></span>
            <select value={form.area} onChange={(event) => setForm({ ...form, area: event.target.value })} required>
              <option value="">Selecciona el área</option>
              {misAreas.map(([id, nombre]) => <option key={id} value={String(id)}>{nombre}</option>)}
            </select>
          </label>
          <label>
            <span>Unidad<Requerido /></span>
            <select value={form.unidad} onChange={(event) => setForm({ ...form, unidad: event.target.value })}>
              {UNIDADES.map(([valor, label]) => <option key={valor} value={valor}>{label}</option>)}
            </select>
          </label>
          <label>
            <span>Criterio<Requerido /></span>
            <select value={form.criterio} onChange={(event) => setForm({ ...form, criterio: event.target.value })}>
              <option value="menor">Menor es mejor (ej. tiempos)</option>
              <option value="mayor">Mayor es mejor (ej. distancias)</option>
            </select>
          </label>
          {/* El resultado va de 0 a este tope (en la unidad elegida). Se puede subir después. */}
          <label>
            <span>Valor máximo ({form.unidad})<Requerido /></span>
            <input
              type="number" min="0.01" step="0.01" inputMode="decimal" required
              value={form.valor_maximo}
              onChange={(event) => setForm({ ...form, valor_maximo: event.target.value })}
              placeholder="Ej. 30"
            />
          </label>
          <label>
            <span>Decimales del resultado<Requerido /></span>
            <select value={form.decimales} onChange={(event) => setForm({ ...form, decimales: Number(event.target.value) })}>
              <option value={0}>Sin decimales</option>
              <option value={1}>1 decimal</option>
              <option value={2}>2 decimales</option>
            </select>
          </label>
          <label className="tests-ent-form-ancho">
            <span>Descripción (opcional)</span>
            <textarea rows={2} value={form.descripcion} onChange={(event) => setForm({ ...form, descripcion: event.target.value })} />
          </label>
        </div>
        {mensaje.texto && <p className={mensaje.tipo === 'ok' ? 'tests-ent-ok' : 'tests-ent-error'}>{mensaje.texto}</p>}
        <div className="tests-ent-acciones">
          {editandoId && (
            <button type="button" className="tests-ent-btn tests-ent-btn--ghost" onClick={() => { setEditandoId(null); setForm(PRUEBA_VACIA); }}>
              Cancelar edición
            </button>
          )}
          <button type="submit" className="tests-ent-btn" disabled={guardando}>{editandoId ? 'Guardar cambios' : 'Crear test'}</button>
        </div>
      </form>

      {!pruebas.length ? (
        <p className="tests-ent-vacio">Todavía no hay pruebas en el catálogo.</p>
      ) : (
        <>
        <Paginacion page={paginaCatalogoActual} total={pruebas.length} onChange={setPaginaCatalogo} />
        <div className="responsive-list">
          <div className="responsive-list__table tests-ent-tabla-wrap">
            <table className="tests-ent-tabla">
              <thead>
                <tr><th>Prueba</th><th>Área</th><th>Unidad</th><th>Criterio</th><th>Resultado</th><th>Estado</th><th>Acciones</th></tr>
              </thead>
              <tbody>
                {pruebasPagina.map((prueba) => (
                  <tr key={prueba.id}>
                    <td>
                      <div className="tests-ent-fuerte">{prueba.nombre}</div>
                      {prueba.descripcion && <small className="tests-ent-muted">{prueba.descripcion}</small>}
                    </td>
                    <td>{prueba.area_nombre || '—'}</td>
                    <td>{prueba.unidad_label}</td>
                    <td>{prueba.criterio_label}</td>
                    <td>0 a {Number(prueba.valor_maximo)} {prueba.unidad}</td>
                    <td>{prueba.activa ? 'Activa' : 'Desactivada'}</td>
                    <td>{accionesDe(prueba)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="responsive-list__cards">
            <div className="tests-ent-cards">
              {pruebasPagina.map((prueba) => (
                <article className="tests-ent-card" key={prueba.id}>
                  <div className="tests-ent-card-head">
                    <h4>{prueba.nombre}</h4>
                    <span className="tests-ent-muted">{prueba.activa ? 'Activa' : 'Desactivada'}</span>
                  </div>
                  <dl>
                    <div><dt>Área</dt><dd>{prueba.area_nombre || '—'}</dd></div>
                    <div><dt>Unidad</dt><dd>{prueba.unidad_label}</dd></div>
                    <div><dt>Criterio</dt><dd>{prueba.criterio_label}</dd></div>
                    <div><dt>Resultado</dt><dd>0 a {Number(prueba.valor_maximo)} {prueba.unidad}</dd></div>
                    {prueba.descripcion && <div><dt>Descripción</dt><dd>{prueba.descripcion}</dd></div>}
                  </dl>
                  {accionesDe(prueba)}
                </article>
              ))}
            </div>
          </div>
        </div>
        <Paginacion page={paginaCatalogoActual} total={pruebas.length} onChange={setPaginaCatalogo} />
        </>
      )}
    </>
  );
}

/* ---------------- Vista principal del entrenador ---------------- */
// "Mis tests" y "Crear test" son botones del menú lateral; cada uno abre su sección.
const TITULOS = {
  tests: 'Mis tests',
  catalogo: 'Crear test',
};

const normalizarSubareas = (relaciones) => {
  const vistos = new Set();
  return (Array.isArray(relaciones) ? relaciones : []).reduce((lista, relacion) => {
    const detalle = relacion.subarea_detalle;
    const id = detalle?.id ?? relacion.subarea;
    if (id == null || vistos.has(id)) return lista;
    vistos.add(id);
    lista.push({ id, nombre: detalle?.nombre || 'Subárea', areaId: detalle?.area?.id ?? null, areaNombre: detalle?.area?.nombre || '' });
    return lista;
  }, []);
};

// Observación de un resultado: si se registró (marca o ausencia) y no tiene observación, "Sin novedad";
// si todavía no se registró nada, "Sin registro".
const observacionDe = (fila) => {
  const registrado = fila.ausente || (fila.valor !== null && fila.valor !== undefined && fila.valor !== '');
  if (!registrado) return 'Sin registro';
  return fila.observacion || 'Sin novedad';
};

export default function TestsTrainer({ seccion = 'tests' }) {
  const [catalogos, setCatalogos] = useState({ pruebas: [], subareas: [], error: '' });
  const [recargaPruebas, setRecargaPruebas] = useState(0);

  useEffect(() => {
    let activo = true;
    Promise.all([TestService.getPruebas(), UserService.getMySubareas()])
      .then(([pruebas, subareas]) => {
        if (activo) {
          setCatalogos({
            pruebas: Array.isArray(pruebas) ? pruebas : [],
            subareas: normalizarSubareas(subareas),
            error: '',
          });
        }
      })
      .catch((error) => { if (activo) setCatalogos((prev) => ({ ...prev, error: mensajeError(error, 'No se pudieron cargar los datos.') })); });
    return () => { activo = false; };
  }, [recargaPruebas]);

  return (
    <div className="tests-ent">
      <header className="tests-ent-header">
        <h2>{TITULOS[seccion] || TITULOS.tests}</h2>
      </header>

      {catalogos.error && <p className="tests-ent-error" role="alert">{catalogos.error}</p>}

      {seccion !== 'catalogo' && <MisTests pruebas={catalogos.pruebas} subareas={catalogos.subareas} />}
      {seccion === 'catalogo' && <CatalogoPruebas pruebas={catalogos.pruebas} subareas={catalogos.subareas} onCambio={() => setRecargaPruebas((n) => n + 1)} />}
    </div>
  );
}
