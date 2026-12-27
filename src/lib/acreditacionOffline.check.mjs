// Autochequeo: node src/lib/acreditacionOffline.check.mjs
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { aplicarCola, buscarPorDniOffline, escanearOffline, guardarSnapshot, marcarAcreditados } from './acreditacionOffline.js'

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
assert.deepEqual(int.grupo, {
  id: 'g1', nombre: 'Grupo 1', localidad: 'Rosario', referente: { nombre: 'Ana', apellido: 'A', acreditado: false },
})
const conRefAcreditado = structuredClone(snap)
conRefAcreditado.participantes[0].acreditado = true
assert.equal((await escanearOffline('qr-int', 'e1', conRefAcreditado)).grupo.referente.acreditado, true)

const solo = await escanearOffline('qr-solo', 'e1', snap)
assert.equal(solo.grupo, null)

assert.equal(await escanearOffline('no-existe', 'e1', snap), null)
assert.equal(await escanearOffline('qr-ref', 'e1', null), null)

// DNI: una coincidencia, ninguna, dos, y copias sin dni_hash5
const conDni = structuredClone(snap)
conDni.participantes[1].dni_hash5 = h('12345678').slice(0, 5)
const [porDni, ...resto] = await buscarPorDniOffline('12345678', 'e1', conDni)
assert.equal(porDni.participante.id, 'p2')
assert.equal(porDni.porDni, true)
assert.equal(porDni.participante.dni_hash5, undefined)
assert.equal(resto.length, 0)
assert.deepEqual(await buscarPorDniOffline('87654321', 'e1', conDni), [])
conDni.participantes[3].dni_hash5 = h('12345678').slice(0, 5)
assert.equal((await buscarPorDniOffline('12345678', 'e1', conDni)).length, 2)
assert.deepEqual(await buscarPorDniOffline('12345678', 'e1', snap), [])
assert.deepEqual(await buscarPorDniOffline('12345678', 'e1', null), [])

// Acreditado con señal: la copia local tiene que enterarse
const store = {}
globalThis.localStorage = { getItem: (c) => store[c] ?? null, setItem: (c, v) => { store[c] = v } }
marcarAcreditados('e1', ['p2']) // sin copia no rompe
guardarSnapshot('e1', structuredClone(conDni))
marcarAcreditados('e1', ['p2'])
assert.equal((await escanearOffline('qr-int', 'e1')).participante.acreditado, true)
assert.equal((await escanearOffline('qr-solo', 'e1')).participante.acreditado, false)

// Encolado sin enviar: la respuesta del server se corrige
const conCola = aplicarCola(ref, ['p1', 'p2'])
assert.equal(conCola.participante.acreditado, true)
assert.deepEqual(conCola.grupo.integrantes.map((i) => i.acreditado), [true, true])
assert.equal(aplicarCola(solo, ['p1']).participante.acreditado, false)
assert.equal(aplicarCola(int, []).grupo, int.grupo)
console.log('acreditacionOffline OK')
