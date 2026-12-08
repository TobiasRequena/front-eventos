import { httpClient } from '@/api/httpClient'

export async function getComunicaciones(eventoId) {
  const { data } = await httpClient.get(`/eventos/${eventoId}/comunicaciones`)
  return data.comunicaciones
}

export async function enviarComunicacion(eventoId, formData) {
  const { data } = await httpClient.post(`/eventos/${eventoId}/comunicaciones`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return data
}

export async function enviarMailAusentes(eventoId, { participanteIds, mensaje }) {
  const { data } = await httpClient.post(`/eventos/${eventoId}/comunicaciones/ausentes`, {
    participanteIds,
    mensaje,
  })
  return data
}
// Grupos de inscripción del evento (tabla `grupo`), para elegir destinatarios
export async function getGruposEvento(eventoId) {
  const { data } = await httpClient.get(`/eventos/${eventoId}/grupos`)
  return data.grupos
}
