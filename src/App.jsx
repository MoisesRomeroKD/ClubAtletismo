import React, { useState, useEffect } from "react";
import { revocarSesionEnServidor } from './api/cerrarSesion.js';
import { vigilarFechas } from './utils/vigilarFechas';
import { BrowserRouter as Router, useNavigate } from "react-router-dom";

import { ThemeProvider } from "./context/ThemeContext";
import {
  LayoutProvider,
  useLayout
} from "./context/LayoutContext";
import { useTheme } from "./context/ThemeContext";
import { ApplicationPermissionsProvider } from "./context/ApplicationPermissionsContext";

import AppRoutes from "./routes/AppRoutes";
import ConnectivityBanner from "./components/layout/ConnectivityBanner";
import ServidorIniciando from "./components/layout/ServidorIniciando";
import Notificaciones from "./components/layout/Notificaciones";
import DialogoConfirmacion from "./components/layout/DialogoConfirmacion";

import TopbarPublic from "./components/layout/public/TopbarPublic";
import SidebarPublic from "./components/layout/public/SidebarPublic";

import "./App.css";

function AppContent({
  role,
  setRole,
  currentAction,
  setCurrentAction,
  handleLogout
}) {
  const navigate = useNavigate();
  const {
    isSidebarOpen,
    toggleSidebar
  } = useLayout();
  const { isDarkMode, toggleTheme } = useTheme();

  useEffect(() => {
    const handleSessionExpired = () => {
      handleLogout();
      navigate('/login', {
        replace: true,
        state: { sessionExpired: true },
      });
    };

    window.addEventListener('auth:session-expired', handleSessionExpired);
    return () => window.removeEventListener('auth:session-expired', handleSessionExpired);
  }, [handleLogout, navigate]);

  return (
    <div
      style={{
        width: '100%',
        maxWidth: '100%',
        minWidth: 0,
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        margin: 0,
        padding: 0
      }}
    >
      {/* TOPBAR PÚBLICO */}
      {!role && (
        <TopbarPublic
          role={role}
          toggleSidebar={toggleSidebar}
        />
      )}

      {/* SIDEBAR PÚBLICO */}
      {!role && (
        <SidebarPublic
          isOpen={isSidebarOpen}
          toggleSidebar={toggleSidebar}
        />
      )}

      {/* CONTENIDO PRINCIPAL */}
      <div
        className={
          role
            ? 'private-layout-container'
            : 'landing-layout'
        }
        style={{
          display: 'flex',
          flex: 1,
          width: '100%',
          maxWidth: '100%',
          minWidth: 0,
          overflow: 'hidden',
          position: 'relative'
        }}
      >
        <div
          className="main-content-wrapper"
          style={{
            width: '100%',
            maxWidth: '100%',
            minWidth: 0,
            flex: 1
          }}
        >
          <AppRoutes
            role={role}
            setRole={setRole}
            currentAction={currentAction}
            setCurrentAction={setCurrentAction}
            handleLogout={handleLogout}
            isDarkMode={isDarkMode}
            toggleTheme={toggleTheme}
          />
        </div>
      </div>
    </div>
  );
}

// Los únicos roles con panel. Cualquier otro valor guardado se descarta (no se asume ninguno).
const ROLES_VALIDOS = ['admin', 'entrenador', 'atleta'];
const rolValido = (valor) => {
  const rol = String(valor || '').toLowerCase().trim();
  return ROLES_VALIDOS.includes(rol) ? rol : null;
};

export default function App() {
  /* ==========================================================
     INICIALIZACIÓN DEL ROL NORMALIZADO
     ========================================================== */
  const [role, setRoleState] = useState(() => {
    const savedRole = localStorage.getItem('user_role');
    const savedToken = localStorage.getItem('token');

    if (!rolValido(savedRole) || !savedToken) {
      if (savedRole) localStorage.removeItem('user_role');
      if (savedToken) localStorage.removeItem('token');
      return null;
    }

    return rolValido(savedRole);
  });

  const [currentAction, setCurrentAction] = useState("home");

  /* ==========================================================
     SETTER GARANTIZADO EN MINÚSCULAS
     ========================================================== */
  const setRole = (newRole) => {
    setRoleState(rolValido(newRole));
  };

  /* ==========================================================
     SINCRONIZACIÓN DEL ROL (EVENTO STORAGE MULTI-PESTAÑA)
     ========================================================== */
  useEffect(() => {
    // Solo LEE: nunca borra datos de la sesión. Al iniciar sesión en otra pestaña los datos se guardan
    // uno por uno (primero el token, después el rol); si aquí se borraba lo que parecía incompleto, se
    // borraba el token recién guardado y la pestaña donde se inició sesión volvía al login.
    const syncRole = (evento) => {
      const clavesDeSesion = ['token', 'refresh_token', 'user_role'];
      if (evento?.key && !clavesDeSesion.includes(evento.key)) return;

      const stored = rolValido(localStorage.getItem('user_role'));
      const storedToken = localStorage.getItem('token');

      // Sesión completa (se inició en otra pestaña): se entra también aquí.
      if (stored && storedToken) {
        setRoleState(stored);
        setCurrentAction("home");
        return;
      }

      // Sesión cerrada en otra pestaña (ya no queda ningún dato): se sale también aquí.
      if (clavesDeSesion.every((clave) => !localStorage.getItem(clave))) {
        setRoleState(null);
        setCurrentAction("home");
      }
      // A medio guardar o a medio borrar: se espera al siguiente evento.
    };

    window.addEventListener('storage', syncRole);

    return () => {
      window.removeEventListener('storage', syncRole);
    };
  }, []);

  /* ==========================================================
     FECHAS ESCRITAS A MANO FUERA DE RANGO (todos los campos de fecha)
     ========================================================== */
  useEffect(() => vigilarFechas(), []);

  /* ==========================================================
     LOGOUT COMPLETO
     ========================================================== */
  const handleLogout = () => {
    revocarSesionEnServidor();
    [
      'token',
      'refresh_token',
      'user_role',
      'user_name',
      'user_id'
    ].forEach(
      key => localStorage.removeItem(key)
    );

    setRoleState(null);
    setCurrentAction("home");
  };

  /* ==========================================================
     RENDER
     ========================================================== */
  return (
    <ThemeProvider>
      <LayoutProvider>
        <ConnectivityBanner />
        <ServidorIniciando />
        <Notificaciones />
        <DialogoConfirmacion />
        <Router>
          <ApplicationPermissionsProvider role={role}>
            <AppContent
              role={role}
              setRole={setRole}
              currentAction={currentAction}
              setCurrentAction={setCurrentAction}
              handleLogout={handleLogout}
            />
          </ApplicationPermissionsProvider>
        </Router>
      </LayoutProvider>
    </ThemeProvider>
  );
}