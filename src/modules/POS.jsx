// Stackline — POSModule (ES module)
// Data-driven: productos/categorías reales; el cobro crea una venta real
// (POST /api/sales) contra la caja abierta y descuenta stock en el backend.
import SlideIndicator from '../components/SlideIndicator.jsx';
import Icon from '../components/Icon.jsx';
import CategoryIcon from '../components/CategoryIcon.jsx';
import Autocomplete from '../components/Autocomplete.jsx';
import Button from '../components/Button.jsx';
import { applyPromotions } from '../api/marketing.js';
import { useCategories } from '../hooks/useCatalog.js';
import { MIN_TEXTO, usePosProducts } from '../hooks/usePosProducts.js';
import { useLector } from '../hooks/useLector.js';
import ProductThumb from '../components/ProductThumb.jsx';
import QtyStepper from '../components/QtyStepper.jsx';
import { useCashRegisters } from '../hooks/useOperations.js';
import { useBranches } from '../hooks/useMasters.js';
import { sessionUser } from '../api/auth.js';
import useAuthorization from '../hooks/useAuthorization.js';
import { useClientPoints } from '../hooks/useClientPoints.js';
import { useClientCredit } from '../hooks/useClientCredit.js';
import { usePosOptions } from '../hooks/usePosOptions.js';
import { maximoCanje, valorDePuntos } from '../lib/loyalty.js';
import AuthorizationDialog from '../components/AuthorizationDialog.jsx';
import SaleReceiptDialog from '../components/SaleTicket.jsx';
import { createSale } from '../api/pos.js';
import { listClients, createClient } from '../api/partners.js';
import { useConsultaNit, NitHint } from '../components/NitLookup.jsx';
import { esConsumidorFinal, identificacionValida, normalizarNit, pareceNumero } from '../lib/nit.js';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import React, { useState as useStatePOS, useMemo as useMemoPOS, useEffect as useEffectPOS, useRef as useRefPOS } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { hoyISO } from '../lib/fechas.js';
import { fechaDia } from '../lib/periods.js';
import { usoDelCredito } from '../lib/clients.js';
import { SIN_EXISTENCIA, faltantes, pesoDeLoQueFalta } from '../lib/existencia.js';
import { useLayout, useMediaQuery } from '../hooks/useLayout.js';
import { useTourScreen } from '../tours/TourContext.js';
import {
  CREDITO, MAX_PAYMENTS, PAYMENT_METHODS, agregarPago, efectivoDelPos, efectivoDelTicket, frenosDePago, frenosDelPos, nuevoPago,
  pagoDeVenta, quitarPago,
} from '../lib/pagoDividido.js';
import { etiquetaMetodoPago } from '../lib/pagos.js';
import { esPieza, nombreDeUnidad } from '../lib/unidades.js';
import {
  cantidadInicial, centavos, frenoDeCantidad, importe, leerVeces, leerVecesPegadas, mensajeDeCantidad, mostrarCantidad,
} from '../lib/cantidades.js';
import {
  cambiarUnidad, claveDe, conProductos, enElCarrito, existenciaDe, nombreConUnidad, sumarAlCarrito, unidadInicial,
} from '../lib/unidadesDeVenta.js';
import { cantidadPara, conPrecio, escalonDe } from '../lib/precios.js';

const Q = (v) => `Q ${Number(v || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const EMPTY_PROMOS = { promotions: [], lines: [], totalDiscount: 0 };

function POSModule({ pushToast }) {
  const { t } = useTranslation();
  const rawCats = useCategories();
  const CATEGORIES = useMemoPOS(() => [{ id: 'todos', name: t('common.all', 'Todos'), icon: '' }, ...rawCats], [rawCats]);
  const { items: registers, loading: cargandoTurno } = useCashRegisters();
  // El turno del cajero que está usando el POS. Antes era `find(status==='open')`
  // a secas: cogía cualquier turno abierto, incluido el que quedó de ayer, y las
  // ventas de hoy se acumulaban en el arqueo de ese día.
  const user  = useMemoPOS(() => sessionUser(), []);
  const today = hoyISO();
  const openRegister = useMemoPOS(
    () => registers.find((r) => r.status === 'open' && r.userId === user?.id && r.businessDate === today),
    [registers, user, today],
  );
  // La venta se puede armar antes de abrir caja: mientras tanto, las promociones
  // de sucursal se buscan en la del usuario o en la única que haya.
  const { items: branches, loading: cargandoSucursales } = useBranches();
  const sucursalVenta = openRegister?.branchId
    ?? (branches.length === 1 ? branches[0] : branches.find((b) => b.name === user?.branch))?.id ?? null;

  // ── Lógica de venta ──────────────────────────────────────────────────────
  const [cat, setCat]               = useStatePOS('todos');
  const [query, setQuery]           = useStatePOS('');
  // «100 ×»: cuántos entran del próximo producto. Se escribe antes de él, en el
  // mismo buscador; null = no se indicó.
  const [veces, setVeces]           = useStatePOS(null);
  // Solo vendibles: la materia prima se consume en proyectos y los servicios
  // (mano de obra) no se cobran por caja.
  // id = cliente del catálogo (va en la venta); sin id es consumidor final.
  const [client, setClient]         = useStatePOS(() => clienteCF(t));
  const productos = usePosProducts({
    query, categoryId: cat === 'todos' ? null : cat, branchId: sucursalVenta, clientId: client.id,
    listo: !cargandoTurno && !cargandoSucursales,
  });
  // Lo que se guarda lleva el precio público y sus escalones; `cart`, el precio
  // que toca con la cantidad de cada renglón.
  const [renglones, setCart]        = useStatePOS([]);
  const cart = useMemoPOS(() => renglones.map(conPrecio), [renglones]);
  const [discount, setDiscount]     = useStatePOS(0);
  const [discountType, setDiscountType] = useStatePOS('%');
  const [showCharge, setShowCharge] = useStatePOS(false);
  const [showReceipt, setShowReceipt] = useStatePOS(null);
  // Formas de pago: una sola (los botones) o varias (pago dividido), cada una
  // con su monto y su autorización o referencia.
  const [pagos, setPagos]           = useStatePOS(() => [nuevoPago()]);
  const pay      = pagos[0]?.method ?? 'efectivo';
  const dividido = pagos.length > 1;
  const setPay   = (m) => setPagos((ps) => [{ ...ps[0], method: m, reference: m === ps[0]?.method ? ps[0].reference : '' }]);
  const setPago  = (i, k, v) => setPagos((ps) => ps.map((p, j) => (j === i ? { ...p, [k]: v } : p)));
  const [cashGiven, setCashGiven]   = useStatePOS('');
  const [showClient, setShowClient] = useStatePOS(false);
  const puntosCliente = useClientPoints(client.id);
  // Si la caja fía y qué hace cuando no alcanza la existencia.
  const opciones = usePosOptions();
  const { credito, refrescar: refrescarCredito } = useClientCredit(client.id, showCharge && opciones.creditEnabled);
  const alCredito = pay === CREDITO;
  // Le quitaron el crédito entre un intento y otro: se vuelve a elegir cómo paga.
  useEffectPOS(() => { if (alCredito && credito && !credito.allowed) setPagos([nuevoPago()]); }, [alCredito, credito]);
  // Puntos que el cliente quiere canjear; null = no se está canjeando.
  const [canje, setCanje] = useStatePOS(null);
  useEffectPOS(() => { setCanje(null); }, [client.id]);
  const [inscribiendo, setInscribiendo] = useStatePOS(false);
  const inscribirCliente = async () => {
    setInscribiendo(true);
    try {
      const cuenta = await puntosCliente.inscribir();
      pushToast && pushToast(t('pos.points.enrolled', '{{name}} ya acumula puntos ({{code}})', { name: client.name, code: cuenta.memberCode }), 'success');
    } catch (err) {
      pushToast && pushToast(t('pos.points.enrollFailed', 'No se pudo inscribir: ') + err.message, 'danger');
    } finally { setInscribiendo(false); }
  };
  const [showDiscount, setShowDiscount] = useStatePOS(false);
  const searchRef = useRefPOS(null);
  const navigate = useNavigate();
  const confirm = useConfirm();

  // ── Modo táctil ──────────────────────────────────────────────────────────
  // Tablet y teléfono arrancan en modo táctil; en el teléfono no hay otro.
  const layout = useLayout();
  const [modoTactil, setTouchMode]  = useStatePOS(() => layout !== 'desktop');
  const touchMode = modoTactil || layout === 'phone';
  // Con 900 px o más (tablet horizontal) caben productos y carrito juntos;
  // más angosto se ve uno a la vez con las pestañas de abajo.
  const dosPaneles = useMediaQuery('(min-width: 900px)', true);
  const unaVista = touchMode && !dosPaneles;
  const [touchView, setTouchView]   = useStatePOS('products'); // 'products' | 'cart'

  // Con texto se busca en todo el catálogo, aunque haya una categoría elegida.
  const buscando = query.trim().length >= MIN_TEXTO;
  const avisar = (msg) => pushToast && pushToast(msg, 'danger');
  /** El cursor vuelve al buscador, listo para el siguiente. En táctil no: abriría el teclado de la pantalla. */
  const alBuscador = () => {
    if (touchMode || document.activeElement === searchRef.current) return;
    searchRef.current?.focus();
    searchRef.current?.select();
  };

  /** Agrega o suma. Falso si el producto no se vende en esa cantidad. */
  const addToCart = (p, cuantos = veces) => {
    const u = unidadInicial(p);
    const cantidad = cuantos ?? cantidadInicial(u.step);
    const freno = frenoDeCantidad(cantidad, u.step);
    if (freno) { avisar(mensajeDeCantidad(freno, nombreConUnidad(p.name, u), t)); return false; }
    // El carrito guarda lo que necesita del producto: la lista solo tiene los que se ven.
    setCart(c => sumarAlCarrito(c, p, u, cantidad));
    if (unaVista) setTouchView('cart');
    return true;
  };
  const elegirDeLaLista = (p) => { if (addToCart(p)) { setVeces(null); alBuscador(); } };
  const ponerCantidad = (linea, cantidad) => {
    if (cantidad === 0) { setCart(c => c.filter(i => i.key !== linea.key)); return; }
    const freno = cantidad == null ? null : frenoDeCantidad(cantidad, linea.step);
    if (cantidad == null) avisar(t('pos.qtyNotNumber', 'Escribe la cantidad con números'));
    else if (freno) avisar(mensajeDeCantidad(freno, nombreConUnidad(linea.name, { id: linea.unitId, name: linea.unit }), t));
    else setCart(c => c.map(i => i.key === linea.key ? { ...i, qty: cantidad } : i));
  };

  // ── Precios ──────────────────────────────────────────────────────────────
  // Los calcula el ERP. Se vuelven a leer los del carrito al cambiar de cliente,
  // al abrir el cobro (pudo cambiar la ficha) y si el ERP rechaza la venta.
  const enCurso = useRefPOS({ renglones, pedido: 0 });
  enCurso.current.renglones = renglones;
  const actualizarPrecios = async (deCliente, avisarCambio) => {
    const ids = [...new Set(enCurso.current.renglones.map((i) => i.id))];
    const pedido = ++enCurso.current.pedido;
    if (!ids.length) return;
    const frescos = await productos.leerVarios(ids, deCliente);
    if (pedido !== enCurso.current.pedido) return;
    const antes = enCurso.current.renglones;
    const nuevos = conProductos(antes, frescos);
    setCart((c) => conProductos(c, frescos));
    const cambiaron = nuevos.filter((i, k) => conPrecio(i).price !== conPrecio(antes[k]).price).length;
    if (cambiaron) avisarCambio(cambiaron);
  };
  const decirQueCambio = (count) => pushToast && pushToast(
    t('pos.pricesChanged', 'Cambió el precio de {{count}} productos: revisa el total', { count }), 'danger');
  const elegirCliente = (c) => {
    setShowClient(false);
    setClient(c);
    if ((c.id ?? null) === (client.id ?? null)) return;
    if (alCredito) setPagos([nuevoPago()]);
    actualizarPrecios(c.id, (count) => pushToast && pushToast(c.priceList
      ? t('pos.listApplied', '{{count}} productos con los precios de «{{list}}»', { count, list: c.priceList })
      : t('pos.listRemoved', '{{count}} productos cambiaron de precio con este cliente', { count }), 'success'))
      .catch((err) => avisar(t('pos.pricesFailed', 'No se pudieron traer los precios del cliente: ') + err.message));
  };

  // Las promociones las calcula el backend contra el catálogo real. Antes se
  // evaluaban en el navegador sobre tres promociones quemadas, así que las que
  // se configuraban en /promotions no se aplicaban nunca.
  const [promoResult, setPromoResult] = useStatePOS(EMPTY_PROMOS);
  useEffectPOS(() => {
    if (!cart.length) { setPromoResult(EMPTY_PROMOS); return undefined; }
    let cancelled = false;
    applyPromotions({
      clientType: client.type,
      branchId: sucursalVenta,
      // El motor compara por nombre de categoría, que es como se guarda la promoción.
      items: cart.map((i) => ({ productId: i.id, name: i.name, category: i.catName ?? null, quantity: i.qty, unitPrice: i.price, saleUnitId: i.unitId })),
    })
      .then((r) => { if (!cancelled) setPromoResult(r); })
      // Si el motor falla no se bloquea la venta: se cobra sin promociones.
      .catch(() => { if (!cancelled) setPromoResult(EMPTY_PROMOS); });
    return () => { cancelled = true; };
  }, [cart, client.type, sucursalVenta]);

  const appliedPromos = promoResult.promotions || [];
  const totalPromoDiscount = Number(promoResult.totalDiscount || 0);
  // Descuento por renglón, para pintar el precio efectivo en el carrito.
  const lineDiscount = useMemoPOS(() => {
    const m = new Map();
    (promoResult.lines || []).forEach((l) => m.set(claveDe(l.productId, l.saleUnitId), l));
    return m;
  }, [promoResult]);
  const cartWithPromos = useMemoPOS(() => cart.map((i) => {
    const l = lineDiscount.get(i.key);
    const disc = Number(l?.discount || 0);
    const bruto = importe(i.price, i.qty);
    return {
      ...i,
      promoTag: disc > 0 ? l.promotionId : null,
      promoPrice: disc > 0 && i.qty > 0 ? (bruto - disc) / i.qty : null,
      importe: centavos(bruto - disc),
    };
  }), [cart, lineDiscount]);

  // Cada renglón al centavo, igual que lo registra el ERP: 12.5 × 3.33 = 41.63.
  const subtotal    = centavos(cart.reduce((s, i) => s + importe(i.price, i.qty), 0));
  // Acotado al subtotal: sin esto un 150% o un monto mayor da un total negativo.
  const descManual  = centavos(Math.min(
    discountType === '%' ? subtotal * (discount / 100) : discount,
    subtotal,
  ));
  // Lo que evalúa la regla de autorización: Q500 sobre una compra de Q600 es 83%.
  const descManualPct = subtotal > 0 ? (descManual / subtotal) * 100 : 0;
  const descTotal   = descManual + totalPromoDiscount;
  // Canje de puntos: lo pedido se acota a lo que tiene y a lo que se cobra, así
  // que quitar productos del carrito baja el canje solo. La rebaja definitiva la
  // calcula el ERP con los mismos puntos.
  const puntosPosibles = puntosCliente.cuenta ? maximoCanje(puntosCliente.programa, puntosCliente.cuenta.pointsBalance, subtotal - descTotal) : 0;
  const puntosUsados = Math.min(canje || 0, puntosPosibles);
  const descPuntos  = valorDePuntos(puntosCliente.programa, puntosUsados);
  const total       = centavos(subtotal - descTotal - descPuntos);
  const netGravable = total / 1.12;
  const iva         = total - netGravable;
  // Lo que se paga en efectivo (todo, o su parte si se dividió): contra eso va el cambio.
  const efectivoACobrar = efectivoDelPos(pagos, total);
  const change      = parseFloat(cashGiven || 0) - efectivoACobrar;
  // 3 martillos y 12.5 m de cable son 4 artículos: lo que se mide cuenta como uno.
  const totalItems  = cart.reduce((s, i) => s + (Number.isInteger(i.qty) ? i.qty : 1), 0);

  const faltan = useMemoPOS(() => faltantes(cart), [cart]);
  const noDejaVender = faltan.length > 0 && opciones.stockPolicy === SIN_EXISTENCIA.BLOQUEAR;
  const cuantos = (f, n) => existenciaDe(n, f.unit, f.varias, t);

  const { require: requireAuth, prompt: authPrompt, conservar: conservarAuth, olvidar: olvidarAuth } = useAuthorization();
  // Carrito vacío: esa venta terminó o se abandonó, y con ella su autorización.
  useEffectPOS(() => { if (!cart.length) olvidarAuth(); }, [cart.length, olvidarAuth]);

  const handleCharge = async () => {
    if (!cart.length) return;
    const frenos = frenosDelPos(pagos, total, cashGiven);
    if (frenos.length) {
      pushToast && pushToast(mensajePago(frenos[0]), 'danger');
      return;
    }
    if (!openRegister) {
      pushToast && pushToast(t('pos.abreUnaCajaAntesDeCobrar', 'Abre una caja antes de cobrar'), 'danger');
      return;
    }
    if (noDejaVender) { avisar(textoDeFaltantes()); return; }
    // El POS no conoce los umbrales: pregunta al motor y este decide si hace falta
    // autorización y de qué nivel. Falso si no se concedió.
    const permiso = async (solicitud, enviada, negada) => {
      const auth = await requireAuth({
        branchId: openRegister.branchId, reference: openRegister.id ? `TURNO-${openRegister.id}` : null, ...solicitud,
      });
      if (!auth.granted) { avisar(auth.pending ? enviada : negada); return false; }
      // Si la venta falla, reintentarla no vuelve a pedir la contraseña.
      conservarAuth(auth);
      return auth;
    };
    let descuentoAuth = null;
    let existenciaAuth = null;
    let creditoAuth = null;
    try {
      if (descManual > 0) {
        descuentoAuth = await permiso({
          type: 'pos_discount', amount: descManual, percent: Number(descManualPct.toFixed(3)),
          payload: {
            items: cart.length, subtotal, descManual, cliente: client.name,
            lineas: cart.map((i) => ({ producto: nombreConUnidad(i.name, { id: i.unitId, name: i.unit }), cantidad: i.qty, precio: i.price })),
          },
        }, t('pos.authPending', 'Descuento enviado a autorización'), t('pos.authDenied', 'Descuento no autorizado'));
        if (!descuentoAuth) return;
      }
      // Los que llevan lote no se autorizan: sin existencia no salen.
      const autorizables = faltan.filter((f) => !f.lots);
      if (opciones.stockPolicy === SIN_EXISTENCIA.AUTORIZAR && autorizables.length) {
        existenciaAuth = await permiso({
          type: 'pos_no_stock', ...pesoDeLoQueFalta(autorizables),
          payload: {
            cliente: client.name,
            faltan: autorizables.map((f) => ({ producto: f.name, hay: cuantos(f, f.hay), pedido: cuantos(f, f.pedido) })),
          },
        }, t('pos.stockAuthPending', 'Venta sin existencia enviada a autorización'), t('pos.stockAuthDenied', 'Venta sin existencia no autorizada'));
        if (!existenciaAuth) return;
      }
      const uso = alCredito ? usoDelCredito({ creditLimit: credito?.limit, balance: credito?.balance }, total) : null;
      if (uso != null) {
        creditoAuth = await permiso({
          type: 'credit_limit', amount: total, percent: uso,
          payload: { clienteId: client.id, cliente: client.name, limite: Number(credito.limit), saldo: Number(credito.balance) || 0 },
        }, t('pos.creditAuthPending', 'Venta al crédito enviada a autorización'), t('pos.creditAuthDenied', 'Venta al crédito no autorizada'));
        if (!creditoAuth) return;
      }
    } catch (err) {
      pushToast && pushToast(err.message, 'danger');
      return;
    }
    const items = cart.map((i) => {
      // El descuento de promoción viene del motor del backend, ya repartido
      // por renglón y con el id real de la promoción que lo originó.
      const l = lineDiscount.get(i.key);
      const disc = Number(l?.discount || 0);
      return {
        productId: i.id, saleUnitId: i.unitId, quantity: i.qty, unitPrice: i.price,
        discount: disc,
        discountSource: disc > 0 ? 'promo' : 'none',
        promotionId: disc > 0 ? l.promotionId : null,
      };
    });
    // El cliente capturado en el POS se registra ahora, al emitir: si la
    // venta no se hace, no queda un cliente a medias. Ya con id, un reintento
    // no lo duplica.
    let clientId = client.id ?? null;
    if (client.nuevo) {
      try {
        clientId = await registrarClienteNuevo(client, t);
        setClient((c) => ({ ...c, id: clientId, nuevo: false }));
      } catch (err) {
        pushToast && pushToast(t('pos.newClientFailed', 'No se pudo registrar el cliente: ') + err.message, 'danger');
        return;
      }
    }
    try {
      const sale = await createSale({
        branchId: openRegister.branchId,
        cashRegisterId: openRegister.id,
        // Una sola forma sin referencia va como siempre; dividida o con
        // autorización, en `payments` (el backend valida que sumen el total).
        // Al crédito no lleva ninguna.
        ...pagoDeVenta(pagos, total),
        clientId,
        discountTotal: descManual,
        authorizationId: descuentoAuth?.id ?? null,
        stockAuthorizationId: existenciaAuth?.id ?? null,
        creditAuthorizationId: creditoAuth?.id ?? null,
        loyaltyPoints: puntosUsados || null,
        items,
      });
      olvidarAuth();
      // El ticket lo arma el backend con los datos reales de la venta; aquí solo
      // va lo que no se guarda: con cuánto pagó en efectivo y el cambio.
      setShowReceipt({ saleId: sale.id, extras: efectivoDelTicket(pagos, total, cashGiven) });
      setShowCharge(false);
      setCart([]);
      setDiscount(0);
      setShowDiscount(false);
      setCanje(null);
      setClient(clienteCF(t));
      setCashGiven('');
      setPagos([nuevoPago()]);
      if (unaVista) setTouchView('products');
      productos.refrescar(items.map((i) => i.productId));
      pushToast && pushToast(t('pos.saleRegistered', { id: sale.docNumber || sale.id }), 'success');
    } catch (err) {
      pushToast && pushToast(t('pos.noSePudoRegistrarLaVenta', 'No se pudo registrar la venta:') + ' ' + err.message, 'danger');
      // Si fue por un precio, una existencia o un saldo que cambió, ya queda el bueno para reintentar.
      actualizarPrecios(clientId, decirQueCambio).catch(() => {});
      opciones.refrescar();
      refrescarCredito();
    }
  };

  /** «No alcanza la existencia de Taladro (hay 2 y van 5).» Con muchos, los primeros tres. */
  const textoDeFaltantes = () => {
    const varios = faltan.slice(0, 3).map((f) => t('pos.short.item', '{{name}} (hay {{hay}} y van {{van}})', {
      name: f.name, hay: cuantos(f, f.hay), van: cuantos(f, f.pedido),
    }));
    if (faltan.length > 3) varios.push(t('pos.short.more', '{{count}} más', { count: faltan.length - 3 }));
    return t('pos.short.list', 'No alcanza la existencia: {{items}}.', { items: varios.join(', ') });
  };
  /** Qué va a pasar con eso al confirmar. */
  const quePasaSinExistencia = () => {
    if (noDejaVender) return t('pos.short.blocked', 'Baja la cantidad o quítalo para poder cobrar.');
    if (faltan.some((f) => f.lots)) return t('pos.short.lots', 'Lo que lleva lote no se puede vender sin existencia.');
    return opciones.stockPolicy === SIN_EXISTENCIA.AUTORIZAR ? t('pos.short.authorize', 'Al confirmar se pide la autorización de un superior.') : null;
  };

  const mensajePago = (b) => ({
    insufficientCash: t('pos.insufficientCash', 'Efectivo insuficiente'),
    paymentZero: t('pos.split.zero', 'Cada forma de pago necesita un monto'),
    paymentsShort: t('pos.split.short', 'Faltan {{amount}} por asignar a una forma de pago', { amount: Q(b.amount) }),
    paymentsOver: t('pos.split.over', 'Las formas de pago pasan el total por {{amount}} (el vuelto no es un pago)', { amount: Q(b.amount) }),
  }[b.key] || b.key);

  const toggleTouchMode = () => {
    setTouchMode(m => !m);
    setTouchView('products');
  };

  // ── Un solo buscador ─────────────────────────────────────────────────────
  // Enter agrega el producto que tenga justo ese código o SKU, o el único que
  // coincida. Se pregunta al ERP: la lista de la pantalla puede ir atrás de lo
  // que se escribió. El campo se limpia de una vez y las lecturas se atienden en
  // orden, para poder escanear uno tras otro sin esperar.
  const cola = useRefPOS(Promise.resolve());
  const agregarPorTexto = (texto, cuantos, { soloExacto = false, campoEntero = '' } = {}) => {
    const leido = texto.trim();
    if (!leido) return;
    // Un lector que se traba en las primeras teclas parece escribir solo el final
    // del código: primero se prueba con todo lo que dice el campo.
    const entero = campoEntero.trim() || leido;
    const textos = [...new Set([entero, leido])];
    if (!soloExacto) { setQuery(''); setVeces(null); }
    // Lo que no entró se queda a la vista para corregirlo, y marcado: lo que se
    // escriba o escanee después lo reemplaza en vez de pegarse atrás.
    const devolver = () => {
      if (!soloExacto) {
        setQuery((actual) => actual || entero);
        setVeces((actual) => actual ?? cuantos);
      }
      setTimeout(() => {
        const campo = searchRef.current;
        if (campo && document.activeElement === campo && campo.value === entero) campo.select();
      }, 0);
    };
    const elegir = (r) => r.items.find((p) => p.exact) ?? (!soloExacto && r.total === 1 ? r.items[0] : null);
    const hallar = async (q) => {
      const r = await productos.buscar(q);
      const pegadas = r.total === 0 && cuantos == null ? leerVecesPegadas(q) : null;
      if (pegadas) {
        const p = elegir(await productos.buscar(pegadas.texto));
        if (p) return { p, cantidad: pegadas.veces, varios: false };
      }
      return { p: elegir(r), cantidad: cuantos, varios: r.total > 0 };
    };
    const resolver = async () => {
      try {
        let hallado = null;
        for (const q of textos) {
          // eslint-disable-next-line no-await-in-loop
          hallado = await hallar(q);
          if (hallado.p || (hallado.varios && !soloExacto)) break;
        }
        const { p, cantidad, varios } = hallado;
        if (p) {
          if (!addToCart(p, cantidad)) { devolver(); return; }
          if (soloExacto) { setQuery((actual) => (actual.includes(leido) ? '' : actual)); setVeces(null); }
          alBuscador();
          return;
        }
        if (soloExacto) return;
        avisar(varios
          ? t('pos.noExactMatch', 'Hay varios productos: elige uno de la lista')
          : t('pos.noMatch', 'Ningún producto coincide con «{{q}}»', { q: entero }));
        devolver();
      } catch (err) {
        if (soloExacto) return;
        avisar(t('pos.searchFailed', 'No se pudo buscar el producto: ') + err.message);
        devolver();
      }
    };
    cola.current = cola.current.then(resolver);
  };
  const escribir = (texto) => {
    const leido = leerVeces(texto);
    if (leido.veces != null) setVeces(leido.veces);
    setQuery(leido.texto);
  };
  /** Lo que leyó el lector, con la cantidad que se haya indicado antes. */
  const agregarEscaneado = (codigo, opciones) => {
    const leido = leerVeces(codigo);
    agregarPorTexto(leido.texto, leido.veces ?? veces, opciones);
  };
  // En el buscador, un lector que no manda Enter: solo si es justo un código. Si no, queda como búsqueda.
  const lectorDelBuscador = useLector((codigo, conEnter) => agregarEscaneado(codigo, { soloExacto: !conEnter, campoEntero: searchRef.current?.value }));
  // Y con el cursor en ninguna parte (en táctil, casi siempre), también se puede escanear.
  const lectorSuelto = useLector((codigo) => agregarEscaneado(codigo));
  useEffectPOS(() => {
    const onKey = (e) => {
      const donde = document.activeElement;
      if (donde?.matches?.('input, textarea, select, [contenteditable="true"]') || document.querySelector('.modal-overlay, [aria-modal="true"]')) return;
      // El Enter del lector no debe presionar el botón que quedó marcado.
      if (lectorSuelto(e)) { e.preventDefault(); e.stopPropagation(); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [lectorSuelto]);

  // La siguiente página se pide sola al llegar al final de la lista.
  const verMas = useRefPOS(null);
  useEffectPOS(() => {
    const boton = verMas.current;
    if (!boton || productos.masFallo || !('IntersectionObserver' in window)) return undefined;
    const vigia = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) productos.loadMore(); }, { rootMargin: '200px' });
    vigia.observe(boton);
    return () => vigia.disconnect();
  }, [productos.loadMore, productos.hasMore, productos.masFallo, productos.items.length]);
  const lista = useRefPOS(null);
  useEffectPOS(() => { if (lista.current) lista.current.scrollTop = 0; }, [query, cat]);

  const puedeCobrar = cart.length > 0 && !!openRegister;
  const abrirCobro = () => {
    if (!cart.length) return;
    if (!openRegister) { navigate('/cash'); return; }
    setShowCharge(true);
    opciones.refrescar();
    // Si no hay red no se dice nada: al confirmar, el ERP revisa cada precio y la existencia.
    actualizarPrecios(client.id, decirQueCambio).catch(() => {});
  };
  const vaciar = async () => {
    if (!cart.length) return;
    const ok = await confirm({
      title: t('pos.clearTitle', 'Vaciar la venta'),
      message: t('pos.clearMsg', 'Se quitan todos los productos del carrito.'),
      confirmLabel: t('pos.clear', 'Vaciar'), danger: true,
    });
    if (ok) { setCart([]); setDiscount(0); setShowDiscount(false); alBuscador(); }
  };

  // Atajos de escritorio: F2 buscar, F9 cobrar.
  useEffectPOS(() => {
    if (touchMode) return undefined;
    const onKey = (e) => {
      if (e.key === 'F2') { e.preventDefault(); searchRef.current?.focus(); }
      if (e.key === 'F9') { e.preventDefault(); if (!showCharge) abrirCobro(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Lo que usa el recorrido guiado (tours/pos.js): qué está pasando en la
  // venta y cómo hacer cada paso por la persona.
  useTourScreen({
    busy: cart.length > 0 || showCharge || showClient || showReceipt != null,
    sinDatos: !productos.loading && !productos.error && !buscando && cat === 'todos' && productos.total === 0,
    conCategorias: rawCats.length > 0,
    teclado: !touchMode,
    lineas: cart.length,
    cobrando: showCharge,
    pagado: showCharge && frenosDelPos(pagos, total, cashGiven).length === 0,
    vendido: showReceipt != null,
    ver: setTouchView,
    mostrarProductos: () => { if (!productos.items.length) { setQuery(''); setCat('todos'); } },
    contar: setVeces,
    // Uno con precio: sin él no habría nada que cobrar.
    agregar: () => {
      const p = productos.items.find((x) => x.price > 0) ?? productos.items[0];
      if (p) addToCart(p);
    },
    cobrar: abrirCobro,
    cerrarCobro: () => setShowCharge(false),
    // Un billete mayor al total, para que se vea el cambio.
    pagar: () => { setPagos([nuevoPago()]); setCashGiven((Math.floor(total / 100) * 100 + 100).toFixed(2)); },
    confirmar: handleCharge,
  });

  // Lo recibido en efectivo y el cambio: todo el total, o la parte en
  // efectivo si se dividió (ahí es opcional: vacío = el monto exacto).
  const recibidoUI = touchMode ? (
    <TouchNumpad value={cashGiven} onChange={setCashGiven} total={efectivoACobrar} Q={Q}
      label={dividido ? t('pos.split.cashReceived', 'Efectivo recibido ({{amount}} en efectivo)', { amount: Q(efectivoACobrar) }) : null} />
  ) : (
    <div>
      <div style={{ fontSize: 11, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6, fontFamily: 'var(--font-mono)' }}>
        {dividido
          ? t('pos.split.cashReceived', 'Efectivo recibido ({{amount}} en efectivo)', { amount: Q(efectivoACobrar) })
          : t('pos.amountReceived', 'Monto recibido')}
      </div>
      <input
        type="number"
        value={cashGiven}
        onChange={e => setCashGiven(e.target.value)}
        placeholder={efectivoACobrar.toFixed(2)}
        style={{ width: '100%', fontSize: 26, fontFamily: 'var(--font-mono)', padding: '10px 14px', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', textAlign: 'right', background: 'var(--surface-2)', color: 'var(--text)' }}
        autoFocus={!dividido}
      />
      <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
        {[efectivoACobrar, Math.ceil(efectivoACobrar / 50) * 50, Math.ceil(efectivoACobrar / 100) * 100, Math.ceil(efectivoACobrar / 100) * 100 + 100]
          .filter((v, i, a) => a.indexOf(v) === i)
          .map((v) => (
            <Button key={v} style={{ flex: 1 }} onClick={() => setCashGiven(v.toFixed(2))}>{Q(v)}</Button>
          ))}
      </div>
      {cashGiven && parseFloat(cashGiven) >= efectivoACobrar && (
        <div style={{ marginTop: 14, padding: '10px 14px', background: 'var(--success-soft)', color: 'var(--success)', borderRadius: 'var(--r-md)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontWeight: 600 }}>{t('pos.change', 'Cambio')}</span>
          <span className="mono" style={{ fontSize: 22, fontWeight: 700 }}>{Q(change)}</span>
        </div>
      )}
    </div>
  );

  // Autorización del voucher o boleta de la transferencia: se guarda con la
  // venta y sale en el ticket.
  const referenciaUI = (
    <div className="field pos-pay-ref">
      <label htmlFor="pos-pay-ref">{t('pos.authNumberOptional', 'No. autorización / boleta (opcional)')}</label>
      <input id="pos-pay-ref" type="text" maxLength={60} value={pagos[0]?.reference || ''}
        onChange={(e) => setPago(0, 'reference', e.target.value)} placeholder={t('pos.ej8472395', 'Ej. 8472395')} />
    </div>
  );

  // ── Render ───────────────────────────────────────────────────────────────
  return (
    <div className={`pos-v2 ${touchMode ? `pos-touch-layout${unaVista ? '' : ' split'}` : 'pos-layout'}`}>

      {/* ── Panel de productos ── */}
      <div
        className="pos-products"
        style={unaVista && touchView !== 'products' ? { display: 'none' } : {}}
      >
        <div className="pos-search-bar">
          <div className={`pos-search-field${veces != null ? ' con-veces' : ''}`} data-tour="pos-search">
            <Icon name="search" size={20} className="icon" />
            {veces != null && (
              <button type="button" className="pos-times" onClick={() => { setVeces(null); searchRef.current?.focus(); }}
                aria-label={t('pos.removeTimes', 'Quitar la cantidad {{n}}', { n: mostrarCantidad(veces) })}>
                {mostrarCantidad(veces)} ×
              </button>
            )}
            <input
              ref={searchRef}
              type="text"
              autoComplete="off"
              placeholder={veces != null ? t('pos.timesPlaceholder', 'Ahora escanea o busca el producto') : t('pos.searchOrScan', 'Busca un producto o escanea su código')}
              value={query}
              onChange={e => escribir(e.target.value)}
              onKeyDown={e => {
                if (lectorDelBuscador(e)) { e.preventDefault(); return; }
                if (e.key === 'Enter') { e.preventDefault(); agregarPorTexto(query, veces); }
                if (e.key === 'Escape' && (query || veces != null)) { e.preventDefault(); setQuery(''); setVeces(null); }
                if (e.key === 'Backspace' && veces != null && e.target.selectionStart === 0 && e.target.selectionEnd === 0) { e.preventDefault(); setVeces(null); }
              }}
              aria-label={t('pos.searchOrScan', 'Busca un producto o escanea su código')}
              autoFocus={!touchMode}
            />
            {!touchMode && <kbd className="pos-kbd">F2</kbd>}
          </div>
          {layout !== 'phone' && (
            <button type="button" className={`pos-mode${touchMode ? ' on' : ''}`} onClick={toggleTouchMode}
              title={touchMode ? t('pos.desktopMode', 'Modo escritorio') : t('pos.touchMode', 'Modo táctil')}>
              <Icon name={touchMode ? 'desktop_windows' : 'touch_app'} size={20} />
              <span>{touchMode ? t('pos.desktopModeShort', 'Escritorio') : t('pos.touchModeShort', 'Táctil')}</span>
            </button>
          )}
        </div>

        <div className="pos-cats" data-tour="pos-categories">
          {CATEGORIES.map(c => (
            <button key={c.id} className={`pos-cat ${(buscando ? 'todos' : cat) === c.id ? 'active' : ''}`} onClick={() => { setCat(c.id); setQuery(''); }}>
              <CategoryIcon value={c.icon} color={c.color} size={24} />
              {c.name}
            </button>
          ))}
        </div>

        {productos.items.length === 0 ? (
          <div className="pos-noresults" data-tour="pos-products" role="status">
            {productos.error ? (
              <>
                <Icon name="alert" size={32} />
                <div>{t('pos.productsFailed', 'No se pudieron cargar los productos')}</div>
                <Button onClick={productos.reintentar}>{t('common.retry', 'Reintentar')}</Button>
              </>
            ) : productos.loading ? <div>{t('common.loading', 'Cargando...')}</div> : (
              <>
                <Icon name="search_off" size={32} />
                <div>{t('pos.noResults', 'Ningún producto coincide')}</div>
              </>
            )}
          </div>
        ) : (
          <div className={touchMode ? 'pos-touch-grid' : 'pos-grid'} data-tour="pos-products" ref={lista} aria-busy={productos.loading}>
            {productos.items.map(p => {
              const u = unidadInicial(p);
              // Al que lleva uno: el de volumen se ve en el carrito, cuando ya hay cantidad.
              const deLista = escalonDe(u.tiers, cantidadInicial(u.step));
              const enCarrito = enElCarrito(cart, p.id, u);
              const hay = (n) => existenciaDe(n, p.unit, p.units.length > 0, t);
              const enOtras = p.tracksStock && p.stock <= 0 && p.elsewhere > 0;
              const bajo = p.tracksStock && p.stock < p.min;
              return (
                <button key={p.id} className={`pos-prod${enCarrito ? ' in-cart' : ''}`} onClick={() => elegirDeLaLista(p)}
                  title={[p.name, p.brand, p.sku].filter(Boolean).join(' · ')}>
                  <div className="pos-prod-top">
                    <ProductThumb product={p} className="pos-prod-ini" />
                    {enCarrito ? <span className="pos-prod-qty">×{mostrarCantidad(enCarrito)}</span>
                      : enOtras ? <span className="pos-prod-low">{t('pos.stockElsewhere', '{{n}} en otra sucursal', { n: hay(p.elsewhere) })}</span>
                        : bajo ? <span className="pos-prod-low">{t('pos.lowStock', 'Quedan {{n}}', { n: hay(p.stock) })}</span> : null}
                  </div>
                  <div className="nm">{p.name}</div>
                  <div className="pr">{deLista ? <><s>{Q(u.price)}</s> {Q(deLista.price)}</> : Q(u.price)}{p.units.length > 0 && <span className="pos-prod-unit"> / {nombreDeUnidad(u.name, t)}</span>}</div>
                </button>
              );
            })}
            {productos.hasMore && (
              <button type="button" ref={verMas} className="pos-more" disabled={productos.loadingMore} onClick={productos.loadMore}>
                {t('pos.showMore', 'Ver más ({{n}} de {{total}})', { n: productos.items.length.toLocaleString('es-GT'), total: productos.total.toLocaleString('es-GT') })}
              </button>
            )}
          </div>
        )}
      </div>

      {/* ── Carrito ── */}
      <div
        className={touchMode ? 'pos-touch-cart' : 'pos-cart'}
        style={unaVista && touchView !== 'cart' ? { display: 'none' } : {}}
      >
        <div className="pos-cart-head">
          <div className="pos-cart-title">
            {t('pos.currentSale', 'Venta actual')}
            {totalItems > 0 && <span className="pos-cart-count">{t('pos.itemsCount', '{{count}} artículos', { count: totalItems })}</span>}
          </div>
          {cart.length > 0 && (
            <button type="button" className="pos-link danger" onClick={vaciar}>
              <Icon name="trash" size={16} /> {t('pos.clear', 'Vaciar')}
            </button>
          )}
        </div>

        {openRegister ? (
          <div className="pos-register ok">
            <Icon name="cash" size={16} />
            {t('pos.registerOpen', 'Caja {{name}} · turno #{{id}}', { name: openRegister.branchName || '', id: openRegister.id })}
          </div>
        ) : (
          <div className="pos-register warn" role="status">
            <Icon name="alert" size={16} />
            <span className="txt">{t('pos.noRegister', 'Sin caja abierta: arma la venta y ábrela para cobrar.')}</span>
            <button type="button" className="pos-link" onClick={() => navigate('/cash')}>{t('pos.openRegister', 'Abrir caja')}</button>
          </div>
        )}

        {/* Cliente */}
        <button type="button" className="pos-client" data-tour="pos-client" onClick={() => setShowClient(true)}>
          <span className="pos-client-av" aria-hidden="true"><Icon name="user" size={18} /></span>
          <span className="pos-client-txt">
            <span className="nm">{client.name}</span>
            <span className="sub">NIT {client.nit} · {client.type}{client.priceList ? ` · ${t('pos.priceListOf', 'Lista {{list}}', { list: client.priceList })}` : ''}{client.nuevo
              ? ` · ${t('pos.newClientPending', 'nuevo, se registra al cobrar')}` : ''}</span>
          </span>
          <span className="pos-link">{t('pos.changeClient', 'Cambiar')}</span>
        </button>

        {/* Items */}
        {cart.length === 0 ? (
          <div className="pos-cart-empty">
            <Icon name="shopping_cart" size={36} />
            <div>{t('pos.emptyCart', 'Sin productos en el carrito')}</div>
            <div className="hint">{touchMode ? t('pos.emptyCartTouch', 'Toca un producto para agregarlo') : t('pos.emptyCartDesk', 'Haz clic en un producto o escanea su código')}</div>
          </div>
        ) : (
          <div className="pos-cart-items">
            {cartWithPromos.map(i => {
              const hasPromo  = i.promoTag !== null;
              // «c/u» para lo que se cuenta; lo que se mide dice su unidad: Q 3.33 / Metro.
              const falta = faltan.find((f) => f.id === i.id);
              const porUnidad = esPieza(i.unit) ? t('pos.each', 'c/u') : `/ ${nombreDeUnidad(i.unit, t)}`;
              return (
                <div key={i.key} className={`pos-line${hasPromo ? ' promo' : ''}`} data-tour="pos-line">
                  <div className="pos-line-name" title={i.name}>{i.name}</div>
                  <div className="pos-line-meta">
                    {hasPromo || i.tier ? (
                      <>
                        <s>{Q(i.publicPrice)}</s> <span className="promo-price">{Q(hasPromo ? i.promoPrice : i.price)}</span>
                        {i.tier && <span className="pos-tag">{i.tier.source === 'list' && client.priceList ? client.priceList : t('pos.fromQty', 'Desde {{n}}', { n: mostrarCantidad(i.tier.min) })}</span>}
                        {hasPromo && <span className="pos-tag">{t('pos.promo', 'Promo')}</span>}
                      </>
                    ) : <>{Q(i.price)}{i.options.length > 1 ? null : ` ${porUnidad}`}</>}
                    {i.options.length > 1 && (
                      <select className="pos-unit" value={i.unitId ?? ''} aria-label={t('pos.unitOf', 'Unidad de {{name}}', { name: i.name })}
                        onChange={(e) => {
                          const elegida = e.target.value === '' ? null : Number(e.target.value);
                          setCart((c) => cambiarUnidad(c, i.key, elegida));
                          alBuscador();
                        }}>
                        {i.options.map((u) => <option key={u.id ?? ''} value={u.id ?? ''}>{nombreDeUnidad(u.name, t)}</option>)}
                      </select>
                    )}
                    {falta && <span className="pos-short">{t('pos.short.tag', 'Hay {{n}}', { n: cuantos(falta, falta.hay) })}</span>}
                    {i.nextTier && (
                      <button type="button" className="pos-link pos-next-tier" title={t('pos.takeQty', 'Poner {{n}}', { n: mostrarCantidad(cantidadPara(i.nextTier, i.step)) })}
                        onClick={() => { ponerCantidad(i, cantidadPara(i.nextTier, i.step)); alBuscador(); }}>
                        {t('pos.nextTier', 'Desde {{n}}: {{price}}', { n: mostrarCantidad(i.nextTier.min), price: Q(i.nextTier.price) })}
                      </button>
                    )}
                  </div>
                  <QtyStepper name={nombreConUnidad(i.name, { id: i.unitId, name: nombreDeUnidad(i.unit, t) })} qty={i.qty} step={i.step}
                    onChange={(n) => ponerCantidad(i, n)} onDone={alBuscador} onCodigo={(codigo) => agregarEscaneado(codigo)} />
                  <div className="pos-line-total">{Q(i.importe)}</div>
                </div>
              );
            })}
          </div>
        )}

        {/* Totales */}
        <div className="pos-totals">
          <div className="row"><span>{t('common.subtotal', 'Subtotal')}</span><span className="v">{Q(subtotal)}</span></div>
          {appliedPromos.map((ap, idx) => (
            <div key={idx} className="row promo"><span>{ap.label}</span><span className="v">−{Q(ap.discount)}</span></div>
          ))}
          {showDiscount || descManual > 0 ? (
            <div className="row pos-discount" data-tour="pos-discount">
              <span className="pos-discount-ctl">
                {t('pos.discount', 'Descuento')}
                <span className="slide-seg sm" role="radiogroup" aria-label={t('pos.discountType', 'Tipo de descuento')}>
                  {['%', 'Q'].map((k) => (
                    <button key={k} type="button" role="radio" aria-checked={discountType === k} className={`chip${discountType === k ? ' active' : ''}`} onClick={() => setDiscountType(k)}>{k}</button>
                  ))}
                  <SlideIndicator />
                </span>
                <input type="number" min="0" step="0.01" inputMode="decimal" autoFocus={showDiscount && !descManual}
                  max={discountType === '%' ? 100 : subtotal} value={discount || ''} placeholder="0"
                  aria-label={t('pos.discount', 'Descuento')}
                  onChange={e => setDiscount(Math.max(0, parseFloat(e.target.value) || 0))} />
                <button type="button" className="icon-btn sm" aria-label={t('pos.removeDiscount', 'Quitar descuento')}
                  onClick={() => { setDiscount(0); setShowDiscount(false); }}><Icon name="x" size={16} /></button>
              </span>
              <span className="v neg">−{Q(descManual)}</span>
            </div>
          ) : (
            cart.length > 0 && (
              <button type="button" className="pos-link pos-add-discount" data-tour="pos-discount" onClick={() => setShowDiscount(true)}>
                <Icon name="plus" size={16} /> {t('pos.addDiscount', 'Agregar descuento')}
              </button>
            )
          )}
          {cart.length > 0 && puntosCliente.cuenta && puntosCliente.cuenta.pointsBalance > 0 && (canje != null ? (
            <div className="row pos-discount">
              <span className="pos-discount-ctl">
                {t('pos.points.redeem', 'Canje')}
                <input type="number" min="0" step="1" inputMode="numeric" autoFocus max={puntosPosibles} value={puntosUsados || ''} placeholder="0"
                  aria-label={t('pos.points.toRedeem', 'Puntos a canjear')}
                  onChange={(e) => setCanje(Math.max(0, parseInt(e.target.value, 10) || 0))} />
                <span className="body-small muted">{t('pos.points.of', 'de {{n}} pts', { n: puntosPosibles.toLocaleString('es-GT') })}</span>
                <button type="button" className="icon-btn sm" aria-label={t('pos.points.remove', 'Quitar canje')} onClick={() => setCanje(null)}><Icon name="x" size={16} /></button>
              </span>
              <span className="v neg">−{Q(descPuntos)}</span>
            </div>
          ) : (
            <button type="button" className="pos-link pos-add-discount" onClick={() => setCanje(puntosPosibles)}>
              <Icon name="tag" size={16} /> {t('pos.points.use', 'Canjear puntos ({{n}} = {{q}})', {
                n: puntosCliente.cuenta.pointsBalance.toLocaleString('es-GT'),
                q: Q(valorDePuntos(puntosCliente.programa, puntosCliente.cuenta.pointsBalance)),
              })}
            </button>
          ))}
          {puntosCliente.programa && !puntosCliente.cuenta && (
            <button type="button" className="pos-link pos-add-discount" disabled={inscribiendo} onClick={inscribirCliente}>
              <Icon name="tag" size={16} /> {t('pos.points.enroll', 'Inscribir al cliente en puntos')}
            </button>
          )}
          <div className="row total"><span>{t('common.total', 'Total')}</span><span className="v">{Q(total)}</span></div>
          <div className="row tax"><span>{t('pos.ivaIncluded', 'IVA incluido (12%)')}</span><span className="v">{Q(iva)}</span></div>
        </div>

        <button
          className={`pos-charge${touchMode ? ' pos-touch-charge' : ''}${cart.length && !openRegister ? ' needs-register' : ''}`}
          data-tour="pos-charge"
          disabled={!cart.length}
          onClick={abrirCobro}
        >
          {cart.length && !openRegister ? (
            <span className="pos-charge-reg"><Icon name="cash" size={20} />{t('pos.openRegisterToCharge', 'Abre una caja para cobrar')}</span>
          ) : (
            <>
              <span>{t('pos.charge', 'Cobrar')}{!touchMode && <kbd className="pos-kbd on-accent">F9</kbd>}</span>
              <span className="amt">{Q(total)}</span>
            </>
          )}
        </button>
      </div>

      {/* ── Tab bar (modo táctil con una vista a la vez) ── */}
      {unaVista && (
        <div className="pos-touch-tab-bar">
          <button className={`pos-touch-tab ${touchView === 'products' ? 'active' : ''}`} onClick={() => setTouchView('products')}>
            <Icon name="box" size={20} />
            <span>{t('pos.products', 'Productos')}</span>
          </button>
          <button className={`pos-touch-tab ${touchView === 'cart' ? 'active' : ''}`} onClick={() => setTouchView('cart')}>
            <Icon name="receipt" size={20} />
            <span>
              {t('pos.cart', 'Carrito')}
              {totalItems > 0 && <span className="pos-touch-cart-badge">{totalItems}</span>}
            </span>
          </button>
          <SlideIndicator />
        </div>
      )}

      {showClient && (
        <ClientDialog current={client} touchMode={touchMode} onClose={() => setShowClient(false)}
          onSelect={elegirCliente} />
      )}

      {/* ── Modal: Cobro ── */}
      {showCharge && (
        <div className="modal-overlay" onClick={() => setShowCharge(false)}>
          <div className={`modal ${touchMode ? 'modal-sm' : 'modal-pay'}`} onClick={e => e.stopPropagation()}>
            <div className="modal-head">
              <h3>{t('pos.paymentTitle', { amount: Q(total) })}</h3>
              <button className="icon-btn" onClick={() => setShowCharge(false)}><Icon name="x" /></button>
            </div>
            <div className="modal-body" data-tour="pos-payment">
              {faltan.length > 0 && (
                <div className="alert pos-short-alert" role="status">
                  <Icon name="alert" size={18} />
                  <span>{textoDeFaltantes()} {quePasaSinExistencia()}</span>
                </div>
              )}
              <div style={{ fontSize: 11, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 6, fontFamily: 'var(--font-mono)' }}>
                {dividido ? t('pos.split.title', 'Formas de pago') : t('pos.paymentMethod', 'Método de pago')}
              </div>
              {!dividido && (
                <div className={`slide-seg full pay-methods${touchMode ? ' touch' : ''}`} role="group" aria-label={t('pos.paymentMethod', 'Método de pago')}>
                  {[
                    { id: 'efectivo',      label: t('pos.paymentMethods.cash', 'Efectivo'),       icon: 'cash' },
                    { id: 'tarjeta',       label: t('pos.paymentMethods.card', 'Tarjeta'),         icon: 'card' },
                    { id: 'transferencia', label: t('pos.paymentMethods.transfer', 'Transferencia'), icon: 'transfer' },
                    credito?.allowed && { id: CREDITO, label: t('pos.paymentMethods.credit', 'Crédito'), icon: 'calendar' },
                  ].filter(Boolean).map((m) => (
                    <button key={m.id} type="button" aria-pressed={pay === m.id}
                      className={`chip${pay === m.id ? ' active' : ''}`} onClick={() => setPay(m.id)}>
                      <Icon name={m.icon} size={touchMode ? 28 : 20} />
                      {m.label}
                    </button>
                  ))}
                  <SlideIndicator />
                </div>
              )}

              {!dividido && pay === 'efectivo' && recibidoUI}

              {!dividido && pay === 'tarjeta' && (
                <>
                  <div style={{ padding: 24, textAlign: 'center', border: '2px dashed var(--border)', borderRadius: 'var(--r-md)' }}>
                    <Icon name="card" size={32} />
                    <div style={{ marginTop: 8, fontSize: 13 }}>{t('pos.waitingCard', 'Esperando lectura del POS bancario…')}</div>
                    <div className="mono muted" style={{ fontSize: 11, marginTop: 4 }}>{t('pos.insertCard', 'Insertar / acercar tarjeta')}</div>
                  </div>
                  {referenciaUI}
                </>
              )}

              {!dividido && pay === 'transferencia' && referenciaUI}

              {alCredito && credito && <CreditoDelCliente credito={credito} total={total} />}

              {dividido && (
                <>
                  <div className="caja-pays">
                    {pagos.map((p, i) => (
                      <div key={i} className="caja-pay-row">
                        <div className="caja-pay-method">
                          <Autocomplete value={p.method} allowClear={false}
                            onChange={(id) => setPago(i, 'method', id || 'efectivo')}
                            options={PAYMENT_METHODS.map((m) => ({ id: m.id, name: etiquetaMetodoPago(m.id, t) }))}
                            aria-label={t('pos.paymentMethod', 'Método de pago')} />
                        </div>
                        <input type="number" min="0" step="0.01" className="field-input mono caja-price" value={p.amount}
                          aria-label={t('pos.split.amount', 'Monto')} onChange={(e) => setPago(i, 'amount', e.target.value)} />
                        {p.method !== 'efectivo' && (
                          <input className="field-input caja-pay-ref" maxLength={60} value={p.reference || ''}
                            placeholder={t('pos.split.reference', 'Autorización o referencia')}
                            aria-label={t('pos.split.reference', 'Autorización o referencia')}
                            onChange={(e) => setPago(i, 'reference', e.target.value)} />
                        )}
                        <button type="button" className="icon-btn" title={t('common.remove', 'Quitar')} aria-label={t('common.remove', 'Quitar')}
                          onClick={() => setPagos((ps) => quitarPago(ps, i))}>
                          <Icon name="trash" size={16} />
                        </button>
                      </div>
                    ))}
                  </div>
                  {frenosDePago(pagos, total).length > 0 && (
                    <ul className="caja-blockers body-small">
                      {frenosDePago(pagos, total).map((b, i) => <li key={i}><Icon name="alert" size={14} />{mensajePago(b)}</li>)}
                    </ul>
                  )}
                  {efectivoACobrar > 0 && recibidoUI}
                </>
              )}

              {!alCredito && pagos.length < MAX_PAYMENTS && (
                <div className="pos-split-add">
                  <Button type="button" size="sm" variant="ghost" icon="plus" onClick={() => setPagos((ps) => agregarPago(ps, total))}>
                    {dividido ? t('pos.split.add', 'Otra forma de pago') : t('pos.split.start', 'Dividir el pago')}
                  </Button>
                </div>
              )}
              {opciones.creditEnabled && credito?.reason === 'no_limit' && (
                <div className="body-small muted">{t('pos.credit.noLimit', '{{name}} no tiene límite de crédito: se define en su ficha de Clientes.', { name: client.name })}</div>
              )}
              {opciones.creditEnabled && credito?.reason === 'blocked' && (
                <div className="body-small muted">{t('pos.credit.blocked', '{{name}} está bloqueado: no se le vende al crédito.', { name: client.name })}</div>
              )}
            </div>
            <div className="modal-foot pay-foot">
              <Button onClick={() => setShowCharge(false)}>{t('common.cancel', 'Cancelar')}</Button>
              <Button icon="check" variant="accent" size="lg" data-tour="pos-confirm" disabled={noDejaVender} style={touchMode ? { fontSize: 16, padding: '14px 24px' } : {}} onClick={handleCharge}>{t('pos.confirmCharge', { amount: Q(total) })}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal: Ticket ── */}
      {showReceipt && (
        <SaleReceiptDialog
          saleId={showReceipt.saleId}
          extras={showReceipt.extras}
          pushToast={pushToast}
          onClose={() => setShowReceipt(null)}
        />
      )}

      {/* Diálogo de autorización en sitio. Se monta una vez; el hook decide
          cuándo aparece y qué nivel exige. */}
      <AuthorizationDialog prompt={authPrompt} />
    </div>
  );
}

/** Lo que hace falta ver antes de fiar: cuánto debe, cuánto le queda y cuándo tendría que pagar. */
function CreditoDelCliente({ credito, total }) {
  const { t } = useTranslation();
  const saldo = Number(credito.balance) || 0;
  const queda = credito.available == null ? null : centavos(Number(credito.available) - total);
  return (
    <>
      <dl className="pos-credit">
        <div><dt>{t('pos.credit.limit', 'Límite')}</dt><dd>{credito.limit == null ? t('pos.credit.unlimited', 'Sin límite') : Q(credito.limit)}</dd></div>
        <div><dt>{saldo < 0 ? t('pos.credit.inFavor', 'A favor') : t('pos.credit.owes', 'Debe')}</dt><dd>{Q(Math.abs(saldo))}</dd></div>
        {credito.available != null && <div><dt>{t('pos.credit.available', 'Disponible')}</dt><dd>{Q(credito.available)}</dd></div>}
        <div>
          <dt>{t('pos.credit.due', 'Vence')}</dt>
          <dd>{fechaDia(credito.dueDate)} <span className="muted">({credito.paymentTerms > 0
            ? t('pos.credit.days', '{{count}} días', { count: credito.paymentTerms }) : t('pos.credit.today', 'hoy')})</span></dd>
        </div>
      </dl>
      {queda != null && queda < 0 && (
        <div className="alert" role="status">
          <Icon name="alert" size={18} />
          <span>{t('pos.credit.over', 'Con esta venta pasa su límite por {{amount}}: puede necesitar autorización.', { amount: Q(-queda) })}</span>
        </div>
      )}
    </>
  );
}

/** Consumidor final: sin cliente del catálogo. */
function clienteCF(t) {
  return { id: null, name: t('pos.clientTypes.cf', 'Consumidor final'), nit: 'CF', type: t('pos.clientTypes.cf', 'Consumidor final') };
}

/** Tipos de cliente: la etiqueta que se ve y el valor que guarda el catálogo, en el mismo orden. */
function tiposCliente(t) {
  return [
    { etiqueta: t('pos.clientTypes.cf', 'Consumidor final'), codigo: 'CF' },
    { etiqueta: t('pos.clientTypes.retail', 'Minorista'), codigo: 'minorista' },
    { etiqueta: t('pos.clientTypes.wholesale', 'Mayorista'), codigo: 'mayorista' },
    { etiqueta: t('pos.clientTypes.exempt', 'Exento'), codigo: 'exento' },
  ];
}

/**
 * Registra en el catálogo el cliente que se capturó en el POS. Se llama al
 * emitir la venta, no al elegirlo: si la venta no se hace, no queda un
 * cliente a medias. Devuelve su id.
 */
export async function registrarClienteNuevo(cliente, t) {
  const tipo = tiposCliente(t).find((x) => x.etiqueta === cliente.type);
  const creado = await createClient({
    name: cliente.name.trim(),
    nit: cliente.nit && cliente.nit !== 'CF' ? cliente.nit : null,
    address: cliente.address?.trim() || null,
    clientType: tipo?.codigo || 'CF',
    creditLimit: 0, paymentTerms: 0, status: 'active',
  });
  return creado.id;
}

const formularioVacio = { name: '', nit: '', address: '' };
/** Lo buscado pasa al campo que corresponde: un número al NIT, lo demás al nombre. */
const formularioDesde = (texto) => (pareceNumero(texto)
  ? { ...formularioVacio, nit: texto.trim() }
  : { ...formularioVacio, name: texto.trim() });

// ── Elegir cliente ───────────────────────────────────────────────────────────
// Primero busca en los clientes registrados (por nombre o NIT). Si no está,
// abre un formulario corto (nombre, NIT, dirección) y el cliente se registra
// al emitir la venta. El tipo de cliente decide qué promociones aplican.
export function ClientDialog({ current, touchMode, onClose, onSelect }) {
  const { t } = useTranslation();
  const [q, setQ] = useStatePOS('');
  const [rows, setRows] = useStatePOS([]);
  const [loading, setLoading] = useStatePOS(false);
  // Texto cuya respuesta ya llegó: «sin coincidencias» se dice solo entonces,
  // no mientras la búsqueda todavía no sale (el aviso parpadeaba).
  const [buscado, setBuscado] = useStatePOS('');
  const [tipo, setTipo] = useStatePOS(current.type);
  const tipos = tiposCliente(t).map((x) => x.etiqueta);

  // Cliente nuevo: se abre solo cuando la búsqueda no encuentra a nadie, o a
  // mano con «Registrar cliente nuevo». Si ya se había capturado uno, vuelve.
  const [abrirNuevo, setAbrirNuevo] = useStatePOS(!!current.nuevo);
  const [nuevo, setNuevo] = useStatePOS(() => (current.nuevo
    ? { name: current.name, nit: current.nit === 'CF' ? '' : current.nit, address: current.address || '' }
    : formularioVacio));
  const tocado = useRefPOS(!!current.nuevo);
  const nombreAuto = useRefPOS('');
  const [errorNuevo, setErrorNuevo] = useStatePOS('');
  const [existente, setExistente] = useStatePOS(null);
  const [validando, setValidando] = useStatePOS(false);
  const { resultado: sat, consultar: consultarSat } = useConsultaNit();

  const sinCoincidencias = !loading && q.trim().length >= 2 && buscado === q.trim() && rows.length === 0;
  const verNuevo = abrirNuevo || sinCoincidencias;

  const setN = (k, v) => {
    tocado.current = true;
    setErrorNuevo('');
    setExistente(null);
    setNuevo((f) => ({ ...f, [k]: v }));
  };

  // Lo que dice la SAT llena el nombre solo si está vacío o lo había puesto
  // ella misma: lo que el cajero escribió no se pisa.
  const consultarNitNuevo = async (nit) => {
    const r = await consultarSat(nit);
    if (r?.estado !== 'ENCONTRADO' || !r.nombre) return;
    setNuevo((f) => {
      if (f.name.trim() && f.name !== nombreAuto.current) return f;
      nombreAuto.current = r.nombre;
      return { ...f, name: r.nombre };
    });
  };

  // Mientras el cajero no toque el formulario, sigue a lo que va buscando.
  useEffectPOS(() => {
    if (!sinCoincidencias || tocado.current) return;
    const f = formularioDesde(q);
    setNuevo(f);
    if (f.nit) consultarNitNuevo(f.nit);
  }, [sinCoincidencias, q]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffectPOS(() => {
    const texto = q.trim();
    if (texto.length < 2) { setRows([]); return undefined; }
    let vivo = true;
    setLoading(true);
    const h = setTimeout(() => {
      listClients({ search: texto, size: 8 })
        .then((r) => { if (vivo) setRows(Array.isArray(r) ? r : (r?.content ?? [])); })
        .catch(() => { if (vivo) setRows([]); })
        .finally(() => { if (vivo) { setLoading(false); setBuscado(texto); } });
    }, 250);
    return () => { vivo = false; clearTimeout(h); };
  }, [q]);

  // Su lista solo si hoy se cobra con ella: desactivada o fuera del plan, paga el precio público.
  const usarExistente = (c) => onSelect({
    id: c.id, name: c.name, nit: c.nit || 'CF', type: tipo, priceList: c.priceList?.applies ? c.priceList.name : null,
  });

  const usarNuevo = async () => {
    const name = nuevo.name.trim();
    const nit = normalizarNit(nuevo.nit);
    if (!name) { setErrorNuevo(t('pos.newClientNameRequired', 'Escribe el nombre del cliente.')); return; }
    if (nit && !identificacionValida(nit)) {
      setErrorNuevo(t('nit.invalid', 'NIT o CUI inválido: revisa el dígito verificador.'));
      return;
    }
    // Antes de capturarlo como nuevo, que no exista ya con ese NIT (la
    // búsqueda pudo haber sido por nombre).
    if (nit && !esConsumidorFinal(nit)) {
      setValidando(true);
      try {
        const r = await listClients({ search: nit, size: 5 });
        const lista = Array.isArray(r) ? r : (r?.content ?? []);
        const igual = lista.find((c) => normalizarNit(c.nit) === nit);
        if (igual) { setExistente(igual); return; }
      } catch { /* sin red: que lo intente al cobrar */ } finally { setValidando(false); }
    }
    onSelect({
      id: null, nuevo: true, name,
      nit: nit && !esConsumidorFinal(nit) ? nit : 'CF',
      address: nuevo.address.trim(), type: tipo,
    });
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className={`modal ${touchMode ? 'modal-sm' : ''} pos-client-modal`} onClick={(e) => e.stopPropagation()} role="dialog" aria-label={t('pos.clientTitle', 'Cliente de la venta')}>
        <div className="modal-head">
          <h3>{t('pos.clientTitle', 'Cliente de la venta')}</h3>
          <button className="icon-btn" onClick={onClose} aria-label={t('common.close', 'Cerrar')}><Icon name="x" /></button>
        </div>
        <div className="modal-body">
          <button type="button" className={`pos-client-opt${current.id == null && !current.nuevo ? ' on' : ''}`} onClick={() => onSelect({ ...clienteCF(t), type: tipo })}>
            <Icon name="user" size={18} />
            <span><strong>{t('pos.clientTypes.cf', 'Consumidor final')}</strong><span className="sub">NIT CF</span></span>
          </button>
          <div className="pos-search-field pos-client-search">
            <Icon name="search" size={18} className="icon" />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('pos.clientSearch', 'Buscar cliente por nombre o NIT')}
              aria-label={t('pos.clientSearch', 'Buscar cliente por nombre o NIT')} />
          </div>
          <div className="pos-client-list">
            {loading && <div className="muted pos-client-hint">{t('common.loading', 'Cargando…')}</div>}
            {sinCoincidencias && (
              <div className="muted pos-client-hint">{t('pos.clientNone', 'Sin clientes con ese nombre o NIT')}</div>
            )}
            {rows.map((c) => (
              <button key={c.id} type="button" className={`pos-client-opt${current.id === c.id ? ' on' : ''}`}
                onClick={() => usarExistente(c)}>
                <Icon name="user" size={18} />
                <span><strong>{c.name}</strong><span className="sub">NIT {c.nit || 'CF'}{c.priceList?.applies ? ` · ${t('pos.priceListOf', 'Lista {{list}}', { list: c.priceList.name })}` : ''}</span></span>
              </button>
            ))}
            {!verNuevo && rows.length > 0 && (
              <button type="button" className="pos-link pos-client-new-open" onClick={() => { setAbrirNuevo(true); if (!tocado.current) setNuevo(formularioDesde(q)); }}>
                <Icon name="plus" size={16} />{t('pos.newClientOpen', 'Registrar cliente nuevo')}
              </button>
            )}
          </div>

          {verNuevo && (
            <section className="pos-client-new" aria-label={t('pos.newClient', 'Cliente nuevo')}>
              <div className="pos-client-new-head">
                <strong>{t('pos.newClient', 'Cliente nuevo')}</strong>
                <span className="muted">{t('pos.newClientHint', 'Se registra al emitir la venta.')}</span>
              </div>
              <div className="field">
                <label className="field-label" htmlFor="pos-nuevo-nit">{t('pos.newClientNit', 'NIT o CUI')}</label>
                <input id="pos-nuevo-nit" className="field-input mono" placeholder="CF" value={nuevo.nit}
                  onChange={(e) => setN('nit', e.target.value)} onBlur={() => consultarNitNuevo(nuevo.nit)} />
                <NitHint resultado={sat} nombreActual={nuevo.name}
                  onUsar={(nombre) => { nombreAuto.current = nombre; setN('name', nombre); }} />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="pos-nuevo-nombre">{t('pos.newClientName', 'Nombre')}</label>
                <input id="pos-nuevo-nombre" className="field-input" value={nuevo.name} onChange={(e) => setN('name', e.target.value)} />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="pos-nuevo-dir">{t('pos.newClientAddress', 'Dirección')}</label>
                <input id="pos-nuevo-dir" className="field-input" placeholder={t('pos.newClientAddressPh', 'Ciudad')}
                  value={nuevo.address} onChange={(e) => setN('address', e.target.value)} />
              </div>
              {errorNuevo && <div className="nit-hint error" role="alert">{errorNuevo}</div>}
              {existente && (
                <div className="nit-hint info" role="status">
                  <span>{t('pos.newClientExists', 'Ya hay un cliente con ese NIT:')} <strong>{existente.name}</strong></span>
                  <button type="button" className="nit-hint-use" onClick={() => usarExistente(existente)}>
                    {t('pos.newClientUseExisting', 'Usar ese cliente')}
                  </button>
                </div>
              )}
              <div className="pos-client-new-foot">
                <Button variant="accent" icon="check" onClick={usarNuevo} disabled={validando}>
                  {t('pos.newClientUse', 'Usar en la venta')}
                </Button>
              </div>
            </section>
          )}

          <div className="field pos-client-type">
            <label>{t('pos.clientType', 'Tipo de cliente (para promociones)')}</label>
            <div className="slide-seg full">
              {tipos.map((x) => (
                <button key={x} type="button" className={`chip${tipo === x ? ' active' : ''}`} onClick={() => setTipo(x)}>{x}</button>
              ))}
              <SlideIndicator />
            </div>
          </div>
        </div>
        <div className="modal-foot">
          <Button onClick={onClose}>{t('common.cancel', 'Cancelar')}</Button>
          <Button onClick={() => onSelect({ ...current, type: tipo })}>{t('pos.keepClient', 'Usar este tipo')}</Button>
        </div>
      </div>
    </div>
  );
}

// ── Numpad táctil ────────────────────────────────────────────────────────────
function TouchNumpad({ value, onChange, total, Q, label = null }) {
  const { t } = useTranslation();
  const handleKey = (key) => {
    if (key === '⌫') { onChange(v => v.slice(0, -1)); return; }
    if (key === '.' && value.includes('.')) return;
    if (value.includes('.') && value.split('.')[1]?.length >= 2) return;
    onChange(v => (v === '0' ? (key === '.' ? '0.' : key) : v + key));
  };

  const numVal  = parseFloat(value) || 0;
  const vchange  = numVal - total;
  const keys    = ['7','8','9','4','5','6','1','2','3','.','0','⌫'];

  const quickAmounts = [
    total,
    Math.ceil(total / 50) * 50,
    Math.ceil(total / 100) * 100,
    Math.ceil(total / 100) * 100 + 100,
  ].filter((v, i, a) => a.indexOf(v) === i && v >= total);

  return (
    <div>
      <div className="pos-touch-numpad-display">
        <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 4 }}>{label || t('pos.amountReceived', 'Monto recibido')}</div>
        <div className="pos-touch-numpad-value">Q {value || '0'}</div>
        {numVal >= total && (
          <div className="pos-touch-numpad-change">
            {t('pos.change', 'Cambio')}: <strong>Q {vchange.toFixed(2)}</strong>
          </div>
        )}
      </div>

      <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
        {quickAmounts.map((v, i) => (
          <Button size="sm" key={i} style={{ flex: 1 }} onClick={() => onChange(v.toFixed(2))}>
            Q{Number.isInteger(v) ? v : v.toFixed(2)}
          </Button>
        ))}
      </div>

      <div className="pos-touch-numpad">
        {keys.map(k => (
          <button
            key={k}
            className={`pos-touch-numpad-key${k === '⌫' ? ' del' : ''}`}
            onClick={() => handleKey(k)}
          >
            {k}
          </button>
        ))}
      </div>
    </div>
  );
}

export default POSModule;
