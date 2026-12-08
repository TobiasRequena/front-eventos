// Autochequeo: node src/lib/acreditacionOffline.check.mjs
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { escanearOffline } from './acreditacionOffline.js'

const h = (s) => createHash('sha256').update(s).digest('hex')
const base = { es_mayor: true, estado_pago: 'aprobado', acreditado: false, autorizacion_pendiente: false, certificado_pendiente: false }
const snap = {
  grupos: { g1: { nombre: 'Grupo 1', localidad: 'Rosario', solicitudes_pendientes: 2 } },
  participantes: [
    { ...base, qr_hash: h('qr-ref'), id: 'p1', nombre: 'Ana', apellido: 'A', rol_grupo: 'responsable', grupo_id: 'g1', en_grupo: true },
    { ...base, qr_hash: h('qr-int'), id: 'p2', nombre: 'Beto', apellido: 'B', rol_grupo: 'integrante', grupo_id: 'g1', en_grupo: true },
    { ...base, qr_hash: h('qr-pen'), id: 'p3', nombre: 'Caro', apellido: 'C', rol_grupo: 'autoinscripto', grupo_id: 'g1', en_grupo: false },
    { ...base, qr_hash: h('qr-solo'), id: 'p4', nombre: 'Dani', apellido: 'D', rol_grupo: null, grupo_id: null, en_grupo: false },
  ],
}

const ref = await escanearOffline('qr-ref', 'e1', snap)
assert.equal(ref.participante.id, 'p1')
assert.equal(ref.offline, true)
assert.equal(ref.participante.qr_hash, undefined)
assert.deepEqual(ref.grupo.integrantes.map((i) => i.id), ['p1', 'p2'])
assert.equal(ref.grupo.solicitudesPendientes, 2)

const int = await escanearOffline('qr-int', 'e1', snap)
assert.deepEqual(int.grupo, { id: 'g1', nombre: 'Grupo 1', localidad: 'Rosario' })

const solo = await escanearOffline('qr-solo', 'e1', snap)
assert.equal(solo.grupo, null)

assert.equal(await escanearOffline('no-existe', 'e1', snap), null)
assert.equal(await escanearOffline('qr-ref', 'e1', null), null)
console.log('acreditacionOffline OK')
