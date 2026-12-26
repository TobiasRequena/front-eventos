import axios from 'axios'
import { httpClient } from '@/api/httpClient'

const BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api/v1'
const publicClient = axios.create({ baseURL: BASE_URL })

export async function crearSesionAcreditacion({ nombre, apellido, eventoId }) {
  const { data } = await publicClient.post('/acreditacion/sesion', {
    nombre,
    apellido,
    eventoId,
  })
  return data.sesion
}

export async function escanearQr({ qr, eventoId }) {
  const { data } = await publicClient.get('/acreditacion/escanear', {
    params: { qr, eventoId },
  })
  return data
}

export async function buscarPorDni({ dni, eventoId, acreditadorId }) {
  const { data } = await publicClient.get('/acreditacion/escanear', {
    params: { dni, eventoId, acreditadorId },
  })
  return data
}

export async function getSnapshotOffline({ eventoId, acreditadorId }) {
  const { data } = await publicClient.get('/acreditacion/snapshot', {
    params: { eventoId, acreditadorId },
    timeout: 30000,
  })
  return data
}

export async function acreditarIndividual({ participanteId, acreditadorId, eventoId }) {
  const { data } = await publicClient.post('/acreditacion/individual', {
    participanteId,
    acreditadorId,
    eventoId,
    puntoAccesoId: null,
  })
  return data
}

export async function acreditarGrupal({ participanteIds, acreditadorId, eventoId }) {
  const { data } = await publicClient.post('/acreditacion/grupal', {
    participanteIds,
    acreditadorId,
    eventoId,
    puntoAccesoId: null,
  }, { timeout: 15000 }) // con señal débil el pedido puede quedar colgado; reenviar es seguro
  return data
}

export async function getAcreditadores(eventoId) {
  const { data } = await httpClient.get(`/acreditacion/acreditadores?eventoId=${eventoId}`)
  return data.acreditadores
}