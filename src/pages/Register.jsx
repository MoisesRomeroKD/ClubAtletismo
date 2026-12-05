import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, Info } from 'lucide-react';
import { authService } from '../api/services/authService'; // Importación del servicio
import PasswordToggleButton from '../components/auth/PasswordToggleButton';
import CargaCircular from '../components/layout/CargaCircular';
import '../styles/pages/Register.css';
import { Requerido, LeyendaRequeridos } from '../components/layout/CamposRequeridos';
import { AYUDA_CLAVE, CLAVE_MAX, errorLongitudClave } from '../utils/contrasena';

// ==========================================================================
// VARIANTES PARA EL EFECTO DOBLE PUERTA
// ==========================================================================

const doorVariantsLeft = {
  initial: { x: '-100%', opacity: 0 },
  animate: {
    x: 0,
    opacity: 1,
    transition: {
      duration: 0.55,
      ease: [0.16, 1, 0.3, 1]
    }
  },
  exit: {
    x: '-100%',
    opacity: 0,
    transition: {
      duration: 0.45,
      ease: [0.7, 0, 0.84, 0]
    }
  }
};

const doorVariantsRight = {
  initial: { x: '100%', opacity: 0 },
  animate: {
    x: 0,
    opacity: 1,
    transition: {
      duration: 0.55,
      ease: [0.16, 1, 0.3, 1]
    }
  },
  exit: {
    x: '100%',
    opacity: 0,
    transition: {
      duration: 0.45,
      ease: [0.7, 0, 0.84, 0]
    }
  }
};

// ==========================================================================
// REGLAS DE VALIDACIÓN
// ==========================================================================

// Cédula: únicamente números, entre 7 y 8 dígitos.
// Cédula: de 1.000.000 a 49.999.999.
const CEDULA_REGEX = /^(?:[1-9]\d{6}|[1-4]\d{7})$/;

// OTP: exactamente 6 caracteres alfanuméricos.
const OTP_REGEX = /^[A-Za-z0-9]{6}$/;

// ==========================================================================
// LOCAL STORAGE
// ==========================================================================

const REGISTER_STORAGE_KEY = 'elite_track_register_state';
const REGISTER_ATTEMPTS_KEY = 'elite_track_register_attempts';

// Al terminar el registro: 2 s "Usuario registrado" y 2 s "Abriendo tu cuenta"; luego entra a su panel.
const MENSAJE_REGISTRADO_MS = 2000;
const MENSAJE_ABRIENDO_MS = 2000;
const ROLES_CON_PANEL = ['admin', 'entrenador', 'atleta'];

export default function Register({ setRole }) {
  const navigate = useNavigate();
  // null | 'registrado' | 'abriendo'
  const [faseFinal, setFaseFinal] = useState(null);
  const [registerStep, setRegisterStep] = useState(1);
  const [isLoading, setIsLoading] = useState(false); // Estado de carga para la API
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [showNotification, setShowNotification] = useState(false);
  const [notificationMsg, setNotificationMsg] = useState("");

  const [currentQuote, setCurrentQuote] = useState(0);

  // Código OTP ingresado
  const [enteredOtp, setEnteredOtp] = useState("");

  // Datos del formulario
  const [registerData, setRegisterData] = useState({
    cedula: '',
    password: '',
    confirmPassword: ''
  });

  // ==========================================================================
  // FRASES MOTIVACIONALES
  // ==========================================================================

  const quotes = [
    {
      text: "El secreto es nunca rendirse, es seguir luchando por lo que quieres, por tus sueños. Los sueños se hacen realidad, pero tienes que trabajar duro para conseguirlos.",
      author: "Yulimar Rojas"
    },
    {
      text: "La fe y la preparación no conocen límites fronterizos.",
      author: "Asnoldo Devonish"
    },
    {
      text: "Cada salto es un desafío personal; la garrocha no solo se trata de altura, se trata de confiar en tu preparación mental antes de despegar.",
      author: "Robeilys Peinado"
    },
    {
      text: "No pienso en los límites. No me pongo límites. Siempre trato de trabajar duro, creer en mí mismo y esforzarme al máximo.",
      author: "Usain Bolt"
    },
    {
      text: "Todos tenemos sueños. Pero para hacerlos realidad, se necesita una determinación increíble, dedicación, autodisciplina y esfuerzo.",
      author: "Jesse Owens"
    },
    {
      text: "No human is limited.",
      author: "Eliud Kipchoge"
    },
    {
      text: "Nunca subestimes el poder de los sueños y la influencia del espíritu humano. Todos tenemos el mismo potencial: el poder de hacer realidad nuestros sueños.",
      author: "Wilma Rudolph"
    },
    {
      text: "La vida es un juego. Si quieres ganar, tienes que jugar con el corazón.",
      author: "Carl Lewis"
    },
    {
      text: "Cada milésima de segundo en la pista se gana en las horas de silencio del gimnasio.",
      author: 'C.E.T.D. "Caracas"'
    }
  ];

  // ==========================================================================
  // VALIDACIONES DE FORMATO
  // ==========================================================================

  const isCedulaValid = CEDULA_REGEX.test(registerData.cedula);
  const isOtpValid = OTP_REGEX.test(enteredOtp);

  // ==========================================================================
  // RESTAURAR PROGRESO DEL REGISTRO
  // ==========================================================================

  useEffect(() => {
    try {
      const savedRegister = localStorage.getItem(REGISTER_STORAGE_KEY);
      if (!savedRegister) return;

      const parsedRegister = JSON.parse(savedRegister);

      if (parsedRegister && typeof parsedRegister === 'object') {
        const savedStep = Number(parsedRegister.registerStep);

        if ([1, 2, 3].includes(savedStep)) {
          setRegisterStep(savedStep);
        }

        setRegisterData(prev => ({
          ...prev,
          cedula: typeof parsedRegister.cedula === 'string' ? parsedRegister.cedula : ''
        }));
      }
    } catch (error) {
      console.error("No se pudo restaurar el progreso del registro:", error);
      localStorage.removeItem(REGISTER_STORAGE_KEY);
    }
  }, []);

  // ==========================================================================
  // GUARDAR PROGRESO DEL REGISTRO
  // ==========================================================================

  useEffect(() => {
    try {
      localStorage.setItem(
        REGISTER_STORAGE_KEY,
        JSON.stringify({
          registerStep,
          cedula: registerData.cedula
        })
      );
    } catch (error) {
      console.error("No se pudo guardar el progreso del registro:", error);
    }
  }, [registerStep, registerData.cedula]);

  // ==========================================================================
  // CAMBIO DE FRASES
  // ==========================================================================

  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentQuote(prev => (prev + 1) % quotes.length);
    }, 6000);

    return () => clearInterval(interval);
  }, [quotes.length]);

  // ==========================================================================
  // NOTIFICACIONES
  // ==========================================================================

  const triggerNotification = (msg) => {
    setNotificationMsg(msg);
    setShowNotification(true);

    setTimeout(() => {
      setShowNotification(false);
    }, 4000);
  };

  // ==========================================================================
  // OBTENER INTENTOS DE VALIDACIÓN
  // ==========================================================================

  const getValidationAttempts = () => {
    try {
      const attempts = Number(localStorage.getItem(REGISTER_ATTEMPTS_KEY) || '0');
      return Number.isFinite(attempts) && attempts >= 0 ? attempts : 0;
    } catch {
      return 0;
    }
  };

  // ==========================================================================
  // CAMBIOS DEL FORMULARIO
  // ==========================================================================

  const handleRegisterChange = (e) => {
    const { name, value } = e.target;

    if (name === 'cedula') {
      const numericValue = value.replace(/[^0-9]/g, '');

      if (numericValue.length > 8) {
        try {
          const currentAttempts = getValidationAttempts();
          localStorage.setItem(REGISTER_ATTEMPTS_KEY, String(currentAttempts + 1));
        } catch (error) {
          console.error("No se pudo registrar el intento:", error);
        }
        triggerNotification("⚠️ La cédula no puede superar los 8 dígitos.");
      }

      const limitedValue = numericValue.slice(0, 8);
      setRegisterData(prev => ({ ...prev, cedula: limitedValue }));
      return;
    }

    setRegisterData(prev => ({ ...prev, [name]: value }));
  };

  const handleOtpChange = (e) => {
    const value = e.target.value;
    const alphanumericValue = value.replace(/[^A-Za-z0-9]/g, '');
    const limitedValue = alphanumericValue.slice(0, 6);
    setEnteredOtp(limitedValue);
  };

  // ==========================================================================
  // PASO 1: VALIDACIÓN DE CÉDULA CON EL BACKEND
  // ==========================================================================

  const handleValidateCedula = async () => {
    const { cedula } = registerData;

    if (!cedula || !isCedulaValid) {
      triggerNotification("⚠️ Ingrese una cédula válida.");
      return;
    }

    const attempts = getValidationAttempts();
    if (attempts >= 3) {
      triggerNotification("🚫 Se alcanzó el límite de intentos de validación.");
      return;
    }

    try {
      setIsLoading(true);
      const response = await authService.requestOtp(cedula);
      
      triggerNotification(response.message || "Se envió un mensaje a su correo con el código a ingresar.");
      setRegisterStep(2);
      
    } catch (error) {
      localStorage.setItem(REGISTER_ATTEMPTS_KEY, String(attempts + 1));
      
      const errorMsg = error.response?.data?.message || error.response?.data?.detail || "Error al conectar con el servidor.";
      triggerNotification(`⚠️ ${errorMsg}`);
    } finally {
      setIsLoading(false);
    }
  };

  // ==========================================================================
  // PASO 2: VALIDACIÓN DEL OTP CON EL BACKEND
  // ==========================================================================

  const handleVerifyOtp = async () => {
    if (!enteredOtp || !isOtpValid) {
      triggerNotification("⚠️ Código OTP inválido.");
      return;
    }

    try {
      setIsLoading(true);
      const response = await authService.verifyOtp(registerData.cedula, enteredOtp);
      
      triggerNotification(response.message || "✅ Verificación exitosa.");
      setRegisterStep(3);
      
    } catch (error) {
      const errorMsg = error.response?.data?.message || error.response?.data?.detail || "El código OTP es inválido o expiró.";
      triggerNotification(`⚠️ ${errorMsg}`);
    } finally {
      setIsLoading(false);
    }
  };

  // ==========================================================================
  // PASO 3: REGISTRO FINAL EN LA BASE DE DATOS
  // ==========================================================================

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    if (registerStep !== 3) return;

    if (!registerData.password || !registerData.confirmPassword) {
      triggerNotification("⚠️ Por favor complete ambos campos de contraseña.");
      return;
    }

    if (registerData.password !== registerData.confirmPassword) {
      triggerNotification("⚠️ Las contraseñas no coinciden.");
      return;
    }

    const errorLongitud = errorLongitudClave(registerData.password);
    if (errorLongitud) {
      triggerNotification(`⚠️ ${errorLongitud}`);
      return;
    }
    if (/^\d+$/.test(registerData.password)) {
      triggerNotification("⚠️ La contraseña no puede tener solo números.");
      return;
    }

    try {
      setIsLoading(true);
      const payload = {
        cedula: registerData.cedula,
        codigo: enteredOtp,
        password: registerData.password,
        confirm_password: registerData.confirmPassword
      };

      const response = await authService.completeRegistration(payload);

      localStorage.removeItem(REGISTER_STORAGE_KEY);
      localStorage.removeItem(REGISTER_ATTEMPTS_KEY);

      if (response.access && ROLES_CON_PANEL.includes(response.role)) {
        setFaseFinal('registrado');
        setTimeout(() => setFaseFinal('abriendo'), MENSAJE_REGISTRADO_MS);
        // Con el rol, las rutas llevan solas a /admin/home, /entrenador/home o /atleta/home.
        setTimeout(() => setRole(response.role), MENSAJE_REGISTRADO_MS + MENSAJE_ABRIENDO_MS);
      } else {
        // Sin sesión (caso raro): el registro sí quedó; entra desde el login con su correo.
        triggerNotification(response.message || "🏆 ¡Inscripción exitosa! Registro completado.");
        setTimeout(() => navigate('/login'), MENSAJE_REGISTRADO_MS);
      }

    } catch (error) {
      const errorMsg = error.response?.data?.message || error.response?.data?.detail || "Error al completar el registro.";
      triggerNotification(`⚠️ ${errorMsg}`);
    } finally {
      setIsLoading(false);
    }
  };

  // ==========================================================================
  // REENVIAR OTP
  // ==========================================================================

  const handleResendOtp = async () => {
    if (isLoading) return;
    try {
      setIsLoading(true);
      setEnteredOtp("");
      const response = await authService.requestOtp(registerData.cedula);
      triggerNotification(response.message || "Se envió un mensaje a su correo con el código a ingresar.");
    } catch (error) {
      triggerNotification(`⚠️ ${error.response?.data?.message || error.response?.data?.detail || "No se pudo reenviar el código."}`);
    } finally {
      setIsLoading(false);
    }
  };

  // ==========================================================================
  // CAMBIO DE PASO CONTROLADO
  // ==========================================================================

  const goToStep = (step) => {
    if (![1, 2, 3].includes(step)) return;
    setRegisterStep(step);
  };

  // ==========================================================================
  // RENDER
  // ==========================================================================

  return (
    <div className="auth-fullscreen-container">

      {/* ======================================================================
          PUERTA IZQUIERDA: PISTA INMERSIVA
      ====================================================================== */}

      <motion.div
        className="auth-hype-column"
        variants={doorVariantsLeft}
        initial="initial"
        animate="animate"
        exit="exit"
      >
        <div className="hype-quote-box">
          <p className="hype-quote">
            "{quotes[currentQuote].text}"
          </p>

          <p className="hype-author">
            // {quotes[currentQuote].author}
          </p>
        </div>

        <div className="hype-footer">
          <div className="hype-inst">
            C.E.T.D. &quot;CARACAS&quot;
          </div>
        </div>
      </motion.div>

      {/* ======================================================================
          PUERTA DERECHA: REGISTRO DINÁMICO
      ====================================================================== */}

      <motion.div
        className="auth-form-column"
        variants={doorVariantsRight}
        initial="initial"
        animate="animate"
        exit="exit"
      >
        <div className="form-card-wrapper">

          <div className="auth-switcher">
            <span className="switch-tab active">
              REGISTRARSE
            </span>
          </div>

          <form
            onSubmit={handleRegisterSubmit}
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '0.5rem'
            }}
          >
            <LeyendaRequeridos />

            {/* ==================================================================
                PASO 1
            ================================================================== */}

            {registerStep === 1 && (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.5rem'
                }}
              >
                <div className="register-step-indicator">
                  PASO 1 DE 3 // CÉDULA
                </div>

                <div className="auth-form-group">
                  <label className="auth-form-label">
                    Cédula<Requerido />
                  </label>

                  <input
                    type="text"
                    name="cedula"
                    required
                    inputMode="numeric"
                    pattern="[1-9][0-9]{6}|[1-4][0-9]{7}"
                    maxLength={8}
                    value={registerData.cedula}
                    onChange={handleRegisterChange}
                    className="auth-input-line"
                    placeholder="Ingrese su número de cédula"
                    disabled={isLoading}
                  />
                </div>

                <button
                  type="button"
                  onClick={handleValidateCedula}
                  disabled={!isCedulaValid || isLoading}
                  className="auth-btn-skew"
                  style={{
                    marginTop: '1.5rem',
                    opacity: isCedulaValid && !isLoading ? 1 : 0.5,
                    cursor: isCedulaValid && !isLoading ? 'pointer' : 'not-allowed'
                  }}
                >
                  <span className="auth-btn-text">
                    {isLoading ? 'VALIDANDO...' : 'VALIDAR CÉDULA ➔'}
                  </span>
                </button>
              </div>
            )}

            {/* ==================================================================
                PASO 2
            ================================================================== */}

            {registerStep === 2 && (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.5rem'
                }}
              >
                <div className="register-step-indicator">
                  PASO 2 DE 3 // VERIFICACIÓN DE SEGURIDAD (OTP)
                </div>

                <p
                  className="auth-form-label"
                  style={{
                    textTransform: 'none',
                    color: 'var(--clr-gris-base)',
                    fontSize: '0.9rem',
                    marginBottom: '1rem',
                    lineHeight: '1.4'
                  }}
                >
                  Se envió un mensaje a su correo con el código a ingresar.
                  El código vence en 10 minutos y tiene 5 intentos.
                </p>

                <div
                  className="auth-form-group"
                  style={{
                    marginBottom: '1.5rem'
                  }}
                >
                  <label className="auth-form-label">
                    Código de Verificación (OTP)<Requerido />
                  </label>

                  <input
                    type="text"
                    maxLength={6}
                    inputMode="text"
                    autoComplete="one-time-code"
                    value={enteredOtp}
                    onChange={handleOtpChange}
                    className="auth-input-line"
                    style={{
                      letterSpacing: '4px',
                      textAlign: 'center',
                      fontSize: '1.2rem',
                      fontWeight: 'bold'
                    }}
                    placeholder="ABC123"
                    disabled={isLoading}
                  />
                </div>

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'flex-end',
                    marginBottom: '1.5rem'
                  }}
                >
                  <button
                    type="button"
                    onClick={handleResendOtp}
                    disabled={isLoading}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--auth-secondary, #ff3b30)',
                      cursor: isLoading ? 'not-allowed' : 'pointer',
                      fontSize: '0.8rem',
                      fontWeight: 'bold',
                      textDecoration: 'underline',
                      opacity: isLoading ? 0.5 : 1
                    }}
                  >
                    ¿No recibiste el código? Reenviar
                  </button>
                </div>

                <div
                  style={{
                    display: 'flex',
                    gap: '1rem'
                  }}
                >
                  <button
                    type="button"
                    onClick={() => goToStep(1)}
                    disabled={isLoading}
                    className="auth-btn-skew auth-btn-secondary"
                    style={{ 
                      flex: 1, 
                      opacity: isLoading ? 0.5 : 1,
                      cursor: isLoading ? 'not-allowed' : 'pointer'
                    }}
                  >
                    <span className="auth-btn-text">
                      ATRÁS
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleVerifyOtp}
                    disabled={!isOtpValid || isLoading}
                    className="auth-btn-skew"
                    style={{
                      flex: 1.5,
                      opacity: isOtpValid && !isLoading ? 1 : 0.5,
                      cursor: isOtpValid && !isLoading ? 'pointer' : 'not-allowed'
                    }}
                  >
                    <span className="auth-btn-text">
                      {isLoading ? 'VERIFICANDO...' : 'VERIFICAR CÓDIGO ➔'}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {/* ==================================================================
                PASO 3
            ================================================================== */}

            {registerStep === 3 && (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.5rem'
                }}
              >
                <div className="register-step-indicator">
                  PASO 3 DE 3 // CREDENCIALES DE ACCESO
                </div>

                {/* El usuario para entrar es el correo donde llegó el código: no se elige. */}
                <p className="register-nota-usuario">
                  Para entrar usarás el correo donde recibiste el código y la contraseña que crees aquí.
                </p>

                {/* CONTRASEÑA */}
                <div className="auth-form-group">
                  <label className="auth-form-label">
                    Establecer Contraseña<Requerido />
                  </label>

                  <div className="password-input-wrapper">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      name="password"
                      required
                      value={registerData.password}
                      onChange={handleRegisterChange}
                      className="auth-input-line password-input-with-toggle"
                      placeholder={AYUDA_CLAVE}
                      maxLength={CLAVE_MAX}
                      autoComplete="new-password"
                      disabled={isLoading}
                    />
                    <PasswordToggleButton
                      isVisible={showPassword}
                      onToggle={() => setShowPassword((visible) => !visible)}
                    />
                  </div>
                </div>

                {/* CONFIRMAR CONTRASEÑA */}
                <div
                  className="auth-form-group"
                  style={{
                    marginBottom: '2rem'
                  }}
                >
                  <label className="auth-form-label">
                    Confirmar Contraseña<Requerido />
                  </label>

                  <div className="password-input-wrapper">
                    <input
                      type={showConfirmPassword ? 'text' : 'password'}
                      name="confirmPassword"
                      required
                      maxLength={CLAVE_MAX}
                      value={registerData.confirmPassword}
                      onChange={handleRegisterChange}
                      className="auth-input-line password-input-with-toggle"
                      placeholder="Repita la contraseña"
                      autoComplete="new-password"
                      disabled={isLoading}
                    />
                    <PasswordToggleButton
                      isVisible={showConfirmPassword}
                      onToggle={() => setShowConfirmPassword((visible) => !visible)}
                    />
                  </div>
                </div>

                <div
                  style={{
                    display: 'flex',
                    gap: '1rem'
                  }}
                >
                  <button
                    type="button"
                    onClick={() => goToStep(2)}
                    disabled={isLoading}
                    className="auth-btn-skew auth-btn-secondary"
                    style={{ 
                      flex: 1,
                      opacity: isLoading ? 0.5 : 1,
                      cursor: isLoading ? 'not-allowed' : 'pointer'
                    }}
                  >
                    <span className="auth-btn-text">
                      ATRÁS
                    </span>
                  </button>

                  <button
                    type="submit"
                    disabled={isLoading}
                    className="auth-btn-skew"
                    style={{ 
                      flex: 1.5,
                      opacity: isLoading ? 0.5 : 1,
                      cursor: isLoading ? 'not-allowed' : 'pointer'
                    }}
                  >
                    <span className="auth-btn-text">
                      {isLoading ? 'PROCESANDO...' : 'FINALIZAR INSCRIPCIÓN'}
                    </span>
                  </button>
                </div>
              </div>
            )}

          </form>
        </div>
      </motion.div>

      {/* ======================================================================
          TOAST NOTIFICATION
      ====================================================================== */}

      {showNotification && (
        <div className="hud-toast">
          <Info size={20} style={{ color: 'var(--auth-secondary, #ff3b30)' }} aria-hidden="true" />

          <span>
            {notificationMsg}
          </span>
        </div>
      )}

      {faseFinal === 'registrado' && (
        <div className="register-fin" role="status" aria-live="polite">
          <CheckCircle2 className="register-fin__icono" aria-hidden="true" />
          <h2 className="register-fin__titulo">¡Usuario registrado!</h2>
          <p className="register-fin__texto">Tu registro se completó correctamente.</p>
        </div>
      )}
      {faseFinal === 'abriendo' && (
        <CargaCircular duracion={MENSAJE_ABRIENDO_MS} meta={50} texto="Abriendo tu cuenta" pantallaCompleta />
      )}

    </div>
  );
}