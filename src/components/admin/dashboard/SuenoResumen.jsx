import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import UserService from '../../../api/services/Userservice';
import { useApplicationPermissions } from '../../../context/ApplicationPermissionsContext';
import '../../../styles/components/admin/dashboard/SuenoResumen.css';

/* Calidad del sueño de hoy en el dashboard principal: quiénes faltan por registrar es lo que hay que
   atender cada día (reemplaza al resumen de antropometría, que se mide cada 3 meses). */
export default function SuenoResumen() {
  const { hasPermission } = useApplicationPermissions();
  const puedeVer = hasPermission('ver_descanso');
  const navigate = useNavigate();
  const [estado, setEstado] = useState({ data: null, error: '' });

  useEffect(() => {
    if (!puedeVer) return undefined;
    let activo = true;
    UserService.getSuenoAdminResumen('week')
      .then((data) => { if (activo) setEstado({ data, error: '' }); })
      .catch(() => { if (activo) setEstado({ data: null, error: 'No se pudo cargar el resumen de sueño.' }); });
    return () => { activo = false; };
  }, [puedeVer]);

  if (!puedeVer) return null;

  const { data, error } = estado;
  const pendientes = data?.pendientes_hoy ?? 0;

  return (
    <section className="sueno-resumen">
      <header className="sueno-resumen-header">
        <div>
          <h2>Calidad del sueño hoy</h2>
          <p>Registro diario de todo el club: cada atleta debe cargar cómo durmió.</p>
        </div>
        <div className="sueno-resumen-links">
          <button type="button" onClick={() => navigate('/admin/sueno/pendientes')}>Ver pendientes</button>
          <button type="button" onClick={() => navigate('/admin/sueno/general')}>Ver general</button>
        </div>
      </header>

      {error && <p className="sueno-resumen-error" role="alert">{error}</p>}
      {!data && !error && <p className="sueno-resumen-vacio">Cargando resumen...</p>}

      {data && (
        <>
          <div className="sueno-resumen-metricas">
            <article>
              <span>Faltan por registrar hoy</span>
              <strong className={pendientes ? 'sueno-resumen-alerta' : 'sueno-resumen-ok'}>{pendientes}</strong>
            </article>
            <article>
              <span>Registraron hoy</span>
              <strong>{data.registrados_hoy}<small> / {data.total_atletas} atletas</small></strong>
            </article>
            <article>
              <span>Calidad promedio (7 días)</span>
              <strong>{data.promedio_periodo ? data.promedio_periodo : '—'}<small> / 10</small></strong>
            </article>
          </div>

          <div className="sueno-resumen-avance">
            <div
              className="sueno-resumen-barra"
              role="progressbar"
              aria-valuenow={data.porcentaje_registrados}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Atletas que registraron su sueño hoy"
            >
              <span style={{ width: `${data.porcentaje_registrados}%` }} />
            </div>
            <small>{data.porcentaje_registrados}% registrado hoy</small>
          </div>
        </>
      )}
    </section>
  );
}
