import React from 'react';
import { Mail, Phone } from 'lucide-react';
import '../../styles/sections/Footer.css'; 

export default function Footer() {
  return (
    <footer className="footer-wrapper">
      <div className="footer-speed-pattern"></div>
      
      <div className="footer-container">
        <div className="footer-grid-layout">
          
          <div className="footer-brand-column">
            <div className="footer-logo-block">
              <img
                src="/assets/logo.png"
                alt="Logo del Liceo Caracas"
                className="topbar-logo-img"
                loading='lazy'
              />
              <div>
                <div className="footer-brand-title">Liceo Caracas</div>
                <div className="footer-brand-subtitle">Club de Atletismo C.E.T.D.</div>
              </div>
            </div>
            <p className="footer-brand-desc">
              Disciplina, esfuerzo y excelencia: formando a los campeones del mañana en las aulas y en las pistas de Venezuela.
            </p>
            
          </div>

         

          <div className="footer-links-column">
            <h4 className="footer-section-heading">Contacto</h4>
            <ul className="footer-contact-list">
              <li className="contact-item">
                <Mail size={18} className="footer-icon-red" aria-hidden="true" />
                <span>contacto@liceocaracas.ve</span>
              </li>
              <li className="contact-item">
                <Phone size={18} className="footer-icon-red" aria-hidden="true" />
                <span>+58 212 555 1234</span>
              </li>
            </ul>
          </div>
        </div>

        {/* Coletilla académica: el sistema lo hicieron estudiantes de la UPTEC-MS. */}
        <div className="footer-creditos">
          <img
            src="/assets/uptec-ms.svg"
            alt="Logo de la UPTEC-MS"
            className="footer-creditos-logo"
            width="44"
            height="45"
            loading="lazy"
          />
          <p className="footer-creditos-texto">
            <span>Producto elaborado por estudiantes de la <strong>UPTEC-MS</strong></span>
            <span className="footer-creditos-nombres">Frank Bautista · Moisés Romero</span>
          </p>
        </div>
      </div>
    </footer>
  );
}