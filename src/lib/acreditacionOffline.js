// Acreditación sin señal: copia mínima de participantes + cola de check-ins pendientes.
// shortcut: localStorage (~5 MB) alcanza para ~20.000 participantes; pasar a IndexedDB si se supera.

const k = (tipo, id) => `talita_acred_${tipo}_${id}`

function leer(clave, porDefecto) {
  try {
    return JSON.parse(localStorage.getItem(clave)) ?? porDefecto
  } catch {
    return porDefecto
  }
}
const escribir = (clave, valor) => localStorage.setItem(clave, JSON.stringify(valor))

// Error de red (sin respuesta del server), no un 4xx/5xx
export const esErrorDeRed = (err) => Boolean(err?.isAxiosError && !err.response)

export const guardarEvento = (codigo, evento) => escribir(k('evento', codigo), evento)
export const leerEvento = (codigo) => leer(k('evento', codigo), null)

export const leerSnapshot = (eventoId) => leer(k('snapshot', eventoId), null)
export function guardarSnapshot(eventoId, snapshot) {
  // Lo encolado todavía no llegó al server: no pisarlo con "sin acreditar"
  const pendientes = new Set(leerCola(eventoId))
  for (const p of snapshot.participantes) if (pendientes.has(p.id)) p.acreditado = true
  escribir(k('snapshot', eventoId), snapshot)
}

export const leerCola = (eventoId) => leer(k('cola', eventoId), [])

export function encolar(eventoId, ids) {
  escribir(k('cola', eventoId), [...new Set([...leerCola(eventoId), ...ids])])
  const snap = leerSnapshot(eventoId)
  if (snap) guardarSnapshot(eventoId, snap)
}

/** Lo acreditado con señal también va a la copia local: si después se corta, no figura "sin acreditar". */
export function marcarAcreditados(eventoId, ids) {
  const snap = leerSnapshot(eventoId)
  if (!snap) return
  const set = new Set(ids)
  for (const p of snap.participantes) if (set.has(p.id)) p.acreditado = true
  escribir(k('snapshot', eventoId), snap)
}

/** El server todavía no conoce lo encolado: lo marca en su respuesta. */
export function aplicarCola(data, ids) {
  const cola = new Set(ids)
  const marcar = (p) => (cola.has(p.id) ? { ...p, acreditado: true } : p)
  const { participante, grupo } = data
  return {
    ...data,
    participante: marcar(participante),
    grupo: grupo?.integrantes ? { ...grupo, integrantes: grupo.integrantes.map(marcar) } : grupo,
  }
}

/**
 * Envía toda la cola en una sola acreditación grupal. Lo que ya estaba
 * acreditado vuelve como 'ya_acreditado', así que reenviar es seguro.
 * shortcut: el check-in queda con la hora del envío, no la del escaneo; agregar `momento` al endpoint si importa.
 */
export async function enviarCola(eventoId, acreditadorId, acreditarGrupal) {
  const ids = leerCola(eventoId)
  if (ids.length === 0) return 0
  await acreditarGrupal({ participanteIds: ids, acreditadorId, eventoId })
  // Solo saco lo enviado: pudieron encolarse más mientras tanto
  const enviados = new Set(ids)
  escribir(k('cola', eventoId), leerCola(eventoId).filter((id) => !enviados.has(id)))
  return ids.length
}

async function sha256(texto) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * Resuelve un QR contra la copia local con el mismo formato que la API
 * (`{ participante, grupo }`), sin DNI. Devuelve null si no está.
 */
export async function escanearOffline(qr, eventoId, snapshot = leerSnapshot(eventoId)) {
  if (!snapshot) return null
  const hash = await sha256(qr)
  const p = snapshot.participantes.find((x) => x.qr_hash === hash)
  return p ? armarResultado(p, snapshot) : null
}

/**
 * Busca un DNI en la copia local. La copia trae solo el comienzo del hash,
 * así que puede coincidir más de una persona: devuelve todas.
 */
export async function buscarPorDniOffline(dni, eventoId, snapshot = leerSnapshot(eventoId)) {
  if (!snapshot) return []
  const hash5 = (await sha256(dni)).slice(0, 5)
  return snapshot.participantes
    .filter((x) => x.dni_hash5 === hash5)
    .map((p) => ({ ...armarResultado(p, snapshot), porDni: true }))
}

function armarResultado(p, snapshot) {
  const g = p.grupo_id ? snapshot.grupos[p.grupo_id] : null
  let grupo = null
  if (g && p.rol_grupo === 'responsable') {
    grupo = {
      id: p.grupo_id,
      nombre: g.nombre,
      solicitudesPendientes: g.solicitudes_pendientes,
      integrantes: snapshot.participantes
        .filter((x) => x.grupo_id === p.grupo_id && x.en_grupo)
        .map(({ id, nombre, apellido, es_mayor, estado_pago, acreditado }) => (
          { id, nombre, apellido, es_mayor, estado_pago, acreditado }
        )),
    }
  } else if (g && ['integrante', 'autoinscripto'].includes(p.rol_grupo)) {
    const ref = snapshot.participantes.find((x) => x.grupo_id === p.grupo_id && x.rol_grupo === 'responsable' && x.en_grupo)
    grupo = {
      id: p.grupo_id,
      nombre: g.nombre,
      localidad: g.localidad,
      referente: ref ? { nombre: ref.nombre, apellido: ref.apellido, acreditado: ref.acreditado } : null,
    }
  }

  const participante = {
    id: p.id,
    nombre: p.nombre,
    apellido: p.apellido,
    es_mayor: p.es_mayor,
    estado_pago: p.estado_pago,
    rol_grupo: p.rol_grupo,
    acreditado: p.acreditado,
    autorizacion_pendiente: p.autorizacion_pendiente,
    certificado_pendiente: p.certificado_pendiente,
  }
  return { participante, grupo, offline: true }
}
