// Configuración → Diseño de factura: qué diseño y qué texto al pie lleva cada
// área, con una muestra al lado. Lo que se elige lo guarda «Guardar cambios».
import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Autocomplete from './Autocomplete.jsx';
import Button from './Button.jsx';
import Icon from './Icon.jsx';
import { SaleTicketPaper } from './SaleTicket.jsx';
import { previewInvoiceDesign } from '../api/invoiceDesigns.js';

/** El mismo tope del ERP (CompanyInvoiceDesignService). */
const MAXIMO_PIE = 400;
/** Lo que se espera a que termine de escribir antes de pedir la muestra. */
const PAUSA = 400;

function textosDeArea(area, t) {
  switch (area) {
    case 'pos': return { nombre: t('config.invoice.area.pos', 'Punto de venta'), que: t('config.invoice.area.posHint', 'Las ventas de la caja.') };
    case 'salud': return { nombre: t('config.invoice.area.salud', 'Salud'), que: t('config.invoice.area.saludHint', 'Lo que se cobra en la clínica.') };
    case 'proyectos': return { nombre: t('config.invoice.area.proyectos', 'Proyectos'), que: t('config.invoice.area.proyectosHint', 'Las facturas que salen de un proyecto.') };
    default: return { nombre: area, que: '' };
  }
}

function nombreDelPapel(paper, t) {
  switch (paper) {
    case 'roll_80': return t('config.invoice.paper.roll', 'rollo de 80 mm');
    case 'half_letter': return t('config.invoice.paper.half', 'media carta');
    case 'letter': return t('config.invoice.paper.letter', 'carta');
    default: return paper;
  }
}

/** Por qué la factura no va a llevar el logo, o nada si lo lleva. */
function avisoDelLogo(logo, t) {
  switch (logo) {
    case 'missing': return t('config.invoice.logoMissing', 'Este diseño lleva tu logo y aún no has subido uno. Súbelo en Empresa, en Marca / Branding.');
    case 'unreadable': return t('config.invoice.logoUnreadable', 'Tu logo está en un formato que las facturas no pueden llevar. Súbelo en PNG o JPG en Empresa, en Marca / Branding.');
    case 'unavailable': return t('config.invoice.logoUnavailable', 'No se pudo leer tu logo en este momento. Mientras tanto, las facturas salen sin él.');
    default: return null;
  }
}

/** La muestra de lo que se está eligiendo. `version` cambia al guardar: el logo o la dirección pueden ser otros. */
function useMuestra({ designId, footer, version }) {
  const [muestra, setMuestra] = useState({ doc: null, error: '' });
  const [cargando, setCargando] = useState(true);
  const primera = useRef(true);
  useEffect(() => {
    let vigente = true;
    setCargando(true);
    const reloj = setTimeout(() => {
      previewInvoiceDesign({ designId, footer })
        .then((doc) => { if (vigente) setMuestra({ doc, error: '' }); })
        .catch((err) => { if (vigente) setMuestra({ doc: null, error: err.message }); })
        .finally(() => { if (vigente) setCargando(false); });
    }, primera.current ? 0 : PAUSA);
    primera.current = false;
    return () => { vigente = false; clearTimeout(reloj); };
  }, [designId, footer, version]);
  return { ...muestra, cargando };
}

/**
 * @param value    lo que contestó el ERP, con lo que se haya cambiado en pantalla
 * @param onChange (areas) => void
 */
export default function InvoiceDesignSettings({ value, onChange, version = 0 }) {
  const { t } = useTranslation();
  const { areas, designs } = value;
  const [elegida, setElegida] = useState(areas[0]?.area);
  const activa = areas.find((a) => a.area === elegida) || areas[0];
  const vista = useRef(null);

  const estandar = designs.find((d) => d.standard);
  const opciones = designs.map((d) => ({ id: d.id, name: `${d.name} · ${nombreDelPapel(d.paper, t)}` }));
  const cambiar = (area, mas) => onChange(areas.map((a) => (a.area === area ? { ...a, ...mas } : a)));

  return (
    <>
      <div className="cfg-note info">
        <Icon name="info" size={18} />
        {t('config.invoice.onlyNew', 'Lo que cambies aplica a las facturas nuevas. Las ya emitidas conservan el diseño, el texto y los datos con que salieron.')}
      </div>
      <div className="inv-set">
        <div className="inv-areas">
          {areas.map((a) => {
            const { nombre, que } = textosDeArea(a.area, t);
            const pie = `inv-footer-${a.area}`;
            return (
              <section key={a.area} className={`inv-area${a.area === activa.area ? ' is-active' : ''}`}
                aria-label={nombre} onFocus={() => setElegida(a.area)}>
                <div className="inv-area-head">
                  <div>
                    <div className="cfg-section-title">{nombre}</div>
                    <div className="cfg-hint">{que}</div>
                  </div>
                  <Button type="button" size="sm" variant="ghost" icon="eye" aria-pressed={a.area === activa.area}
                    aria-label={t('config.invoice.viewArea', 'Ver cómo sale en {{area}}', { area: nombre })}
                    onClick={() => { setElegida(a.area); vista.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' }); }}>
                    {t('config.invoice.view', 'Ver')}
                  </Button>
                </div>
                <div className="field">
                  <span className="field-label">{t('config.invoice.design', 'Diseño')}</span>
                  <Autocomplete value={a.designId ?? estandar?.id} options={opciones} allowClear={false}
                    onChange={(id) => cambiar(a.area, { designId: !id || String(id) === String(estandar?.id) ? null : Number(id) })}
                    emptyText={t('config.sinOpciones', 'Sin opciones')}
                    aria-label={t('config.invoice.designOf', 'Diseño de {{area}}', { area: nombre })} />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor={pie}>{t('config.invoice.footer', 'Texto al pie')}</label>
                  <textarea id={pie} className="field-input" rows={2} maxLength={MAXIMO_PIE} value={a.footer ?? ''}
                    placeholder={t('config.invoice.footerPlaceholder', 'Ej: Cambios dentro de 8 días con esta factura.')}
                    onChange={(e) => cambiar(a.area, { footer: e.target.value })} />
                  <div className="cfg-hint">{t('config.invoice.footerHint', 'Vacío, sale «¡GRACIAS POR SU COMPRA!».')}</div>
                </div>
              </section>
            );
          })}
          {designs.length < 2 && (
            <div className="cfg-hint">{t('config.invoice.onlyStandard', 'Por ahora tienes el diseño estándar. Si quieres otro, o uno hecho a tu medida, pídelo a Stackline.')}</div>
          )}
        </div>
        <Muestra ref={vista} area={activa} version={version} nombre={textosDeArea(activa.area, t).nombre} />
      </div>
    </>
  );
}

const Muestra = React.forwardRef(function Muestra({ area, nombre, version }, ref) {
  const { t } = useTranslation();
  const { doc, error, cargando } = useMuestra({ designId: area.designId, footer: area.footer, version });
  const aviso = avisoDelLogo(doc?.logo, t);
  return (
    <section ref={ref} className="inv-view" aria-busy={cargando}>
      <div className="cfg-section-title">{t('config.invoice.previewOf', 'Así sale en {{area}}', { area: nombre })}</div>
      <div className="cfg-hint">{t('config.invoice.previewHint', 'Una venta de ejemplo con los datos guardados de tu empresa.')}</div>
      {aviso && <div className="cfg-note warn" role="status"><Icon name="alert" size={18} />{aviso}</div>}
      <div className="inv-desk">
        {error ? <div role="alert">{t('config.invoice.previewError', 'No se pudo cargar la muestra: ')}{error}</div>
          : doc ? <SaleTicketPaper html={doc.html} paper={doc.paper} />
            : <div className="cfg-hint">{t('common.loading', 'Cargando…')}</div>}
      </div>
    </section>
  );
});
