import { useEffect, useRef, useState } from 'react';
import { Accessibility, Pencil, Plus, Save, Trash2, X } from 'lucide-react';
import UserService from '../../api/services/Userservice';
import '../../styles/components/admin/CategoriasDeportivasAdmin.css';
import '../../styles/components/admin/DiscapacidadesAdmin.css';
import { Requerido, LeyendaRequeridos } from '../layout/CamposRequeridos';
import InfoAyuda from '../layout/InfoAyuda';
import { confirmar } from '../../utils/confirmar';
import { llevarAlFormulario } from '../../utils/llevarAlFormulario';

/*
 * Catálogo de discapacidades (permiso gestionar_discapacidades). Un atleta puede tener varias y una
 * discapacidad, varios atletas: se asignan en Atletas → Editar y en el preregistro.
 * Una discapacidad asignada a atletas no se elimina (el backend lo impide).
 * Misma interfaz que Categorías de atletas (usa sus estilos sport-category-*).
 */
const VACIO = { nombre: '', observacion: '' };
const MAX_PALABRAS = 300;

const mensajeError = (error, porDefecto) => {
  const data = error?.response?.data;
  if (typeof data?.detail === 'string') return data.detail;
  const primero = data && typeof data === 'object' ? Object.values(data).flat()[0] : '';
  return typeof primero === 'string' ? primero : porDefecto;
};

export default function DiscapacidadesAdmin() {
  const [lista, setLista] = useState({ cargando: true, filas: [], error: '' });
  const [form, setForm] = useState(VACIO);
  const [editorAbierto, setEditorAbierto] = useState(false);
  const [editandoId, setEditandoId] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [eliminandoId, setEliminandoId] = useState(null);
  const [mensaje, setMensaje] = useState({ tipo: '', texto: '' });
  const [recarga, setRecarga] = useState(0);
  const formRef = useRef(null);

  useEffect(() => {
    let activo = true;
    UserService.getDiscapacidades()
      .then((filas) => { if (activo) setLista({ cargando: false, filas: Array.isArray(filas) ? filas : [], error: '' }); })
      .catch((error) => { if (activo) setLista({ cargando: false, filas: [], error: mensajeError(error, 'No se pudo cargar el catálogo.') }); });
    return () => { activo = false; };
  }, [recarga]);

  const palabras = form.observacion.trim() ? form.observacion.trim().split(/\s+/).length : 0;

  const abrirNueva = () => {
    setEditandoId(null);
    setForm(VACIO);
    setMensaje({ tipo: '', texto: '' });
    setEditorAbierto(true);
    llevarAlFormulario(formRef);
  };

  const editar = (fila) => {
    setEditandoId(fila.id);
    setForm({ nombre: fila.nombre, observacion: fila.observacion || '' });
    setMensaje({ tipo: '', texto: '' });
    setEditorAbierto(true);
    llevarAlFormulario(formRef);
  };

  const cerrar = () => {
    setEditorAbierto(false);
    setEditandoId(null);
    setForm(VACIO);
  };

  const guardar = async (event) => {
    event.preventDefault();
    if (!form.nombre.trim()) {
      setMensaje({ tipo: 'error', texto: 'Escribe el nombre de la discapacidad.' });
      return;
    }
    setGuardando(true);
    setMensaje({ tipo: '', texto: '' });
    try {
      const datos = { nombre: form.nombre.trim(), observacion: form.observacion.trim() };
      if (editandoId) await UserService.updateDiscapacidad(editandoId, datos);
      else await UserService.createDiscapacidad(datos);
      setMensaje({ tipo: 'ok', texto: editandoId ? 'Discapacidad actualizada.' : 'Discapacidad agregada al catálogo.' });
      cerrar();
      setRecarga((n) => n + 1);
    } catch (error) {
      setMensaje({ tipo: 'error', texto: mensajeError(error, 'No se pudo guardar.') });
    } finally {
      setGuardando(false);
    }
  };

  const eliminar = async (fila) => {
    if (!(await confirmar(`¿Eliminar «${fila.nombre}» del catálogo?`, { titulo: 'Eliminar discapacidad', textoAceptar: 'Eliminar', peligro: true }))) return;
    setMensaje({ tipo: '', texto: '' });
    setEliminandoId(fila.id);
    try {
      await UserService.deleteDiscapacidad(fila.id);
      setMensaje({ tipo: 'ok', texto: `«${fila.nombre}» se eliminó del catálogo.` });
      setRecarga((n) => n + 1);
    } catch (error) {
      setMensaje({ tipo: 'error', texto: mensajeError(error, 'No se pudo eliminar.') });
    } finally {
      setEliminandoId(null);
    }
  };

  const total = lista.filas.length;

  return (
    <main className="sport-category-admin">
      <header className="sport-category-header">
        <div className="sport-category-heading">
          <span className="sport-category-eyebrow">CONFIGURACIÓN DEPORTIVA</span>
          <h1>Discapacidades</h1>
        </div>
        <button className="sport-category-primary" type="button" onClick={abrirNueva}>
          <Plus size={17} />
          Nueva discapacidad
        </button>
      </header>

      {mensaje.texto && (
        <div className={mensaje.tipo === 'ok' ? 'sport-category-notice' : 'sport-category-error'} role={mensaje.tipo === 'ok' ? 'status' : 'alert'}>
          {mensaje.texto}
        </div>
      )}

      {editorAbierto && (
        <form ref={formRef} className="sport-category-editor" onSubmit={guardar}>
          <div className="sport-category-editor-heading">
            <div>
              <h2>
                {editandoId ? 'Editar discapacidad' : 'Nueva discapacidad'}
                <InfoAyuda>Se asigna a cada atleta en Atletas → Editar o al preregistrarlo; un atleta puede tener varias.</InfoAyuda>
              </h2>
            </div>
            <button className="sport-category-icon-button" type="button" onClick={cerrar} aria-label="Cerrar formulario">
              <X size={18} />
            </button>
          </div>

          <LeyendaRequeridos />
          <div className="sport-category-form-grid">
            <label className="sport-category-field discap-campo-ancho">
              <span>Nombre<Requerido /></span>
              <input value={form.nombre} onChange={(event) => setForm({ ...form, nombre: event.target.value })} maxLength={100} placeholder="Ej. Discapacidad visual" required />
            </label>
            <label className="sport-category-field discap-campo-ancho">
              <span>Observaciones y cuidados (opcional, hasta {MAX_PALABRAS} palabras)</span>
              <textarea className="discap-textarea" rows={3} value={form.observacion} onChange={(event) => setForm({ ...form, observacion: event.target.value })} />
              <small className={palabras > MAX_PALABRAS ? 'discap-contador discap-contador--excedido' : 'discap-contador'}>
                {palabras} / {MAX_PALABRAS} palabras
              </small>
            </label>
          </div>

          <div className="sport-category-form-actions">
            <button className="sport-category-secondary" type="button" onClick={cerrar} disabled={guardando}>
              Cancelar
            </button>
            <button className="sport-category-primary" type="submit" disabled={guardando || palabras > MAX_PALABRAS}>
              <Save size={16} />
              {guardando ? 'Guardando…' : 'Guardar discapacidad'}
            </button>
          </div>
        </form>
      )}

      <section className="sport-category-table-section" aria-labelledby="discap-lista-titulo">
        <div className="sport-category-section-heading">
          <div className="sport-category-section-icon"><Accessibility size={19} /></div>
          <div>
            <h2 id="discap-lista-titulo">Catálogo</h2>
            <span>{total} {total === 1 ? 'discapacidad' : 'discapacidades'}</span>
          </div>
        </div>

        {lista.cargando ? (
          <div className="sport-category-state" role="status">Cargando catálogo…</div>
        ) : lista.error ? (
          <div className="sport-category-state sport-category-error" role="alert">{lista.error}</div>
        ) : total === 0 ? (
          <div className="sport-category-state">Todavía no hay discapacidades en el catálogo.</div>
        ) : (
          <div className="sport-category-table-wrap">
            <table className="sport-category-table">
              <thead>
                <tr>
                  <th>Nombre</th>
                  <th>Observaciones y cuidados</th>
                  <th>Atletas</th>
                  <th aria-label="Acciones" />
                </tr>
              </thead>
              <tbody>
                {lista.filas.map((fila) => (
                  <tr key={fila.id}>
                    <th scope="row">{fila.nombre}</th>
                    <td className="discap-observacion">{fila.observacion || '—'}</td>
                    <td>{fila.atletas_total ?? 0}</td>
                    <td className="sport-category-row-actions">
                      <button className="sport-category-icon-button" type="button" onClick={() => editar(fila)} aria-label={`Editar ${fila.nombre}`}>
                        <Pencil size={16} />
                      </button>
                      <button
                        className="sport-category-icon-button sport-category-delete"
                        type="button"
                        onClick={() => eliminar(fila)}
                        disabled={eliminandoId === fila.id}
                        aria-label={`Eliminar ${fila.nombre}`}
                      >
                        <Trash2 size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
