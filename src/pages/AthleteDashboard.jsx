import React, { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import MainNav from '../components/layout/user/MainNav';
import UserService from '../api/services/Userservice';
import '../styles/pages/AthleteDashboard.css';

import SleepQualityDashboard from '../components/atleta/AthleteSleep/SleepQualityDashboard'; 
import HistorialSuenoAtleta from '../components/atleta/AthleteSleep/HistorialSuenoAtleta';
import AsistenciaAtletaView from '../components/atleta/asistencia/AsistenciaAtletaView';
import AntropometriaAtletaView from '../components/atleta/antropometria/AntropometriaAtletaView';
import HomeAtleta from '../components/atleta/home/HomeAtleta';
import TestsAtleta from '../components/atleta/tests/TestsAtleta';
import PerfilAtleta from '../components/atleta/perfil/PerfilAtleta';
import RutinasAtleta from '../components/atleta/rutinas/RutinasAtleta';
import CargaCircular from '../components/layout/CargaCircular';

const ATHLETE_ROUTE_PATHS = {
  home: '/atleta/home',
  tests: '/atleta/tests',
  asistencias: '/atleta/asistencias',
  antropometria: '/atleta/antropometria',
  sueno: '/atleta/sueno',
  sueno_historial: '/atleta/sueno-historial',
  perfil: '/atleta/perfil',
  rutina: '/atleta/rutina',
};

export default function AthleteDashboard({ onActionChange, onLogout, isDarkMode, onToggleTheme }) {
  const location = useLocation();
  const navigate = useNavigate();
  const legacyRouteActions = {
    '/atleta/dashboard': 'home',
    '/atleta/asistencia': 'asistencias',
  };
  const routeActiveAction = Object.entries(ATHLETE_ROUTE_PATHS)
    .find(([, path]) => path === location.pathname)?.[0]
    || legacyRouteActions[location.pathname];
  const effectiveAction = routeActiveAction || 'home';

  const handleTabChange = (newTab) => {
    const path = ATHLETE_ROUTE_PATHS[newTab];
    if (path) navigate(path);
    if (onActionChange && typeof onActionChange === 'function') {
      onActionChange(newTab);
    }
  };

  const [userData] = useState(() => ({
    name: localStorage.getItem('user_name') || localStorage.getItem('userName') || '',
    id: localStorage.getItem('user_id') || localStorage.getItem('userId'),
  }));
  const [sleepData, setSleepData] = useState([]);
  const [sleepLoading, setSleepLoading] = useState(false);
  const historialPedido = useRef(false);

  // El historial de sueño solo lo usan sus dos pantallas: se pide al entrar a la primera, una vez.
  const enSeccionSueno = effectiveAction === 'sueno' || effectiveAction === 'sueno_historial';
  const cargarHistorialSueno = () => {
    if (!userData.id) return Promise.resolve();
    return UserService.getSleepHistoryByAthlete(userData.id)
      .then((res) => {
        const historial = res?.historial || res;
        setSleepData(Array.isArray(historial) ? historial : []);
      })
      .catch((error) => {
        historialPedido.current = false;
        console.error('Error al cargar el historial de sueño:', error);
      });
  };

  useEffect(() => {
    if (!enSeccionSueno || historialPedido.current) return;
    historialPedido.current = true;
    setSleepLoading(true);
    cargarHistorialSueno().finally(() => setSleepLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enSeccionSueno]);

  // El inicio, los tests y los análisis de sueño y asistencia usan todo el ancho (sus propias grillas se reorganizan según la pantalla).
  const anchoCompleto = ['home', 'tests', 'sueno_historial', 'asistencia', 'asistencias'].includes(effectiveAction);

  return (
    <MainNav
      role="atleta"
      roleTitle="Atleta"
      activeTab={effectiveAction}
      onTabChange={handleTabChange}
      onLogout={onLogout}
      isDarkMode={isDarkMode}
      onToggleTheme={onToggleTheme}
    >
      <div className="dashboard-page" style={{ padding: '1.5rem', backgroundColor: 'var(--bg-main)', minHeight: '100vh' }}>
        <div className="dashboard-content" style={{ width: '100%', maxWidth: anchoCompleto ? 'none' : '1200px', margin: '0 auto', padding: anchoCompleto ? 0 : undefined }}>

          {/* VISTA HOME (datos reales del backend) */}
          {effectiveAction === 'home' && (
            <HomeAtleta onNavigate={handleTabChange} />
          )}

          {/* VISTA RUTINA: sus planes con filtros (misma vista que el entrenador) */}
          {effectiveAction === 'rutina' && <RutinasAtleta />}

          {/* VISTA SUEÑO */}
          {enSeccionSueno && sleepLoading && <CargaCircular texto="Cargando" />}

          {effectiveAction === 'sueno' && !sleepLoading && (
            <SleepQualityDashboard
              historial={sleepData}
              onRegistrado={cargarHistorialSueno}
            />
          )}

          {/* VISTA HISTORIAL DE SUEÑO */}
          {effectiveAction === 'sueno_historial' && !sleepLoading && (
            <HistorialSuenoAtleta sleepData={sleepData} />
          )}

          {/* VISTA ASISTENCIA */}
          {(effectiveAction === 'asistencia' || effectiveAction === 'asistencias') && (
            <AsistenciaAtletaView athleteId={userData.id} athleteName={userData.name} />
          )}

          {/* VISTA TESTS (solo consulta) */}
{effectiveAction === 'tests' && <TestsAtleta />}

{/* VISTA ANTROPOMETRÍA */}
{(effectiveAction === 'antropometria' || effectiveAction === 'antropometría') && (
  <div className="dashboard-card width-full" style={{ padding: '1.5rem', backgroundColor: 'var(--bg-card)', borderRadius: '12px' }}>
    <AntropometriaAtletaView
      athleteId={userData.id}
      athleteName={userData.name}
    />
  </div>
)}

{/* MI PERFIL: datos, entrenadores y representante (aún sin conectar al backend) */}
{effectiveAction === 'perfil' && <PerfilAtleta />}

        </div>
      </div>
    </MainNav>
  );
}