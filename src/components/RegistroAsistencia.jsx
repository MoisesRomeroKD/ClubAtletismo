import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { SlidersHorizontal, X } from 'lucide-react';
import podApi from '../api/podApi';
import '../styles/components/admin/asistencia/RegistroAsistencia.css';
import { notificar } from '../utils/notificar';
import { Requerido, LeyendaRequeridos } from './layout/CamposRequeridos';

const attendanceApi = '/v1/asistencias/';
const PAGE_SIZE = 15;

const emptyPage = {
  results: [],
  total_resultados: 0,
  pagina_actual: 1,
  cantidad_por_pagina: PAGE_SIZE,
  total_paginas: 0,
};

// soloMisSubareas (entrenador): las áreas y subáreas salen de las subáreas donde está habilitado,
// porque el servidor solo le deja registrar en ellas.
export default function RegistroAsistencia({ soloMisSubareas = false }) {
  const [areas, setAreas] = useState([]);
  const [subareas, setSubareas] = useState([]);
  const [misSubareas, setMisSubareas] = useState(null);
  // Los filtros se aplican al elegirlos (sin botón "Aplicar"). La búsqueda espera a que se deje de escribir.
  const [busqueda, setBusqueda] = useState('');
  const [filters, setFilters] = useState({
    area_id: '',
    subarea_id: '',
    cedula: '',
  });
  const [pageData, setPageData] = useState(emptyPage);
  const [attendanceStatuses, setAttendanceStatuses] = useState({});
  const [justificationDetails, setJustificationDetails] = useState({});
  const [message, setMessage] = useState({ text: '', type: '' });
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingSubareas, setIsLoadingSubareas] = useState(false);
  const [savingAthleteId, setSavingAthleteId] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  // "Siguiente" y "Anterior" piden 15 atletas a partir de uno de la página, no por número de página,
  // porque la lista se achica al registrar y así no se salta a nadie.
  const [cursor, setCursor] = useState(null);
  const [numeroPagina, setNumeroPagina] = useState(1);
  const requestId = useRef(0);
  // En celular los filtros van en el panel del botón flotante "Filtros" (mismo diseño que Reportes).
  const [filtrosAbiertos, setFiltrosAbiertos] = useState(false);

  const cambiarFiltros = (cambios) => {
    setMessage({ text: '', type: '' });
    setCursor(null);
    setNumeroPagina(1);
    setFilters((actuales) => ({ ...actuales, ...cambios }));
  };

  useEffect(() => {
    const espera = setTimeout(() => {
      const texto = busqueda.trim();
      setFilters((actuales) => {
        if (actuales.cedula === texto) return actuales;
        setCursor(null);
        setNumeroPagina(1);
        return { ...actuales, cedula: texto };
      });
    }, 400);
    return () => clearTimeout(espera);
  }, [busqueda]);

  // Entrenador: sus subáreas (con su área) en una sola consulta.
  useEffect(() => {
    if (!soloMisSubareas) return undefined;
    let active = true;
    podApi.get('/v1/users/entrenador/mis-subareas/').then((response) => {
      if (!active) return;
      const lista = (Array.isArray(response.data) ? response.data : [])
        .map((fila) => fila.subarea_detalle)
        .filter(Boolean);
      setMisSubareas(lista);
      setAreas([...new Map(lista.filter((s) => s.area).map((s) => [s.area.id, s.area])).values()]);
    }).catch((error) => {
      if (active) {
        setMisSubareas([]);
        setMessage({
          text: error.response?.data?.detail || 'No se pudieron cargar tus subáreas.',
          type: 'error',
        });
      }
    });
    return () => {
      active = false;
    };
  }, [soloMisSubareas]);

  useEffect(() => {
    if (soloMisSubareas) return undefined;
    let active = true;
    podApi.get('/v1/atletismo/areas/').then((response) => {
      if (active) setAreas(response.data);
    }).catch((error) => {
      if (active) {
        setMessage({
          text: error.response?.data?.detail || 'No se pudieron cargar las áreas.',
          type: 'error',
        });
      }
    });

    return () => {
      active = false;
    };
  }, [soloMisSubareas]);

  useEffect(() => {
    if (soloMisSubareas) {
      // Sin pedir nada al servidor: se filtran sus subáreas por el área elegida.
      setSubareas((misSubareas || []).filter(
        (subarea) => !filters.area_id || String(subarea.area?.id) === String(filters.area_id),
      ));
      setIsLoadingSubareas(misSubareas === null);
      return undefined;
    }
    let active = true;
    setIsLoadingSubareas(true);
    podApi.get('/v1/atletismo/subareas/', {
      params: filters.area_id ? { area_id: filters.area_id } : {},
    }).then((response) => {
      if (active) setSubareas(response.data);
    }).catch((error) => {
      if (active) {
        setMessage({
          text: error.response?.data?.detail || 'No se pudieron cargar las subáreas.',
          type: 'error',
        });
      }
    }).finally(() => {
      if (active) setIsLoadingSubareas(false);
    });

    return () => {
      active = false;
    };
  }, [filters.area_id, soloMisSubareas, misSubareas]);

  useEffect(() => {
    const currentRequestId = ++requestId.current;
    setIsLoading(true);

    const params = { page: 1, page_size: PAGE_SIZE };
    if (cursor?.despues) params.despues_de = cursor.despues;
    if (cursor?.antes) params.antes_de = cursor.antes;
    if (filters.area_id) params.area_id = filters.area_id;
    if (filters.subarea_id) params.subarea_id = filters.subarea_id;
    if (filters.cedula) params.cedula = filters.cedula;

    podApi.get(`${attendanceApi}atletas/buscar/`, { params })
      .then((response) => {
        if (currentRequestId !== requestId.current) return;
        // Si después de ese atleta ya no queda nadie pero sí hay pendientes, se vuelve al inicio.
        if (cursor && !response.data.results.length && response.data.total_resultados) {
          setNumeroPagina(1);
          setCursor(null);
          return;
        }
        setPageData(response.data);
        setAttendanceStatuses(
          Object.fromEntries(
            response.data.results.map((athlete) => [
              athlete.fila_id,
              athlete.estado_asistencia_hoy || (athlete.turno_abierto ? 'Presente' : 'Ausente'),
            ])
          )
        );
        setMessage({ text: '', type: '' });
      })
      .catch((error) => {
        if (currentRequestId !== requestId.current) return;
        setPageData(emptyPage);
        setMessage({
          text: error.response?.data?.error
            || error.response?.data?.detail
            || error.response?.data?.message
            || 'No se pudo cargar la lista de atletas.',
          type: 'error',
        });
      })
      .finally(() => {
        if (currentRequestId === requestId.current) setIsLoading(false);
      });
  }, [filters, cursor, refreshKey]);

  const clearFilters = () => {
    const cleared = { area_id: '', subarea_id: '', cedula: '' };
    setBusqueda('');
    setFilters(cleared);
    setCursor(null);
    setNumeroPagina(1);
    setMessage({ text: '', type: '' });
    setRefreshKey((key) => key + 1);
  };

  const registerAttendance = async (athlete) => {
    const status = attendanceStatuses[athlete.fila_id] || (athlete.turno_abierto ? 'Presente' : 'Ausente');
    if (status === 'Presente' && !athlete.turno_abierto) {
      setMessage({ text: `El turno de ${athlete.nombre} no está abierto: solo se puede registrar Ausente o Justificado.`, type: 'error' });
      return;
    }
    const detail = justificationDetails[athlete.fila_id] || '';
    if (status === 'Justificado' && !detail.trim()) {
      setMessage({ text: 'El detalle de la justificación es obligatorio.', type: 'error' });
      return;
    }

    setMessage({ text: '', type: '' });
    setSavingAthleteId(athlete.fila_id);

    try {
      const response = await podApi.post(`${attendanceApi}asistencia/registrar/`, {
        cedula: athlete.cedula,
        subarea_id: athlete.subarea_id,
        status,
        detail: status === 'Justificado' ? detail.trim() : '',
      });
      if (response.data.status !== 'success') {
        throw new Error(response.data.message || 'El backend no confirmó el registro de asistencia.');
      }
      setMessage({ text: response.data.message, type: 'success' });
      // El atleta solo sale de la página en pantalla: no se recarga ni entra otro en su lugar.
      // Si la página queda vacía, se piden los 15 que siguen después de él.
      notificar(`Asistencia de ${athlete.nombre} registrada: ${status}.`, { tipo: 'exito' });
      const quedan = pageData.results.filter((item) => item.fila_id !== athlete.fila_id);
      const total = Math.max(pageData.total_resultados - 1, 0);
      setPageData((current) => ({
        ...current,
        results: current.results.filter((item) => item.fila_id !== athlete.fila_id),
        total_resultados: total,
        total_paginas: Math.ceil(total / PAGE_SIZE),
      }));
      if (!quedan.length && total) setCursor({ despues: athlete.fila_id });
    } catch (error) {
      setMessage({
        text: error.response?.data?.error || error.message || 'No se pudo registrar la asistencia. Intente nuevamente.',
        type: 'error',
      });
    } finally {
      setSavingAthleteId(null);
    }
  };

  const changePage = (direccion) => {
    const { results } = pageData;
    if (!results.length) return;
    if (direccion === 'siguiente') {
      setCursor({ despues: results[results.length - 1].fila_id });
      setNumeroPagina((numero) => numero + 1);
    } else {
      setCursor({ antes: results[0].fila_id });
      setNumeroPagina((numero) => Math.max(numero - 1, 1));
    }
  };

  // Filtros: se pintan en la barra (monitores) y en el panel "Filtros" (celular). Se aplican al elegirlos.
  const formularioFiltros = (
        <form
          className="registro-asistencia__search"
          onSubmit={(event) => event.preventDefault()}
        >
          <div className="registro-asistencia__filters">
            <div className="registro-asistencia__field">
              <label htmlFor="attendance-area">Área</label>
              <select
                id="attendance-area"
                value={filters.area_id}
                onChange={(event) => cambiarFiltros({ area_id: event.target.value, subarea_id: '' })}
              >
                <option value="">Todas las áreas</option>
                {areas.map((area) => (
                  <option key={area.id} value={area.id}>{area.nombre}</option>
                ))}
              </select>
            </div>

            <div className="registro-asistencia__field">
              <label htmlFor="attendance-subarea">Subárea</label>
              <select
                id="attendance-subarea"
                value={filters.subarea_id}
                disabled={isLoadingSubareas}
                onChange={(event) => cambiarFiltros({ subarea_id: event.target.value })}
              >
                <option value="">Todas las subáreas</option>
                {subareas.map((subarea) => (
                  <option key={subarea.id} value={subarea.id}>{subarea.nombre}</option>
                ))}
              </select>
            </div>

            <div className="registro-asistencia__field registro-asistencia__field--cedula">
              <label htmlFor="attendance-cedula">Cédula o nombre</label>
              <input
                id="attendance-cedula"
                type="search"
                value={busqueda}
                onChange={(event) => setBusqueda(event.target.value)}
                placeholder="Cédula o nombre del atleta"
              />
            </div>
          </div>

          <div className="registro-asistencia__filter-actions">
            <button
              className="registro-asistencia__button registro-asistencia__button--secondary"
              type="button"
              onClick={clearFilters}
              disabled={isLoading}
            >
              Limpiar
            </button>
          </div>
          <p className="registro-asistencia__category-note">
            El filtro de categoría está pendiente de definir en el modelo del proyecto.
          </p>
        </form>
  );

  return (
    <section className="registro-asistencia">
      <header className="registro-asistencia__header">
        <h1>Registro de asistencia</h1>
      </header>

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
            {formularioFiltros}
          </div>
          <footer className="filtros-sheet__footer">
            <button type="button" className="filtros-sheet__btn" onClick={() => setFiltrosAbiertos(false)}>Cerrar</button>
          </footer>
        </div>,
        document.body,
      )}

      <div className="filtros-escritorio">{formularioFiltros}</div>

      {message.text && (
        <div
          className={`registro-asistencia__notice registro-asistencia__notice--${message.type}`}
          role={message.type === 'error' ? 'alert' : 'status'}
        >
          {message.text}
        </div>
      )}

      <section className="registro-asistencia__results" aria-label="Atletas para registrar asistencia">
        <div className="registro-asistencia__section-heading">
          <div>
            <h2>Atletas</h2>
            <p>
              {isLoading
                ? 'Cargando página...'
                : `${pageData.total_resultados} resultados · ${pageData.cantidad_por_pagina} por página`}
            </p>
          </div>
          <div className="registro-asistencia__pagination" aria-label="Paginación">
            <button
              className="registro-asistencia__button registro-asistencia__button--secondary"
              type="button"
              onClick={() => changePage('anterior')}
              disabled={isLoading || !pageData.hay_anterior}
            >
              Anterior
            </button>
            <span>
              Página {pageData.total_paginas ? Math.min(numeroPagina, pageData.total_paginas) : 0} de {pageData.total_paginas}
            </span>
            <button
              className="registro-asistencia__button registro-asistencia__button--secondary"
              type="button"
              onClick={() => changePage('siguiente')}
              disabled={isLoading || !pageData.hay_siguiente}
            >
              Siguiente
            </button>
          </div>
        </div>

        {isLoading && (
          <div className="registro-asistencia__empty" role="status">
            Cargando atletas...
          </div>
        )}

        {!isLoading && pageData.results.length === 0 && (
          <div className="registro-asistencia__empty">
            No hay atletas pendientes de asistencia hoy con estos filtros.
          </div>
        )}

        {!isLoading && pageData.results.length > 0 && (
          <>
          <LeyendaRequeridos />
          <ul className="registro-asistencia__athlete-list">
            {pageData.results.map((athlete) => (
              <li
                className={`registro-asistencia__athlete ${athlete.pendiente ? 'is-pending' : 'is-registered'}`}
                key={athlete.fila_id}
              >
                <div className="registro-asistencia__athlete-info">
                  <span className="registro-asistencia__avatar" aria-hidden="true">
                    {athlete.nombre.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase()}
                  </span>
                  <div className="registro-asistencia__athlete-details">
                    <h3>{athlete.nombre}</h3>
                    <p>Cédula <strong>{athlete.cedula}</strong> · <span className="ref-usuario">Ref. {athlete.id}</span></p>
                    <p>Subárea: <strong>{athlete.subarea}</strong></p>
                    <p>
                      Turno: <strong>{athlete.turno_label}</strong> ({athlete.turno_horario})
                      {' · '}
                      Categoría: {athlete.categoria || 'No disponible'}
                    </p>
                    {!athlete.turno_abierto && (
                      <p className="registro-asistencia__turno-cerrado">
                        {athlete.turno_estado === 'pendiente' ? 'Su turno aún no empieza' : 'Su turno ya terminó'}:
                        solo se puede registrar Ausente o Justificado.
                      </p>
                    )}
                  </div>
                </div>

                <div className="registro-asistencia__actions">
                  <span className={`registro-asistencia__status ${athlete.pendiente ? 'is-pending' : 'is-registered'}`}>
                    {athlete.pendiente ? 'Pendiente hoy' : athlete.estado_asistencia_hoy}
                  </span>
                  <div className={`registro-asistencia__field registro-asistencia__field--status ${attendanceStatuses[athlete.fila_id] === 'Justificado' ? 'has-justification' : ''}`}>
                    <label htmlFor={`attendance-status-${athlete.fila_id}`}>Estado<Requerido /></label>
                    <select
                      id={`attendance-status-${athlete.fila_id}`}
                      value={attendanceStatuses[athlete.fila_id] || (athlete.turno_abierto ? 'Presente' : 'Ausente')}
                      onChange={(event) => setAttendanceStatuses((current) => ({
                        ...current,
                        [athlete.fila_id]: event.target.value,
                      }))}
                    >
                      <option value="Presente" disabled={!athlete.turno_abierto}>Presente</option>
                      <option value="Ausente">Ausente</option>
                      <option value="Justificado">Justificado</option>
                    </select>
                    {attendanceStatuses[athlete.fila_id] === 'Justificado' && (
                      <div className="registro-asistencia__justification">
                        <label htmlFor={`attendance-detail-${athlete.fila_id}`}>Detalle de la justificación<Requerido /></label>
                        <textarea
                          id={`attendance-detail-${athlete.fila_id}`}
                          placeholder="Escriba el motivo de la justificación..."
                          value={justificationDetails[athlete.fila_id] || ''}
                          onChange={(event) => setJustificationDetails((current) => ({
                            ...current,
                            [athlete.fila_id]: event.target.value,
                          }))}
                          required
                        />
                      </div>
                    )}
                  </div>
                  <button
                    className="registro-asistencia__button registro-asistencia__button--save"
                    type="button"
                    onClick={() => registerAttendance(athlete)}
                    disabled={savingAthleteId !== null}
                  >
                    {savingAthleteId === athlete.fila_id ? 'Guardando...' : 'Guardar'}
                  </button>
                </div>
              </li>
            ))}
          </ul>
          </>
        )}

        <div className="registro-asistencia__pagination registro-asistencia__pagination--bottom" aria-label="Paginación">
          <button
            className="registro-asistencia__button registro-asistencia__button--secondary"
            type="button"
            onClick={() => changePage('anterior')}
            disabled={isLoading || !pageData.hay_anterior}
          >
            Anterior
          </button>
          <span>
            Página {pageData.total_paginas ? Math.min(numeroPagina, pageData.total_paginas) : 0} de {pageData.total_paginas}
          </span>
          <button
            className="registro-asistencia__button registro-asistencia__button--secondary"
            type="button"
            onClick={() => changePage('siguiente')}
            disabled={isLoading || !pageData.hay_siguiente}
          >
            Siguiente
          </button>
        </div>
      </section>
    </section>
  );
}
