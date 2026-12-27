import { useEffect, useRef, useState } from 'react'
import { Html5Qrcode } from 'html5-qrcode'
import { io } from 'socket.io-client'
import { LogOut, ScanLine, Users, CheckCircle2, WifiOff } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { buscarPorDni, escanearQr, getSnapshotOffline, acreditarGrupal } from '@/api/acreditacion.api'
import {
  aplicarCola, buscarPorDniOffline, esErrorDeRed, escanearOffline, enviarCola, guardarSnapshot, leerCola, marcarAcreditados,
} from '@/lib/acreditacionOffline'
import { AcreditacionResultado } from '@/pages/acreditacion/AcreditacionResultado'

// 'grupal' también es la cola offline, que puede traer gente suelta
function textoCheckin(checkin) {
  if (checkin.tipo !== 'grupal') return `${checkin.nombre} ${checkin.apellido}`
  const { acreditados } = checkin
  if (acreditados.length === 1) return `${acreditados[0].nombre} ${acreditados[0].apellido}`
  const { grupo_id } = acreditados[0]
  const mismoGrupo = grupo_id && acreditados.every((a) => a.grupo_id === grupo_id)
  return mismoGrupo ? `Grupo de ${acreditados.length} acreditado` : `${acreditados.length} personas acreditadas`
}

export function AcreditacionEscaner({ evento, sesion, onCerrarSesion }) {
  const [resultado, setResultado] = useState(null)
  const [escaneando, setEscaneando] = useState(false)
  const [totalAcreditados, setTotalAcreditados] = useState(0)
  const [ultimoCheckin, setUltimoCheckin] = useState(null)
  const [online, setOnline] = useState(navigator.onLine)
  const [pendientes, setPendientes] = useState(() => leerCola(evento.id).length)

  const [dni, setDni] = useState('')
  const [buscando, setBuscando] = useState(false)
  const [coincidencias, setCoincidencias] = useState([])

  const scannerRef = useRef(null)
  const procesandoRef = useRef(false)
  const mountedRef = useRef(false)
  const SOCKET_URL = import.meta.env.VITE_API_URL?.replace('/api/v1', '') ?? 'http://localhost:3000'

  // Socket.IO — una sola conexión durante toda la vida del componente
  useEffect(() => {
    const socket = io(SOCKET_URL, { transports: ['websocket'] })
    // En cada conexión, no solo la primera: al reconectarse el server no recuerda la sala
    socket.on('connect', () => socket.emit('unirse_evento', evento.id))
    socket.on('checkin:nuevo', (data) => {
      setTotalAcreditados(data.totalAcreditados)
      if (data.cantidad !== 0) setUltimoCheckin(data)
      marcarAcreditados(evento.id, data.tipo === 'grupal' ? data.acreditados.map((a) => a.participanteId) : [data.participanteId])
    })
    return () => socket.disconnect()
  }, [evento.id])

  // Sincronización offline: al abrir y cada vez que vuelve la señal,
  // primero manda la cola y después baja la copia local actualizada.
  // El evento 'online' puede llegar antes de que la red responda (o no llegar),
  // así que mientras quede algo sin sincronizar se reintenta solo.
  useEffect(() => {
    let enCurso = false
    let faltaCopia = true
    let proximoIntento = 0

    async function sincronizar() {
      setOnline(navigator.onLine)
      if (enCurso) return
      enCurso = true
      try {
        const enviados = await enviarCola(evento.id, sesion.id, acreditarGrupal)
        if (enviados) toast.success(`${enviados} acreditación${enviados !== 1 ? 'es' : ''} pendiente${enviados !== 1 ? 's' : ''} enviada${enviados !== 1 ? 's' : ''}.`)
        setPendientes(leerCola(evento.id).length)
        guardarSnapshot(evento.id, await getSnapshotOffline({ eventoId: evento.id, acreditadorId: sesion.id }))
        faltaCopia = false
      } catch (err) {
        // Si el server contestó con error, esperar más para no gastar el límite de pedidos
        proximoIntento = Date.now() + (esErrorDeRed(err) ? 0 : 60000)
      }
      enCurso = false
      setPendientes(leerCola(evento.id).length)
    }
    const alVolver = () => {
      faltaCopia = true
      sincronizar()
    }
    const offline = () => setOnline(false)
    sincronizar()
    const reintento = setInterval(() => {
      if ((faltaCopia || leerCola(evento.id).length > 0) && Date.now() >= proximoIntento) sincronizar()
    }, 5000)
    window.addEventListener('online', alVolver)
    window.addEventListener('offline', offline)
    return () => {
      clearInterval(reintento)
      window.removeEventListener('online', alVolver)
      window.removeEventListener('offline', offline)
    }
  }, [evento.id, sesion.id])

  // Scanner — una sola instancia, nunca se destruye
  useEffect(() => {
    if (mountedRef.current) return
    mountedRef.current = true

    const scanner = new Html5Qrcode('qr-reader')
    scannerRef.current = scanner

    scanner.start(
      { facingMode: 'environment' },
      { fps: 10, qrbox: { width: 250, height: 250 } },
      async (qrText) => {
        if (procesandoRef.current) return
        procesandoRef.current = true
        try {
          await scanner.pause(true)
          setEscaneando(false)
          let data
          try {
            data = aplicarCola(await escanearQr({ qr: qrText, eventoId: evento.id }), leerCola(evento.id))
          } catch (err) {
            if (!esErrorDeRed(err)) throw err
            data = await escanearOffline(qrText, evento.id)
            if (!data) throw Object.assign(new Error('offline'), { offlineNoEncontrado: true })
          }
          setResultado(data)
        } catch (err) {
          procesandoRef.current = false
          const status = err?.response?.status
          if (err.offlineNoEncontrado) {
            toast.error('Sin conexión: este QR no está en la copia descargada.')
          } else if (status === 404) {
            toast.error('QR no válido para este evento.')
          } else if (status === 402) {
            const { message, monto } = err.response.data.error
            toast.error(`${message} Monto: $${parseFloat(monto).toLocaleString('es-AR')}`, {
              duration: 8000,
            })
          } else {
            toast.error('Error al leer el QR.')
          }
          scanner.resume()
          setEscaneando(true)
        }
      },
      () => { }
    )
      .then(() => setEscaneando(true))
      .catch(() => toast.error('No pudimos acceder a la cámara.'))

    return () => {
      try {
        const state = scanner.getState()
        if (state === 2 || state === 3) scanner.stop().catch(() => { })
        scanner.clear()
      } catch { }
    }
  }, [])

  function pausarScanner() {
    try {
      scannerRef.current?.pause(true)
      setEscaneando(false)
    } catch { /* sin cámara (permiso denegado): se puede buscar por DNI igual */ }
  }

  function reanudarScanner() {
    procesandoRef.current = false
    try {
      scannerRef.current?.resume()
      setEscaneando(true)
    } catch { }
  }

  function handleVolver() {
    setResultado(null)
    setPendientes(leerCola(evento.id).length)
    reanudarScanner()
  }

  function mostrarPorDni(data) {
    setDni('')
    setCoincidencias([])
    setResultado(data)
  }

  async function handleBuscarDni(e) {
    e.preventDefault()
    if (procesandoRef.current) return
    const limpio = dni.replace(/[.\s]/g, '')
    if (!/^\d{7,8}$/.test(limpio)) {
      toast.error('Ingresá un DNI válido, de 7 u 8 números.')
      return
    }
    procesandoRef.current = true
    setBuscando(true)
    setCoincidencias([])
    pausarScanner()
    try {
      const data = await buscarPorDni({ dni: limpio, eventoId: evento.id, acreditadorId: sesion.id })
      mostrarPorDni(aplicarCola(data, leerCola(evento.id)))
    } catch (err) {
      const encontrados = esErrorDeRed(err) ? await buscarPorDniOffline(limpio, evento.id) : []
      if (encontrados.length === 1) {
        mostrarPorDni(encontrados[0])
        return
      }
      const status = err?.response?.status
      if (encontrados.length > 1) setCoincidencias(encontrados)
      else if (esErrorDeRed(err)) toast.error('Sin conexión: este DNI no está en la copia descargada.')
      else if (status === 404) toast.error('No hay ningún participante con ese DNI.')
      else if (status === 403) toast.error('Tu sesión ya no es válida. Salí y volvé a ingresar.')
      else toast.error('No pudimos buscar el DNI.')
      reanudarScanner()
    } finally {
      setBuscando(false)
    }
  }

  function elegirCoincidencia(data) {
    if (procesandoRef.current) return
    procesandoRef.current = true
    pausarScanner()
    mostrarPorDni(data)
  }

  function handleCerrarSesion() {
    try {
      const state = scannerRef.current?.getState()
      if (state === 2 || state === 3) {
        scannerRef.current?.stop().catch(() => { })
      }
      scannerRef.current?.clear()
    } catch { }
    onCerrarSesion()
  }

  return (
    <div className="flex min-h-svh flex-col bg-background">
      <header className="flex items-center justify-between border-b border-border px-4 py-3">
        <div>
          <p className="text-xs text-muted-foreground">Acreditando en</p>
          <p className="text-sm font-medium text-foreground">{evento.nombre}</p>
        </div>
        <div className="flex items-center gap-3">
          {(!online || pendientes > 0) && (
            <div className="flex items-center gap-1.5 text-xs text-warning">
              {!online && <WifiOff className="h-4 w-4" />}
              {!online && 'Sin conexión'}
              {!online && pendientes > 0 && ' · '}
              {pendientes > 0 && `${pendientes} pendiente${pendientes !== 1 ? 's' : ''}`}
            </div>
          )}
          {totalAcreditados > 0 && (
            <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <Users className="h-4 w-4" />
              {totalAcreditados} acreditados
            </div>
          )}
          <Button variant="ghost" size="sm" onClick={handleCerrarSesion} className="gap-1.5">
            <LogOut className="h-4 w-4" />
            Salir
          </Button>
        </div>
      </header>

      {/* El div del scanner siempre está en el DOM — solo se oculta */}
      <div
        className={resultado ? 'hidden' : 'flex flex-1 flex-col items-center justify-center gap-6 p-6'}
      >
        <div className="text-center">
          <ScanLine className="mx-auto mb-2 h-8 w-8 text-muted-foreground" />
          <p className="text-sm font-medium text-foreground">
            Apuntá la cámara al QR del participante
          </p>
          <p className="text-xs text-muted-foreground">
            {sesion.nombre} {sesion.apellido}
          </p>
        </div>

        {escaneando && (
          <p className="text-xs text-muted-foreground animate-pulse">
            Cámara activa — apuntá al QR
          </p>
        )}

        <div
          id="qr-reader"
          className="w-full max-w-sm overflow-hidden rounded-xl border border-border"
          style={{ minHeight: '300px' }}
        />

        <form onSubmit={handleBuscarDni} className="w-full max-w-sm space-y-2">
          <Label htmlFor="buscar-dni">¿No tiene el QR? Buscá por DNI</Label>
          <div className="flex gap-2">
            <Input
              id="buscar-dni"
              inputMode="numeric"
              autoComplete="off"
              placeholder="12345678"
              value={dni}
              onChange={(e) => {
                setDni(e.target.value)
                setCoincidencias([])
              }}
            />
            <Button type="submit" disabled={buscando || !dni.trim()}>
              {buscando ? 'Buscando...' : 'Buscar'}
            </Button>
          </div>
          {coincidencias.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">
                Sin conexión hay más de una coincidencia. Elegí la que figura en el documento:
              </p>
              {coincidencias.map((c) => (
                <Button
                  key={c.participante.id}
                  type="button"
                  variant="outline"
                  className="w-full"
                  onClick={() => elegirCoincidencia(c)}
                >
                  {c.participante.nombre} {c.participante.apellido}
                </Button>
              ))}
            </div>
          )}
        </form>

        {ultimoCheckin && (
          <Card className="w-full max-w-sm">
            <CardContent className="flex items-center gap-3 py-3">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-success" />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-foreground">
                  {textoCheckin(ultimoCheckin)}
                </p>
                <p className="text-xs text-muted-foreground">Último check-in</p>
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      {resultado && (
        <AcreditacionResultado
          resultado={resultado}
          sesion={sesion}
          evento={evento}
          onVolver={handleVolver}
        />
      )}
    </div>
  )
}